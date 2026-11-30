# Reglas del Proyecto (DOSIER)

Este archivo define el stack tecnológico y las convenciones exclusivas del proyecto DOSIER (Sistema de Gestión Curricular para el Programa de Estudio de la Asignatura - PEA del ISTPET). Las reglas de comportamiento general (idioma, tokens, búsquedas eficientes, delegación de diagnósticos) están definidas en el `AGENTS.md` global y aplican automáticamente a este workspace.

---

## Stack Tecnológico y Arquitectura

* **Frontend:** React 18, Vite, TypeScript
  * *Arquitectura:* Feature-Based Modular SPA con Capa de Servicios (Service Layer).
  * *Motores Desacoplados (`core/`):*
    * `core/cowork/`: Motor de concurrencia en tiempo real basado en CRDTs (Yjs) sobre SignalR WebSockets con el componente `<CoWorkField>`.
    * `core/documents/`: Registro desacoplado de esquemas del PEA en JSON puro (`DocumentTemplateRegistry.ts`) y catálogo de renderers (`DocumentComponentRegistry.ts`).
  * *Capa de Servicios (`services/`):* Todas las llamadas HTTP pasan por fachadas tipadas (`docenteAsignaturasService.ts`, `peaService.ts`, etc.) usando la instancia configurada de Axios en `api/`. Queda prohibido el uso de `fetch` nativo o llamadas Axios directas desde el JSX.
  * *Estilos y UI:* Sistema de diseño basado en **Modern Enterprise Docs** (inspirado en Stripe Docs, Mintlify, GitBook Enterprise y Linear con tipografía Inter Puro). Tailwind CSS v4 integrado nativamente en `base.css`. Interfaces limpias, profesionales y con acentos vivos:
    * *Cero Amontonamiento:* Folio unificado espacioso (`p-6` a `p-8`, `gap-6` a `gap-8`) sin anidamiento excesivo de cajas ni elementos de marketing (cero botones macOS semáforo, cero URLs falsas).
    * *Paleta Cromática con Acentos Vivos:* Acento técnico azul eléctrico corporativo (`#0070f3`), verde esmeralda normativo (`emerald-600/700`, `bg-emerald-50`), y ámbar para observaciones. Botones de acción destacados en `#0070f3` o alto contraste.
    * *Steppers y Rieles Conectores:* Líneas verticales continuas con nodos circulares numerados (`w-8 h-8 rounded-full`), paso activo destacado con halo azul sutil (`bg-[#0070f3] text-white ring-4 ring-blue-100`).
    * *Pestañas sobre Riel Plano vs Segmented Controls Prohibidos:* Las pestañas y selectores de vista se implementan directos al ras de la línea base sobre un riel divisorio continuo (`border-b border-slate-200 dark:border-zinc-800`), utilizando `<nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar">` y botones con idéntico padding y altura (`border-b-2`), destacando la pestaña activa con `border-[#0070f3] dark:border-blue-400`. Prohibido el uso de `-mb-[1px]` o `-mb-[13px]` en botones individuales para evitar sliders verticales. Quedan terminantemente prohibidos los *segmented controls* tipo iOS/macOS con cajas encapsuladas redondeadas, fondos tintados/grises y botones flotantes con sombras.
    * *Subfiltros Contextuales y Prohibición de Mayúsculas Gritadas (ALL CAPS):* Prohibido encerrar grupos de filtros (ej. "Asignación:") en cajas encapsuladas redondeadas o píldoras tintadas celestes. Prohibido usar tipografía en mayúsculas forzadas (`font-black uppercase tracking-wider text-[10px]`) en botones de pestañas o filtros (`DOCENTES`, `ADMINISTRATIVOS`, `CON CARGA DOCENTE`). Usar siempre capitalización natural (*Docentes*, *Administrativos*, *Con carga docente*) en peso regular o semibold (`text-xs font-medium/semibold`), con chips de texto sobrios o menús desplegables directos.
    * *Feeds y Notificaciones en Folio Continuo vs Bordes Laterales Prohibidos:* Prohibidos bordes de acento vertical a la izquierda (`border-l-4`, `border-l-2` estilo callout de alerta) y cajas aisladas amontonadas para listas de notificaciones o bitácoras. Prohibido duplicar fechas en un mismo elemento. Todo feed se presenta en un **único folio continuo con divisores finos** (`rounded-xl border divide-y divide-slate-100 dark:divide-zinc-800`), indicando no leídos exclusivamente con un punto azul (`w-2 h-2 rounded-full bg-[#0070f3]`) o fondo ténue y un solo metadato temporal en la esquina superior derecha.
    * *Cero KPIs Gigantes:* Prohibidas tarjetas con números enormes (`text-4xl`, `text-5xl`) o gráficos sparklines decorativos. Presentar métricas en fichas clave-valor (`<dl>`) o tablas directas.
    * *Cero Información Irrelevante o Fluff:* Prohibido colocar en la interfaz textos o indicadores que no aporten valor operativo al usuario (ej: *"Simulador Activo"*, *"Sincronizar y Notificar Distributivo"*, *"Modo Simulación"* o explicaciones obvias de botones o pantallas). Prohibido duplicar títulos con metas o subtítulos redundantes. Presentar únicamente datos reales y procesables: materias, códigos, horas, fechas límite y acciones directas.
  * *Regla Cardinal de Diseño Visual:* **Fondos 100% sólidos y opacos, cero transparencias**. Todos los modales (`src/pages/Dashboard/Roles/Modals/`), popovers, menús desplegables (`GeistSelect`), selectores de fecha (`GeistDatePicker`) y drawers deben tener fondo sólido (`bg-white` en claro, `bg-zinc-950` o `bg-[#131720]` en oscuro; cabeceras y pies en `bg-zinc-50 dark:bg-zinc-900`). Queda terminantemente prohibido el uso de opacidades translúcidas (`/50`, `/40`) o `backdrop-blur` que generen sangrado de texto (*text bleed-through*).
  * *Casi Cero Iconos SVG y Cero Emojis:* Diseño editorial limpio, comprensible y sin saturación. Prohibido colocar iconos SVG de acompañamiento o adorno junto a nombres de docentes, materias, carreras, semestres o estados (la estructura la define la tipografía pura y el espaciado). Los botones de acción curricular van exclusivamente en texto sólido y directo (`Continuar PEA`, `Corregir PEA`, `Elaborar PEA`, `Revisar`, `Ver PEA`), sin iconos incrustados dentro del botón. Empleo de Lucide React limitado estrictamente a inputs de búsqueda (lupa), toggles/botones de acción aislados sin texto o exportación de archivos (PDF). Prohibición absoluta de emojis en toda la aplicación.
  * *Gobernanza de Bloques y Documentos Editables:*
    * *Preservación Innegociable de Editabilidad:* Queda terminantemente prohibido aplanar o volver estáticos los bloques de edición activa (`<p>`, `<span>`). Mantener el 100% de la reactividad (`<input>`, `<textarea>`, `<select>`, `<CoWorkField>`), estados, callbacks y botones dinámicos (`+ Agregar`, `Eliminar`, `Reordenar`, modales). Para exportación, ocultar con `print:hidden` o flags condicionales de renderizado, nunca eliminando componentes.
    * *Regla Fundamental de Expansión (El Bloque Crece, Jamás se Comprime):* Los bloques crecen verticalmente con holgura (`h-auto`, `min-h-fit`). Prohibidas alturas fijas (`h-[400px]`), scroll interno asfixiante (`max-h-[...] overflow-y-auto` en bloques), reducción artificial de fuentes (`text-[8px]`) o truncamientos (`truncate`, `line-clamp`).
    * *Evolución Aditiva Estricta:* Añadir libremente campos y requisitos CACES/CES; prohibido restar o mutilar herramientas previas.
    * *Patrón Molde vs Instancia Inmutable:* El molde vive en `/admin/templates` (`doc_document_templates`). Al resolver la materia, se genera la instancia inmutable (`doc_documentos_instancias`) y los datos se guardan desacoplados por `field_key` (`data_snapshot_json`).
    * *Blindaje de Secciones:* Uso de `<SectionBlockGuard>` para control de presencia/concurrencia (SignalR/Yjs) y bloqueo formal por avance de estados del workflow curricular (`EnRevision`, `Aprobado`).
  * *Serialización:* El backend transforma todas las propiedades a `snake_case` de forma global. Al consumir la API en React, mapear siempre esperando `snake_case` y usar fallbacks duales defensivos cuando sea necesario (ej: `has_template_update || hasTemplateUpdate`).

