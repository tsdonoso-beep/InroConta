// /api/apps/<codigo>/datos/<conjunto>?pagina=N: checks the app's token, the set and the page, and
// reads one page. The route maps the outcome to HTTP (200 / 400 / 401 / 404 / 502).
import { APP_DATA_PAGE, APP_DATA_SETS, type AppDataPage, type AppDataSet } from '../domain/entities/AppData.ts';
import { isAppCode } from '../domain/policies.ts';
import { bearerOf } from '../domain/tokens.ts';
import type { AppDataPort, TokenVerifier } from './ports/AppDataPort.ts';

export interface AppDataRequest {
    app: string;
    set: string;
    page: string | null;
    /** The Authorization header as it came («Bearer <token>»). */
    authorization: string | null;
}

export type AppDataOutcome =
    | { kind: 'page'; page: AppDataPage<unknown> }
    | { kind: 'bad-request'; message: string }
    | { kind: 'unauthorized'; message: string }
    | { kind: 'not-found'; message: string }
    | { kind: 'failed'; message: string };

export async function readAppData(port: AppDataPort, tokens: TokenVerifier, companyRuc: string, req: AppDataRequest): Promise<AppDataOutcome> {
    const app = req.app.trim().toLowerCase();
    if (!isAppCode(app)) return { kind: 'bad-request', message: 'Código de aplicación inválido.' };
    // The token first: without it, not even which sets exist.
    const token = bearerOf(req.authorization);
    if (!token || !tokens.accepts(app, token)) return { kind: 'unauthorized', message: 'Token inválido para esta aplicación.' };
    const set = req.set as AppDataSet;
    if (!APP_DATA_SETS.includes(set)) return { kind: 'not-found', message: `No existe el conjunto «${req.set}» (${APP_DATA_SETS.join(', ')}).` };
    const page = req.page == null || req.page === '' ? 0 : Number(req.page);
    if (!Number.isInteger(page) || page < 0 || page > 10_000) return { kind: 'bad-request', message: 'Página inválida (0, 1, 2…).' };

    const rows = await port.page(set, companyRuc, page);
    if (rows.isErr()) return { kind: 'failed', message: rows.error.message };
    return {
        kind: 'page',
        page: {
            conjunto: set,
            pagina: page,
            filas: rows.value,
            siguiente: rows.value.length < APP_DATA_PAGE ? null : page + 1,
            leido_en: new Date().toISOString(),
        },
    };
}
