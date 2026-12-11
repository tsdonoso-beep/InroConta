// The title of a screen, as the guide draws it for INROCONTA (D:/ui-guia, /dev/inroconta): the
// name in text-title and, on its right and on its line, what switches the whole screen
// (Compras/Ventas, a screen's own buttons). pr-12: the top right corner belongs to who is in
// (UserMenu, in the layout).
import type { ReactNode } from 'react';

export function ScreenTitle({ title, right }: { title: string; right?: ReactNode }) {
    return (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 pr-12">
            <h1 className="text-title font-semibold">{title}</h1>
            {right}
        </div>
    );
}
