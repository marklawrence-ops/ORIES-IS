<?php

namespace Tests\Feature;

use App\Models\Certificate;
use App\Models\Project;
use App\Models\Target;
use App\Support\Semester;
use Carbon\CarbonImmutable;
use Tests\TestCase;

class SemesterCertificatesTest extends TestCase
{
    private function completedProject(): Project
    {
        $project = $this->submitProposal();
        $this->verifyPending($project);

        foreach (['ongoing', 'completed'] as $stage) {
            $this->actingAsUser('faculty@evsu.edu.ph');
            $this->post("/api/projects/{$project->id}/updates", ['type' => 'stage', 'to_stage' => $stage, 'files' => [$this->mov()]], ['Accept' => 'application/json'])
                ->assertCreated();
            $this->verifyPending($project);
        }

        return $project->fresh();
    }

    private function requestAll(Project $project, array $types): array
    {
        $this->actingAsUser('faculty@evsu.edu.ph');
        foreach ($types as $type) {
            if ($type === 'publication') {
                // The record has no publication outcome, so this request is created directly
                Certificate::create(['project_id' => $project->id, 'user_id' => $project->lead_id, 'type' => $type, 'purpose' => 'promotion', 'status' => 'requested']);

                continue;
            }
            $this->postJson('/api/certificates', ['project_id' => $project->id, 'type' => $type, 'purpose' => 'promotion'])->assertCreated();
        }

        return Certificate::orderBy('id')->get()->all();
    }

    public function test_dates_fall_in_the_right_academic_term(): void
    {
        $cases = [
            '2026-11-11' => ['2026-2027', 'first'],
            '2027-02-15' => ['2026-2027', 'second'],
            '2027-07-01' => ['2026-2027', 'midyear'],
            '2027-08-01' => ['2027-2028', 'first'],
        ];
        foreach ($cases as $date => [$year, $term]) {
            $this->assertSame(['academic_year' => $year, 'semester' => $term], Semester::fromDate(CarbonImmutable::parse($date)), $date);
        }
        $this->assertSame('Second Semester, AY 2026–2027', Semester::label('2026-2027', 'second'));
    }

    public function test_vp_and_administrator_can_issue_certificates_but_other_directors_cannot(): void
    {
        $project = $this->completedProject();
        [$first, $second, $third] = $this->requestAll($project, ['completion', 'participation', 'publication']);

        foreach (['staff.research@evsu.edu.ph', 'director.extension@evsu.edu.ph', 'oup@evsu.edu.ph', 'head@evsu.edu.ph'] as $email) {
            $this->actingAsUser($email);
            $this->postJson("/api/certificates/{$first->id}/issue")->assertForbidden();
        }

        $this->actingAsUser('vp@evsu.edu.ph');
        $this->postJson("/api/certificates/{$first->id}/issue")->assertOk();
        $this->actingAsUser('admin@evsu.edu.ph');
        $this->postJson("/api/certificates/{$second->id}/issue")->assertOk();
        $this->postJson("/api/certificates/{$third->id}/decline", ['remarks' => 'No publication yet.'])->assertOk();

        $current = Semester::current();
        $this->assertSame($current['academic_year'], $first->fresh()->academic_year);
        $this->assertSame($current['semester'], $first->fresh()->semester);
        $this->assertSame('vp@evsu.edu.ph', $first->fresh()->issuer->email);
        $this->assertSame('admin@evsu.edu.ph', $second->fresh()->issuer->email);
    }

    public function test_certificates_are_issued_in_a_batch_for_a_chosen_semester(): void
    {
        $project = $this->completedProject();
        [$first, $second] = $this->requestAll($project, ['completion', 'participation']);

        $this->actingAsUser('director.research@evsu.edu.ph');
        $this->postJson('/api/certificates/issue-batch', ['ids' => [$first->id, $second->id], 'academic_year' => '2026-2028', 'semester' => 'first'])
            ->assertJsonValidationErrors('academic_year');
        $this->postJson('/api/certificates/issue-batch', ['ids' => [$first->id, $second->id], 'academic_year' => '2025-2026', 'semester' => 'second'])
            ->assertOk();

        foreach ([$first, $second] as $certificate) {
            $certificate->refresh();
            $this->assertSame('issued', $certificate->status);
            $this->assertSame('Second Semester, AY 2025–2026', $certificate->semester_label);
        }

        // A second batch with an already issued certificate is refused as a whole
        $this->postJson('/api/certificates/issue-batch', ['ids' => [$first->id]])->assertUnprocessable();

        $this->actingAsUser('director.extension@evsu.edu.ph');
        $this->postJson('/api/certificates/issue-batch', ['ids' => [$first->id]])->assertForbidden();
    }

