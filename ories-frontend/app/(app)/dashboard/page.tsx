'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import api, { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { useApi, useLookups } from '@/lib/hooks';
import { OFFICE_LABELS, officeWork, roleLabel, VERIFICATION_LABELS } from '@/lib/format';
import type { LayoutEntry, LayoutResponse } from '@/lib/dashboard';
import type { Office, Project, Stage, VerificationStatus } from '@/lib/types';
import { ChartWidget, WidgetFrame } from '@/components/DashboardWidgets';
import { ExecutivePanel, TargetProgress, type ExecutiveData, type TargetProgressData } from '@/components/DashboardPanels';
import { Alert, Button, Card, CornerTag, Eyebrow, Loading, Modal, StatusPill } from '@/components/ui';

interface Stat {
    key: string;
    label: string;
    value: number;
    filters: Record<string, string>;
}

interface Dashboard {
    role: string;
    scope: string;
    summary: Stat[];
    by_stage: { stage: Stage; total: number }[];
    campus_stages: { campus_id: number; campus: string; stages: Record<Stage, number> }[];
    stats: Stat[];
    people: { key: string; label: string; value: number; office: Office }[];
    by_office: { office: Office; total: number }[];
    trend: { year: number; proposals: number; completed: number }[];
    tasks: { label: string; value: number; link: string; tone?: 'red' }[];
    targets: TargetProgressData | null;
    executive: ExecutiveData | null;
    recent: (Pick<Project, 'id' | 'title' | 'office' | 'updated_at'> & { stage: Stage; verification_status: VerificationStatus; lead?: { name: string }; campus?: { name: string } | null })[];
}

interface PeopleDrilldown {
    people: { id: number; name: string; position: string | null; unit?: { code: string | null; name: string } | null; campus?: { name: string } | null; ongoing: number; total: number }[];
}

const recordsLink = (filters: Record<string, string | number>) =>
    `/projects?${new URLSearchParams({ scope: 'responsibility', ...Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, String(v)])) })}`;

const STATUS_LABELS: Record<VerificationStatus, string> = { pending: 'Submitted', verified: 'Verified', returned: 'Returned' };

const pad = (n: number) => String(n).padStart(2, '0');

