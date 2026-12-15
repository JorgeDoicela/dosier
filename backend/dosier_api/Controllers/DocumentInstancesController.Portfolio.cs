using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Dosier.Application.Common.Documents;

namespace dosier_api.Controllers;

public partial class DocumentInstancesController
{
    [HttpGet("portfolio/templates")]
    [Authorize]
    public async Task<IActionResult> GetPortfolioTemplates([FromQuery] string? scopeType = null, CancellationToken ct = default)
    {
        var portfolio = HttpContext.RequestServices.GetRequiredService<IDocumentPortfolioService>();
        var items = await portfolio.GetTemplateCatalogAsync(scopeType, ct);
        return Ok(items);
    }

    [HttpGet("portfolio/expediente/{idExpediente:int}")]
    [Authorize]
    public async Task<IActionResult> GetExpedientePortfolio(int idExpediente, CancellationToken ct = default)
    {
        var portfolio = HttpContext.RequestServices.GetRequiredService<IDocumentPortfolioService>();
        var result = await portfolio.GetExpedientePortfolioAsync(idExpediente, ct);
        if (result == null) return NotFound(new { message = "Expediente curricular no encontrado." });
        return Ok(result);
    }

    [HttpGet("portfolio/scope")]
    [Authorize]
    public async Task<IActionResult> GetScopeDocuments(
        [FromQuery] string scopeType = "DOCENTE",
        [FromQuery] string? idPeriodo = null,
        [FromQuery] int? idCarrera = null,
        [FromQuery] string? idDocente = null,
        CancellationToken ct = default)
    {
        var portfolio = HttpContext.RequestServices.GetRequiredService<IDocumentPortfolioService>();
        var (_, callerSigafi, roles) = await ResolveCallerAsync(ct);

        bool isAuthority = roles.Any(r =>
            r.Equals("dosier_admin", StringComparison.OrdinalIgnoreCase) ||
            r.Equals("dosier_vicerrector", StringComparison.OrdinalIgnoreCase) ||
            r.Equals("dosier_coord_acad", StringComparison.OrdinalIgnoreCase) ||
            r.Equals("dosier_coord_carrera", StringComparison.OrdinalIgnoreCase));

        string? effectiveDocente = string.Equals(scopeType, "DOCENTE", StringComparison.OrdinalIgnoreCase) && !isAuthority
            ? callerSigafi
            : idDocente;

        var items = await portfolio.GetScopeDocumentsAsync(scopeType, idPeriodo, idCarrera, effectiveDocente, ct);
        return Ok(items);
    }

    [HttpPost("portfolio")]
    [Authorize]
    public async Task<IActionResult> CreatePortfolioInstance(
        [FromBody] CreatePortfolioInstanceRequest request,
        CancellationToken ct = default)
    {
        var portfolio = HttpContext.RequestServices.GetRequiredService<IDocumentPortfolioService>();
        var (idUsuario, idSigafi, _) = await ResolveCallerAsync(ct);
        if (!idUsuario.HasValue) return Unauthorized();

        var result = await portfolio.CreatePortfolioInstanceAsync(request, idUsuario.Value, idSigafi, ct);
        if (!result.Success)
            return BadRequest(new { message = result.Error });

        return Created("", result);
    }

    [HttpPost("{uuid}/sync-parent")]
    [Authorize]
    public async Task<IActionResult> SyncFromParent(
        string uuid,
        [FromQuery] bool overwrite = false,
        CancellationToken ct = default)
    {
        var portfolio = HttpContext.RequestServices.GetRequiredService<IDocumentPortfolioService>();
        var result = await portfolio.SyncFromParentAsync(uuid, overwrite, ct);
        if (!result.Success)
            return BadRequest(new { message = result.Error });

        return Ok(result);
    }

    [HttpGet("portfolio/tray")]
    [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetPortfolioTray(
        [FromQuery] string? templateCode = null,
        [FromQuery] string? idPeriodo = null,
        [FromQuery] int? idCarrera = null,
        [FromQuery] string? workflowState = null,
        CancellationToken ct = default)
    {
        var portfolio = HttpContext.RequestServices.GetRequiredService<IDocumentPortfolioService>();
        var items = await portfolio.GetPortfolioTrayAsync(templateCode, idPeriodo, idCarrera, workflowState, ct);
        return Ok(items);
    }

    [HttpGet("portfolio/analytics")]
    [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetPortfolioAnalytics(
        [FromQuery] string? idPeriodo = null,
        [FromQuery] int? idCarrera = null,
        CancellationToken ct = default)
    {
        var portfolio = HttpContext.RequestServices.GetRequiredService<IDocumentPortfolioService>();
        var items = await portfolio.GetPortfolioAnalyticsAsync(idPeriodo, idCarrera, ct);
        return Ok(items);
    }
}
