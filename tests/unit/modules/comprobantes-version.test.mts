// GetDocuments asks whether the book changed instead of reading it again (the egress of the free
// plan, 10/11/2026): a read only when the version moved, the book kept when a check fails, and
// the old 15-minute whole read when the base cannot tell a version.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, ok, type Result } from 'neverthrow';
import { GetDocuments } from '../../../src/modules/comprobantes/application/use-cases/GetDocuments.ts';
import type { DetailLinesPort, VersionedLines } from '../../../src/modules/comprobantes/application/ports/DetailLinesPort.ts';
import type { ComprobantesError } from '../../../src/modules/comprobantes/domain/errors.ts';

const MIN = 60_000;

/** A base whose book is `version`; counts the checks and the whole reads. */
function fakeBase(versionOf: () => string | undefined) {
    const calls = { checks: 0, reads: 0 };
    let failing = false;
    const port: DetailLinesPort = {
        async readLines(known?: string, whole = false): Promise<Result<VersionedLines | 'unchanged', ComprobantesError>> {
            calls.checks++;
            if (failing) return err({ kind: 'source-failed', message: 'down' });
            const version = versionOf();
            if (!whole && version && version === known) return ok('unchanged');
            calls.reads++;
            return ok({ lines: [], version });
        },
    };
    return { port, calls, fail: (v: boolean) => (failing = v) };
}

describe('GetDocuments with a book version', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reads once and only checks while the book does not change', async () => {
        const base = fakeBase(() => 'v1');
        const docs = new GetDocuments(base.port, 15 * MIN, 2 * MIN, 120 * MIN);
        const first = await docs.execute();
        expect(first._unsafeUnwrap().version).toBe('v1');

        await docs.execute(); // within 2 min: not even a check
        expect(base.calls).toEqual({ checks: 1, reads: 1 });

        for (let i = 0; i < 10; i++) {
            vi.advanceTimersByTime(3 * MIN);
            await docs.execute();
        }
        expect(base.calls).toEqual({ checks: 11, reads: 1 });
        expect((await docs.execute())._unsafeUnwrap().readAt).toBe(first._unsafeUnwrap().readAt);
    });

    it('reads again when the version moves', async () => {
        let version = 'v1';
        const base = fakeBase(() => version);
        const docs = new GetDocuments(base.port, 15 * MIN, 2 * MIN, 120 * MIN);
        await docs.execute();
        version = 'v2';
        vi.advanceTimersByTime(3 * MIN);
        expect((await docs.execute())._unsafeUnwrap().version).toBe('v2');
        expect(base.calls.reads).toBe(2);
    });

    it('keeps the book it has when a check fails, and tries again later', async () => {
        const base = fakeBase(() => 'v1');
        const docs = new GetDocuments(base.port, 15 * MIN, 2 * MIN, 120 * MIN);
        await docs.execute();
        base.fail(true);
        vi.advanceTimersByTime(3 * MIN);
        expect((await docs.execute()).isOk()).toBe(true);
        base.fail(false);
        vi.advanceTimersByTime(3 * MIN);
        await docs.execute();
        expect(base.calls).toEqual({ checks: 3, reads: 1 });
    });

    it('does not keep a failed first read', async () => {
        const base = fakeBase(() => 'v1');
        const docs = new GetDocuments(base.port, 15 * MIN, 2 * MIN, 120 * MIN);
        base.fail(true);
        expect((await docs.execute()).isErr()).toBe(true);
        base.fail(false);
        expect((await docs.execute()).isOk()).toBe(true);
    });

    it('reads whole once the cap goes by, even if nothing moved', async () => {
        const base = fakeBase(() => 'v1');
        const docs = new GetDocuments(base.port, 15 * MIN, 2 * MIN, 120 * MIN);
        await docs.execute();
        for (let i = 0; i < 40; i++) {
            vi.advanceTimersByTime(3 * MIN);
            await docs.execute();
        }
        expect(base.calls.reads).toBe(1);
        vi.advanceTimersByTime(3 * MIN); // 123 min
        await docs.execute();
        expect(base.calls.reads).toBe(2);
    });

    it('without a version, reads whole every 15 min as before', async () => {
        const base = fakeBase(() => undefined);
        const docs = new GetDocuments(base.port, 15 * MIN, 2 * MIN, 120 * MIN);
        await docs.execute();
        vi.advanceTimersByTime(5 * MIN);
        await docs.execute();
        expect(base.calls.reads).toBe(1);
        vi.advanceTimersByTime(11 * MIN);
        await docs.execute();
        expect(base.calls.reads).toBe(2);
    });
});
