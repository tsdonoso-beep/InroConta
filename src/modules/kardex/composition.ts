// Composition root of the KARDEX context: the Almacén kardex per month and its changes after closing.
import 'server-only';
import { memoResult } from '../../shared/cache/memo.ts';
import { COMPANY_RUC } from '../../shared/config/company.ts';
import { watchingAs } from '../../shared/supabase/table-versions.ts';
import { KARDEX_DAYS } from './domain/entities/Kardex.ts';
import { SupabaseKardexAdapter } from './infrastructure/SupabaseKardexAdapter.ts';

const TEN_MINUTES = 10 * 60 * 1000;
const port = new SupabaseKardexAdapter();
// Watched by the kardex tables, not by cambio or corrida: the CONCAR robot writes those every 5 min
// while Contabilidad registers (the kardex robot writes kardex_mes and kardex_movimiento when it changes).

export const getKardex = memoResult(() => port.read(COMPANY_RUC, KARDEX_DAYS), TEN_MINUTES, watchingAs('kardex', 'kardex_mes', 'kardex_movimiento'));

/** The whole kardex (~22 000 rows), for the comparison with an uploaded Excel and the late registrations. */
export const getKardexRows = memoResult(() => port.rows(COMPANY_RUC), TEN_MINUTES, watchingAs('kardex-filas', 'kardex_movimiento'));
