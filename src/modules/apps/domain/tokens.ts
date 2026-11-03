// The tokens of the desktop apps, as the server keeps them: APPS_DATOS_TOKENS in Vercel's
// environment, «carga-concar=<sha256 hex>,otra-app=<sha256 hex>» (several per app to rotate one
// without stopping the PCs). Only the hash is kept: the token itself lives in each PC's .env and
// `pnpm apps:token <codigo>` makes a new pair. Pure: the hashing is the infrastructure's.

/** app code → the hashes it accepts. A malformed entry is ignored (never accepted). */
export function parseTokenHashes(env: string | undefined): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const part of (env ?? '').split(',')) {
        const m = /^\s*([a-z0-9-]{1,60})\s*=\s*([0-9a-f]{64})\s*$/i.exec(part);
        if (!m) continue;
        const app = m[1].toLowerCase();
        out.set(app, [...(out.get(app) ?? []), m[2].toLowerCase()]);
    }
    return out;
}

/** «Bearer abc» → «abc»; '' when there is none. A token is long and printable, or it is not one. */
export function bearerOf(header: string | null): string {
    const m = /^Bearer\s+([A-Za-z0-9._~-]{32,200})\s*$/.exec(header ?? '');
    return m ? m[1] : '';
}
