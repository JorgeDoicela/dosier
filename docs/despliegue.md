# Despliegue a IIS (mecánica del pipeline y del script)

Este es el mecanismo ejecutado con VITA (develop, staging y producción, 2026-11-10 a 2026-11-12). Qué debe tener cada servidor y las variables: [infraestructura.md](infraestructura.md).
Pasos con salidas reales y trampas: [runbook de VITA](referencia-vita/runbook-entornos.md).

## Jobs del `.gitlab-ci.yml`

| Job | Cuándo corre | Qué hace |
| --- | --- | --- |
| `gitflow:*` | MR | valida rama, destino, issue, metadatos, commits y secretos (reglas compartidas de `istpet/demos/plantillas`) |
| `test:api`, `test:web`, `audit:web` | MR, `develop`, `main`, tags | pruebas, paquetes NuGet vulnerables (bloquea) y `audit` de la SPA (**no** bloquea) |
| `paquete:api`, `paquete:web` | `develop`, `main`, tags `vX.Y.Z` | compila **una vez** la API y la SPA (`base href="/app<App>/"`) |
| `desplegar:develop` / `desplegar:staging` | push a `develop` / `main` | copia el zip por `scp` y ejecuta `desplegar.ps1` por `ssh` |
| `etiquetar:release` | `main`, cuando el commit es la fusión de `release/*` o `hotfix/*` y staging salió bien | crea el tag `vX.Y.Z` (necesita `TAG_TOKEN`) |
| `publicar:production` | tag `vX.Y.Z` | arma el zip, calcula su SHA-256 y lo sube al registro de paquetes `<app>-produccion/<tag>` |
| `desplegar:production` | tag `vX.Y.Z`, tras las pruebas y `publicar:production` | despliega **ese mismo zip** a la `.10` con `-SinPurgar` |

Los jobs de despliegue **solo existen si** la variable `DEPLOY_HOST` está definida en su entorno. Con `resource_group` por entorno nunca corren dos despliegues del mismo entorno a la vez.

## Qué hace `deploy/iis/desplegar.ps1`

1. Respaldo del `api` y `app` actuales en `C:\respaldos-despliegue\<App>-<entorno>\<fecha-hora>`.
2. Pone `app_offline.htm` en la API, espera a que IIS suelte la DLL y copia con `robocopy`.
3. **Nunca sobrescribe** `appsettings*.json`, `web.config`, `app_offline.htm` ni las carpetas `Uploads`, `logs` y `OLD`.
4. **Comprueba la salud**: `/api<App>/health/live` y la SPA (informativo: `/health/ready`). Si falla, **restaura el respaldo** y termina con código 1 (con el sitio como estaba).
5. Conserva los 5 respaldos más recientes.
6. `-SinPurgar` (producción): la SPA se copia sin borrar; `-Entorno` (`dev`/`stg`/`prod`) separa carpetas de trabajo y de respaldo; `-EscribirConfigSpa` escribe `config.json` si la SPA lo lee; sin URL Rewrite instalado no copia el `web.config` de la SPA.

Retroceso manual: `desplegar.ps1 … -Rollback <carpeta de respaldo>` (con los mismos `-Proyecto`, `-Entorno`, `-Raiz`, `-UrlBase`, `-ApiDll`). Al restaurar, la SPA se copia con espejo: borra lo que agregó la versión revertida. Después de un retroceso hay que **reintentar el job de despliegue** del último pipeline para volver a la versión actual.
Ensayado el 2026-11-12 en develop y staging; **no** en la `.10`.

## MySQL legacy

- **Sin TLS** hacia la `.11` (`SslMode=None`): riesgo aceptado ([decisión 0001](decisiones/0001-mysql-5-7-sin-tls.md)); por eso la cuenta de la app se limita a la IP de la `.10`.
- **El esquema MySQL de los entornos se gestiona a mano.** Cada cambio es un script SQL revisado en el MR, probado primero en develop, luego en staging, y aplicado en producción por una persona con respaldo previo (`mysqldump --single-transaction --routines --triggers`, verificado con `gzip -t` y restaurado en un MySQL 5.7 local; guardarlo **fuera** del repositorio).
- Los cambios de esquema deben ser compatibles con la versión anterior del código (aditivos primero, borrados en un despliegue posterior), porque el retroceso restaura solo el **código**.
- Todas las apps comparten el esquema SIGAFI (`sigafi_es`); cada una tiene además el suyo.
- Las cadenas de conexión viven en `api<App>\appsettings.Production.json` **en el servidor**, nunca en git; `ASPNETCORE_ENVIRONMENT=Production` en todos los servidores (en `Development` la API publica el OpenAPI).

## Particularidades de la `.10`

No tiene URL Rewrite (la SPA queda sin reescritura de rutas) ni carpeta `Uploads` previa; ya tiene .NET 10 y el módulo ASP.NET Core 20.x; el SSH escucha en el **2422**; las carpetas de `wwwroot` no se tocan salvo `api<App>` y `app<App>` de la app que se despliega.

## Pendiente de verificar

Ensayo del retroceso en la `.10`; copia externa de los respaldos; segunda app dentro de los sitios de develop y staging (no se ha hecho).

## PostgreSQL con migraciones

La configuración inicial es `MIGRACIONES_BD=ninguna`. En una app con EF Core 8 o superior y Npgsql, declarar `MIGRACIONES_BD=postgres`, `EF_PROYECTO` (ruta del proyecto que contiene las migraciones), `EF_CONTEXTO` (nombre del contexto), `ARRANQUE`, `EF_VERSION` y `POSTGRES_IMAGE` en el YAML del proyecto. Igualar las versiones de EF y PostgreSQL a las de la aplicación. El contexto de diseño debe poder construirse sin conectarse a los servidores.

El job valida el proveedor, comprueba que el modelo tenga migración, genera SQL idempotente y lo ejecuta dos veces en un servicio vacío. El despliegue consume ese artefacto de su propio pipeline. Se admiten migraciones transaccionales. Operaciones que requieren ejecutarse fuera de una transacción necesitan una intervención aparte.

Para cada entorno GitLab (`desarrollo`, `staging`, `produccion`), configurar variables con ese alcance: `PG_ENTORNO` igual al nombre del entorno, `PGHOST` (nombre DNS del certificado), `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` (enmascarada) y `PGSSLROOTCERT` (variable de tipo archivo con la CA). Limitar la cuenta de migración a la base de la aplicación. El runner IIS necesita conectividad PostgreSQL; el canal utiliza TLS con verificación del servidor. Proteger rama predeterminada, tags de versión y credenciales de staging y producción. Activar el modo PostgreSQL una vez preparados los destinos y el respaldo.

Antes de incorporar una base existente, reconciliar su esquema y su historial de EF con las migraciones del repositorio. Al desplegar, el job toma un cerrojo y aplica el SQL en una transacción antes de instalar la aplicación. Un error SQL impide la instalación. Si falla IIS después, la transacción ya quedó confirmada: el reintento omite las migraciones registradas. El cambio de esquema debe seguir siendo compatible con la versión anterior de la aplicación.
