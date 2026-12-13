<?php

namespace App\Http\Controllers;

use App\Models\Campus;
use App\Models\Certificate;
use App\Models\Project;
use App\Models\ProjectOutcome;
use App\Models\ProjectUpdate;
use App\Models\User;
use App\Support\DashboardWidgets;
use App\Support\Semester;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Customizable dashboard: each user's widget layout, and the data behind each chart widget.
 *
 * Every chart answers in one shape, so the page can draw it as bars, lines, a donut, or a table:
 * rows (the x-axis or slices) by series (the bars in a group or the lines), with the filters that open the
 * records behind each figure. A figure's list is `link` filtered by `filters`, the row's filters, and the
 * series' filters together.
 */
class DashboardWidgetController extends Controller
{
    private const STAGE_LABELS = ['proposal' => 'Proposal', 'ongoing' => 'Ongoing', 'completed' => 'Completed', 'terminated' => 'Terminated'];

    private const OUTCOME_LABELS = ['publication' => 'Publications', 'presentation' => 'Presentations', 'commercialization' => 'Commercialized', 'policy' => 'Adopted as policy', 'technology_transfer' => 'Technology transfer'];

    private const INDEXING_LABELS = ['scopus' => 'Scopus', 'wos' => 'Web of Science', 'aci' => 'ASEAN Citation Index', 'other' => 'Other indexed', 'none' => 'Not indexed'];

    private const SHORT_TERMS = ['first' => '1st Sem', 'second' => '2nd Sem', 'midyear' => 'Midyear'];

    private const CERTIFICATE_LABELS = ['participation' => 'Participation', 'completion' => 'Completion', 'publication' => 'Publication', 'utilization' => 'Utilization'];

    public function layout(Request $request): JsonResponse
    {
        return $this->layoutResponse($request->user());
    }

    public function saveLayout(Request $request): JsonResponse
    {
        $data = $request->validate([
            'layout' => 'required|array|max:40',
            'layout.*.key' => 'required|string|max:40',
            'layout.*.visible' => 'required|boolean',
            'layout.*.size' => 'nullable|in:'.implode(',', DashboardWidgets::SIZES),
            'layout.*.chart' => 'nullable|in:'.implode(',', DashboardWidgets::CHARTS),
            'layout.*.year' => 'nullable|integer|min:1990|max:2100',
            'layout.*.campus_id' => 'nullable|integer|exists:campuses,id',
        ]);

        $user = $request->user();
        $user->forceFill(['dashboard_layout' => DashboardWidgets::normalize($user, $data['layout'])])->save();

        return $this->layoutResponse($user);
    }

    public function resetLayout(Request $request): JsonResponse
    {
        $user = $request->user();
        $user->forceFill(['dashboard_layout' => null])->save();

        return $this->layoutResponse($user);
    }

    public function show(Request $request, string $key): JsonResponse
    {
        $user = $request->user();
        abort_unless(DashboardWidgets::permitted($user, $key) && method_exists($this, 'chart'.Str::studly($key)), 404);

        $options = $request->validate([
            'year' => 'nullable|integer|min:1990|max:2100',
            'campus_id' => 'nullable|integer',
        ]);
        // Options a widget does not offer are ignored, as in the saved layout
        $year = in_array($key, DashboardWidgets::YEAR_FILTER, true) ? ($options['year'] ?? null) : null;
        $campus = in_array($key, DashboardWidgets::CAMPUS_FILTER, true) ? ($options['campus_id'] ?? null) : null;

        return response()->json(['key' => $key, ...$this->{'chart'.Str::studly($key)}($user, $year, $campus)]);
    }

    private function layoutResponse(User $user): JsonResponse
    {
        return response()->json([
            'layout' => DashboardWidgets::layoutFor($user),
            'default' => DashboardWidgets::defaultFor($user),
            'customized' => is_array($user->dashboard_layout),
            'widgets' => DashboardWidgets::catalogFor($user),
        ]);
    }

    /** Verified records in the user's area of responsibility, narrowed to a year and campus when given. */
    private function records(User $user, ?int $year = null, ?int $campus = null): Builder
    {
        return Project::query()->verified()->withinScopeOf($user)
            ->when($year, fn (Builder $q) => $q->activeInYear($year))
            ->when($campus, fn (Builder $q) => $q->where('projects.campus_id', $campus));
    }

    private function baseFilters(?int $year, ?int $campus, array $extra = []): array
    {
        return array_filter([...$extra, 'year' => $year, 'campus_id' => $campus], fn ($v) => $v !== null);
    }

    private function stageSeries(): array
    {
        return collect(self::STAGE_LABELS)->map(fn ($label, $stage) => ['key' => $stage, 'label' => $label, 'filters' => ['stage' => $stage]])->values()->all();
    }

