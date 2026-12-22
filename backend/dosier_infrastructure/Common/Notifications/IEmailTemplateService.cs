using System.Collections.Generic;
using System.Threading.Tasks;
using dosier_application.Common.Notifications;

namespace dosier_infrastructure.Common.Notifications
{
    public interface IEmailTemplateService
    {
        Task<IEnumerable<EmailTemplateDto>> GetTemplatesAsync(string? categoria = null, int? idCarrera = null);
        Task<EmailTemplateDto?> GetTemplateByIdAsync(int id);
        Task<EmailTemplateDto?> GetTemplateByCodigoAsync(string codigo);
        Task<EmailTemplateDto> CreateTemplateAsync(EmailTemplateDto dto);
        Task<EmailTemplateDto> UpdateTemplateAsync(EmailTemplateDto dto);
        Task DeleteTemplateAsync(int id);
        Task<IEnumerable<EmailGrupoDto>> GetGroupsAsync(IReadOnlyCollection<int>? allowedCarreraIds = null, int? idCarrera = null);
        Task<EmailGrupoDto> CreateGroupAsync(SaveEmailGrupoRequest request, int? creadoPor, IReadOnlyCollection<int>? allowedCarreraIds = null);
        Task<EmailGrupoDto> UpdateGroupAsync(int idGrupo, SaveEmailGrupoRequest request, IReadOnlyCollection<int>? allowedCarreraIds = null);
        Task DeleteGroupAsync(int idGrupo, IReadOnlyCollection<int>? allowedCarreraIds = null);
        Task<IEnumerable<EmailHistorialDto>> GetEmailHistoryAsync(int limit = 100, int? filterBySenderUserId = null);
    }
}
