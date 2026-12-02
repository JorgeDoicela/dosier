using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using dosier_domain.Identity.Enums;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Security;

public class PermissionHandler : AuthorizationHandler<PermissionRequirement>
{
    private readonly DosierContext _context;

    public PermissionHandler(DosierContext context)
    {
        _context = context;
    }

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        if (context.User?.Identity?.IsAuthenticated != true) return;

        // Identificador canónico: id_usuario (numérico) o IdSigafi (NameIdentifier / sub). Nunca Identity.Name (NombreCompleto).
        var idUsuarioClaim = context.User.FindFirst("id_usuario")?.Value;
        int.TryParse(idUsuarioClaim, out var idUsuario);

        var idSigafi = context.User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                    ?? context.User.FindFirst("sub")?.Value;

        if (idUsuario <= 0 && string.IsNullOrWhiteSpace(idSigafi)) return;

        var targetPermission = requirement.Permission.Trim().ToLowerInvariant();

        // Validar permiso modular estrictamente aislado al sistema dosier y con todas las relaciones activas
        var query = _context.UserRoles.AsNoTracking()
            .Where(ur => ur.User != null
                && ur.User.Activo
                && (ur.EsActivo ?? true)
                && ur.Role != null
                && (ur.Role.EsActivo ?? true));

        query = idUsuario > 0
            ? query.Where(ur => ur.IdUsuario == idUsuario)
            : query.Where(ur => ur.User.IdSigafi == idSigafi);

        var hasPermission = await query
            .SelectMany(ur => ur.Role.RoleModuleOperations)
            .Where(rmo => (rmo.EsActivo ?? true)
                && rmo.ModuleOperation != null
                && (rmo.ModuleOperation.EsActivo ?? true)
                && rmo.ModuleOperation.Module != null
                && (rmo.ModuleOperation.Module.EsActivo ?? true)
                && rmo.ModuleOperation.Module.Sistema != null
                && rmo.ModuleOperation.Module.Sistema.Codigo.ToLower() == DosierRoles.SystemCode
                && rmo.ModuleOperation.Operation != null)
            .AnyAsync(rmo =>
                (rmo.ModuleOperation.Module.Nombre + ":" + rmo.ModuleOperation.Operation.NombreOperacion).ToLower() == targetPermission);

        if (hasPermission)
        {
            context.Succeed(requirement);
        }
    }
}
