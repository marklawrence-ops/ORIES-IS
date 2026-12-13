<?php

namespace App\Support;

/**
 * The names an installation shows its users, set by config('ories.brand').
 *
 * 'oris' is the Office of Research Information System (the Research-only capstone deployment);
 * 'ories' is the full Office of Research, Innovation, and Extension Services Information System.
 * Internal names (config keys, environment variables, commands) do not change with the brand, and neither
 * do certificate serial numbers, which always carry the ORIES prefix of the parent office.
 */
class Brand
{
    private const BRANDS = [
        'oris' => [
            'short' => 'ORIS',
            'long' => 'Office of Research Information System',
            'office' => 'the Office of Research',
            'staff' => 'Office of Research staff',
        ],
        'ories' => [
            'short' => 'ORIES-IS',
            'long' => 'Office of Research, Innovation, and Extension Services Information System',
            'office' => 'the ORIES office',
            'staff' => 'ORIES staff',
        ],
    ];

    public static function key(): string
    {
        $key = (string) config('ories.brand', 'oris');

        return array_key_exists($key, self::BRANDS) ? $key : 'oris';
    }

    /** Short name, e.g. "ORIS". */
    public static function short(): string
    {
        return self::BRANDS[self::key()]['short'];
    }

    /** Spelled-out name, e.g. "Office of Research Information System". */
    public static function long(): string
    {
        return self::BRANDS[self::key()]['long'];
    }

    /** The office users deal with, for sentences: "the Office of Research". */
    public static function office(): string
    {
        return self::BRANDS[self::key()]['office'];
    }

    /** The office's staff, for sentences: "Office of Research staff". */
    public static function staff(): string
    {
        return self::BRANDS[self::key()]['staff'];
    }

    /** @return array{key: string, short: string, long: string, office: string, staff: string} */
    public static function toArray(): array
    {
        return ['key' => self::key(), ...self::BRANDS[self::key()]];
    }
}
