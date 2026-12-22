using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using dosier_application.Security;
using dosier_application.Security.DTOs;
using dosier_domain.Identity.Enums;

namespace dosier_api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AdminController : ControllerBase
{
    private readonly IAdminService _adminService;

    public AdminController(IAdminService adminService)
    {
        _adminService = adminService;
    }

    [HttpGet("users")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetUsers(
        [FromQuery] string? search, 
        [FromQuery] string type = "DOCENTE", 
        [FromQuery] int page = 1, 
        [FromQuery] int pageSize = 10,
        [FromQuery] string? carrera = null,
        [FromQuery] bool soloConHoras = false,
        [FromQuery] bool soloConInvestigacion = false,
        [FromQuery] string estadoEstudiante = "ACTIVO",
        [FromQuery] string origenEstudiante = "INSTITUTO",
        [FromQuery] string? departamento = null,
        [FromQuery] bool? soloElegibles = null)
    {
        var result = await _adminService.GetUsersAsync(
            search, 
            type, 
            page, 
            pageSize, 
            carrera, 
            soloConHoras, 
            soloConInvestigacion,
            estadoEstudiante, 
            origenEstudiante,
            departamento,
            soloElegibles);
        return Ok(result);
    }

    [HttpGet("gobernanza-carreras")]
    [Authorize(Roles = "dosier_admin,dosier_docente,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetGobernanzaCarreras([FromQuery] string? idPeriodo = null)
    {
        var result = await _adminService.GetGobernanzaCurricularAsync(idPeriodo);
        return Ok(result);
    }

    [HttpGet("roles")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetRoles()
    {
        var roles = await _adminService.GetAvailableRolesAsync();
        return Ok(roles);
    }

    [HttpGet("departments")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetDepartments()
    {
        var departments = await _adminService.GetDepartmentsAsync();
        return Ok(departments);
    }

    [HttpGet("users/{userUuid}/metadata")]
    [HttpGet("metadata/{userUuid}")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> GetUserMetadata(string userUuid)
    {
        var metadata = await _adminService.GetUserMetadataAsync(userUuid);
        if (metadata == null) return NotFound("Metadatos no encontrados");
        return Ok(metadata);
    }

    [HttpPut("users/{userUuid}/metadata")]
    [HttpPut("metadata/{userUuid}")]
    [Authorize(Roles = "dosier_admin")]
    public async Task<IActionResult> UpdateUserMetadata(string userUuid, [FromBody] UserMetadataDto dto)
    {
        var result = await _adminService.UpdateUserMetadataAsync(userUuid, dto);
        if (!result) return BadRequest("No se pudo actualizar los metadatos");
        return Ok(new { message = "Metadatos actualizados con éxito" });
    }

    [HttpPatch("users/{idUsuario:int}/elegible")]
    [Authorize(Roles = "dosier_admin,dosier_coord_acad,dosier_vicerrector")]
    public async Task<IActionResult> UpdateUserElegible(int idUsuario, [FromBody] UpdateElegibleRequest request)
    {
        var result = await _adminService.UpdateUserElegibleAsync(idUsuario, request.Elegible);
        if (!result) return NotFound(new { message = "Usuario no encontrado." });
        return Ok(new { id_usuario = idUsuario, elegible = request.Elegible });
    }

    [HttpPost("users/{idUsuario}/roles/{roleCode}")]
    [Authorize(Roles = "dosier_admin")]
    public async Task<IActionResult> AssignRole(string idUsuario, string roleCode, [FromQuery] string userType = "DOCENTE")
    {
        var result = await _adminService.AssignRoleAsync(idUsuario, roleCode, userType);
        if (!result) return BadRequest("No se pudo asignar el rol");
        return Ok(new { message = "Rol asignado con éxito" });
    }

    [HttpPost("roles/assign")]
    [Authorize(Roles = "dosier_admin")]
    public async Task<IActionResult> AssignRoleLegacy([FromBody] RoleActionRequest request)
    {
        var roleIdentifier = !string.IsNullOrEmpty(request.RoleCode) ? request.RoleCode : request.RoleName;
        if (string.IsNullOrEmpty(request.IdUsuario) || string.IsNullOrEmpty(roleIdentifier))
        {
            return BadRequest(new { message = "Datos incompletos" });
        }
        var result = await _adminService.AssignRoleAsync(request.IdUsuario, roleIdentifier, request.UserType);
        if (!result) return BadRequest("No se pudo asignar el rol");
        return Ok(new { message = "Rol asignado con éxito" });
    }

    [HttpDelete("users/{idUsuario}/roles/{roleCode}")]
    [Authorize(Roles = "dosier_admin")]
    public async Task<IActionResult> RevokeRole(string idUsuario, string roleCode, [FromQuery] string userType = "DOCENTE")
    {
        var result = await _adminService.RevokeRoleAsync(idUsuario, roleCode, userType);
        if (!result) return BadRequest("No se pudo revocar el rol");
        return Ok(new { message = "Rol revocado con éxito" });
    }

    [HttpPost("roles/revoke")]
    [Authorize(Roles = "dosier_admin")]
    public async Task<IActionResult> RevokeRoleLegacy([FromBody] RoleActionRequest request)
    {
        var roleIdentifier = !string.IsNullOrEmpty(request.RoleCode) ? request.RoleCode : request.RoleName;
        if (string.IsNullOrEmpty(request.IdUsuario) || string.IsNullOrEmpty(roleIdentifier))
        {
            return BadRequest(new { message = "Datos incompletos" });
        }
        var result = await _adminService.RevokeRoleAsync(request.IdUsuario, roleIdentifier, request.UserType);
        if (!result) return BadRequest("No se pudo revocar el rol");
        return Ok(new { message = "Rol revocado con éxito" });
    }

    [HttpGet("audit-logs/recent")]
    [HttpGet("audit")]
    [Authorize(Roles = "dosier_admin")]
    public async Task<IActionResult> GetRecentAuditLogs()
    {
        var logs = await _adminService.GetRecentAuditLogsAsync();
        return Ok(logs);
    }

    [HttpGet("audit-logs")]
    [HttpGet("audit/advanced")]
    [Authorize(Roles = "dosier_admin")]
    public async Task<IActionResult> GetAuditLogsPaged(
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        [FromQuery] string? action,
        [FromQuery] string? modulo,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        var logs = await _adminService.GetAuditLogsPagedAsync(from, to, action, modulo, search, page, pageSize);
        return Ok(logs);
    }

}
