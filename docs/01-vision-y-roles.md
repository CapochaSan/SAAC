# 01 - Visión, Ciclo de Vida y Matriz de Roles (SAAC `v1.0.0`)

## 1. Visión del Producto
**SAAC** (*Software de Administración de Adolescentes y Campamentos*) centraliza la operación logística, financiera, sanitaria y pastoral de los campamentos y retiros de **Iglesia Cristiana Evangélica Río de Vida · Río II**, operando con o sin señal de internet en el predio (**PWA Offline-First**).

---

## 2. Ciclo de Vida de un Campamento

```mermaid
flowchart LR
    C["1. Creación y Config."] --> I["2. Inscripción e Importación (Excel / SAMI)"]
    I --> O["3. Cobros, Cuotas Opcionales y Logística"]
    O --> E["4. Operación en Predio (Offline, Salud, Pase de Lista)"]
    E --> R["5. Reportes, Seguro y Cierre"]
    R --> S["6. Participaciones a SAMI y Archivo Histórico"]
```

1. **Creación y Configuración (`EventSettingsPage`):** nombre, año, fechas, predio, ubicación/coordenadas, ministerio asociado (`es_general_iglesia`, `ministerio_id`, `ministerio_nombre`), tarifas por rol y mensaje plantilla de WhatsApp.
2. **Inscripción e Importación:** alta manual, webhook Google Forms, importación Excel o **Importar desde SAMI** con filtros dinámicos.
3. **Cobros y Logística:** planes de cuotas opcionales por persona (sin asignación automática), recibos PDF/WhatsApp, grupos (equipos, habitaciones, devocionales, servicio) y vehículos de transporte.
4. **Operación en Predio:** PWA instalable con IndexedDB (Dexie.js), pase de lista por vehículo con UI optimista, alertas alimentarias y contacto rápido con tutores.
5. **Reportes y Seguro:** estadísticas demográficas/financieras, saldos pendientes y exportación PDF/Excel para seguro y transporte.
6. **Cierre y Archivo:** registro idempotente de participaciones confirmadas hacia **SAMI** y archivo histórico consultable.

---

## 3. Matriz de Roles (RBAC por Evento)

Los permisos se asignan por campamento mediante `UserEventRoleModel` (`user_event_roles`), permitiendo que una misma persona tenga roles distintos en distintos eventos.

| Rol | Gestión Evento y Equipo | Campamentistas y Ficha | Finanzas y Recibos | Salud y Cocina | Grupos y Transporte | Reportes / Seguro | Sincronización SAMI |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`Admin`** | **Completo** (incl. invitar externos, archivar/eliminar) | Ver / crear / editar (incl. DNI) | **Completo** | Ver / editar | **Completo** | **Completo** | **Sí** |
| **`Tesorero`** | Lectura | Lectura básica | **Completo** (cobros, cuotas, egresos, recibos) | Lectura limitada | Lectura | Financieros / Saldos | No |
| **`Profe`** | Lectura | Ver / editar acampantes | Lectura de estado | Lectura básica | Asignación / pase de lista | Equipos / Colectivo | No |
| **`Cocina`** | Lectura | Lista básica | No | **Alertas alimentarias y menús** | Lectura básica | No | No |
| **`Medico`** | Lectura | Lista y contacto emergencia | No | **Completo** (fichas médicas) | Lectura básica | Seguro / Salud | No |
| **`EncargadoPieza`** | Lectura | Lista básica | No | Lectura básica | Habitaciones asignadas | No | No |

### Excepción Local Controlada (`administrador@saac`)
Para mantenimiento técnico y arranque local sin depender de un correo externo, la validación de esquema admite la dirección especial **`administrador@saac`** (gestionada mediante validador custom en `app/schemas/event.py`).

---

## 4. Gestión de Equipo e Invitaciones Externas
- **Selector custom `RolePickerField`:** reemplaza el `<select>` nativo para mejorar legibilidad y accesibilidad móvil.
- **Verificación previa contra SAMI:** antes de invitar a un colaborador por email, SAAC consulta servidor-a-servidor `GET /api/v1/integracion/saac/usuarios/verificar?email=...` en SAMI para detectar si ya forma parte de la iglesia.
- **Colaboradores externos (`ExternalInviteModel`):** exclusivo para **Administradores**. Permite emitir un enlace único `/invitacion-externa/:token` (con identidad **`Verde Salvia`**) para colaboradores ajenos a la iglesia (ej. cocineros invitados o choferes), sin exigir cuenta previa en SAMI y marcando `UserModel.is_external = true`.
