# Danna Cartera — sistema de crédito para Tienda Danna

Cartera sencilla para registrar clientes, ventas a crédito (con escáner), abonos, saldos iniciales, vencidos y un portal de consulta para el cliente.

- **Backend:** FastAPI + SQLAlchemy 2 + SQLite (desarrollo) / PostgreSQL en Supabase (producción).
- **Frontend:** Next.js 16 (App Router) + React 19 + Tailwind CSS 4, en español.
- **Montos:** se guardan en centavos enteros de COP. **Fechas de negocio:** `America/Bogota`.
- **Cartera append-only:** nada se borra; anulaciones, ajustes y reversos generan movimientos nuevos.

## Estructura

```
backend/        API FastAPI, pruebas, Dockerfile y CLI de administración
  app/          config, modelos, routers, servicios, seguridad
  tests/        pytest (auth, clientes, cartera, administración, config)
  Dockerfile    imagen para desplegar la API
  .env.example  variables de entorno
frontend/       app web (caja + portal)
  src/app/      páginas: /, /caja/*, /portal/*
  src/components/  shell de caja, shell del portal, UI base
  src/lib/      API, sesiones, formato, contratos TypeScript
  public/       manifest PWA e icono
supabase/
  hardening.sql  bloquea el acceso directo de anon/authenticated a las tablas
DEPLOY.md       guía paso a paso de despliegue (Supabase + Render)
```

## Requisitos

- Python 3.12+ (probado con el `.venv` del proyecto)
- Node.js 20.9+ y npm
- Navegador moderno (Chrome/Edge); el escáner USB funciona como teclado (termina con Enter)

## Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edita `backend/.env` (como mínimo cambia `JWT_SECRET` en producción; en local el valor por defecto sirve).

Crear la base de datos y la dueña:

```powershell
.venv\Scripts\python.exe -m app.cli init-db --owner-username dueno --owner-password "ClaveSegura1" --owner-name "Danna"
```

Otros comandos del CLI (funcionan aunque hayas olvidado la contraseña de la dueña):

```powershell
.venv\Scripts\python.exe -m app.cli create-user --username cajera1 --password "ClaveSegura1" --name "María Cajera" --role cashier
.venv\Scripts\python.exe -m app.cli set-password --username dueno --password "NuevaClaveSegura1"
```

Levantar la API:

```powershell
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- API: `http://localhost:8000/api` · Salud: `http://localhost:8000/api/health` · Documentación: `http://localhost:8000/docs`
- Pruebas: `.venv\Scripts\python.exe -m pytest -q` (16 pruebas)

Las pruebas usan SQLite en memoria. Para correrlas contra PostgreSQL, apunta `TEST_DATABASE_URL` a una base **solo de pruebas** (las pruebas borran y recrean las tablas):

```powershell
$env:TEST_DATABASE_URL="postgresql://postgres:clave@127.0.0.1:5432/danna_test"
.venv\Scripts\python.exe -m pytest -q
Remove-Item Env:TEST_DATABASE_URL
```

### Variables de entorno (`backend/.env`)

| Variable | Uso | Valor por defecto |
| --- | --- | --- |
| `DATABASE_URL` | Cadena SQLAlchemy. SQLite local o PostgreSQL de Supabase (`postgresql://...` se normaliza a `postgresql+psycopg://`). | `sqlite:///./data/danna.db` |
| `ENVIRONMENT` | Con `production`, la API **no arranca** si `JWT_SECRET` sigue siendo el de ejemplo o tiene menos de 32 caracteres. | `development` |
| `JWT_SECRET` | Clave para firmar las sesiones. Cámbiala en producción por una larga y aleatoria. | solo desarrollo |
| `STAFF_TOKEN_MINUTES` | Duración de la sesión de caja. | `720` (12 h) |
| `PORTAL_TOKEN_MINUTES` | Duración de la sesión del portal. | `10080` (7 días) |
| `ACTIVATION_HOURS` | Vigencia del enlace de activación del portal. | `72` |
| `CORS_ORIGINS` | Orígenes del frontend separados por coma. | `http://localhost:3000` |
| `AUTO_CREATE_TABLES` | Crea las tablas al iniciar la API si no existen. | `true` |

## Frontend

```powershell
cd frontend
npm install
```

Crea `frontend/.env.local` si la API no está en `http://localhost:8000/api`:

```
NEXT_PUBLIC_API_URL=http://localhost:8000/api
```

```powershell
npm.cmd run dev        # desarrollo en http://localhost:3000
npm.cmd run lint
npm.cmd run build
npm.cmd run start      # producción local
```

Rutas principales:

- `/caja/login` — entrada del personal (dueña y cajeros).
- `/caja` — inicio: saldo total, vencidos, abonos de hoy.
- `/caja/clientes` y `/caja/clientes/[id]` — ficha, créditos, movimientos, enlace de activación, saldo inicial, ajustes/anulaciones/reversos (dueña).
- `/caja/credito/nuevo` — venta a crédito con escáner, búsqueda o línea manual, comprobante.
- `/caja/abonos/nuevo` — registro de abono (efectivo o transferencia) y comprobante.
- `/caja/vencidos`, `/caja/productos`, `/caja/equipo`, `/caja/configuracion`.
- `/portal`, `/portal/activar`, `/portal/cuenta` — portal del cliente.

## Supabase (producción)

La API se conecta directo a PostgreSQL con el usuario de la base (`postgres`). **No se usa Supabase Auth ni claves `anon` en el frontend:** las sesiones son JWT propios emitidos por FastAPI (contraseñas con Argon2) y el frontend nunca habla con Supabase.

1. Crea el proyecto en Supabase y, en **Connect**, copia la cadena de conexión **Session pooler** (IPv4, puerto 5432, `?sslmode=require`).
2. Ponla en `backend/.env` como `DATABASE_URL`.
3. Ejecuta `python -m app.cli init-db --owner-username ... --owner-password ...` una vez: crea las tablas y la dueña.
4. En el SQL Editor de Supabase ejecuta `supabase/hardening.sql` una vez: activa RLS y retira todos los permisos de `anon` y `authenticated` sobre las tablas y secuencias, de modo que los datos solo son accesibles a través de la API.
5. Configura `ENVIRONMENT=production`, `JWT_SECRET` (32+ caracteres), `AUTO_CREATE_TABLES=false` y `CORS_ORIGINS` con la URL real de la web.

El detalle paso a paso, incluido el despliegue y los respaldos, está en [`DEPLOY.md`](DEPLOY.md).

Nota: no hay migraciones automáticas (Alembic). Si el modelo cambia después de publicar, hay que aplicar los cambios de esquema a mano.

## Despliegue en producción

La guía completa está en [`DEPLOY.md`](DEPLOY.md): crear el proyecto en Supabase, inicializar las tablas con el CLI, aplicar `supabase/hardening.sql`, subir el repositorio a GitHub y desplegar la API (Docker) y la web (Node) en Render. Resumen de lo que ya queda preparado en el código:

- `backend/Dockerfile` y `.dockerignore`: imagen de la API escuchando en `$PORT`, con health check `/api/health`.
- Guarda en `backend/app/config.py`: con `ENVIRONMENT=production` se exige un `JWT_SECRET` de 32+ caracteres.
- Cabeceras de seguridad en API y web (`next.config.ts`), y `X-Powered-By` desactivado.

## Reglas de negocio implementadas

- **Saldo total** = suma de créditos pendientes menos abonos aplicados. Los abonos se aplican **FIFO** al crédito más antiguo; no hay cuotas ni intereses.
- **Venta a crédito:** toma el precio del catálogo al confirmar (los créditos ya registrados conservan su precio). Vencimiento propuesto según `default_due_days` (1–365), editable por venta.
- **Abono:** monto en COP, efectivo o transferencia, con referencia/nota opcional. No puede superar el saldo total.
- **Solo dueña:** ajustar crédito (hasta el saldo del crédito), anular crédito, revertir un abono completo (sin reversos parciales), cargar el saldo inicial (una sola vez por cliente) y administrar usuarios, productos y configuración.
- **Cajeros:** clientes, créditos y abonos.
- **Portal:** enlace de activación aleatorio de un solo uso, guardado solo como hash, vence en 72 h; regenerarlo invalida los anteriores. El cliente activa con su cédula y una contraseña de 8+ caracteres y desde ese momento consulta saldo, créditos, movimientos y cómo pagar. Si ya tenía portal, regenerar no le cambia la contraseña.
- **Idempotencia:** ventas, abonos, ajustes, anulaciones, reversos y saldo inicial llevan clave de idempotencia; reintentar con la misma clave no duplica el movimiento.
- **Sin conexión no se confirma nada en caja:** si falla la red, el borrador sigue en pantalla con la misma clave para reintentar.

## Alcance de esta etapa (MVP)

Incluido: lo anterior, más PWA instalable (manifest; aún sin service worker).

Fuera de esta etapa: pagos en línea con Wompi (el portal muestra un aviso de que no están disponibles), ventas de contado, inventario, contabilidad/DIAN, modo offline, reembolsos, multi-sucursal y roles adicionales.

## Pendientes conocidos

- **Wompi:** bloqueado hasta contar con RUT y cuenta bancaria de la tienda.
- **Producción:** falta crear las cuentas de Supabase, GitHub y Render y ejecutar [`DEPLOY.md`](DEPLOY.md). El límite de intentos de login vive en memoria (se reinicia al reiniciar la API y no se comparte entre varios procesos); con un solo servicio alcanza. El service worker de la PWA está pendiente.
- **Hardware:** portátil, escáner USB y aviso QR aún no se compran; no bloquean el uso.
