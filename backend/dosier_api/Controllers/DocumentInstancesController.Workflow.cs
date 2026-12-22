using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Dosier.Application.Common.Documents;
using dosier_infrastructure.data.models;

namespace dosier_api.Controllers;

public partial class DocumentInstancesController
{
    private async Task<(int? IdUsuario, string? IdSigafi, List<string> Roles)> ResolveCallerAsync(CancellationToken ct)
    {
        var db = HttpContext.RequestServices.GetRequiredService<DosierContext>();
        var idSigafi = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                       ?? User.FindFirst("id_sigafi")?.Value;
        var userIdClaim = User.FindFirst("id_usuario")?.Value ?? User.FindFirst("sub")?.Value;
        int? idUsuario = int.TryParse(userIdClaim, out var parsed) ? parsed : null;

        if (!idUsuario.HasValue && !string.IsNullOrWhiteSpace(idSigafi))
        {
            idUsuario = await db.Users.AsNoTracking()
                .Where(u => u.IdSigafi == idSigafi)
                .Select(u => (int?)u.IdUsuario)
                .FirstOrDefaultAsync(ct);
        }

        if (string.IsNullOrWhiteSpace(idSigafi) && idUsuario.HasValue)
        {
            idSigafi = await db.Users.AsNoTracking()
                .Where(u => u.IdUsuario == idUsuario.Value)
                .Select(u => u.IdSigafi)
                .FirstOrDefaultAsync(ct);
        }

        var roles = User.FindAll(ClaimTypes.Role).Select(c => c.Value)
            .Union(User.FindAll("roles").Select(c => c.Value))
            .Distinct()
            .ToList();

        return (idUsuario, idSigafi, roles);
    }

    [HttpGet("{uuid}/capabilities")]
    [Authorize]
    public async Task<IActionResult> GetCapabilities(string uuid, CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var caps = await workflow.GetCapabilitiesAsync(uuid, idUsuario.Value, idSigafi, roles, ct);
        if (caps == null) return NotFound(new { message = "Instancia documental no encontrada." });
        return Ok(caps);
    }

    [HttpGet("{uuid}/validate")]
    [Authorize]
    public async Task<IActionResult> ValidateInstance(string uuid, CancellationToken ct)
    {
        var accessPolicy = HttpContext.RequestServices.GetRequiredService<IDocumentAccessPolicy>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();
        if (!await accessPolicy.CanReadAsync(uuid, idUsuario.Value, idSigafi, roles, ct))
            return Forbid();

        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var result = await workflow.ValidateInstanceAsync(uuid, ct);
        if (result == null) return NotFound(new { message = "Instancia documental no encontrada." });
        return Ok(result);
    }

    [HttpPatch("{uuid}/workflow")]
    [Authorize]
    public async Task<IActionResult> TransitionWorkflow(string uuid, [FromBody] TransitionWorkflowRequest request, CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var result = await workflow.TransitionStateAsync(uuid, request, idUsuario.Value, idSigafi, roles, ct);
        if (!result.Success)
            return BadRequest(new { message = result.Error, validation_errors = result.ValidationErrors });

        return Ok(result);
    }

    [HttpGet("{uuid}/observaciones")]
    [Authorize]
    public async Task<IActionResult> GetObservaciones(string uuid, CancellationToken ct)
    {
        var accessPolicy = HttpContext.RequestServices.GetRequiredService<IDocumentAccessPolicy>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();
        if (!await accessPolicy.CanReadAsync(uuid, idUsuario.Value, idSigafi, roles, ct))
            return Forbid();

        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var items = await workflow.GetObservacionesAsync(uuid, ct);
        return Ok(items);
    }

