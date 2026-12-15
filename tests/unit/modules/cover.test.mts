// The cover of Resumen: the same figures the browser works out with every document.
import { describe, expect, it } from 'vitest';
import { detailGrid } from '../../fixtures/detail-sheet.mts';
import { monthsOf } from '../../../src/modules/comprobantes/domain/entities/Doc.ts';
import { coverKey, coverOf, currentYear, limaDay } from '../../../src/modules/comprobantes/domain/policies/cover.ts';
import { documentsFromLines } from '../../../src/modules/comprobantes/domain/policies/documents-from-lines.ts';
import { kpis, ofPeriod, scope } from '../../../src/modules/comprobantes/domain/policies/summary.ts';
import { detailFromSheet } from '../../../src/modules/comprobantes/infrastructure/detail-sheet.ts';

const grid = detailGrid().map((row) => row.map((c) => (c instanceof Date ? c.toLocaleDateString('en-GB', { timeZone: 'America/Lima' }) : c)));
const docs = documentsFromLines(detailFromSheet(grid));
const now = new Date('2026-12-15T15:00:00Z');

describe('coverOf', () => {
    it('has the year and everything, of purchases and sales, and survives the trip as JSON', () => {
        const cover = JSON.parse(JSON.stringify(coverOf(docs, now))) as ReturnType<typeof coverOf>;
        expect(Object.keys(cover.views).sort()).toEqual(['compra|', 'compra|a2026', 'venta|', 'venta|a2026']);
        const all = scope(docs, { origin: 'compra', currency: 'PEN', period: '', text: '' });
        const view = cover.views[coverKey('compra', 'a2026')];
        expect(view.k).toEqual(kpis(all, ofPeriod(all, 'a2026'), monthsOf(docs), 'a2026'));
        expect(view.k.count).toBeGreaterThan(0);
        expect(view.bars.map((b) => b.month)).toEqual(monthsOf(docs));
    });

    it('goes by the day of Lima, not of the server', () => {
        const lateNewYearsEve = new Date('2027-01-01T03:00:00Z');
        expect([limaDay(lateNewYearsEve), currentYear(lateNewYearsEve)]).toEqual(['2026-12-31', 'a2026']);
    });
});