    private function chartCampus(User $user, ?int $year, ?int $campus): array
    {
        $rows = $this->records($user, $year)
            ->join('campuses', 'campuses.id', '=', 'projects.campus_id')
            ->selectRaw('campuses.id as campus_id, campuses.name as campus, projects.stage, COUNT(*) as total')
            ->groupBy('campuses.id', 'campuses.name', 'projects.stage')
            ->toBase()->get()->groupBy('campus_id');

        return [
            'unit' => 'records',
            'link' => '/projects',
            'filters' => $this->baseFilters($year, null, ['verification_status' => 'verified']),
            'series' => $this->stageSeries(),
            'rows' => $rows->map(fn ($group, $id) => [
                'key' => (string) $id,
                'label' => preg_replace('/ Campus$/', '', $group->first()->campus),
                'values' => collect(self::STAGE_LABELS)->map(fn ($l, $stage) => (int) ($group->firstWhere('stage', $stage)->total ?? 0))->all(),
                'filters' => ['campus_id' => (int) $id],
            ])->sortBy('key')->values()->all(),
        ];
    }

    private function chartStage(User $user, ?int $year, ?int $campus): array
    {
        $byStage = $this->records($user, $year, $campus)->selectRaw('stage, COUNT(*) as total')->groupBy('stage')->pluck('total', 'stage');

        return [
            'unit' => 'records',
            'link' => '/projects',
            'filters' => $this->baseFilters($year, $campus, ['verification_status' => 'verified']),
            'series' => [['key' => 'total', 'label' => 'Records', 'filters' => []]],
            'rows' => collect(self::STAGE_LABELS)->map(fn ($label, $stage) => [
                'key' => $stage,
                'label' => $label,
                'values' => ['total' => (int) ($byStage[$stage] ?? 0)],
                'filters' => ['stage' => $stage],
            ])->values()->all(),
        ];
    }

    /** The ten colleges or units with the most verified records, within a campus when one is chosen. */
    private function chartCollege(User $user, ?int $year, ?int $campus): array
    {
        $rows = $this->records($user, $year, $campus)
            ->join('units', 'units.id', '=', 'projects.unit_id')
            ->selectRaw('units.id as unit_id, units.code, units.name, units.campus_id, projects.stage, COUNT(*) as total')
            ->groupBy('units.id', 'units.code', 'units.name', 'units.campus_id', 'projects.stage')
            ->toBase()->get()->groupBy('unit_id')
            ->map(fn ($group, $id) => [
                'key' => (string) $id,
                'label' => $group->first()->code ?: $group->first()->name,
                'values' => collect(self::STAGE_LABELS)->map(fn ($l, $stage) => (int) ($group->firstWhere('stage', $stage)->total ?? 0))->all(),
                'filters' => ['campus_id' => (int) $group->first()->campus_id, 'unit_id' => (int) $id],
                'total' => $group->sum('total'),
            ])
            ->sortBy([['total', 'desc'], ['label', 'asc']])->take(10)
            ->map(fn ($row) => collect($row)->except('total')->all())
            ->values();

        // The same code is used at more than one campus, so name the campus when the chart spans campuses
        if (! $campus) {
            $campuses = Campus::whereIn('id', $rows->pluck('filters.campus_id'))->pluck('name', 'id');
            $duplicated = $rows->countBy('label')->filter(fn ($n) => $n > 1);
            $rows = $rows->map(fn ($row) => isset($duplicated[$row['label']])
                ? [...$row, 'label' => $row['label'].' ('.preg_replace('/ Campus$/', '', $campuses[$row['filters']['campus_id']] ?? '').')']
                : $row);
        }

        return [
            'unit' => 'records',
            'link' => '/projects',
            'filters' => $this->baseFilters($year, null, ['verification_status' => 'verified']),
            'series' => $this->stageSeries(),
            'rows' => $rows->values()->all(),
        ];
    }

    /** Outcomes of verified records over the last five years, by the outcome's own date. */
    private function chartOutcomes(User $user, ?int $year, ?int $campus): array
    {
        $now = now()->year;
        $outcomes = ProjectOutcome::query()
            ->whereHas('project', fn (Builder $q) => $q->verified()->withinScopeOf($user)->when($campus, fn ($c) => $c->where('campus_id', $campus)))
            ->whereNotNull('date')
            ->where('date', '>=', now()->setDate($now - 4, 1, 1)->startOfDay())
            ->get(['type', 'date']);

        return [
            'unit' => 'outcomes',
            'link' => '/projects',
            'filters' => $this->baseFilters(null, $campus, ['verification_status' => 'verified']),
            'series' => collect(self::OUTCOME_LABELS)->map(fn ($label, $type) => ['key' => $type, 'label' => $label, 'filters' => ['outcome' => $type]])->values()->all(),
            'rows' => collect(range($now - 4, $now))->map(fn (int $y) => [
                'key' => (string) $y,
                'label' => (string) $y,
                'values' => collect(self::OUTCOME_LABELS)->map(fn ($l, $type) => $outcomes->filter(fn ($o) => $o->type === $type && $o->date->year === $y)->count())->all(),
                'filters' => ['outcome_year' => $y],
            ])->all(),
        ];
    }

