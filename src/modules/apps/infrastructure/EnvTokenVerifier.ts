// The app tokens from APPS_DATOS_TOKENS (domain/tokens.ts), compared by their SHA-256 in constant time.
import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { TokenVerifier } from '../application/ports/AppDataPort.ts';
import { parseTokenHashes } from '../domain/tokens.ts';

export class EnvTokenVerifier implements TokenVerifier {
    accepts(app: string, token: string): boolean {
        const hashes = parseTokenHashes(process.env.APPS_DATOS_TOKENS).get(app) ?? [];
        const got = createHash('sha256').update(token).digest();
        // Every hash is compared, so the time does not tell which one (or whether any) matched.
        let ok = false;
        for (const h of hashes) ok = timingSafeEqual(got, Buffer.from(h, 'hex')) || ok;
        return ok;
    }
}
