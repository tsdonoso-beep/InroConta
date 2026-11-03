// What the presentation (src/app) may use of this context: the read model and the pure functions
// that compute the screen. Safe for the browser: nothing here touches a server.
export type { FieldChange, KardexChange, KardexChangeType, KardexDiff, KardexDiffKind, KardexMonth, KardexRead, KardexRow } from '../domain/entities/Kardex.ts';
export { KARDEX_DAYS } from '../domain/entities/Kardex.ts';
export * from '../domain/policies/kardex.ts';
export * from '../domain/policies/excel.ts';
export * from '../domain/policies/compare.ts';
export * from '../domain/policies/analytics.ts';
export { decodeKardexRows, encodeKardexRows, type WireKardex } from './wire.ts';
