'use client';

import { signIn } from 'next-auth/react';
import { useEffect, useRef, useState } from 'react';
import { buttonClass } from '../../shared/ui/button.tsx';

type Provider = 'inroprin' | 'google';

/** `sso`: the company account is on (Google stays as the way in if it fails). `auto`: go to it at once. */
export function SignInButton({ sso, auto }: { sso: boolean; auto: boolean }) {
    const [busy, setBusy] = useState<Provider | null>(auto ? 'inroprin' : null);
    const started = useRef(false);

    const enter = (provider: Provider) => {
        setBusy(provider);
        signIn(provider, { callbackUrl: '/' }).catch(() => setBusy(null));
    };

    useEffect(() => {
        if (!auto || started.current) return;
        started.current = true;
        signIn('inroprin', { callbackUrl: '/' }).catch(() => setBusy(null));
    }, [auto]);

    // Google is never disabled while the company account opens: if that one hangs, there is a way in.
    return (
        <div className="flex w-full flex-col gap-2">
            {sso && (
                <button type="button" disabled={busy !== null} onClick={() => enter('inroprin')} className={buttonClass('primary', 'lg', 'w-full')}>
                    {busy === 'inroprin' ? 'Entrando con tu cuenta…' : 'Entrar con tu cuenta INROPRIN'}
                </button>
            )}
            <button
                type="button"
                disabled={busy === 'google'}
                onClick={() => enter('google')}
                className={buttonClass(sso ? 'ghost' : 'primary', 'lg', 'w-full')}
            >
                {busy === 'google' ? 'Abriendo Google…' : 'Entrar con Google'}
            </button>
        </div>
    );
}
