// Rehacer los PDF con el número cortado: los correlativos de 8 dígitos que se bajaron del PDF de api-cpe (/01),
// que corta el número a 7 (hallado 10/12/2026; ver api/pdf-recuadro.mts).
//
// Para cada comprobante guardado con PDF y correlativo de 8 dígitos: pide la cabecera a SUNAT (con reintentos),
// arma el PDF del recuadro y REEMPLAZA el contenido del mismo archivo de Drive (mismo id: los enlaces de la app y
// de las hojas siguen sirviendo; Drive guarda la versión anterior). Al archivo se le marca appProperties.recuadro
// = '1', y lo ya marcado se salta: se puede cortar y volver a correr, desde cualquier máquina.
//
// Uso:  pnpm cpe:pdf-recortados                      (solo arma y deja los PDF en disco: para mirar)
//       DRIVE=1 pnpm cpe:pdf-recortados              (además reemplaza en Drive)
// Variables: DRIVE (0) · LIMITE (0 = todos) · RUCS · CABECERAS (6 pedidos a la vez) · PESTANAS_PDF (3)
//   MAX_INTENTOS (10) · ESPERA_CAIDO_S (10, se multiplica por el intento) · TIMEOUT_CABECERA_S (10)
// Lo lento es SUNAT: la cabecera falla o no responde. Con 30 s de tope por intento y 3 a la vez salían ~4 min
// por PDF (10/12/2026); se corta antes y se insiste más. intentos.jsonl dice cuánto tarda cuando sí responde.
// Nunca correrlo a la vez que un workflow que use la misma cuenta de SOL.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { num, texto, LIMITE, RUC, RUCS } from './comun/config.mts';
import { crearBitacora, vigilarProceso, primeraLinea, dormir } from './comun/bitacora.mts';
import { base, todas } from './comun/base.mts';
import { drive, DIR_SALIDA } from './comun/drive.mts';
import type { Pendiente } from './comun/tipos.mts';
import { abrirNavegador, nuevoContexto, entrar } from './sol/sesion.mts';
import { Renovador } from './api/trabajador-api.mts';
import { ClienteApi } from './api/cliente.mts';
import { ArmadorPdf, cabeceraDe } from './api/pdf-recuadro.mts';

const EN_DRIVE = texto('DRIVE', '0') === '1';
const CABECERAS = Math.max(1, num('CABECERAS', 6));
const MAX_INTENTOS = Math.max(1, num('MAX_INTENTOS', 10));
const ESPERA_MS = num('ESPERA_CAIDO_S', 10) * 1000;
const TIMEOUT_CABECERA_MS = num('TIMEOUT_CABECERA_S', 10) * 1000;
const dirLocal = join(DIR_SALIDA, 'pdf-recortados');
mkdirSync(dirLocal, { recursive: true });

const b = crearBitacora('pdf-recortados');
vigilarProceso(b);

type Fila = { id: string; emisor_ruc: string; tipo: string; serie: string; numero: string; pdf_drive_id: string };
const filas = await todas<Fila>(b, 'comprobantes con 8 dígitos', (despues, tamano) => {
    let q = base()
        .from('comprobante')
        .select('id,emisor_ruc,tipo,serie,numero,pdf_drive_id')
        .eq('empresa_ruc', RUC)
        .not('pdf_drive_id', 'is', null)
        .filter('numero', 'match', '^0*[1-9][0-9]{7,}$');
    if (RUCS.length) q = q.in('emisor_ruc', RUCS);
    if (despues) q = q.gt('id', despues);
    return q.order('id').limit(tamano);
});
const lista = LIMITE > 0 ? filas.slice(0, LIMITE) : filas;
b.log(
    'info',
    'inicio',
    `con 8 dígitos y PDF: ${filas.length} · se revisan: ${lista.length} · ${EN_DRIVE ? 'REEMPLAZA en Drive' : 'solo en disco (DRIVE=1 para reemplazar)'} · logs en ${b.dir}`,
);
if (!lista.length) process.exit(0);

const nav = await abrirNavegador();
const ctx = await nuevoContexto(nav);
const login = await ctx.newPage();
login.on('dialog', (d) => {
    d.accept().catch(() => {});
});
try {
    await entrar(b, login, 'login');
} catch (e) {
    b.log('error', 'login', primeraLinea(e));
    await nav.close();
    process.exit(1);
}
// La pestaña del login no se cierra (cerrarla puede terminar la sesión de SOL): es la que pide el token.
const renovador = new Renovador(b, ctx, login);
await renovador.listo();
const api = new ClienteApi(
    b,
    () => renovador.ctx.request,
    () => renovador.token.valor,
    'cabecera',
    TIMEOUT_CABECERA_MS,
);
const armador = new ArmadorPdf(b, () => renovador.ctx, num('PESTANAS_PDF', 3));

