# Sincronización con CONCAR («¿ya está en CONCAR?»)

Estado al 03/11/2026: **código hecho y probado en seco contra la copia de test (`.218`)**: migración v2 `017_concar.sql`,
`src/shared/lib/concar/registro.ts` (con pruebas) y `pnpm concar:sync` (`scripts/local/concar/`). Falta aplicar la 017,
la primera carga y correrlo contra producción (`.223`).
Pendiente P-024 en la memoria de InroConta. Contexto de servidores y bases:
`D:\claude-memoria\InroConta\appsdg-roberto-hallazgos.md`.

## Para qué

Que Contabilidad (Rosa) y Gerencia sepan, por cada comprobante de SUNAT, si ya está registrado en CONCAR, y que
Carga CONCAR no vuelva a subir lo que ya está. Hoy eso depende de exportar el Registro de Compras a mano.

## Cómo funciona (arquitectura por eventos, sin exponer la base)

```
1. SUNAT ──► InroConta (robots)                         Por registrar
2. Rosa arma el lote en Carga CONCAR ──► evento ──►     Enviado a CONCAR (lote X)        [fase 2]
3. Rosa importa el Excel en CONCAR
4. Bot concar:sync (oficina) detecta lo nuevo ──►       En CONCAR ✔ (mes, asiento) / con diferencia / Eliminado
5. Supabase Realtime ──► la app de Rosa y la tarjeta del jefe se actualizan solas
```

- CONCAR es un programa cerrado y no avisa: el bot **mira cada pocos minutos** (polling). No se usan triggers ni
  Change Data Capture porque modifican la base de CONCAR (anula su garantía) y requieren un administrador.
- La base **nunca se expone a internet**: el bot corre dentro de la red y solo **sube** a Supabase. Desde casa se
  trabaja contra Supabase.

## Qué lee

`RSCONCAR` en el SQL Server de producción (`192.168.2.223`). Inroprin = empresa `0006`.

- **Registro de Compras = una tabla por mes: `CT0006COMPaamm`** (p. ej. `CT0006COMP2608`). 67 columnas `VT_*`:
  `VT_RUC`, `VT_TIPDOC`, `VT_SERDOC`, `VT_NUMDOC`, `VT_FECDOC`, `VT_CODMON`, `VT_MNTOTAL`, `VT_SUBDIA`,
  `VT_COMPRO` (mes + correlativo, p. ej. `080001`), y `VT_DATE`/`VT_HORA`/`VT_CUSER` (cuándo y quién lo registró).
- Un documento de marzo puede registrarse en agosto: se revisan **todos los meses**, no solo el de su fecha.
- **Visto el 03/11:** `VT_DATE`, `VT_HORA`, `VT_CUSER` y `VT_DOCSUN` llegan **vacíos** (la carga por Excel no los llena).
  Cuándo llegó cada línea lo da `visto_desde` (la primera lectura que la vio).
- El tipo SUNAT sale de la tabla general de CONCAR (`CT0006TAGP`, `TCOD = '06'`: el código cierra la descripción):
  FT→01, RH→02, BV→03, LQ→04, NA→07, ND→08, RA→10, TK→12, RC→14, BI→16, RL→50. BP, VR y OS no tienen.
- **`VT_MNTOTAL` no siempre es el total:** con `VT_CAL = '1'` (~10 % en 2026) guarda solo el IGV. El total es la suma
  de base gravada + no gravada + IGV + ISC + otros + ICBPER (en soles `VT_MN*`, en dólares `VT_US*`). Las notas de
  crédito van en negativo: se comparan sin signo.
- **El total real está en el asiento, no en el Registro de Compras** (visto el 04/11 con Rosa): el registro deja en 0
  lo exonerado o inafecto, muestra solo una parte si el gasto se repartió y pierde céntimos al recalcular la base desde
  el IGV (hoteles al 10.5 %). El robot lee también `CT0006COMDaa` (el detalle de los asientos, una tabla por año): las
  líneas del mismo documento (`DSUBDIA`, `DCOMPRO`, `DTIPDOC`, `DNUMDOC` = `VT_NRODOC`); el total es lo que se le debe
  al proveedor (cuentas 421…, 424…, 431… y la retención 4017…, al haber o al debe en una nota de crédito; no un anticipo
  aplicado 422…, la variación de existencias 611… ni un redondeo 639…) y el IGV es la
  `40111…`. Se compara con SUNAT **sin tolerancia** (Gabo): total e IGV por separado (migración v2 018).
- Las tablas de mes nuevas se **descubren solas** (`sys.tables`).
- Estructura completa: `D:\Inroprin-Apps\inroberto\docs\database\rsconcar.full.sql`.

## Cuenta

