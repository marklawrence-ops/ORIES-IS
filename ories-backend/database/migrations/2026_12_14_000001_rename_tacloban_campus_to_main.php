<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The Tacloban campus is listed as "Main": at EVSU the main campus is the Tacloban campus.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('campuses')->where('code', 'TAC')->orWhere('name', 'Tacloban (Main)')->update(['name' => 'Main']);
    }

    public function down(): void
    {
        DB::table('campuses')->where('code', 'TAC')->update(['name' => 'Tacloban (Main)']);
    }
};
