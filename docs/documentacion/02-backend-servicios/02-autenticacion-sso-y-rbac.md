# Arquitectura de Autenticación, SSO y Control de Acceso (RBAC)

## 1. Visión General de Seguridad

El subsistema de seguridad e identidad de DOSIER (`Security`) proporciona un marco de autenticación híbrido y control de acceso basado en roles (RBAC) con políticas de autorización granulares (PBAC). El sistema da soporte integral a la gobernanza curricular docente del Instituto Superior Tecnológico Mayor Pedro Traversari (ISTPET):

1. **Docentes y Autoridades Institucionales:** Autenticación mediante Single Sign-On (SSO) con Microsoft 365 / Entra ID o credenciales institucionales validadas contra la nómina docente de SIGAFI con algoritmo hash BCrypt.
2. **Coordinadores y Vicerrectorado:** Aprovisionamiento automático basado en designaciones institucionales y asignaciones curriculares para la revisión colegiada y legalización de instrumentos pedagógicos.
3. **Público General y Auditores CACES:** Verificación criptográfica abierta de autenticidad documental mediante escaneo de código QR sin requerir credenciales de acceso.

---

## 2. Métodos de Autenticación Soportados

```mermaid
flowchart TD
    UserReq["Petición de Autenticación"] --> AuthType{"¿Tipo de Credencial?"}

    AuthType -->|"Credenciales Institucionales / SIGAFI"| LocalAuth["AuthService + BCrypt\n(Protección Fuerza Bruta)"]
    LocalAuth -->|"JIT Provisioning Docente"| TokenGen["TokenService: Emitir JWT + Refresh Token\n(Cookie HttpOnly dosier_auth)"]

    AuthType -->|"Microsoft 365 / Entra ID"| SSOAuth["MicrosoftAuthService\n(Validación OpenID Connect)"]
    SSOAuth -->|"Mapeo Institucional"| TokenGen

    TokenGen --> Response["Respuesta HTTP: AuthResponse\n(JSON snake_case)"]
```

### 2.1. Autenticación Local y Aprovisionamiento JIT (Just-In-Time)

* **Just-In-Time (JIT) Provisioning Docente:**
  * Cuando un docente ingresa con su cédula o correo institucional por primera vez, `AuthService` valida las credenciales contra la nómina en `profesores` de `sigafi_es`. Si son válidas, aprovisiona de forma transparente su registro en `usuarios` y le asigna el rol `dosier_docente` en el sistema RBAC institucional.
* **Aprovisionamiento de Autoridades Curriculares por Período (`doc_autoridades_curriculares` + `IAutoridadCurricularResolver`):**
  * Las designaciones oficiales en `doc_autoridades_curriculares` se parametrizan por período académico (`idPeriodo`, `CHAR(7)` FK hacia `periodos`). Durante la sincronización de roles en `RbacService`, el sistema consulta al resolvedor central `IAutoridadCurricularResolver` para el **período académico activo institucional** (con respaldo controlado hacia designaciones base sin período):
    * `VICERRECTOR`: Asigna automáticamente el rol institucional `dosier_vicerrector` con privilegios de legalización final y sellado oficial.
    * `COORD_ACADEMICO`: Asigna el rol institucional `dosier_coord_acad` para emisión de avales académicos y auditoría pedagógica.
    * `COORD_CARRERA`: Asigna el rol `dosier_coord_carrera` y vincula la supervisión del PEA y la bandeja curricular a las carreras bajo su coordinación (`idCarrera`).
  * La parametrización de períodos futuros o históricos actualiza `doc_autoridades_curriculares` sin revocar ni alterar los roles RBAC vigentes en `rbac_usuario_rol` hasta que dicho período pase a ser el período activo.
