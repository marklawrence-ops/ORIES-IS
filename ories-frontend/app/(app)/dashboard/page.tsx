'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { useApi, useLookups } from '@/lib/hooks';
import { OFFICE_LABELS, officeWork, roleLabel, STAGE_LABELS, VERIFICATION_LABELS } from '@/lib/format';
import type { Office, Project, Stage, VerificationStatus } from '@/lib/types';
import { DonutChart, GroupedBarChart, Legend, type Series } from '@/components/Charts';
import { ExecutivePanel, TargetProgress, type ExecutiveData, type TargetProgressData } from '@/components/DashboardPanels';
import { Alert, Card, CornerTag, Eyebrow, Loading, Modal, StatusPill } from '@/components/ui';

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

// Stage colors, from the lightest (proposal) to the darkest (terminated), shared by the bar and donut charts
const STAGE_SERIES: Series[] = [
    { key: 'proposal', label: 'Proposal', color: 'var(--chart-2)' },
    { key: 'ongoing', label: 'Ongoing', color: 'var(--chart-1)' },
    { key: 'completed', label: 'Completed', color: 'var(--chart-3)' },
    { key: 'terminated', label: 'Terminated', color: 'var(--chart-5)' },
];

const STATUS_LABELS: Record<VerificationStatus, string> = { pending: 'Submitted', verified: 'Verified', returned: 'Returned' };

const pad = (n: number) => String(n).padStart(2, '0');

