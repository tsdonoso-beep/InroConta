import type { Result } from 'neverthrow';
import type { FilaDetalleCpe } from '../../../../shared/lib/export/items-sunat.ts';
import type { ComprobantesError } from '../../domain/errors.ts';

/** The fingerprint of each month of the book, by month (AAAAMM; '0' = without an issue date). */
export type MonthVersions = Record<string, string>;

/** The book one month at a time (version_de_meses, migration v2 020; docs/ESTRATEGIA-DE-CARGA.md). */
export interface MonthBookPort {
    monthVersions(): Promise<Result<MonthVersions, ComprobantesError>>;
    /** The detail lines of one month, as they are under `version`. */
    readMonth(month: number, version: string): Promise<Result<FilaDetalleCpe[], ComprobantesError>>;
}
