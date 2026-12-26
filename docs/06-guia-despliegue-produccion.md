# 06 - Guía de Despliegue en Producción (SAAC `v1.0.0`)

> **Arquitectura de producción:**  
> - **Base de datos PostgreSQL:** Supabase  
> - **Backend FastAPI:** Render (Python Web Service)  
> - **Frontend React PWA:** Vercel (`frontend/vercel.json`)

---

## 1. Base de Datos en Supabase
1. Crear un proyecto PostgreSQL separado del de **SAMI** (ej. `saac-riodevida`).
2. Copiar la cadena de conexión compatible con `asyncpg`:
   ```text
   postgresql+asyncpg://postgres.[REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres
   ```
3. Al iniciar FastAPI, `lifespan` ejecuta `Base.metadata.create_all` y `_ensure_schema_columns` de forma idempotente (creación segura de tablas nuevas y columnas faltantes sin pérdida de datos).

---

## 2. Backend (`./SAAC`) en Render
- **Build Command:**
  ```bash
  pip install -e .
  ```
- **Start Command:**
  ```bash
  uvicorn app.main:app --host 0.0.0.0 --port $PORT
  ```
- **Health Check Path:** `/health` (debe responder `{"status":"ok","app":"SAAC API","version":"1.0.0",...}`).

### Variables de Entorno en Render
| Variable | Descripción |
| :--- | :--- |
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | Cadena `postgresql+asyncpg://...` de Supabase |
| `SECRET_KEY` | Secreto aleatorio largo (`>= 32` caracteres) para JWT |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `10080` (7 días) |
| `SAMI_API_URL` | URL base del backend de **SAMI** en producción |
| `ECOSISTEMA_API_KEY` | Secreto S2S idéntico al configurado en **SAMI** |
| `GOOGLE_CLIENT_ID` | Client ID OAuth 2.0 (mismo configurado en Vercel) |
| `BREVO_API_KEY` | API key de Brevo HTTPS (recomendado en Render Free por bloqueo SMTP) |
| `SMTP_FROM_EMAIL` / `SMTP_FROM_NAME` | Remitente verificado (`SAAC Campamentos`) |
| `CORS_ORIGINS` | URL del frontend Vercel (ej. `https://saac-gules.vercel.app`) |

---

## 3. Frontend (`./SAAC/frontend`) en Vercel
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing:** gestionado por `frontend/vercel.json` (rewrites a `index.html` para rutas directas como `/events/:id/campers/:cid`, `/auth/sso` y `/invitacion-externa/:token`).
- **Variables de entorno en Vercel:**
  - `VITE_API_BASE_URL`: `https://TU-SAAC-API.onrender.com/api/v1`
  - `VITE_GOOGLE_CLIENT_ID`: Client ID de Google Cloud Console

---

## 4. Respaldos y Operación
- Activar respaldos diarios automáticos en Supabase antes y durante cada campamento.
- Exportar preventivamente `Seguro Excel` y `Planilla Colectivo PDF` en la previa del viaje.
- Nunca compartir ni commitear `.env`, `SECRET_KEY` ni `ECOSISTEMA_API_KEY`.
- Verificar tras cada deploy: `GET /health`, login (correo/Google/SSO desde SAMI) y `Configuración → Integración SAMI`.
