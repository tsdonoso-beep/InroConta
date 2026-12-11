// Buscar factura on the server (?q=), for a browser that does not have the months of the book yet:
// the documents found, compact, at most 500 (composition.ts searchOnServer).
import { NextResponse, type NextRequest } from 'next/server';
import { searchOnServer } from '../../../../modules/comprobantes/composition.ts';
import { encodeDocs } from '../../../../modules/comprobantes/application/views.ts';
import { currentUser } from '../../../../shared/auth/session.ts';
import { measure } from '../../../_lib/perf.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
    if (!(await currentUser())) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });
    const q = (request.nextUrl.searchParams.get('q') ?? '').slice(0, 120);
    const result = await measure('/api/comprobantes/buscar', 'búsqueda', searchOnServer(q));
    if (result.isErr()) return NextResponse.json({ error: result.error.message }, { status: 502 });
    const { docs, total, months } = result.value;
    return NextResponse.json(
        { total, months, wire: encodeDocs({ docs, lines: 0, readAt: new Date().toISOString() }) },
        { headers: { 'Cache-Control': 'private, no-cache' } },
    );
}
