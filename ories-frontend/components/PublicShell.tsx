import Link from 'next/link';
import type { ReactNode } from 'react';
import { BRAND } from '@/lib/brand';
import { BuildingIcon } from './ui';

/** Frame of the pages anyone can open (sign in, registration, certificate verification): the floating top bar. */
export default function PublicShell({ children, active }: { children: ReactNode; active?: 'signin' | 'register' | 'verify' }) {
    const link = (href: string, label: string, key: typeof active) => (
        <Link href={href} className={`nav-pill ${active === key ? 'nav-pill-active' : ''}`}>{label}</Link>
    );

    return (
        <div className="workspace-content flex min-h-screen flex-col px-4 py-3 sm:px-6">
            <header className="workspace-topbar mx-auto flex w-full max-w-[1160px] items-center gap-3 rounded-[22px] px-3 py-2.5 sm:px-4">
                <Link href="/" className="flex items-center gap-3">
                    <span className="brand-mark flex h-9 w-9 items-center justify-center rounded-full"><BuildingIcon /></span>
                    <span className="leading-tight">
                        <span className="topbar-title block font-display text-[13px] font-bold tracking-wide">{BRAND.short}</span>
                        <span className="topbar-sub block font-mono text-[8.5px] uppercase tracking-[0.16em]">{BRAND.tagline}</span>
                    </span>
                </Link>
                <nav className="ml-auto flex items-center gap-1">
                    {link('/', 'Sign In', 'signin')}
                    {link('/register', 'Register', 'register')}
                    <span className="hidden sm:inline">{link('/verify', 'Verify a Certificate', 'verify')}</span>
                </nav>
            </header>
            {children}
        </div>
    );
}
