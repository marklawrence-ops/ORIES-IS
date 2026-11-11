<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * Academic terms of the university. The academic year starts with the first semester; the
 * starting month of each term comes from config('ories.semester_starts').
 */
class Semester
{
    public const TERMS = ['first', 'second', 'midyear'];

    public const LABELS = [
        'first' => 'First Semester',
        'second' => 'Second Semester',
        'midyear' => 'Midyear Term',
    ];

    /**
     * The term a date falls in.
     *
     * @return array{academic_year: string, semester: string}
     */
    public static function fromDate(CarbonInterface $date): array
    {
        $starts = config('ories.semester_starts');
        $yearStart = $starts['first'];
        $startYear = $date->month >= $yearStart ? $date->year : $date->year - 1;

        // Months since the academic year began; the term is the last one that has started
        $offset = ($date->month - $yearStart + 12) % 12;
        $term = 'first';
        $best = -1;
        foreach (self::TERMS as $candidate) {
            $termOffset = ($starts[$candidate] - $yearStart + 12) % 12;
            if ($termOffset <= $offset && $termOffset > $best) {
                [$term, $best] = [$candidate, $termOffset];
            }
        }

        return ['academic_year' => $startYear.'-'.($startYear + 1), 'semester' => $term];
    }

    public static function current(): array
    {
        return self::fromDate(now());
    }

    public static function label(?string $academicYear, ?string $semester): ?string
    {
        if (! $academicYear || ! $semester) {
            return null;
        }

        return self::LABELS[$semester].', AY '.str_replace('-', '–', $academicYear);
    }

    /**
     * The current term and the ones before it, newest first, for pickers.
     *
     * @return list<array{academic_year: string, semester: string, label: string}>
     */
    public static function recent(int $count = 6): array
    {
        $options = [];
        $cursor = CarbonImmutable::now()->startOfMonth();
        while (count($options) < $count) {
            $term = self::fromDate($cursor);
            $key = $term['academic_year'].'|'.$term['semester'];
            if (! isset($options[$key])) {
                $options[$key] = [...$term, 'label' => self::label($term['academic_year'], $term['semester'])];
            }
            $cursor = $cursor->subMonth();
        }

        return array_values($options);
    }

    public static function isValidYear(string $academicYear): bool
    {
        if (! preg_match('/^(\d{4})-(\d{4})$/', $academicYear, $m)) {
            return false;
        }

        return (int) $m[2] === (int) $m[1] + 1;
    }
}
