<?php

namespace App\Http\Controllers;

use App\Models\ActivityLog;
use App\Models\Certificate;
use App\Models\Project;
use App\Models\User;
use App\Services\Notifier;
use App\Support\Semester;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Faculty request certificates for verified records. The director of the record's office, the
 * Vice President, or the system administrator issues them for an academic term. Each issued
 * certificate carries a serial number and a public verification code.
 */
class CertificateController extends Controller
{
    public function __construct(private Notifier $notifier) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $filters = $request->validate([
            'status' => 'nullable|in:requested,issued,declined',
            'q' => 'nullable|string|max:200',
            'type' => ['nullable', Rule::in(Certificate::TYPES)],
            'office' => ['nullable', Rule::in(User::offices())],
            'academic_year' => 'nullable|string|max:9',
            'semester' => ['nullable', Rule::in(Semester::TERMS)],
            'sort' => 'nullable|in:newest,oldest,serial,recipient,record',
        ]);

        $query = $this->visibleTo($user)
            ->with(['project:id,title,office,stage', 'recipient:id,name', 'issuer:id,name'])
            ->when($filters['status'] ?? null, fn ($q, $v) => $q->where('certificates.status', $v))
            ->when($filters['type'] ?? null, fn ($q, $v) => $q->where('certificates.type', $v))
            ->when($filters['office'] ?? null, fn ($q, $v) => $q->whereHas('project', fn ($p) => $p->where('office', $v)))
            ->when($filters['academic_year'] ?? null, fn ($q, $v) => $q->where('certificates.academic_year', $v))
            ->when($filters['semester'] ?? null, fn ($q, $v) => $q->where('certificates.semester', $v))
            ->when($filters['q'] ?? null, function ($q, string $term) {
                $like = '%'.mb_strtolower(trim($term)).'%';
                $q->where(fn ($w) => $w
                    ->whereRaw('LOWER(certificates.serial_no) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(certificates.verification_code) LIKE ?', [$like])
                    ->orWhereHas('recipient', fn ($r) => $r->whereRaw('LOWER(name) LIKE ?', [$like]))
                    ->orWhereHas('project', fn ($p) => $p->whereRaw('LOWER(title) LIKE ?', [$like])));
            });

        match ($filters['sort'] ?? 'newest') {
            'oldest' => $query->orderByRaw('COALESCE(certificates.issued_at, certificates.created_at) ASC')->orderBy('certificates.id'),
            'serial' => $query->orderByRaw('certificates.serial_no IS NULL')->orderBy('certificates.serial_no')->orderBy('certificates.id'),
            'recipient' => $query->orderBy(User::select('name')->whereColumn('users.id', 'certificates.user_id'))->orderBy('certificates.id'),
            'record' => $query->orderBy(Project::select('title')->whereColumn('projects.id', 'certificates.project_id'))->orderBy('certificates.id'),
            default => $query->orderByRaw('COALESCE(certificates.issued_at, certificates.created_at) DESC')->orderByDesc('certificates.id'),
        };

        $page = $query->paginate(20)->withQueryString()->through(function (Certificate $certificate) use ($user) {
            $certificate->setAttribute('can_decide', $certificate->status === 'requested' && $user->canIssueCertificates($certificate->project->office));

            return $certificate;
        });

        // Terms that already have certificates, for the semester filter
        $terms = $this->visibleTo($user)->whereNotNull('certificates.academic_year')
            ->select('certificates.academic_year', 'certificates.semester')->distinct()->get()
            ->sortByDesc(fn ($t) => $t->academic_year.array_search($t->semester, Semester::TERMS))
            ->map(fn ($t) => ['academic_year' => $t->academic_year, 'semester' => $t->semester, 'label' => Semester::label($t->academic_year, $t->semester)])
            ->values();

