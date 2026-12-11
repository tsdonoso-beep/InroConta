'use client';

// The pieces the sections share besides card and KPI: the labelled bar, the ring, the finder,
// «Ver más», the table classes, an empty line and a notice. Ports of filaBarra(), anillo(), the
// .tabla / .barra-filtros / .vacio styles of the Apps Script view.
import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { FilterPill } from './filter-pill.tsx';
import { SelectMenu } from './select-menu.tsx';

/** The classes of a data table: header cell, cell, number cell, sub-line. */
export const T = {
    table: 'w-full border-separate border-spacing-0 text-ui',
    headRow: 'text-left',
    // Cabecera sin fondo, con su línea debajo (divider-strong) y bordes verticales solo en los lados externos (la línea va en la celda: con border-separate un borde en la fila no se pinta).
    th: 'border-y border-y-divider bg-surface-2 border-b-divider-strong first:border-l first:border-l-divider last:border-r last:border-r-divider px-3 py-3 text-small font-medium text-ink-2',
    thNum: 'border-y border-y-divider bg-surface-2 border-b-divider-strong first:border-l first:border-l-divider last:border-r last:border-r-divider px-3 py-3 text-right text-small font-medium text-ink-2',
    // Filas de 10 px arriba y abajo y 12 a los lados (antes 16: en una herramienta con muchas filas por pantalla eran demasiado
    // altas). Las cifras, a la derecha (`text-right`) y con `tabular-nums`. La línea va en la celda: con
    // `border-separate` (que permite las esquinas redondeadas de la cabecera) un borde en la fila no se pinta.
    row: 'hover:bg-surface-2',
    td: 'border-b border-divider first:border-l last:border-r px-3 py-2.5 align-top',
    tdNum: 'border-b border-divider first:border-l last:border-r px-3 py-2.5 text-right align-top whitespace-nowrap tabular-nums',
    sub: 'mt-0.5 text-caption text-ink-3',
};

/**
 * Cabecera ordenable: la flecha se ve siempre. Gris con dos puntas = se puede ordenar por aquí; azul con una punta =
 * ordenada así. Va dentro de `<th>`; `aria-sort` lo pone el `<th>`, no este botón.
 */
export function SortTh({
    label,
    active,
    dir,
    onSort,
    num = false,
    fit = false,
}: {
    label: string;
    active: boolean;
    dir: 'asc' | 'desc';
    onSort: () => void;
    num?: boolean;
    fit?: boolean;
}) {
    const Icon = !active ? ChevronsUpDown : dir === 'asc' ? ArrowUp : ArrowDown;
    return (
        <th
            scope="col"
            aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
            className={`${num ? T.thNum : T.th}${fit ? ' w-px whitespace-nowrap' : ''}`}
        >
            <button
                type="button"
                onClick={onSort}
                className={`inline-flex items-center gap-1.5 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary ${active ? 'text-ink' : ''}`}
            >
                {label}
                <Icon size={12} className={`flex-none ${active ? 'text-primary' : 'text-ink-3'}`} aria-hidden />
            </button>
        </th>
    );
}

/** The colours a bar can take: a role, never a loose hex. */
export const BAR = {
    primary: 'bg-primary',
    teal: 'bg-teal',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    muted: 'bg-ink-3',
} as const;
export type BarColor = keyof typeof BAR;

export function BarRow({
    label,
    figures,
    pct,
    color = 'primary',
    note,
    title,
    chosen = false,
    onClick,
}: {
    label: ReactNode;
    figures: ReactNode;
    pct: number;
    color?: BarColor;
    note?: string;
    title?: string;
    chosen?: boolean;
    onClick?: () => void;
}) {
    const body = (
        <>
            {/* Con poco sitio, las cifras bajan debajo del nombre en vez de cortarlo («Mano de o…»). */}
            <div className="mb-[5px] flex flex-wrap items-baseline justify-between gap-x-2.5">
                <span className="min-w-0 text-ui font-medium">{label}</span>
                <span className="text-small whitespace-nowrap text-ink-2">{figures}</span>
            </div>
            {note && <div className="-mt-0.5 mb-[5px] text-caption text-ink-3">{note}</div>}
            <div className="h-2 overflow-hidden rounded-md bg-surface-3">
                <span className={`block h-full rounded-md ${BAR[color]}`} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
            </div>
        </>
    );
    const cls = `-mx-2 mb-[7px] block w-[calc(100%+16px)] rounded-lg px-2 pt-0.5 pb-2 text-left ${chosen ? 'bg-primary-soft' : 'hover:bg-surface-2'}`;
    return onClick ? (
        <button type="button" title={title} aria-pressed={chosen} onClick={onClick} className={cls}>
            {body}
        </button>
    ) : (
        <div title={title} className={cls}>
            {body}
        </div>
    );
}

