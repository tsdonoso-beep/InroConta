// El PDF «del recuadro»: el que arma la app «Nueva Consulta» en el navegador (jsPDF) con la cabecera del comprobante.
//
// Por qué (10/12/2026): el PDF de api-cpe (`…/{id}/01`) lo hace el servidor de SUNAT y su plantilla corta a 7
// dígitos los correlativos de 8 (BBVA FB30-30543909 sale «FB30 - 3054390»; pasa con todo emisor). El botón
// «Descargar PDF» del recuadro «Resultado» NO usa /01: la app lo arma con la cabecera
// (`…/comprobantes/{id}-2`) y sale con el número completo y la misma leyenda «generada en el Sistema de SUNAT».
//
// Cómo: la cabecera se pide por la API (con reintentos: es lo que SUNAT más falla) y, ya en mano, el formulario se
// llena en una pestaña de la misma sesión; su consulta a SUNAT se responde con ESA cabecera (page.route), el
// recuadro se pinta al instante y se aprieta el botón. ~3 s por pestaña. La cabecera es siempre la de SUNAT.

import type { BrowserContext, Frame, Page } from 'playwright';
import { primeraLinea, type Bitacora } from '../comun/bitacora.mts';
import { idApi, type Pendiente } from '../comun/tipos.mts';
import type { Archivo } from '../comun/drive.mts';
import { abrirFormulario } from '../sol/sesion.mts';
import { llenar, clicConsultar, esperarResultado, bajarPdf, cerrarModal } from '../sol/formulario.mts';

/** Los correlativos que el PDF de /01 corta: 8 dígitos o más. */
export function necesitaRecuadro(numero: string): boolean {
    return numero.replace(/^0+/, '').length >= 8;
}

/** La cabecera trae este comprobante y no otro (la app la pinta tal cual). */
export function cabeceraDe(texto: string, p: Pendiente): boolean {
    try {
        const c = (JSON.parse(texto) as { comprobantes?: Array<{ numSerie?: string; numCpe?: number }> }).comprobantes?.[0];
        return !!c && String(c.numSerie).toUpperCase() === p.serie.toUpperCase() && Number(c.numCpe) === Number(p.numero);
    } catch {
        return false;
    }
}

const RUTA_CABECERA = /api-cpe\.sunat\.gob\.pe\/v1\/contribuyente\/consultacpe\/comprobantes\/([^/?]+)$/;

interface Hoja {
    ctx: BrowserContext;
    page: Page;
    marco: Frame;
    tipo: string | null;
    sana: boolean;
}

/**
 * Un juego de pestañas con «Nueva Consulta» abierto, en la sesión vigente (`ctx()` puede cambiar si el
 * Renovador abre una sesión nueva: la pestaña de un contexto viejo se descarta y se abre otra).
 */
export class ArmadorPdf {
    private b: Bitacora;
    private ctx: () => BrowserContext;
    private hojas: Array<Hoja | null>;
    private libres: number[];
    private esperando: Array<(i: number) => void> = [];
    private cabeceras = new Map<string, string>();
    hechos = 0;
    fallidos = 0;

    constructor(b: Bitacora, ctx: () => BrowserContext, pestanas: number) {
        this.b = b;
        this.ctx = ctx;
        const n = Math.max(1, pestanas);
        this.hojas = Array.from({ length: n }, () => null);
        this.libres = Array.from({ length: n }, (_, i) => i);
    }

    /** El PDF del recuadro para `p`, con su cabecera ya traída de SUNAT. null si no salió (queda en la bitácora). */
    async armar(p: Pendiente, cabecera: string): Promise<Archivo | null> {
        const etiqueta = `${p.serie}-${p.numero}`;
        if (!cabeceraDe(cabecera, p)) {
            this.b.log('aviso', 'recuadro', `${etiqueta}: la cabecera no es de este comprobante; no se arma`);
            this.fallidos++;
            return null;
        }
        const id = idApi(p);
        this.cabeceras.set(id, cabecera);
        const i = await this.turno();
        try {
            const h = await this.hoja(i);
            h.tipo = await llenar(h.marco, p, h.tipo);
            await clicConsultar(h.marco);
            const r = await esperarResultado(h.marco, 20000, () => []);
            if (r.clase !== 'OK') throw new Error(`el recuadro no abrió (${r.clase}: ${r.textos.join(' | ').slice(0, 160)})`);
            const pdf = await bajarPdf(h.marco);
            if (pdf.datos.subarray(0, 4).toString('latin1') !== '%PDF') throw new Error(`el botón no dio un PDF (${pdf.datos.length} bytes)`);
            if (!(await cerrarModal(h.marco))) h.sana = false;
            this.hechos++;
            const nombre = `${p.proveedorRuc}-${p.tipoComprobante}-${p.serie.toUpperCase()}-${Number(p.numero)}.pdf`;
            return { nombre, datos: pdf.datos, tipo: 'application/pdf' };
        } catch (e) {
            const h = this.hojas[i];
            if (h) h.sana = false;
            this.fallidos++;
            this.b.log('aviso', 'recuadro', `${etiqueta}: ${primeraLinea(e)}`);
            return null;
        } finally {
            this.cabeceras.delete(id);
            const sigue = this.esperando.shift();
            if (sigue) sigue(i);
            else this.libres.push(i);
        }
    }

    private turno(): Promise<number> {
        const i = this.libres.pop();
        return i !== undefined ? Promise.resolve(i) : new Promise((ok) => this.esperando.push(ok));
    }

    /** La pestaña del turno `i`, lista; se rehace si quedó rara, se cerró o es de una sesión vieja. */
    private async hoja(i: number): Promise<Hoja> {
        const h = this.hojas[i];
        if (h && h.sana && h.ctx === this.ctx() && !h.page.isClosed()) return h;
        this.hojas[i] = null;
        if (h) await h.page.close().catch(() => {});
        const ctx = this.ctx();
        const page = await ctx.newPage();
        page.on('dialog', (d) => {
            d.accept().catch(() => {});
        });
        // La consulta del formulario se responde con la cabecera ya traída; lo que no esté en el mapa sigue a SUNAT.
        await page.route(RUTA_CABECERA, async (route) => {
            const id = decodeURIComponent(RUTA_CABECERA.exec(route.request().url())?.[1] ?? '');
            const cuerpo = this.cabeceras.get(id);
            if (!cuerpo) return route.continue();
            await route.fulfill({ status: 200, contentType: 'application/json', body: cuerpo, headers: { 'access-control-allow-origin': '*' } });
        });
        try {
            const marco = await abrirFormulario(this.b, page, `recuadro${i + 1}`);
            this.b.log('info', 'recuadro', `pestaña ${i + 1} lista`);
            return (this.hojas[i] = { ctx, page, marco, tipo: null, sana: true });
        } catch (e) {
            await page.close().catch(() => {});
            throw e;
        }
    }
}
