# 04 - UX Mobile-First, Temas y Modo Offline (SAAC `v1.0.0`)

## 1. Filosofía Visual y Accesibilidad (+30 años)
- **Estética utilitaria sobria:** bordes `1px` (`border-[var(--border)]`), cero sombras pesadas ni gradientes decorativos, 100% íconos **Lucide React** (`strokeWidth={1.75}`), cero emojis mezclados.
- **Cifras alineadas:** `tabular-nums` obligatorio en montos ARS, porcentajes, DNIs, edades, cupos (`40 / 45`), fechas y contadores.
- **Ergonomía táctil:** textos principales `>= 15px`, botones e inputs `min-h-[44px]`, cero overflow horizontal en `375px` y `390px`.

---

## 2. Sistema de 6 Temas Institucionales (`src/lib/themes.ts`)

| ID | Nombre | Modo | Logo (`public/brand/`) | `theme-color` |
| :--- | :--- | :---: | :--- | :---: |
| **`verde-salvia`** *(default)* | **Verde Salvia** | Claro | `rdv-verde-salvia.webp` | `#F2F6F3` |
| `crema-bosque` | Crema & Bosque | Claro | `rdv-crema-bosque.webp` | `#FAF8F5` |
| `tierra-arena` | Tierra & Arena | Claro | `rdv-tierra-arena.webp` | `#FBF6F0` |
| `bosque-nocturno` | Bosque Nocturno | Oscuro | `rdv-bosque-nocturno.webp` | `#101B16` |
| `mono-claro` | Monocromático Claro | Claro | `rdv-mono-oscuro.webp` (alto contraste) | `#FFFFFF` |
| `mono-oscuro` | Monocromático Oscuro | Oscuro | `rdv-mono-claro.webp` (alto contraste) | `#111113` |

- El tema y logo por defecto es **`Verde Salvia`** en Login, `/invitacion-externa/:token`, `AppSplashScreen`, Header, Sidebar e Inicio.
- Al cambiar de tema en `Configuración → Apariencia` o en `UnifiedSideMenu`, se actualiza `data-theme`, la clase `dark`, el logo activo y `<meta name="theme-color">`.

---

## 3. Componentes Mobile Reutilizables (`src/components/mobile/`)
- **`SwipeableTabPager`:** arrastre lateral 1:1 con `scroll-snap-type: x mandatory`, sincronizado con la barra de pestañas e indicador animado.
- **`UnifiedSideMenu` + `useEdgeSwipeDrawer`:** drawer lateral derecho idéntico al de SAMI, activable tocando el menú o deslizando desde el borde derecho.
- **`PullToRefresh`:** gesto de tirón hacia abajo en `scrollTop === 0` para recargar datos activos.
- **`AppSplashScreen`:** pantalla editorial de arranque con los swatches reales del tema activo (`Verde Salvia` por defecto).
- **Optimistic UI:** en **Transporte → Pase de Lista**, el cambio `Subió` / `No subió` se refleja al instante mientras persiste en segundo plano.

---

## 4. Compatibilidad iOS Safari / PWA
- `index.html` declara `viewport-fit=cover`, `apple-mobile-web-app-capable="yes"` y `theme-color="#F2F6F3"`.
- **`.ios-header-safe`:** header anclado en `top-0` absorbiendo `env(safe-area-inset-top)` como `padding-top` interno (evita transparencias detrás de Dynamic Island / notch).
- **`.ios-date-input`:** normaliza altura y centrado vertical de `input[type="date"]` en Safari iOS.
- **Footer y Bottom Bar:** márgenes seguros `pb-[calc(88px+env(safe-area-inset-bottom))]` para evitar contenido tapado.

---

## 5. Arquitectura Offline-First (IndexedDB / Dexie.js)
SAAC usa **`src/lib/db.ts`** (Dexie.js) junto a TanStack Query y `useOfflineSync`:
- Almacenamiento local de lecturas clave del campamento activo (`lastSyncedAt`).
- Cola de mutaciones pendientes (`pendingMutationsCount`) cuando no hay señal en el predio.
- Sincronización automática al reconectar (`online` event) y opción manual de **Modo Offline Campamento** en la interfaz.
