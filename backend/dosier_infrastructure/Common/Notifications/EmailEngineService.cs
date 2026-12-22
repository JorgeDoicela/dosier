using System.Collections.Generic;
using System.Threading.Tasks;
using dosier_application.Common.Notifications;

namespace dosier_infrastructure.Common.Notifications
{
    public class EmailEngineService : IEmailEngineService
    {
        private readonly IEmailTemplateService _templateService;
        private readonly IEmailSenderSubservice _senderSubservice;

        public EmailEngineService(
            IEmailTemplateService templateService,
            IEmailSenderSubservice senderSubservice)
        {
            _templateService = templateService;
            _senderSubservice = senderSubservice;
        }

        public Task<IEnumerable<EmailTemplateDto>> GetTemplatesAsync(string? categoria = null, int? idCarrera = null) =>
            _templateService.GetTemplatesAsync(categoria, idCarrera);

        public Task<EmailTemplateDto?> GetTemplateByIdAsync(int id) =>
            _templateService.GetTemplateByIdAsync(id);

        public Task<EmailTemplateDto?> GetTemplateByCodigoAsync(string codigo) =>
            _templateService.GetTemplateByCodigoAsync(codigo);

        public Task<EmailTemplateDto> CreateTemplateAsync(EmailTemplateDto dto) =>
            _templateService.CreateTemplateAsync(dto);

        public Task<EmailTemplateDto> UpdateTemplateAsync(EmailTemplateDto dto) =>
            _templateService.UpdateTemplateAsync(dto);

        public Task DeleteTemplateAsync(int id) =>
            _templateService.DeleteTemplateAsync(id);

        public async Task<IEnumerable<EmailGrupoDto>> GetGroupsAsync(EmailActorContext? actor = null, int? idCarrera = null)
        {
            IReadOnlyCollection<int>? allowedCarreras = null;
            if (actor != null)
            {
                var scope = await _senderSubservice.GetScopeAsync(actor);
                if (!scope.IsGlobalScope)
                    allowedCarreras = scope.AllowedCarreraIds;
            }
            return await _templateService.GetGroupsAsync(allowedCarreras, idCarrera);
        }

        public async Task<EmailGrupoDto> CreateGroupAsync(SaveEmailGrupoRequest request, EmailActorContext actor)
        {
            var scope = await _senderSubservice.GetScopeAsync(actor);
            IReadOnlyCollection<int>? allowedCarreras = scope.IsGlobalScope ? null : scope.AllowedCarreraIds;
            return await _templateService.CreateGroupAsync(request, actor.UserId, allowedCarreras);
        }

        public async Task<EmailGrupoDto> UpdateGroupAsync(int idGrupo, SaveEmailGrupoRequest request, EmailActorContext actor)
        {
            var scope = await _senderSubservice.GetScopeAsync(actor);
            IReadOnlyCollection<int>? allowedCarreras = scope.IsGlobalScope ? null : scope.AllowedCarreraIds;
            return await _templateService.UpdateGroupAsync(idGrupo, request, allowedCarreras);
        }

        public async Task DeleteGroupAsync(int idGrupo, EmailActorContext actor)
        {
            var scope = await _senderSubservice.GetScopeAsync(actor);
            IReadOnlyCollection<int>? allowedCarreras = scope.IsGlobalScope ? null : scope.AllowedCarreraIds;
            await _templateService.DeleteGroupAsync(idGrupo, allowedCarreras);
        }

        public Task<IEnumerable<EmailHistorialDto>> GetEmailHistoryAsync(int limit = 100) =>
            _templateService.GetEmailHistoryAsync(limit);

        public async Task<IEnumerable<EmailHistorialDto>> GetEmailHistoryAsync(int limit, EmailActorContext? actor)
        {
            if (actor == null)
            {
                return await _templateService.GetEmailHistoryAsync(limit);
            }

            var scope = await _senderSubservice.GetScopeAsync(actor);
            if (scope.CanViewAllHistory)
            {
                return await _templateService.GetEmailHistoryAsync(limit);
            }

            // Coordinador de Carrera solo puede consultar sus propios correos enviados
            return await _templateService.GetEmailHistoryAsync(limit, actor.UserId ?? -1);
        }

        public Task<bool> SendTemplatedEmailAsync(EmailSendRequest request) =>
            _senderSubservice.SendTemplatedEmailAsync(request, null);

        public Task<bool> SendTemplatedEmailAsync(EmailSendRequest request, EmailActorContext? actor) =>
            _senderSubservice.SendTemplatedEmailAsync(request, actor);

        public Task<EmailEngineScopeDto> GetScopeAsync(EmailActorContext actor) =>
            _senderSubservice.GetScopeAsync(actor);

        public Task<IEnumerable<EmailRecipientOptionDto>> SearchRecipientsAsync(
            EmailActorContext actor,
            string? search = null,
            string? type = null,
            int? carreraId = null,
            int limit = 50,
            bool soloElegibles = false) =>
            _senderSubservice.SearchRecipientsAsync(actor, search, type, carreraId, limit, soloElegibles);

        public Task<EmailAudiencePreviewDto> PreviewAudienceAsync(
            EmailAudiencePreviewRequest request,
            EmailActorContext actor) =>
            _senderSubservice.PreviewAudienceAsync(request, actor);
    }
}