* **Administración RBAC Estándar SIGAFI (`dosier_admin`):**
  * Siguiendo la convención oficial de los demás sistemas de SIGAFI (`grecuh_admin`, `bien_admin`, `gacad_admin`, `gadmi_admin`, `bita_admin`), la condición de administrador en DOSIER se gobierna exclusivamente mediante la asignación activa del rol `dosier_admin` en `rbac_usuario_rol` (gestionable desde GADMI o SQL de producción), sin quemar cédulas personales en los scripts DDL y sin depender ni mutar la columna global `usuarios.administrador`. Los parámetros opcionales `Security:SuperAdminCedula` y `Security:MasterAdminId` permanecen vacíos por defecto en producción y solo actúan como mecanismo de bootstrap si se configuran explícitamente en el entorno.
* **Protección contra Fuerza Bruta y Bloqueo Temporal:**
  * Ante intentos fallidos consecutivos de inicio de sesión, `AuthService` bloquea temporalmente la cuenta retornando HTTP 423 Locked con la estructura `LoginBlockedResponse`:
    ```json
    {
      "message": "Cuenta temporalmente bloqueada por exceso de intentos fallidos.",
      "bloqueado_hasta": "2026-11-20T18:15:00Z",
      "segundos_restantes": 900
    }
    ```
* **Hashing de Contraseñas:** Administrado por `PasswordService` utilizando el algoritmo **BCrypt** (`BCrypt.Net-Next`) con verificación y re-hashing automático ante factores de costo desactualizados.
* **Estructura del Contrato de Autenticación (`AuthResponse`):**
  ```json
  {
    "id_referencia": "1712345678",
    "nombre_completo": "ING. JUAN PÉREZ",
    "role": "Docente DOSIER",
    "roles": ["Docente DOSIER"],
    "role_codes": ["dosier_docente"],
    "tipo_usuario": "profesor",
    "permissions": ["pea:ver", "pea:crear", "pea:editar", "pea:cowork"],
    "token": "eyJhbGciOiJIUzI1Ni...",
    "refresh_token": "a8f3c7e2...",
    "email": "juan.perez@traversari.edu.ec",
    "sistemas": "dosier",
    "administrador": false,
    "id_usuario": 142,
    "user_uuid": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "usuario": "1712345678",
    "acepto_lopdp": true
  }
  ```

### 2.2. Single Sign-On (SSO) Microsoft 365 / Entra ID
* **Servicio:** `MicrosoftAuthService` en `dosier_infrastructure/Security/`.
* **Mecanismo Frontend:** El cliente React (`Login.tsx` y `MicrosoftCallback.tsx`) redirige a Microsoft Identity Platform (`https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize` con `response_type=id_token` y `response_mode=fragment`), genera `state` y `nonce` criptográficos en `sessionStorage`, los valida al recibir el callback en `/auth/microsoft-callback`, limpia el fragmento de la URL y transmite el payload `{ "id_token": "<JWT>" }` mediante `POST /api/auth/microsoft-login`.
* **Validación Backend:** `MicrosoftAuthService` obtiene y cachea los metadatos OpenID Connect (JWKS) por tenant, valida criptográficamente firma, vigencia, audiencia (`Authentication:Microsoft:ClientId`) y emisor (`Authentication:Microsoft:TenantId` en modo single-tenant), bloquea cuentas `alumno` sin rol `dosier_*` activo ni designación docente/autoridad (permitiendo administradores o autoridades con `tablaSigafi = 'alumno'` y rol `dosier_*` activo en `rbac_usuario_rol`), y mapea o aprovisiona (JIT) la cuenta del docente en DOSIER.
* **Variables Requeridas:**
  * Backend: `Authentication:Microsoft:ClientId` (`Authentication__Microsoft__ClientId`) y `Authentication:Microsoft:TenantId` (`Authentication__Microsoft__TenantId`, por defecto `common`).
  * Frontend (en tiempo de compilación Vite): `VITE_MICROSOFT_CLIENT_ID` y `VITE_MICROSOFT_TENANT_ID`.
  * En Azure App Registration debe registrarse `<ORIGEN>/auth/microsoft-callback` como Redirect URI y habilitar **ID tokens (used for implicit and hybrid flows)**.
* **Protección de Modo Simulado:** El prefijo de pruebas locales `mock-email:` queda restringido estrictamente al entorno `Development` (`IHostEnvironment.IsDevelopment()` en backend e `import.meta.env.DEV` en frontend) y es rechazado con evento de auditoría `LOGIN_DENIED` en Staging y Producción.

