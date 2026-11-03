import type { Result } from 'neverthrow';
import type { SourceError } from '../../../../shared/errors.ts';
import type { KardexRead, KardexRow } from '../../domain/entities/Kardex.ts';

export interface KardexPort {
    read(companyRuc: string, days: number): Promise<Result<KardexRead, SourceError>>;
    /** The whole kardex as the robot keeps it now (kardex_movimiento). */
    rows(companyRuc: string): Promise<Result<KardexRow[], SourceError>>;
}
