<?php

namespace App\Support;

use App\Models\User;

/**
 * The dashboard's widgets, who may add each one, and each role's default arrangement.
 *
 * A layout is a list of entries {key, visible, size, chart, year, campus_id}. Panels ignore chart, year, and
 * campus; charts offer the chart types listed for them.
 */
class DashboardWidgets
{
    public const SIZES = ['narrow', 'wide', 'full'];

    public const CHARTS = ['bar', 'line', 'donut', 'table'];

    /**
     * kind: panel (fixed content) or chart (data from /dashboard/widgets/{key}).
     * roles: who may add it; null for everyone.
     */
    private const CATALOG = [
        'kpis' => ['title' => 'Summary', 'description' => 'Total, verified, awaiting, and past-end-date records.', 'kind' => 'panel', 'size' => 'full', 'roles' => null],
        'campus' => ['title' => 'Records by campus', 'description' => 'Verified records per campus, by stage.', 'kind' => 'chart', 'size' => 'wide', 'chart' => 'bar', 'roles' => null],
        'stage' => ['title' => 'Status overview', 'description' => 'Verified records by stage.', 'kind' => 'chart', 'size' => 'narrow', 'chart' => 'donut', 'roles' => null],
        'college' => ['title' => 'Records by college', 'description' => 'Verified records per college or unit, by stage.', 'kind' => 'chart', 'size' => 'wide', 'chart' => 'bar', 'roles' => null],
        'outcomes' => ['title' => 'Outcomes by year', 'description' => 'Publications, presentations, and utilization over five years.', 'kind' => 'chart', 'size' => 'wide', 'chart' => 'bar', 'roles' => null],
        'indexing' => ['title' => 'Publications by indexing', 'description' => 'Scopus, Web of Science, ACI, and other indexing.', 'kind' => 'chart', 'size' => 'narrow', 'chart' => 'donut', 'roles' => null],
        'turnaround' => ['title' => 'Verification turnaround', 'description' => 'Average days from submission to decision, per month.', 'kind' => 'chart', 'size' => 'narrow', 'chart' => 'line', 'roles' => ['head', 'staff', 'director', 'vp', 'oup']],
        'certificates' => ['title' => 'Certificates by semester', 'description' => 'Certificates issued in recent semesters, by type.', 'kind' => 'chart', 'size' => 'narrow', 'chart' => 'bar', 'roles' => null],
        'target_progress' => ['title' => 'Progress against targets', 'description' => 'This year’s office targets against verified accomplishments.', 'kind' => 'panel', 'size' => 'full', 'roles' => ['staff', 'director', 'vp', 'oup']],
        'outputs' => ['title' => 'Research outputs', 'description' => 'Counts of proposals, ongoing and completed records, and outcomes.', 'kind' => 'panel', 'size' => 'full', 'roles' => null],
        'people' => ['title' => 'Active personnel', 'description' => 'People with verified ongoing work.', 'kind' => 'panel', 'size' => 'full', 'roles' => ['head', 'staff', 'director', 'vp', 'oup']],
        'recent' => ['title' => 'Recent submissions', 'description' => 'The latest records and their status.', 'kind' => 'panel', 'size' => 'wide', 'roles' => null],
        'trend' => ['title' => 'Five-year trend', 'description' => 'Proposals and completions per year.', 'kind' => 'chart', 'size' => 'narrow', 'chart' => 'bar', 'roles' => null],
        'executive' => ['title' => 'Office comparison', 'description' => 'University-wide figures per office, verification, certificates, and top units.', 'kind' => 'panel', 'size' => 'full', 'roles' => ['vp', 'oup']],
    ];

    /** Widgets shown by default, in order; every other permitted widget is listed hidden after them. */
    private const DEFAULTS = [
        'faculty' => ['kpis', 'campus', 'stage', 'outputs', 'recent', 'trend'],
        'head' => ['kpis', 'college', 'stage', 'outputs', 'people', 'recent', 'trend'],
        'staff' => ['kpis', 'campus', 'stage', 'target_progress', 'outcomes', 'turnaround', 'outputs', 'people', 'recent', 'trend'],
        'director' => ['kpis', 'campus', 'stage', 'target_progress', 'outcomes', 'turnaround', 'outputs', 'people', 'recent', 'trend'],
        'vp' => ['kpis', 'target_progress', 'campus', 'stage', 'outcomes', 'indexing', 'college', 'turnaround', 'certificates', 'outputs', 'people', 'executive', 'recent', 'trend'],
        'oup' => ['kpis', 'target_progress', 'campus', 'stage', 'outcomes', 'indexing', 'college', 'turnaround', 'certificates', 'outputs', 'people', 'executive', 'recent', 'trend'],
    ];

