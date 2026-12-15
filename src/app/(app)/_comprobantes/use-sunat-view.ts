'use client';

// What every section with the SUNAT filters needs: the documents (from the tab's store), the
// filters, the documents they leave and the KPIs, computed once per change. `k` is null while
// the documents travel: the screens draw their real cards with gaps meanwhile.
//
// Resumen (`cover`) does not wait for the whole book: it opens on the current year, with the cover
// made today (cover-store.ts) or, without one, as soon as that year's months are here.
import { useMemo } from 'react';
import {
    ALL_IN_PEN,
    coverKey,
    currencies as currenciesOf,
    currentYear,
    hasOtherCurrencies,
    monthsOf,
    ofPeriod,
    periodMonths,
    scope,
    viewOf,
    type Doc,
} from '../../../modules/comprobantes/application/views.ts';
import { parsePeriod, periodLabel } from '../../../shared/period.ts';
import { dayTime, symbol, thousands } from '../../../shared/ui/format.ts';
import { useCover } from './cover-store.ts';
import { useDocs } from './docs-store.ts';
import { useFilters } from './filters.tsx';

const NONE: Doc[] = [];

export function useSunatView({ cover: covered = false }: { cover?: boolean } = {}) {
    const { snapshot, year, error } = useDocs();
    const cover = useCover(covered);
    const partial = covered && !snapshot ? year : null;
    const docs = snapshot?.docs ?? partial?.docs ?? NONE;
    // What the filters offer: from the whole book, or from the cover while it travels.
    const choices = useMemo(
        () =>
            !snapshot && cover
                ? { months: cover.months, currencies: cover.currencies, canAllInPen: cover.canAllInPen }
                : { months: monthsOf(docs), currencies: currenciesOf(docs), canAllInPen: hasOtherCurrencies(docs) },
        [snapshot, cover, docs],
    );
    const { currencies, canAllInPen } = choices;
    const [f, set] = useFilters(currencies, covered ? currentYear() : '');
    const drawn = snapshot || !cover || f.text || f.currency !== currencies[0] ? null : (cover.views[coverKey(f.origin, f.period)] ?? null);
    // The year alone answers only for the periods inside it.
    const inYear = !!partial && !!parsePeriod(f.period)?.months?.every((m) => m.startsWith(partial.year));
    const ready = snapshot !== null || drawn !== null || inYear;
    const months = useMemo(() => (drawn || snapshot ? choices.months : monthsOf(docs)), [drawn, snapshot, choices, docs]);
    const all = useMemo(() => scope(docs, f), [docs, f]);
    const shown = useMemo(() => ofPeriod(all, f.period), [all, f.period]);
    const view = useMemo(() => drawn ?? (ready ? viewOf(all, shown, months, f.period) : null), [drawn, ready, all, shown, months, f.period]);
    const k = view?.k ?? null;
    /** The months the period lights in the charts ([] = everything). */
    const lit = useMemo(() => periodMonths(f.period), [f.period]);
    const buying = f.origin === 'compra';
    // «Todo en S/» shows soles.
    const cur = f.currency === ALL_IN_PEN ? 'PEN' : f.currency;
    const withoutRate = f.currency === ALL_IN_PEN ? ofPeriod(docs, f.period).filter((d) => d.origin === f.origin && d.totalPen == null).length : 0;
    const summary = k
        ? `${buying ? 'Compras' : 'Ventas'} en ${f.currency === ALL_IN_PEN ? 'S/ (todas las monedas)' : symbol(cur)} · ` +
          `${f.period ? periodLabel(parsePeriod(f.period)) : 'todo el período'} · ${thousands(k.count)} comprobantes` +
          (withoutRate ? ` · ${withoutRate} sin tipo de cambio, no sumados` : '') +
          (drawn && cover ? ` · cifras del ${dayTime(cover.readAt)}${error ? '' : ', actualizando'}` : '')
        : '';
    return {
        snapshot,
        error,
        ready,
        months,
        lit,
        f,
        set,
        all,
        shown,
        view,
        k,
        buying,
        cur,
        bar: { filters: f, set, months: choices.months, currencies, canAllInPen, summary, ready: ready || !!cover },
    };
}
