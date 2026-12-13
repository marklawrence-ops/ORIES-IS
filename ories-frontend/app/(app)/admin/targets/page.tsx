'use client';

import { useState } from 'react';
import api, { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { formatDate, OFFICE_LABELS } from '@/lib/format';
import type { Office } from '@/lib/types';
import { Alert, Button, Card, Field, Input, Loading, PageHeader, Select } from '@/components/ui';

interface TargetMetric {
    metric: string;
    label: string;
    assigned: number | null;
    office_value: number | null;
    value: number | null;
    updated_by: string | null;
    updated_at: string | null;
}

interface OfficeTargets {
    office: Office;
    can_assign: boolean;
    can_raise: boolean;
    metrics: TargetMetric[];
}

/**
 * Only the Vice President sets each office's yearly targets and cascades them to the offices; the office's staff
 * and director may raise an assigned target but not lower it, and cannot set one that was not assigned.
 */
export default function TargetsPage() {
    const { user, hasRole } = useAuth();
    const [year, setYear] = useState(new Date().getFullYear());
    const { data, loading, reload } = useApi<{ year: number; offices: OfficeTargets[] }>('/targets', { year });
    const offices = data?.offices ?? [];
    const [chosen, setChosen] = useState<Office | null>(null);
    const office = offices.find((o) => o.office === (chosen ?? user.office)) ?? offices[0];

    if (!hasRole('staff', 'director', 'vp')) return <Alert>Only the Vice President, office staff, and directors manage office targets.</Alert>;

    const assigning = office?.can_assign ?? false;

    return (
        <div>
            <PageHeader
                title="Office Targets"
                description={assigning
                    ? 'Assign each office’s yearly targets. The office may raise a target you assign but cannot lower it. Targets are compared with verified accomplishments on the dashboard and in the OPCR report.'
                    : 'Only the Vice President sets targets. You may raise an assigned target to commit to more, but not lower it, and indicators without an assigned target stay locked. Targets are compared with verified accomplishments on the dashboard and in the OPCR report.'}
            />
            <Card>
                <div className="mb-5 grid gap-3 sm:grid-cols-2">
                    <Field label="Year"><Input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} /></Field>
                    {offices.length > 1 && (
                        <Field label="Office">
                            <Select value={office?.office ?? ''} onChange={(e) => setChosen(e.target.value as Office)} disabled={!assigning && !!user.office}>
                                {offices.map((o) => <option key={o.office} value={o.office}>{OFFICE_LABELS[o.office]}</option>)}
                            </Select>
                        </Field>
                    )}
                </div>
                {loading || !office ? <Loading /> : (
                    <TargetForm key={`${year}-${office.office}-${JSON.stringify(office.metrics)}`} year={year} office={office} onSaved={reload} />
                )}
            </Card>
        </div>
    );
}

function TargetForm({ year, office, onSaved }: { year: number; office: OfficeTargets; onSaved: () => void }) {
    const assigning = office.can_assign;
    const editable = assigning || office.can_raise;
    // The VP edits the assigned figure; the office edits its own figure
    const own = (m: TargetMetric) => (assigning ? m.assigned : m.office_value);
    const [values, setValues] = useState<Record<string, string>>(
        Object.fromEntries(office.metrics.map((m) => [m.metric, own(m) === null ? '' : String(own(m))])),
    );
    const [message, setMessage] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

    const tooLow = (m: TargetMetric) => !assigning && m.assigned !== null && values[m.metric] !== '' && Number(values[m.metric]) < m.assigned;
    const invalid = office.metrics.some(tooLow);

    const save = async () => {
        setMessage(null);
        try {
            await api.put('/targets', {
                year,
                office: office.office,
                targets: Object.fromEntries(office.metrics.map((m) => [m.metric, values[m.metric] === '' ? null : Number(values[m.metric])])),
            });
            setMessage({ tone: 'green', text: 'Targets saved. They appear on the dashboard and in the OPCR report.' });
            onSaved();
        } catch (err) {
            setMessage({ tone: 'red', text: errorMessage(err) });
        }
    };

    return (
        <>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-xs uppercase text-gray-500">
                            <th className="px-3 py-2">Success indicator</th>
                            <th className="px-3 py-2 text-center">Assigned by VP</th>
                            <th className="px-3 py-2">{assigning ? 'Assign target' : 'Office target'}</th>
                            <th className="px-3 py-2 text-center">Effective target</th>
                            <th className="px-3 py-2">Last changed</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {office.metrics.map((m) => (
                            <tr key={m.metric}>
                                <td className="px-3 py-2 font-medium text-gray-900">{m.label}</td>
                                <td className="px-3 py-2 text-center">{m.assigned ?? '—'}</td>
                                <td className="px-3 py-2">
                                    <Input
                                        type="number"
                                        min={assigning ? 0 : (m.assigned ?? 0)}
                                        aria-label={m.label}
                                        value={values[m.metric] ?? ''}
                                        disabled={!editable || (!assigning && m.assigned === null)}
                                        onChange={(e) => setValues({ ...values, [m.metric]: e.target.value })}
                                        placeholder={assigning ? 'No target' : m.assigned !== null ? `${m.assigned} or more` : 'Not assigned'}
                                        className="max-w-36"
                                    />
                                    {tooLow(m) && <span className="mt-1 block text-xs text-red-600">Cannot be lower than {m.assigned}.</span>}
                                </td>
                                <td className="px-3 py-2 text-center font-semibold">{m.value ?? '—'}</td>
                                <td className="px-3 py-2 text-xs text-gray-500">{m.updated_by ? <>{m.updated_by}<br />{formatDate(m.updated_at)}</> : '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {message && <div className="mt-4"><Alert tone={message.tone}>{message.text}</Alert></div>}
            {editable && <div className="mt-4 flex justify-end"><Button onClick={save} disabled={invalid}>Save targets</Button></div>}
        </>
    );
}
