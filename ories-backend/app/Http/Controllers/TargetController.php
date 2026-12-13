<?php

namespace App\Http\Controllers;

use App\Models\Target;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Yearly office targets. Only the Vice President sets them and cascades them to the offices; an office's staff
 * and director may raise an assigned target but not lower it, and cannot set one that was not assigned.
 */
class TargetController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $year = (int) ($request->validate(['year' => 'nullable|integer|min:1990|max:2100'])['year'] ?? now()->year);
        $saved = Target::with('updater:id,name')->where('year', $year)->get()->groupBy('office');

        $offices = collect(User::offices())->map(fn (string $office) => [
            'office' => $office,
            'can_assign' => $user->canAssignTargets(),
            'can_raise' => $user->canSetOfficeTargets($office),
            'metrics' => collect(Target::metricsFor($office))->map(function (string $metric) use ($saved, $office) {
                $target = $saved->get($office)?->firstWhere('metric', $metric);

                return [
                    'metric' => $metric,
                    'label' => Target::label($metric, $office),
                    'assigned' => $target?->assigned_value,
                    'office_value' => $target?->office_value,
                    'value' => $target?->value,
                    'updated_by' => $target?->updater?->name,
                    'updated_at' => $target?->updated_at,
                ];
            })->values(),
        ])->values();

        return response()->json(['year' => $year, 'offices' => $offices]);
    }

    /**
     * Saves one office's targets for a year. The VP saves assigned targets; office staff and directors save
     * raised targets, only for assigned indicators and never below the assigned figure.
     */
    public function save(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'year' => 'required|integer|min:1990|max:2100',
            'office' => ['required', Rule::in(User::offices())],
            'targets' => 'required|array',
            'targets.*' => 'nullable|integer|min:0|max:100000',
        ]);
        $office = $data['office'];
        $assigning = $user->canAssignTargets();
        abort_unless($assigning || $user->canSetOfficeTargets($office), 403);

        $existing = Target::where('year', $data['year'])->where('office', $office)->get()->keyBy('metric');
        $metrics = Target::metricsFor($office);

        // An office may raise an assigned target but never lower it
        if (! $assigning) {
            $errors = [];
            foreach ($metrics as $metric) {
                $value = $data['targets'][$metric] ?? null;
                $assigned = $existing->get($metric)?->assigned_value;
                if ($assigned === null && $value !== null) {
                    $errors["targets.$metric"] = 'No target has been assigned for '.Target::label($metric, $office).' yet. Only the Vice President can set it.';
                } elseif ($assigned !== null && $value !== null && $value < $assigned) {
                    $errors["targets.$metric"] = Target::label($metric, $office)." cannot be lower than the Vice President's target of $assigned.";
                }
            }
            if ($errors) {
                throw ValidationException::withMessages($errors);
            }
        }

        foreach ($metrics as $metric) {
            $value = $data['targets'][$metric] ?? null;
            $target = $existing->get($metric) ?? new Target(['year' => $data['year'], 'office' => $office, 'metric' => $metric]);
            $assigning ? $target->assigned_value = $value : $target->office_value = $value;
            $target->value = Target::effective($target->assigned_value, $target->office_value);

            if ($target->value === null) {
                $target->exists && $target->delete();

                continue;
            }
            // Only targets that actually changed record who changed them
            if (! $target->isDirty()) {
                continue;
            }
            $target->updated_by = $user->id;
            $target->save();
        }

        return response()->json(['message' => 'Targets saved.']);
    }
}
