<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('targets', function (Blueprint $table) {
            // Target assigned by the Vice President for ORIES; the office may raise it but not lower it
            $table->unsignedInteger('assigned_value')->nullable()->after('value');
            // Target the office set for itself (used when it raises the assigned target, or none was assigned)
            $table->unsignedInteger('office_value')->nullable()->after('assigned_value');
            $table->foreignId('updated_by')->nullable()->after('office_value')->constrained('users')->nullOnDelete();
        });

        // Targets saved before assignment existed were set by the offices themselves
        DB::table('targets')->update(['office_value' => DB::raw('value')]);
    }

    public function down(): void
    {
        Schema::table('targets', function (Blueprint $table) {
            $table->dropConstrainedForeignId('updated_by');
            $table->dropColumn(['assigned_value', 'office_value']);
        });
    }
};
