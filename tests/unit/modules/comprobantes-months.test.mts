// The book one month at a time (GetMonthDocs, docs/ESTRATEGIA-DE-CARGA.md): each month is read
// once under its fingerprint, a month the base does not have is empty, and the lines of an
// invoice come from its month only.
import { describe, expect, it } from 'vitest';
import { ok } from 'neverthrow';
import { detailGrid } from '../../fixtures/detail-sheet.mts';
import type { MonthBookPort } from '../../../src/modules/comprobantes/application/ports/MonthBookPort.ts';
import { GetMonthDocs } from '../../../src/modules/comprobantes/application/use-cases/GetMonthDocs.ts';
import { splitNumber } from '../../../src/modules/comprobantes/domain/policies/search.ts';
import { documentsFromLines } from '../../../src/modules/comprobantes/domain/policies/documents-from-lines.ts';
import { detailFromSheet } from '../../../src/modules/comprobantes/infrastructure/detail-sheet.ts';
import type { FilaDetalleCpe } from '../../../src/shared/lib/export/items-sunat.ts';

const lines = detailFromSheet(detailGrid().map((row) => row.map((c) => (c instanceof Date ? c.toLocaleDateString('en-GB', { timeZone: 'America/Lima' }) : c))));

function book() {
    const byMonth = new Map<string, FilaDetalleCpe[]>();
    for (const l of lines) byMonth.set(String(l.periodo), [...(byMonth.get(String(l.periodo)) ?? []), l]);
    const reads: string[] = [];
    const port: MonthBookPort = {
        monthVersions: async () => ok(Object.fromEntries([...byMonth.keys()].map((m) => [m, `v${m}`]))),
        readMonth: async (month, version) => {
            reads.push(`${month}:${version}`);
            return ok(byMonth.get(String(month)) ?? []);
        },
    };
    return { use: new GetMonthDocs(port), reads, months: [...byMonth.keys()].sort() };
}

describe('GetMonthDocs', () => {
    it('gives each month its documents, and all of them together are the whole book', async () => {
        const b = book();
        expect(b.months.length).toBeGreaterThan(0);
        const docs = [];
        for (const m of b.months) {
            const r = (await b.use.month(m))._unsafeUnwrap();
            expect(r.version).toBe(`v${m}`);
            expect(r.snapshot.docs.every((d) => d.period === m)).toBe(true);
            docs.push(...r.snapshot.docs);
        }
        const whole = documentsFromLines(lines);
        expect(docs.map((d) => `${d.ruc}|${d.number}`).sort()).toEqual(whole.map((d) => `${d.ruc}|${d.number}`).sort());
    });

    it('answers an empty month for one the base does not have, and refuses a month that is not one', async () => {
        const b = book();
        const empty = (await b.use.month('203001'))._unsafeUnwrap();
        expect([empty.version, empty.snapshot.docs.length]).toEqual(['none', 0]);
        expect((await b.use.month('../x')).isErr()).toBe(true);
        expect(b.reads).toEqual([]);
    });

    it('finds the lines of an invoice in its month only', async () => {
        const b = book();
        const d = documentsFromLines(lines).find((x) => x.number.includes('-'))!;
        const { series, num } = splitNumber(d.number);
        const r = await b.use.linesOf(d.issuerRuc || d.ruc, series, num, d.period);
        expect(r.isOk()).toBe(true);
        expect(b.reads).toEqual([`${d.period}:v${d.period}`]);
    });

    it('reads every month once for the products', async () => {
        const b = book();
        const r = (await b.use.products())._unsafeUnwrap();
        expect(r.readAt).toBeTruthy();
        expect(b.reads.sort()).toEqual(b.months.map((m) => `${m}:v${m}`));
    });
});
