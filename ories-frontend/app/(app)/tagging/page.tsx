'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { formatDate, STAGE_LABELS, VERIFICATION_LABELS } from '@/lib/format';
import type { Paginated, Project, ProjectDetail } from '@/lib/types';
import { Alert, Avatar, Badge, ButtonLink, Card, EmptyState, Loading, PageHeader, StatusPill } from '@/components/ui';

const TAG_TONE = { unit: 'blue', campus: 'purple', partner: 'green' } as const;
const TAG_TYPE = { unit: 'College / unit', campus: 'Campus', partner: 'Partner agency' } as const;

/**
 * Tagging Module: the records the user leads or is a member of, with the collaborators and the colleges,
 * campuses, and partners credited on each. Tags on a verified record change through a change of details,
 * so the verifier checks them like any other change.
 */
export default function TaggingPage() {
    const { hasRole } = useAuth();
    const [selected, setSelected] = useState<number | null>(null);
    const { data, error, loading } = useApi<Paginated<Project>>(hasRole('faculty', 'head') ? '/projects' : null, { scope: 'mine', per_page: 50 });

    if (!hasRole('faculty', 'head')) return <Alert>Only faculty and heads tag collaborators on their records.</Alert>;

    return (
        <div>
            <PageHeader title="Tagging Module" description="Credit collaborators on your records. Tagged personnel with accounts are recognized automatically in their dashboards and reports." />
            {error && <Alert>{error}</Alert>}
            {loading && !data ? <Loading /> : data && data.data.length === 0 ? (
                <EmptyState>You have no records yet. <Link href="/projects/new" className="font-semibold text-brand-700 underline">Submit a proposal</Link> to start tagging collaborators.</EmptyState>
            ) : data && (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                    <ul className="space-y-3">
                        {data.data.map((p) => {
                            const members = (p.members ?? []).filter((m) => m.role !== 'lead');
                            return (
                                <li key={p.id}>
                                    <button onClick={() => setSelected(p.id)}
                                        className={`glass-card block w-full rounded-[20px] px-4 py-3.5 text-left ${selected === p.id ? '!border-brand-700/40 ring-2 ring-brand-700/15' : ''}`}>
                                        <p className="text-sm font-semibold text-gray-900">{p.title}</p>
                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                            {members.length === 0 ? <span className="text-[11px] font-medium text-gray-500">No collaborators tagged</span> : members.map((m) => (
                                                <Badge key={m.id} tone="brand"><TagIcon />{m.name}</Badge>
                                            ))}
                                        </div>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    <div className="lg:sticky lg:top-24">
                        {selected ? <TagDetail id={selected} /> : (
                            <div className="glass-card flex flex-col items-center gap-3 rounded-[22px] px-6 py-10 text-center">
                                <span className="text-gray-400"><TagIcon className="h-6 w-6" /></span>
                                <p className="text-sm text-gray-500">Select a record to manage collaborator tags.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

function TagDetail({ id }: { id: number }) {
    const { data, error, loading } = useApi<ProjectDetail>(`/projects/${id}`);

    if (loading && !data) return <Loading />;
    if (error || !data) return <Alert>{error ?? 'The record could not be loaded.'}</Alert>;

    const { project, permissions } = data;
    const pendingChange = data.updates.some((u) => u.status === 'pending' && u.type === 'details');
    const editHref = permissions.can_change_details ? `/projects/${project.id}/details` : permissions.can_resubmit ? `/projects/${project.id}/edit` : null;

    return (
        <Card eyebrow="Collaborators" title={project.title}
            actions={<StatusPill filled={project.verification_status === 'verified'}>{project.verification_status === 'verified' ? STAGE_LABELS[project.stage] : VERIFICATION_LABELS[project.verification_status]}</StatusPill>}>
            <div className="space-y-5">
                <ul className="divide-y divide-gray-100">
                    {(project.members ?? []).map((m) => (
                        <li key={m.id} className="flex items-center gap-3 py-2.5">
                            <Avatar name={m.name} className="h-8 w-8 text-[10px]" />
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-gray-900">{m.name}</p>
                                <p className="text-[11px] text-gray-500">{m.user_id ? 'Has an account · credited automatically' : 'External collaborator'}</p>
                            </div>
                            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-gray-400">{m.role === 'lead' ? 'Lead' : 'Member'}</span>
                        </li>
                    ))}
                </ul>

                <div>
                    <p className="field-label mb-2">Credited colleges, campuses, and partners</p>
                    {(project.tags ?? []).length === 0 ? <p className="text-sm text-gray-500">None credited.</p> : (
                        <div className="flex flex-wrap gap-1.5">
                            {project.tags!.map((t) => <Badge key={t.id} tone={TAG_TONE[t.type]}><span className="opacity-60">{TAG_TYPE[t.type]}:</span> {t.label}</Badge>)}
                        </div>
                    )}
                </div>

                {pendingChange && <Alert tone="amber">A change of details for this record is awaiting verification.</Alert>}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
                    <p className="text-[11px] text-gray-500">Last updated {formatDate(project.updated_at)}</p>
                    <div className="flex gap-2">
                        <ButtonLink href={`/projects/${project.id}`} variant="secondary">Open record</ButtonLink>
                        {editHref && !pendingChange && <ButtonLink href={editHref}>Manage tags</ButtonLink>}
                    </div>
                </div>
                {project.verification_status === 'verified' && editHref && (
                    <p className="text-[11px] text-gray-500">Changes to members or credits on a verified record are submitted as a change of details with a supporting file, and take effect once verified.</p>
                )}
            </div>
        </Card>
    );
}

function TagIcon({ className = 'h-3 w-3' }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z" /><circle cx="7.5" cy="7.5" r="1" />
        </svg>
    );
}