const RING = { primary: 'stroke-primary', teal: 'stroke-teal', success: 'stroke-success', warning: 'stroke-warning', danger: 'stroke-danger' } as const;

/** A percentage as a ring, with the figure inside; `children` go to its right. */
export function Ring({ pct, color = 'primary', children }: { pct: number; color?: keyof typeof RING; children?: ReactNode }) {
    const r = 24,
        c = 2 * Math.PI * r;
    return (
        <div className="flex items-center gap-3.5">
            <svg width="62" height="62" viewBox="0 0 62 62" className="flex-none">
                <circle cx="31" cy="31" r={r} fill="none" className="stroke-surface-3" strokeWidth="5" />
                <circle
                    cx="31"
                    cy="31"
                    r={r}
                    fill="none"
                    className={RING[color]}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={`${(c * pct) / 100} ${c}`}
                    transform="rotate(-90 31 31)"
                />
                <text x="31" y="35.5" textAnchor="middle" fontSize="13" fontWeight="600" className="fill-ink">
                    {pct} %
                </text>
            </svg>
            {children && <div className="min-w-0 text-small text-ink-2">{children}</div>}
        </div>
    );
}

/** The look of every form control: search box, select, period picker. */
export const CONTROL =
    'rounded-control border border-control bg-surface px-2.5 py-2 text-ui outline-none hover:border-control-hover focus:border-primary disabled:border-divider disabled:bg-disabled disabled:text-disabled-ink';

/** A search box that tells its value `delay` ms after the last key (the old view's 150 ms). */
export function SearchBox({
    value,
    onChange,
    placeholder,
    delay = 150,
    className = '',
    inputMode,
}: {
    value: string;
    onChange: (v: string) => void;
    placeholder: string;
    delay?: number;
    className?: string;
    inputMode?: 'numeric' | 'text';
}) {
    const [text, setText] = useState(value);
    // Un valor cambiado desde fuera («Quitar filtros») se muestra al momento, durante el render (sin otro repintado).
    const [outside, setOutside] = useState(value);
    if (value !== outside) {
        setOutside(value);
        setText(value);
    }
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
    return (
        <input
            type="search"
            value={text}
            inputMode={inputMode}
            placeholder={placeholder}
            onChange={(e) => {
                const v = e.target.value;
                setText(v);
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => onChange(v), delay);
            }}
            className={`${CONTROL} min-w-[220px] flex-1 ${className}`}
        />
    );
}

export const FilterRow = ({ children }: { children: ReactNode }) => <div className="mb-3.5 flex flex-wrap items-center gap-2.5">{children}</div>;

export function TextButton({ children, onClick, className = '' }: { children: ReactNode; onClick: () => void; className?: string }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`rounded px-1 py-1.5 text-small font-medium text-primary hover:text-primary-strong active:text-primary-active focus-visible:outline-2 focus-visible:outline-primary ${className}`}
        >
            {children}
        </button>
    );
}

