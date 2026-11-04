// The data a desktop app may read with its token (src/modules/apps): the token list of the
// environment, the Bearer header, and readAppData() against fake ports (no network, no base).
import { createHash } from 'node:crypto';
import { err, ok } from 'neverthrow';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppDataPort } from '../../../src/modules/apps/application/ports/AppDataPort.ts';
import { readAppData, type AppDataRequest } from '../../../src/modules/apps/application/readAppData.ts';
import { APP_DATA_PAGE } from '../../../src/modules/apps/domain/entities/AppData.ts';
import { bearerOf, parseTokenHashes } from '../../../src/modules/apps/domain/tokens.ts';
import { EnvTokenVerifier } from '../../../src/modules/apps/infrastructure/EnvTokenVerifier.ts';

// The verifier is server code: here `server-only` is nothing.
vi.mock('server-only', () => ({}));

const TOKEN = 'k'.repeat(43);
const sha = (t: string) => createHash('sha256').update(t).digest('hex');

describe('the app tokens', () => {
    it('reads «app=hash» pairs, several per app, and ignores what is malformed', () => {
        const m = parseTokenHashes(`carga-concar=${'a'.repeat(64)}, carga-concar=${'B'.repeat(64)},otra=123,=x,mala app=${'c'.repeat(64)}`);
        expect([...m]).toEqual([['carga-concar', ['a'.repeat(64), 'b'.repeat(64)]]]);
        expect(parseTokenHashes(undefined).size).toBe(0);
    });
    it('takes the token of a Bearer header only', () => {
        expect([bearerOf(`Bearer ${TOKEN}`), bearerOf(TOKEN), bearerOf('Bearer corto'), bearerOf(null)]).toEqual([TOKEN, '', '', '']);
    });
    describe('EnvTokenVerifier', () => {
        const before = process.env.APPS_DATOS_TOKENS;
        afterEach(() => {
            process.env.APPS_DATOS_TOKENS = before;
        });
        it('accepts the token whose SHA-256 the environment keeps, for that app only', () => {
            process.env.APPS_DATOS_TOKENS = `carga-concar=${sha(TOKEN)}`;
            const v = new EnvTokenVerifier();
            expect([v.accepts('carga-concar', TOKEN), v.accepts('carga-concar', TOKEN + 'x'), v.accepts('otra', TOKEN)]).toEqual([true, false, false]);
            delete process.env.APPS_DATOS_TOKENS;
            expect(v.accepts('carga-concar', TOKEN)).toBe(false);
        });
    });
});

describe('readAppData', () => {
    const asked: [string, number][] = [];
    const port = (rows: number | 'fail'): AppDataPort => ({
        page: async (set, _ruc, page) => {
            asked.push([set, page]);
            return rows === 'fail' ? err({ kind: 'source-failed', message: 'sire: timeout' }) : ok(Array.from({ length: rows }, (_, i) => ({ i })));
        },
    });
    const tokens = { accepts: (app: string, t: string) => app === 'carga-concar' && t === TOKEN };
    const req = (p: Partial<AppDataRequest>): AppDataRequest => ({ app: 'carga-concar', set: 'sire', page: null, authorization: `Bearer ${TOKEN}`, ...p });

    it('pages: a full page points to the next one, a short one ends', async () => {
        const full = await readAppData(port(APP_DATA_PAGE), tokens, '20512201611', req({ page: '2' }));
        expect(full.kind === 'page' && [full.page.pagina, full.page.siguiente, full.page.filas.length]).toEqual([2, 3, APP_DATA_PAGE]);
        const last = await readAppData(port(5), tokens, '20512201611', req({}));
        expect(last.kind === 'page' && [last.page.pagina, last.page.siguiente]).toEqual([0, null]);
    });
    it('refuses without the token, before saying anything about the sets', async () => {
        asked.length = 0;
        expect((await readAppData(port(1), tokens, 'x', req({ authorization: null }))).kind).toBe('unauthorized');
        expect((await readAppData(port(1), tokens, 'x', req({ set: 'usuarios', authorization: 'Bearer ' + 'z'.repeat(40) }))).kind).toBe('unauthorized');
        expect((await readAppData(port(1), tokens, 'x', req({ app: 'otra' }))).kind).toBe('unauthorized');
        expect(asked).toEqual([]);
    });
    it('knows only padrón, SSCO, SIRE and CONCAR, and whole pages from 0', async () => {
        expect((await readAppData(port(1), tokens, 'x', req({ set: 'concar' }))).kind).toBe('page');
        expect((await readAppData(port(1), tokens, 'x', req({ set: 'usuarios' }))).kind).toBe('not-found');
        expect((await readAppData(port(1), tokens, 'x', req({ page: '-1' }))).kind).toBe('bad-request');
        expect((await readAppData(port(1), tokens, 'x', req({ page: '1.5' }))).kind).toBe('bad-request');
        expect((await readAppData(port(1), tokens, 'x', req({ app: 'Mala App' }))).kind).toBe('bad-request');
    });
    it('says the base failed', async () => {
        expect(await readAppData(port('fail'), tokens, 'x', req({}))).toEqual({ kind: 'failed', message: 'sire: timeout' });
    });
});

describe('sireRow', () => {
    it('says where CONCAR already has the invoice, and nothing while it is still to register', async () => {
        vi.doMock('server-only', () => ({}));
        const { sireRow } = await import('../../../src/modules/apps/infrastructure/SupabaseAppDataAdapter.ts');
        const doc = { emisor_ruc: '20304293111', tipo: '01', serie: 'F015', numero: '475', registro_compras: [], comprobante_oc: [] };
        const en = sireRow({
            ...doc,
            concar_registro: [
                { periodo: 202609, asiento: '11-090010', total: '20.00', diferencia: null },
                { periodo: 202608, asiento: '11-080001', total: '1480.01', diferencia: '0.01' },
            ],
        });
        expect(en.concar).toEqual([
            { periodo: 202608, asiento: '11-080001', total: 1480.01, diferencia: 0.01 },
            { periodo: 202609, asiento: '11-090010', total: 20, diferencia: null },
        ]);
        expect(sireRow({ ...doc, concar_registro: null }).concar).toEqual([]);
    });
});

describe('concarRow', () => {
    it('hands every line of CONCAR, also the ones without a SUNAT document', async () => {
        vi.doMock('server-only', () => ({}));
        const { concarRow } = await import('../../../src/modules/apps/infrastructure/SupabaseAppDataAdapter.ts');
        expect(
            concarRow({ periodo: 202610, asiento: '11-100405', llave: '10156649878|03|0001|14615', moneda: 'PEN', total: '15.00', diferencia: null }),
        ).toEqual({
            periodo: 202610,
            asiento: '11-100405',
            llave: '10156649878|03|0001|14615',
            moneda: 'PEN',
            total: 15,
            diferencia: null,
        });
    });
});
