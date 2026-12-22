using System.Security.Claims;
using Dosier.Application.Common.Documents;
using dosier_api.Controllers;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;
using Xunit;
using DocSubsanarRequest = Dosier.Application.Common.Documents.SubsanarObservacionRequest;

namespace dosier_tests.Controllers;

public class DocumentInstancesControllerTests
{
    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"DocInstCtrlTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    private static (DocumentInstancesController Controller, Mock<IDocumentWorkflowService> Workflow, Mock<IDocumentAccessPolicy> Policy, Mock<IDocumentPortfolioService> Portfolio) CreateController(
        DosierContext db,
        IEnumerable<Claim> claims)
    {
        var instanceSvc = new Mock<IDocumentInstanceService>();
        var engine = new Mock<IDocumentEngine>();
        var orchestrator = new Mock<IDocumentDataOrchestrator>();
        var env = new Mock<IHostEnvironment>();
        var workflow = new Mock<IDocumentWorkflowService>();
        var policy = new Mock<IDocumentAccessPolicy>();
        var portfolio = new Mock<IDocumentPortfolioService>();

        var services = new ServiceCollection();
        services.AddSingleton(db);
        services.AddSingleton(workflow.Object);
        services.AddSingleton(policy.Object);
        services.AddSingleton(portfolio.Object);
        var provider = services.BuildServiceProvider();

        var controller = new DocumentInstancesController(
            instanceSvc.Object,
            engine.Object,
            orchestrator.Object,
            Array.Empty<IDocumentBlockProvider>(),
            env.Object)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    RequestServices = provider,
                    User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"))
                }
            }
        };

        return (controller, workflow, policy, portfolio);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task WorkflowEndpoints_SinUsuario_RetornanUnauthorizedOVacio()
    {
        await using var db = CreateContext();
        var (ctrl, _, _, _) = CreateController(db, Array.Empty<Claim>());

        Assert.IsType<UnauthorizedResult>(await ctrl.GetCapabilities("u1", CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.ValidateInstance("u1", CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.TransitionWorkflow("u1", new TransitionWorkflowRequest("EnviarRevision"), CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.GetObservaciones("u1", CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.AddObservacion("u1", new CreateObservacionRequest("Sec", "Desc"), CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.SubsanarObservacion("u1", "obs1", new DocSubsanarRequest("Listo"), CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.DeleteObservacion("u1", 1, CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.GetTrazabilidad("u1", CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.GetColaboradores("u1", CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.InviteColaborador("u1", new InviteColaboradorRequest("1700000001"), CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.RespondColaboracion("u1", new RespondColaboracionRequest(true), CancellationToken.None));
        Assert.IsType<UnauthorizedResult>(await ctrl.RemoveColaborador("u1", 1, CancellationToken.None));

        var misInv = Assert.IsType<OkObjectResult>(await ctrl.GetMisInvitacionesColaboracion(CancellationToken.None));
        Assert.Empty((IEnumerable<DocumentColaboracionInvitacionDto>)misInv.Value!);
        var misCol = Assert.IsType<OkObjectResult>(await ctrl.GetMisColaboracionesActivas(CancellationToken.None));
        Assert.Empty((IEnumerable<DocumentColaboracionInvitacionDto>)misCol.Value!);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task WorkflowEndpoints_RutasExitoYError_CubreTodasLasAcciones()
    {
        await using var db = CreateContext();
        db.Users.Add(new User { IdUsuario = 50201, IdSigafi = "1700000201", Nombre = "Docente Test", EmailInstitucional = "doc@ejemplo.edu.ec", Activo = true });
        await db.SaveChangesAsync();

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "1700000201"),
            new Claim(ClaimTypes.Role, "dosier_docente")
        };
        var (ctrl, wf, pol, _) = CreateController(db, claims);

        wf.Setup(w => w.GetCapabilitiesAsync("u-404", 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((DocumentCapabilitiesDto?)null);
        Assert.IsType<NotFoundObjectResult>(await ctrl.GetCapabilities("u-404", CancellationToken.None));

        var capDto = new DocumentCapabilitiesDto("u1", "PLAN_ANALITICO", "ASIGNATURA", "Borrador", 1, 2, "dosier_docente", "EnRevision", true, true, false, false, null, 0, 2, false, "Propietario");
        wf.Setup(w => w.GetCapabilitiesAsync("u1", 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(capDto);
        Assert.IsType<OkObjectResult>(await ctrl.GetCapabilities("u1", CancellationToken.None));

        pol.SetupSequence(p => p.CanReadAsync("u1", 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false)
            .ReturnsAsync(true)
            .ReturnsAsync(true);
        Assert.IsType<ForbidResult>(await ctrl.ValidateInstance("u1", CancellationToken.None));
        wf.SetupSequence(w => w.ValidateInstanceAsync("u1", It.IsAny<CancellationToken>()))
            .ReturnsAsync((DocumentValidationResult?)null)
            .ReturnsAsync(DocumentValidationResult.Ok());
        Assert.IsType<NotFoundObjectResult>(await ctrl.ValidateInstance("u1", CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.ValidateInstance("u1", CancellationToken.None));

        wf.SetupSequence(w => w.TransitionStateAsync("u1", It.IsAny<TransitionWorkflowRequest>(), 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TransitionWorkflowResult(false, "Error", null, null, false))
            .ReturnsAsync(new TransitionWorkflowResult(true, null, "Borrador", "EnRevision", false));
        Assert.IsType<BadRequestObjectResult>(await ctrl.TransitionWorkflow("u1", new TransitionWorkflowRequest("EnRevision"), CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.TransitionWorkflow("u1", new TransitionWorkflowRequest("EnRevision"), CancellationToken.None));

        pol.Setup(p => p.CanReadAsync("u-deny", 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);
        pol.Setup(p => p.CanReadAsync("u-ok", 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

        Assert.IsType<ForbidResult>(await ctrl.GetObservaciones("u-deny", CancellationToken.None));
        Assert.IsType<ForbidResult>(await ctrl.GetTrazabilidad("u-deny", CancellationToken.None));
        Assert.IsType<ForbidResult>(await ctrl.GetColaboradores("u-deny", CancellationToken.None));

        wf.Setup(w => w.GetObservacionesAsync("u-ok", It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<DocumentObservacionDto>());
        wf.Setup(w => w.GetTrazabilidadAsync("u-ok", It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<DocumentTrazabilidadDto>());
        wf.Setup(w => w.GetColaboradoresAsync("u-ok", It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<DocumentColaboradorDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetObservaciones("u-ok", CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.GetTrazabilidad("u-ok", CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.GetColaboradores("u-ok", CancellationToken.None));

        var obsDto = new DocumentObservacionDto(1, "obs-1", "u1", "Sec", "Desc", "Pendiente", 50201, "Coord", "dosier_coord_carrera", null, DateTime.UtcNow, null);
        wf.SetupSequence(w => w.AddObservacionAsync("u1", It.IsAny<CreateObservacionRequest>(), 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((DocumentObservacionDto?)null)
            .ReturnsAsync(obsDto);
        Assert.IsType<ForbidResult>(await ctrl.AddObservacion("u1", new CreateObservacionRequest("Sec", "Desc"), CancellationToken.None));
        Assert.IsType<CreatedResult>(await ctrl.AddObservacion("u1", new CreateObservacionRequest("Sec", "Desc"), CancellationToken.None));

        wf.SetupSequence(w => w.SubsanarObservacionAsync("u1", "obs-1", It.IsAny<DocSubsanarRequest>(), 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false).ReturnsAsync(true);
        Assert.IsType<NotFoundObjectResult>(await ctrl.SubsanarObservacion("u1", "obs-1", new DocSubsanarRequest("Ok"), CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.SubsanarObservacion("u1", "obs-1", new DocSubsanarRequest("Ok"), CancellationToken.None));

        wf.SetupSequence(w => w.DeleteObservacionAsync("u1", 10, 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false).ReturnsAsync(true);
        Assert.IsType<NotFoundObjectResult>(await ctrl.DeleteObservacion("u1", 10, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.DeleteObservacion("u1", 10, CancellationToken.None));

        var colDto = new DocumentColaboradorDto(1, "u1", "1700000202", "Coautor Ejemplo", "COAUTOR", "Pendiente", DateTime.UtcNow, null);
        wf.SetupSequence(w => w.InviteColaboradorAsync("u1", It.IsAny<InviteColaboradorRequest>(), 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((DocumentColaboradorDto?)null).ReturnsAsync(colDto);
        Assert.IsType<ForbidResult>(await ctrl.InviteColaborador("u1", new InviteColaboradorRequest("1700000202"), CancellationToken.None));
        Assert.IsType<CreatedResult>(await ctrl.InviteColaborador("u1", new InviteColaboradorRequest("1700000202"), CancellationToken.None));

        wf.SetupSequence(w => w.RespondColaboracionAsync("u1", It.IsAny<RespondColaboracionRequest>(), "1700000201", It.IsAny<CancellationToken>()))
            .ReturnsAsync(false).ReturnsAsync(true).ReturnsAsync(true);
        Assert.IsType<NotFoundObjectResult>(await ctrl.RespondColaboracion("u1", new RespondColaboracionRequest(true), CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.RespondColaboracion("u1", new RespondColaboracionRequest(true), CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.RespondColaboracion("u1", new RespondColaboracionRequest(false), CancellationToken.None));

        wf.SetupSequence(w => w.RemoveColaboradorAsync("u1", 1, 50201, "1700000201", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false).ReturnsAsync(true);
        Assert.IsType<ForbidResult>(await ctrl.RemoveColaborador("u1", 1, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.RemoveColaborador("u1", 1, CancellationToken.None));

        wf.Setup(w => w.GetMisInvitacionesColaboracionAsync("1700000201", It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<DocumentColaboracionInvitacionDto>());
        wf.Setup(w => w.GetMisColaboracionesActivasAsync("1700000201", It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<DocumentColaboracionInvitacionDto>());
        wf.Setup(w => w.GetDocentesDirectorioAsync("abc", "1700000201", It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<DocenteDirectorioItemDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetMisInvitacionesColaboracion(CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.GetMisColaboracionesActivas(CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.GetDocentesDirectorio("abc", CancellationToken.None));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task PortfolioEndpoints_CubreTodosLosEscenariosYRoles()
    {
        await using var db = CreateContext();
        db.Users.Add(new User { IdUsuario = 50210, IdSigafi = "1700000210", Nombre = "Coord Test", Activo = true });
        db.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
        {
            IdAutoridad = 50210,
            IdSigafi = "1700000210",
            CargoCurricular = "COORD_CARRERA",
            IdCarrera = 50210,
            EsActivo = true
        });
        await db.SaveChangesAsync();

        var claimsCoord = new[]
        {
            new Claim("id_usuario", "50210"),
            new Claim(ClaimTypes.Role, "dosier_coord_carrera")
        };
        var (ctrl, _, _, port) = CreateController(db, claimsCoord);

        port.Setup(p => p.GetTemplateCatalogAsync("ASIGNATURA", It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<TemplateCatalogItemDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetPortfolioTemplates("ASIGNATURA", CancellationToken.None));

        port.SetupSequence(p => p.GetExpedientePortfolioAsync(99, "1700000210", false, It.IsAny<CancellationToken>()))
            .ReturnsAsync((ExpedientePortfolioDto?)null)
            .ReturnsAsync(new ExpedientePortfolioDto(99, "exp-99", 10, "2026A", 50210, 1, "Mat", "MAT-1", "Software", Array.Empty<TemplateCatalogItemDto>(), Array.Empty<PortfolioDocumentSummaryDto>()));
        Assert.IsType<NotFoundObjectResult>(await ctrl.GetExpedientePortfolio(99, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.GetExpedientePortfolio(99, CancellationToken.None));

        port.Setup(p => p.GetScopeDocumentsAsync("DOCENTE", "2026A", null, "1700000999", It.Is<IReadOnlyCollection<int>?>(c => c != null && c.Contains(50210)), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<PortfolioDocumentSummaryDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetScopeDocuments("DOCENTE", "2026A", null, "1700000999", CancellationToken.None));

        port.SetupSequence(p => p.CreatePortfolioInstanceAsync(It.IsAny<CreatePortfolioInstanceRequest>(), 50210, "1700000210", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CreatePortfolioInstanceResult(false, "Error", null, false, null))
            .ReturnsAsync(new CreatePortfolioInstanceResult(true, null, null, true, "parent-1"));
        Assert.IsType<BadRequestObjectResult>(await ctrl.CreatePortfolioInstance(new CreatePortfolioInstanceRequest("PLAN_ANALITICO"), CancellationToken.None));
        Assert.IsType<CreatedResult>(await ctrl.CreatePortfolioInstance(new CreatePortfolioInstanceRequest("PLAN_ANALITICO"), CancellationToken.None));

        port.SetupSequence(p => p.SyncFromParentAsync("u1", true, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new SyncFromParentResult(false, "No encontrado"))
            .ReturnsAsync(new SyncFromParentResult(true, null, 2));
        Assert.IsType<BadRequestObjectResult>(await ctrl.SyncFromParent("u1", true, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.SyncFromParent("u1", true, CancellationToken.None));

        port.Setup(p => p.GetPortfolioTrayAsync("PLAN_ANALITICO", "2026A", null, null, It.IsAny<IReadOnlyCollection<int>?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<PortfolioTrayItemDto>());
        port.Setup(p => p.GetPortfolioAnalyticsAsync("2026A", null, It.IsAny<IReadOnlyCollection<int>?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<PortfolioTemplateAnalyticsDto>());
        port.Setup(p => p.GetSupervisionExpedientesAsync("2026A", null, null, It.IsAny<IReadOnlyCollection<int>?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<SupervisionExpedienteDto>());

        Assert.IsType<OkObjectResult>(await ctrl.GetPortfolioTray("PLAN_ANALITICO", "2026A", null, null, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.GetPortfolioAnalytics("2026A", null, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.GetSupervisionExpedientes("2026A", null, null, CancellationToken.None));

        var (ctrlAdmin, _, _, portAdmin) = CreateController(db, new[] { new Claim("id_usuario", "50299"), new Claim(ClaimTypes.Role, "dosier_admin") });
        portAdmin.Setup(p => p.GetPortfolioTrayAsync(null, null, null, null, null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<PortfolioTrayItemDto>());
        Assert.IsType<OkObjectResult>(await ctrlAdmin.GetPortfolioTray(null, null, null, null, CancellationToken.None));

        var (ctrlAnon, _, _, _) = CreateController(db, Array.Empty<Claim>());
        Assert.IsType<UnauthorizedResult>(await ctrlAnon.CreatePortfolioInstance(new CreatePortfolioInstanceRequest("PLAN_ANALITICO"), CancellationToken.None));
    }
}
