// The whole kardex as the robot keeps it now, compact (WireKardex): the Kardex screen compares an
// uploaded Excel against it and counts the late registrations, in the browser.
import { NextResponse } from 'next/server';
import { encodeKardexRows } from '../../../../modules/kardex/application/views.ts';
import { getKardexRows } from '../../../../modules/kardex/composition.ts';
import { currentUser } from '../../../../shared/auth/session.ts';
import { measure } from '../../../_lib/perf.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
    if (!(await currentUser())) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });
    const result = await measure('/api/kardex/movimientos', 'kardex de la base', getKardexRows());
    if (result.isErr()) return NextResponse.json({ error: result.error.message }, { status: 502 });
    return NextResponse.json(encodeKardexRows(result.value, new Date().toISOString()), { headers: { 'Cache-Control': 'private, no-store' } });
}
