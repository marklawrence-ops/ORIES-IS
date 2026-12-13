<?php

namespace App\Http\Controllers;

use App\Models\Certificate;
use App\Models\Project;
use App\Models\ProjectOutcome;
use App\Models\ProjectUpdate;
use App\Models\User;
use App\Services\ReportService;
use App\Support\Semester;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Role-scoped dashboard. Every figure carries the filters needed to drill down
 * into the matching records or people.
 */
class DashboardController extends Controller
{
    public function __construct(private ReportService $reports) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $scoped = fn () => Project::query()->verified()->withinScopeOf($user);
        $outcomes = fn () => ProjectOutcome::query()->whereHas('project', fn (Builder $q) => $q->verified()->withinScopeOf($user));

        $byStage = $scoped()->selectRaw('stage, COUNT(*) as total')->groupBy('stage')->pluck('total', 'stage');
        $byOffice = $scoped()->selectRaw('office, COUNT(*) as total')->groupBy('office')->pluck('total', 'office');

        $stats = [
            $this->stat('records', 'Verified records', $byStage->sum(), ['verification_status' => 'verified']),
            // The figures count verified records, so their drill-down lists must filter the same way
            $this->stat('proposals', 'Proposals', (int) ($byStage['proposal'] ?? 0), ['stage' => 'proposal', 'verification_status' => 'verified']),
            $this->stat('ongoing', 'Ongoing', (int) ($byStage['ongoing'] ?? 0), ['stage' => 'ongoing', 'verification_status' => 'verified']),
            $this->stat('completed', 'Completed', (int) ($byStage['completed'] ?? 0), ['stage' => 'completed', 'verification_status' => 'verified']),
            $this->stat('publications', 'Publications', $outcomes()->where('type', 'publication')->count(), ['outcome' => 'publication']),
            $this->stat('scopus', 'Scopus-indexed', $outcomes()->where('type', 'publication')->where('indexing', 'scopus')->count(), ['outcome' => 'publication', 'indexing' => 'scopus']),
            $this->stat('commercialization', 'Commercialized', $outcomes()->where('type', 'commercialization')->count(), ['outcome' => 'commercialization']),
            $this->stat('policy', 'Adopted as policy', $outcomes()->where('type', 'policy')->count(), ['outcome' => 'policy']),
            $this->stat('technology_transfer', 'Technology transfer', $outcomes()->where('type', 'technology_transfer')->count(), ['outcome' => 'technology_transfer']),
        ];

        $people = [];
        if (! $user->hasRole('faculty')) {
            $labels = ['research' => 'Active researchers', 'innovation' => 'Active innovators', 'extension' => 'Active extensionists'];
            foreach (array_intersect_key($labels, array_flip(User::offices())) as $office => $label) {
                $people[] = [
                    'key' => 'active_'.$office,
                    'label' => $label,
                    'value' => $this->activePeople($user, $office)->count(),
                    'office' => $office,
                ];
            }
        }

        // Every record the user may see within their scope, as the records list shows with scope=responsibility
        $visible = fn () => Project::query()->visibleTo($user)->withinScopeOf($user);
        $summary = [
            $this->stat('total', 'Total records', $visible()->count(), []),
            $this->stat('verified', 'Verified records', $byStage->sum(), ['verification_status' => 'verified']),
            $this->stat('awaiting', 'Awaiting verification', $visible()->awaitingVerification()->count(), ['activity' => 'awaiting']),
            $this->stat('overdue', 'Past end date', $visible()->pastEndDate()->count(), ['deadline' => 'overdue']),
        ];

        // Verified records per campus and stage, for the grouped bar chart
        $campusStages = $scoped()
            ->join('campuses', 'campuses.id', '=', 'projects.campus_id')
            ->selectRaw('campuses.id as campus_id, campuses.name as campus, projects.stage, COUNT(*) as total')
            ->groupBy('campuses.id', 'campuses.name', 'projects.stage')
            ->get()
            ->groupBy('campus_id')
            ->map(fn ($rows) => [
                'campus_id' => (int) $rows->first()->campus_id,
                'campus' => $rows->first()->campus,
                'stages' => collect(Project::STAGES)->mapWithKeys(fn ($s) => [$s => (int) ($rows->firstWhere('stage', $s)?->total ?? 0)]),
            ])
            ->sortBy('campus_id')
            ->values();