    public function test_certificates_can_be_searched_filtered_by_semester_and_sorted(): void
    {
        $project = $this->completedProject();
        [$first, $second, $third] = $this->requestAll($project, ['completion', 'participation', 'publication']);

        $this->actingAsUser('director.research@evsu.edu.ph');
        $this->postJson("/api/certificates/{$first->id}/issue", ['academic_year' => '2025-2026', 'semester' => 'second'])->assertOk();
        $this->postJson("/api/certificates/{$second->id}/issue", ['academic_year' => '2026-2027', 'semester' => 'first'])->assertOk();

        $this->actingAsUser('vp@evsu.edu.ph');
        $response = $this->getJson('/api/certificates?academic_year=2025-2026&semester=second')->assertOk();
        $this->assertSame([$first->id], array_column($response->json('data'), 'id'));
        $this->assertSame(['2026-2027', '2025-2026'], array_column($response->json('terms'), 'academic_year'));
        $this->assertTrue($response->json('can_issue'));

        $serial = $second->fresh()->serial_no;
        $this->assertSame([$second->id], array_column($this->getJson('/api/certificates?q='.strtolower($serial))->json('data'), 'id'));
        $this->assertCount(3, $this->getJson('/api/certificates?q='.urlencode(strtolower(substr($project->title, 0, 12))))->json('data'));
        $this->assertSame([$third->id], array_column($this->getJson('/api/certificates?status=requested')->json('data'), 'id'));
        $this->assertTrue($this->getJson('/api/certificates?status=requested')->json('data.0.can_decide'));

        $serials = array_column($this->getJson('/api/certificates?status=issued&sort=serial')->json('data'), 'serial_no');
        $sorted = $serials;
        sort($sorted);
        $this->assertSame($sorted, $serials);

        // Faculty see only their own certificates and cannot decide them
        $this->actingAsUser('faculty@evsu.edu.ph');
        $response = $this->getJson('/api/certificates')->assertOk();
        $this->assertFalse($response->json('can_issue'));
        $this->assertFalse(collect($response->json('data'))->contains('can_decide', true));
    }

    public function test_dashboard_shows_target_progress_and_university_figures_for_the_vp(): void
    {
        $project = $this->submitProposal();
        $this->verifyPending($project);
        Target::create(['year' => now()->year, 'office' => 'research', 'metric' => 'proposals', 'value' => 4]);

        $this->actingAsUser('director.research@evsu.edu.ph');
        $targets = $this->getJson('/api/dashboard')->assertOk()->json('targets');
        $this->assertSame(['research'], array_column($targets['offices'], 'office'));
        $proposals = collect($targets['offices'][0]['metrics'])->firstWhere('metric', 'proposals');
        $this->assertSame(4, $proposals['target']);
        $this->assertSame(1, $proposals['actual']);
        $this->assertEquals(25, $proposals['rate']);
        $this->assertNull($this->getJson('/api/dashboard')->json('executive'));

        $this->actingAsUser('vp@evsu.edu.ph');
        $dashboard = $this->getJson('/api/dashboard')->assertOk()->json();
        $this->assertSame(['research', 'innovation', 'extension'], array_column($dashboard['targets']['offices'], 'office'));
        // The VP assigns office targets, so the dashboard offers the targets page
        $this->assertTrue($dashboard['targets']['can_edit']);
        $research = collect($dashboard['executive']['offices'])->firstWhere('office', 'research');
        $this->assertSame(1, $research['records']);
        $this->assertSame(0, $dashboard['executive']['verification']['pending']);
        $this->assertSame(1, $dashboard['executive']['verification']['verified_30_days']);
        $this->assertCount(4, $dashboard['executive']['certificates']['terms']);

        $this->actingAsUser('faculty@evsu.edu.ph');
        $dashboard = $this->getJson('/api/dashboard')->assertOk()->json();
        $this->assertNull($dashboard['targets']);
        $this->assertNull($dashboard['executive']);
    }
}
