import { BRAND, BRAND_KEY, VP_TITLE } from './brand';
import type { Office, Role, Stage, UpdateStatus } from './types';

// Role names for pickers; use roleLabel() to describe a specific person
export const ROLE_LABELS: Record<Role, string> = {
    faculty: 'Faculty / Non-teaching',
    head: 'Head / Dean',
    staff: 'Office Staff (office or technical)',
    director: 'Director',
    vp: VP_TITLE,
    oup: 'OUP / Planning Office (view-only)',
};

/** Short role names for tight spaces such as the top bar. */
export const ROLE_SHORT: Record<Role, string> = {
    faculty: 'Faculty',
    head: 'Head / Dean',
    staff: 'Staff',
    director: 'Director',
    vp: 'Vice President',
    oup: 'OUP',
};

/**
 * A person's role as shown in the app: staff assigned to an office are office staff of that
 * office, and staff with no office are the technical staff who administer the system.
 */
export function roleLabel(role: Role, office?: Office | null): string {
    if (role === 'staff') {
        if (!office) return 'Technical Staff';
        return BRAND_KEY === 'oris' ? `${BRAND.officeName} Staff` : `Office Staff · ${OFFICE_LABELS[office]}`;
    }
    if (role === 'director' && office) return `Director for ${OFFICE_LABELS[office]}`;
    return office ? `${ROLE_LABELS[role]} · ${OFFICE_LABELS[office]}` : ROLE_LABELS[role];
}

export const OFFICE_LABELS: Record<Office, string> = {
    research: 'Research',
    innovation: 'Innovation',
    extension: 'Extension',
};

export const STAGE_LABELS: Record<Stage, string> = {
    proposal: 'Proposal',
    ongoing: 'Ongoing',
    completed: 'Completed',
    terminated: 'Terminated',
};

export const VERIFICATION_LABELS: Record<UpdateStatus, string> = {
    pending: 'Awaiting verification',
    verified: 'Verified',
    returned: 'Returned for correction',
    withdrawn: 'Withdrawn',
};

export const OUTCOME_LABELS: Record<string, string> = {
    publication: 'Publication',
    presentation: 'Paper presentation',
    commercialization: 'Commercialization',
    policy: 'Adopted as policy',
    technology_transfer: 'Technology transfer',
};

export const INDEXING_LABELS: Record<string, string> = {
    scopus: 'Scopus',
    wos: 'Web of Science',
    aci: 'ASEAN Citation Index',
    other: 'Other indexed',
    none: 'Not indexed',
};

export const CERTIFICATE_LABELS: Record<string, string> = {
    participation: 'Certificate of Participation',
    completion: 'Certificate of Completion',
    publication: 'Certificate of Publication',
    utilization: 'Certificate of Utilization',
};

export const PURPOSE_LABELS: Record<string, string> = {
    promotion: 'Promotion',
    reclassification: 'Reclassification',
    ipcr: 'IPCR documentation',
    other: 'Other',
};

/** The enabled offices as a title: "Research", or "Research, Innovation, and Extension". */
export function officeTitle(offices: Office[] | undefined): string {
    return officeWork(offices, 'and').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bAnd\b/, 'and');
}

/**
 * The kind of work the enabled offices cover, for sentences such as "Start a research record":
 * "research" for the Research office alone, "research, innovation, or extension" for all three.
 */
export function officeWork(offices: Office[] | undefined, conjunction: 'or' | 'and' = 'or'): string {
    const names = (offices?.length ? offices : ['research' as Office]).map((o) => OFFICE_LABELS[o].toLowerCase());
    if (names.length === 1) return names[0];
    return `${names.slice(0, -1).join(', ')}${names.length > 2 ? ',' : ''} ${conjunction} ${names[names.length - 1]}`;
}

export function formatDate(value: string | null | undefined, withTime = false): string {
    if (!value) return '—';
    const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    });
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatPeso(value: string | number | null | undefined): string {
    if (value === null || value === undefined || value === '') return '—';
    return Number(value).toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
}

export function canSubmit(role: Role | undefined): boolean {
    return role === 'faculty' || role === 'head';
}
