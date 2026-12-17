# La app web (Next.js)

La cara de INROCONTA para Contabilidad. Desde el 13/10/2026 tiene las 11 secciones de la vista de
Apps Script, que se retiró (en `apps-script/inroconta/` quedan solo los scripts que mantienen
pestañas del libro).

## Estructura: DDD + hexagonal, como GRAMA

```
src/
  app/                          Next (presentación): páginas, rutas y componentes de pantalla
    (app)/                      lo que pide sesión; el layout es el marco (menú) y se monta una vez
      (resumen)/ impuestos/ detracciones/ factura/ ruc/ precios/ proveedores/ oc/
      legajo/ sin-oc/ cambios/  una carpeta por pantalla, con su vista
      _comprobantes/            lo que comparten las pantallas SUNAT: almacenes, filtros, KPIs, gráficos
      _ruc/                     la tarjeta del proveedor, la ficha SUNAT y el aviso SSCO
      _lib/                     los almacenes del navegador (resource.ts, stores.ts)
      _components/              el menú
    api/                        lo que pide el navegador: comprobantes (compacto, con ETag), productos,
                                líneas de una factura, legajo, carpeta, detracciones, ruc y ficha
    _lib/                       perf.ts (medir con PERF_LOG=1) y api.ts (sesión + Result → JSON)
  modules/<contexto>/           un bounded context: comprobantes, legajo, detracciones, ruc
    domain/                     PURO: entidades y políticas (Doc, documentsFromLines, summary)
    application/                casos de uso + puertos; views.ts = lo que el navegador puede usar
    infrastructure/             los adaptadores de los puertos (la hoja, Supabase)
    composition.ts              conecta adaptadores con casos de uso: lo único que llama src/app
  shared/
    lib/                        lo compartido con los robots (SUNAT, Drive, hojas)
    supabase/ google/ auth/ config/   clientes del servidor, login y acceso
    ui/                         piezas de diseño (tarjeta, KPI, hueco, formatos)
```

Las fronteras las vigila **dependency-cruiser** (`pnpm depcruise`, dentro de `pnpm check`), con las
reglas de GRAMA: el dominio no importa nada de afuera, la aplicación habla con la infraestructura solo
por puertos, `src/app` solo entra por `composition.ts` o `application/`, y `src/shared/lib` no sabe
nada de la app. Las pruebas de las reglas de cada contexto están en `tests/unit/modules/`.

## Velocidad de carga

Con las reglas de GRAMA (memoria «velocidad de una pantalla»): **medir antes y después, y medir en
`pnpm start`**, nunca en `dev`, que compila cada ruta la primera vez.

```bash
pnpm perf
```

Ese comando corre contra un `pnpm build && pnpm start` (con `DEV_USER_EMAIL` para saltar Google), y
`pnpm perf --rsc` mide lo que viaja en cada clic. Las lecturas del servidor se ven con
`PERF_LOG=1`. Medido el 13/10/2026 (`next start`, caché caliente):

|                                                 | Antes             | Después                                                            |
| ----------------------------------------------- | ----------------- | ------------------------------------------------------------------ |
| Abrir Resumen                                   | 725 ms · 8,2 MB   | 27 ms · 39 KB                                                      |
| Abrir Impuestos                                 | 1 798 ms · 8,2 MB | 23 ms · 31 KB (el cuadre llega detrás)                             |
| Cada clic entre secciones                       | 0,4–1,5 s · 7 MB  | 10–13 ms · 6–8 KB                                                  |
| Cambiar un filtro                               | 7 MB              | 0 bytes                                                            |
| Comprobantes, una vez por pestaña               | —                 | 123 ms · 1,2 MB gzip; 304 si el libro no cambió                    |
| Primera visita con el servidor recién arrancado | 3,4 s             | 0,3 s (`googleapis` se carga solo al leer una hoja: costaba 2,7 s) |

