import { preload } from 'react-dom';
import { currentProfile, requireUser } from '../../shared/auth/session.ts';
import { Sidebar } from './_components/sidebar.tsx';
import { DOCS_URL } from './_comprobantes/docs-url.ts';
import { DocsWarmup } from './_comprobantes/docs-warmup.tsx';
import { FirstViews } from './_components/first-views.tsx';
import { SessionKeepAlive } from './_components/session-keep-alive.tsx';
import { UserMenu } from './_components/user-menu.tsx';

// Every page of the app goes through here: no user, straight to /login. The frame (menu) is a
// persistent layout: it mounts once and navigating only swaps the page.
// Per person, so never prerendered at build time.
export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
    const [user, profile] = await Promise.all([requireUser(), currentProfile()]);
    // The versions of the months start travelling from the <head>, before the page's JavaScript
    // runs. Then the first view of the other sections (FirstViews, docs/ESTRATEGIA-DE-CARGA.md).
    preload(DOCS_URL, { as: 'fetch', crossOrigin: 'use-credentials' });
    return (
        <div className="min-h-screen md:flex">
            <Sidebar isAdmin={user.role === 'admin'} />
            <main className="relative min-w-0 flex-1 p-4 md:px-7 md:pt-[22px] md:pb-10">
                {/* Who is in, in the top right corner (the page titles leave it room: pr-12). */}
                <div className="absolute top-3 right-4 md:top-[16px] md:right-7">
                    <UserMenu email={user.email} name={profile.name} image={profile.image} />
                </div>
                {children}
            </main>
            <DocsWarmup />
            <FirstViews />
            <SessionKeepAlive />
        </div>
    );
}
