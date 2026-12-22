using System.Security.Claims;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using dosier_application.Academico;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.Collaboration;
using dosier_infrastructure.data.models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace dosier_tests.Collaboration;

public class CollaborationHubTests
{
    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"CollabHubTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    private static CollaborationHub CreateHub(
        DosierContext db,
        IDocumentAccessPolicy accessPolicy,
        string periodoActivo,
        IEnumerable<Claim> claims)
    {
        var periodoMock = new Mock<IPeriodoInstitucionalResolver>();
        periodoMock.Setup(p => p.GetIdPeriodoActivoAsync(It.IsAny<CancellationToken>())).ReturnsAsync(periodoActivo);

        var hub = new CollaborationHub(
            NullLogger<CollaborationHub>.Instance,
            db,
            null,
            accessPolicy,
            periodoMock.Object);

        var ctxMock = new Mock<HubCallerContext>();
        ctxMock.Setup(c => c.ConnectionId).Returns($"conn-{Guid.NewGuid()}");
        ctxMock.Setup(c => c.User).Returns(new ClaimsPrincipal(new ClaimsIdentity(claims, "Test")));
        hub.Context = ctxMock.Object;

        var groupsMock = new Mock<IGroupManager>();
        hub.Groups = groupsMock.Object;

        var clientProxy = new Mock<ISingleClientProxy>();
        var clientsMock = new Mock<IHubCallerClients>();
        clientsMock.Setup(c => c.Group(It.IsAny<string>())).Returns(clientProxy.Object);
        clientsMock.Setup(c => c.OthersInGroup(It.IsAny<string>())).Returns(clientProxy.Object);
        clientsMock.Setup(c => c.Caller).Returns(clientProxy.Object);
        hub.Clients = clientsMock.Object;

        return hub;
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task JoinDocument_AccesoDenegadoRevisorColaboradorYPeriodoHistorico()
    {
        await using var db = CreateContext();
        var roleDoc = new Role { IdRol = 51401, Nombre = "dosier_docente", CodigoRol = "dosier_docente", EsActivo = true };
        var roleAdmin = new Role { IdRol = 51402, Nombre = "dosier_admin", CodigoRol = "dosier_admin", EsActivo = true };
        db.Roles.AddRange(roleDoc, roleAdmin);

        var user = new User { IdUsuario = 51401, IdSigafi = "1700001401", Nombre = "Docente Hub", EmailInstitucional = "hub@ejemplo.edu.ec", Activo = true };
        db.Users.Add(user);
        db.UserRoles.Add(new UserRole { IdUsuario = 51401, IdRol = 51401, Role = roleDoc, EsActivo = true });

        var instHist = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-51401", "1700001401", idPeriodo: "2025B", idDocentePropietario: "1700001401");
        var instAct = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-51402", "1700001402", idPeriodo: "2026A", idDocentePropietario: "1700001402");
        db.DocumentInstances.AddRange(instHist, instAct);
        await db.SaveChangesAsync();

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "1700001401"),
            new Claim(ClaimTypes.Role, "dosier_docente")
        };

        // 1. SinAcceso -> HubException
        var denyPolicy = new Mock<IDocumentAccessPolicy>();
        denyPolicy.Setup(p => p.ResolveAccessRoleAsync(instAct.Uuid, 51401, "1700001401", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(DocumentAccessRole.SinAcceso);
        var hubDeny = CreateHub(db, denyPolicy.Object, "2026A", claims);
        await Assert.ThrowsAsync<HubException>(() => hubDeny.JoinDocument($"{instAct.Uuid}_sec1", "Docente Hub", "1700001401", "Docente"));

        // 2. Período histórico -> IsReadOnly = true
        var propPolicy = new Mock<IDocumentAccessPolicy>();
        propPolicy.Setup(p => p.ResolveAccessRoleAsync(instHist.Uuid, 51401, "1700001401", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(DocumentAccessRole.Propietario);
        var hubHist = CreateHub(db, propPolicy.Object, "2026A", claims);
        var resHist = await hubHist.JoinDocument($"{instHist.Uuid}_sec1", "Docente Hub", "1700001401", "Docente");
        Assert.True(resHist.ReadOnly);

        // 3. Revisor en documento activo
        var revPolicy = new Mock<IDocumentAccessPolicy>();
        revPolicy.Setup(p => p.ResolveAccessRoleAsync(instAct.Uuid, 51401, "1700001401", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(DocumentAccessRole.Revisor);
        var hubRev = CreateHub(db, revPolicy.Object, "2026A", claims);
        var resRev = await hubRev.JoinDocument($"{instAct.Uuid}_sec1", "Docente Hub", "1700001401", "Revisor");
        Assert.False(resRev.ReadOnly);

        // 4. Colaborador en documento activo
        var colPolicy = new Mock<IDocumentAccessPolicy>();
        colPolicy.Setup(p => p.ResolveAccessRoleAsync(instAct.Uuid, 51401, "1700001401", It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(DocumentAccessRole.Colaborador);
        var hubCol = CreateHub(db, colPolicy.Object, "2026A", claims);
        var resCol = await hubCol.JoinDocument($"{instAct.Uuid}_sec1", "Docente Hub", "1700001401", "Docente");
        Assert.False(resCol.ReadOnly);
    }
}
