import { describe, expect, it } from 'vitest';
import { bareFigure } from '../../../src/shared/ui/format.ts';

describe('bareFigure', () => {
    it('uses the unit of the largest bar for all of them', () => {
        expect(bareFigure(5_500_000, 5_600_000)).toBe('5.5');
        expect(bareFigure(444_000, 5_600_000)).toBe('0.4');
        expect(bareFigure(444_000, 900_000)).toBe('444');
        expect(bareFigure(812, 4_000)).toBe('812');
    });

    it('does not show as zero what is not', () => {
        expect(bareFigure(20_000, 5_600_000)).toBe('<0.1');
        expect(bareFigure(0, 5_600_000)).toBe('0.0');
        expect(bareFigure(-1_200_000, 5_600_000)).toBe('-1.2');
    });
});
