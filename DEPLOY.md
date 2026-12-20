# Despliegue en producción (Supabase + Render)

Arquitectura: **PostgreSQL en Supabase** (solo base de datos) + **API FastAPI** y **web Next.js** como dos servicios web en Render. El dominio de Render da HTTPS gratis. El frontend habla únicamente con la API; nunca con Supabase.

## Despliegue actual (piloto gratuito)

- **Web:** https://danna-web-o6go.onrender.com
- **API:** https://danna-api.onrender.com (`/api/health`)
- **Supabase:** proyecto `aeppgrjkcmooefnfzyhq`, región Oregón (`us-west-2`), cadena Session pooler (solo en `backend/.env` local, ignorado por Git).
- **Render:** proyecto `My project`, región Oregón, rama `main`, plan Free.
  - API `danna-api` (Docker, root `backend`, health check `/api/health`, servicio `srv-dcjpe8ks728c739612tg`).
  - Web `danna-web` (Node, root `frontend`, build `npm ci && npm run build`, start `npm start`, `NODE_VERSION=22`, servicio `srv-dcjpeu2fngtc73elfdlg`).
- Variables ya aplicadas: API `CORS_ORIGINS=https://danna-web-o6go.onrender.com`; web `NEXT_PUBLIC_API_URL=https://danna-api.onrender.com/api`,`NODE_VERSION=22`.
- `NEXT_PUBLIC_API_URL` se incrusta al compilar la web: si cambia, hay que redeployar.
- En planes Free ambos servicios se duermen tras 15 min sin tráfico; la primera visita puede tardar ~1 min por cada servicio. El repositorio debe estar en privado (Render ya tiene acceso a `Credi_danna`).

Costo estimado: Supabase gratis (plan Free) + Render Starter ≈ USD 7/mes por servicio (2 servicios). Con plan Free de Render se ahorra, pero los servicios se duermen a los 15 min sin uso y la primera visita del día tarda ~1 min.

## 1. Crear el proyecto en Supabase