    private function chartIndexing(User $user, ?int $year, ?int $campus): array
    {
        $byIndexing = ProjectOutcome::query()
            ->whereHas('project', fn (Builder $q) => $q->verified()->withinScopeOf($user)->when($campus, fn ($c) => $c->where('campus_id', $campus)))
            ->where('type', 'publication')
            ->when($year, fn (Builder $q) => $q->whereYear('date', $year))
            ->selectRaw('indexing, COUNT(*) as total')->groupBy('indexing')->pluck('total', 'indexing');

        return [
            'unit' => 'publications',
            'link' => '/projects',
            'filters' => array_filter(['verification_status' => 'verified', 'outcome' => 'publication', 'outcome_year' => $year, 'campus_id' => $campus], fn ($v) => $v !== null),
            'series' => [['key' => 'total', 'label' => 'Publications', 'filters' => []]],
            'rows' => collect(self::INDEXING_LABELS)->map(fn ($label, $indexing) => [
                'key' => $indexing,
                'label' => $label,
                'values' => ['total' => (int) ($byIndexing[$indexing] ?? 0)],
                'filters' => ['indexing' => $indexing],
            ])->values()->all(),
        ];
    }

    /** Average days from submission to a decision, for submissions decided in each of the last six months. */
    private function chartTurnaround(User $user, ?int $year, ?int $campus): array
    {
        $from = now()->startOfMonth()->subMonths(5);
        $decided = ProjectUpdate::query()
            ->whereIn('status', ['verified', 'returned'])
            ->where('reviewed_at', '>=', $from)
            ->whereHas('project', fn (Builder $q) => $q->withinScopeOf($user))
            ->get(['created_at', 'reviewed_at']);

        return [
            'unit' => 'days',
            // Only office staff and directors have a verification queue to open
            'link' => $user->hasRole('staff', 'director') ? '/verification' : null,
            'filters' => ['status' => 'verified'],
            'series' => [['key' => 'days', 'label' => 'Average days', 'filters' => []]],
            'rows' => collect(range(0, 5))->map(function (int $i) use ($from, $decided) {
                $month = $from->copy()->addMonths($i);
                $inMonth = $decided->filter(fn ($u) => $u->reviewed_at->isSameMonth($month));

                return [
                    'key' => $month->format('Y-m'),
                    'label' => $month->format('M Y'),
                    'values' => ['days' => $inMonth->isEmpty() ? 0 : round($inMonth->avg(fn ($u) => abs($u->created_at->diffInMinutes($u->reviewed_at)) / 1440), 1)],
                    // How many decisions the average is taken over
                    'note' => $inMonth->count().' decided',
                    'filters' => [],
                ];
            })->all(),
        ];
    }

    /** Certificates issued in the last four semesters, oldest first, by type. */
    private function chartCertificates(User $user, ?int $year, ?int $campus): array
    {
        $terms = array_reverse(Semester::recent(4));
        $issued = Certificate::visibleTo($user)->where('certificates.status', 'issued')
            ->whereIn('certificates.academic_year', array_unique(array_column($terms, 'academic_year')))
            ->selectRaw('certificates.academic_year, certificates.semester, certificates.type, COUNT(*) as total')
            ->groupBy('certificates.academic_year', 'certificates.semester', 'certificates.type')
            ->toBase()->get();

        return [
            'unit' => 'certificates',
            'link' => '/certificates',
            'filters' => ['status' => 'issued'],
            'series' => collect(self::CERTIFICATE_LABELS)->map(fn ($label, $type) => ['key' => $type, 'label' => $label, 'filters' => ['type' => $type]])->values()->all(),
            'rows' => collect($terms)->map(fn (array $t) => [
                'key' => $t['academic_year'].'|'.$t['semester'],
                // Short enough for a chart axis: "1st Sem 26–27"
                'label' => self::SHORT_TERMS[$t['semester']].' '.preg_replace('/^\d{2}(\d{2})-\d{2}(\d{2})$/', '$1–$2', $t['academic_year']),
                'values' => collect(self::CERTIFICATE_LABELS)->map(fn ($l, $type) => (int) ($issued->first(fn ($r) => $r->academic_year === $t['academic_year'] && $r->semester === $t['semester'] && $r->type === $type)->total ?? 0))->all(),
                'filters' => ['academic_year' => $t['academic_year'], 'semester' => $t['semester']],
            ])->all(),
        ];
    }

    /** Proposals and completions in each of the last five years. */
    private function chartTrend(User $user, ?int $year, ?int $campus): array
    {
        $now = now()->year;
        $projects = $this->records($user, null, $campus)->get(['proposed_at', 'completed_at']);

        return [
            'unit' => 'records',
            'link' => '/projects',
            'filters' => $this->baseFilters(null, $campus, ['verification_status' => 'verified']),
            'series' => [
                ['key' => 'proposals', 'label' => 'Proposals', 'filters' => []],
                ['key' => 'completed', 'label' => 'Completed', 'filters' => ['stage' => 'completed']],
            ],
            'rows' => collect(range($now - 4, $now))->map(fn (int $y) => [
                'key' => (string) $y,
                'label' => (string) $y,
                'values' => [
                    'proposals' => $projects->filter(fn ($p) => $p->proposed_at?->year === $y)->count(),
                    'completed' => $projects->filter(fn ($p) => $p->completed_at?->year === $y)->count(),
                ],
                'filters' => ['year' => $y],
            ])->all(),
        ];
    }
}
