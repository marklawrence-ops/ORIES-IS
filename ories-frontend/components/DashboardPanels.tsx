'use client';

import Link from 'next/link';
import { formatDate, formatPeso, INDEXING_LABELS, METRIC_LABELS, OFFICE_LABELS, OUTCOME_LABELS } from '@/lib/format';
import type { Office } from '@/lib/types';
import { Card } from '@/components/ui';

export interface TargetProgressData {
    year: number;
    elapsed: number;
    can_edit: boolean;
    offices: {
        office: Office;
        overall: number | null;
        metrics: { metric: string; label: string; target: number; actual: number; rate: number | null }[];
    }[];
}

export interface ExecutiveData {
    offices: {
        office: Office;
        records: number;
        ongoing: number;
        completed_this_year: number;
        publications_this_year: number;
        utilization_this_year: number;
        ongoing_budget: number;
        pending: number;
        waiting_too_long: number;
        overdue: number;
        certificates_this_term: number;
    }[];
    verification: { pending: number; waiting_too_long: number; verified_30_days: number; returned_30_days: number; average_days: number | null };
    certificates: { term: string; requested: number; terms: { academic_year: string; semester: string; label: string; issued: number }[] };
    top_units: { unit_id: number; unit: string; code: string | null; campus: string; campus_id: number; ongoing: number; completed: number; total: number }[];
    recent_outcomes: { id: number; project_id: number; type: string; title: string; venue: string | null; indexing: string | null; date: string | null; project?: { id: number; title: string; office: Office } }[];
}

const link = (filters: Record<string, string | number>) =>
    `/projects?${new URLSearchParams({ scope: 'responsibility', ...Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, String(v)])) })}`;

// Green when on or ahead of the year's pace, amber when behind, red when far behind
function tone(rate: number | null, elapsed: number) {
    if (rate === null) return { bar: 'bg-gray-300', text: 'text-gray-500' };
    if (rate >= Math.min(100, elapsed)) return { bar: 'bg-green-600', text: 'text-green-700' };
    if (rate >= elapsed * 0.6) return { bar: 'bg-amber-500', text: 'text-amber-700' };
    return { bar: 'bg-red-500', text: 'text-red-700' };
}