`userweb`, la cuenta que ya usa la web de Roberto, desde `srvlx` (192.168.2.219), donde esa clave ya vive.
**Solo consultas `SELECT`.** No se crea cuenta nueva ni se molesta a Roberto. Un login de solo lectura en `.223`
(`lectura_angel`) queda como mejora futura / última opción: `userweb` no puede crearlo (no es administrador).

Hacia Supabase el bot **hoy usa la llave maestra** (`guardar_concar` solo se concede a `service_role`): en srvlx vive en
`/etc/inroconta/concar.env`, solo legible por root. Falta un permiso que solo pueda escribir en las tablas de CONCAR.

## Frecuencia

| Pasada                               | Cuándo                                                       | Qué hace                                                                                           |
| ------------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Rápida                               | cada 5 min, lun-sáb 7:00-20:00; cada 30 min fuera de horario | Pide una huella de las 3 últimas tablas de mes; si cambió, o pasó 1 hora, las lee enteras y guarda |
| Conciliación completa (`--completa`) | cada noche (2:00)                                            | Relee todo desde `CONCAR_DESDE` (2025-01, ~17 000 filas en 11 s), encuentra borrados y reenlaza    |

La huella (`COUNT` + `CHECKSUM_AGG` del registro y del asiento) tarda ~0.35 s en `.223`; la lectura de 3 meses, ~0.8 s.
Si no cambió, tampoco se consulta Supabase ni se abre una `corrida`: una corrida `concar` por hora es el latido. La lectura
horaria existe porque un checksum no lo ve todo y porque los comprobantes de SUNAT llegan por su cuenta. `scripts/out/concar/`
guarda `estado.json` y los reportes de las corridas con cambios, 30 días.

## Instalación en srvlx (usuario `inroconta`, sin sudo)

Con systemd (`scripts/local/concar/srvlx/`), porque srvlx no tiene cron y su reloj está en UTC: los timers llevan
`America/Lima`. El `git clone` usa una llave de despliegue de solo lectura de `Inroprin-Apps/Inroconta`.

| Qué             | Dónde                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Código          | `/opt/inroconta/app`                                                                                                     |
| Claves          | `/etc/inroconta/concar.env` (root, 600): `CONCAR_SQL_*`, `SUPABASE_URL_V2`, `SUPABASE_SECRET_KEY`, `CONCAR_ORIGEN=srvlx` |
| Ver lo que pasó | `journalctl -u inroconta-concar -n 50` y `systemctl list-timers 'inroconta*'`                                            |
| Actualizar      | `sudo -u inroconta -H sh -c 'cd /opt/inroconta/app && git pull && pnpm install --frozen-lockfile --prod --ignore-scripts'` |

## Cruce con InroConta

Misma llave que `comprobante`: `emisor_ruc` + tipo SUNAT + serie en mayúsculas + número sin ceros a la izquierda.
Tipos CONCAR → SUNAT: FT→01, RH→02, BV→03, LQ→04, NA→07, ND→08, TK→12, RL→50 (CONCAR también usa BP, VR, BA…).
Monto distinto entre SUNAT y CONCAR → estado «En CONCAR con diferencia».

## Piezas (commits ≤300 líneas, los hace Gabo)

1. Migración: `concar_registro`, `concar_evento` (llegó / cambió / se eliminó), vista de estado por comprobante y
   el permiso restringido.
2. Bot `pnpm concar:sync` (Node, como los demás robots), con `--dry-run` y pruebas con datos de ejemplo.
3. App: estado por comprobante y filtro «falta en CONCAR».
4. Tarjeta para Gerencia: % registrado por mes, monto pendiente, pendiente más antiguo, diferencias.

## Día 03/11 en la oficina

1. ¿`srvlx` tiene Node? Si no, primera corrida desde la PC de Gabo.
2. `--dry-run` contra producción: cuántos comprobantes por mes.
3. Verificar si `VT_DATE` cambia al **editar** un asiento (Rosa corrige uno de prueba).
4. Carga completa 2025-2026 a Supabase.
5. Validar un mes con Rosa contra lo que ella ve en CONCAR.
6. Programarlo (cron con usuario Linux propio en srvlx; necesita sudo). Si no, a mano desde la PC.

## Después

- Evento de Carga CONCAR («Enviado a CONCAR»), que toca su código e instalador.
- Mover el bot al runner propio (P-030) y su latido al panel de salud.
- Cuenta de solo lectura en producción.

## Notas

- **Órdenes de compra:** SIDIGE NO es la fuente. Los PDF de las OC se suben a SIDIGE casi al final del proceso y a
  veces no se suben (Gabo, 02/11). La fuente siguen siendo las carpetas de Drive y las hojas. Integrar SIDIGE queda
  para después; hoy el foco es CONCAR.
- `DB_CENTRAL` (web de Roberto) no aporta a esto. Tiene cuentas bancarias de proveedores del exterior, pero no son
  confiables (cualquiera las cambia sin registro) y son sensibles: no se copian.