        return response()->json([
            'role' => $user->role,
            'scope' => $this->scopeLabel($user),
            'summary' => $summary,
            'by_stage' => collect(Project::STAGES)->map(fn ($s) => ['stage' => $s, 'total' => (int) ($byStage[$s] ?? 0)])->values(),
            'campus_stages' => $campusStages,
            'stats' => $stats,
            'people' => $people,
            'by_office' => collect(User::offices())->map(fn ($o) => ['office' => $o, 'total' => (int) ($byOffice[$o] ?? 0)]),
            'by_campus' => $scoped()
                ->join('campuses', 'campuses.id', '=', 'projects.campus_id')
                ->selectRaw('campuses.id as campus_id, campuses.name as campus, COUNT(*) as total')
                ->groupBy('campuses.id', 'campuses.name')
                ->orderBy('campuses.name')
                ->get(),
            'trend' => $this->trend($user),
            'tasks' => $this->tasks($user),
            'targets' => $this->targets($user),
            'executive' => $this->executive($user),
            // Submitters also see their own pending records; everyone else sees only verified ones
            'recent' => Project::query()->visibleTo($user)->withinScopeOf($user)
                ->when(! $user->canSubmit(), fn (Builder $q) => $q->verified())
                ->with(['lead:id,name', 'campus:id,name'])->latest('updated_at')->orderByDesc('id')->limit(6)
                ->get(['id', 'title', 'office', 'stage', 'verification_status', 'lead_id', 'campus_id', 'updated_at']),
        ]);
    }

    /**
     * Drill-down list of personnel behind the "active" counts.
     */
    public function people(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_if($user->hasRole('faculty'), 403);

        $office = $request->validate(['office' => ['required', Rule::in(User::offices())]])['office'];

        $people = $this->activePeople($user, $office)
            ->with(['unit:id,code,name', 'campus:id,name'])
            ->orderBy('name')
            ->get(['id', 'name', 'position', 'unit_id', 'campus_id'])
            ->map(function (User $person) use ($user, $office) {
                $projects = Project::query()->verified()->withinScopeOf($user)->where('office', $office)->involving($person);

                return [
                    ...$person->toArray(),
                    'ongoing' => (clone $projects)->where('stage', 'ongoing')->count(),
                    'total' => $projects->count(),
                ];
            });

        return response()->json(['office' => $office, 'people' => $people]);
    }

    /**
     * Personnel with at least one verified ongoing record in the office, within the user's scope.
     */
    private function activePeople(User $user, string $office): Builder
    {
        $projectIds = Project::query()->verified()->withinScopeOf($user)
            ->where('office', $office)->where('stage', 'ongoing')->select('id');

        return User::query()->where(fn (Builder $q) => $q
            ->whereIn('id', Project::query()->whereIn('id', $projectIds)->select('lead_id'))
            ->orWhereIn('id', \App\Models\ProjectMember::query()->whereIn('project_id', $projectIds)->whereNotNull('user_id')->select('user_id')));
    }

    private function trend(User $user): array
    {
        $year = now()->year;
        $projects = Project::query()->verified()->withinScopeOf($user)->get(['proposed_at', 'completed_at']);

        return collect(range($year - 4, $year))->map(fn (int $y) => [
            'year' => $y,
            'proposals' => $projects->filter(fn ($p) => $p->proposed_at?->year === $y)->count(),
            'completed' => $projects->filter(fn ($p) => $p->completed_at?->year === $y)->count(),
        ])->all();
    }

    /**
     * This year's office targets against verified accomplishments, for office staff, directors, and leadership.
     */
    private function targets(User $user): ?array
    {
        if (! $user->hasRole('staff', 'director', 'vp', 'oup')) {
            return null;
        }

        $year = now()->year;
        $offices = $user->office && $user->hasRole('staff', 'director') ? [$user->office] : User::offices();

        return [
            'year' => $year,
            // Share of the year already gone, so progress can be read against the expected pace
            'elapsed' => round(now()->dayOfYear / (now()->isLeapYear() ? 366 : 365) * 100, 1),
            'can_edit' => $user->hasRole('staff', 'director', 'vp'),
            'offices' => collect($offices)->map(function (string $office) use ($user, $year) {
                $metrics = collect($this->reports->targetProgress($user, $office, $year))->filter(fn ($m) => $m['target'] !== null)->values();
                $withTargets = $metrics->filter(fn ($m) => $m['target'] > 0);

                return [
                    'office' => $office,
                    'metrics' => $metrics,
                    // Average completion, each indicator capped at 100% so one overshoot cannot hide a shortfall
                    'overall' => $withTargets->isEmpty() ? null : round($withTargets->avg(fn ($m) => min(100, $m['rate'])), 1),
                ];
            })->values(),
        ];
    }

    /**
     * University-wide figures for the Vice President and the Office of the University President.
     */
    private function executive(User $user): ?array
    {
        if (! $user->hasRole('vp', 'oup')) {
            return null;
        }

        $yearStart = now()->startOfYear();
        $term = Semester::current();
        $verified = fn () => Project::query()->verified();
        $outcomesThisYear = ProjectOutcome::query()
            ->whereHas('project', fn (Builder $q) => $q->verified())
            ->where('project_outcomes.date', '>=', $yearStart)
            ->join('projects', 'projects.id', '=', 'project_outcomes.project_id')
            ->selectRaw('projects.office, project_outcomes.type, COUNT(*) as total')
            ->groupBy('projects.office', 'project_outcomes.type')
            ->get();
        $pendingByOffice = ProjectUpdate::query()->where('project_updates.status', 'pending')
            ->join('projects', 'projects.id', '=', 'project_updates.project_id')
            ->selectRaw('projects.office, COUNT(*) as total, SUM(CASE WHEN project_updates.created_at < ? THEN 1 ELSE 0 END) as late', [ProjectUpdate::waitingCutoff()])
            ->groupBy('projects.office')->get()->keyBy('office');
        $certificatesByOffice = Certificate::query()->where('certificates.status', 'issued')
            ->where('certificates.academic_year', $term['academic_year'])->where('certificates.semester', $term['semester'])
            ->join('projects', 'projects.id', '=', 'certificates.project_id')
            ->selectRaw('projects.office, COUNT(*) as total')->groupBy('projects.office')->pluck('total', 'office');

        $offices = collect(User::offices())->map(function (string $office) use ($verified, $yearStart, $outcomesThisYear, $pendingByOffice, $certificatesByOffice) {
            $outcomes = $outcomesThisYear->where('office', $office);

            return [
                'office' => $office,
                'records' => $verified()->where('office', $office)->count(),
                'ongoing' => $verified()->where('office', $office)->where('stage', 'ongoing')->count(),
                'completed_this_year' => $verified()->where('office', $office)->where('completed_at', '>=', $yearStart)->count(),
                'publications_this_year' => (int) $outcomes->where('type', 'publication')->sum('total'),
                'utilization_this_year' => (int) $outcomes->whereIn('type', ['commercialization', 'policy', 'technology_transfer'])->sum('total'),
                'ongoing_budget' => (float) $verified()->where('office', $office)->where('stage', 'ongoing')->sum('budget'),
                'pending' => (int) ($pendingByOffice[$office]->total ?? 0),
                'waiting_too_long' => (int) ($pendingByOffice[$office]->late ?? 0),
                'overdue' => Project::query()->where('office', $office)->pastEndDate()->count(),
                'certificates_this_term' => (int) ($certificatesByOffice[$office] ?? 0),
            ];
        })->values();

        // How quickly submissions were decided over the last 90 days
        $decided = ProjectUpdate::query()->whereIn('status', ['verified', 'returned'])
            ->where('reviewed_at', '>=', now()->subDays(90))->get(['status', 'created_at', 'reviewed_at']);
        $lastMonth = $decided->filter(fn ($u) => $u->reviewed_at->greaterThanOrEqualTo(now()->subDays(30)));

        $terms = collect(Semester::recent(4))->map(fn (array $t) => [
            ...$t,
            'issued' => Certificate::where('status', 'issued')->where('academic_year', $t['academic_year'])->where('semester', $t['semester'])->count(),
        ]);

        $topUnits = Project::query()->verified()->whereNotNull('projects.unit_id')->whereIn('projects.stage', ['ongoing', 'completed'])
            ->join('units', 'units.id', '=', 'projects.unit_id')
            ->join('campuses', 'campuses.id', '=', 'units.campus_id')
            ->selectRaw("units.id as unit_id, units.name as unit, units.code as code, campuses.name as campus, units.campus_id as campus_id,
                SUM(CASE WHEN projects.stage = 'ongoing' THEN 1 ELSE 0 END) as ongoing,
                SUM(CASE WHEN projects.stage = 'completed' THEN 1 ELSE 0 END) as completed, COUNT(*) as total")
            ->groupBy('units.id', 'units.name', 'units.code', 'campuses.name', 'units.campus_id')
            ->orderByDesc('total')->orderBy('units.name')->limit(5)->toBase()->get()
            ->map(fn ($u) => [
                'unit_id' => (int) $u->unit_id, 'unit' => $u->unit, 'code' => $u->code, 'campus' => $u->campus, 'campus_id' => (int) $u->campus_id,
                'ongoing' => (int) $u->ongoing, 'completed' => (int) $u->completed, 'total' => (int) $u->total,
            ]);

        return [
            'offices' => $offices,
            'verification' => [
                'pending' => $offices->sum('pending'),
                'waiting_too_long' => $offices->sum('waiting_too_long'),
                'verified_30_days' => $lastMonth->where('status', 'verified')->count(),
                'returned_30_days' => $lastMonth->where('status', 'returned')->count(),
                'average_days' => $decided->isEmpty() ? null
                    : round($decided->avg(fn ($u) => abs($u->created_at->diffInMinutes($u->reviewed_at)) / 1440), 1),
            ],
            'certificates' => [
                'term' => Semester::label($term['academic_year'], $term['semester']),
                'terms' => $terms,
                'requested' => Certificate::where('status', 'requested')->count(),
            ],
            'top_units' => $topUnits,
            'recent_outcomes' => ProjectOutcome::query()
                ->whereHas('project', fn (Builder $q) => $q->verified())
                ->with('project:id,title,office')
                ->orderByDesc('date')->orderByDesc('id')->limit(6)
                ->get(['id', 'project_id', 'type', 'title', 'venue', 'indexing', 'date']),
        ];
    }

    private function tasks(User $user): array
    {
        $tasks = [];

        if ($user->hasRole('staff', 'director')) {
            $tasks[] = [
                'label' => 'Updates awaiting verification',
                'value' => ProjectUpdate::inQueueOf($user)->count(),
                'link' => '/verification',
            ];
            $tasks[] = [
                'label' => 'Waiting more than '.config('ories.verify_within_days').' working days',
                'value' => ProjectUpdate::inQueueOf($user)->waitingTooLong()->count(),
                'link' => '/verification',
                'tone' => 'red',
            ];
        }
        if ($user->canIssueCertificates()) {
            $tasks[] = [
                'label' => 'Certificate requests',
                'value' => Certificate::where('status', 'requested')
                    ->whereHas('project', fn (Builder $q) => $user->hasRole('director') && $user->office ? $q->where('office', $user->office) : $q)->count(),
                'link' => '/certificates?status=requested',
            ];
        }
        if ($user->canManageUsers()) {
            $tasks[] = [
                'label' => 'Accounts awaiting approval',
                'value' => User::where('status', 'pending')->count(),
                'link' => '/admin/users?status=pending',
            ];
        }
        if ($user->canSubmit()) {
            // Counted with the same queries the linked lists use, so each tile matches what it opens
            $tasks[] = [
                'label' => 'My records awaiting verification',
                'value' => Project::query()->involving($user)->awaitingVerification()->count(),
                'link' => '/projects?scope=mine&activity=awaiting',
            ];
            $tasks[] = [
                'label' => 'My records returned for correction',
                'value' => Project::query()->involving($user)->returnedForCorrection()->count(),
                'link' => '/projects?scope=mine&activity=returned',
            ];
        }

        // Deadline monitoring: faculty see their own records, everyone else their area of responsibility
        $deadlineScope = $user->hasRole('faculty') ? 'mine' : 'responsibility';
        $deadlineQuery = fn () => $user->hasRole('faculty') ? Project::query()->involving($user) : Project::query()->withinScopeOf($user);
        $tasks[] = [
            'label' => $user->hasRole('faculty') ? 'My ongoing records past their end date' : 'Ongoing records past their end date',
            'value' => $deadlineQuery()->pastEndDate()->count(),
            'link' => "/projects?scope={$deadlineScope}&deadline=overdue",
            'tone' => 'red',
        ];
        $tasks[] = [
            'label' => ($user->hasRole('faculty') ? 'My records' : 'Records').' ending within '.config('ories.ending_soon_days').' days',
            'value' => $deadlineQuery()->endingSoon()->count(),
            'link' => "/projects?scope={$deadlineScope}&deadline=ending_soon",
        ];

        return $tasks;
    }

    private function stat(string $key, string $label, int $value, array $filters): array
    {
        return ['key' => $key, 'label' => $label, 'value' => $value, 'filters' => $filters];
    }

    private function scopeLabel(User $user): string
    {
        return match ($user->role) {
            'faculty' => 'Your records',
            'head' => $user->unit?->name ?? 'Your college/unit',
            'staff', 'director' => $user->office ? ucfirst($user->office).' Office' : 'All offices',
            default => 'University-wide',
        };
    }
}
