<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Offices may no longer set a target the Vice President has not assigned. Targets that only an office
 * entered are removed; assigned targets and the office's raises on them are kept.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('targets')->whereNull('assigned_value')->delete();
    }

    public function down(): void
    {
        // The removed office-only targets cannot be restored
    }
};
