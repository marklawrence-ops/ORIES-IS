<?php

namespace App\Http\Controllers;

use App\Models\Campus;
use App\Models\Certificate;
use App\Models\Project;
use App\Models\ProjectOutcome;
use App\Models\Target;
use App\Models\User;
use App\Support\Brand;
use App\Support\Like;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LookupController extends Controller
{
    /**
     * Reference data for forms and filters. Public so the registration page can use it.
     */
    public function index(): JsonResponse
    {
        return response()->json([
            'brand' => Brand::toArray(),
            'campuses' => Campus::with('units:id,campus_id,name,code,type')->orderBy('id')->get(['id', 'name', 'code']),
            'offices' => User::offices(),
            'roles' => User::ROLES,
            'stages' => Project::STAGES,
            'outcome_types' => ProjectOutcome::TYPES,
            'indexing' => ProjectOutcome::INDEXING,
            'certificate_types' => Certificate::TYPES,
            'certificate_purposes' => Certificate::PURPOSES,
            // Each enabled office's own success indicators, with their labels
            'target_metrics' => collect(User::offices())->mapWithKeys(fn (string $office) => [
                $office => collect(Target::metricsFor($office))->map(fn (string $m) => ['metric' => $m, 'label' => Target::label($m, $office)])->values(),
            ]),
            'duplicate_threshold' => (float) config('ories.duplicate_threshold'),
        ]);
    }

    /**
     * Account search used when adding project members.
     */
    public function people(Request $request): JsonResponse
    {
        $term = $request->validate(['q' => 'required|string|min:2|max:100'])['q'];

        return response()->json(
            User::query()
                ->where('status', 'active')
                ->whereIn('role', User::SUBMITTERS)
                ->whereRaw(Like::sql('name'), [Like::pattern($term)])
                ->with('unit:id,code,name')
                ->orderBy('name')
                ->limit(10)
                ->get(['id', 'name', 'position', 'unit_id'])
        );
    }
}
