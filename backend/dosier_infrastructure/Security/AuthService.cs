using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.AspNetCore.Http;
using dosier_domain.Identity.Entities;
using dosier_domain.Identity.Enums;
using dosier_infrastructure.data.models;
using dosier_application.Curriculum.Interfaces;
using dosier_application.Security;
using dosier_application.Security.DTOs;

namespace dosier_infrastructure.Security;

public class AuthService : IAuthService
{
    private readonly DosierContext _context;
    private readonly IConfiguration _configuration;
    private readonly IAuditService _auditService;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ITokenService _tokenService;
    private readonly IPasswordService _passwordService;
    private readonly IRbacService _rbacService;
    private readonly IMicrosoftAuthService _microsoftAuthService;
    private readonly IPasswordRecoveryService _passwordRecoveryService;
    private readonly IAutoridadCurricularResolver? _autoridadResolver;
    private readonly string _superAdminCedula;
    private readonly string _masterAdminId;

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, (int Attempts, DateTime? LockedUntil)> _userLockouts = new();

    public AuthService(
        DosierContext context, 
        IConfiguration configuration, 
        IAuditService auditService, 
        IHttpContextAccessor httpContextAccessor,
        ITokenService tokenService,
        IPasswordService passwordService,
        IRbacService rbacService,
        IMicrosoftAuthService microsoftAuthService,
        IPasswordRecoveryService passwordRecoveryService,
        IAutoridadCurricularResolver? autoridadResolver = null)
    {
        _context = context;
        _configuration = configuration;
        _auditService = auditService;
        _httpContextAccessor = httpContextAccessor;
        _tokenService = tokenService;
        _passwordService = passwordService;
        _rbacService = rbacService;
        _microsoftAuthService = microsoftAuthService;
        _passwordRecoveryService = passwordRecoveryService;
        _autoridadResolver = autoridadResolver;
        _superAdminCedula = SanitizeBootstrapId(configuration["Security:SuperAdminCedula"]);
        _masterAdminId = SanitizeBootstrapId(configuration["Security:MasterAdminId"]);
    }

