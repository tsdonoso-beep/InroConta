// Las declaraciones aduaneras del registro de compras (DUA/DAM y afines, tipos 50 a 54)
//
// Tres cosas que el SIRE no dice claro y que la app leía mal (análisis de Contabilidad del
// 03/11/2026, carpeta «DUA DAM», caso 118-2026-10-132827):
//   1. Sus montos están en SOLES aunque la línea diga USD: el total del SIRE es
//      (CIF + tributos) en dólares × el tipo de cambio. S/ 621,686.92 = US$ 180,932.78 × 3.43601.
//      Tomarlo como dólares lo mostraba como «US$» y, en soles, lo volvía a multiplicar.
//   2. Su número completo es aduana-año-régimen-número (118-2026-10-132827); el SIRE guarda solo
//      la aduana como serie (118) y el número (132827).
//   3. Su OC no sale de las carpetas sino de COMEX: la hoja IMPO - DUAS (orden_compra_dua) y la
//      columna DAM del STATUS (orden_compra.dam).

/** Catálogo 01 de SUNAT: 50 DUA/DAM, 51 póliza de exportación, 52 despacho simplificado, 53 mensajería, 54 liquidación de cobranza. */
const ADUANEROS = new Set(['50', '51', '52', '53', '54']);

export const esDeclaracionAduanera = (tipo: string | null | undefined) =>
    ADUANEROS.has(
        String(tipo ?? '')
            .trim()
            .padStart(2, '0'),
    );

export interface NumeroDua {
    /** 3 dígitos: 118 Callao marítima, 235 aérea y postal. */
    aduana: string;
    /** 4 dígitos, si se conoce. */
    anio: string;
    /** 2 dígitos (10 consumo, 28 mensajería…), si se conoce. */
    regimen: string;
    /** Sin ceros a la izquierda. */
    numero: string;
}

const sinCeros = (n: string) => n.replace(/^0+(?=\d)/, '');

/**
 * Un número de DUA como lo escriba COMEX o el agente: «118-2026-10-132827», «118 2026 10 132827»,
 * «118-132827» o solo «132827». null si no hay un número reconocible.
 */
export function leerNumeroDua(texto: string | null | undefined): NumeroDua | null {
    const t = String(texto ?? '').toUpperCase();
    let m = /(?<!\d)(\d{3})\D{1,3}(20\d\d)\D{1,3}(\d{2})\D{1,3}(\d{3,8})(?!\d)/.exec(t);
    if (m) return { aduana: m[1], anio: m[2], regimen: m[3], numero: sinCeros(m[4]) };
    m = /(?<!\d)(\d{3})\D{1,3}(20\d\d)\D{1,3}(\d{3,8})(?!\d)/.exec(t);
    if (m) return { aduana: m[1], anio: m[2], regimen: '', numero: sinCeros(m[3]) };
    m = /(?<!\d)(\d{3})\s*-\s*(\d{4,8})(?!\d)/.exec(t);
    if (m) return { aduana: m[1], anio: '', regimen: '', numero: sinCeros(m[2]) };
    m = /(?<!\d)(\d{4,8})(?!\d)/.exec(t);
    return m ? { aduana: '', anio: '', regimen: '', numero: sinCeros(m[1]) } : null;
}

/** «118-2026-10-132827»; sin régimen, «118-2026-132827»; sin año, «118-132827». */
export function numeroDuaCompleto(d: NumeroDua): string {
    return [d.aduana, d.anio, d.regimen, d.numero].filter(Boolean).join('-');
}

/**
 * Si un número escrito por COMEX (`texto`) es la DUA del SIRE (aduana = serie, número, año de
 * emisión). Lo que el texto no trae no descarta: «132827» sirve si el número coincide.
 */
export function esLaMismaDua(sire: { serie: string | null; numero: string | null; anio?: string | null }, texto: string | null | undefined): NumeroDua | null {
    const d = leerNumeroDua(texto);
    if (!d || d.numero !== sinCeros(String(sire.numero ?? '').trim())) return null;
    if (d.aduana && d.aduana !== String(sire.serie ?? '').trim()) return null;
    if (d.anio && sire.anio && d.anio !== sire.anio) return null;
    return d;
}
