// Every table a read says it comes from exists in the v2 base: a name with a typo is never seen to
// change, and that read would only be redone every 2 h (table-versions.ts).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PART_TABLES } from '../../../src/shared/lib/export/detail-v2-read.ts';

const dir = join(process.cwd(), 'docs', 'database', 'v2');
const sql = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n');
const tables = new Set([...sql.matchAll(/create table (?:if not exists )?(\w+)/g)].map((m) => m[1]));

const compositions = ['legajo', 'detracciones', 'retenciones', 'kardex', 'ruc'].map((c) =>
    readFileSync(join(process.cwd(), 'src', 'modules', c, 'composition.ts'), 'utf8'),
);
// watchingAs('<cache name>', ...tables): the first name is the cache's, not a table.
const watched = compositions.flatMap((src) =>
    [...src.matchAll(/watching(As)?\(([^)]*)\)/g)].flatMap((m) => [...m[2].matchAll(/'([\w-]+)'/g)].map((t) => t[1]).slice(m[1] ? 1 : 0)),
);

describe('watched tables', () => {
    it('the compositions watch something', () => expect(watched.length).toBeGreaterThan(10));
    it.each([...new Set([...watched, ...Object.values(PART_TABLES).flat()])])('%s exists', (t) => expect(tables.has(t)).toBe(true));
});
