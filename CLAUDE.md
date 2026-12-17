Mapa del repositorio (qué hay, dónde corre, credenciales, workflows, tasa de éxito): `docs/GUIA-DEL-REPOSITORIO.md`. Leerlo antes de tocar los workflows de SUNAT.

- Los scripts corren con `node --experimental-strip-types` (sin compilar): los imports llevan extensión `.ts`/`.mts` y rutas relativas.
- Todo lo que generan las corridas va a `scripts/out/` (fuera de git).
- Usar pnpm (hay `pnpm-lock.yaml`), no npm.
- En Windows, correr los scripts desde PowerShell o cmd: en Git Bash `tar` es GNU tar y `domicilios:local` falla con rutas `D:\…`.
- **La base de datos no vive aquí.** Migraciones, datafixes y `database.full.sql` están en el repo **InroDatabase** (`D:\InroDatabase`, github.com/Inroprin-Apps/InroDatabase), porque la base la comparten todas las apps. No crear `docs/database/` ni copias de migraciones en este repo: si la app necesita un cambio en la base, la migración se escribe en InroDatabase (`migraciones/NNN_….sql` + `pnpm consolidar`). Las rutas `InroDatabase/…` de los comentarios apuntan a ese repo.