        return response()->json([
            ...$page->toArray(),
            'terms' => $terms,
            'issue_terms' => Semester::recent(),
            'current_term' => Semester::current(),
            'can_issue' => $user->canIssueCertificates(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'project_id' => 'required|integer|exists:projects,id',
            'type' => ['required', Rule::in(Certificate::TYPES)],
            'purpose' => ['required', Rule::in(Certificate::PURPOSES)],
            'remarks' => 'nullable|string|max:1000',
        ]);

        $project = Project::with('members', 'outcomes')->findOrFail($data['project_id']);
        abort_unless($project->isInvolved($user), 403, 'You can only request certificates for your own records.');
        abort_unless($project->verification_status === 'verified', 422, 'The record must be verified first.');

        $eligibility = Certificate::eligibilityError($project, $data['type']);
        abort_if($eligibility !== null, 422, $eligibility);

        $certificate = DB::transaction(function () use ($project, $user, $data) {
            // Locking the record serializes requests so a double click cannot create two
            Project::lockForUpdate()->findOrFail($project->id);

            $duplicate = Certificate::where('project_id', $project->id)
                ->where('user_id', $user->id)
                ->where('type', $data['type'])
                ->whereIn('status', ['requested', 'issued'])
                ->exists();
            abort_if($duplicate, 422, 'You already have this certificate for this record.');

            $certificate = Certificate::create([
                'project_id' => $project->id,
                'user_id' => $user->id,
                'type' => $data['type'],
                'purpose' => $data['purpose'],
                'request_remarks' => $data['remarks'] ?? null,
                'status' => 'requested',
            ]);

            ActivityLog::record($project, $user, 'certificate_requested', 'Requested a '.$data['type'].' certificate.');

            return $certificate;
        });

        // The office director decides; when the office has no active director, the VP and administrator are told instead
        $issuers = User::where('role', 'director')->where('status', 'active')
            ->where(fn ($q) => $q->whereNull('office')->orWhere('office', $project->office))->get();
        if ($issuers->isEmpty()) {
            $issuers = User::where('status', 'active')
                ->where(fn ($q) => $q->where('role', 'vp')->orWhere(fn ($a) => $a->where('role', 'staff')->whereNull('office')))->get();
        }
        $this->notifier->send($issuers, 'Certificate request', $user->name.' — '.$project->title, '/certificates?status=requested');

        return response()->json(['message' => 'Certificate requested.', 'certificate' => $certificate], 201);
    }

    public function issue(Request $request, Certificate $certificate): JsonResponse
    {
        $user = $request->user();
        $this->authorizeIssuer($user, $certificate->project);
        abort_unless($certificate->status === 'requested', 422, 'This request has already been decided.');

        $data = $request->validate(['remarks' => 'nullable|string|max:1000', ...$this->termRules()]);
        $term = $this->term($data);

        $certificate = $this->issueOne($certificate, $user, $term, $data['remarks'] ?? null);

        return response()->json(['message' => 'Certificate issued.', 'certificate' => $certificate->fresh()]);
    }

