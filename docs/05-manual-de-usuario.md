# 05 - Manual de Usuario (SAAC `v1.0.0 · "Campamento Base"`)

Guía operativa clara para administradores, tesoreros, profes, salud, cocina y encargados de habitación en **Iglesia Cristiana Evangélica Río de Vida · Río II**.

---

## 1. Ingreso y Navegación
- Podés ingresar con **correo y contraseña**, **Google** o desde **SAMI** tocando *"Abrir SAAC (Campamentos)"* (SSO automático sin repetir clave).
- En **celular**, la barra inferior da acceso rápido a las secciones principales; también podés abrir el **menú lateral derecho** deslizando desde el borde derecho o tocar el ícono superior.
- Cambiá entre las 6 paletas visuales en **Configuración → Apariencia** (por defecto: **`Verde Salvia`**). En la pestaña **Sistema** y al pie de Configuración se muestra la versión activa (`SAAC v1.0.0 · "Campamento Base"`).

---

## 2. Campamentistas y Ficha Unificada
- **Buscador inteligente:** insensible a tildes y mayúsculas por apellido, nombre, DNI o teléfono.
- **Filtros combinables y paginación:** filtrá por rol, asistencia, estado de pago, sexo, edad, DNI y ficha médica. Alterná entre vista compacta y tarjetas.
- **Importar desde SAMI:** filtrá candidatos por edad, sexo, estado eclesiástico, ministerio, célula y disponibilidad; elegí el rol/tarifa (`Acampante` / `Profe`) e importá los seleccionados sin duplicar ni pisar pagos.
- **Sincronizar con SAMI:** vinculá coincidencias existentes para completar DNI/datos faltantes o creá visitantes nuevos, y marcá si querés registrar también su **participación en este campamento**.
- **Ficha completa del campamentista (`/events/:eventId/campers/:id`):**
  - En la cabecera se distingue explícitamente el **teléfono personal** del **contacto de Tutor / Emergencia** (nunca se confunden).
  - **`Editar datos`:** permite corregir apellido, nombre, **DNI** (con validación anti-duplicados), fecha de nacimiento, domicilio, teléfono y tutor.
  - Tres pestañas: **Datos y Logística**, **Salud y Contacto**, **Cuenta y Financiación**.

---

## 3. Finanzas, Cuotas Opcionales y Comprobantes
Organizado en 4 pestañas:
1. **Resumen:** KPIs principales (`Ingresos`, `Egresos`, `Balance Neto`, efectivo, transferencias, ventas, ofrendas) y estado de cuotas.
2. **Cuentas Corrientes:** buscador y acceso directo a la cuenta de cada participante.
3. **Planes de Cuotas:** creá múltiples plantillas estándar (ej. *Contado*, *3 cuotas*, *6 cuotas*). **Ningún acampante recibe un plan por defecto**: se asigna de forma explícita o se deja `Sin plan de cuotas` para pagos libres.
4. **Egresos y Gastos:** carga y seguimiento paginado de gastos del campamento.

- **Aviso de pago parcial / excedente:** al imputar un cobro a una cuota por un monto menor o mayor al saldo pendiente, el modal muestra inmediatamente cuánto restará o cuánto excede.
- **Comprobante / Ticket Digital:** en cada pago podés descargar el recibo interno no fiscal en **PDF (A4/A5 o Ticket 80mm)** o **copiar el resumen listo para WhatsApp**.

---

## 4. Salud y Cocina
- Tarjeta fija superior de **Alertas Alimenticias y Menús Especiales** (celíacos, diabéticos, alergias, medicación).
- Buscador en vivo, filtro rápido por rol y por restricciones/condiciones médicas, con paginación configurable (`12 / 24 / 48 / 96`).

---

## 5. Grupos (`Equipos`, `Habitaciones`, `Devocionales`, `Servicio`)
- Alterná entre vista **Compacta** (resumen `9 / 11 lugares`, barra de ocupación, regla `Solo F / Solo M / Mixto`, vista previa de nombres y botón **Gestionar**) y **Expandida**.
- En la columna **Sin asignar**, usá paginación y selección múltiple para asignar masivamente a un grupo destino.

---

## 6. Transporte Multi-Vehículo
Organizado en 3 pestañas: **Resumen / Vehículos**, **Asignación de Pasajeros** y **Pase de Lista**.
- Creá múltiples vehículos (`Colectivo`, `Trafic`, `Combi`, `Auto`, `Otro`) indicando capacidad, tramo (`IDA` / `VUELTA` / `AMBOS`) y **responsable** con teléfono/WhatsApp.
- Un acampante solo puede estar en **un vehículo por tramo** y el sistema impide superar la capacidad.
- En cada vehículo podés descargar la lista en **PDF** o **Excel (.xlsx)**.
- En **Pase de Lista**, al marcar **`Subió` / `No subió`**, la UI responde de forma inmediata (optimista).

---

## 7. Reportes y Exportaciones
- **Reportes y Estadísticas:** gráficos financieros, promedio de edad, Hombres vs. Mujeres, franjas etarias/niños y distribución por rol.
- **Saldos Pendientes:** buscador, filtros y paginación exportable a Excel/PDF.
- **Planilla del Seguro y Exportaciones:** `Seguro PDF`, `Seguro Excel`, `Planilla Colectivo PDF`, `Equipos (PDF Color)` y `Finanzas Resumido PDF`.

---

## 8. Equipo e Invitaciones Externas
- Desde la gestión de equipo del campamento, al ingresar un email SAAC verifica si existe en **SAMI**.
- Los **Administradores** pueden emitir un enlace de **invitación externa** (`/invitacion-externa/:token`) para colaboradores que no forman parte de la iglesia.

---

## 9. Fechas con `DateRangePicker`, Sync a Agenda SAMI y Cronograma
- **Selector de rango de fechas y horarios (`DateRangePicker`):** en **Config. Campamento** y **Nuevo Campamento**, elegí inicio y fin en 2 clics (2 meses lado a lado en escritorio / Bottom Sheet de 1 mes en celular), definí horarios (`HH:MM`) y visualizá automáticamente la duración (`X días · Y noches`).
- **Publicar en Agenda de SAMI:** activá el toggle **Publicar en la Agenda de SAMI como Actividad Especial** para sincronizar el campamento (Iglesia General o ministerio seleccionado) con actualización automática y botón de reintento si no hay conexión momentánea.
- **Cronograma de Actividades (`/events/:id/schedule`):**
  - Navegá por días con `SwipeableTabPager` 1:1 (más pestaña **Otros días** si quedaron actividades fuera del rango).
  - Filtrá por categoría en la barra horizontal de chips y gestioná tus categorías desde el menú **`⋯`**.
  - Elegí entre **permitir actividades en paralelo** (columnas en desktop / bloque **`En paralelo`** en mobile) o **bloquear superposiciones** (`409 Conflict` con detalle del choque).
  - La fecha de cada actividad se elige estrictamente dentro de los días del campamento (selector por día).
  - **Vista Póster (Imprimible):** cambiá entre **Línea de tiempo** y **Vista Póster** (`CRONOGRAMA DIARIO`) para revisar la agenda en formato de alto contraste, alternar horario **24h / AM-PM**, tocar cualquier fila para editarla y elegir hasta **4 hitos del día** (íconos circulares como Fogón, Nocturno, Deportes, Adoración, etc.).
  - Desde **Exportar** podés descargar **JPEG (Día actual)**, **PDF (Día actual)** o **PDF (Todos los días, A4 vertical)**. También podés consultar el cronograma **offline** gracias al guardado en IndexedDB.