    [HttpPost("{uuid}/observaciones")]
    [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> AddObservacion(string uuid, [FromBody] CreateObservacionRequest request, CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var created = await workflow.AddObservacionAsync(uuid, request, idUsuario.Value, idSigafi, roles, ct);
        if (created == null) return Forbid();
        return Created("", created);
    }

    [HttpPatch("{uuid}/observaciones/{obsUuid}/subsanar")]
    [Authorize]
    public async Task<IActionResult> SubsanarObservacion(
        string uuid,
        string obsUuid,
        [FromBody] Dosier.Application.Common.Documents.SubsanarObservacionRequest request,
        CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var ok = await workflow.SubsanarObservacionAsync(uuid, obsUuid, request, idUsuario.Value, idSigafi, roles, ct);
        if (!ok) return NotFound(new { message = "Observación no encontrada o sin permisos para subsanar." });
        return Ok(new { message = "Observación marcada como subsanada." });
    }

    [HttpDelete("{uuid}/observaciones/{idObservacion:int}")]
    [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> DeleteObservacion(string uuid, int idObservacion, CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var ok = await workflow.DeleteObservacionAsync(uuid, idObservacion, idUsuario.Value, idSigafi, roles, ct);
        if (!ok) return NotFound(new { message = "Observación no encontrada o sin permisos para eliminar." });
        return Ok(new { message = "Observación eliminada correctamente." });
    }

    [HttpGet("{uuid}/trazabilidad")]
    [Authorize]
    public async Task<IActionResult> GetTrazabilidad(string uuid, CancellationToken ct)
    {
        var accessPolicy = HttpContext.RequestServices.GetRequiredService<IDocumentAccessPolicy>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();
        if (!await accessPolicy.CanReadAsync(uuid, idUsuario.Value, idSigafi, roles, ct))
            return Forbid();

        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var items = await workflow.GetTrazabilidadAsync(uuid, ct);
        return Ok(items);
    }

    [HttpGet("{uuid}/colaboradores")]
    [Authorize]
    public async Task<IActionResult> GetColaboradores(string uuid, CancellationToken ct)
    {
        var accessPolicy = HttpContext.RequestServices.GetRequiredService<IDocumentAccessPolicy>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();
        if (!await accessPolicy.CanReadAsync(uuid, idUsuario.Value, idSigafi, roles, ct))
            return Forbid();

        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var items = await workflow.GetColaboradoresAsync(uuid, ct);
        return Ok(items);
    }

    [HttpPost("{uuid}/colaboradores")]
    [Authorize]
    public async Task<IActionResult> InviteColaborador(string uuid, [FromBody] InviteColaboradorRequest request, CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var created = await workflow.InviteColaboradorAsync(uuid, request, idUsuario.Value, idSigafi, roles, ct);
        if (created == null) return Forbid();
        return Created("", created);
    }

    [HttpPatch("{uuid}/colaboradores/responder")]
    [Authorize]
    public async Task<IActionResult> RespondColaboracion(string uuid, [FromBody] RespondColaboracionRequest request, CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (_, idSigafi, _) = await ResolveCallerAsync(ct);
        if (string.IsNullOrWhiteSpace(idSigafi)) return Unauthorized();

        var ok = await workflow.RespondColaboracionAsync(uuid, request, idSigafi, ct);
        if (!ok) return NotFound(new { message = "Invitación de colaboración no encontrada." });
        return Ok(new { message = request.Aceptar ? "Colaboración aceptada." : "Colaboración rechazada." });
    }

    [HttpDelete("{uuid}/colaboradores/{idColaborador:int}")]
    [Authorize]
    public async Task<IActionResult> RemoveColaborador(string uuid, int idColaborador, CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (idUsuario, idSigafi, roles) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var ok = await workflow.RemoveColaboradorAsync(uuid, idColaborador, idUsuario.Value, idSigafi, roles, ct);
        if (!ok) return Forbid();
        return Ok(new { message = "Colaborador retirado correctamente." });
    }

    [HttpGet("colaboradores/mis-invitaciones")]
    [Authorize]
    public async Task<IActionResult> GetMisInvitacionesColaboracion(CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (_, idSigafi, _) = await ResolveCallerAsync(ct);
        if (string.IsNullOrWhiteSpace(idSigafi)) return Ok(Array.Empty<DocumentColaboracionInvitacionDto>());

        var items = await workflow.GetMisInvitacionesColaboracionAsync(idSigafi, ct);
        return Ok(items);
    }

    [HttpGet("colaboradores/mis-colaboraciones")]
    [Authorize]
    public async Task<IActionResult> GetMisColaboracionesActivas(CancellationToken ct)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (_, idSigafi, _) = await ResolveCallerAsync(ct);
        if (string.IsNullOrWhiteSpace(idSigafi)) return Ok(Array.Empty<DocumentColaboracionInvitacionDto>());

        var items = await workflow.GetMisColaboracionesActivasAsync(idSigafi, ct);
        return Ok(items);
    }

    [HttpGet("colaboradores/directorio")]
    [Authorize]
    public async Task<IActionResult> GetDocentesDirectorio([FromQuery] string? q = null, CancellationToken ct = default)
    {
        var workflow = HttpContext.RequestServices.GetRequiredService<IDocumentWorkflowService>();
        var (_, idSigafi, _) = await ResolveCallerAsync(ct);

        var items = await workflow.GetDocentesDirectorioAsync(q, idSigafi, ct);
        return Ok(items);
    }
}