Lo que lo hace posible, en el orden en que se aplicó:

1. **Pedir menos:** los comprobantes viajan en formato compacto (`application/wire.ts`): una fila
   por comprobante y cada texto repetido una sola vez.
2. **Una vez por pestaña:** `_comprobantes/docs-store.ts` los guarda en el navegador y todas las
   pantallas SUNAT los comparten. Empiezan a viajar desde el `<head>` (preload del layout) y se
   revalidan al volver a la pestaña (con ETag, 304 si no cambió nada).
3. **Filtros en el navegador:** `_comprobantes/filter-store.ts` escribe la URL con
   `history.replaceState` y no le pide nada al servidor (`useSearchParams` no se volvía a pintar
   con ese `replaceState` en Next 16).
4. **Lo lento va detrás:** el cuadre de Impuestos es una promesa que la página no espera; llega en
   la misma respuesta y nunca rechaza (un fallo es un valor y se dice en palabras).
5. **El cascarón ES la pantalla:** cada vista se pinta entera desde el primer momento y solo los
   números son huecos (`shared/ui/hueco.tsx`, sin blur) mientras llegan.
6. **`staleTimes`** (30 s / 300 s): volver a una pantalla ya vista es instantáneo.

**Sin `loading.tsx`, a propósito:** las páginas no esperan nada del servidor (los datos los tiene
el navegador), así que no hace falta; y con un `loading.tsx` que montaba la misma vista, la página
dejaba de hidratarse (visto el 13/10/2026: los botones sin React, los datos sin pintar). Si una
pantalla futura sí espera al servidor, se le pone y se prueba que hidrate.

**Lo que queda lento:** la primera lectura de una instancia nueva del servidor (~7 s, la hoja). La
pantalla se ve igual con sus huecos. El arreglo de fondo es que el robot deje los comprobantes ya
armados al publicar la hoja.

### Compras y legajo (13/10/2026)

Medido en `next start`. Las pantallas en sí ya eran rápidas (13–19 ms, 5 KB); lo que se esperaba
era la lectura de la base, que era UNA para las tres:

| Lectura de la base                  | Tiempo    | Viaja (gzip)                       |
| ----------------------------------- | --------- | ---------------------------------- |
| `carpetas_madre_fuentes_json`       | 3,3–3,6 s | 130 KB (Legajo por OC)             |
| `facturas_sin_oc_json`              | 1,7 s     | 71 KB (Facturas sin OC)            |
| `carpeta_cambio` (los últimos 500)  | 0,28 s    | 11 KB (Cambios del robot)          |
| Antes, las tres juntas              | 5,8 s     | 212 KB para cualquiera de las tres |
| `detalle_de_carpeta` (abrir una OC) | ~0,9 s    | 3–5 KB                             |

Lo que se hizo:

1. **Pedir menos:** una lectura por pantalla (`/api/legajo/carpetas`, `/sin-oc`, `/cambios`).
   Cambios ya no espera los 3,5 s de las carpetas.
2. **Ya no se lee nada en el tiempo ocioso** (desde el 02/12/2026, `docs/ESTRATEGIA-DE-CARGA.md`).
   Hasta entonces `_components/idle-warmup.tsx` leía entera cada sección en segundo plano y eso,
   con el servidor releyendo en cada instancia, pasó el egress. Cada sección lee lo suyo al abrirse
   y lo guarda en la memoria de la pestaña. Los números del menú salen de esa memoria con
   `peek()`, que mira sin pedir: solo aparecen cuando ya se abrió la sección.