### 2.3. Gestión y Recuperación Universal de Contraseñas
Administrado por `PasswordRecoveryService`:
* **`POST /api/auth/recuperar-contrasenia`:** Solicitud pública mediante cédula o correo institucional con limitador de tasa (3 solicitudes / 15 min) y emisión de token criptográfico SHA-256 de 30 minutos de vigencia enviado por correo SMTP.
* **`POST /api/auth/ver-contrasenia`:** Validación previa de vigencia del token de recuperación sin consumirlo.
* **`POST /api/auth/revertir-contrasenia-alerta`:** Reversión de emergencia con revocación de tokens JWT ante alertas de seguridad notificadas al docente.
* **`POST /api/auth/restablecer-contrasenia-recuperacion`:** Consumo del token de recuperación y establecimiento definitivo de la nueva clave con hash BCrypt.

---

## 3. Modelo de Control de Acceso Basado en Roles Curriculares (RBAC)

DOSIER implementa un modelo de autorización relacional registrado en las tablas `rbac_*` de `sigafi_es`, correspondiente al subsistema institucional **`dosier`** (convención SIGAFI en minúsculas `snake_case`, alineada con `grecuh`, `bien`, `gacad`, `gadmi` y `bita`):

```mermaid
classDiagram
    class User {
        +int IdUsuario
        +string IdSigafi
        +string Nombre
        +List~UserRole~ UserRoles
    }

    class Role {
        +int IdRol
        +string CodigoRol
        +string Nombre
        +List~RoleModuleOperation~ RoleModuleOperations
    }

    class Module {
        +int IdModulos
        +string Nombre
        +int IdSistema
    }

    class Operation {
        +int IdOperaciones
        +string NombreOperacion
    }

    User "1" --> "*" Role : rbac_usuario_rol
    Role "1" --> "*" Module : rbac_rol_modulo_operacion
    Module "1" --> "*" Operation : rbac_modulos_operaciones
```

### 3.1. Roles Curriculares Oficiales del Sistema (`dosier`)

| Código de Rol | Denominación Institucional | Jerarquía | Módulos y Operaciones Habilitadas |
| :--- | :--- | :---: | :--- |
| **`dosier_admin`** | Administrador DOSIER | **5** | Control total sobre los 4 módulos: `pea`, `gobernanza_curricular`, `auditoria_caces`, `configuracion` (16 permisos). |
| **`dosier_vicerrector`** | Vicerrectorado Académico DOSIER | **4** | Máxima autoridad de legalización: aprobación final y sellado oficial (`pea:ver`, `pea:observar`, `pea:aprobar`, `pea:exportar_pdf`), gestión de normativas, auditoría y configuración (10 permisos). |
| **`dosier_coord_acad`** | Coordinación Académica DOSIER | **3** | Revisión metodológica y cuadre horario (`pea:ver`, `pea:observar`, `pea:avalar_academico`, `pea:exportar_pdf`), gestión de normativas, auditoría y reportes CACES (9 permisos). |
| **`dosier_coord_carrera`** | Coordinador de Carrera DOSIER | **2** | Revisión de coherencia curricular disciplinar (`pea:ver`, `pea:observar`, `pea:avalar_carrera`, `pea:exportar_pdf`), perfiles de egreso y cobertura CACES (8 permisos). |
| **`dosier_docente`** | Docente DOSIER | **1** | Elaboración, co-redacción y subsanación de PEAs asignados (`pea:ver`, `pea:crear`, `pea:editar`, `pea:cowork`, `pea:subsanar`, `pea:exportar_pdf`), consulta de normativas (8 permisos). |

---

## 4. Política de Permisos Granulares (PBAC en ASP.NET Core)

En lugar de validar únicamente nombres de rol mediante cadenas de texto en los controladores, DOSIER implementa **Policy-Based Access Control (PBAC)** evaluado por `PermissionHandler` y `PermissionRequirement`.

