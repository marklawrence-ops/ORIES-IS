<?php

namespace Tests\Feature;

use App\Models\Target;
use Tests\TestCase;

/**
 * The installation serves only the offices enabled in config('ories.offices') (the Research office by
 * default), each office reports its own target indicators, and only the Vice President sets targets,
 * which an office may raise but not lower.
 */
class ResearchScopeAndTargetsTest extends TestCase
{
    private function researchOnly(): void
    {
        config(['ories.offices' => ['research']]);
    }

    private function saveTargets(array $targets, string $office = 'research')
    {
        return $this->putJson('/api/targets', ['year' => now()->year, 'office' => $office, 'targets' => $targets]);
    }

    public function test_research_only_installation_lists_and_accepts_only_the_research_office(): void
    {
        $this->researchOnly();

        $this->assertSame(['research'], $this->getJson('/api/lookups')->assertOk()->json('offices'));

        $this->actingAsUser('faculty@evsu.edu.ph');
        $this->post('/api/projects', [
            'title' => 'Bamboo Composite Panels for Classrooms', 'office' => 'innovation', 'abstract' => 'Test.', 'files' => [$this->mov()],
        ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('office');

        $types = collect($this->getJson('/api/reports')->assertOk()->json('types'));
        $this->assertSame('List of Research Records', $types->firstWhere('key', 'projects')['label']);

        $this->actingAsUser('vp@evsu.edu.ph');
        $dashboard = $this->getJson('/api/dashboard')->assertOk()->json();
        $this->assertSame(['research'], array_column($dashboard['targets']['offices'], 'office'));
        $this->assertSame(['active_research'], array_column($dashboard['people'], 'key'));

        $offices = collect($this->getJson('/api/org-chart')->assertOk()->json('children.0.children'))
            ->pluck('id')->filter(fn ($id) => str_starts_with($id, 'office-'))->values()->all();
        $this->assertSame(['office-research'], $offices);
    }

    public function test_enabling_more_offices_adds_them_back_without_code_changes(): void
    {
        config(['ories.offices' => ['research', 'extension']]);
        $this->actingAsUser('vp@evsu.edu.ph');

        $this->assertSame(['research', 'extension'], $this->getJson('/api/lookups')->json('offices'));
        $types = collect($this->getJson('/api/reports')->json('types'));
        $this->assertSame('List of Research and Extension Records', $types->firstWhere('key', 'projects')['label']);
    }

    public function test_the_research_office_counts_its_own_indicators(): void
    {
        $project = $this->submitProposal();
        $this->verifyPending($project);
        $date = now()->toDateString();
        $project->outcomes()->createMany([
            ['type' => 'presentation', 'title' => 'Paper at a regional conference', 'date' => $date],
            ['type' => 'publication', 'title' => 'Journal article', 'indexing' => 'scopus', 'date' => $date, 'citations' => 7],
            ['type' => 'policy', 'title' => 'Adopted by a partner LGU', 'date' => $date],
        ]);
        Target::create(['year' => now()->year, 'office' => 'research', 'metric' => 'citations', 'value' => 10, 'assigned_value' => 10]);

        $this->actingAsUser('director.research@evsu.edu.ph');
        $metrics = collect($this->getJson('/api/targets')->assertOk()->json('offices.0.metrics'));
        $this->assertSame(config('ories.target_metrics.research'), $metrics->pluck('metric')->all());
        $this->assertSame('Paper Presentations', $metrics->firstWhere('metric', 'presentations')['label']);

        $progress = collect($this->getJson('/api/dashboard')->json('targets.offices.0.metrics'))->keyBy('metric');
        $this->assertSame(7, $progress['citations']['actual']);
        $this->assertEquals(70, $progress['citations']['rate']);

        $all = collect($this->getJson('/api/reports/opcr?office=research')->assertOk()->json('rows'))->keyBy('metric');
        $this->assertSame(1, $all['Paper Presentations']['accomplished']);
        $this->assertSame(1, $all['Utilized Outputs']['accomplished']);
        $this->assertSame(1, $all['Scopus-Indexed Publications']['accomplished']);
    }

    public function test_the_vp_assigns_targets_that_the_office_may_raise_but_not_lower(): void
    {
        $vp = $this->actingAsUser('vp@evsu.edu.ph');
        $this->saveTargets(['publications' => 5])->assertOk();
        $target = Target::where('metric', 'publications')->firstOrFail();
        $this->assertSame([5, null, 5, $vp->id], [$target->assigned_value, $target->office_value, $target->value, $target->updated_by]);

        $director = $this->actingAsUser('director.research@evsu.edu.ph');
        $this->saveTargets(['publications' => 4])->assertUnprocessable()->assertJsonValidationErrors('targets.publications');
        $this->assertSame(5, $target->fresh()->value);

        $this->saveTargets(['publications' => 7])->assertOk();
        $target->refresh();
        $this->assertSame([5, 7, 7, $director->id], [$target->assigned_value, $target->office_value, $target->value, $target->updated_by]);

        // Lowering the assigned target keeps the office's higher commitment; raising it above lifts the target
        $this->actingAsUser('vp@evsu.edu.ph');
        $this->saveTargets(['publications' => 3])->assertOk();
        $this->assertSame(7, $target->fresh()->value);
        $this->saveTargets(['publications' => 9])->assertOk();
        $this->assertSame(9, $target->fresh()->value);

        // Clearing the office's own figure falls back to the assigned target
        $this->actingAsUser('staff.research@evsu.edu.ph');
        $this->saveTargets(['publications' => null])->assertOk();
        $this->assertSame([9, null, 9], [$target->fresh()->assigned_value, $target->fresh()->office_value, $target->fresh()->value]);

        $row = collect($this->getJson('/api/targets')->json('offices.0'));
        $this->assertFalse($row['can_assign']);
        $this->assertTrue($row['can_raise']);
        // The last change, clearing the office's figure, was the Research staff's
        $this->assertSame('Joanna R. Dela Peña', collect($row['metrics'])->firstWhere('metric', 'publications')['updated_by']);
    }

    public function test_only_the_vp_and_the_offices_own_staff_and_director_set_targets(): void
    {
        foreach (['faculty@evsu.edu.ph', 'head@evsu.edu.ph', 'oup@evsu.edu.ph', 'staff.extension@evsu.edu.ph'] as $email) {
            $this->actingAsUser($email);
            $this->saveTargets(['proposals' => 3])->assertForbidden();
        }
        $this->actingAsUser('director.research@evsu.edu.ph');
        $this->saveTargets(['proposals' => 3], 'extension')->assertForbidden();
        $this->assertSame(0, Target::count());

        // The technical staff, not assigned to one office, may raise any office's assigned targets
        $this->actingAsUser('vp@evsu.edu.ph');
        $this->saveTargets(['proposals' => 3], 'extension')->assertOk();
        $this->actingAsUser('admin@evsu.edu.ph');
        $this->saveTargets(['proposals' => 4], 'extension')->assertOk();
        $this->assertSame(4, Target::where('office', 'extension')->value('value'));
    }

    public function test_an_office_cannot_set_a_target_the_vp_has_not_assigned(): void
    {
        $this->actingAsUser('vp@evsu.edu.ph');
        $this->saveTargets(['publications' => 5])->assertOk();

        $this->actingAsUser('director.research@evsu.edu.ph');
        $this->saveTargets(['publications' => 6, 'citations' => 20])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('targets.citations')
            ->assertJsonMissingValidationErrors('targets.publications');
        // Nothing is saved when any indicator is refused
        $this->assertSame(5, Target::where('metric', 'publications')->value('value'));
        $this->assertFalse(Target::where('metric', 'citations')->exists());

        // Leaving unassigned indicators empty is accepted
        $this->saveTargets(['publications' => 6, 'citations' => null])->assertOk();
        $this->assertSame(6, Target::where('metric', 'publications')->value('value'));
    }

    public function test_clearing_an_assignment_removes_the_target_and_the_offices_raise(): void
    {
        $this->actingAsUser('vp@evsu.edu.ph');
        $this->saveTargets(['publications' => 5])->assertOk();
        $this->actingAsUser('director.research@evsu.edu.ph');
        $this->saveTargets(['publications' => 8])->assertOk();

        $this->actingAsUser('vp@evsu.edu.ph');
        $this->saveTargets(['publications' => null])->assertOk();
        $this->assertFalse(Target::where('metric', 'publications')->exists());
        $this->assertSame([], collect($this->getJson('/api/dashboard')->json('targets.offices.0.metrics'))->pluck('metric')->all());
    }

    public function test_an_office_only_figure_is_not_a_target(): void
    {
        $this->assertNull(Target::effective(null, 12));
        $this->assertSame(12, Target::effective(10, 12));
        $this->assertSame(10, Target::effective(10, null));
    }
}
