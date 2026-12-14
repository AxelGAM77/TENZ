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
│   │   ├── config.js          # URL del API + clave pública de Supabase
│   │   ├── shared.js          # API helper, carrito, UI común
│   │   ├── home.js, catalog.js, product.js, cart.js
│   │   ├── auth/              # Login, recuperación, Supabase client
│   │   └── shoes/
│   ├── index.html
│   ├── login.html
│   ├── Registro.html
│   ├── Restablecer.html
│   ├── Solicitud.html
│   ├── catalog.html
│   ├── product.html
│   ├── cart.html
│   ├── favicon.svg
│   └── vercel.json            # rewrites de rutas limpias y "/"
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
4. **Build Command:** vacío. **Output Directory:** vacío (sirve la raíz).
5. No requiere variables de entorno: la configuración pública vive en `frontend/js/config.js`.
6. Deploy. La tienda queda en `https://tenz-app.vercel.app`.

`frontend/vercel.json` conserva las rutas del servidor anterior:

- `/` → redirige a `login.html` (igual que antes).
- `/login`, `/catalog`, `/product`, `/cart` → rewrite a su `.html`.

### Si cambias de dominio

1. Edita `frontend/js/config.js` → `apiUrl`.
2. Actualiza `CORS_ORIGINS` en TENZ-API y redeploy.
3. Añade el dominio del frontend en Supabase → Authentication → URL Configuration.

`config.js` detecta automáticamente:

- `localhost`, `127.0.0.1`, `*.local` y `file://` → API en `http://localhost:3000`.
- IP privada (`192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`) → API en esa misma IP, puerto 3000 (útil para probar desde el celular).
- Cualquier otro dominio → `https://tenz-api.vercel.app`.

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
4. Si abres la tienda desde un dominio desplegado, `config.js` usa `https://tenz-api.vercel.app`; si ese backend aún no existe, el catálogo fallará igual.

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
