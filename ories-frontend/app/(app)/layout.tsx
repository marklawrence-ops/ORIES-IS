'use client';

import { Suspense, type ReactNode } from 'react';
import AppShell from '@/components/AppShell';
import { AuthProvider } from '@/lib/auth';

export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
    return (
        <AuthProvider>
            {/* The shell reads the address's query string to highlight "My Records" */}
            <Suspense>
                <AppShell>{children}</AppShell>
            </Suspense>
        </AuthProvider>
    );
}