### 4.1. Catálogo Canónico de los 16 Permisos (`Permissions.cs`)
Declaradas como constantes públicas en `dosier_domain.Identity.Enums.Permissions`:

```csharp
namespace dosier_domain.Identity.Enums;

public static class Permissions
{
    // Módulo de Elaboración y Gestión del PEA (10 permisos)
    public const string PeaVer = "pea:ver";
    public const string PeaCrear = "pea:crear";
    public const string PeaEditar = "pea:editar";
    public const string PeaCowork = "pea:cowork";
    public const string PeaObservar = "pea:observar";
    public const string PeaSubsanar = "pea:subsanar";
    public const string PeaAvalCarrera = "pea:avalar_carrera";
    public const string PeaAvalAcademico = "pea:avalar_academico";
    public const string PeaAprobar = "pea:aprobar";
    public const string PeaExportarPdf = "pea:exportar_pdf";

    // Módulo de Gobernanza y Antecedentes Curriculares (2 permisos)
    public const string GobernanzaVer = "gobernanza_curricular:ver";
    public const string GobernanzaGestionar = "gobernanza_curricular:gestionar";

    // Módulo de Auditoría y Acreditación CACES (2 permisos)
    public const string AuditoriaVer = "auditoria_caces:ver-auditoria";
    public const string AuditoriaReportes = "auditoria_caces:reportes";

    // Módulo de Configuración del Sistema (2 permisos)
    public const string ConfiguracionVer = "configuracion:ver";
    public const string ConfiguracionEditar = "configuracion:editar";
}
```

### 4.2. Registro Dinámico de Políticas en `Program.cs`
Durante la inicialización del contenedor de inyección de dependencias, `Program.cs` escanea mediante reflexión todas las constantes de `Permissions` y las registra de forma automática como políticas de autorización de ASP.NET Core:

```csharp
builder.Services.AddAuthorization(options =>
{
    var permissionFields = typeof(dosier_domain.Identity.Enums.Permissions)
        .GetFields(BindingFlags.Public | BindingFlags.Static | BindingFlags.FlattenHierarchy)
        .Where(f => f.IsLiteral && !f.IsInitOnly);

    foreach (var field in permissionFields)
    {
        var permissionValue = field.GetValue(null)?.ToString();
        if (permissionValue != null)
        {
            options.AddPolicy(permissionValue, policy =>
                policy.Requirements.Add(new PermissionRequirement(permissionValue)));
        }
    }
});
```

---

## 5. Desacoplamiento de Banderas Legacy y Aislamiento Multi-Sistema en `sigafi_es`

1. **Inmutabilidad y Neutralización del Flag Global `usuarios.administrador` y `usuarios.tablaSigafi`:**
   * En la base de datos compartida `sigafi_es` conviven múltiples sistemas institucionales (`grecuh`, `bien`, `gacad`, `gadmi`, `bita`, `dosier`, `titul`, `bolsa_empleo`, `DIITRA`). La columna `usuarios.administrador` pertenece a otros contextos de SIGAFI.
   * DOSIER **no modifica** `usuarios.administrador` ni `usuarios.tablaSigafi` durante la sincronización de roles o revocaciones, y **no utiliza** `usuarios.administrador` como sustituto de `dosier_admin`. La condición de administrador en DOSIER se determina exclusivamente por la presencia activa del rol `dosier_admin` en `rbac_usuario_rol`, siguiendo exactamente el patrón de `grecuh_admin`, `bien_admin`, `gacad_admin`, `gadmi_admin` y `bita_admin`.
