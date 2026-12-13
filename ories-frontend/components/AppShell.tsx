'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { formatDate, ROLE_SHORT } from '@/lib/format';
import type { NotificationItem, Role } from '@/lib/types';
import { BuildingIcon, initials } from './ui';

interface NavItem {
    href: string;
    label: string;
    roles?: Role[];
    adminOnly?: boolean;
}

// Labels are written as hashtags in the top bar: "My Records" becomes "#MyRecords"
const NAV: NavItem[] = [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/projects?scope=mine', label: 'My Records', roles: ['faculty', 'head'] },
    { href: '/projects/new', label: 'Submit A Proposal', roles: ['faculty', 'head'] },
    { href: '/projects', label: 'Search Records' },
    { href: '/verification', label: 'Verification', roles: ['staff', 'director'] },
    { href: '/certificates', label: 'Certificates' },
    { href: '/tagging', label: 'Tagging', roles: ['faculty', 'head'] },
    { href: '/reports', label: 'Reports' },
    { href: '/org-chart', label: 'Org Chart' },
];

const ADMIN: NavItem[] = [
    { href: '/admin/users', label: 'User Accounts', adminOnly: true },
    { href: '/admin/targets', label: 'Office Targets', roles: ['staff', 'director', 'vp'] },
    { href: '/admin/storage', label: 'Storage & Drive Import', roles: ['staff'] },
];

const hashtag = (label: string) => `#${label.replace(/[^A-Za-z0-9]/g, '')}`;

export default function AppShell({ children }: { children: ReactNode }) {
    const { user, logout, hasRole } = useAuth();
    const pathname = usePathname();
    // "My Records" and "Search Records" share /projects; the scope in the address tells them apart
    const mine = useSearchParams().get('scope') === 'mine';
    // The mobile menu closes whenever the page changes
    const [menuFor, setMenuFor] = useState<string | null>(null);
    const menuOpen = menuFor === pathname;
    const setMenuOpen = (open: boolean) => setMenuFor(open ? pathname : null);

    const allowed = (item: NavItem) => (item.adminOnly ? user.can_manage_users : !item.roles || hasRole(...item.roles));
    const nav = NAV.filter(allowed);
    const admin = ADMIN.filter(allowed);

    const isActive = (href: string) => {
        const path = href.split('?')[0];
        if (path === '/projects') return pathname === '/projects' && href.includes('scope=mine') === mine;
        if (path === '/projects/new') return pathname === '/projects/new';
        return pathname.startsWith(path);
    };

    const pill = (item: NavItem, block = false) => (
        <Link
            key={item.href}
            href={item.href}
            className={`nav-pill ${block ? 'block' : ''} ${isActive(item.href) ? 'nav-pill-active' : ''}`}
        >
            {hashtag(item.label)}
        </Link>
    );

    return (
        <div className="flex min-h-screen flex-col">
            <header className="no-print sticky top-0 z-30 px-3 pt-3 sm:px-6">
                <div className="workspace-topbar mx-auto flex max-w-[1160px] items-center gap-3 rounded-[22px] px-3 py-2.5 sm:px-4">
                    <Link href="/dashboard" className="flex shrink-0 items-center gap-3 pr-1">
                        <span className="brand-mark flex h-9 w-9 items-center justify-center rounded-full"><BuildingIcon /></span>
                        <span className="leading-tight">
                            <span className="topbar-title block font-display text-[13px] font-bold tracking-wide">{BRAND.short}</span>
                            <span className="topbar-sub block font-mono text-[8.5px] uppercase tracking-[0.16em]">{BRAND.tagline}</span>
                        </span>
                    </Link>
                    <span className="topbar-divider hidden h-8 w-px xl:block" />

                    <nav className="no-scrollbar hidden min-w-0 flex-1 items-center justify-center gap-1 overflow-x-auto xl:flex" aria-label="Main">
                        {nav.map((item) => pill(item))}
                        {admin.length > 0 && <AdminMenu items={admin} active={admin.some((i) => isActive(i.href))} render={(i) => pill(i, true)} />}
                    </nav>

                    <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
                        <NotificationBell />
                        <ThemeToggle />
                        <span className="topbar-divider hidden h-8 w-px sm:block" />
                        <Link href="/account" className="flex items-center gap-2 rounded-full pr-1" title="Account">
                            <span className="avatar flex h-8 w-8 items-center justify-center rounded-full font-display text-[11px] font-bold">{initials(user.name)}</span>
                            <span className="hidden leading-tight md:block xl:hidden 2xl:block">
                                <span className="topbar-title block max-w-[140px] truncate text-[12px] font-semibold">{user.name}</span>
                                <span className="topbar-sub block font-mono text-[8.5px] uppercase tracking-[0.14em]">{ROLE_SHORT[user.role]}</span>
                            </span>
                        </Link>
                        <button onClick={logout} className="icon-button hidden sm:flex" aria-label="Log out" title="Log out">
                            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
                        </button>
                        <button className="icon-button flex xl:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label="Open menu" aria-expanded={menuOpen}>
                            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
                        </button>
                    </div>
                </div>

                {menuOpen && (
                    <div className="workspace-topbar mx-auto mt-2 max-w-[1160px] rounded-[22px] p-3 xl:hidden">
                        <div className="grid gap-1 sm:grid-cols-2">
                            {nav.map((item) => pill(item, true))}
                            {admin.map((item) => pill(item, true))}
                            <button onClick={logout} className="nav-pill block text-left sm:hidden">#LogOut</button>
                        </div>
                    </div>
                )}
            </header>

            <main className="workspace-content mx-auto w-full max-w-[1160px] flex-1 px-4 py-8 sm:px-6">{children}</main>
        </div>
    );
}

