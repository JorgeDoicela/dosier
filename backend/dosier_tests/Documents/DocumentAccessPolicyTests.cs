using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
using dosier_application.Academico;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace dosier_tests.Documents;

public class DocumentAccessPolicyTests
{
    private static readonly string[] RoleAdmin = ["dosier_admin"];
    private static readonly string[] RoleDocente = ["dosier_docente"];
    private static readonly string[] RoleVicerrector = ["dosier_vicerrector"];
    private static readonly string[] RoleCoordAcad = ["dosier_coord_acad"];
    private static readonly string[] RoleCoordCarrera = ["dosier_coord_carrera"];

    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"DocAccessPolicyTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ResolveAccessRole_InstanciaInexistente_AdminEsRevisorOtrosSinAcceso()
    {
        await using var db = CreateContext();
        var sut = new DocumentAccessPolicy(db);

        Assert.Equal(DocumentAccessRole.Revisor, await sut.ResolveAccessRoleAsync("no-existe", 1, "1700000001", RoleAdmin));
        Assert.Equal(DocumentAccessRole.SinAcceso, await sut.ResolveAccessRoleAsync("no-existe", 1, "1700000001", RoleDocente));
        Assert.False(await sut.CanReadAsync("no-existe", 1, "1700000001", RoleDocente));
        Assert.False(await sut.CanEditAsync("no-existe", 1, "1700000001", RoleAdmin));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ResolveAccessRole_PropietarioColaboradorYPeaLegado()
    {
        await using var db = CreateContext();

        var peaUuid = "pea-legado-50301";
        var inst = DocumentInstance.Create(
            templateCode: "PEA_OFICIAL",
            templateVersion: 1,
            entityUuid: peaUuid,
            createdBy: "999",
            idPeriodo: "2026A",
            idCarrera: 50301,
            idDocentePropietario: "1700000301");
        db.DocumentInstances.Add(inst);

        db.DocDocumentoColaboradores.Add(new DocDocumentoColaborador
        {
            IdColaborador = 50301,
            InstanceUuid = inst.Uuid,
            IdSigafiDocente = "1700000302",
            EstadoInvitacion = "Aceptado"
        });

        db.DocPeas.Add(new DocPea
        {
            IdPea = 50301,
            Uuid = peaUuid,
            IdDocenteElaborador = "1700000303",
            IdDocenteColaborador = "1700000304",
            EstadoColaboracion = "Aprobada",
            ColaboradoresJson = "[{\"id_docente\":\"1700000305\",\"estado\":\"Aprobada\"}]",
            Activo = true
        });
        await db.SaveChangesAsync();

        var periodoMock = new Mock<IPeriodoInstitucionalResolver>();
        periodoMock.Setup(p => p.GetIdPeriodoActivoAsync(It.IsAny<CancellationToken>())).ReturnsAsync("2026A");

        var sut = new DocumentAccessPolicy(db, periodoMock.Object);

        Assert.Equal(DocumentAccessRole.Propietario, await sut.ResolveAccessRoleAsync(inst.Uuid, 1, "1700000301", RoleDocente));
        Assert.Equal(DocumentAccessRole.Propietario, await sut.ResolveAccessRoleAsync(inst.Uuid, 999, "1700000399", RoleDocente));
        Assert.Equal(DocumentAccessRole.Colaborador, await sut.ResolveAccessRoleAsync(inst.Uuid, 2, "1700000302", RoleDocente));
        Assert.Equal(DocumentAccessRole.Propietario, await sut.ResolveAccessRoleAsync(inst.Uuid, 3, "1700000303", RoleDocente));
        Assert.Equal(DocumentAccessRole.Colaborador, await sut.ResolveAccessRoleAsync(inst.Uuid, 4, "1700000304", RoleDocente));
        Assert.Equal(DocumentAccessRole.Colaborador, await sut.ResolveAccessRoleAsync(inst.Uuid, 5, "1700000305", RoleDocente));

        Assert.True(await sut.CanEditAsync(inst.Uuid, 1, "1700000301", RoleDocente));
        Assert.True(await sut.CanEditAsync(inst.Uuid, 2, "1700000302", RoleDocente));
        Assert.True(await sut.CanEditAsync(inst.Uuid, 99, null, RoleAdmin));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ResolveAccessRole_AutoridadesCoordCarreraYLecturaHistorica()
    {
        await using var db = CreateContext();

        db.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
        {
            IdAutoridad = 50310,
            IdSigafi = "1700000310",
            CargoCurricular = "COORD_CARRERA",
            IdCarrera = 50310,
            EsActivo = true
        });
        db.DocExpedientesCurriculares.Add(new DocExpedienteCurricular
        {
            IdExpediente = 50310,
            Uuid = "exp-50310",
            IdPeriodo = "2025B",
            IdCarrera = 50310,
            IdAsignatura = 50310
        });
        db.AsignacionesProfesores.Add(new AsignacionesProfesore
        {
            IdAsignacion = 50310,
            IdProfesor = "1700000320",
            IdPeriodo = "2026A",
            IdAsignatura = 50310,
            Paralelo = "A",
            Activo = 1
        });

        var instHistAprob = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-50310", "1700000399", idExpediente: 50310, idCarrera: 50310, idAsignatura: 50310);
        instHistAprob.SetWorkflowState("Aprobado", markApproved: true);

        var instHistDraft = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-50310", "1700000399", idExpediente: 50310, idCarrera: 50310, idAsignatura: 50310);

        var instSinCarrera = DocumentInstance.Create("INFORME_CARRERA", 1, "gen-1", "1700000399", idPeriodo: "2026A");

        db.DocumentInstances.AddRange(instHistAprob, instHistDraft, instSinCarrera);
        await db.SaveChangesAsync();

        var periodoMock = new Mock<IPeriodoInstitucionalResolver>();
        periodoMock.Setup(p => p.GetIdPeriodoActivoAsync(It.IsAny<CancellationToken>())).ReturnsAsync("2026A");

        var sut = new DocumentAccessPolicy(db, periodoMock.Object);

        // Autoridades globales
        Assert.Equal(DocumentAccessRole.Revisor, await sut.ResolveAccessRoleAsync(instHistDraft.Uuid, 1, null, RoleVicerrector));
        Assert.Equal(DocumentAccessRole.Revisor, await sut.ResolveAccessRoleAsync(instHistDraft.Uuid, 1, null, RoleCoordAcad));

        // Coord carrera: propia carrera y documento sin carrera
        Assert.Equal(DocumentAccessRole.Revisor, await sut.ResolveAccessRoleAsync(instHistDraft.Uuid, 2, "1700000310", RoleCoordCarrera));
        Assert.Equal(DocumentAccessRole.Revisor, await sut.ResolveAccessRoleAsync(instSinCarrera.Uuid, 3, "1700000311", RoleCoordCarrera));

        // Histórico aprobado -> cualquier docente tiene Lector, pero CanEdit es false
        Assert.Equal(DocumentAccessRole.Lector, await sut.ResolveAccessRoleAsync(instHistAprob.Uuid, 4, "1700000390", RoleDocente));
        Assert.False(await sut.CanEditAsync(instHistAprob.Uuid, 1, "1700000399", RoleAdmin));

        // Histórico borrador -> docente que dicta la asignatura en período activo tiene Lector, otro SinAcceso
        Assert.Equal(DocumentAccessRole.Lector, await sut.ResolveAccessRoleAsync(instHistDraft.Uuid, 5, "1700000320", RoleDocente));
        Assert.Equal(DocumentAccessRole.SinAcceso, await sut.ResolveAccessRoleAsync(instHistDraft.Uuid, 6, "1700000391", RoleDocente));
        Assert.False(await sut.CanEditAsync(instHistDraft.Uuid, 5, "1700000399", RoleDocente));

        // Estado EnRevision en período activo -> CanEdit es false
        instSinCarrera.SetWorkflowState("EnRevision");
        await db.SaveChangesAsync();
        Assert.False(await sut.CanEditAsync(instSinCarrera.Uuid, 1, "1700000399", RoleDocente));
    }
}
