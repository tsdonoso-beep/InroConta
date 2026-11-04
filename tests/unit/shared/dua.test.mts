// The customs declarations of the purchase register (src/shared/lib/sunat/dua.ts): which types they
// are, their number however COMEX writes it, and whether a COMEX text is the SIRE's DUA.
import { describe, expect, it } from 'vitest';
import { esDeclaracionAduanera, esLaMismaDua, leerNumeroDua, numeroDuaCompleto } from '../../../src/shared/lib/sunat/dua.ts';

describe('esDeclaracionAduanera', () => {
    it('is the types 50 to 54, and nothing else', () => {
        expect(['50', '53', '54', '01', '14', '', null].map(esDeclaracionAduanera)).toEqual([true, true, true, false, false, false, false]);
    });
});

describe('leerNumeroDua and numeroDuaCompleto', () => {
    it('reads the full number however it is written', () => {
        expect(leerNumeroDua('118-2026-10-132827')).toEqual({ aduana: '118', anio: '2026', regimen: '10', numero: '132827' });
        expect(leerNumeroDua('DAM 118 2026 10 0132827')).toEqual({ aduana: '118', anio: '2026', regimen: '10', numero: '132827' });
        // A courier DAM (aduana 235, régimen 28) has 8 digits.
        expect(leerNumeroDua('235-2026-28-24099788')).toEqual({ aduana: '235', anio: '2026', regimen: '28', numero: '24099788' });
    });
    it('reads the short forms, leaving empty what they do not say', () => {
        expect(leerNumeroDua('118-2026-132827')).toEqual({ aduana: '118', anio: '2026', regimen: '', numero: '132827' });
        expect(leerNumeroDua('118-132827')).toEqual({ aduana: '118', anio: '', regimen: '', numero: '132827' });
        expect(leerNumeroDua('132827')).toEqual({ aduana: '', anio: '', regimen: '', numero: '132827' });
        expect([leerNumeroDua('PENDIENTE'), leerNumeroDua(null)]).toEqual([null, null]);
    });
    it('writes what it knows', () => {
        expect(numeroDuaCompleto({ aduana: '118', anio: '2026', regimen: '10', numero: '132827' })).toBe('118-2026-10-132827');
        expect(numeroDuaCompleto({ aduana: '118', anio: '2026', regimen: '', numero: '132827' })).toBe('118-2026-132827');
    });
});

describe('esLaMismaDua', () => {
    const sire = { serie: '118', numero: '0132827', anio: '2026' };
    it('matches on office, number and year; what the text does not say does not rule it out', () => {
        expect(esLaMismaDua(sire, '118-2026-10-132827')?.regimen).toBe('10');
        expect(esLaMismaDua(sire, '132827')).not.toBeNull();
        expect(esLaMismaDua(sire, '235-2026-10-132827')).toBeNull();
        expect(esLaMismaDua(sire, '118-2025-10-132827')).toBeNull();
        expect(esLaMismaDua(sire, '118-2026-10-132828')).toBeNull();
    });
});
