<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Tests\TestCase;

/**
 * The installation shows the name set in config('ories.brand'): ORIS for the Research-only capstone deployment,
 * ORIES-IS for the full deployment. Certificate serials keep the ORIES prefix either way.
 */
class BrandTest extends TestCase
{
    public function test_the_oris_brand_shows_no_ories_text_to_users(): void
    {
        config(['ories.brand' => 'oris']);

        $brand = $this->getJson('/api/lookups')->assertOk()->json('brand');
        $this->assertSame(['oris', 'ORIS', 'Office of Research Information System'], [$brand['key'], $brand['short'], $brand['long']]);

        $message = $this->postJson('/api/register', [
            'name' => 'Maria Santos', 'email' => 'maria.santos@evsu.edu.ph', 'password' => 'a-long-password-1', 'password_confirmation' => 'a-long-password-1',
            'personnel_type' => 'faculty', 'campus_id' => 1,
        ])->json('message');
        if ($message !== null) {
            $this->assertStringNotContainsString('ORIES', $message);
        }

        $this->actingAsUser('vp@evsu.edu.ph');
        $chart = json_encode($this->getJson('/api/org-chart')->assertOk()->json());
        $this->assertStringNotContainsString('ORIES', $chart);
    }

    public function test_the_ories_brand_restores_the_full_name(): void
    {
        config(['ories.brand' => 'ories']);

        $this->assertSame('ORIES-IS', $this->getJson('/api/lookups')->json('brand.short'));
    }

    public function test_an_unknown_brand_falls_back_to_oris(): void
    {
        config(['ories.brand' => 'something-else']);

        $this->assertSame('ORIS', $this->getJson('/api/lookups')->json('brand.short'));
    }

    public function test_apply_brand_renames_only_the_seeded_demo_text(): void
    {
        config(['ories.brand' => 'oris']);
        User::where('email', 'admin@evsu.edu.ph')->update(['name' => 'ORIES Technical Staff']);
        $demo = $this->submitProposal();
        $demo->forceFill(['abstract' => 'Fictional demonstration record for the ORIES-IS: Sample study.'])->saveQuietly();
        $own = $this->submitProposal('faculty@evsu.edu.ph', ['title' => 'Coastal Erosion Survey of Leyte Gulf']);
        $own->forceFill(['abstract' => 'A study the ORIES-IS helped us track.'])->saveQuietly();

        $this->artisan('ories:apply-brand')->assertSuccessful();

        $this->assertSame('Technical Staff', User::where('email', 'admin@evsu.edu.ph')->value('name'));
        $this->assertSame('Fictional demonstration record for the ORIS: Sample study.', $demo->fresh()->abstract);
        $this->assertSame('A study the ORIES-IS helped us track.', $own->fresh()->abstract);
    }
}
