<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A yearly target for one success indicator of one office.
 *
 * Only the Vice President for Research, Innovation, and Extension Services sets targets (assigned_value). The office
 * may raise an assigned target (office_value) but never lower it, and cannot set a target that was not assigned.
 * The effective target in value is the higher of the two; without an assignment there is no target.
 */
class Target extends Model
{
    // Every indicator the system can count, with the label used on dashboards and the OPCR report
    public const LABELS = [
        'proposals' => 'Research Proposals',
        'ongoing' => 'Ongoing Studies',
        'completed' => 'Completed Studies',
        'presentations' => 'Paper Presentations',
        'publications' => 'Publications',
        'scopus' => 'Scopus-Indexed Publications',
        'citations' => 'Citations',
        'utilized' => 'Utilized Outputs',
        'commercialization' => 'Commercialized Outputs',
        'policy' => 'Outputs Adopted as Policy',
        'technology_transfer' => 'Technology Transfers',
    ];

    public const METRICS = [
        'proposals', 'ongoing', 'completed', 'presentations', 'publications', 'scopus',
        'citations', 'utilized', 'commercialization', 'policy', 'technology_transfer',
    ];

    protected $fillable = ['year', 'office', 'metric', 'value', 'assigned_value', 'office_value', 'updated_by'];

    protected function casts(): array
    {
        return [
            'year' => 'integer',
            'value' => 'integer',
            'assigned_value' => 'integer',
            'office_value' => 'integer',
        ];
    }

    /**
     * The success indicators an office reports, as configured in config('ories.target_metrics').
     *
     * @return list<string>
     */
    public static function metricsFor(string $office): array
    {
        $metrics = (array) config("ories.target_metrics.$office", []);

        return array_values(array_intersect($metrics, self::METRICS)) ?: ['proposals', 'ongoing', 'completed', 'publications'];
    }

    public static function label(string $metric, string $office): string
    {
        // The first three indicators name the office's kind of work
        if ($office !== 'research' && in_array($metric, ['proposals', 'ongoing', 'completed'], true)) {
            return ucfirst($metric === 'proposals' ? 'proposals' : $metric.' '.($office === 'extension' ? 'programs' : 'projects'));
        }

        return self::LABELS[$metric] ?? ucwords(str_replace('_', ' ', $metric));
    }

    /**
     * The effective target: the office's raised figure when it is higher, otherwise the assigned one. An indicator
     * the Vice President has not assigned has no target, whatever the office entered.
     */
    public static function effective(?int $assigned, ?int $office): ?int
    {
        if ($assigned === null) {
            return null;
        }

        return $office === null ? $assigned : max($assigned, $office);
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