3. **El detalle de una carpeta, en cola y de fondo:** cuesta ~0,9 s en la base porque
   `detalle_de_carpeta` calcula `evidencias_de_fuentes` y `vinculos_oc` de TODA la empresa (~1 s
   cada una) y se queda con una OC. Pedirlo al posar el ratón en cada fila saturaba la base (15 a la
   vez: 7–10 s cada uno y cortes por el tope de 8 s, `57014`). Ahora `keyed()` (`_lib/resource.ts`)
   precarga **uno a la vez** y en la memoria de la pestaña: todas las filas visibles en orden (y las
   de «Ver más» al final), pausando si la pestaña está oculta, y la fila donde el ratón se
   queda 150 ms pasa al frente. Lo que se abre se pide al momento. Medido: abrir la 7.ª fila tras la
   precarga, 0,2 s.

**Lo que queda en el detalle:** acotar `evidencias_de_fuentes` a la OC (un parámetro opcional,
migración pequeña) quita ~1 s; `vinculos_oc` (187 líneas, la usan muchas funciones) es el otro
~1 s. Sacar las facturas de los comprobantes del navegador en vez de `vinculos_oc` NO sirve: por
número de OC coinciden 38 de 40, y la columna «Carpeta de la OC» del DETALLE viene vacía en los
14 475 comprobantes (comprobado el 13/10/2026).

**Lo que queda:** la función de las carpetas sigue costando 3,5 s (y más si coincide con otras
lecturas), una vez cada 10 min por instancia del servidor. Las dos salidas, por coste: (a) sin tocar
la base, la caché de datos de Next en Vercel (`unstable_cache`), compartida entre instancias: la
paga solo el primero cada 10 min; (b) con una migración, que el robot de carpetas deje el resultado
ya armado en una tabla al terminar (dos veces al día) y la lectura baje a ~0,3 s.

**`pnpm dev` silencia el aviso `DEP0108` de `zlib`:** sale del `fetch` que Next trae compilado
(`next/dist/compiled/edge-runtime`), no de nuestro código ni de nuestras dependencias, y en
producción no aparece.

### El egress de Supabase (10/11/2026)

El plan gratis trae 5 GB de egress al mes y se pasó (5,5 GB; lunes a viernes 250–480 MB al día,
fines de semana 60–90 MB). No lo gastaba el navegador: lo gastaba **el servidor releyendo de
Supabase lo que ya tenía en memoria**, cada 10 o 15 minutos y en cada instancia, aunque nada hubiera
cambiado. Medido por lectura (`scripts/out/medir-lecturas.mts`):

| Lectura                                             | Sin comprimir | gzip    | Antes se repetía |
| --------------------------------------------------- | ------------- | ------- | ---------------- |
| El libro (pantallas SUNAT, Precios, Buscar factura) | 33,6 MB       | ~6 MB   | cada 15 min      |
| Kardex (resumen + filas)                            | 16,3 MB       | ~1,3 MB | cada 10 min      |
| Carpetas, sin OC, detracciones, retenciones, RUC…   | 8,6 MB        | ~1,2 MB | cada 10 min      |

Ahora cada lectura sabe **de qué tablas sale** y se rehace solo cuando alguna se escribió:
`version_de_tablas` (migración v2 019) devuelve el contador de filas escritas de cada tabla
(`pg_stat_user_tables`, ~1,5 KB, sin recorrer filas) y `shared/supabase/table-versions.ts` lo pide
como mucho cada 2 min por instancia. El libro va más fino: de sus diez partes
(`PART_TABLES` en `detail-v2-read.ts`) relee solo las que cambiaron, así que una pasada del robot de
CONCAR relee 2,8 MB y no 34. El ETag de `/api/comprobantes` es esa versión, igual en todas las
instancias, así que el 304 por fin funciona. La pantalla no cambia nada: el navegador sigue teniendo
todo y filtra sin preguntar.

Las reglas, por si se toca una lectura:

- **Una tabla nueva en una lectura va también a su lista** (`watching(...)` en el `composition.ts`
  del contexto, o `PART_TABLES`). `tests/unit/shared/watched-tables.test.mts` comprueba que cada
  nombre exista; uno olvidado se ve, como mucho, con 2 h de retraso (`VERSION_CAP_MS`, la relectura
  completa de seguridad).
