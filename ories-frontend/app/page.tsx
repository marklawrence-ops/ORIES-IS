'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import api, { errorMessage, saveSession } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import PublicShell from '@/components/PublicShell';
import { Alert, Button, Eyebrow, Field, Input } from '@/components/ui';
import { officeWork } from '@/lib/format';
import { useLookups } from '@/lib/hooks';

const CAMPUSES = ['Tacloban', 'Burauen', 'Carigara', 'Dulag', 'Ormoc', 'Tanauan'];

export default function LoginPage() {
    const router = useRouter();
    const lookups = useLookups();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleLogin = async (e: FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const response = await api.post('/login', { email, password });
            saveSession(response.data.access_token, response.data.user.role);
            router.push('/dashboard');
        } catch (err) {
            setError(errorMessage(err, 'Authentication failed. Please check your credentials.'));
            setLoading(false);
        }
    };

    return (
        <PublicShell active="signin">

            <div className="mx-auto grid w-full max-w-[1160px] flex-1 items-center gap-10 py-10 lg:grid-cols-[1.15fr_1fr]">
                <div>
                    <Eyebrow dot className="mb-4">Eastern Visayas State University</Eyebrow>
                    <h1 className="page-title font-display text-[34px] font-semibold leading-[1.1] tracking-[-0.04em] sm:text-[46px]">{BRAND.long}</h1>
                    <p className="mt-5 max-w-lg text-[15px] text-gray-500">
                        Submit, verify, and report {officeWork(lookups?.offices, 'and')} records from proposal to presentation, publication,
                        commercialization, policy, and technology transfer, in one place for every EVSU campus.
                    </p>
                    <div className="mt-8 flex flex-wrap gap-2">
                        {CAMPUSES.map((c) => <span key={c} className="corner-tag">{c}</span>)}
                    </div>
                </div>

                <form onSubmit={handleLogin} className="glass-card w-full max-w-md justify-self-center space-y-5 rounded-[26px] p-7 lg:justify-self-end">
                    <div>
                        <Eyebrow className="mb-2">Secure sign in</Eyebrow>
                        <h2 className="font-display text-2xl font-semibold tracking-[-0.03em] text-gray-900">Welcome back</h2>
                        <p className="text-sm text-gray-500">Use your EVSU account.</p>
                    </div>
                    {error && <Alert>{error}</Alert>}
                    <Field label="Email address">
                        <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@evsu.edu.ph" />
                    </Field>
                    <Field label="Password">
                        <Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                    </Field>
                    <Button type="submit" disabled={loading} className="w-full py-3">{loading ? 'Signing in…' : 'Sign in →'}</Button>
                    <p className="text-center text-sm text-gray-500">
                        Faculty or non-teaching personnel without an account?{' '}
                        <Link href="/register" className="font-semibold text-brand-700 hover:underline">Register</Link>
                    </p>
                    <p className="text-center text-xs text-gray-500">
                        <Link href="/verify" className="hover:underline">Verify a certificate issued by {BRAND.office}</Link>
                    </p>
                </form>
            </div>
        </PublicShell>
    );
}
