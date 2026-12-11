// memoResult with a watch (the egress of the free plan, 10/11/2026): a read is redone only when
// the version of its tables moved or the cap went by; without a version, every maxAgeMs as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok } from 'neverthrow';
import { memoResult } from '../../../src/shared/cache/memo.ts';

const MIN = 60_000;

function setup(initial: string | undefined) {
    let version = initial;
    let reads = 0;
    const get = memoResult(async () => ok(++reads), 10 * MIN, { version: async () => version, capMs: 120 * MIN });
    return { get, reads: () => reads, set: (v: string | undefined) => (version = v) };
}

describe('memoResult with a watch', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('keeps the read while the version does not move', async () => {
        const m = setup('a');
        await m.get();
        vi.advanceTimersByTime(60 * MIN);
        expect((await m.get())._unsafeUnwrap()).toBe(1);
    });

    it('redoes it when the version moves, and after the cap', async () => {
        const m = setup('a');
        await m.get();
        m.set('b');
        expect((await m.get())._unsafeUnwrap()).toBe(2);
        vi.advanceTimersByTime(121 * MIN);
        expect((await m.get())._unsafeUnwrap()).toBe(3);
    });

    it('keeps a read beyond the instance only when there is a version (watchingAs)', async () => {
        let version: string | undefined = 'a';
        const kept: string[] = [];
        const get = memoResult(async () => ok(1), 10 * MIN, {
            version: async () => version,
            capMs: 120 * MIN,
            persist: (v, read) => {
                kept.push(v);
                return read();
            },
        });
        await get();
        version = undefined;
        await get(true);
        expect(kept).toEqual(['a']);
    });

    it('goes by maxAgeMs when the base cannot tell', async () => {
        const m = setup(undefined);
        await m.get();
        vi.advanceTimersByTime(5 * MIN);
        expect((await m.get())._unsafeUnwrap()).toBe(1);
        vi.advanceTimersByTime(6 * MIN);
        expect((await m.get())._unsafeUnwrap()).toBe(2);
    });

    it('concurrent requests share one read', async () => {
        const m = setup('a');
        await Promise.all([m.get(), m.get(), m.get()]);
        expect(m.reads()).toBe(1);
        m.set('b');
        await Promise.all([m.get(), m.get(), m.get()]);
        expect(m.reads()).toBe(2);
    });
});