- **`cambio` y `corrida` no se vigilan en carpetas ni kardex**: el robot de CONCAR las escribe cada
  5 min mientras Contabilidad registra. Lo que muestran de ellas («última copia de fuentes») puede ir
  hasta 2 h atrasado.
- **Sin la migración, todo vuelve al tiempo de antes** (10/15 min) y se avisa una vez en el
  registro: `version_de_tablas failed`.

### El libro por mes (02/12/2026)

El egress se volvió a pasar: la memoria de cada instancia de Vercel se pierde en cada arranque en
frío, y cada instancia nueva releía el libro entero. Ahora el libro viaja **por mes**:

- `version_de_meses` (migración v2 020) devuelve la huella (md5) de cada mes: de sus comprobantes,
  ítems, SIRE, OC y carpetas, constancias, retenciones y líneas de CONCAR. Se pregunta solo cuando
  `version_de_tablas` dice que una tabla del libro se escribió. Un robot que reescribe lo mismo no
  cambia ninguna huella.
- `/api/comprobantes/meses` da las huellas (~2 KB); `/api/comprobantes/mes/<AAAAMM>?v=<huella>`
  da un mes (el «mes» 0 son los comprobantes sin fecha). El servidor lee de la base solo ese mes
  (`readMonthSource`); las OC, carpetas y DUA, que comparten todos los meses, se leen enteras una
  vez por versión (`readSharedSource`).
- El navegador guarda cada mes en IndexedDB con su huella (`_lib/cajones.ts`, `docs-store.ts`):
  lo que ya tiene se pinta al instante, aunque se haya cerrado la pestaña, y solo viajan los meses
  cuya huella cambió.
- **La portada del Resumen (15/12/2026).** El Resumen abre en el año actual (`?per=todo` = todo el
  período) y no espera el libro: `/api/comprobantes/portada` (~10 KB, `domain/policies/cover.ts`) trae
  sus cifras ya calculadas, con la hora en que se armaron, y el detalle las reemplaza al llegar. Se
  arma **una vez al día**: la pide el primer navegador que ya bajó todos los meses, así que salen de
  la caché y no se vuelve a leer la base. Sin portada, se pinta en cuanto llegan los meses del año.
- El detalle de un comprobante (`/api/comprobantes/lineas?…&mes=`) lee solo su mes.
- Precios (`/api/comprobantes/productos`) arma los productos leyendo los meses uno a uno, cada
  uno de la caché de datos; se guarda bajo el md5 de todas las huellas.
- **La memoria de la instancia ya no es la única caché del servidor.** `shared/cache/persist.ts`
  guarda cada lectura en la caché de datos de Next en Vercel (`unstable_cache`), compartida entre
  instancias y que sobrevive al arranque en frío: un mes bajo su huella (para siempre), las demás
  lecturas bajo su versión de tablas (`watchingAs(nombre, ...tablas)`, como mucho 2 h). Se guarda
  en gzip+base64; lo que pase de 1,9 MB comprimido no se guarda (Vercel corta en 2 MB) y se lee
  como antes. Lo guardado vale hasta que cambie el código que arma los datos (`DATA_CODE`,
  `next.config.ts`), no en cada despliegue. Un error nunca se guarda. Medido el 02/12 en local: tras reiniciar el servidor, todo
  sale de esa caché en 10–80 ms sin leer el libro de Supabase.
- Las huellas se sirven al instante con la última respuesta y se refrescan detrás
  (`version_de_meses` tarda 2–8 s y una vez pasó el límite de 8 s de PostgREST).
- **Buscar factura en un navegador sin los meses** (su primera visita): `/api/comprobantes/buscar?q=`
  pregunta a la base solo la columna `periodo` de lo que puede coincidir (`search-candidates.ts`:
  serie-número, RUC, número, importe, placa, DUA o palabras de la razón social), lee esos meses de
  la caché y busca con el mismo `searchDocs` de la pantalla. 0,3–0,9 s con la caché caliente.
