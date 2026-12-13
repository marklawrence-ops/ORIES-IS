'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import api, { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi, useLookups } from '@/lib/hooks';
import { CERTIFICATE_LABELS, formatDate, OFFICE_LABELS, PURPOSE_LABELS } from '@/lib/format';
import type { Certificate, Paginated } from '@/lib/types';
import { Alert, Badge, Button, EmptyState, Field, Input, Loading, Modal, PageHeader, Pagination, Select, Textarea } from '@/components/ui';

interface Term {
    academic_year: string;
    semester: 'first' | 'second' | 'midyear';
    label: string;
}

interface CertificatePage extends Paginated<Certificate> {
    terms: Term[];
    issue_terms: Term[];
    current_term: Omit<Term, 'label'>;
    can_issue: boolean;
}

const termKey = (t: { academic_year: string; semester: string }) => `${t.academic_year}|${t.semester}`;

export default function CertificatesPage() {
    return (
        <Suspense fallback={<Loading />}>
            <CertificateList />
        </Suspense>
    );
}

function CertificateList() {
    const { hasRole } = useAuth();
    const lookups = useLookups();
    const searchParams = useSearchParams();
    const [status, setStatus] = useState(searchParams.get('status') ?? '');
    const [search, setSearch] = useState('');
    const [q, setQ] = useState('');
    const [type, setType] = useState(searchParams.get('type') ?? '');
    const [office, setOffice] = useState('');
    // Opened from the dashboard's certificates chart with a semester and type
    const [term, setTerm] = useState(searchParams.get('academic_year') && searchParams.get('semester') ? `${searchParams.get('academic_year')}|${searchParams.get('semester')}` : '');
    const [sort, setSort] = useState('newest');
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<number[]>([]);
    const [deciding, setDeciding] = useState<Certificate[] | null>(null);

    // Search runs once typing pauses
    useEffect(() => {
        const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 350);
        return () => clearTimeout(timer);
    }, [search]);

    const [academicYear, semester] = term ? term.split('|') : [undefined, undefined];
    const { data, error, loading, reload } = useApi<CertificatePage>('/certificates', {
        status: status || undefined, q: q || undefined, type: type || undefined, office: office || undefined,
        academic_year: academicYear, semester, sort, page,
    });

    const canIssue = data?.can_issue ?? false;
    const decidable = data?.data.filter((c) => c.can_decide) ?? [];
    const filtersOn = Boolean(status || q || type || office || term);
    const filter = (setter: (v: string) => void) => (e: { target: { value: string } }) => { setter(e.target.value); setPage(1); setSelected([]); };
    const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    const done = () => { setDeciding(null); setSelected([]); reload(); };

    return (
        <div>
            <PageHeader
                title="Certificates"
                description={canIssue
                    ? 'Issue certificates for verified records for an academic semester. Each issued certificate gets a serial number and a public verification code.'
                    : 'Request certificates from any verified record you are part of (open the record and choose “Request certificate”). Print issued certificates here.'}
                actions={canIssue && selected.length > 0
                    ? <Button onClick={() => setDeciding(decidable.filter((c) => selected.includes(c.id)))}>Issue selected ({selected.length})</Button>
                    : undefined}
            />

            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <div className="sm:col-span-2">
                    <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search recipient, record title, serial, or code" aria-label="Search certificates" />
                </div>
                <Select value={status} onChange={filter(setStatus)} aria-label="Status">
                    <option value="">All statuses</option>
                    <option value="requested">Requested</option>
                    <option value="issued">Issued</option>
                    <option value="declined">Declined</option>
                </Select>
                <Select value={term} onChange={filter(setTerm)} aria-label="Semester">
                    <option value="">All semesters</option>
                    {data?.terms.map((t) => <option key={termKey(t)} value={termKey(t)}>{t.label}</option>)}
                </Select>
                <Select value={type} onChange={filter(setType)} aria-label="Certificate type">
                    <option value="">All types</option>
                    {Object.entries(CERTIFICATE_LABELS).map(([k, v]) => <option key={k} value={k}>{v.replace('Certificate of ', '')}</option>)}
                </Select>
                <Select value={sort} onChange={filter(setSort)} aria-label="Sort by">
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="serial">Serial number</option>
                    <option value="recipient">Recipient name</option>
                    <option value="record">Record title</option>
                </Select>
                {!hasRole('faculty', 'head') && (lookups?.offices.length ?? 0) > 1 && (
                    <Select value={office} onChange={filter(setOffice)} aria-label="Office">
                        <option value="">All offices</option>
                        {lookups?.offices.map((o) => <option key={o} value={o}>{OFFICE_LABELS[o]}</option>)}
                    </Select>
                )}
            </div>

            {error && <Alert>{error}</Alert>}
            {loading && !data ? <Loading /> : data && data.data.length === 0 ? (
                <EmptyState>{filtersOn ? 'No certificates match these filters.' : 'No certificates yet.'}</EmptyState>
            ) : data && (
                <>
                    <p className="mb-2 text-sm text-gray-600">{data.total} certificate(s)</p>
                    <div className="overflow-x-auto rounded-lg border bg-card">
                        <table className="min-w-full divide-y divide-gray-200 text-sm">
                            <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-600">
                                <tr>
                                    {canIssue && (
                                        <th className="w-10 px-4 py-3">
                                            {decidable.length > 0 && (
                                                <input
                                                    type="checkbox"
                                                    aria-label="Select all requests on this page"
                                                    checked={decidable.every((c) => selected.includes(c.id))}
                                                    onChange={(e) => setSelected(e.target.checked ? decidable.map((c) => c.id) : [])}
                                                />
                                            )}
                                        </th>
                                    )}
                                    <th className="px-4 py-3">Certificate</th>
                                    <th className="px-4 py-3">Recipient</th>
                                    <th className="px-4 py-3">Record</th>
                                    <th className="px-4 py-3">Semester</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {data.data.map((c) => (
                                    <tr key={c.id} className={selected.includes(c.id) ? 'bg-brand-50' : undefined}>
                                        {canIssue && (
                                            <td className="px-4 py-3">
                                                {c.can_decide && <input type="checkbox" aria-label={`Select request of ${c.recipient?.name}`} checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />}
                                            </td>
                                        )}
                                        <td className="px-4 py-3">
                                            <p className="font-medium">{CERTIFICATE_LABELS[c.type]}</p>
                                            <p className="text-xs text-gray-500">{PURPOSE_LABELS[c.purpose ?? 'other']}{c.serial_no ? ` · ${c.serial_no}` : ''}</p>
                                        </td>
                                        <td className="px-4 py-3">{c.recipient?.name}</td>
                                        <td className="px-4 py-3">
                                            <Link href={`/projects/${c.project_id}`} className="text-brand-700 hover:underline">{c.project?.title}</Link>
                                            {c.project && <p className="text-xs text-gray-500">{OFFICE_LABELS[c.project.office]}</p>}
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">{c.semester_label ?? <span className="text-gray-400">—</span>}</td>
                                        <td className="px-4 py-3">
                                            <Badge tone={c.status === 'issued' ? 'green' : c.status === 'declined' ? 'red' : 'amber'}>{c.status}</Badge>
                                            <p className="text-xs text-gray-500">{formatDate(c.issued_at ?? c.created_at)}{c.issuer && c.status !== 'requested' ? ` · ${c.issuer.name}` : ''}</p>
                                            {c.decision_remarks && <p className="text-xs text-gray-500">{c.decision_remarks}</p>}
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            {c.status === 'issued' && <Link href={`/certificates/${c.id}`} className="text-brand-700 hover:underline">View / print</Link>}
                                            {c.can_decide && <Button variant="secondary" onClick={() => setDeciding([c])}>Decide</Button>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <Pagination page={data.current_page} lastPage={data.last_page} onChange={(p) => { setPage(p); setSelected([]); }} />
                </>
            )}

            {deciding && data && (
                <DecideModal certificates={deciding} terms={data.issue_terms} current={data.current_term} onClose={() => setDeciding(null)} onDone={done} />
            )}
        </div>
    );
}

function DecideModal({ certificates, terms, current, onClose, onDone }: {
    certificates: Certificate[];
    terms: Term[];
    current: Omit<Term, 'label'>;
    onClose: () => void;
    onDone: () => void;
}) {
    const [remarks, setRemarks] = useState('');
    const [term, setTerm] = useState(termKey(current));
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const single = certificates.length === 1 ? certificates[0] : null;

    const act = async (action: 'issue' | 'decline') => {
        setSaving(true);
        setError('');
        const [academic_year, semester] = term.split('|');
        try {
            if (action === 'decline') {
                await api.post(`/certificates/${single!.id}/decline`, { remarks: remarks || undefined });
            } else if (single) {
                await api.post(`/certificates/${single.id}/issue`, { remarks: remarks || undefined, academic_year, semester });
            } else {
                await api.post('/certificates/issue-batch', { ids: certificates.map((c) => c.id), remarks: remarks || undefined, academic_year, semester });
            }
            onDone();
        } catch (err) {
            setError(errorMessage(err));
            setSaving(false);
        }
    };

    return (
        <Modal open title={single ? CERTIFICATE_LABELS[single.type] : `Issue ${certificates.length} certificates`} onClose={onClose}>
            <div className="space-y-4">
                {single ? (
                    <>
                        <p className="text-sm text-gray-700">
                            <strong>{single.recipient?.name}</strong> requests this certificate for <em>{single.project?.title}</em> ({PURPOSE_LABELS[single.purpose ?? 'other']}).
                        </p>
                        {single.request_remarks && <p className="rounded bg-gray-50 px-3 py-2 text-sm">{single.request_remarks}</p>}
                        <p className="text-sm"><Link href={`/projects/${single.project_id}`} target="_blank" className="text-brand-700 underline">Review the record&apos;s verified history and MOVs</Link></p>
                    </>
                ) : (
                    <ul className="max-h-48 divide-y overflow-y-auto rounded border border-gray-200 text-sm">
                        {certificates.map((c) => (
                            <li key={c.id} className="px-3 py-2">
                                <span className="font-medium">{c.recipient?.name}</span> · {CERTIFICATE_LABELS[c.type].replace('Certificate of ', '')}
                                <p className="truncate text-xs text-gray-500">{c.project?.title}</p>
                            </li>
                        ))}
                    </ul>
                )}
                {error && <Alert>{error}</Alert>}
                <Field label="Semester" hint="Printed on the certificate and used to sort and filter certificates.">
                    <Select value={term} onChange={(e) => setTerm(e.target.value)}>
                        {terms.map((t) => <option key={termKey(t)} value={termKey(t)}>{t.label}{termKey(t) === termKey(current) ? ' (current)' : ''}</option>)}
                    </Select>
                </Field>
                <Field label="Remarks" hint={single ? 'Required when declining.' : 'Optional; saved with every certificate in this batch.'}>
                    <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                </Field>
                <div className="flex justify-end gap-2">
                    {single && <Button variant="secondary" disabled={saving} onClick={() => act('decline')}>Decline</Button>}
                    <Button disabled={saving} onClick={() => act('issue')}>{single ? 'Issue certificate' : `Issue ${certificates.length} certificates`}</Button>
                </div>
            </div>
        </Modal>
    );
}