function AdminMenu({ items, active, render }: { items: NavItem[]; active: boolean; render: (item: NavItem) => ReactNode }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    return (
        <div ref={ref} className="relative">
            <button onClick={() => setOpen(!open)} className={`nav-pill ${active ? 'nav-pill-active' : ''}`} aria-expanded={open}>#Admin ▾</button>
            {open && (
                <div className="popover absolute right-0 z-40 mt-2 w-56 p-2" onClick={() => setOpen(false)}>
                    {items.map((item) => render(item))}
                </div>
            )}
        </div>
    );
}

// The appearance lives on <html data-theme>, so the toggle reads it from there and follows its changes
const subscribeTheme = (onChange: () => void) => {
    const observer = new MutationObserver(onChange);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
};

/** Light and dark appearance, remembered in this browser. The choice is applied before paint by app/layout.tsx. */
function ThemeToggle() {
    const dark = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.theme === 'dark', () => false);

    const toggle = () => {
        const next = !dark;
        document.documentElement.dataset.theme = next ? 'dark' : 'light';
        try {
            localStorage.setItem('theme', next ? 'dark' : 'light');
        } catch {
            // Storage can be unavailable (private windows); the choice then lasts for this page only
        }
    };

    return (
        <button onClick={toggle} className="icon-button flex" aria-label={dark ? 'Use light appearance' : 'Use dark appearance'} title={dark ? 'Light appearance' : 'Dark appearance'}>
            {dark ? (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
            )}
        </button>
    );
}

function NotificationBell() {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<NotificationItem[]>([]);
    const [unread, setUnread] = useState(0);

    const load = () =>
        api.get('/notifications').then((res) => {
            setItems(res.data.items);
            setUnread(res.data.unread);
        }).catch(() => undefined);

    useEffect(() => {
        load();
        const timer = setInterval(load, 60_000);
        return () => clearInterval(timer);
    }, []);

    const openItem = async (item: NotificationItem) => {
        if (!item.read_at) await api.post(`/notifications/${item.id}/read`).catch(() => undefined);
        setOpen(false);
        load();
        if (item.link) router.push(item.link);
    };

    return (
        <div className="relative">
            <button onClick={() => setOpen(!open)} className="icon-button relative flex" aria-label="Notifications">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
                {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-gold-500 px-1.5 font-mono text-[9px] font-bold text-white">{unread}</span>}
            </button>
            {open && (
                <div className="popover absolute right-0 z-40 mt-3 w-80 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-black/5 px-4 py-3">
                        <span className="eyebrow">Notifications</span>
                        {unread > 0 && (
                            <button className="text-xs text-brand-700 hover:underline" onClick={() => api.post('/notifications/read-all').then(load)}>
                                Mark all read
                            </button>
                        )}
                    </div>
                    <ul className="max-h-96 overflow-y-auto">
                        {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-gray-500">No notifications yet.</li>}
                        {items.map((item) => (
                            <li key={item.id}>
                                <button onClick={() => openItem(item)} className={`block w-full border-b border-black/5 px-4 py-3 text-left hover:bg-brand-50/50 ${item.read_at ? '' : 'bg-brand-50/60'}`}>
                                    <p className="text-sm font-medium text-gray-900">{item.title}</p>
                                    {item.body && <p className="line-clamp-2 text-xs text-gray-600">{item.body}</p>}
                                    <p className="mt-1 font-mono text-[10px] text-gray-400">{formatDate(item.created_at, true)}</p>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