1. Entra a [supabase.com](https://supabase.com) → **New project**. Elige una región cercana (por ejemplo `sa-east-1` São Paulo o `us-east-1`).
2. Guarda la contraseña de la base que muestran al crearlo (puedes cambiarla después en **Project Settings → Database**).
3. En **Connect** (botón arriba del proyecto) copia la conexión **Session pooler** (puerto `5432`, compatible con IPv4). Debe verse así:

   ```
   postgresql://postgres.xxxxx:TU_PASSWORD@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require
   ```

   - Usa la **Session pooler**, no la Transaction pooler (`6543`) ni la conexión directa (solo IPv6; Render no sale por IPv6).
   - Si la contraseña tiene caracteres especiales (`@ # / :`), escríbelos codificados en la URL: `@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`.

## 2. Crear las tablas, la dueña y aplicar el endurecimiento

Desde tu computador, en `backend/`:

```powershell
Copy-Item .env.example .env
# Edita backend/.env:
#   DATABASE_URL=<la cadena session pooler>
#   AUTO_CREATE_TABLES=false
#   ENVIRONMENT=production
#   JWT_SECRET=<clave aleatoria de 32+ caracteres>

# Genera JWT_SECRET si no tienes uno:
$b = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)

.venv\Scripts\python.exe -m app.cli init-db --owner-username dueno --owner-password "TuClaveSegura1" --owner-name "Danna"
```

Esto crea las tablas, la configuración inicial y la dueña. Es reversible: si te equivocas, puedes borrar las tablas en Supabase y repetir.

Luego, en Supabase → **SQL Editor**, pega y ejecuta una vez el contenido de `supabase/hardening.sql`. Deja las tablas sin acceso para los roles públicos `anon` y `authenticated`: todos los datos pasan por la API.

> Al terminar, tu `backend/.env` apunta a producción: no corras `pytest` con ese `.env` (las pruebas borran y recrean tablas; ver la sección de pruebas).

## 3. Subir el código a GitHub

Render despliega desde un repositorio. Crea un repositorio **privado** en GitHub (sin README ni .gitignore) y sube el proyecto. El `.gitignore` ya excluye `.env`, `.venv`, `data/`, `node_modules` y `.next`.

## 4. Desplegar la API en Render

1. En [render.com](https://render.com) → **New → Web Service** → conecta el repositorio.
2. Configuración:
   - **Root Directory:** `backend`
   - **Language/Runtime:** `Docker` (usa `backend/Dockerfile`)
   - **Instance Type:** `Starter` (o `Free` para pruebas)
   - **Health Check Path:** `/api/health`
3. Variables de entorno:

   | Variable | Valor |
   | --- | --- |
   | `DATABASE_URL` | Cadena session pooler de Supabase |
   | `JWT_SECRET` | La misma clave aleatoria de 32+ caracteres del paso 2 |
   | `ENVIRONMENT` | `production` |
   | `AUTO_CREATE_TABLES` | `false` |
   | `CORS_ORIGINS` | Déjalo como `http://localhost:3000` y cámbialo en el paso 6 |

   Las demás (`STAFF_TOKEN_MINUTES`, `PORTAL_TOKEN_MINUTES`, `ACTIVATION_HOURS`) tienen valores por defecto razonables. El puerto lo asigna Render (`PORT`); el Dockerfile ya lo usa.
4. Deploy. Cuando termine, abre `https://<tu-api>.onrender.com/api/health` y debe responder `{"status":"ok","service":"danna-cartera"}`.

## 5. Desplegar la web en Render

1. **New → Web Service** → el mismo repositorio.
2. Configuración:
   - **Root Directory:** `frontend`
   - **Runtime:** `Node`
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/`
   - **Instance Type:** `Starter` (o `Free` para pruebas)
3. Variable de entorno (importante: se incrusta **al compilar**):

   | Variable | Valor |
   | --- | --- |
   | `NEXT_PUBLIC_API_URL` | `https://<tu-api>.onrender.com/api` |
   | `NODE_VERSION` | `22` (Next 16 y Tailwind 4 requieren Node 20+) |

4. Deploy. Si luego cambias `NEXT_PUBLIC_API_URL`, usa **Manual Deploy → Clear build cache & deploy** (o simplemente redeploy) para que se vuelva a compilar.

> Alternativa: la web en Vercel. El plan Hobby de Vercel es para uso personal/no comercial; para una tienda usa Vercel Pro o déjala en Render.

## 6. Cerrar el círculo (CORS) y verificar

1. En el servicio de la API → **Environment** → cambia `CORS_ORIGINS` por la URL de la web, por ejemplo `https://<tu-web>.onrender.com` (sin barra final). Guarda: la API se reinicia.
2. Prueba en el celular o computador:
   - Entra a `https://<tu-web>.onrender.com/caja/login` con la dueña y registra un producto, un cliente y un crédito de prueba.
   - Abre el enlace de activación del portal, activa la cuenta y verifica el saldo.
   - Entra a `/portal` con otro cliente para confirmar que cada uno ve solo lo suyo.
   - Si el navegador muestra error de CORS en la consola, revisa que `CORS_ORIGINS` coincida exactamente con la URL de la web (esquema, dominio y sin `/` final).
3. Opcional: agrega un dominio propio (por ejemplo `caja.tiendadanna.com`) en Render y actualiza `CORS_ORIGINS` y `NEXT_PUBLIC_API_URL` en consecuencia.

## 7. Respaldos

El plan gratuito de Supabase **no incluye respaldos automáticos** (el plan Pro sí). Mientras tanto:

- Descarga un respaldo periódico con `pg_dump` (lo puedes programar con el Programador de tareas de Windows):

  ```powershell
  pg_dump "postgresql://postgres.xxxxx:TU_PASSWORD@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require" -Fc -f "danna-$(Get-Date -Format yyyyMMdd).dump"
  ```

- O usa **Database → Backups** en el panel de Supabase cuando tengas un plan con respaldos.
- No ejecutes `supabase/hardening.sql` de nuevo salvo que crees tablas nuevas como `postgres` por fuera de `init-db`; el script es idempotente y se puede repetir sin problema.

## 8. Pruebas contra PostgreSQL antes de tocar producción

Las pruebas de `backend/tests` usan SQLite en memoria por defecto. Para correrlas contra PostgreSQL usa una base **de pruebas separada** (`TEST_DATABASE_URL`); las pruebas borran y recrean todas las tablas, así que **nunca** apuntes esa variable a la base real:

```powershell
$env:TEST_DATABASE_URL = "postgresql://postgres:clave@127.0.0.1:5432/danna_test"
.venv\Scripts\python.exe -m pytest -q
Remove-Item Env:TEST_DATABASE_URL
```

## 9. Después de desplegar: límites conocidos

- **Cambios de esquema:** no hay migraciones automáticas (Alembic). Con datos reales, cualquier cambio de tablas hay que aplicarlo a mano o agregar migraciones antes.
- **Límite de intentos de login:** vive en la memoria de la API (5 cada 15 min). Con un solo servicio es suficiente; si algún día hay varias instancias, hay que compartirlo en base de datos.
- **`JWT_SECRET`:** si la cambias, todas las sesiones abiertas se cierran (los usuarios deben volver a entrar). Es la forma de expulsar a todos si sospechas un robo de sesión.
- **Sin service worker:** la PWA se instala, pero sigue necesitando internet para operar.
- **Wompi:** pendiente de la fase 2 (RUT y cuenta bancaria).
