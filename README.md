# TENZ

Tienda de tenis con **frontend estático** y **API Express**, desplegables como dos proyectos independientes de Vercel desde este mismo repositorio.

```
TENZ-APP (Vercel, estático)          TENZ-API (Vercel, Express)
frontend/                            backend/
   ├── index.html                       ├── app.js  (exporta la app)
   ├── login.html                       ├── auth.js (identidad sin estado)
   ├── catalog.html                     ├── db.js
   ├── product.html                     ├── supabase.js
   ├── cart.html                        ├── routes/products.js
   ├── css/                             ├── scripts/ (seed y Storage)
   ├── Imagenes/                        ├── models.json
   └── js/                              └── package.json
       ├── config.js  ── API_URL ──►
       ├── shared.js
       ├── auth/ (Supabase Auth)
       └── shoes/
                 │
                 └──► Supabase (PostgreSQL + Auth + Storage)
```

- **Sesión:** el navegador usa Supabase Auth y envía `Authorization: Bearer <access_token>`.
- **Invitados:** un `guest_token` en `localStorage` viaja en `X-Guest-Token` y da continuidad al carrito.
- **Cuenta demo:** token HMAC firmado por el API (`AUTH_SECRET`), sin memoria ni cookies.
- **CORS:** lista blanca explícita; no se usan cookies entre dominios.

## Estructura

```
TENZ/
├── frontend/
│   ├── Imagenes/
│   ├── css/
│   ├── js/
│   │   ├── env.js             # variables de entorno (lo genera el build)
│   │   ├── config.js          # resuelve API URL + clave pública
│   │   ├── shared.js          # API helper, carrito, UI común
│   │   ├── home.js, catalog.js, product.js, cart.js
│   │   ├── auth/              # Login, recuperación, Supabase client
│   │   └── shoes/
│   ├── scripts/
│   │   └── build-config.mjs   # genera js/env.js desde variables de entorno
│   ├── index.html
│   ├── login.html
│   ├── Registro.html
│   ├── Restablecer.html
│   ├── Solicitud.html
│   ├── catalog.html
│   ├── product.html
│   ├── cart.html
│   ├── favicon.svg
│   ├── .env.example           # variables del frontend para local
│   └── vercel.json            # build + rewrites de rutas limpias y "/"
├── backend/
│   ├── routes/
│   ├── scripts/               # seed-catalog, upload-media, sync-storage
│   ├── app.js                 # Express exportado para Vercel
│   ├── auth.js                # tokens Supabase + cuenta demo
│   ├── db.js
│   ├── supabase.js
│   ├── utils.js
│   ├── models.json
│   ├── package.json
│   └── .env.example
├── docs/
├── scripts/
│   └── static-server.py # servidor estático de desarrollo (sin caché)
├── dev.sh               # arranque local (API + tienda)
├── .gitignore
└── README.md
```

## Requisitos

- Node.js 20+ (el proyecto fija `22.x` para Vercel).
- Proyecto de Supabase con PostgreSQL, Auth y Storage.
- Dos proyectos de Vercel apuntando al mismo repositorio.

## Desarrollo local

### Arranque en un solo paso

```bash
./dev.sh                  # API :3000 + tienda :8080
WEB_PORT=8090 ./dev.sh    # si el 8080 está ocupado
```

El script libera los puertos si quedaron procesos viejos, instala dependencias la primera vez y cierra ambos servicios con Ctrl+C. Sirve **solo** `frontend/`, nunca la raíz del repo.

| Servicio | URL |
|---|---|
| Tienda | http://localhost:8080/login.html |
| API | http://localhost:3000/api/health |

### Manual (dos terminales)

Terminal 1 — API:

```bash
cd backend
npm install
cp .env.example .env     # completa las credenciales
npm start                # http://localhost:3000
```

Terminal 2 — tienda:

```bash
cd frontend
python3 -m http.server 8080
# abre http://localhost:8080/login.html
```

> No sirvas la raíz del repositorio (`python3 -m http.server` desde `TENZ/`): expondría `backend/.env`. Si ves `Address already in use`, ya hay un servidor corriendo en ese puerto: ciérralo o usa `./dev.sh`, que lo libera.

