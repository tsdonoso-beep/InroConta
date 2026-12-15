import type { NextConfig } from 'next';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The fingerprint of the code that reads and shapes the data (src/modules and src/shared, without the
 * looks and the login). It goes into the version of everything kept between visits (persist.ts and
 * the months in the browser), so a deploy that only touches screens keeps what was already read, and
 * one that changes the data does not.
 */
function dataCode(): string {
    const hash = createHash('md5');
    for (const dir of ['src/modules', 'src/shared'])
        for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })
            .map((f) => f.replaceAll('\\', '/'))
            .filter((f) => /\.tsx?$/.test(f) && !(dir === 'src/shared' && /^(ui|auth)\//.test(f)))
            .sort())
            hash.update(`${dir}/${file}\n`).update(readFileSync(join(dir, file), 'utf8').replaceAll('\r', ''));
    return hash.digest('hex').slice(0, 7);
}

// The INROCONTA web app (src/app). The robots (scripts/) and the Apps Script projects
// (apps-script/) live in the same repository and are not part of the build.
const nextConfig: NextConfig = {
    env: { DATA_CODE: dataCode() },
    // googleapis is large and only used on the server: leave it out of the bundle.
    serverExternalPackages: ['googleapis'],
    // No AGENTS.md at the root: the repository already has CLAUDE.md and docs/.
    agentRules: false,
    experimental: {
        // The router keeps a visited page for this long (s): going back to it is instant. GRAMA's values.
        staleTimes: { dynamic: 30, static: 300 },
    },
};

export default nextConfig;
