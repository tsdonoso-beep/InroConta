'use client';

// A kardex comparison as an Excel file to keep or send: the summary per month, the products and
// every movement with its before and after. write-excel-file is loaded only when asked (it is not
// part of the page).
import type { KardexAnalysis, KardexDiff } from '../../../modules/kardex/application/views.ts';

const KIND = { NUEVO: 'Nuevo', CAMBIO: 'Cambió', ELIMINADO: 'Borrado' } as const;
const head = (titles: string[]) => titles.map((value) => ({ value, fontWeight: 'bold' as const }));
const cell = (value: string | number | null) => (value == null ? null : { value });

export async function downloadAnalysis(diffs: KardexDiff[], a: KardexAnalysis, label: string): Promise<void> {
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const months = [
        head(['Mes', '¿Cerrado?', 'Nuevos', 'Cambiados', 'Borrados', 'Productos', 'Vales']),
        ...a.months.map((m) => [
            cell(m.month),
            cell(m.closed ? 'Sí' : 'No'),
            cell(m.new),
            cell(m.changed),
            cell(m.deleted),
            cell(m.products),
            cell(m.vouchers),
        ]),
    ];
    const products = [
        head(['Código SIDIGE', 'Producto', 'Unidad', 'Δ Ingresos', 'Δ Salidas', 'Saldo']),
        ...a.skus.map((s) => [cell(s.sku), cell(s.product), cell(s.unit), cell(s.inDelta), cell(s.outDelta), cell(s.net)]),
    ];
    const detail = [
        head([
            'Visto',
            'Mes',
            '¿Cerrado?',
            'Vale',
            'Movimiento',
            'Operación',
            'Código SIDIGE',
            'Producto',
            'Cambio',
            'Qué cambió',
            'Δ Ingreso',
            'Δ Salida',
            'Responsable',
            'Proyecto',
        ]),
        ...diffs.map((d) => [
            cell(d.at ? d.at.slice(0, 16).replace('T', ' ') : ''),
            cell(d.month),
            cell(d.closedMonth ? 'Sí' : 'No'),
            cell(d.voucher),
            cell(d.movement),
            cell(d.operation),
            cell(d.sku),
            cell(d.product),
            cell(d.unit),
            cell(KIND[d.kind]),
            cell(d.fields.map((f) => `${f.field}: ${f.before || '(vacío)'} → ${f.after || '(vacío)'}`).join(' · ')),
            cell(d.inDelta),
            cell(d.outDelta),
            cell(d.responsible),
            cell(d.project),
        ]),
    ];
    const safe = label.replace(/[^\w\- ]+/g, '-').trim();
    await writeXlsxFile([
        { sheet: 'Por mes', data: months },
        { sheet: 'Productos', data: products },
        { sheet: 'Detalle', data: detail },
    ]).toFile(`Kardex - cambios ${safe}.xlsx`);
}
