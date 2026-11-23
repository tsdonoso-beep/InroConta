import type { Result } from 'neverthrow';
import type { FilaDetalleCpe } from '../../../../shared/lib/export/items-sunat.ts';
import type { ComprobantesError } from '../../domain/errors.ts';

/** The lines of the book and the version they belong to (undefined: the base cannot tell one). */
export interface VersionedLines {
    lines: FilaDetalleCpe[];
    version?: string;
}

/**
 * Where the detail lines (one per item) come from: the v2 base (SupabaseDetailLinesAdapter).
 * Until 19/10/2026 it was the DETALLE tab of the book, which lacked the documents without XML.
 */
export interface DetailLinesPort {
    /**
     * The lines, or 'unchanged' when the book is still `knownVersion`: asking costs ~1.5 KB of
     * the base instead of the ~34 MB of reading it (version_de_tablas, migration v2 019).
     * `whole` reads every part again, whatever the versions say.
     */
    readLines(knownVersion?: string, whole?: boolean): Promise<Result<VersionedLines | 'unchanged', ComprobantesError>>;
}
