<?php

use App\Support\Semester;
use Carbon\CarbonImmutable;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('certificates', function (Blueprint $table) {
            $table->string('academic_year', 9)->nullable()->after('issued_at'); // e.g. 2026-2027
            $table->string('semester', 10)->nullable()->after('academic_year'); // first, second, midyear
            $table->index(['academic_year', 'semester']);
        });

        // Certificates issued before terms were recorded take the term of their issue date
        DB::table('certificates')->whereNotNull('issued_at')->orderBy('id')->each(function ($row) {
            DB::table('certificates')->where('id', $row->id)->update(Semester::fromDate(CarbonImmutable::parse($row->issued_at)));
        });
    }

    public function down(): void
    {
        Schema::table('certificates', function (Blueprint $table) {
            $table->dropIndex(['academic_year', 'semester']);
            $table->dropColumn(['academic_year', 'semester']);
        });
    }
};
