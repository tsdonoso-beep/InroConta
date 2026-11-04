// What a desktop app (Carga CONCAR…) may read of the base, one page at a time:
//   GET /api/apps/<codigo>/datos/<padron|ssco|sire|concar>?pagina=0   (sire: each invoice with its OCs and its CONCAR
//   lines; concar: every line of CONCAR's purchase register, with or without a SUNAT document)
//   header Authorization: Bearer <token of the app>   (APPS_DATOS_TOKENS keeps its SHA-256)
// → 200 {conjunto, pagina, filas, siguiente, leido_en}: ask again with ?pagina=<siguiente> until it is null.
// PUBLIC route (the apps have no session, it does not go through answer()), but nothing comes out
// without the app's token, and only these four sets (src/modules/apps/domain/entities/AppData.ts).
import { NextResponse } from 'next/server';
import { appData } from '../../../../../../modules/apps/composition.ts';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: Request, { params }: { params: Promise<{ codigo: string; conjunto: string }> }) {
    const { codigo, conjunto } = await params;
    const outcome = await appData({
        app: codigo,
        set: conjunto,
        page: new URL(req.url).searchParams.get('pagina'),
        authorization: req.headers.get('authorization'),
    });
    switch (outcome.kind) {
        case 'page':
            return NextResponse.json(outcome.page, { headers: NO_STORE });
        case 'bad-request':
            return NextResponse.json({ error: outcome.message }, { status: 400, headers: NO_STORE });
        case 'unauthorized':
            return NextResponse.json({ error: outcome.message }, { status: 401, headers: { ...NO_STORE, 'WWW-Authenticate': 'Bearer' } });
        case 'not-found':
            return NextResponse.json({ error: outcome.message }, { status: 404, headers: NO_STORE });
        default:
            return NextResponse.json({ error: outcome.message }, { status: 502, headers: NO_STORE });
    }
}