export function TargetProgress({ data }: { data: TargetProgressData }) {
    const anyTargets = data.offices.some((o) => o.metrics.length > 0);

    return (
        <Card
            title={`${data.year} target progress`}
            actions={
                <span className="flex items-center gap-3 text-xs text-gray-500">
                    <span>Expected by today: <strong>{Math.round(data.elapsed)}%</strong> of the year</span>
                    {data.can_edit && <Link href="/admin/targets" className="text-brand-700 hover:underline">Edit targets</Link>}
                </span>
            }
        >
            {!anyTargets ? (
                <p className="text-sm text-gray-500">
                    No targets have been set for {data.year} yet.{data.can_edit && <> <Link href="/admin/targets" className="text-brand-700 underline">Set the office targets</Link> to track progress here.</>}
                </p>
            ) : (
                <div className={`grid gap-6 ${data.offices.length > 1 ? 'lg:grid-cols-3' : 'md:grid-cols-2'}`}>
                    {data.offices.map((o) => (
                        <div key={o.office} className={data.offices.length === 1 ? 'md:col-span-2' : undefined}>
                            <div className="mb-3 flex items-baseline justify-between">
                                <h3 className="font-semibold text-gray-900">{OFFICE_LABELS[o.office]}</h3>
                                {o.overall !== null && <span className={`text-sm font-semibold ${tone(o.overall, data.elapsed).text}`}>{o.overall}% overall</span>}
                            </div>
                            {o.metrics.length === 0 ? <p className="text-sm text-gray-500">No targets set.</p> : (
                                <ul className={`grid gap-3 ${data.offices.length === 1 ? 'md:grid-cols-2' : ''}`}>
                                    {o.metrics.map((m) => {
                                        const t = tone(m.rate, data.elapsed);
                                        return (
                                            <li key={m.metric}>
                                                <div className="flex justify-between text-sm">
                                                    <span>{METRIC_LABELS[m.metric] ?? m.label}</span>
                                                    <span><strong>{m.actual}</strong> / {m.target}{m.rate !== null && <span className={`ml-2 text-xs ${t.text}`}>{m.rate}%</span>}</span>
                                                </div>
                                                <div className="relative mt-1 h-2 rounded bg-gray-100">
                                                    <div className={`h-2 rounded ${t.bar}`} style={{ width: `${Math.min(100, m.rate ?? 0)}%` }} />
                                                    <div className="absolute top-[-2px] h-3 w-px bg-gray-500" style={{ left: `${Math.min(100, data.elapsed)}%` }} title="Expected pace" />
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </Card>
    );
}

export function ExecutivePanel({ data }: { data: ExecutiveData }) {
    const v = data.verification;
    const totals = data.offices.reduce(
        (sum, o) => ({
            records: sum.records + o.records, ongoing: sum.ongoing + o.ongoing, completed: sum.completed + o.completed_this_year,
            publications: sum.publications + o.publications_this_year, utilization: sum.utilization + o.utilization_this_year,
            budget: sum.budget + o.ongoing_budget, pending: sum.pending + o.pending, overdue: sum.overdue + o.overdue,
            certificates: sum.certificates + o.certificates_this_term,
        }),
        { records: 0, ongoing: 0, completed: 0, publications: 0, utilization: 0, budget: 0, pending: 0, overdue: 0, certificates: 0 },
    );
    const maxUnit = Math.max(1, ...data.top_units.map((u) => u.total));
    const maxTerm = Math.max(1, ...data.certificates.terms.map((t) => t.issued));
    const year = new Date().getFullYear();

    return (
        <div className="space-y-6">
            <h2 className="text-lg font-semibold text-gray-900">University overview</h2>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <Tile label="Awaiting verification" value={v.pending} />
                <Tile label={`Waiting too long`} value={v.waiting_too_long} tone={v.waiting_too_long > 0 ? 'red' : undefined} />
                <Tile label="Verified (last 30 days)" value={v.verified_30_days} />
                <Tile label="Returned (last 30 days)" value={v.returned_30_days} />
                <Tile label="Average days to decide" value={v.average_days ?? '—'} hint="last 90 days" />
            </div>

            <Card title="Offices at a glance">
                <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                        <thead className="text-left text-xs font-semibold uppercase text-gray-500">
                            <tr className="border-b border-gray-100">
                                <th className="py-2 pr-4">Office</th>
                                <th className="py-2 pr-4 text-right">Verified records</th>
                                <th className="py-2 pr-4 text-right">Ongoing</th>
                                <th className="py-2 pr-4 text-right">Completed {year}</th>
                                <th className="py-2 pr-4 text-right">Publications {year}</th>
                                <th className="py-2 pr-4 text-right">Utilized {year}</th>
                                <th className="py-2 pr-4 text-right">Ongoing budget</th>
                                <th className="py-2 pr-4 text-right">Awaiting verification</th>
                                <th className="py-2 pr-4 text-right">Past end date</th>
                                <th className="py-2 text-right">Certificates this sem.</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {data.offices.map((o) => (
                                <tr key={o.office}>
                                    <td className="py-2 pr-4 font-medium">{OFFICE_LABELS[o.office]}</td>
                                    <td className="py-2 pr-4 text-right"><Link className="text-brand-700 hover:underline" href={link({ office: o.office, verification_status: 'verified' })}>{o.records}</Link></td>
                                    <td className="py-2 pr-4 text-right"><Link className="text-brand-700 hover:underline" href={link({ office: o.office, stage: 'ongoing', verification_status: 'verified' })}>{o.ongoing}</Link></td>
                                    <td className="py-2 pr-4 text-right">{o.completed_this_year}</td>
                                    <td className="py-2 pr-4 text-right">{o.publications_this_year}</td>
                                    <td className="py-2 pr-4 text-right">{o.utilization_this_year}</td>
                                    <td className="py-2 pr-4 text-right">{formatPeso(o.ongoing_budget)}</td>
                                    <td className={`py-2 pr-4 text-right ${o.waiting_too_long > 0 ? 'text-red-700' : ''}`}>
                                        {o.pending}{o.waiting_too_long > 0 && <span className="text-xs"> ({o.waiting_too_long} late)</span>}
                                    </td>
                                    <td className="py-2 pr-4 text-right">
                                        {o.overdue > 0 ? <Link className="text-red-700 hover:underline" href={link({ office: o.office, deadline: 'overdue' })}>{o.overdue}</Link> : 0}
                                    </td>
                                    <td className="py-2 text-right"><Link className="text-brand-700 hover:underline" href="/certificates?status=issued">{o.certificates_this_term}</Link></td>
                                </tr>
                            ))}
                            <tr className="font-semibold">
                                <td className="py-2 pr-4">Total</td>
                                <td className="py-2 pr-4 text-right">{totals.records}</td>
                                <td className="py-2 pr-4 text-right">{totals.ongoing}</td>
                                <td className="py-2 pr-4 text-right">{totals.completed}</td>
                                <td className="py-2 pr-4 text-right">{totals.publications}</td>
                                <td className="py-2 pr-4 text-right">{totals.utilization}</td>
                                <td className="py-2 pr-4 text-right">{formatPeso(totals.budget)}</td>
                                <td className="py-2 pr-4 text-right">{totals.pending}</td>
                                <td className="py-2 pr-4 text-right">{totals.overdue}</td>
                                <td className="py-2 text-right">{totals.certificates}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p className="mt-2 text-xs text-gray-500">Counts use verified records only. “This sem.” is the {data.certificates.term}.</p>
            </Card>

            <div className="grid gap-6 lg:grid-cols-3">
                <Card title="Most active colleges and units">
                    {data.top_units.length === 0 ? <p className="text-sm text-gray-500">No verified ongoing or completed records yet.</p> : (
                        <div className="space-y-3">
                            {data.top_units.map((u) => (
                                <Link key={u.unit_id} href={link({ campus_id: u.campus_id, unit_id: u.unit_id, verification_status: 'verified' })} className="group block">
                                    <div className="flex justify-between gap-2 text-sm">
                                        <span className="truncate group-hover:underline" title={u.unit}>{u.code ?? u.unit} <span className="text-xs text-gray-500">· {u.campus}</span></span>
                                        <span className="shrink-0 font-semibold">{u.total}</span>
                                    </div>
                                    <div className="mt-1 h-2 rounded bg-gray-100"><div className="h-2 rounded bg-brand-600" style={{ width: `${(u.total / maxUnit) * 100}%` }} /></div>
                                    <p className="text-xs text-gray-500">{u.ongoing} ongoing · {u.completed} completed</p>
                                </Link>
                            ))}
                        </div>
                    )}
                </Card>
                <Card title="Certificates by semester" actions={<Link href="/certificates" className="text-sm text-brand-700 hover:underline">View all</Link>}>
                    <div className="space-y-3">
                        {data.certificates.terms.map((t) => (
                            <div key={`${t.academic_year}|${t.semester}`}>
                                <div className="flex justify-between text-sm"><span>{t.label}</span><span className="font-semibold">{t.issued}</span></div>
                                <div className="mt-1 h-2 rounded bg-gray-100"><div className="h-2 rounded bg-gold-500" style={{ width: `${(t.issued / maxTerm) * 100}%` }} /></div>
                            </div>
                        ))}
                    </div>
                    {data.certificates.requested > 0 && (
                        <Link href="/certificates?status=requested" className="mt-4 block text-sm text-amber-800 hover:underline">{data.certificates.requested} request(s) waiting for a decision →</Link>
                    )}
                </Card>
                <Card title="Latest verified outcomes">
                    {data.recent_outcomes.length === 0 ? <p className="text-sm text-gray-500">No verified outcomes yet.</p> : (
                        <ul className="divide-y divide-gray-100">
                            {data.recent_outcomes.map((o) => (
                                <li key={o.id} className="py-2">
                                    <p className="text-sm font-medium text-gray-900">{o.title}</p>
                                    <p className="text-xs text-gray-500">
                                        {OUTCOME_LABELS[o.type] ?? o.type}{o.indexing ? ` · ${INDEXING_LABELS[o.indexing] ?? o.indexing}` : ''}{o.venue ? ` · ${o.venue}` : ''} · {formatDate(o.date)}
                                    </p>
                                    {o.project && <Link href={`/projects/${o.project_id}`} className="text-xs text-brand-700 hover:underline">{o.project.title}</Link>}
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>
        </div>
    );
}

function Tile({ label, value, hint, href, tone }: { label: string; value: number | string; hint?: string; href?: string; tone?: 'red' }) {
    const body = (
        <>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
            <p className={`mt-1 text-2xl font-bold ${tone === 'red' ? 'text-red-700' : 'text-gray-900'}`}>{value}</p>
            {hint && <p className="text-xs text-gray-500">{hint}</p>}
        </>
    );
    const cls = 'rounded-lg border border-gray-200 bg-white p-4 shadow-sm';

    return href ? <Link href={href} className={`${cls} hover:border-brand-500`}>{body}</Link> : <div className={cls}>{body}</div>;
}
