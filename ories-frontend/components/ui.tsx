import Link from 'next/link';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { BRAND } from '@/lib/brand';
import { formatDate, OFFICE_LABELS, STAGE_LABELS, VERIFICATION_LABELS } from '@/lib/format';
import type { Office, Stage, UpdateStatus } from '@/lib/types';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

const VARIANTS: Record<Variant, string> = {
    primary: 'btn-primary',
    secondary: 'btn-secondary',
    danger: 'rounded-full bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300',
    ghost: 'rounded-full text-brand-700 hover:bg-brand-50',
};

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
    return (
        <button
            className={`inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
            {...props}
        />
    );
}

export function ButtonLink({ href, variant = 'primary', className = '', children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
    return (
        <Link href={href} className={`inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold transition-colors ${VARIANTS[variant]} ${className}`}>
            {children}
        </Link>
    );
}

/** Small monospaced caption above a heading, e.g. "● ORIS WORKSPACE" or "CAMPUS ACTIVITY". */
export function Eyebrow({ children, dot = false, className = '' }: { children: ReactNode; dot?: boolean; className?: string }) {
    return (
        <p className={`eyebrow flex items-center gap-2 ${className}`}>
            {dot && <span className="h-1.5 w-1.5 rounded-full bg-gold-500" aria-hidden />}
            {children}
        </p>
    );
}

export function Card({ title, eyebrow, actions, children, className = '', bodyClassName = 'p-5' }: { title?: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
    return (
        <section className={`glass-card rounded-[22px] ${className}`}>
            {(title || actions || eyebrow) && (
                <header className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5">
                    <div>
                        {eyebrow && <Eyebrow className="mb-1">{eyebrow}</Eyebrow>}
                        {title && <h2 className="font-display text-[15px] font-semibold text-gray-900">{title}</h2>}
                    </div>
                    {actions}
                </header>
            )}
            <div className={bodyClassName}>{children}</div>
        </section>
    );
}

export function PageHeader({ title, description, actions, eyebrow = BRAND.workspace }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
    return (
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
                <Eyebrow dot className="mb-3">{eyebrow}</Eyebrow>
                <h1 className="page-title font-display text-[28px] font-semibold leading-tight tracking-[-0.03em] text-gray-900">{title}</h1>
                {description && <p className="mt-2 text-sm text-gray-500">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
        </div>
    );
}

/** The office building mark used in the top bar and sign-in page. */
export function BuildingIcon({ className = 'h-4 w-4' }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" /><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" /><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
            <path d="M10 6h4M10 10h4M10 14h4M10 18h4" />
        </svg>
    );
}

/** Two-letter initials for avatars: "Engr. Andrea Cruz" becomes "AC", skipping honorifics. */
export function initials(name: string): string {
    const words = name.replace(/[“”"]/g, '').split(/\s+/).filter((w) => w && !/\.$/.test(w) && /^[A-Za-zÀ-ÿ]/.test(w));
    const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
    return picked.map((w) => w[0]).join('').toUpperCase() || '?';
}

export function Avatar({ name, className = 'h-9 w-9 text-[11px]' }: { name: string; className?: string }) {
    return <span className={`avatar inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold ${className}`}>{initials(name)}</span>;
}

const BADGE_TONES = {
    gray: 'tone-gray',
    blue: 'tone-blue',
    green: 'tone-green',
    amber: 'tone-amber',
    red: 'tone-red',
    purple: 'tone-purple',
    brand: 'tone-brand',
};

export function Badge({ tone = 'gray', children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
    return <span className={`badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${BADGE_TONES[tone]}`}>{children}</span>;
}

/** Uppercase status pill used in record lists: filled for verified, outlined otherwise. */
export function StatusPill({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
    return <span className={`status-pill ${filled ? 'status-pill-filled' : ''}`}>{children}</span>;
}

/** Small outlined tag in a stat card's corner, e.g. "AY 2026" or "IN QUEUE". */
export function CornerTag({ children, solid = false }: { children: ReactNode; solid?: boolean }) {
    return <span className={`corner-tag ${solid ? 'corner-tag-solid' : ''}`}>{children}</span>;
}

export function StageBadge({ stage }: { stage: Stage }) {
    const tone = { proposal: 'gray', ongoing: 'blue', completed: 'green', terminated: 'red' } as const;
    return <Badge tone={tone[stage]}>{STAGE_LABELS[stage]}</Badge>;
}

export function VerificationBadge({ status }: { status: UpdateStatus }) {
    const tone = { pending: 'amber', verified: 'green', returned: 'red', withdrawn: 'gray' } as const;
    return <Badge tone={tone[status]}>{VERIFICATION_LABELS[status]}</Badge>;
}

export function DeadlineBadge({ deadline, endDate }: { deadline?: 'overdue' | 'ending_soon' | null; endDate?: string | null }) {
    if (!deadline) return null;
    return deadline === 'overdue'
        ? <Badge tone="red">Past end date{endDate ? ` (${formatDate(endDate)})` : ''}</Badge>
        : <Badge tone="amber">Ends {endDate ? formatDate(endDate) : 'soon'}</Badge>;
}

export function OfficeBadge({ office }: { office: Office }) {
    const tone = { research: 'brand', innovation: 'purple', extension: 'blue' } as const;
    return <Badge tone={tone[office]}>{OFFICE_LABELS[office]}</Badge>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
    return (
        <label className="block">
            <span className="field-label block">{label}</span>
            <div className="mt-1">{children}</div>
            {hint && !error && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
            {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
        </label>
    );
}

const INPUT = 'block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
    return <input {...props} className={`${INPUT} ${props.className ?? ''}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
    return <select {...props} className={`${INPUT} ${props.className ?? ''}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
    return <textarea rows={3} {...props} className={`${INPUT} ${props.className ?? ''}`} />;
}

export function Alert({ tone = 'red', children }: { tone?: 'red' | 'amber' | 'green' | 'blue'; children: ReactNode }) {
    const tones = {
        red: 'border-red-200 bg-red-50 text-red-800',
        amber: 'border-amber-200 bg-amber-50 text-amber-900',
        green: 'border-green-200 bg-green-50 text-green-800',
        blue: 'border-blue-200 bg-blue-50 text-blue-800',
    };
    return <div className={`alert rounded-2xl border px-4 py-3 text-sm ${tones[tone]}`}>{children}</div>;
}

export function EmptyState({ children }: { children: ReactNode }) {
    return <div className="glass-card rounded-[22px] p-10 text-center text-sm text-gray-500">{children}</div>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
    return <div className="py-10 text-center text-sm text-gray-500">{label}</div>;
}

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#3d0d15]/25 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={onClose}>
            <div className="popover max-h-[90vh] w-full max-w-lg overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between border-b border-black/5 px-5 py-3">
                    <h3 className="font-display font-semibold text-gray-900">{title}</h3>
                    <button onClick={onClose} className="text-xl leading-none text-gray-400 hover:text-gray-700" aria-label="Close">&times;</button>
                </div>
                <div className="p-5">{children}</div>
            </div>
        </div>
    );
}

export function Pagination({ page, lastPage, onChange }: { page: number; lastPage: number; onChange: (page: number) => void }) {
    if (lastPage <= 1) return null;
    return (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
            <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
            <span className="text-gray-600">Page {page} of {lastPage}</span>
            <Button variant="secondary" disabled={page >= lastPage} onClick={() => onChange(page + 1)}>Next</Button>
        </div>
    );
}
