// Which months may have a search (search-candidates.ts): the filters for the base, as broad as
// search.ts or broader, and nothing that breaks a PostgREST filter.
import { describe, expect, it } from 'vitest';
import { candidates } from '../../../src/modules/comprobantes/domain/policies/search-candidates.ts';

describe('candidates', () => {
    it('a series and number: that series, the number at the end (with or without zeros)', () => {
        expect(candidates('f001-000123')).toEqual({ kind: 'or', filter: 'and(serie.eq.F001,numero.like.*123)' });
    });

    it('a RUC: issued or received by it', () => {
        expect(candidates('20512201611')).toEqual({ kind: 'or', filter: 'emisor_ruc.eq.20512201611,receptor_ruc.eq.20512201611' });
    });

    it('a number alone, an amount and a plate', () => {
        expect(candidates('0045')).toEqual({ kind: 'or', filter: 'numero.like.*45' });
        expect(candidates('S/ 1,180.50')).toEqual({ kind: 'or', filter: 'total.eq.1180.5,total.eq.-1180.5' });
        expect(candidates('abc-123')).toEqual({ kind: 'or', filter: 'placa.ilike.*ABC*123*,and(serie.eq.ABC,numero.like.*123)' });
    });

    it('a DUA by its full number', () => {
        expect(candidates('118-2026-10-132827')).toEqual({ kind: 'or', filter: 'and(serie.eq.118,numero.like.*132827)' });
    });

    it('words: without accents or anything that would break the filter', () => {
        expect(candidates('Pollería «El Sabor», S.A.C.')).toEqual({ kind: 'words', words: ['POLLERIA', 'EL', 'SABOR', 'SAC'] });
    });

    it('nothing typed: every month', () => {
        expect(candidates('  ')).toEqual({ kind: 'all' });
        expect(candidates('*,()')).toEqual({ kind: 'all' });
    });
});
