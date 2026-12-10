import { describe, expect, it } from 'vitest';
import { modificaDe } from '../../../src/shared/lib/sunat/rce.ts';

const con = (v: Record<string, string>) => (_c: string[], campo: string) => v[campo] ?? '';

describe('modificaDe', () => {
    it('reads the document a note modifies', () => {
        const m = modificaDe([], con({ modificaTipo: '1', modificaSerie: 'f001', modificaNumero: '00123' }));
        expect(m?.tipo).toBe('01');
        expect(m?.serie).toBe('F001');
    });

    it('is null when the row has no reference', () => {
        expect(modificaDe([], con({}))).toBeNull();
    });

    it('drops a reference whose columns came shifted', () => {
        const m = modificaDe([], con({ modificaTipo: '3.416', modificaSerie: '02/07/2026', modificaNumero: 'E001' }));
        expect(m).toBeNull();
    });
});