    /**
     * Issues several requested certificates for the same academic term in one step.
     */
    public function issueBatch(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'ids' => 'required|array|min:1|max:100',
            'ids.*' => 'integer|distinct',
            'remarks' => 'nullable|string|max:1000',
            ...$this->termRules(),
        ]);
        $term = $this->term($data);

        $certificates = Certificate::with('project')->whereIn('id', $data['ids'])->orderBy('id')->get();
        abort_unless($certificates->count() === count($data['ids']), 404);
        foreach ($certificates as $certificate) {
            $this->authorizeIssuer($user, $certificate->project);
        }
        $undecided = $certificates->where('status', '!=', 'requested');
        abort_if($undecided->isNotEmpty(), 422, 'Some of the selected requests have already been decided. Reload the list and try again.');

        $issued = $certificates->map(fn (Certificate $c) => $this->issueOne($c, $user, $term, $data['remarks'] ?? null));

        return response()->json([
            'message' => $issued->count().' certificate(s) issued for the '.Semester::label($term['academic_year'], $term['semester']).'.',
            'certificates' => $issued->values(),
        ]);
    }

    public function decline(Request $request, Certificate $certificate): JsonResponse
    {
        $user = $request->user();
        $this->authorizeIssuer($user, $certificate->project);
        abort_unless($certificate->status === 'requested', 422, 'This request has already been decided.');

        $remarks = $request->validate(['remarks' => 'required|string|max:1000'])['remarks'];

        DB::transaction(function () use ($certificate, $user, $remarks) {
            $locked = Certificate::lockForUpdate()->findOrFail($certificate->id);
            abort_unless($locked->status === 'requested', 422, 'This request has already been decided.');
            $locked->update(['status' => 'declined', 'decision_remarks' => $remarks, 'issued_by' => $user->id]);

            ActivityLog::record($certificate->project, $user, 'certificate_declined', 'Declined a certificate request: '.$remarks);
        });
        $this->notifier->send($certificate->recipient, 'Certificate request declined', $remarks, '/certificates');

        return response()->json(['message' => 'Certificate request declined.']);
    }

    /**
     * Data for the printable certificate (recipient, issuers, or office reviewers).
     */
    public function show(Request $request, Certificate $certificate): JsonResponse
    {
        $user = $request->user();
        $project = $certificate->project;
        $allowed = $certificate->user_id === $user->id
            || $user->hasRole('vp', 'oup')
            || ($user->hasRole('director', 'staff') && ($user->office === null || $user->office === $project->office));
        abort_unless($allowed, 403);

        return response()->json($this->present($certificate));
    }

    /**
     * Public endpoint for anyone checking whether a presented certificate is genuine.
     */
    public function verifyPublic(string $code): JsonResponse
    {
        $certificate = Certificate::where('verification_code', strtoupper($code))->where('status', 'issued')->first();

        if (! $certificate) {
            return response()->json(['valid' => false, 'message' => 'No issued certificate matches this code.'], 404);
        }

        return response()->json(['valid' => true, ...$this->present($certificate)]);
    }

    /**
     * Certificates a user may see: their own, their office's, or all of them.
     */
    private function visibleTo(User $user): Builder
    {
        $query = Certificate::query();

        if ($user->hasRole('director', 'staff')) {
            $query->whereHas('project', fn ($q) => $user->office ? $q->where('office', $user->office) : $q);
        } elseif (! $user->hasRole('vp', 'oup')) {
            $query->where('certificates.user_id', $user->id);
        }

        return $query;
    }

    private function termRules(): array
    {
        return [
            'academic_year' => 'nullable|string|required_with:semester',
            'semester' => ['nullable', 'required_with:academic_year', Rule::in(Semester::TERMS)],
        ];
    }

    /**
     * The chosen academic term, or the current one when none is given.
     *
     * @return array{academic_year: string, semester: string}
     */
    private function term(array $data): array
    {
        if (empty($data['academic_year'])) {
            return Semester::current();
        }
        if (! Semester::isValidYear($data['academic_year'])) {
            throw ValidationException::withMessages(['academic_year' => 'Use an academic year such as 2026-2027.']);
        }

        return ['academic_year' => $data['academic_year'], 'semester' => $data['semester']];
    }

    private function issueOne(Certificate $certificate, User $user, array $term, ?string $remarks): Certificate
    {
        $project = $certificate->project;

        // Two certificates issued at the same moment can pick the same serial; the unique index
        // rejects the second one, which then retries with the next number
        $issued = retry(3, fn () => DB::transaction(function () use ($certificate, $user, $project, $remarks, $term) {
            $locked = Certificate::lockForUpdate()->findOrFail($certificate->id);
            abort_unless($locked->status === 'requested', 422, 'This request has already been decided.');

            $prefix = 'ORIES-'.strtoupper(substr($project->office, 0, 3)).'-'.now()->year.'-';
            $last = Certificate::where('serial_no', 'like', $prefix.'%')->orderByDesc('serial_no')->value('serial_no');
            $sequence = $last ? (int) substr($last, strlen($prefix)) + 1 : 1;

            $locked->update([
                'status' => 'issued',
                'serial_no' => $prefix.str_pad((string) $sequence, 4, '0', STR_PAD_LEFT),
                'verification_code' => strtoupper(Str::random(12)),
                'issued_by' => $user->id,
                'issued_at' => now(),
                'academic_year' => $term['academic_year'],
                'semester' => $term['semester'],
                'decision_remarks' => $remarks,
            ]);

            ActivityLog::record($project, $user, 'certificate_issued', 'Issued certificate '.$locked->serial_no.' to '.$locked->recipient->name
                .' for the '.Semester::label($term['academic_year'], $term['semester']).'.');

            return $locked;
        }), 100, fn (Throwable $e) => $e instanceof UniqueConstraintViolationException);

        $this->notifier->send($issued->recipient, 'Certificate issued', $project->title, '/certificates/'.$issued->id);

        return $issued;
    }

    private function present(Certificate $certificate): array
    {
        $certificate->load(['project.outcomes', 'project.campus:id,name', 'project.unit:id,name', 'recipient:id,name,position', 'issuer:id,name,position,office']);

        return ['certificate' => $certificate];
    }

    private function authorizeIssuer(User $user, Project $project): void
    {
        abort_unless(
            $user->canIssueCertificates($project->office),
            403,
            'Only the director of this office, the Vice President, or the system administrator can decide certificate requests.',
        );
    }
}
