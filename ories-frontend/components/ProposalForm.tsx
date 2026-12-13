'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import api, { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { useLookups } from '@/lib/hooks';
import { formatBytes, formatDate, formatPeso, OFFICE_LABELS, officeWork, roleLabel } from '@/lib/format';
import type { DuplicateMatch, Office, Project } from '@/lib/types';
import { FileInput } from './Attachments';
import { DuplicateMatches, MemberPicker, TagPicker, type MemberDraft, type TagDraft } from './ProjectFormParts';
import { Alert, Avatar, Button, Field, Input, Textarea } from './ui';

// Shown on the deliverable type cards
const OFFICE_CARDS: Record<Office, { blurb: string; icon: string }> = {
    research: { blurb: 'Academic study, paper, or investigation', icon: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5' },
    extension: { blurb: 'Community outreach, training, or service', icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
    innovation: { blurb: 'Technology, product, or process invention', icon: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3' },
};

/**
 * Submits a new proposal, corrects a returned one, or proposes changes to a verified record's details, in four
 * steps: details, Means of Verification, the duplicate-title crosscheck, and a final review.
 */
export default function ProposalForm({ existing, returnRemarks, wasWithdrawn = false, mode = existing ? 'resubmit' : 'new' }: {
    existing?: Project;
    returnRemarks?: string | null;
    // A proposal withdrawn before review must come back with a new file
    wasWithdrawn?: boolean;
    mode?: 'new' | 'resubmit' | 'change';
}) {
    const router = useRouter();
    const { user } = useAuth();
    const lookups = useLookups();
    const changing = mode === 'change';
    const filesRequired = !existing || changing || wasWithdrawn;
    const [step, setStep] = useState(0);
    const [form, setForm] = useState({
        title: existing?.title ?? '',
        office: (existing?.office ?? 'research') as Office,
        abstract: existing?.abstract ?? '',
        keywords: existing?.keywords ?? '',
        funding_source: existing?.funding_source ?? '',
        budget: existing?.budget ?? '',
        start_date: existing?.start_date ?? '',
        end_date: existing?.end_date ?? '',
        proposed_at: existing?.proposed_at ?? new Date().toISOString().slice(0, 10),
        remarks: '',
    });
    const [members, setMembers] = useState<MemberDraft[]>(
        existing?.members?.filter((m) => m.role !== 'lead').map((m) => ({ user_id: m.user_id ?? undefined, name: m.name })) ?? [],
    );
    const [tags, setTags] = useState<TagDraft[]>(
        existing?.tags?.map((t) => ({ type: t.type, unit_id: t.unit_id ?? undefined, campus_id: t.campus_id ?? undefined, label: t.label })) ?? [],
    );
    const [files, setFiles] = useState<File[]>([]);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    // Result of the last crosscheck, kept with the title it was run on
    const [check, setCheck] = useState<{ title: string; matches: DuplicateMatch[] } | null>(null);
    const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

    const offices = lookups?.offices ?? ['research'];
    // A change of details is crosschecked only when the title itself changes
    const crosscheckTitle = !changing || form.title.trim() !== existing?.title;
    const steps = [changing ? 'Record Details' : `${offices.length === 1 ? OFFICE_LABELS[offices[0]] : 'Proposal'} Details`, 'Upload MOV', 'Crosscheck', 'Submit'];

    // null while the check for the current title is still running
    const matches: DuplicateMatch[] | null = !crosscheckTitle ? [] : check?.title === form.title ? check.matches : null;

    // Run the Crosschecking Module when the crosscheck step opens with a title not yet checked
    useEffect(() => {
        if (step !== 2 || !crosscheckTitle || check?.title === form.title) return;
        const title = form.title;
        api.post('/projects/check-title', { title, ignore_id: existing?.id })
            .then((res) => setCheck({ title, matches: res.data.matches }))
            .catch(() => setCheck({ title, matches: [] }));
    }, [step, crosscheckTitle, form.title, existing?.id, check?.title]);

    const problem = (at: number): string => {
        if (at === 0) {
            if (!form.title.trim()) return 'Enter the full title.';
            if (!changing && !form.abstract.trim()) return 'Give a brief description or abstract.';
            if (form.start_date && form.end_date && form.end_date < form.start_date) return 'The end date cannot be before the start date.';
        }
        if (at === 1) {
            if (filesRequired && files.length === 0) {
                return changing ? 'Attach the approval or memo for this change as the Means of Verification.' : 'Attach the proposal document as the Means of Verification.';
            }
            if (changing && !form.remarks.trim()) return 'Give the reason for the change.';
        }
        return '';
    };

    const next = () => {
        const message = problem(step);
        setError(message);
        if (!message) setStep(step + 1);
    };

    const submit = async () => {
        const message = problem(0) || problem(1);
        if (message) {
            setError(message);
            return;
        }
        setError('');
        setSaving(true);

        const body = new FormData();
        Object.entries(form).forEach(([k, v]) => {
            if (changing && (k === 'office' || k === 'proposed_at')) return;
            // A change of details sends cleared fields too, so a value can be removed
            if (v !== '' || changing) body.append(k, v);
        });
        members.forEach((m, i) => {
            if (m.user_id) body.append(`members[${i}][user_id]`, String(m.user_id));
            body.append(`members[${i}][name]`, m.name);
        });
        tags.forEach((t, i) => {
            body.append(`tags[${i}][type]`, t.type);
            if (t.unit_id) body.append(`tags[${i}][unit_id]`, String(t.unit_id));
            if (t.campus_id) body.append(`tags[${i}][campus_id]`, String(t.campus_id));
            body.append(`tags[${i}][label]`, t.label);
        });
        files.forEach((f) => body.append('files[]', f));

        try {
            const url = changing && existing ? `/projects/${existing.id}/details` : existing ? `/projects/${existing.id}` : '/projects';
            const res = await api.post(url, body);
            router.push(`/projects/${existing?.id ?? res.data.project.id}`);
        } catch (err) {
            setError(errorMessage(err));
            setSaving(false);
        }
    };

    return (
        <div className="space-y-5">
            <Stepper steps={steps} current={step} onPick={(i) => i < step && setStep(i)} />

            <div className="glass-card mx-auto max-w-[460px] space-y-5 rounded-[24px] p-5 sm:max-w-[560px] sm:p-6">
                {returnRemarks && <Alert tone="amber"><strong>Returned by {BRAND.officeName}:</strong> {returnRemarks}</Alert>}
                {wasWithdrawn && step === 0 && <Alert tone="amber">You withdrew this proposal before review. Correct it and attach the right proposal document before resubmitting.</Alert>}
                {changing && step === 0 && (
                    <Alert tone="blue">
                        Edit only what has changed, such as an approved extension or a change of members. The record keeps its current details until {BRAND.office} verifies the change against the file you attach.
                    </Alert>
                )}
                {error && <Alert>{error}</Alert>}

                {step === 0 && (
                    <div className="space-y-4">
                        {!changing && (
                            <div>
                                <span className="field-label block">Deliverable type</span>
                                <div className={`mt-2 grid gap-2 ${offices.length === 1 ? 'grid-cols-1' : 'grid-cols-3'}`}>
                                    {offices.map((o) => (
                                        <button key={o} type="button" onClick={() => set('office', o)}
                                            className={`choice-card flex flex-col items-center gap-1 px-3 py-3 text-center ${form.office === o ? 'choice-card-active' : ''}`}>
                                            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={OFFICE_CARDS[o].icon} /></svg>
                                            <span className="text-[13px] font-semibold">{OFFICE_LABELS[o]}</span>
                                            <span className="text-[10.5px] font-normal leading-tight text-gray-500">{OFFICE_CARDS[o].blurb}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        <Field label="Full title *" hint="Use the exact title as it appears in your paper or report.">
                            <Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder={`Enter the complete title of your ${officeWork(lookups?.offices)} proposal…`} />
                        </Field>
                        <div className="grid gap-4 sm:grid-cols-2">
                            {!changing && <Field label="Date proposed"><Input type="date" value={form.proposed_at} onChange={(e) => set('proposed_at', e.target.value)} /></Field>}
                            <Field label="Keywords" hint="Comma-separated"><Input value={form.keywords} onChange={(e) => set('keywords', e.target.value)} placeholder="e.g., rice, salinity, Leyte" /></Field>
                        </div>
                        <Field label={changing ? 'Brief description / abstract' : 'Brief description / abstract *'}>
                            <Textarea rows={4} value={form.abstract} onChange={(e) => set('abstract', e.target.value)} placeholder="Provide a brief description of your study: objectives, methodology, and expected outcomes…" />
                        </Field>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Funding source"><Input value={form.funding_source} onChange={(e) => set('funding_source', e.target.value)} placeholder="e.g., EVSU Internal Fund" /></Field>
                            <Field label="Budget (PHP)"><Input type="number" min="0" step="0.01" value={form.budget} onChange={(e) => set('budget', e.target.value)} /></Field>
                            <Field label={changing ? 'Start date' : 'Target start'}><Input type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
                            <Field label={changing ? 'End date' : 'Target end'}><Input type="date" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} /></Field>
                        </div>
                        <Field label="Co-proponents / members" hint="You are recorded as the lead. Members with accounts are credited in their dashboards and reports.">
                            <MemberPicker members={members} onChange={setMembers} />
                        </Field>
                        <Field label="Credited colleges, campuses, and partner agencies">
                            <TagPicker tags={tags} onChange={setTags} campuses={lookups?.campuses ?? []} />
                        </Field>
                        <div className="flex items-center gap-3 rounded-2xl bg-brand-50/70 px-3 py-2.5">
                            <Avatar name={user.name} />
                            <div className="min-w-0 leading-tight">
                                <p className="truncate text-[13px] font-semibold text-gray-900">{user.name}</p>
                                <p className="truncate text-[11px] text-gray-500">{[user.position || roleLabel(user.role, user.office), user.campus ? `EVSU ${user.campus.name}` : null].filter(Boolean).join(' · ')}</p>
                            </div>
                            <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.14em] text-gray-400">Lead</span>
                        </div>
                    </div>
                )}

                {step === 1 && (
                    <div className="space-y-4">
                        <Field label={changing ? 'Approval, memo, or other proof of the change *' : existing && !wasWithdrawn ? 'Additional or corrected files' : 'Proposal document and supporting files *'}>
                            <FileInput files={files} onChange={setFiles} required={filesRequired} />
                        </Field>
                        {changing ? (
                            <Field label="Reason for the change *" hint="Shown to the verifier, e.g., “Six-month extension approved by the University Research Council.”">
                                <Textarea value={form.remarks} onChange={(e) => set('remarks', e.target.value)} />
                            </Field>
                        ) : (
                            <Field label="Note to the verifier (optional)"><Textarea value={form.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
                        )}
                        <Alert tone="blue">Files are stored on the university server and become visible to others only after {BRAND.staff} verify them. You can always view your own uploads.</Alert>
                    </div>
                )}

                {step === 2 && (
                    <div className="space-y-3">
                        <p className="field-label">Duplicate-title check</p>
                        <p className="text-sm font-semibold text-gray-900">“{form.title}”</p>
                        {matches === null ? (
                            <p className="py-6 text-center text-sm text-gray-500">Comparing the title with the records on file…</p>
                        ) : !crosscheckTitle ? (
                            <Alert tone="green">The title is unchanged, so it is not checked again.</Alert>
                        ) : matches.length === 0 ? (
                            <Alert tone="green">No similar titles were found. You can continue.</Alert>
                        ) : (
                            <Alert tone="amber">
                                <p className="font-medium">Possible duplicate title{matches.length > 1 ? 's' : ''} found</p>
                                <p className="text-xs">You may still submit. {BRAND.staff.charAt(0).toUpperCase() + BRAND.staff.slice(1)} will review the similarity before verifying your proposal.</p>
                                <DuplicateMatches matches={matches} />
                            </Alert>
                        )}
                        <p className="text-[11px] text-gray-500">Titles are compared with the Jaro-Winkler measure, including a word-order-insensitive comparison; a score of {Math.round((lookups?.duplicate_threshold ?? 0.85) * 100)}% or more is flagged.</p>
                    </div>
                )}

                {step === 3 && (
                    <div className="space-y-3">
                        <p className="field-label">Review before submitting</p>
                        <dl className="divide-y divide-gray-100 text-sm">
                            <Row label="Title" value={form.title} />
                            {!changing && <Row label="Type" value={OFFICE_LABELS[form.office]} />}
                            {!changing && <Row label="Date proposed" value={formatDate(form.proposed_at)} />}
                            <Row label="Period" value={form.start_date || form.end_date ? `${formatDate(form.start_date)} – ${formatDate(form.end_date)}` : '—'} />
                            <Row label="Funding" value={[form.funding_source, form.budget ? formatPeso(form.budget) : ''].filter(Boolean).join(' · ') || '—'} />
                            <Row label="Members" value={members.length ? members.map((m) => m.name).join(', ') : 'You only'} />
                            <Row label="Credited" value={tags.length ? tags.map((t) => t.label).join(', ') : '—'} />
                            <Row label="Files" value={files.length ? files.map((f) => `${f.name} (${formatBytes(f.size)})`).join(', ') : '—'} />
                            <Row label="Crosscheck" value={!matches || matches.length === 0 ? 'No similar titles' : `${matches.length} possible duplicate(s) flagged`} />
                        </dl>
                        <p className="text-[11px] text-gray-500">The record becomes official once {BRAND.office} verifies it. You will be notified of the decision.</p>
                    </div>
                )}

                <div className="flex items-center justify-between gap-3 border-t border-gray-100 pt-4">
                    <Button type="button" variant="secondary" onClick={() => (step === 0 ? router.back() : setStep(step - 1))}>{step === 0 ? 'Cancel' : '‹ Back'}</Button>
                    {step < 3 ? (
                        <Button type="button" className="min-w-40" onClick={next} disabled={step === 2 && matches === null}>Continue ›</Button>
                    ) : (
                        <Button type="button" className="min-w-40" onClick={submit} disabled={saving}>
                            {saving ? 'Submitting…' : changing ? 'Submit changes for verification' : existing ? 'Resubmit for verification' : 'Submit for verification'}
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return (
        <div className="grid grid-cols-[110px_1fr] gap-3 py-2">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-gray-500">{label}</dt>
            <dd className="break-words text-gray-900">{value}</dd>
        </div>
    );
}

function Stepper({ steps, current, onPick }: { steps: string[]; current: number; onPick: (i: number) => void }) {
    return (
        <ol className="mx-auto flex max-w-[640px] items-start" aria-label="Steps">
            {steps.map((label, i) => (
                <li key={label} className={`flex items-start ${i < steps.length - 1 ? 'flex-1' : ''}`}>
                    <button type="button" onClick={() => onPick(i)} className="flex flex-col items-center gap-1.5" aria-current={i === current ? 'step' : undefined}>
                        <span className={`step-dot ${i === current ? 'step-dot-active' : i < current ? 'step-dot-done' : ''}`}>{i < current ? '✓' : i + 1}</span>
                        <span className={`whitespace-nowrap text-[10.5px] ${i === current ? 'font-semibold text-brand-700' : 'text-gray-500'}`}>{label}</span>
                    </button>
                    {i < steps.length - 1 && <span className="step-line mx-2 mt-[15px]" />}
                </li>
            ))}
        </ol>
    );
}