Si arrancas la tienda a mano, genera la configuración una vez:

```bash
cd frontend
node scripts/build-config.mjs --local        # valores vacíos → API en :3000
node scripts/build-config.mjs --env-file .env  # o desde frontend/.env
```

`backend/.env` (no se versiona):

| Variable | Obligatoria | Uso |
|---|---|---|
| `CONNECTION_URI` | Sí | Cadena PostgreSQL de Supabase (transaction pooler, puerto 6543) |
| `SUPABASE_URL` | Sí | URL del proyecto (se deduce de `CONNECTION_URI` si falta) |
| `SUPABASE_PUBLISHABLE_KEY` | Sí | Validar tokens de Supabase Auth (pública) |
| `SUPABASE_SECRET_KEY` | Scripts | Storage / tareas administrativas. **Solo backend** |
| `AUTH_SECRET` | Cuenta demo | Firma HMAC de `demo@tenz.mx` (`openssl rand -hex 32`) |
| `CORS_ORIGINS` | Producción | Orígenes permitidos, separados por coma |
| `CORS_ORIGINS_REGEX` | No | Previews de Vercel |
| `PG_POOL_MAX` | No | `2` en Vercel; por defecto 5 con pooler |

En `localhost` el frontend apunta a `http://localhost:3000` automáticamente. El backend permite cualquier puerto local sin configuración extra.

## Configuración de Vercel

### TENZ-API (`backend/`)

1. **Add New Project** → importa este repositorio.
2. **Root Directory:** `backend`.
3. **Framework Preset:** Other (Vercel detecta Express y exporta una sola función).
4. **Build Command / Output Directory:** vacíos.
5. **Environment Variables** (Production y Preview):
   - `CONNECTION_URI`
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (opcional, solo si usarás scripts de Storage)
   - `AUTH_SECRET`
   - `CORS_ORIGINS=https://tenz-app.vercel.app`
   - `PG_POOL_MAX=2`
   - Opcional: `CORS_ORIGINS_REGEX=^https://tenz-app-[a-z0-9-]+\.vercel\.app$`
6. Deploy. La API queda en `https://tenz-api.vercel.app`.
7. Comprueba `https://tenz-api.vercel.app/api/health`.

> No se requiere `vercel.json` en el backend: al exportar `app` desde `app.js`, Vercel aplica detección cero-configuración de Express.

### TENZ-APP (`frontend/`)

1. **Add New Project** → mismo repositorio.
2. **Root Directory:** `frontend`.
3. **Framework Preset:** Other.
4. **Build Command:** `node scripts/build-config.mjs` (ya definido en `frontend/vercel.json`).
   **Output Directory:** déjalo vacío: el preset "Other" sirve la raíz del proyecto.
5. **Environment Variables** (Production y Preview):
   - `TENZ_API_URL=https://tenz-api.vercel.app`
   - `TENZ_SUPABASE_URL=https://<proyecto>.supabase.co`
   - `TENZ_SUPABASE_KEY=sb_publishable_...` (clave **pública**)
6. Deploy. La tienda queda en `https://tenz-app.vercel.app`.

Durante el build, `scripts/build-config.mjs` genera `js/env.js` con esas variables. Si alguna falta:

| Variable ausente | Resultado |
|---|---|
| `TENZ_API_URL` | En Vercel cae a `https://tenz-api.vercel.app`; en local usa el puerto 3000 |
| `TENZ_SUPABASE_*` | Se usan los valores públicos por defecto de `js/config.js` |
| Clave con `sb_secret_` | **El build falla** (evita exponer la clave secreta) |

`frontend/vercel.json` conserva las rutas del servidor anterior:

- `/` → redirige a `login.html` (igual que antes).
- `/login`, `/catalog`, `/product`, `/cart` → rewrite a su `.html`.

### Si cambias de dominio

