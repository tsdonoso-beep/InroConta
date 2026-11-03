// The dates of the kardex comparison (src/app/(app)/kardex/dates.ts), in Lima time: the input's
// value and back, the shortcuts, and where «desde una fecha» starts when nothing was chosen.
import { describe, expect, it } from 'vitest';
import { defaultSince, fromLima, limaLocal, sincePresets, todayLima } from '../../../src/app/(app)/kardex/dates.ts';

// 03/11/2026 09:30 in Lima.
const NOW = new Date('2026-11-03T14:30:00Z');

describe('Lima time', () => {
    it('shows an instant in Lima and reads it back', () => {
        expect([limaLocal(NOW), todayLima(NOW), fromLima('2026-11-03T09:30'), fromLima('03/11/2026')]).toEqual([
            '2026-11-03T09:30',
            '2026-11-03',
            '2026-11-03T14:30:00.000Z',
            '',
        ]);
        // 04:59 UTC is 23:59 of the day before in Lima.
        expect(todayLima(new Date('2026-11-01T04:59:00Z'))).toBe('2026-10-31');
    });
});

describe('sincePresets', () => {
    it('offers the last uploaded Excel first, then a week, this month, last month and the first reading', () => {
        expect(sincePresets('2026-10-29T06:17:00Z', '2026-11-02T14:28', NOW)).toEqual([
            { label: 'Desde mi último Excel subido (02/11 14:28)', value: '2026-11-02T14:28' },
            { label: 'Hace 7 días', value: '2026-10-27T09:30' },
            { label: 'Desde el 1 de este mes', value: '2026-11-01T00:00' },
            { label: 'Desde el 1 del mes pasado', value: '2026-10-01T00:00' },
            { label: 'Desde que el robot lee el kardex', value: '2026-10-29T01:17' },
        ]);
    });
    it('goes back to December in January, and leaves out what it does not know', () => {
        const jan = sincePresets('', '', new Date('2027-01-15T15:00:00Z'));
        expect(jan.map((p) => p.label)).toEqual(['Hace 7 días', 'Desde el 1 de este mes', 'Desde el 1 del mes pasado']);
        expect(jan[2].value).toBe('2026-12-01T00:00');
    });
});

describe('defaultSince', () => {
    it('starts at the last uploaded Excel', () => {
        expect(defaultSince('2026-10-29T06:17:00Z', '2026-11-02T14:28', NOW)).toBe('2026-11-02T14:28');
    });
    it('else a week ago, but never before the robot started (no warning on opening)', () => {
        expect(defaultSince('2026-10-29T06:17:00Z', '', NOW)).toBe('2026-10-29T01:17');
        expect(defaultSince('2026-09-01T06:17:00Z', '', NOW)).toBe('2026-10-27T09:30');
        expect(defaultSince('', '', NOW)).toBe('2026-10-27T09:30');
    });
});
