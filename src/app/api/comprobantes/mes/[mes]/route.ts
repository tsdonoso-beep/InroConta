// One month of the documents, compact (application/wire.ts). Asked as ?v=<its version> (from
// /api/comprobantes/meses): when the month is still that version, the browser may keep the answer
// for good (immutable), since a change makes a new version and so a new address.
import { NextResponse } from 'next/server';
import { getMonthDocs } from '../../../../../modules/comprobantes/composition.ts';
import { encodeDocs } from '../../../../../modules/comprobantes/application/views.ts';
import { currentUser } from '../../../../../shared/auth/session.ts';
import { measure } from '../../../../_lib/perf.ts';
import { BUILD } from '../../build.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ mes: string }> }) {
    if (!(await currentUser())) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });
    const { mes } = await params;
    const result = await measure('/api/comprobantes/mes', `mes ${mes}`, getMonthDocs(mes));
    if (result.isErr()) return NextResponse.json({ error: result.error.message }, { status: 502 });
    const version = `${result.value.version.slice(0, 16)}-${BUILD}`;
    const asked = new URL(request.url).searchParams.get('v');
    const cache = asked === version ? 'private, max-age=31536000, immutable' : 'private, no-cache';
    return NextResponse.json({ month: mes, version, wire: encodeDocs(result.value.snapshot) }, { headers: { 'Cache-Control': cache } });
}
