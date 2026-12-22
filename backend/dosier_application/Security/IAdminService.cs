using dosier_application.Security.DTOs;

namespace dosier_application.Security;

public interface IAdminService
{
    Task<PagedResult<UserManagementDto>> GetUsersAsync(
        string? searchTerm, 
        string type = "DOCENTE", 
        int page = 1, 
        int pageSize = 10, 
        string? carrera = null, 
        bool soloConHoras = false, 
        bool soloConInvestigacion = false,
        string estadoEstudiante = "ACTIVO",
        string origenEstudiante = "INSTITUTO",
        string? departamento = null,
        bool? soloElegibles = null);
    Task<List<RoleDto>> GetAvailableRolesAsync();
    Task<List<string>> GetDepartmentsAsync();
    Task<UserMetadataDto?> GetUserMetadataAsync(string userUuid);
    Task<bool> UpdateUserMetadataAsync(string userUuid, UserMetadataDto dto);
    Task<bool> UpdateUserElegibleAsync(int idUsuario, bool elegible);
    Task<bool> AssignRoleAsync(string idUsuario, string roleCode, string userType = "DOCENTE");
    Task<bool> RevokeRoleAsync(string idUsuario, string roleCode, string userType = "DOCENTE");
    Task<List<AuditLogDto>> GetRecentAuditLogsAsync();
    Task<PagedResult<AuditLogDto>> GetAuditLogsPagedAsync(DateTime? from, DateTime? to, string? action, string? modulo, string? searchTerm, int page = 1, int pageSize = 20);
    Task<GobernanzaCurricularDto> GetGobernanzaCurricularAsync(string? idPeriodo = null);
}
