# Changelog — SAAC

Todos los cambios notables de **SAAC (Software de Administración de Adolescentes y Campamentos)** se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [1.0.0] — "Campamento Base" (2026-12)

Primera versión oficial de producción para **Iglesia Cristiana Evangélica Río de Vida · Río II**.

### Agregado
- **Core multi-campamento y RBAC**:
  - Gestión de eventos/campamentos (`EventModel`) con fechas, predio, tarifas, ministerio asociado (`es_general_iglesia`, `ministerio_id`, `ministerio_nombre`), ubicación/coordenadas, mensaje de WhatsApp, archivo histórico y eliminación protegida.
  - 6 roles operativos por evento (`Admin`, `Tesorero`, `Profe`, `Cocina`, `Medico`, `EncargadoPieza`) con excepción local controlada para `administrador@saac`.
  - Gestión de equipo e invitaciones con selector custom `RolePickerField`, verificación previa de email contra SAMI (`GET /api/v1/integracion/saac/usuarios/verificar`) e invitaciones exclusivas de Administradores para colaboradores externos (`/invitacion-externa/:token`).
- **Personas, Campamentistas y Ficha Unificada**:
  - Separación de `apellido` y `nombre` (con heurística para apellidos compuestos en español y sincronización automática de `nombre_completo` para reportes/PDFs).
  - Edición completa de datos personales incluyendo `DNI` normalizado y validación de duplicados entre personas distintas.
  - Pantalla completa de **Ficha del Campamentista** con pestañas (`Datos y Logística`, `Salud y Contacto`, `Cuenta y Financiación`) y diferenciación explícita entre contacto personal y tutor/emergencia en la cabecera.
  - Búsqueda inteligente insensible a acentos, filtros combinables, vista compacta/tarjetas y paginación.
- **Finanzas, Planes de Cuotas y Comprobantes**:
  - Subsecciones en 4 pestañas: `Resumen`, `Cuentas Corrientes`, `Planes de Cuotas` y `Egresos y Gastos`.
  - Plantillas de planes de cuotas configurables por campamento y planes personalizados por participante (**sin asignación automática de plan general por defecto**).
  - Registro de pagos, ventas/crédito, ofrendas y egresos con aviso inmediato de pago parcial o excedente.
  - Recibo / Ticket digital no fiscal en PDF (A4/A5 y Ticket 80mm) con logo institucional y texto listo para WhatsApp.
- **Salud y Cocina**:
  - Fichas médicas (`MedicalRecordModel`), alertas alimenticias y menús especiales con filtros por rol/restricción y paginación.
- **Grupos y Logística**:
  - Gestión escalable de `EQUIPO_COMPETICION`, `HABITACION`, `DEVOCIONAL` y `CUADRANTE_SERVICIO` con vista compacta/expandida, búsqueda, filtros y asignación masiva.
- **Transporte Multi-Vehículo**:
  - Modelos `TransportVehicleModel` y `TransportVehiclePassengerModel` (`COLECTIVO`, `TRAFIC`, `COMBI`, `AUTO`, `OTRO`) con responsable/teléfono, tramos `IDA`/`VUELTA`/`AMBOS`, validación estricta de cupo y unicidad por tramo.
  - Migración/bootstrap automático desde datos históricos de colectivo (`transport_logistics` / `enrollments`).
  - Exportación de lista por vehículo en **PDF** y **Excel (.xlsx)** y pase de lista con UI optimista.
- **Reportes y Exportaciones**:
  - 3 subsecciones: `Reportes y Estadísticas` (KPIs financieros y demográficos), `Saldos Pendientes` y `Planilla del Seguro` (PDF/Excel Seguro, Colectivo, Equipos color y Finanzas resumido).
- **Integración Ecosistema SAMI ↔ SAAC**:
  - Proxy servidor-a-servidor autenticado con `ECOSISTEMA_API_KEY` (sin exponer la clave en el frontend).
  - Importación desde SAMI con filtros dinámicos (edad, sexo, estado eclesiástico, ministerio, célula, DNI y disponibilidad).
  - Sincronización bidireccional no destructiva (`sami_persona_id` persistido en `persons`, matching en cascada, `timeout=60.0s`).
  - Registro post-campamento de participaciones en SAMI.
  - Inicio de sesión único (SSO) desde SAMI mediante ticket de un solo uso (`/auth/sso`).
- **UX/UI Mobile-First, Temas y Offline-First**:
  - 6 paletas institucionales de Iglesia Río de Vida con **`Verde Salvia`** (`/brand/rdv-verde-salvia.webp`) como tema y logo por defecto en Login, `AppSplashScreen`, Header, Sidebar e Inicio.
  - `SwipeableTabPager` 1:1, `UnifiedSideMenu` (drawer derecho), `PullToRefresh`, `useEdgeSwipeDrawer`, `.ios-header-safe`, `.ios-date-input`, `tabular-nums`, 100% Lucide React y soporte offline con IndexedDB (Dexie.js).
  - Versionado centralizado (`SAAC_VERSION = "1.0.0"`, `SAAC_CODENAME = "Campamento Base"`) en frontend, FastAPI (`/health` y OpenAPI), pestaña `Sistema` y pie de `Configuración`.