export default function DashboardPage() {
    const { user, hasRole } = useAuth();
    const lookups = useLookups();
    const { data, error, loading } = useApi<Dashboard>('/dashboard');
    const [drill, setDrill] = useState<{ office: Office; label: string } | null>(null);

    if (loading) return <Loading />;
    if (error || !data) return <Alert>{error ?? 'The dashboard could not be loaded.'}</Alert>;

    const year = new Date().getFullYear();
    const firstName = user.name.split(' ').filter((w) => !/\.$/.test(w)).slice(0, 1).join(' ') || user.name;
    const greetingName = user.name.split(' ').slice(0, 2).join(' ').length <= 18 ? user.name.split(' ').slice(0, 2).join(' ') : firstName;
    const summary = Object.fromEntries(data.summary.map((s) => [s.key, s]));
    const verifiedRate = summary.total?.value ? Math.round((summary.verified.value / summary.total.value) * 100) : 0;
    const campusCount = lookups?.campuses.length ?? 6;
    const outputs = data.stats.filter((s) => !['records', 'proposals', 'ongoing', 'completed'].includes(s.key));
    const maxTrend = Math.max(1, ...data.trend.flatMap((t) => [t.proposals, t.completed]));

    return (
        <div className="space-y-6">
            <div>
                <Eyebrow dot className="mb-3">System overview · AY {year}</Eyebrow>
                <h1 className="page-title font-display text-[34px] font-semibold leading-tight tracking-[-0.04em] sm:text-[40px]">Welcome, “{greetingName}”</h1>
                <p className="mt-2 text-sm text-gray-500">
                    Your {officeWork(lookups?.offices, 'and')} workspace is ready. {roleLabel(user.role, user.office)} · showing <strong className="font-semibold text-gray-700">{data.scope}</strong>.
                </p>
            </div>

            {banner()}

            {data.tasks.some((t) => t.value > 0) && (
                <div className="flex flex-wrap gap-2">
                    {data.tasks.filter((t) => t.value > 0).map((task) => (
                        <Link key={task.label} href={task.link} className={`badge inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${task.tone === 'red' ? 'tone-red' : 'tone-amber'}`}>
                            <span className="font-mono">{task.value}</span> {task.label} →
                        </Link>
                    ))}
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard stat={summary.total} tag={`AY ${year}`} caption={`Across ${campusCount === 6 ? 'six' : campusCount} campuses`} />
                <KpiCard stat={summary.verified} tag="Complete" solid accent caption={`${verifiedRate}% verification rate`} />
                <KpiCard stat={summary.awaiting} tag="In queue" caption={`Awaiting ${BRAND.office.replace(/^the /, '')}`} />
                <KpiCard stat={summary.overdue} tag="Action" caption="Requires attention" />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
                <Card eyebrow="Campus activity" title="Records by campus" className="lg:col-span-2" actions={<Legend series={STAGE_SERIES.slice(0, 3)} />}>
                    {data.campus_stages.length === 0 ? <p className="py-10 text-center text-sm text-gray-500">No verified records yet.</p> : (
                        <GroupedBarChart
                            series={STAGE_SERIES.slice(0, 3)}
                            groups={data.campus_stages.map((c) => ({
                                label: c.campus.replace(/ Campus$/, ''),
                                values: c.stages,
                                href: (stage) => recordsLink({ campus_id: c.campus_id, stage, verification_status: 'verified' }),
                            }))}
                        />
                    )}
                    <p className="mt-1 text-[11px] text-gray-400">Verified records by stage. Click a bar to open its records.</p>
                </Card>
                <Card eyebrow="Record health" title="Status overview">
                    <DonutChart slices={data.by_stage.map((s) => {
                        const series = STAGE_SERIES.find((x) => x.key === s.stage)!;
                        return { key: s.stage, label: STAGE_LABELS[s.stage], value: s.total, color: series.color, href: recordsLink({ stage: s.stage, verification_status: 'verified' }) };
                    })} />
                </Card>
            </div>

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

            {data.people.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-3">
                    {data.people.map((p) => (
                        <button key={p.key} onClick={() => setDrill({ office: p.office, label: p.label })} className="glass-card rounded-[22px] p-5 text-left">
                            <div className="flex items-start justify-between"><p className="eyebrow !text-gray-500">{p.label}</p><CornerTag>View list</CornerTag></div>
                            <p className="mt-4 font-display text-4xl font-semibold tracking-tight text-brand-700">{pad(p.value)}</p>
                            <p className="mt-1 text-xs text-gray-500">personnel with verified ongoing {OFFICE_LABELS[p.office].toLowerCase()} work</p>
                        </button>
                    ))}
                </div>
            )}

            {data.targets && <TargetProgress data={data.targets} />}

            <div className="grid gap-4 lg:grid-cols-3">
                <Card eyebrow="Live records" title="Recent submissions" className="lg:col-span-2"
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
                                        <StatusPill filled={r.verification_status === 'verified'}>
                                            {STATUS_LABELS[r.verification_status]}
                                        </StatusPill>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
                <Card eyebrow="Five-year trend" title="Proposals and completions" actions={<Legend series={[{ key: 'p', label: 'Proposals', color: 'var(--chart-2)' }, { key: 'c', label: 'Completed', color: 'var(--chart-3)' }]} />}>
                    <div className="flex h-44 items-end gap-3 pt-2">
                        {data.trend.map((t) => (
                            <Link key={t.year} href={recordsLink({ year: t.year, verification_status: 'verified' })} className="flex flex-1 flex-col items-center gap-2" title={`${t.year}: ${t.proposals} proposals, ${t.completed} completed`}>
                                <div className="flex h-36 w-full items-end justify-center gap-1">
                                    <div className="w-2.5 rounded-full" style={{ height: `${Math.max(t.proposals ? 4 : 0, (t.proposals / maxTrend) * 100)}%`, background: 'var(--chart-2)' }} />
                                    <div className="w-2.5 rounded-full" style={{ height: `${Math.max(t.completed ? 4 : 0, (t.completed / maxTrend) * 100)}%`, background: 'var(--chart-3)' }} />
                                </div>
                                <span className="font-mono text-[9px] text-gray-500">{t.year}</span>
                            </Link>
                        ))}
                    </div>
                </Card>
            </div>

            {data.executive && <ExecutivePanel data={data.executive} />}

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
