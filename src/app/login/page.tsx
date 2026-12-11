import { redirect } from 'next/navigation';
import { currentUser } from '../../shared/auth/session.ts';
import { Notice } from '../../shared/ui/bits.tsx';
import { CARD } from '../../shared/ui/card.tsx';
import { CuboRombos } from '../../shared/ui/marca.tsx';
import { SignInButton } from './sign-in-button.tsx';

// It reads the session (to send a signed-in person on) and ?error=: per request.
export const dynamic = 'force-dynamic';

const REASONS: Record<string, string> = {
    denied: 'Tu cuenta no tiene acceso. Pide a Contabilidad que te dé acceso a INROCONTA.',
    unverified: 'Google no confirmó el correo de esa cuenta.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
    if (await currentUser()) redirect('/');
    const { error } = await searchParams;
    const reason = error ? (REASONS[error] ?? 'No se pudo iniciar sesión. Vuelve a intentarlo.') : null;

    return (
        <main className="flex min-h-screen items-center justify-center p-4">
            <div className={`flex w-full max-w-sm flex-col items-center gap-5 ${CARD} p-8 text-center`}>
                {/* The brand as the menu draws it (the guide's cube of rhombi, filled). */}
                <CuboRombos size={56} variante="relleno" />
                <div>
                    <h1 className="text-title font-semibold">Inroconta</h1>
                    <p className="mt-1 text-ui text-ink-2">Contabilidad y legajo</p>
                </div>
                {reason && (
                    <Notice tone="danger" cerrable={false}>
                        {reason}
                    </Notice>
                )}
                <SignInButton />
                <p className="text-small text-ink-2">Solo cuentas @inroprin.com</p>
            </div>
        </main>
    );
}
