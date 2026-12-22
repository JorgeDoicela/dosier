using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;
using dosier_application.Calendario;

namespace dosier_api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class CalendarioController : ControllerBase
{
    private readonly ICalendarioService _calendarioService;

    public CalendarioController(ICalendarioService calendarioService)
    {
        _calendarioService = calendarioService;
    }

    private async Task<int?> GetCurrentUserIdAsync()
    {
        var idReferencia = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        if (string.IsNullOrEmpty(idReferencia)) return null;
        return await _calendarioService.ResolveUserIdBySigafiAsync(idReferencia);
    }

    private string ResolvePrimaryRole()
    {
        var roles = User.FindAll(ClaimTypes.Role).Select(c => c.Value)
            .Union(User.FindAll("roles").Select(c => c.Value))
            .Distinct().ToList();

        return roles.Contains("dosier_admin") ? "dosier_admin"
             : roles.Contains("dosier_vicerrector") ? "dosier_vicerrector"
             : roles.Contains("dosier_coord_acad") ? "dosier_coord_acad"
             : roles.Contains("dosier_coord_carrera") ? "dosier_coord_carrera"
             : "dosier_docente";
    }

    // ── GET /api/calendario/carreras ─────────────────────────────────────────
    [HttpGet("carreras")]
    public async Task<IActionResult> GetCarrerasUsuario()
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var carreras = await _calendarioService.GetCarrerasUsuarioAsync(idUsuario.Value, ResolvePrimaryRole());
        return Ok(carreras);
    }

    // ── GET /api/calendario/catalogo-planificacion?idCarrera=1 ───────────────
    [HttpGet("catalogo-planificacion")]
    public async Task<IActionResult> GetCatalogoPlanificacion([FromQuery] int? idCarrera = null)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var catalogo = await _calendarioService.GetCatalogoPlanificacionAsync(idUsuario.Value, ResolvePrimaryRole(), idCarrera);
        return Ok(catalogo);
    }

    // ── GET /api/calendario/eventos/{uuid}/cumplimiento ──────────────────────
    [HttpGet("eventos/{uuid}/cumplimiento")]
    public async Task<IActionResult> GetCumplimientoEvento(string uuid)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var cumplimiento = await _calendarioService.GetCumplimientoEventoAsync(uuid, idUsuario.Value, ResolvePrimaryRole());
        if (cumplimiento == null) return NotFound();
        return Ok(cumplimiento);
    }

    // ── POST /api/calendario/eventos/{uuidPadre}/desglosar ───────────────────
    [HttpPost("eventos/{uuidPadre}/desglosar")]
    [Authorize(Roles = "dosier_admin,dosier_vicerrector,dosier_coord_acad,dosier_coord_carrera")]
    public async Task<IActionResult> DesglosarEvento(string uuidPadre, [FromBody] DesglosarEventoRequest request)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var result = await _calendarioService.DesglosarEventoAsync(uuidPadre, request, idUsuario.Value, ResolvePrimaryRole());
        if (result.NotFound) return NotFound(new { message = result.ErrorMessage ?? "Evento superior no encontrado." });
        if (result.Forbidden) return Forbid();
        if (!result.Success) return BadRequest(new { message = result.ErrorMessage ?? "No se pudo desglosar el plazo." });

        return Created("", new { uuid = result.Uuid });
    }

    // ── GET /api/calendario/eventos?desde=2025-09-01&hasta=2025-09-30&idCarrera=1 ──
    [HttpGet("eventos")]
    public async Task<IActionResult> GetEventos([FromQuery] DateOnly desde, [FromQuery] DateOnly hasta, [FromQuery] int? idCarrera = null)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var eventos = await _calendarioService.GetEventosAsync(desde, hasta, ResolvePrimaryRole(), idUsuario.Value, idCarrera);
        return Ok(eventos);
    }

    // ── CRUD Eventos de Usuario (Tareas y Eventos personales/carrera/instituto) ──

    [HttpPost("usuario/eventos")]
    public async Task<IActionResult> CreateUsuarioEvento([FromBody] EventoNormativoDto dto)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var result = await _calendarioService.CreateEventoValidadoAsync(dto, idUsuario.Value, ResolvePrimaryRole());
        if (result.Forbidden) return Forbid();
        if (!result.Success) return BadRequest(new { message = result.ErrorMessage ?? "No se pudo crear el evento." });

        return Created("", new { uuid = result.Uuid });
    }

    // Actualizar un evento de usuario
    [HttpPut("usuario/eventos/{uuid}")]
    public async Task<IActionResult> UpdateUsuarioEvento(string uuid, [FromBody] EventoNormativoDto dto)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var result = await _calendarioService.UpdateEventoValidadoAsync(uuid, dto, idUsuario.Value, ResolvePrimaryRole());
        if (result.NotFound) return NotFound();
        if (result.Forbidden) return Forbid();
        if (!result.Success) return BadRequest(new { message = result.ErrorMessage ?? "No se pudo actualizar el evento." });

        return Ok(new { message = "Evento de usuario actualizado." });
    }

    // Eliminar un evento de usuario
    [HttpDelete("usuario/eventos/{uuid}")]
    public async Task<IActionResult> DeleteUsuarioEvento(string uuid)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var result = await _calendarioService.DeleteUsuarioEventoAsync(uuid, idUsuario.Value, ResolvePrimaryRole());
        if (result == null) return NotFound();
        if (result == false) return Forbid();

        return Ok(new { message = "Evento de usuario eliminado." });
    }

    // ── CRUD Normativos (Administradores y Autoridades Institucionales) ──────
    [HttpGet("normativos")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetNormativos()
    {
        var result = await _calendarioService.GetNormativosAsync();
        return Ok(result);
    }

    // ── POST /api/calendario/normativos ──────────────────────────────────────
    [HttpPost("normativos")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> CreateNormativo([FromBody] EventoNormativoDto dto)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var result = await _calendarioService.CreateEventoValidadoAsync(dto, idUsuario.Value, ResolvePrimaryRole());
        if (result.Forbidden) return Forbid();
        if (!result.Success) return BadRequest(new { message = result.ErrorMessage ?? "No se pudo crear el hito normativo." });
        return CreatedAtAction(nameof(GetNormativos), new { }, new { uuid = result.Uuid });
    }

    // ── PUT /api/calendario/normativos/{uuid} ────────────────────────────────
    [HttpPut("normativos/{uuid}")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> UpdateNormativo(string uuid, [FromBody] EventoNormativoDto dto)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var result = await _calendarioService.UpdateEventoValidadoAsync(uuid, dto, idUsuario.Value, ResolvePrimaryRole());
        if (result.NotFound) return NotFound();
        if (result.Forbidden) return Forbid();
        if (!result.Success) return BadRequest(new { message = result.ErrorMessage ?? "No se pudo actualizar el hito normativo." });
        return Ok(new { message = "Hito normativo actualizado." });
    }

    // ── DELETE /api/calendario/normativos/{uuid} ─────────────────────────────
    [HttpDelete("normativos/{uuid}")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> DeleteNormativo(string uuid)
    {
        var idUsuario = await GetCurrentUserIdAsync();
        if (idUsuario == null) return Unauthorized();

        var result = await _calendarioService.DeleteUsuarioEventoAsync(uuid, idUsuario.Value, ResolvePrimaryRole());
        if (result == null) return NotFound();
        if (result == false) return Forbid();
        return Ok(new { message = "Hito normativo eliminado." });
    }
}