/** «Ver más» under a list cut at `shown` of `total`. */
export function MoreButton({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
    if (total <= shown) return null;
    return (
        <TextButton onClick={onMore} className="mt-2.5">
            Ver más ({total - shown} más)
        </TextButton>
    );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-2 text-ui text-ink-3">{children}</p>;

// El aviso se viste como el toast (src/ui/toaster.tsx): la tarjeta blanca de la app con borde gris fino, y la clase de aviso
// (error, advertencia, información o correcto) la dice solo el color del icono. Se diferencian en lo demás: el aviso vive en
// la página y se queda mientras sea cierto; el toast flota y se va solo. El icono del amarillo es marrón (warning-strong):
// amarillo sobre blanco no se ve. Se puede cerrar (la equis) para que no moleste; vuelve en cuanto se recarga la pantalla.
const NOTICE = {
    danger: { icono: 'text-danger', Icon: CircleAlert },
    warning: { icono: 'text-warning-strong', Icon: TriangleAlert },
    info: { icono: 'text-primary', Icon: Info },
    success: { icono: 'text-success', Icon: CircleCheck },
};
/**
 * `cerrable` (por defecto sí): la equis lo oculta. `onClose` avisa a la pantalla, por si quiere recordar que se cerró.
 * Un aviso que NO debe poder cerrarse (algo que bloquea el trabajo) pasa `cerrable={false}`.
 */
export function Notice({
    tone = 'danger',
    children,
    cerrable = true,
    onClose,
}: {
    tone?: keyof typeof NOTICE;
    children: ReactNode;
    cerrable?: boolean;
    onClose?: () => void;
}) {
    const [visible, setVisible] = useState(true);
    if (!visible) return null;
    const { icono, Icon } = NOTICE[tone];
    return (
        <div
            role={tone === 'danger' ? 'alert' : 'status'}
            className="mb-4 flex w-fit max-w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-ui text-ink"
        >
            <Icon size={18} aria-hidden className={`flex-none ${icono}`} />
            <div className="min-w-0">{children}</div>
            {cerrable && (
                <button
                    type="button"
                    onClick={() => {
                        setVisible(false);
                        onClose?.();
                    }}
                    aria-label="Cerrar el aviso"
                    className="-my-1 -mr-2 ml-1 flex-none cursor-pointer rounded-inner p-1 text-ink-3 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
                >
                    <X size={16} />
                </button>
            )}
        </div>
    );
}

/** The title of a section that does not use the SUNAT filters. */

/** Baja (con suavidad) a una parte de la misma pantalla: lo que hace la flecha ↗ de un KPI. Respeta «reducir movimiento». */
export function goTo(id: string) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

/**
 * El título de la pantalla (`text-display`) y, debajo, una línea que dice para qué sirve (`lead`, `text-ui` en gris).
 * `pr-12`: la esquina de arriba a la derecha es de quien entró (el menú de usuario).
 */
export function SectionTitle({ title, lead }: { title: string; lead?: ReactNode }) {
    return (
        <header className="mb-5 pr-12">
            <h1 className="text-display font-semibold">{title}</h1>
            {lead && <p className="mt-1 text-ui text-ink-2">{lead}</p>}
        </header>
    );
}

/**
 * En el celular (bajo md) una tabla se vuelve una lista de tarjetas: la cabecera se oculta, cada fila es una cuadrícula de 4
 * columnas y cada valor lleva arriba el nombre de su columna (`data-label`). Cada tabla coloca sus celdas con
 * col-span/order; en el computador no cambia nada.
 */
export const STACK = {
    table: 'max-md:block',
    head: 'max-md:hidden',
    body: 'max-md:block',
    row: 'max-md:grid max-md:border-b max-md:border-divider max-md:grid-cols-4 max-md:items-start max-md:gap-x-2 max-md:gap-y-1.5 max-md:py-2.5',
    cell: 'max-md:block max-md:border-0! max-md:p-0 max-md:text-left',
    label: 'max-md:before:block max-md:before:text-small max-md:before:font-medium max-md:before:text-ink-3 max-md:before:content-[attr(data-label)]',
};

/** Las <option value="…">texto</option> de un select, como lista de opciones. */
function optionsOf(children: ReactNode) {
    return Children.toArray(children).flatMap((c) =>
        isValidElement<{ value?: string | number; children?: ReactNode }>(c) && c.props.value !== undefined
            ? [{ value: String(c.props.value), label: Children.toArray(c.props.children).join('') }]
            : [],
    );
}

/**
 * La píldora de filtro (FilterPill) escrita como un select: sus hijos son <option>. Para las barras de filtros. Se marca como
 * activa cuando se elige algo que no es la primera opción (la neutra); `active` lo fija.
 */
export function FilterSelect({
    value,
    onChange,
    children,
    label,
    active,
}: {
    value: string;
    onChange: (v: string) => void;
    children: ReactNode;
    label?: string;
    active?: boolean;
}) {
    return <FilterPill label={label} value={value} onChange={onChange} options={optionsOf(children)} active={active} />;
}

/** El desplegable de campo (SelectMenu) escrito como un <select>: sus hijos son <option value="…">texto</option>. */
export function Select({
    value,
    onChange,
    children,
    label,
    title,
    id,
    disabled,
    className,
    placeholder,
    'aria-invalid': invalid,
    'aria-describedby': describedBy,
}: {
    value: string;
    onChange: (v: string) => void;
    children: ReactNode;
    label?: string;
    title?: string;
    id?: string;
    disabled?: boolean;
    className?: string;
    placeholder?: string;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
}) {
    return (
        <span title={title} className={`block ${className ?? ''}`}>
            <SelectMenu
                id={id}
                value={value}
                onChange={onChange}
                options={optionsOf(children)}
                label={label}
                disabled={disabled}
                placeholder={placeholder}
                aria-invalid={invalid}
                aria-describedby={describedBy}
            />
        </span>
    );
}