- El orden de carga (docs/ESTRATEGIA-DE-CARGA.md): `_components/first-views.tsx` calienta, ocioso y
  de una en una, la primera vista de Cambios, Retenciones, Detracciones, Sin OC, RUC y Legajo
  (Kardex, ~5 MB, y Precios se leen al abrirlos); Buscar factura precarga las líneas de la página
  visible.

Una columna nueva del libro va en tres sitios: `READS`/`MONTH_READS` de `detail-v2-read.ts` y la
huella de `version_de_meses` (si no, ese cambio no llega al navegador hasta que cambie otra cosa
del mes).

## De dónde salen los datos

- **Los comprobantes** se leen de la pestaña **COMPROBANTES SUNAT - DETALLE** del libro, la que los
  robots publican desde la base. Es lo mismo que la base pero ya calculado: ~7 s contra ~93 s de
  pedírselo a `detalle_cpe_hoja_con_detraccion` por páginas (medido el 13/10/2026). Se guarda 15 min
  en la memoria del servidor.
- **Precios y el detalle de una factura** salen de esa misma lectura (las líneas quedan en la
  memoria del servidor): no se vuelve a leer la hoja.
- **Lo que no está en esa hoja** (cuadre de ventas, legajo, facturas sin OC, cambios, detracciones,
  fichas RUC, lista SSCO) se pide a la base con las funciones `*_json`, que contestan en una
  consulta (las detracciones, por páginas de 1000). Se entra como el usuario robot, igual que los
  scripts. Se guarda 10 min (legajo, detracciones) o 30 min (RUC) en la memoria del servidor; en
  el navegador, cada lectura se hace una vez por pestaña (`_lib/stores.ts`) y la comparten las
  pantallas que la usan.

## Quién entra

Con la cuenta de la empresa (login único, abajo) o con Google, solo cuentas `inroprin.com` con una
fila activa en la tabla
**`usuario_inroconta`** de la base v2 (`InroDatabase/migraciones/013_usuario_inroconta.sql`). Se da o quita
acceso en Supabase → Table Editor → `usuario_inroconta` (o con SQL); apagar `activo` o borrar la
fila cierra la puerta en un minuto. La sesión dura 30 días y se renueva sola una vez al día
mientras se usa la app (`session-keep-alive.tsx`): solo se vuelve a entrar tras un mes sin abrirla.

```sql
insert into usuario_inroconta (correo, nombre, rol) values ('alguien@inroprin.com', 'Nombre', 'admin')
on conflict (correo) do update set activo = true, rol = excluded.rol returning *;
```

## Variables de entorno

En `.env.local` para la laptop, y en Vercel → Settings → Environment Variables:

| Variable                                       | Para qué                                                                                        |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `SUPABASE_URL_V2`, `SUPABASE_SECRET_KEY`       | La base v2 (InroDatabase/migraciones/), con la llave secreta: solo el servidor la usa           |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`     | El cliente OAuth del login (abajo)                                                              |
| `INROPRIN_CLIENT_ID`, `INROPRIN_CLIENT_SECRET` | El login único (abajo). Sin ellas se entra solo con Google                                      |
| `NEXTAUTH_SECRET`                              | Firma la sesión: `openssl rand -base64 32`                                                      |
| `NEXTAUTH_URL`                                 | La URL pública de la app (en local, `http://localhost:3000`)                                    |
| `DEV_USER_EMAIL`                               | Solo en la laptop (`dev` o `start`, nunca en Vercel): entra como ese usuario sin Google         |
| `APPS_DATOS_TOKENS`                            | Los tokens de las apps de escritorio para `/api/apps/<codigo>/datos/…` (abajo), solo su SHA-256 |

## Los datos de las apps de escritorio (Carga CONCAR)

