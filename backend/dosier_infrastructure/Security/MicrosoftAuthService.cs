using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using dosier_domain.Identity.Entities;
using dosier_domain.Identity.Enums;
using dosier_infrastructure.data.models;
using dosier_application.Curriculum.Interfaces;
using dosier_application.Security;
using dosier_application.Security.DTOs;
using Microsoft.Extensions.DependencyInjection;

namespace dosier_infrastructure.Security;

public class MicrosoftAuthService : IMicrosoftAuthService
{
    private static readonly ConcurrentDictionary<string, ConfigurationManager<OpenIdConnectConfiguration>> OidcConfigManagers = new();

    private readonly DosierContext _context;
    private readonly IConfiguration _configuration;
    private readonly IAuditService _auditService;
    private readonly IServiceProvider _serviceProvider;
    private readonly IHostEnvironment _environment;

    public MicrosoftAuthService(
        DosierContext context,
        IConfiguration configuration,
        IAuditService auditService,
        IServiceProvider serviceProvider,
        IHostEnvironment environment)
    {
        _context = context;
        _configuration = configuration;
        _auditService = auditService;
        _serviceProvider = serviceProvider;
        _environment = environment;
    }

    public async Task<AuthResponse?> LoginWithMicrosoftAsync(MicrosoftLoginRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.IdToken))
            return null;

        string email;
        string fullName;

        // Simulación local de Microsoft SSO permitida únicamente en entorno Development
        if (request.IdToken.StartsWith("mock-email:", StringComparison.OrdinalIgnoreCase))
        {
            if (!_environment.IsDevelopment())
            {
                await _auditService.LogActionAsync(
                    0,
                    "LOGIN_DENIED",
                    "Intento rechazado de uso de token Microsoft simulado (mock-email) fuera del entorno de desarrollo.",
                    "SEGURIDAD");
                return null;
            }

            var parts = request.IdToken.Split(':');
            email = (parts.Length > 1 ? parts[1] : "docente.test@istpet.edu.ec").Trim().ToLowerInvariant();
            fullName = (parts.Length > 2 ? parts[2] : "Docente Pruebas Microsoft").Trim();
        }
        else
        {
            try
            {
                var validated = await ValidateMicrosoftTokenAsync(request.IdToken);
                if (validated == null)
                {
                    return null;
                }
                email = validated.Value.Email;
                fullName = validated.Value.Name;
            }
            catch (Exception ex)
            {
                await _auditService.LogActionAsync(0, "LOGIN_FAILED", $"Fallo en validación de token Microsoft: {ex.Message}", "SEGURIDAD");
                return null;
            }
        }

        if (string.IsNullOrWhiteSpace(email))
            return null;

        var emailPrefix = email.Contains('@') ? email.Split('@')[0] : email;

        // Obtener el servicio AuthService de manera diferida
        using var scope = _serviceProvider.CreateScope();
        var authService = scope.ServiceProvider.GetRequiredService<IAuthService>();

        // 1. Buscar en usuarios de DOSIER
        var user = await _context.Users.FirstOrDefaultAsync(u =>
            u.Activo &&
            ((u.EmailInstitucional != null && u.EmailInstitucional.ToLower() == email) ||
             u.IdSigafi.ToLower() == email ||
             u.IdSigafi.ToLower() == emailPrefix));

        if (user == null)
        {
            // 2. Intentar buscar en Profesores para JIT Provisioning
            var profesor = await _context.Profesores
                .AsNoTracking()
                .FirstOrDefaultAsync(p =>
                (p.Activo == 1 || p.Activo == null) &&
                ((p.EmailInstitucional != null && p.EmailInstitucional.ToLower() == email) ||
                 (p.Email != null && p.Email.ToLower() == email) ||
                 p.IdProfesor.Trim() == emailPrefix));

            if (profesor != null)
            {
                string name = $"{profesor.PrimerNombre} {profesor.SegundoNombre} {profesor.PrimerApellido} {profesor.SegundoApellido}".Replace("  ", " ").Trim();
                if (string.IsNullOrEmpty(name)) name = fullName;

                user = await authService.ProvisionUserAsync(emailPrefix, name, Guid.NewGuid().ToString("N"), "profesor", profesor.IdProfesor.Trim());
                await _auditService.LogActionAsync(user.IdUsuario, "LOGIN", "Inicio de sesión exitoso (JIT Profesor vía Microsoft SSO)", "SEGURIDAD");
            }
        }
        else
        {
            // Restricción institucional: En DOSIER solo ingresa personal docente, autoridades o usuarios con rol dosier_* activo.
            if (user.TablaSigafi == "alumno")
            {
                var tieneRolDosier = await _context.UserRoles.AsNoTracking()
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

                var esProfesorActivo = await _context.Profesores.AsNoTracking()
                    .AnyAsync(p => p.IdProfesor == user.IdSigafi && (p.Activo == 1 || p.Activo == null));

                var autResolver = _serviceProvider.GetService<IAutoridadCurricularResolver>();
                var esAutoridad = autResolver != null
                    ? await autResolver.EsAutoridadActivaAsync(user.IdSigafi)
                    : await _context.DocAutoridadesCurriculares.AsNoTracking()
                        .AnyAsync(a => a.IdSigafi == user.IdSigafi && a.EsActivo);

                if (!tieneRolDosier && !esProfesorActivo && !esAutoridad)
                {
                    await _auditService.LogActionAsync(user.IdUsuario, "LOGIN_DENIED", "Acceso denegado: estudiante no autorizado vía Microsoft SSO en DOSIER", "SEGURIDAD");
                    return null;
                }
            }

            // Registrar auditoría de login autorizado
            await _auditService.LogActionAsync(user.IdUsuario, "LOGIN", "Inicio de sesión exitoso (Usuario DOSIER vía Microsoft SSO)", "SEGURIDAD");
        }

        // Si no se encuentra/provisiona el usuario, se bloquea el acceso retornando null
        if (user == null)
        {
            return null;
        }

        return await authService.GetAuthResponseForUserByIdAsync(user.IdUsuario);
    }

    private async Task<(string Email, string Name)?> ValidateMicrosoftTokenAsync(string idToken)
    {
        var clientId = _configuration["Authentication:Microsoft:ClientId"]?.Trim();
        var tenantId = _configuration["Authentication:Microsoft:TenantId"]?.Trim();
        if (string.IsNullOrWhiteSpace(tenantId))
            tenantId = "common";

        if (string.IsNullOrWhiteSpace(clientId) ||
            clientId.Contains("YOUR_", StringComparison.OrdinalIgnoreCase) ||
            clientId.Equals("placeholder", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("La autenticación con Microsoft no está configurada en el servidor (falta Authentication:Microsoft:ClientId).");
        }

        var stsDiscoveryEndpoint = $"https://login.microsoftonline.com/{tenantId}/v2.0/.well-known/openid-configuration";

        var configurationManager = OidcConfigManagers.GetOrAdd(
            stsDiscoveryEndpoint,
            endpoint => new ConfigurationManager<OpenIdConnectConfiguration>(
                endpoint,
                new OpenIdConnectConfigurationRetriever(),
                new HttpDocumentRetriever { RequireHttps = true }
            ));

        var config = await configurationManager.GetConfigurationAsync(CancellationToken.None);

        var isMultiTenantAlias = tenantId.Equals("common", StringComparison.OrdinalIgnoreCase)
            || tenantId.Equals("organizations", StringComparison.OrdinalIgnoreCase)
            || tenantId.Equals("consumers", StringComparison.OrdinalIgnoreCase);

        var validationParameters = new TokenValidationParameters
        {
            ValidateAudience = true,
            ValidAudience = clientId,
            ValidateIssuer = !isMultiTenantAlias,
            ValidIssuers = new[]
            {
                $"https://login.microsoftonline.com/{tenantId}/v2.0",
                $"https://sts.windows.net/{tenantId}/"
            },
            IssuerSigningKeys = config.SigningKeys,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(5)
        };

        var tokenHandler = new JwtSecurityTokenHandler();
        try
        {
            var principal = tokenHandler.ValidateToken(idToken, validationParameters, out SecurityToken validatedToken);

            var email = principal.FindFirst("preferred_username")?.Value
                     ?? principal.FindFirst("email")?.Value
                     ?? principal.FindFirst(ClaimTypes.Email)?.Value
                     ?? principal.FindFirst("upn")?.Value
                     ?? principal.FindFirst(ClaimTypes.Upn)?.Value;

            var name = principal.FindFirst("name")?.Value
                    ?? $"{principal.FindFirst(ClaimTypes.GivenName)?.Value} {principal.FindFirst(ClaimTypes.Surname)?.Value}".Trim();

            if (string.IsNullOrWhiteSpace(email))
            {
                return null;
            }

            return (email.Trim().ToLowerInvariant(), name ?? string.Empty);
        }
        catch (Exception ex)
        {
            throw new SecurityTokenException("El token de Microsoft no es válido o ha expirado.", ex);
        }
    }
}