1. Cambia `TENZ_API_URL` en TENZ-APP (Vercel) y redeploy.
2. Actualiza `CORS_ORIGINS` en TENZ-API y redeploy.
3. Añade el dominio del frontend en Supabase → Authentication → URL Configuration.

`frontend/js/config.js` resuelve la URL del API en este orden:

1. `window.TENZ_ENV.apiUrl` (generado en el build de Vercel).
2. Si la página se sirve por HTTP o `file://` (desarrollo): `http://<mismo-host>:3000`.
   Funciona con `localhost`, `0.0.0.0`, Live Server, una IP de la red local o el celular.
3. Si no hay variable y la página es HTTPS: `https://tenz-api.vercel.app`.

Para usar variables también en local:

```bash
cd frontend
cp .env.example .env        # ajusta TENZ_API_URL si tu API usa otro puerto
./dev.sh                    # detecta frontend/.env y regenera js/env.js
```

`js/env.js` está versionado con valores vacíos (modo local) y Vercel lo reescribe en cada build.

## Supabase

- **Authentication → URL Configuration**
  - Site URL: `https://tenz-app.vercel.app`
  - Redirect URLs: `https://tenz-app.vercel.app/**`, `http://localhost:8080/**` (y tu dominio de preview si aplica).
- **RLS:** verificado en las 15 tablas de `public`. Carritos y pedidos están limitados a `auth.uid()`; el catálogo es lectura pública. El backend usa conexión directa a PostgreSQL y aplica su propia autorización.
- **Storage:** bucket público `tenz-media` (configurable con `SUPABASE_STORAGE_BUCKET`).
- No hay migraciones nuevas: el carrito ya se guardaba en `public.carts` con `guest_token`.

## API

Base: `https://tenz-api.vercel.app/api`

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | `/products` | — | Catálogo (`q`, `category`, `badge`, `size`, `minPrice`, `maxPrice`, `inStock`, `featured`, `sort`, `limit`, `compact`/`full`) |
| GET | `/products/:id` | — | Detalle |
| GET | `/products/:id/images` | — | Imágenes |
| GET | `/products/:id/related` | — | Relacionados (`?limit=`) |
| GET | `/products/:id/art.svg` | — | Arte SVG (`?view=lateral\|top\|heel`) |
| GET | `/meta` | — | Categorías, tallas, badges, precios, estados y ajustes |
| GET | `/cart` | Invitado / usuario | Carrito |
| POST | `/cart` | Invitado / usuario | Agregar artículo |
| PATCH | `/cart/:itemId` | Invitado / usuario | Cambiar cantidad |
| PUT | `/cart/:itemId` | Invitado / usuario | Reemplazar cantidad (idempotente) |
| DELETE | `/cart/:itemId` | Invitado / usuario | Quitar artículo |
| POST | `/auth/register` | — | Registro vía Supabase Auth |
| POST | `/auth/login` | — | Login Supabase o cuenta demo |
| POST | `/auth/logout` | — | No-op (el cliente borra su token) |
| GET | `/auth/me` | Opcional | Usuario actual (`null` si no hay token) |
| GET | `/orders` | Usuario | Pedidos propios |
| POST | `/orders` | Invitado / usuario | Crear pedido |
| GET | `/health` | — | Estado, productos y configuración de auth |

Cabeceras:

- `Authorization: Bearer <access_token>` — token de Supabase Auth o token demo.
- `X-Guest-Token: <uuid>` — identidad estable del invitado (la genera el frontend).
- Las URLs de imágenes del backend pueden ser relativas (`/api/...`); el frontend las prefija con `apiUrl`.

La cuenta demo es `demo@tenz.mx` / `tenz1234` (requiere `AUTH_SECRET`).

## Scripts de mantenimiento

Desde `backend/`:

| Comando | Descripción |
|---|---|
| `npm run seed` | Carga el catálogo de `models.json` |
| `npm run upload-media` | Sube imágenes a Supabase Storage |
| `npm run sync-media` | Sincroniza Storage y registra rutas |

## Seguridad

