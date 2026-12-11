'use client';

// Who is signed in, in the top right corner of every page as usual: their Google photo (or
// initials) and, on click, their name, email and the way out. It used to be a block at the foot of
// the side menu that took its space (his decision, 21/10/2026).
import { useCallback, useMemo, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '../../../shared/ui/button.tsx';
import { FloatingPanel } from '../../../shared/ui/floating-panel.tsx';
import { useDismissOnOutside } from '../../../shared/ui/use-dismiss-on-outside.ts';

const initials = (name: string | null, email: string) =>
    (name ?? email)
        .split(/[\s.@]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]!.toUpperCase())
        .join('');

function Avatar({ name, email, image }: { name: string | null; email: string; image: string | null }) {
    const [broken, setBroken] = useState(false);
    if (image && !broken)
        // A Google photo (lh3.googleusercontent.com): a plain <img>, no next/image domain to allow,
        // and no referrer, which Google may refuse.
        return <img src={image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-8 rounded-full object-cover" />;
    return (
        <span className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-small font-semibold text-primary-strong">
            {initials(name, email)}
        </span>
    );
}

export function UserMenu({ email, name, image }: { email: string; name: string | null; image: string | null }) {
    // As the guide's /dev/inroconta: a floating panel (with its shadow: it is over the page) with the
    // name, the email and the way out, closed by a click outside or Escape.
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const roots = useMemo(() => [anchor, panel], []);
    const close = useCallback(() => setOpen(false), []);
    useDismissOnOutside(open, roots, close);
    return (
        <>
            <button
                ref={anchor}
                type="button"
                onClick={() => setOpen((o) => !o)}
                title={name ? `${name} · ${email}` : email}
                aria-label="Tu cuenta"
                aria-expanded={open}
                className="flex rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
            >
                <Avatar name={name} email={email} image={image} />
            </button>
            <FloatingPanel open={open} anchorRef={anchor} panelRef={panel} label="Tu cuenta" className="w-64 p-3">
                {name && <p className="truncate text-ui font-semibold">{name}</p>}
                <p className="truncate text-small text-ink-2" title={email}>
                    {email}
                </p>
                {/* Straight out, no «are you sure» step: /api/salir drops the session and goes to /login. */}
                <form action="/api/salir" method="post" className="mt-3 border-t border-divider pt-3">
                    <Button type="submit" variant="ghost">
                        <LogOut size={16} /> Cerrar sesión
                    </Button>
                </form>
            </FloatingPanel>
        </>
    );
}
