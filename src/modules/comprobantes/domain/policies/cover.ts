// The cover: what Resumen shows on opening (the year and everything, purchases and sales), worked
// out with the same functions the browser uses on the documents, in a few KB. A browser without the
// months yet shows it while they travel (docs/ESTRATEGIA-DE-CARGA.md).
import { monthsOf, type Doc, type Origin } from '../entities/Doc.ts';
import { currencies, kindSlices, kpis, monthBars, ofPeriod, scope, type KindSlice, type Kpis, type MonthBar } from './summary.ts';

export interface CoverView {
    k: Kpis;
    bars: MonthBar[];
    slices: KindSlice[];
}

export interface Cover {
    /** yyyy-mm-dd (Lima) it was made, and the ISO instant. */
    day: string;
    readAt: string;
    months: string[];
    currencies: string[];
    canAllInPen: boolean;
    /** By coverKey: the origin and the period, in the most used currency and without a search. */
    views: Record<string, CoverView>;
}

export const coverKey = (origin: Origin, period: string) => `${origin}|${period}`;

/** Today in Lima (yyyy-mm-dd), wherever it runs. */
export const limaDay = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

/** The period Resumen opens on: the current year. */
export const currentYear = (now = new Date()) => `a${limaDay(now).slice(0, 4)}`;

export const hasOtherCurrencies = (docs: Doc[]) => docs.some((d) => d.totalPen != null && d.currency !== 'PEN');

export function viewOf(all: Doc[], shown: Doc[], months: string[], period: string): CoverView {
    return { k: kpis(all, shown, months, period), bars: monthBars(all, months), slices: kindSlices(shown) };
}

export function coverOf(docs: Doc[], now = new Date()): Cover {
    const months = monthsOf(docs);
    const options = currencies(docs);
    const views: Cover['views'] = {};
    for (const origin of ['compra', 'venta'] as const) {
        const all = scope(docs, { origin, currency: options[0] ?? 'PEN', period: '', text: '' });
        for (const period of [currentYear(now), '']) views[coverKey(origin, period)] = viewOf(all, ofPeriod(all, period), months, period);
    }
    return { day: limaDay(now), readAt: now.toISOString(), months, currencies: options, canAllInPen: hasOtherCurrencies(docs), views };
}