- `.env` no está versionado; la secret key nunca llega al navegador.
- `frontend/js/config.js` solo contiene la URL del API y la clave **publishable** de Supabase (pública por diseño). La protección real es RLS.
- CORS sin `*`: solo dominios de la lista blanca; las peticiones usan tokens, no cookies.
- El backend valida cada access token contra Supabase Auth y no guarda sesiones en memoria.
- Errores 5xx no exponen detalles internos.
- Limitación: no hay rate limiting propio en el API (Supabase Auth sí limita intentos de autenticación).

## Pruebas realizadas

| Área | Resultado |
|---|---|
| Express exportado sin `listen` | `module.exports` = función; arranque local solo con `node app.js` |
| `/api/health` | 200 · 9 productos · `auth:true`, `demoAuth:true` |
| CORS permitido / localhost / ajeno | ACAO correcto · ACAO correcto · sin ACAO |
| Preflight `OPTIONS` | 204 con métodos y cabeceras |
| Catálogo, meta, producto y SVG | 200 |
| Carrito invitado (GET/POST/PATCH/DELETE) | Alta, cambio de cantidad y borrado correctos |
| Login demo + `/auth/me` + `/orders` | Token válido entre reinicios; pedidos del demo |
| Token inválido / sin sesión | `/me` → `null`; `/orders` → 401 |
| Login real inexistente | 401 con Supabase Auth |
| Backend no sirve HTML/CSS | `/` y `/css/...` → 404 |
| Recursos del frontend | Todos los `src`/`href` locales existen |
| Sintaxis JS | `node --check` sin errores en frontend y backend |

## Solución de problemas

**«No pudimos cargar el catálogo»**

1. Comprueba que el API esté corriendo: `curl http://localhost:3000/api/health` debe devolver `{"ok":true,...}`.
   Si no responde, arráncalo con `./dev.sh` o `cd backend && npm start`.
   Si cierras esa terminal o pulsas Ctrl+C, el API se apaga y el catálogo deja de cargar.
2. En local, el mensaje del catálogo muestra el error exacto y la URL del API que está usando.
3. Abre la consola del navegador: `shared.js` registra la URL exacta cuando falla la conexión o el CORS.
4. Si la página se sirve por HTTP (localhost, `0.0.0.0`, IP de red local) y no hay `TENZ_API_URL`, el API se toma del mismo host en el puerto 3000. Si usas otro puerto, crea `frontend/.env` con `TENZ_API_URL` y ejecuta `./dev.sh`.
5. En Vercel, revisa `TENZ_API_URL` en TENZ-APP: si falta, se usa `https://tenz-api.vercel.app`.

**El botón «Entrar» no hace nada**

- Debe llevar a `/login.html`. En Vercel, `/` redirige a `login.html`; en local, abre `/login.html` directamente.
- Si abres los HTML con `file://`, los enlaces absolutos (`/login.html`, `/css/...`) no funcionan. Sirve siempre el frontend por HTTP.

**El registro/login con Supabase no funciona**

- La librería `supabase-js` se carga desde jsDelivr; si tu red la bloquea, revisa la consola. La cuenta demo (`demo@tenz.mx` / `tenz1234`) no depende de esa librería para iniciar sesión, solo del API.
- Verifica que `supabaseUrl` y `supabaseKey` en `frontend/js/config.js` correspondan al proyecto.

**El carrito se vacía al recargar**

- El navegador debe permitir `localStorage` (modo normal, no incógnito con bloqueo estricto). El identificador vive en la clave `tenz-guest-token`.

## Limitaciones y notas

- Las funciones de Vercel son efímeras: no se guarda estado en memoria (por diseño).
- Cada petición autenticada valida el token con Supabase; añade latencia de red. Se puede optimizar con verificación local de JWT, pero requeriría otra dependencia o código criptográfico adicional.
- El pool de PostgreSQL se crea por instancia; con el transaction pooler y `PG_POOL_MAX=2` es suficiente.
- Los carritos de invitados que nunca compran permanecen en la base; conviene una limpieza periódica (no incluida).
- Los previews de Vercel del frontend requieren `CORS_ORIGINS_REGEX` o añadir el dominio manualmente.
