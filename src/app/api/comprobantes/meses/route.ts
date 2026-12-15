// The fingerprint of each month of the book (version_de_meses, migration v2 020), ~2 KB: the
// browser keeps every month it has under its fingerprint and asks only the months that changed
// (docs/ESTRATEGIA-DE-CARGA.md). The data code goes into each one (build.ts), because
// changing it may change what a month looks like on the wire.
import { NextResponse } from 'next/server';
import { getMonthVersions } from '../../../../modules/comprobantes/composition.ts';
import { currentUser } from '../../../../shared/auth/session.ts';
import { measure } from '../../../_lib/perf.ts';
import { BUILD } from '../build.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
    if (!(await currentUser())) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });
    const result = await measure('/api/comprobantes/meses', 'huellas de los meses', getMonthVersions());
    if (result.isErr()) return NextResponse.json({ error: result.error.message }, { status: 502 });
    const months = Object.fromEntries(Object.entries(result.value).map(([m, v]) => [m, `${v.slice(0, 16)}-${BUILD}`]));
    return NextResponse.json({ months }, { headers: { 'Cache-Control': 'private, no-cache' } });
}
