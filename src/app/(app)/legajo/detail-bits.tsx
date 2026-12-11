// The small pieces the opened folder's panels share: a labelled value, a titled list, a Drive link.
import type { ReactNode } from 'react';
import { LINK_CLASS } from '../../../shared/ui/button.tsx';

export const LINK = { target: '_blank', rel: 'noopener', className: LINK_CLASS } as const;

/** A labelled value of the info grid; nothing when the value is empty. */
export function Datum({ label, value }: { label: string; value: ReactNode }) {
    if (!value) return null;
    return (
        <div>
            <span className="mb-0.5 block text-caption font-medium tracking-[.06em] text-ink-2 uppercase">{label}</span>
            {value}
        </div>
    );
}

/** A titled list under the grid. */
export function DetailList({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="mt-3 text-small">
            <b className="mb-1 block text-caption font-medium tracking-[.06em] text-ink-2 uppercase">{title}</b>
            {children}
        </div>
    );
}