    private static string SanitizeBootstrapId(string? value)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase))
        {
            return string.Empty;
        }
        return trimmed;
    }


    private static int GetLockoutMinutes(int intentos) => intentos switch
    {
        >= 12 => 60,
        >= 9  => 30,
        >= 6  => 15,
        _     => 5
    };

    public async Task<(AuthResponse? Auth, LoginBlockedResponse? Blocked)> LoginAsync(LoginRequest request)
    {
        var username = request.Username.Trim();
        var password = request.Password.Trim();

        // ── 1. Buscar usuario en DOSIER (por cédula/IdSigafi o por Email) ─────────
        var user = await _context.Users.FirstOrDefaultAsync(u => (u.IdSigafi == username || u.EmailInstitucional == username) && u.Activo);

        if (user != null)
        {
            // Auto-corrección dinámica de entidad: Si el registro histórico en usuarios dice "alumno", pero la persona tiene roles de DOSIER, es Autoridad Curricular o Docente en SIGAFI
            bool esAutoridad = false;
            try
            {
                esAutoridad = _autoridadResolver != null
                    ? await _autoridadResolver.EsAutoridadActivaAsync(user.IdSigafi)
                    : await _context.DocAutoridadesCurriculares.AnyAsync(a => a.IdSigafi == user.IdSigafi && a.EsActivo);
            }
            catch
            {
                esAutoridad = false;
            }

            bool tieneRolDosier = false;
            try
            {
                tieneRolDosier = await _context.UserRoles.AsNoTracking()
                    .AnyAsync(ur => ur.IdUsuario == user.IdUsuario
                        && (ur.EsActivo ?? true)
                        && ur.Role != null
                        && (ur.Role.EsActivo ?? true)
                        && (ur.Role.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix)
                            || ur.Role.RoleModuleOperations.Any(rmo =>
                                (rmo.EsActivo ?? true)
                                && rmo.ModuleOperation != null
                                && (rmo.ModuleOperation.EsActivo ?? true)
                                && rmo.ModuleOperation.Module != null
                                && (rmo.ModuleOperation.Module.EsActivo ?? true)
                                && rmo.ModuleOperation.Module.Sistema != null
                                && rmo.ModuleOperation.Module.Sistema.Codigo.ToLower() == DosierRoles.SystemCode)));
            }
            catch
            {
                tieneRolDosier = false;
            }

            bool esProfesorActivo = false;
            try
            {
                esProfesorActivo = await _context.Profesores.AnyAsync(p => p.IdProfesor == user.IdSigafi && (p.Activo == 1 || p.Activo == null));
            }
            catch
            {
                esProfesorActivo = user.TablaSigafi == "profesor";
            }

            var esAdminConfigurado = (!string.IsNullOrEmpty(_superAdminCedula) && user.IdSigafi == _superAdminCedula) ||
                                     (!string.IsNullOrEmpty(_masterAdminId) && user.IdSigafi == _masterAdminId);

            // Restricción institucional: En DOSIER solo ingresa personal docente, autoridades/directivos, usuarios con rol DOSIER o administradores designados.
            // Nunca se muta usuarios.tablaSigafi de SIGAFI para evitar alterar otros sistemas del instituto.
            if (user.TablaSigafi == "alumno" && !esProfesorActivo && !esAutoridad && !tieneRolDosier && !esAdminConfigurado)
            {
                await _auditService.LogActionAsync(user.IdUsuario, "LOGIN_DENIED", "Acceso denegado: los estudiantes no tienen acceso a la plataforma curricular DOSIER", "SEGURIDAD");
                return (null, null);
            }

            var userKey = user.IdSigafi.ToLower();
            _userLockouts.TryGetValue(userKey, out var lockout);

            // ── Verificar bloqueo activo ─────────────────────────────────────────
            if (lockout.LockedUntil.HasValue && lockout.LockedUntil.Value > DateTime.Now)
            {
                var remaining = (int)(lockout.LockedUntil.Value - DateTime.Now).TotalSeconds;
                return (null, new LoginBlockedResponse
                {
                    Message = $"Cuenta bloqueada temporalmente por exceso de intentos fallidos. Intenta de nuevo en {remaining} segundos.",
                    BloqueadoHasta = lockout.LockedUntil.Value,
                    SegundosRestantes = remaining
                });
            }

            bool passwordOk = VerifyPassword(user, password);
            if (!passwordOk && esProfesorActivo)
            {
                // Resiliencia con SIGAFI: verificar si la contraseña fue actualizada en la nómina de profesores de SIGAFI
                var prof = await _context.Profesores.AsNoTracking().FirstOrDefaultAsync(p => p.IdProfesor == user.IdSigafi);
                if (prof != null)
                {
                    var sigafiVerification = _passwordService.VerifyPassword(password, prof.Clave ?? string.Empty);
                    if (sigafiVerification.Success)
                    {
                        user.Contrasenia = _passwordService.HashPassword(password);
                        await _context.SaveChangesAsync();
                        passwordOk = true;
                    }
                }
            }

            if (passwordOk)
            {
                // ── Éxito: resetear contadores ───────────────────────────────────
                _userLockouts.TryRemove(userKey, out _);

                var response = await GetAuthResponseAsync(user);
                await _auditService.LogActionAsync(user.IdUsuario, "LOGIN", "Inicio de sesión exitoso (Usuario DOSIER)", "SEGURIDAD");
                return (response, null);
            }

            // ── Fallo: incrementar intentos y calcular bloqueo progresivo ────────
            var newAttempts = lockout.Attempts + 1;
            DateTime? lockedUntil = newAttempts switch
            {
                >= 12 => DateTime.Now.AddMinutes(60),
                >= 9  => DateTime.Now.AddMinutes(30),
                >= 6  => DateTime.Now.AddMinutes(15),
                >= 3  => DateTime.Now.AddMinutes(5),
                _     => null
            };

            _userLockouts.AddOrUpdate(userKey, 
                (newAttempts, lockedUntil), 
                (key, old) => (newAttempts, lockedUntil));

            await _auditService.LogActionAsync(user.IdUsuario, "LOGIN_FAILED",
                $"Intento fallido #{newAttempts}{(lockedUntil.HasValue ? $" — cuenta bloqueada hasta {lockedUntil:u}" : "")}", "SEGURIDAD");

            if (lockedUntil.HasValue)
            {
                var remaining = (int)(lockedUntil.Value - DateTime.Now).TotalSeconds;
                return (null, new LoginBlockedResponse
                {
                    Message = $"Demasiados intentos fallidos. Cuenta bloqueada por {GetLockoutMinutes(newAttempts)} minutos.",
                    BloqueadoHasta = lockedUntil.Value,
                    SegundosRestantes = remaining
                });
            }

            return (null, null);
        }

        // ── 2. JIT Provisioning: Docentes (por cédula/IdProfesor o por Email) ────
        var profesor = await _context.Profesores
            .AsNoTracking()
            .FirstOrDefaultAsync(p => (p.IdProfesor.Trim() == username || p.EmailInstitucional == username || p.Email == username) && (p.Activo == 1 || p.Activo == null));

        if (profesor != null)
        {
            var verification = _passwordService.VerifyPassword(password, profesor.Clave ?? "");
            if (verification.Success)
            {
                string fullNombre = $"{profesor.PrimerNombre} {profesor.SegundoNombre} {profesor.PrimerApellido} {profesor.SegundoApellido}".Replace("  ", " ").Trim();
                user = await ProvisionUserAsync(profesor.IdProfesor, fullNombre, password, "profesor", profesor.IdProfesor);
                var response = await GetAuthResponseAsync(user);
                await _auditService.LogActionAsync(user.IdUsuario, "LOGIN", "Inicio de sesión exitoso (JIT Profesor)", "SEGURIDAD");
                return (response, null);
            }
        }

        // ── 3. JIT Provisioning: Master Admin (si está configurado y el identificador coincide con sus datos SIGAFI) ────
        if (!string.IsNullOrEmpty(_masterAdminId))
        {
            var adminAlumno = await _context.Alumnos
                .FirstOrDefaultAsync(a => a.IdAlumno == _masterAdminId &&
                    (a.IdAlumno == username || a.UserAlumno == username || a.EmailInstitucional == username || a.Email == username));

            if (adminAlumno != null)
            {
                var verification = _passwordService.VerifyPassword(password, adminAlumno.Password ?? string.Empty);
                if (verification.Success)
                {
                    string fullNombre = $"{adminAlumno.PrimerNombre} {adminAlumno.SegundoNombre} {adminAlumno.ApellidoPaterno} {adminAlumno.ApellidoMaterno}".Replace("  ", " ").Trim();
                    user = await ProvisionUserAsync(adminAlumno.IdAlumno, fullNombre, password, "alumno", adminAlumno.IdAlumno);
                    var response = await GetAuthResponseAsync(user);
                    await _auditService.LogActionAsync(user.IdUsuario, "LOGIN", "Inicio de sesión exitoso (JIT Master Admin)", "SEGURIDAD");
                    return (response, null);
                }
            }
        }

        return (null, null);
    }

    public string GenerateToken(AuthResponse user)
        => _tokenService.GenerateToken(user);

    public string GenerateRefreshToken(string username)
        => _tokenService.GenerateRefreshToken(username);

    public async Task<User?> GetOrProvisionUserByCedulaAsync(string cedula)
    {
        var user = await _context.Users.FirstOrDefaultAsync(u => u.IdSigafi == cedula);
        if (user != null) return user;

        var p = await _context.Profesores.AsNoTracking().FirstOrDefaultAsync(prof => prof.IdProfesor == cedula);
        if (p != null)
        {
            string fullNombre = $"{p.PrimerNombre} {p.SegundoNombre} {p.PrimerApellido} {p.SegundoApellido}".Replace("  ", " ").Trim();
            return await ProvisionUserAsync(cedula, fullNombre, p.Clave ?? string.Empty, "profesor", cedula);
        }

        if (!string.IsNullOrEmpty(_masterAdminId) && cedula == _masterAdminId)
        {
            var a = await _context.Alumnos.AsNoTracking().FirstOrDefaultAsync(al => al.IdAlumno == cedula);
            if (a != null)
            {
                string fullNombre = $"{a.PrimerNombre} {a.SegundoNombre} {a.ApellidoPaterno} {a.ApellidoMaterno}".Replace("  ", " ").Trim();
                return await ProvisionUserAsync(cedula, fullNombre, a.Password ?? string.Empty, "alumno", cedula);
            }
        }

        return null;
    }

    private bool IsBCryptHash(string password)
        => _passwordService.IsBCryptHash(password);

    private bool VerifyPassword(User user, string password)
    {
        var verification = _passwordService.VerifyPassword(password, user.Contrasenia);
        if (verification.Success)
        {
            if (verification.NeedsRehash)
            {
                user.Contrasenia = _passwordService.HashPassword(password);
                _context.SaveChanges();
            }
            return true;
        }
        return false;
    }

    public async Task<User> ProvisionUserAsync(string username, string name, string password, string table, string sigafiId)
    {
        string contraseniaHash = IsBCryptHash(password) ? password : _passwordService.HashPassword(password);
        string? email = null;
        if (table == "profesor")
        {
            var p = await _context.Profesores.AsNoTracking().FirstOrDefaultAsync(prof => prof.IdProfesor == sigafiId);
            if (p != null) email = p.EmailInstitucional ?? p.Email;
        }
        else if (table == "alumno")
        {
            var a = await _context.Alumnos.AsNoTracking().FirstOrDefaultAsync(al => al.IdAlumno == sigafiId);
            if (a != null) email = a.EmailInstitucional ?? a.Email;
        }

        var user = new User
        {
            IdSigafi = sigafiId,
            Nombre = name.Trim(),
            Contrasenia = contraseniaHash,
            Activo = true,
            Administrador = false,
            TablaSigafi = table,
            EmailInstitucional = email
        };

        _context.Users.Add(user);
        await _context.SaveChangesAsync();

        _context.DocUsuariosMetadata.Add(new DocUsuarioMetadata
        {
            IdUsuario = user.IdUsuario,
            Uuid = Guid.NewGuid(),
            Version = 1
        });
        await _context.SaveChangesAsync();

        return user;
    }

    public async Task<AuthResponse> GetAuthResponseAsync(User user)
    {
        await _rbacService.SeedRbacStructureAsync();
        await _rbacService.SynchronizeUserRolesAsync(user);

        var allActiveUserRoles = await _context.UserRoles
            .AsNoTracking()
            .AsSplitQuery()
            .Include(ur => ur.Role)
                .ThenInclude(r => r.RoleModuleOperations)
                    .ThenInclude(rmo => rmo.ModuleOperation)
                        .ThenInclude(mo => mo.Module)
                            .ThenInclude(m => m.Sistema)
            .Include(ur => ur.Role)
                .ThenInclude(r => r.RoleModuleOperations)
                    .ThenInclude(rmo => rmo.ModuleOperation)
                        .ThenInclude(mo => mo.Operation)
            .Where(ur => ur.IdUsuario == user.IdUsuario && (ur.EsActivo ?? true) && ur.Role != null && (ur.Role.EsActivo ?? true))
            .ToListAsync();

        // Aislamiento de Sistema: en DOSIER únicamente se emiten roles y permisos del sistema dosier
        var userRoles = allActiveUserRoles
            .Where(ur =>
                DosierRoles.IsDosierRoleCode(ur.Role.CodigoRol) ||
                ur.Role.RoleModuleOperations.Any(rmo =>
                    (rmo.EsActivo ?? true)
                    && rmo.ModuleOperation != null
                    && (rmo.ModuleOperation.EsActivo ?? true)
                    && rmo.ModuleOperation.Module != null
                    && (rmo.ModuleOperation.Module.EsActivo ?? true)
                    && rmo.ModuleOperation.Module.Sistema != null
                    && string.Equals(rmo.ModuleOperation.Module.Sistema.Codigo, DosierRoles.SystemCode, StringComparison.OrdinalIgnoreCase)))
            .GroupBy(ur => DosierRoles.Normalize(ur.Role.CodigoRol), StringComparer.OrdinalIgnoreCase)
            .Select(g => g.First())
            .OrderBy(ur => DosierRoles.GetHierarchyOrder(ur.Role.CodigoRol))
            .ToList();

        var permissions = userRoles
            .SelectMany(ur => ur.Role.RoleModuleOperations)
            .Where(rmo => (rmo.EsActivo ?? true)
                && rmo.ModuleOperation != null
                && (rmo.ModuleOperation.EsActivo ?? true)
                && rmo.ModuleOperation.Module != null
                && (rmo.ModuleOperation.Module.EsActivo ?? true)
                && rmo.ModuleOperation.Module.Sistema != null
                && string.Equals(rmo.ModuleOperation.Module.Sistema.Codigo, DosierRoles.SystemCode, StringComparison.OrdinalIgnoreCase)
                && rmo.ModuleOperation.Operation != null)
            .Select(rmo => $"{rmo.ModuleOperation.Module.Nombre}:{rmo.ModuleOperation.Operation.NombreOperacion}".ToLowerInvariant())
            .Distinct()
            .ToList();

        var metadata = await _context.DocUsuariosMetadata.FirstOrDefaultAsync(m => m.IdUsuario == user.IdUsuario);
        if (metadata != null)
        {
            metadata.FechaUltimoAcceso = DateTime.Now;
            await _context.SaveChangesAsync();
        }
        else
        {
            metadata = new DocUsuarioMetadata
            {
                IdUsuario = user.IdUsuario,
                Uuid = Guid.NewGuid(),
                Version = 1,
                FechaUltimoAcceso = DateTime.Now
            };
            _context.DocUsuariosMetadata.Add(metadata);
            await _context.SaveChangesAsync();
        }

        var roleCodes = userRoles.Select(ur => DosierRoles.Normalize(ur.Role.CodigoRol)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();

        // Claim SSO de sistemas SIGAFI: refleja todos los sistemas donde el usuario posee permisos activos
        var sistemas = allActiveUserRoles
            .SelectMany(ur => ur.Role.RoleModuleOperations)
            .Where(rmo => (rmo.EsActivo ?? true)
                && rmo.ModuleOperation != null
                && (rmo.ModuleOperation.EsActivo ?? true)
                && rmo.ModuleOperation.Module != null
                && (rmo.ModuleOperation.Module.EsActivo ?? true)
                && rmo.ModuleOperation.Module.Sistema != null)
            .Select(rmo => rmo.ModuleOperation.Module.Sistema.Codigo.ToLowerInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        if (roleCodes.Count > 0 && !sistemas.Contains(DosierRoles.SystemCode, StringComparer.OrdinalIgnoreCase))
        {
            sistemas.Add(DosierRoles.SystemCode);
        }

        var systemsClaim = string.Join(",", sistemas);

        var idTerminoVigente = await _context.PdTerminosCondiciones
            .AsNoTracking()
            .Where(t => t.EsVigente == 1)
            .Select(t => t.IdTermino)
            .FirstOrDefaultAsync();
        if (idTerminoVigente <= 0) idTerminoVigente = 1;

        var hasAcceptedLopdp = await _context.PdAceptacionesUsuarios
            .AsNoTracking()
            .AnyAsync(a => a.IdUsuario == user.IdSigafi && a.IdTermino == idTerminoVigente);

        var response = new AuthResponse
        {
            IdReferencia = user.IdSigafi.Trim(),
            IdUsuario = user.IdUsuario,
            UserUuid = metadata?.Uuid.ToString() ?? "",
            Usuario = user.IdSigafi,
            NombreCompleto = user.Nombre ?? "",
            Role = userRoles.FirstOrDefault()?.Role?.Nombre ?? "Usuario",
            Roles = userRoles.Select(ur => ur.Role.Nombre).ToList(),
            RoleCodes = roleCodes,
            TipoUsuario = user.TablaSigafi,
            Permissions = permissions,
            Administrador = roleCodes.Contains(DosierRoles.Admin, StringComparer.OrdinalIgnoreCase),
            Email = user.EmailInstitucional ?? "",
            Sistemas = systemsClaim,
            AceptoLopdp = hasAcceptedLopdp
        };

        response.Token = _tokenService.GenerateToken(response);
        response.RefreshToken = _tokenService.GenerateRefreshToken(response.IdReferencia);
        return response;
    }

    public async Task<AuthResponse?> RefreshAuthResponseAsync(string username)
    {
        var user = await _context.Users.FirstOrDefaultAsync(u => u.IdSigafi == username && u.Activo);
        if (user == null) return null;
        return await GetAuthResponseAsync(user);
    }

    public async Task<AuthResponse?> GetAuthResponseForUserByIdAsync(int idUsuario)
    {
        var user = await _context.Users.FirstOrDefaultAsync(u => u.IdUsuario == idUsuario && u.Activo);
        if (user == null) return null;
        return await GetAuthResponseAsync(user);
    }

    // ── DELEGACIÓN DE SUBSERVICIOS (FACHADA) ───────────────────────────────────

    public Task<AuthResponse?> LoginWithMicrosoftAsync(MicrosoftLoginRequest request)
        => _microsoftAuthService.LoginWithMicrosoftAsync(request);

    public Task<PasswordRecoveryRequestResult> RequestPasswordRecoveryAsync(string identificador, string? cedula, string? ipAddress)
        => _passwordRecoveryService.RequestPasswordRecoveryAsync(identificador, cedula, ipAddress);

    public Task<PasswordRecoveryValidationResult> ValidatePasswordRecoveryTokenAsync(string plainToken, string? ipAddress)
        => _passwordRecoveryService.ValidatePasswordRecoveryTokenAsync(plainToken, ipAddress);

    public Task<bool> RevertSuspiciousPasswordChangeAsync(string plainToken, string newPassword, string? ipAddress)
        => _passwordRecoveryService.RevertSuspiciousPasswordChangeAsync(plainToken, newPassword, ipAddress);

    public Task<bool> ResetPasswordWithRecoveryTokenAsync(string plainToken, string newPassword, string? ipAddress)
        => _passwordRecoveryService.ResetPasswordWithRecoveryTokenAsync(plainToken, newPassword, ipAddress);

    public async Task<(int? IdUsuario, bool AceptoLopdp)> GetUserStatusAsync(string idReferencia)
    {
        var dbUser = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.IdSigafi == idReferencia);
        if (dbUser == null) return (null, false);

        // Verificación institucional centralizada de LOPDP en SIGAFI (pd_aceptaciones_usuarios)
        var idTerminoVigente = await _context.PdTerminosCondiciones
            .AsNoTracking()
            .Where(t => t.EsVigente == 1)
            .Select(t => t.IdTermino)
            .FirstOrDefaultAsync();
        if (idTerminoVigente <= 0) idTerminoVigente = 1;

        var aceptoLopdp = await _context.PdAceptacionesUsuarios
            .AsNoTracking()
            .AnyAsync(a => (a.IdUsuario == dbUser.IdSigafi || a.IdUsuario == idReferencia) && a.IdTermino == idTerminoVigente);

        return (dbUser.IdUsuario, aceptoLopdp);
    }
}