    /** Chart types each chart widget can be shown as; donut and table suit any chart, line suits ordered rows. */
    private const CHART_OPTIONS = [
        'campus' => ['bar', 'table', 'donut'],
        'stage' => ['donut', 'bar', 'table'],
        'college' => ['bar', 'table', 'donut'],
        'outcomes' => ['bar', 'line', 'table'],
        'indexing' => ['donut', 'bar', 'table'],
        'turnaround' => ['line', 'bar', 'table'],
        'certificates' => ['bar', 'line', 'table'],
        'trend' => ['bar', 'line', 'table'],
    ];

    /** Widgets whose data can be narrowed to one year, and to one campus. */
    public const YEAR_FILTER = ['campus', 'stage', 'college', 'indexing'];

    public const CAMPUS_FILTER = ['stage', 'college', 'outcomes', 'indexing', 'trend'];

    public static function permitted(User $user, string $key): bool
    {
        if (! isset(self::CATALOG[$key])) {
            return false;
        }
        // Null roles means everyone
        $roles = self::CATALOG[$key]['roles'];

        return $roles === null || in_array($user->role, $roles, true);
    }

    /**
     * The widgets this user may add, with what each offers, for the customize panel.
     */
    public static function catalogFor(User $user): array
    {
        return collect(self::CATALOG)
            ->filter(fn ($w, string $key) => self::permitted($user, $key))
            ->map(fn (array $w, string $key) => [
                'key' => $key,
                'title' => $w['title'],
                'description' => $w['description'],
                'kind' => $w['kind'],
                'charts' => self::CHART_OPTIONS[$key] ?? [],
                'year_filter' => in_array($key, self::YEAR_FILTER, true),
                'campus_filter' => in_array($key, self::CAMPUS_FILTER, true),
            ])
            ->values()
            ->all();
    }

    public static function defaultFor(User $user): array
    {
        $shown = self::DEFAULTS[$user->role] ?? self::DEFAULTS['faculty'];

        return self::normalize($user, array_map(fn (string $key) => ['key' => $key, 'visible' => true], $shown));
    }

    /**
     * The user's saved layout, or their role's default.
     */
    public static function layoutFor(User $user): array
    {
        return is_array($user->dashboard_layout) ? self::normalize($user, $user->dashboard_layout) : self::defaultFor($user);
    }

    /**
     * Keeps permitted widgets once each with valid settings, then appends any permitted widget the layout
     * leaves out (new ones included) as hidden, so it can be added later.
     */
    public static function normalize(User $user, array $entries): array
    {
        $layout = [];
        foreach ($entries as $entry) {
            $key = is_array($entry) ? ($entry['key'] ?? null) : null;
            if (! is_string($key) || ! isset(self::CATALOG[$key]) || isset($layout[$key]) || ! self::permitted($user, $key)) {
                continue;
            }
            $layout[$key] = self::entry($key, $entry);
        }

        foreach (array_keys(self::CATALOG) as $key) {
            if (! isset($layout[$key]) && self::permitted($user, $key)) {
                $layout[$key] = self::entry($key, ['visible' => false]);
            }
        }

        return array_values($layout);
    }

    private static function entry(string $key, array $entry): array
    {
        $widget = self::CATALOG[$key];
        $charts = self::CHART_OPTIONS[$key] ?? [];
        $year = $entry['year'] ?? null;
        $campus = $entry['campus_id'] ?? null;

        return [
            'key' => $key,
            'visible' => (bool) ($entry['visible'] ?? true),
            'size' => in_array($entry['size'] ?? null, self::SIZES, true) ? $entry['size'] : $widget['size'],
            'chart' => $charts ? (in_array($entry['chart'] ?? null, $charts, true) ? $entry['chart'] : $widget['chart']) : null,
            'year' => in_array($key, self::YEAR_FILTER, true) && is_numeric($year) && $year >= 1990 && $year <= 2100 ? (int) $year : null,
            'campus_id' => in_array($key, self::CAMPUS_FILTER, true) && is_numeric($campus) && $campus > 0 ? (int) $campus : null,
        ];
    }
}
