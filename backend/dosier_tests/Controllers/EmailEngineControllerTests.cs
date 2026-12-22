using System.Security.Claims;
using dosier_api.Controllers;
using dosier_application.Common.Notifications;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Xunit;

namespace dosier_tests.Controllers;

public class EmailEngineControllerTests
{
    private static (EmailEngineController Controller, Mock<IEmailEngineService> Service) CreateController()
    {
        var svc = new Mock<IEmailEngineService>();
        var claims = new[]
        {
            new Claim("id_usuario", "50501"),
            new Claim("id_sigafi", "1700000501"),
            new Claim(ClaimTypes.Role, "dosier_admin")
        };
        var ctrl = new EmailEngineController(svc.Object)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"))
                }
            }
        };
        return (ctrl, svc);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ScopeRecipientsTemplatesYGroups_CubreTodosLosEndpointsYExcepciones()
    {
        var (ctrl, svc) = CreateController();

        svc.Setup(s => s.GetScopeAsync(It.IsAny<EmailActorContext>())).ReturnsAsync(new EmailEngineScopeDto());
        Assert.IsType<OkObjectResult>(await ctrl.GetScope());

        svc.Setup(s => s.SearchRecipientsAsync(It.IsAny<EmailActorContext>(), "doc", null, null, 20, true))
            .ReturnsAsync(Array.Empty<EmailRecipientOptionDto>());
        Assert.IsType<OkObjectResult>(await ctrl.SearchRecipients("doc", null, null, 20, true));

        svc.SetupSequence(s => s.PreviewAudienceAsync(It.IsAny<EmailAudiencePreviewRequest>(), It.IsAny<EmailActorContext>()))
            .ReturnsAsync(new EmailAudiencePreviewDto())
            .ThrowsAsync(new UnauthorizedAccessException("Sin alcance"));
        Assert.IsType<OkObjectResult>(await ctrl.PreviewAudience(new EmailAudiencePreviewRequest()));
        var forbidPrev = Assert.IsType<ObjectResult>(await ctrl.PreviewAudience(new EmailAudiencePreviewRequest()));
        Assert.Equal(403, forbidPrev.StatusCode);

        svc.Setup(s => s.GetTemplatesAsync("GENERAL", null)).ReturnsAsync(Array.Empty<EmailTemplateDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetTemplates("GENERAL", null));

        svc.Setup(s => s.GetGroupsAsync(It.IsAny<EmailActorContext>(), null)).ReturnsAsync(Array.Empty<EmailGrupoDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetGroups());

        // CreateGroup: Created, 403, 400
        svc.SetupSequence(s => s.CreateGroupAsync(It.IsAny<SaveEmailGrupoRequest>(), It.IsAny<EmailActorContext>()))
            .ReturnsAsync(new EmailGrupoDto { IdGrupo = 1, Nombre = "G1" })
            .ThrowsAsync(new UnauthorizedAccessException("No"))
            .ThrowsAsync(new ArgumentException("Nombre requerido"));
        Assert.IsType<CreatedResult>(await ctrl.CreateGroup(new SaveEmailGrupoRequest { Nombre = "G1" }));
        Assert.Equal(403, Assert.IsType<ObjectResult>(await ctrl.CreateGroup(new SaveEmailGrupoRequest())).StatusCode);
        Assert.IsType<BadRequestObjectResult>(await ctrl.CreateGroup(new SaveEmailGrupoRequest()));

        // UpdateGroup: Ok, 403, 404, 400
        svc.SetupSequence(s => s.UpdateGroupAsync(1, It.IsAny<SaveEmailGrupoRequest>(), It.IsAny<EmailActorContext>()))
            .ReturnsAsync(new EmailGrupoDto { IdGrupo = 1, Nombre = "G1" })
            .ThrowsAsync(new UnauthorizedAccessException("No"))
            .ThrowsAsync(new KeyNotFoundException("404"))
            .ThrowsAsync(new ArgumentException("Inválido"));
        Assert.IsType<OkObjectResult>(await ctrl.UpdateGroup(1, new SaveEmailGrupoRequest { Nombre = "G1" }));
        Assert.Equal(403, Assert.IsType<ObjectResult>(await ctrl.UpdateGroup(1, new SaveEmailGrupoRequest())).StatusCode);
        Assert.IsType<NotFoundObjectResult>(await ctrl.UpdateGroup(1, new SaveEmailGrupoRequest()));
        Assert.IsType<BadRequestObjectResult>(await ctrl.UpdateGroup(1, new SaveEmailGrupoRequest()));

        // DeleteGroup: NoContent y 403
        svc.SetupSequence(s => s.DeleteGroupAsync(1, It.IsAny<EmailActorContext>()))
            .Returns(Task.CompletedTask)
            .ThrowsAsync(new UnauthorizedAccessException("No"));
        Assert.IsType<NoContentResult>(await ctrl.DeleteGroup(1));
        Assert.Equal(403, Assert.IsType<ObjectResult>(await ctrl.DeleteGroup(1)).StatusCode);

        // Template CRUD y History
        svc.SetupSequence(s => s.GetTemplateByIdAsync(10))
            .ReturnsAsync((EmailTemplateDto?)null)
            .ReturnsAsync(new EmailTemplateDto { IdEmailTemplate = 10 });
        Assert.IsType<NotFoundObjectResult>(await ctrl.GetTemplateById(10));
        Assert.IsType<OkObjectResult>(await ctrl.GetTemplateById(10));

        svc.Setup(s => s.CreateTemplateAsync(It.IsAny<EmailTemplateDto>())).ReturnsAsync(new EmailTemplateDto { IdEmailTemplate = 11 });
        Assert.IsType<CreatedAtActionResult>(await ctrl.CreateTemplate(new EmailTemplateDto()));

        Assert.IsType<BadRequestObjectResult>(await ctrl.UpdateTemplate(11, new EmailTemplateDto { IdEmailTemplate = 99 }));
        svc.Setup(s => s.UpdateTemplateAsync(It.IsAny<EmailTemplateDto>())).ReturnsAsync(new EmailTemplateDto { IdEmailTemplate = 11 });
        Assert.IsType<OkObjectResult>(await ctrl.UpdateTemplate(11, new EmailTemplateDto { IdEmailTemplate = 11 }));

        svc.Setup(s => s.DeleteTemplateAsync(11)).Returns(Task.CompletedTask);
        Assert.IsType<NoContentResult>(await ctrl.DeleteTemplate(11));

        svc.Setup(s => s.GetEmailHistoryAsync(25, It.IsAny<EmailActorContext>())).ReturnsAsync(Array.Empty<EmailHistorialDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetHistory(25));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task SendEmail_ValidaDestinatariosCuerpoYRespuestas()
    {
        var (ctrl, svc) = CreateController();

        // Sin destinatarios -> 400
        Assert.IsType<BadRequestObjectResult>(await ctrl.SendEmail(new EmailSendRequest()));

        // Sin plantilla ni cuerpo -> 400
        Assert.IsType<BadRequestObjectResult>(await ctrl.SendEmail(new EmailSendRequest
        {
            DestinatariosEmails = new List<string> { "docente@ejemplo.edu.ec" }
        }));

        // Envío exitoso -> 200
        svc.Setup(s => s.SendTemplatedEmailAsync(It.IsAny<EmailSendRequest>(), It.IsAny<EmailActorContext>())).ReturnsAsync(true);
        Assert.IsType<OkObjectResult>(await ctrl.SendEmail(new EmailSendRequest
        {
            DestinatariosEmails = new List<string> { "docente@ejemplo.edu.ec" },
            CustomBody = "<p>Hola</p>"
        }));

        // Envío retorna false con grupo -> 400
        svc.Setup(s => s.SendTemplatedEmailAsync(It.IsAny<EmailSendRequest>(), It.IsAny<EmailActorContext>())).ReturnsAsync(false);
        Assert.IsType<BadRequestObjectResult>(await ctrl.SendEmail(new EmailSendRequest
        {
            TargetRole = "dosier_docente",
            TemplateCodigo = "RECORDATORIO"
        }));

        // Envío retorna false con emails explícitos -> 400
        Assert.IsType<BadRequestObjectResult>(await ctrl.SendEmail(new EmailSendRequest
        {
            DestinatariosEmails = new List<string> { "invalido" },
            CustomBody = "<p>Hola</p>"
        }));

        // Envío lanza UnauthorizedAccessException -> 403
        svc.Setup(s => s.SendTemplatedEmailAsync(It.IsAny<EmailSendRequest>(), It.IsAny<EmailActorContext>()))
            .ThrowsAsync(new UnauthorizedAccessException("Fuera de alcance"));
        var res403 = Assert.IsType<ObjectResult>(await ctrl.SendEmail(new EmailSendRequest
        {
            DestinatariosUserIds = new List<int> { 1 },
            CustomBody = "<p>Hola</p>"
        }));
        Assert.Equal(403, res403.StatusCode);
    }
}