* **Backend:** ASP.NET Core Web API (.NET 8), Entity Framework Core 9 (ORM), Pomelo MySQL
  * *Arquitectura:* Clean Architecture en 4 capas concéntricas (`dosier_domain`, `dosier_application`, `dosier_infrastructure`, `dosier_api`).
  * *Persistencia Modular (`DosierContext`):* Dividido en 4 archivos parciales (`DosierContext.cs`, `DosierContext.Doc.cs`, `DosierContext.Identity.cs`, `DosierContext.Sigafi.cs`) y snapshot oficial `DosierContextModelSnapshot.cs`. Prohibido el uso de prefijos heredados (`Inv*`, `Diitra*`); todo modelo propio debe llamarse `Doc*.cs`.
  * *Frontera SIGAFI (`sigafi_es`):* `carreras` (con filtro obligatorio `esInstituto = 1`), `modalidades`, `modalidades_carreras`, `periodos`, `mallas`, `mallas_periodos`, `detallemallas`, `profesores`, `asignacion_materias` en la base de datos `sigafi_es` (puerto 3306). Consultas de lectura con `.AsNoTracking()`; escritura habilitada de forma controlada y auditada (ej. edición de datos maestros de carrera y modalidades por Coordinadores de Carrera / Autoridades).
  * *Capa Anticorrupción (ACL):* Consumo exclusivo a través de `IAcademicContextResolver` y `AsignaturasDocenteService`.
  * *Esquema DOSIER (Escritura):* Tablas gestionadas por los 4 scripts oficiales en `scripts/base_datos/` con prefijo obligatorio `doc_*`.
  * *Subservicios de Firma Digital:* `IDosierSignatureService`, `DosierInternalSignerSubservice` (HMAC-SHA256, DFRM), `P12SignatureSubservice` (PKCS#12 / FirmaEC) y `SignatureStamper` (iText 9).
  * *RBAC Curricular:* 5 roles oficiales institucionales (`DOSIER_ADMIN`, `DOSIER_DOCENTE`, `DOSIER_COORD_CARRERA`, `DOSIER_COORD_ACAD`, `DOSIER_VICERRECTOR`) en el sistema ID 6 de `sigafi_es`.

---

## Orquestación y Activación de Skills (DOSIER)

Para garantizar que el agente aplique tanto los estándares globales como los patrones específicos del proyecto, activa siempre las habilidades en **cascada/combinación**:

* **Tareas de Frontend (UI, componentes React, Yjs, Service Layer, cliente API):**
  1. Activar skill global `desarrollo-frontend` (reglas generales de UX/UI, React, Hooks y tipado estricto).
  2. Activar skill local `frontend-dosier` (Feature-Based SPA, Service Layer, CoWorkField Yjs, snake_case, umbral de 700 líneas y regla de fondos sólidos).

* **Tareas de Sistema de Diseño Visual, Tokens CSS, Paleta de Colores, Animaciones o Estilo Geist:**
  1. Activar skill global `desarrollo-frontend`.
  2. Activar skill local `styles-dosier` (tokens HSL, tipografía Inter Puro, regla de fondos 100% sólidos, cero transparencias y catálogo de clases semánticas).

* **Tareas de Backend (API C#, Clean Architecture, EF Core, DTOs, migraciones, base de datos):**
  1. Activar skill global `desarrollo-backend` (arquitectura limpia, EF Core, SOLID, REST, logging).
  2. Activar skill local `backend-dosier` (Clean Architecture en 4 capas, DosierContext modular, firmas DFRM/P12, PEA oficial en sus 11 secciones, gobernanza curricular y esquemas SIGAFI de solo lectura).

* **Tareas de Documentación Técnica, Memoria de Tesis y Especificación Académica:**
  * Activar skill local `documentacion-dosier` (sincronización obligatoria de `docs/documentacion/`, creación/edición/eliminación de documentos técnicos en `docs/documentacion/`, cero emojis, protección total de `docs/tesis/` y consistencia para la titulación del ISTPET). Las skills son de solo lectura y nunca deben modificarse.

* **Tareas de Seguridad, Login, Credenciales o Base de Datos Sensible:**
  * Activar skill global `datos-seguros`.

* **Tareas de Restricción de Alcance o Respuestas Rápidas:**
  * Activar skill global `ahorro-tokens`.

---

## Gobernanza y Actualización Continua de la Documentación

* **Regla de Actualización Oportuna:** Siempre que se realicen cambios sustanciales o necesarios en el sistema (nuevos controladores o rutas en el backend, modificaciones en la base de datos o scripts DDL, nuevas rutas en React Router, componentes clave de UI o cambios en el flujo de negocio), el agente debe **actualizar de forma puntual y precisa la documentación correspondiente en `docs/documentacion/`** (y en `README.md` si impacta la arquitectura global o la instalación) antes de dar por concluida la tarea.
* **Prohibición Absoluta de Tocar `docs/tesis/`:** Queda terminantemente prohibido modificar, alterar o eliminar archivos en la carpeta `docs/tesis/`.
* **Principio de Mínima Modificación:** No reescribir archivos masivamente ante tareas menores; actualizar únicamente las secciones y archivos estrictamente afectados por el cambio.
* **Prohibición Absoluta de Emojis:** Queda terminantemente prohibido incorporar emojis en la documentación, en el código fuente, en las reglas o en los mensajes de commit.
* **Veracidad y Cero Especulaciones Futuras:** La documentación debe reflejar con exactitud la realidad operativa del código existente, sin incluir funcionalidades futuras hipotéticas o no implementadas.