Carga CONCAR leía la base vieja con el usuario robot; desde el 23/10/2026 los robots escriben solo en la
v2, que solo acepta la llave secreta, y esa llave no puede ir a las PC de Contabilidad (abre toda la
base, viáticos y bancos incluidos). Por eso la app lee por aquí, con un token propio:

```
GET /api/apps/carga-concar/datos/<padron|ssco|sire|concar>?pagina=0
Authorization: Bearer <token>
→ {conjunto, pagina, filas, siguiente, leido_en}   (pedir ?pagina=<siguiente> hasta que sea null)
```

`sire` trae cada comprobante recibido con su última línea del Registro de Compras, **las OC y centros de
costo** a los que lo unieron los robots y **dónde ya está en CONCAR** (`concar`: periodo, asiento, total y
diferencia, que copia `pnpm concar:sync`; vacío = falta registrarlo, no volver a subir lo que ya tiene).
`concar` trae cada línea del Registro de Compras de CONCAR (`concar_registro`: periodo, asiento, llave
`emisor|tipo|SERIE|número`, moneda, total, diferencia), también las que no tienen comprobante de SUNAT
(boletas físicas, RH, tickets, DUA: una de cada cuatro). Con eso Carga CONCAR descarta los duplicados sin
el Registro de Compras exportado a mano (03/11/2026).
Nada más sale por aquí (`src/modules/apps/domain/entities/AppData.ts`).

Dar un token: `pnpm apps:token carga-concar` imprime el token (va al `.env` de cada PC como
`INROCONTA_TOKEN`, junto con `INROCONTA_URL`) y la entrada `carga-concar=<sha256>` que se agrega a
`APPS_DATOS_TOKENS` en Vercel (varias separadas por coma: así se cambia uno sin cortar a los demás).
Quitar la entrada y volver a desplegar lo revoca.

## El login único (una vez)

Quien ya entró a apps.inroprin.com entra aquí sin volver a loguearse, igual que en Planer. El que
responde es el servidor OAuth 2.1 de Supabase Auth de la base v2, y la página que aprueba es
`/oauth/consent` de InroApps: si InroApps no está en línea, se entra con el botón de Google. El
login va solo a la cuenta de la empresa, salvo tras un error o tras «Salir»
(`src/shared/auth/sso.ts`, `src/app/login/`).

Supabase → Authentication → OAuth Apps → registrar una app:

- Nombre: Inroconta. Cliente **confidencial**, con `client_secret_basic`.
- Redirect URI: `<URL>/api/auth/callback/inroprin` (una por cada dirección de la app).
- El ID y el secreto van en `INROPRIN_CLIENT_ID` e `INROPRIN_CLIENT_SECRET`, y se vuelve a desplegar.

«Salir» cierra la sesión de Inroconta, no la de las demás apps.

## El cliente OAuth de Google (una vez)

Google Cloud Console, en el proyecto de la cuenta de servicio → APIs y servicios → Credenciales →
Crear credenciales → ID de cliente de OAuth → **Aplicación web**:

- Orígenes de JavaScript autorizados: la URL de Vercel (y `http://localhost:3000`).
- URI de redireccionamiento autorizados: `<URL>/api/auth/callback/google` (y
  `http://localhost:3000/api/auth/callback/google`).
- Pantalla de consentimiento: tipo **Interno** (solo la organización inroprin.com).

## Desplegar

La app no lee hojas ni Drive: en Vercel no va la cuenta de servicio de Google, ni las claves de
SUNAT, ni la base vieja. La CLI sube SOLO lo que lista `.vercelignore` (una lista blanca: `src/`,
`public/` y la configuración del build); `secrets/`, `scripts/out/` y lo demás no salen de la laptop.

Desde la raíz del repositorio, con la CLI de Vercel enlazada al proyecto (`vercel link`, una vez):

```bash
vercel --prod
```