type Tarea = { f: Fila; p: Pendiente; intentos: number; noAntesDe: number };
const cola: Tarea[] = lista.map((f) => ({
    f,
    p: { proveedorRuc: f.emisor_ruc, proveedorNombre: null, tipoComprobante: f.tipo, serie: f.serie, numero: f.numero, fechaEmision: null, periodo: null },
    intentos: 0,
    noAntesDe: 0,
}));
const cuenta = { hechos: 0, yaEstaban: 0, agotados: 0 };
let enVuelo = 0;
const inicio = Date.now();

/** ¿Este archivo ya se rehízo (en esta u otra corrida)? */
async function yaRehecho(fileId: string): Promise<boolean> {
    const r = await drive().files.get({ fileId, fields: 'appProperties', supportsAllDrives: true });
    return r.data.appProperties?.recuadro === '1';
}

async function reemplazar(fileId: string, datos: Buffer) {
    await drive().files.update({
        fileId,
        supportsAllDrives: true,
        requestBody: { appProperties: { recuadro: '1' } },
        media: { mimeType: 'application/pdf', body: Readable.from(datos) },
    });
}

async function una(t: Tarea): Promise<void> {
    const etiqueta = `${t.f.serie}-${t.f.numero}`;
    if (t.intentos === 0 && EN_DRIVE && (await yaRehecho(t.f.pdf_drive_id))) {
        cuenta.yaEstaban++;
        return;
    }
    await renovador.listo();
    const r = await api.consultar(t.p);
    b.jsonl('intentos.jsonl', { comprobante: etiqueta, intento: t.intentos + 1, status: r.status, clase: r.clase, ms: r.ms });
    let motivo: string;
    if (r.clase === 'OK' && cabeceraDe(r.texto, t.p)) {
        const pdf = await armador.armar(t.p, r.texto);
        if (pdf) {
            writeFileSync(join(dirLocal, pdf.nombre), pdf.datos);
            if (EN_DRIVE) await reemplazar(t.f.pdf_drive_id, pdf.datos);
            cuenta.hechos++;
            b.jsonl('hechos.jsonl', {
                id: t.f.id,
                comprobante: `${t.f.emisor_ruc} ${etiqueta}`,
                fileId: t.f.pdf_drive_id,
                bytes: pdf.datos.length,
                drive: EN_DRIVE,
                intento: t.intentos + 1,
            });
            return;
        }
        motivo = 'el recuadro no dio el PDF';
    } else {
        if (r.clase === 'SESION') await renovador.renovar(`HTTP ${r.status}`).catch(() => {});
        motivo = `cabecera HTTP ${r.status} ${r.texto.slice(0, 120)}`;
    }
    t.intentos++;
    if (t.intentos >= MAX_INTENTOS) {
        cuenta.agotados++;
        b.log('aviso', 'agotado', `${etiqueta}: ${t.intentos} intentos (${motivo})`);
        b.jsonl('agotados.jsonl', { id: t.f.id, comprobante: `${t.f.emisor_ruc} ${etiqueta}`, motivo });
        return;
    }
    // Los 500 de la cabecera son intermitentes: vuelve al final, cada vez más tarde.
    t.noAntesDe = Date.now() + ESPERA_MS * t.intentos;
    cola.push(t);
}

async function trabajador(n: number) {
    await dormir(n * 1000);
    for (;;) {
        const i = cola.findIndex((t) => t.noAntesDe <= Date.now());
        if (i < 0) {
            if (!cola.length && !enVuelo) return;
            await dormir(1000);
            continue;
        }
        const t = cola.splice(i, 1)[0];
        enVuelo++;
        try {
            await una(t);
        } catch (e) {
            // Drive o la página reventaron: se reintenta como un fallo más.
            b.log('aviso', 'error', `${t.f.serie}-${t.f.numero}: ${primeraLinea(e)}`);
            t.intentos++;
            if (t.intentos < MAX_INTENTOS) cola.push({ ...t, noAntesDe: Date.now() + ESPERA_MS });
            else cuenta.agotados++;
        } finally {
            enVuelo--;
        }
    }
}

const latido = setInterval(() => {
    const min = (Date.now() - inicio) / 60000;
    b.log(
        'info',
        'latido',
        `${min.toFixed(1)} min · hechos ${cuenta.hechos} · ya estaban ${cuenta.yaEstaban} · agotados ${cuenta.agotados} · cola ${cola.length} · en vuelo ${enVuelo} · ${(cuenta.hechos / Math.max(min, 0.1)).toFixed(1)}/min`,
    );
}, 30000);
await Promise.all(Array.from({ length: CABECERAS }, (_, i) => trabajador(i)));
clearInterval(latido);
await nav.close().catch(() => {});
const resumen = {
    minutos: Number(((Date.now() - inicio) / 60000).toFixed(1)),
    revisados: lista.length,
    ...cuenta,
    drive: EN_DRIVE,
    renovacionesToken: renovador.renovaciones,
};
writeFileSync(join(b.dir, 'resumen.json'), JSON.stringify(resumen, null, 2));
b.log(
    'info',
    'resumen',
    `${resumen.minutos} min · hechos ${cuenta.hechos}/${lista.length} · ya estaban ${cuenta.yaEstaban} · agotados ${cuenta.agotados} · PDF en ${dirLocal}`,
);
