<?php

namespace Tests\Feature;

use App\Models\Project;
use Tests\TestCase;

class DashboardWidgetsTest extends TestCase
{
    private function publishedProject(): Project
    {
        $project = $this->submitProposal();
        $this->verifyPending($project);

        $this->actingAsUser('faculty@evsu.edu.ph');
        $this->post("/api/projects/{$project->id}/updates", [
            'type' => 'outcome',
            'outcome' => ['type' => 'publication', 'title' => 'Article', 'indexing' => 'scopus', 'date' => now()->toDateString()],
            'files' => [$this->mov()],
        ], ['Accept' => 'application/json'])->assertCreated();
        $this->verifyPending($project);

        return $project;
    }

    /** The records a widget figure opens: its list filtered by the widget's, the row's, and the series' filters. */
    private function drill(array $chart, string $row, string $series): array
    {
        $r = collect($chart['rows'])->firstWhere('key', $row);
        $s = collect($chart['series'])->firstWhere('key', $series);

        return ['scope' => 'responsibility', ...$chart['filters'], ...$r['filters'], ...$s['filters']];
    }

    public function test_each_role_gets_its_default_layout_with_every_permitted_widget(): void
    {
        $this->actingAsUser('faculty@evsu.edu.ph');
        $faculty = $this->getJson('/api/dashboard/layout')->assertOk()->json();
        $visible = collect($faculty['layout'])->where('visible', true)->pluck('key')->all();
        $this->assertSame(['kpis', 'campus', 'stage', 'outputs', 'recent', 'trend'], $visible);
        $this->assertFalse($faculty['customized']);
        // Faculty may add charts but not leadership panels
        $keys = collect($faculty['layout'])->pluck('key');
        $this->assertTrue($keys->contains('indexing'));
        $this->assertFalse($keys->contains('executive'));
        $this->assertFalse($keys->contains('target_progress'));

        $this->actingAsUser('vp@evsu.edu.ph');
        $vp = $this->getJson('/api/dashboard/layout')->assertOk()->json();
        $this->assertContains('executive', collect($vp['layout'])->where('visible', true)->pluck('key'));
    }

    public function test_layout_is_saved_per_user_cleaned_and_reset(): void
    {
        $this->actingAsUser('faculty@evsu.edu.ph');
        $saved = $this->putJson('/api/dashboard/layout', ['layout' => [
            ['key' => 'indexing', 'visible' => true, 'size' => 'wide', 'chart' => 'table', 'year' => 2026],
            ['key' => 'stage', 'visible' => false],
            ['key' => 'executive', 'visible' => true],       // not permitted for faculty
            ['key' => 'indexing', 'visible' => false],       // duplicate
            ['key' => 'campus', 'visible' => true, 'chart' => 'line'],   // line is not offered for this chart
        ]])->assertOk()->json();

        $layout = collect($saved['layout']);
        $this->assertTrue($saved['customized']);
        $this->assertSame(['indexing', 'stage', 'campus'], $layout->take(3)->pluck('key')->all());
        $this->assertSame(['key' => 'indexing', 'visible' => true, 'size' => 'wide', 'chart' => 'table', 'year' => 2026, 'campus_id' => null], $layout[0]);
        $this->assertFalse($layout[1]['visible']);
        $this->assertSame('bar', $layout[2]['chart']);
        $this->assertFalse($layout->contains('key', 'executive'));
        // Widgets the saved layout left out stay available, hidden
        $this->assertFalse($layout->firstWhere('key', 'kpis')['visible']);

        // Another user is unaffected
        $this->actingAsUser('head@evsu.edu.ph');
        $this->assertFalse($this->getJson('/api/dashboard/layout')->json('customized'));

        $this->actingAsUser('faculty@evsu.edu.ph');
        $this->assertSame('indexing', $this->getJson('/api/dashboard/layout')->json('layout.0.key'));
        $reset = $this->deleteJson('/api/dashboard/layout')->assertOk()->json();
        $this->assertFalse($reset['customized']);
        $this->assertSame('kpis', $reset['layout'][0]['key']);
    }

    public function test_chart_figures_open_lists_with_the_same_records(): void
    {
        $project = $this->publishedProject();
        $this->submitProposal('faculty@evsu.edu.ph', ['title' => 'Pending proposal not counted']);
        $year = now()->year;

        $this->actingAsUser('vp@evsu.edu.ph');

        $stage = $this->getJson('/api/dashboard/widgets/stage')->assertOk()->json();
        $this->assertSame(1, collect($stage['rows'])->firstWhere('key', 'proposal')['values']['total']);
        $list = $this->getJson('/api/projects?'.http_build_query($this->drill($stage, 'proposal', 'total')))->json('data');
        $this->assertSame([$project->id], array_column($list, 'id'));

        $campus = $this->getJson('/api/dashboard/widgets/campus')->assertOk()->json();
        $row = (string) $project->campus_id;
        $this->assertSame(1, collect($campus['rows'])->firstWhere('key', $row)['values']['proposal']);
        $list = $this->getJson('/api/projects?'.http_build_query($this->drill($campus, $row, 'proposal')))->json('data');
        $this->assertSame([$project->id], array_column($list, 'id'));

        $outcomes = $this->getJson('/api/dashboard/widgets/outcomes')->assertOk()->json();
        $this->assertSame(1, collect($outcomes['rows'])->firstWhere('key', (string) $year)['values']['publication']);
        $list = $this->getJson('/api/projects?'.http_build_query($this->drill($outcomes, (string) $year, 'publication')))->json('data');
        $this->assertSame([$project->id], array_column($list, 'id'));
        // Last year had no publications, and its list is empty too
        $this->assertSame([], $this->getJson('/api/projects?'.http_build_query($this->drill($outcomes, (string) ($year - 1), 'publication')))->json('data'));

        $indexing = $this->getJson("/api/dashboard/widgets/indexing?year={$year}")->assertOk()->json();
        $this->assertSame(1, collect($indexing['rows'])->firstWhere('key', 'scopus')['values']['total']);
        $this->assertSame(0, $this->getJson('/api/dashboard/widgets/indexing?year='.($year - 1))->json('rows.0.values.total'));

        $this->getJson('/api/dashboard/widgets/turnaround')->assertOk()->assertJsonPath('rows.5.note', '2 decided');
        $this->getJson('/api/dashboard/widgets/trend')->assertOk()->assertJsonPath('rows.4.values.proposals', 1);
        $this->getJson('/api/dashboard/widgets/college')->assertOk()->assertJsonPath('rows.0.values.proposal', 1);
        $this->getJson('/api/dashboard/widgets/certificates')->assertOk()->assertJsonCount(4, 'rows');
    }

    public function test_widget_data_follows_role_scope_and_permissions(): void
    {
        $this->publishedProject();

        // The Extension staff see no Research records
        $this->actingAsUser('staff.extension@evsu.edu.ph');
        $this->assertSame(0, collect($this->getJson('/api/dashboard/widgets/stage')->json('rows'))->sum('values.total'));

        // Faculty cannot load leadership widgets, and panels have no chart data
        $this->actingAsUser('faculty@evsu.edu.ph');
        $this->getJson('/api/dashboard/widgets/turnaround')->assertNotFound();
        $this->getJson('/api/dashboard/widgets/kpis')->assertNotFound();
        $this->getJson('/api/dashboard/widgets/nonsense')->assertNotFound();
    }
}