2. **Aislamiento Estricto y Convención en Minúsculas del Sistema `dosier`:**
   * `AuthService`, `AdminService`, `RbacService`, `MicrosoftAuthService` y `PermissionHandler` utilizan la fuente única de verdad `DosierRoles` (`dosier`, prefijo `dosier_`) y filtran todas las consultas, asignaciones, revocaciones y evaluaciones PBAC estrictamente al sistema `dosier` de forma insensible a mayúsculas/minúsculas, verificando estado activo en usuario, asignación (`rbac_usuario_rol`), rol (`rbac_rol`), relación rol-permiso (`rbac_rol_modulo_operacion`), módulo-operación (`rbac_modulos_operaciones`) y módulo (`rbac_modulos`).
   * `AdminService.AssignRoleAsync` y `RevokeRoleAsync` rechazan modificar roles de otros sistemas y priorizan coincidencia exacta por `codigo_rol` dentro de DOSIER para evitar colisiones de nombres homónimos (por ejemplo, `Docente` en GACAD vs `Docente DOSIER` / `dosier_docente`).
   * El script `scripts/base_datos/04_seguridad_rbac_roles_curriculares.sql` resuelve `@idSistemaDosier` exclusivamente por `codigo = 'dosier'` (sin sobreescribir IDs ocupados por otros sistemas en producción), migra roles y operaciones de DOSIER in-place a minúsculas preservando `rbac_usuario_rol` y no quema cédulas personales como administradores.
   * Debido a que `rbac_usuario_rol` en `sigafi_es` no define restricción única sobre `(idUsuario, idRol)`, tanto `RbacService` como `AdminService` reactivan filas inactivas existentes en lugar de insertar duplicados y desactivan todas las filas activas al revocar.
3. **Segregación de Personal y Resolución Curricular de Contratos:**
   * En `AdminService.GetUsersAsync`, la partición entre personal `DOCENTE` y `ADMINISTRATIVO` evalúa los departamentos institucionales (`DOCENCIA` y `ACADEMIA`), asignaciones en `asignaciones_profesores`, actividades curriculares y autoridades vigentes.
   * Para usuarios con relaciones contractuales mixtas, el sistema prioriza en `AdminService` y en `SignatureProfileSubservice` los contratos vigentes de `DOCENCIA` / `ACADEMIA` con cargo docente por sobre cargos técnicos o secundarios, asegurando la consistencia de sus credenciales pedagógicas y pies de firma oficial.

---

## 6. Matriz de Autorización en el Ciclo de Vida y Firma del PEA

En `PeaService.FirmarPeaAsync`, `AgregarObservacionAsync` y `SubsanarObservacionAsync`, el backend ejecuta una validación de autorización estricta consultando los roles activos en `rbac_usuario_rol`:

| Transición / Operación | Estado Previo | Estado Resultante | Rol Curricular Requerido | Endpoint de API |
| :--- | :--- | :--- | :--- | :--- |
| **Firma Elaboración** | `Borrador` / `Corregido` | `EnRevision` | `dosier_docente` (o `dosier_admin`) | `POST /api/pea/{id}/firmar` o `POST /api/pea/uuid/{uuid}/firmar` |
| **Aval Curricular de Carrera** | `EnRevision` | `RevisadoCoord` | `dosier_coord_carrera` (o `dosier_admin`) | `POST /api/pea/{id}/firmar` o `POST /api/pea/uuid/{uuid}/firmar` |
| **Aval Metodológico Académico** | `RevisadoCoord` | `RevisadoAcad` | `dosier_coord_acad` (o `dosier_admin`) | `POST /api/pea/{id}/firmar` o `POST /api/pea/uuid/{uuid}/firmar` |
| **Aprobación y Legalización Final** | `RevisadoAcad` | `Aprobado` | `dosier_vicerrector` (o `dosier_admin`) | `POST /api/pea/{id}/firmar` o `POST /api/pea/uuid/{uuid}/firmar` |
| **Registro de Observaciones** | `EnRevision`, `RevisadoCoord`, `RevisadoAcad` | `Observado` | `dosier_coord_carrera`, `dosier_coord_acad`, `dosier_vicerrector`, `dosier_admin` | `POST /api/pea/{id}/observaciones` o `/uuid/{uuid}/observaciones` |
| **Subsanación de Observaciones** | `Observado` | `Corregido` | `dosier_docente` (o `dosier_admin`) | `PATCH /api/pea/observaciones/{id}/subsanar` |
| **Transición Administrativa Forzada** | Cualquier estado | Cualquier estado | Exclusivo `dosier_admin` | `PATCH /api/pea/{id}/estado` o `/uuid/{uuid}/estado` |
