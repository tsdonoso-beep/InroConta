// The documents for the browser, compact (application/wire.ts), once per tab: the SUNAT screens
// share them from memory (_comprobantes/docs-store.ts) instead of each page carrying 7 MB.
// The ETag is the version of the book (libro_huella), the same on every server instance, plus the
// build (a new deploy may change the wire): a browser that already has that book gets a 304 and
// nothing travels. Without a version, the instant this instance read it, as before 10/11/2026.
import { NextResponse } from 'next/server';
import { getDocuments } from '../../../modules/comprobantes/composition.ts';
import { encodeDocs } from '../../../modules/comprobantes/application/views.ts';
import { currentUser } from '../../../shared/auth/session.ts';
import { measure } from '../../_lib/perf.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    if (!(await currentUser())) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });
    const result = await measure('/api/comprobantes', 'documentos de la base', getDocuments());
    if (result.isErr()) return NextResponse.json({ error: result.error.message }, { status: 502 });

    const build = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local';
    const etag = `"${result.value.version ?? result.value.readAt}-${build}"`;
    const headers = { ETag: etag, 'Cache-Control': 'private, no-cache' };
    if (request.headers.get('if-none-match') === etag) return new NextResponse(null, { status: 304, headers });
    return NextResponse.json(encodeDocs(result.value), { headers });
}
