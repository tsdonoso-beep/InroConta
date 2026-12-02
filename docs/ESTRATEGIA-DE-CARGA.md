# Estrategia de carga (02/12/2026)

Salió de pasarnos otra vez del egress del plan gratis de Supabase. La app ya no baja todo de golpe:
**se adelanta a lo que el usuario puede clickear** y **nunca pide dos veces lo mismo**.

Supabase cobra lo que **sale de Supabase** (hacia Vercel, los robots y las apps de escritorio), no lo
que Vercel le manda al navegador. Por eso cada regla de abajo busca que una lectura llegue a la base
una sola vez y después se sirva desde el navegador o la CDN.

## 1. El orden de carga (lo decidió él)

| Nivel | Cuándo                            | Qué se carga                                                                                                                                                    | Qué NO                                                           |
| ----- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 0     | Al entrar                         | Resumen, completo                                                                                                                                               |                                                                  |
| 1     | Resumen pintado, navegador ocioso | **La primera vista de cada sección**: lo que se ve al entrar, sin tocar nada (cabecera, KPI, la primera página de la lista)                                     | Nada que aparezca tras un clic: detalle, desplegable, pestaña    |
| 2     | Al entrar a una sección           | Lo que aparece al clickear **lo visible**: el detalle de cada fila de la página actual (en Legajo, cada carpeta de OC de la página, como ya hace `prefetchAll`) | El detalle de las filas de otras páginas                         |
| 3     | En la paginación                  | La **primera vista** de las **3 páginas siguientes**                                                                                                            | El detalle de esas páginas (llega en el nivel 2 cuando se abren) |

Cada nivel espera a que el anterior termine. Las lecturas van de una en una, de la más ligera a la
más pesada (en paralelo se frenan entre ellas, medido el 13/10). Con `saveData` del navegador, solo
los niveles 0 y 2.

## 2. Nunca pedir dos veces: la caché

La unidad es el **cajón**: una lectura de una sección para una empresa y un mes (o una página, en
las listas que no van por mes). Cada cajón tiene una **versión**: el contador de `version_de_tablas`
(migración 019, aplicada) de las tablas de las que sale, o `max(actualizado_en)` + filas.

| Capa          | Dónde                                               | Cuánto dura                                                           |
| ------------- | --------------------------------------------------- | --------------------------------------------------------------------- |
| Navegador     | IndexedDB (sobrevive al cerrar la pestaña)          | Hasta que cambie la versión del cajón. Un mes cerrado, para siempre   |
| CDN de Vercel | `?v=<versión>` + `Cache-Control: public, immutable` | Igual: la misma versión es la misma respuesta para todos los usuarios |
| Servidor      | `memoResult` + `watching`                           | Mientras viva la instancia (no se confía en ella sola)                |
| Supabase      | Solo si ninguna de arriba tiene esa versión         |                                                                       |

- Al abrir la app se pide **una** cosa barata: `/api/versiones` (~2 KB, CDN 60 s). Con eso el
  navegador sabe qué cajones suyos siguen buenos; los que cambiaron se piden con su versión nueva.
- El mes en curso trae solo lo nuevo: `?desde=<cursor>` con las filas de `actualizado_en` posterior.
- Las apps de escritorio (Carga CONCAR) igual: `?desde=` para padrón, SSCO, SIRE y CONCAR, sin `no-store`.

## 3. La búsqueda: nunca más de 1,5 s

Buscar no puede depender de tener todo el libro. Dos caminos, el primero que conteste:

1. **Índice de búsqueda en el navegador.** Por mes, solo lo que se busca y lo que pinta la fila del
   resultado: RUC, razón social, tipo, serie-número, fecha, total, moneda (≈40 bytes por comprobante,
   unos cientos de KB comprimidos todos los meses). Es un cajón más: CDN + IndexedDB, un mes cerrado
   no se vuelve a bajar. Se carga en el nivel 1, así que casi siempre ya está. Buscar en memoria:
   menos de 50 ms, letra por letra, como hoy.
2. **Búsqueda en la base, si el índice aún no llegó** (la primera vez en un navegador nuevo): una
   función `buscar_comprobantes(texto, limite 50)` con índice `pg_trgm` sobre RUC, razón social y
   serie-número. Devuelve pocos KB y tarda ~0,3–0,7 s ida y vuelta. Se guarda por texto buscado.

Al abrir un resultado se pide su detalle (las líneas) — y en la lista de resultados, el nivel 2
precarga el detalle de los visibles.

Para medir: cada búsqueda anota su tiempo; si una pasa de 1,5 s se registra con el texto y el camino.

## 4. La guía visual nueva

La guía es `D:\ui-guia` (tokens en `src/app/globals.css`, componentes en `src/ui/`). Salió de
INROCONTA, así que la diferencia es sobre todo la **escala tipográfica con nombre** (`text-title`,
`text-body`…), los **radios con nombre** (`rounded-card`…) y los componentes nuevos (`select-menu`,
`filter-pill`, `tabs`, `row-menu`, `share-bar`) y los patrones (listado, tablero, cabecera, tabla
jerárquica, resumen, estados).

Se hace **pantalla por pantalla, junto con su carga**: cada pantalla se toca una vez para las dos
cosas. Primero se copian los tokens y `src/ui/` a `src/shared/ui/` (un commit), después cada pantalla.

## 5. Orden de trabajo

1. Medir: tamaño de cada lectura por mes y por página (`scripts/out/medir-lecturas.mts`), para saber
   qué cabe en un cajón.
2. La base de la caché: `/api/versiones`, cajones con `?v=` inmutables, almacén en IndexedDB.
3. El índice de búsqueda y `buscar_comprobantes` (migración nueva).
4. Pantalla por pantalla (carga por niveles + guía visual): Resumen → Buscar factura → Legajo → el resto.
5. Las apps de escritorio con `?desde=`.

## Por definir con él, pantalla por pantalla

Qué es exactamente la «primera vista» y qué aparece al clickear en cada sección:

| Sección           | Primera vista (nivel 1)     | Tras un clic (nivel 2)               |
| ----------------- | --------------------------- | ------------------------------------ |
| Resumen           |                             |                                      |
| Buscar factura    |                             |                                      |
| Legajo            | Lista de carpetas, página 1 | Detalle de cada carpeta de la página |
| Sin OC            |                             |                                      |
| Kardex            |                             |                                      |
| Detracciones      |                             |                                      |
| Retenciones       |                             |                                      |
| Impuestos         |                             |                                      |
| Precios           |                             |                                      |
| Proveedores / RUC |                             |                                      |
| Cambios           |                             |                                      |