export default function DashboardPage() {
    const { user, hasRole } = useAuth();
    const lookups = useLookups();
    const { data, error, loading } = useApi<Dashboard>('/dashboard');
    const { data: saved, error: layoutError } = useApi<LayoutResponse>('/dashboard/layout');
    // The layout as last saved; replaced by the server's answer after saving or resetting
    const [layout, setLayout] = useState<LayoutResponse | null>(null);
    // The layout being edited, or null when not customizing
    const [draft, setDraft] = useState<LayoutEntry[] | null>(null);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
    const [drill, setDrill] = useState<{ office: Office; label: string } | null>(null);

    if (loading) return <Loading />;
    if (error || !data) return <Alert>{error ?? 'The dashboard could not be loaded.'}</Alert>;

    const current = layout ?? saved;
    const editing = draft !== null;
    const entries = draft ?? current?.layout ?? [];
    const widgets = Object.fromEntries((current?.widgets ?? []).map((w) => [w.key, w]));
    const shown = entries.filter((e) => e.visible && widgets[e.key]);
    const hidden = entries.filter((e) => !e.visible && widgets[e.key]);

    const year = new Date().getFullYear();
    const firstName = user.name.split(' ').filter((w) => !/\.$/.test(w)).slice(0, 1).join(' ') || user.name;
    const greetingName = user.name.split(' ').slice(0, 2).join(' ').length <= 18 ? user.name.split(' ').slice(0, 2).join(' ') : firstName;
    const summary = Object.fromEntries(data.summary.map((s) => [s.key, s]));
    const verifiedRate = summary.total?.value ? Math.round((summary.verified.value / summary.total.value) * 100) : 0;
    const campusCount = lookups?.campuses.length ?? 6;
    const outputs = data.stats.filter((s) => !['records', 'proposals', 'ongoing', 'completed'].includes(s.key));

    // Editing works on the whole list, hidden widgets included, so moving among the shown ones keeps their order
    const update = (entry: LayoutEntry) => setDraft((d) => (d ?? []).map((e) => (e.key === entry.key ? entry : e)));
    const move = (from: number, to: number) => {
        if (to < 0 || to >= shown.length || from === to) return;
        const order = shown.map((e) => e.key);
        const [moved] = order.splice(from, 1);
        order.splice(to, 0, moved);
        setDraft((d) => {
            const all = d ?? [];
            const byKey = Object.fromEntries(all.map((e) => [e.key, e]));
            return [...order.map((k) => byKey[k]), ...all.filter((e) => !e.visible)];
        });
    };
    const add = (key: string) => setDraft((d) => {
        const all = d ?? [];
        const entry = all.find((e) => e.key === key);
        return entry ? [...all.filter((e) => e.visible), { ...entry, visible: true }, ...all.filter((e) => !e.visible && e.key !== key)] : all;
    });

    const save = async () => {
        if (!draft) return;
        setSaving(true);
        try {
            const res = await api.put<LayoutResponse>('/dashboard/layout', { layout: draft });
            setLayout(res.data);
            setDraft(null);
            setNotice({ tone: 'green', text: 'Your dashboard layout was saved.' });
        } catch (err) {
            setNotice({ tone: 'red', text: errorMessage(err) });
        } finally {
            setSaving(false);
        }
    };
    const reset = async () => {
        if (!window.confirm('Reset your dashboard to the default layout for your role? Your arrangement will be discarded.')) return;
        setSaving(true);
        try {
            const res = await api.delete<LayoutResponse>('/dashboard/layout');
            setLayout(res.data);
            setDraft(null);
            setNotice({ tone: 'green', text: 'Your dashboard is back to the default layout.' });
        } catch (err) {
            setNotice({ tone: 'red', text: errorMessage(err) });
        } finally {
            setSaving(false);
        }
    };

    // Fixed panels, by widget key; null when there is nothing to show for this account
    const panel = (key: string): ReactNode => {
        switch (key) {
            case 'kpis':
                return (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <KpiCard stat={summary.total} tag={`AY ${year}`} caption={`Across ${campusCount === 6 ? 'six' : campusCount} campuses`} />
                        <KpiCard stat={summary.verified} tag="Complete" solid accent caption={`${verifiedRate}% verification rate`} />
                        <KpiCard stat={summary.awaiting} tag="In queue" caption={`Awaiting ${BRAND.office.replace(/^the /, '')}`} />
                        <KpiCard stat={summary.overdue} tag="Action" caption="Requires attention" />
                    </div>
                );
            case 'outputs':
                return (
                    <div>
                        <Eyebrow className="mb-3">Research outputs</Eyebrow>
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                            {[...data.stats.filter((s) => ['proposals', 'ongoing', 'completed'].includes(s.key)), ...outputs].map((stat) => (
                                <Link key={stat.key} href={recordsLink(stat.filters)} className="glass-card group rounded-[20px] p-4">
                                    <p className="eyebrow !text-[8.5px] !text-gray-500">{stat.label}</p>
                                    <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-gray-900 group-hover:text-brand-700">{pad(stat.value)}</p>
                                </Link>
                            ))}
                        </div>
                    </div>
                );
            case 'people':
                return data.people.length === 0 ? null : (
                    <div className="grid gap-4 sm:grid-cols-3">
                        {data.people.map((p) => (
                            <button key={p.key} onClick={() => setDrill({ office: p.office, label: p.label })} className="glass-card rounded-[22px] p-5 text-left">
                                <div className="flex items-start justify-between"><p className="eyebrow !text-gray-500">{p.label}</p><CornerTag>View list</CornerTag></div>
                                <p className="mt-4 font-display text-4xl font-semibold tracking-tight text-brand-700">{pad(p.value)}</p>
                                <p className="mt-1 text-xs text-gray-500">personnel with verified ongoing {OFFICE_LABELS[p.office].toLowerCase()} work</p>
                            </button>
                        ))}
                    </div>
                );
            case 'target_progress':
                return data.targets ? <TargetProgress data={data.targets} /> : null;
            case 'executive':
                return data.executive ? <ExecutivePanel data={data.executive} /> : null;
            case 'recent':
                return (
                    <Card eyebrow="Live records" title="Recent submissions" className="h-full"
                        actions={<Link href="/projects?scope=responsibility" className="btn-secondary inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold">View all <span aria-hidden>→</span></Link>}>
                        {data.recent.length === 0 ? <p className="text-sm text-gray-500">No records yet.</p> : (
                            <ul className="divide-y divide-gray-100">
                                {data.recent.map((r, i) => (
                                    <li key={r.id} className="flex items-center gap-4 py-3">
                                        <span className="list-index w-5 shrink-0">{pad(i + 1)}</span>
                                        <div className="min-w-0 flex-1">
                                            <Link href={`/projects/${r.id}`} className="block truncate text-sm font-semibold text-gray-900 hover:text-brand-700">{r.title}</Link>
                                            <p className="truncate text-[11px] text-gray-500">
                                                {[r.lead?.name, r.campus?.name, OFFICE_LABELS[r.office].toUpperCase()].filter(Boolean).join(' · ')}
                                            </p>
                                        </div>
                                        <span title={VERIFICATION_LABELS[r.verification_status]}>
                                            <StatusPill filled={r.verification_status === 'verified'}>{STATUS_LABELS[r.verification_status]}</StatusPill>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Card>
                );
            default:
                return null;
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <Eyebrow dot className="mb-3">System overview · AY {year}</Eyebrow>
                    <h1 className="page-title font-display text-[34px] font-semibold leading-tight tracking-[-0.04em] sm:text-[40px]">Welcome, “{greetingName}”</h1>
                    <p className="mt-2 text-sm text-gray-500">
                        Your {officeWork(lookups?.offices, 'and')} workspace is ready. {roleLabel(user.role, user.office)} · showing <strong className="font-semibold text-gray-700">{data.scope}</strong>.
                    </p>
                </div>
                {current && !editing && (
                    <Button variant="secondary" onClick={() => { setNotice(null); setDraft(current.layout); }}>Customize dashboard</Button>
                )}
            </div>

            {editing && (
                <div className="widget-editbar sticky top-[84px] z-20 flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="mr-auto min-w-0 flex-1 basis-72">
                        <p className="text-sm font-semibold text-gray-900">Customizing your dashboard</p>
                        <p className="text-xs text-gray-500">Drag widgets or use the arrows to reorder. Change each widget’s width, chart, year, or campus, or hide it.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                    {hidden.length > 0 && (
                        <select className="widget-select" value="" onChange={(e) => e.target.value && add(e.target.value)} aria-label="Add a widget">
                            <option value="">+ Add a widget…</option>
                            {hidden.map((e) => <option key={e.key} value={e.key}>{widgets[e.key].title}</option>)}
                        </select>
                    )}
                    <Button variant="secondary" onClick={reset} disabled={saving}>Reset to default</Button>
                    <Button variant="secondary" onClick={() => setDraft(null)} disabled={saving}>Cancel</Button>
                    <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save layout'}</Button>
                    </div>
                </div>
            )}

            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
            {layoutError && <Alert tone="amber">Your saved layout could not be loaded, so the dashboard shows nothing below. Reload the page to try again.</Alert>}

            {!editing && banner()}

            {!editing && data.tasks.some((t) => t.value > 0) && (
                <div className="flex flex-wrap gap-2">
                    {data.tasks.filter((t) => t.value > 0).map((task) => (
                        <Link key={task.label} href={task.link} className={`badge inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${task.tone === 'red' ? 'tone-red' : 'tone-amber'}`}>
                            <span className="font-mono">{task.value}</span> {task.label} →
                        </Link>
                    ))}
                </div>
            )}

            {!current && !layoutError ? <Loading /> : (
                <div className="grid grid-flow-row-dense grid-cols-1 gap-4 lg:grid-cols-3">
                    {shown.map((entry, i) => {
                        const info = widgets[entry.key];
                        const content = info.kind === 'chart' ? <ChartWidget entry={entry} info={info} /> : panel(entry.key);
                        if (content === null && !editing) return null;
                        return (
                            <WidgetFrame key={entry.key} entry={entry} info={info} editing={editing} index={i} count={shown.length}
                                onChange={update} onMove={move} onDrop={move}>
                                {content ?? <div className="glass-card rounded-[22px] p-6 text-center text-sm text-gray-500">Nothing to show for your account yet.</div>}
                            </WidgetFrame>
                        );
                    })}
                    {shown.length === 0 && (
                        <div className="glass-card rounded-[22px] p-8 text-center text-sm text-gray-500 lg:col-span-3">
                            All widgets are hidden. {editing ? 'Add one from the list above.' : 'Choose Customize dashboard to add some.'}
                        </div>
                    )}
                </div>
            )}

            {drill && <PeopleModal office={drill.office} label={drill.label} onClose={() => setDrill(null)} />}
        </div>
    );

    function banner() {
        if (hasRole('faculty', 'head')) {
            return (
                <BannerCard eyebrow="Proposal workspace" title="Ready to Submit a Proposal?"
                    text={`Start a ${officeWork(lookups?.offices)} proposal and attach the required Means of Verification for review by ${BRAND.office}.`}
                    href="/projects/new" action="Start a proposal" />
            );
        }
        if (hasRole('staff', 'director')) {
            const waiting = summary.awaiting?.value ?? 0;
            return (
                <BannerCard eyebrow="Verification workspace" title={waiting > 0 ? `${waiting} submission${waiting === 1 ? '' : 's'} awaiting verification` : 'The verification queue is clear'}
                    text="Check each submission against its Means of Verification and any duplicate-title flag, oldest first."
                    href="/verification" action="Open the queue" />
            );
        }
        return (
            <BannerCard eyebrow="Reports workspace" title="Need figures for IPCR, OPCR, or CHED?"
                text="Generate accomplishment, publication, certificate, and institutional reports for any campus, college, and period, then print or export them to CSV."
                href="/reports" action="Open reports" />
        );
    }
}

function BannerCard({ eyebrow, title, text, href, action }: { eyebrow: string; title: string; text: string; href: string; action: string }) {
    return (
        <section className="banner flex flex-wrap items-center justify-between gap-5 px-6 py-7 sm:px-7">
            <div className="max-w-2xl">
                <Eyebrow className="mb-2">{eyebrow}</Eyebrow>
                <h2 className="font-display text-2xl font-semibold tracking-[-0.03em] sm:text-[26px]">{title}</h2>
                <p className="banner-sub mt-1 text-[13px]">{text}</p>
            </div>
            <Link href={href} className="banner-button">{action} <span aria-hidden>→</span></Link>
        </section>
    );
}

function KpiCard({ stat, tag, caption, solid = false, accent = false }: { stat?: Stat; tag: string; caption: string; solid?: boolean; accent?: boolean }) {
    if (!stat) return null;
    return (
        <Link href={recordsLink(stat.filters)} className="glass-card group flex flex-col justify-between rounded-[22px] p-5">
            <div className="flex items-start justify-between gap-2">
                <p className="eyebrow !text-gray-500">{stat.label}</p>
                <CornerTag solid={solid}>{tag}</CornerTag>
            </div>
            <div className="mt-6 flex items-end justify-between gap-2">
                <p className={`font-display text-[38px] font-semibold leading-none tracking-[-0.04em] ${accent ? 'text-gold-500' : 'text-gray-900'} group-hover:opacity-80`}>{pad(stat.value)}</p>
                <p className="pb-1 text-right text-[11px] text-gray-500">{caption}</p>
            </div>
        </Link>
    );
}

function PeopleModal({ office, label, onClose }: { office: Office; label: string; onClose: () => void }) {
    const { data, loading } = useApi<PeopleDrilldown>('/dashboard/people', { office });

    return (
        <Modal open title={label} onClose={onClose}>
            {loading ? <Loading /> : (
                <ul className="divide-y">
                    {data?.people.length === 0 && <li className="py-4 text-sm text-gray-500">No active personnel found.</li>}
                    {data?.people.map((p) => (
                        <li key={p.id} className="py-2">
                            <Link href={`/projects?${new URLSearchParams({ member_id: String(p.id), office })}`} className="font-medium text-brand-700 hover:underline">{p.name}</Link>
                            <p className="text-xs text-gray-500">{[p.position, p.unit?.code ?? p.unit?.name, p.campus?.name].filter(Boolean).join(' · ')}</p>
                            <p className="text-xs text-gray-600">{p.ongoing} ongoing · {p.total} verified record(s)</p>
                        </li>
                    ))}
                </ul>
            )}
        </Modal>
    );
}
