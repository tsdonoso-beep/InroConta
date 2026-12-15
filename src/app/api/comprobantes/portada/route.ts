// The cover of Resumen, a few KB (domain/policies/cover.ts). GET gives the newest one kept, without
// reading the base; POST makes today's, once a day, after a browser has brought every month.
import { NextResponse } from 'next/server';
import { getCover, makeCover } from '../../../../modules/comprobantes/composition.ts';
import { currentUser } from '../../../../shared/auth/session.ts';
import { measure } from '../../../_lib/perf.ts';

export const dynamic = 'force-dynamic';

const HEADERS = { 'Cache-Control': 'private, no-cache' };

export async function GET() {
    if (!(await currentUser())) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });
    return NextResponse.json({ cover: await measure('/api/comprobantes/portada', 'portada', getCover()) }, { headers: HEADERS });
}

export async function POST() {
    if (!(await currentUser())) return NextResponse.json({ error: 'Sin sesión.' }, { status: 401 });
    const made = await measure('/api/comprobantes/portada', 'armar la portada', makeCover());
    if (made.isErr()) return NextResponse.json({ error: made.error.message }, { status: 502 });
    return NextResponse.json({ day: made.value.day }, { headers: HEADERS });
}
