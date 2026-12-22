using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
using dosier_application.Academico;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace dosier_tests.Documents;

public class DocumentWorkflowServiceExtendedTests
{
    private static readonly string[] RoleDocente = ["dosier_docente"];
    private static readonly string[] RoleCoordCarrera = ["dosier_coord_carrera"];
    private static readonly string[] RoleCoordAcad = ["dosier_coord_acad"];
    private static readonly string[] RoleVicerrector = ["dosier_vicerrector"];
    private static readonly string[] RoleAdmin = ["dosier_admin"];

    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"DocWfExtTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    private static DocumentWorkflowService CreateSut(DosierContext db, string periodoActivo = "2026A")
    {
        var periodoMock = new Mock<IPeriodoInstitucionalResolver>();
        periodoMock.Setup(p => p.GetIdPeriodoActivoAsync(It.IsAny<CancellationToken>())).ReturnsAsync(periodoActivo);
        var policy = new DocumentAccessPolicy(db, periodoMock.Object);
        return new DocumentWorkflowService(db, policy, Array.Empty<IDocumentValidator>(), periodoMock.Object);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ObservacionesYTransicionesObservadoCorregido_CubreTodoElCiclo()
    {
        await using var db = CreateContext();
        db.Users.AddRange(
            new User { IdUsuario = 50901, IdSigafi = "1700000901", Nombre = "Docente Autor", Activo = true },
            new User { IdUsuario = 50902, IdSigafi = "1700000902", Nombre = "Coord Revisor", Activo = true });

        db.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
        {
            IdAutoridad = 50902,
            IdSigafi = "1700000902",
            CargoCurricular = "COORD_CARRERA",
            IdCarrera = 50901,
            EsActivo = true
        });

        var wfJson = "{\"allowCollaboration\":true,\"steps\":[" +
            "{\"order\":1,\"state\":\"EnRevision\",\"role\":\"dosier_docente\",\"label\":\"Envío\"}," +
            "{\"order\":2,\"state\":\"RevisadoCoord\",\"role\":\"dosier_coord_carrera\",\"label\":\"Coord\",\"canObserve\":true}," +
            "{\"order\":3,\"state\":\"RevisadoAcad\",\"role\":\"dosier_coord_acad\",\"label\":\"Acad\",\"canObserve\":true}," +
            "{\"order\":4,\"state\":\"Aprobado\",\"role\":\"dosier_vicerrector\",\"label\":\"Aprobación\",\"finalizes\":true}]}";

        db.DocumentTemplates.Add(DocumentTemplate.Create("PEA_OFICIAL", "PEA Oficial", "<html/>", DocumentCategory.PeaCurricular, workflowConfigJson: wfJson));

        var pea = new DocPea
        {
            IdPea = 50901,
            Uuid = "pea-50901",
            IdPeriodo = "2026A",
            IdCarrera = 50901,
            IdDocenteElaborador = "1700000901",
            Estado = "Borrador",
            Activo = true
        };
        db.DocPeas.Add(pea);

        var inst = DocumentInstance.Create("PEA_OFICIAL", 1, "pea-50901", "50901", idPeriodo: "2026A", idCarrera: 50901, idDocentePropietario: "1700000901");
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        // Capabilities y Validate
        Assert.Null(await sut.GetCapabilitiesAsync("no-existe", 50901, "1700000901", RoleDocente));
        Assert.Null(await sut.ValidateInstanceAsync("no-existe"));

        var caps1 = await sut.GetCapabilitiesAsync(inst.Uuid, 50901, "1700000901", RoleDocente);
        Assert.NotNull(caps1);
        Assert.True(caps1.PuedeEditar);
        Assert.True(caps1.PuedeEnviarRevision);

        var val = await sut.ValidateInstanceAsync(inst.Uuid);
        Assert.NotNull(val);
        Assert.True(val.IsValid);

        // Errores de entrada en TransitionState
        Assert.False((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest(""), 50901, "1700000901", RoleDocente)).Success);
        Assert.False((await sut.TransitionStateAsync("no-existe", new TransitionWorkflowRequest("EnRevision"), 50901, "1700000901", RoleDocente)).Success);
        Assert.False((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("Corregido"), 50901, "1700000901", RoleDocente)).Success);
        Assert.False((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("EstadoInexistente"), 50901, "1700000901", RoleDocente)).Success);

        // 1. Docente envía a revisión
        Assert.True((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("EnRevision"), 50901, "1700000901", RoleDocente)).Success);

        // 2. Docente no puede observar ni agregar observación
        Assert.False((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("Observado"), 50901, "1700000901", RoleDocente)).Success);
        Assert.Null(await sut.AddObservacionAsync(inst.Uuid, new CreateObservacionRequest("Sec1", "Falta detalle"), 50901, "1700000901", RoleDocente));

        // 3. Coord agrega observación y devuelve a Observado
        var obs = await sut.AddObservacionAsync(inst.Uuid, new CreateObservacionRequest("Sec1", "Falta bibliografía"), 50902, "1700000902", RoleCoordCarrera);
        Assert.NotNull(obs);
        Assert.Single(await sut.GetObservacionesAsync(inst.Uuid));

        Assert.True((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("Observado", "Corregir"), 50902, "1700000902", RoleCoordCarrera)).Success);

        // 4. Docente subsana observación y pasa a Corregido
        Assert.True(await sut.SubsanarObservacionAsync(inst.Uuid, obs.Uuid, new SubsanarObservacionRequest("Bibliografía agregada"), 50901, "1700000901", RoleDocente));
        Assert.False(await sut.SubsanarObservacionAsync(inst.Uuid, "no-existe", new SubsanarObservacionRequest("X"), 50901, "1700000901", RoleDocente));
        Assert.True((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("Corregido"), 50901, "1700000901", RoleDocente)).Success);

        // 5. Eliminar observación (docente sin permiso -> false, autor -> true)
        Assert.False(await sut.DeleteObservacionAsync(inst.Uuid, obs.IdObservacion, 50901, "1700000901", RoleDocente));
        Assert.True(await sut.DeleteObservacionAsync(inst.Uuid, obs.IdObservacion, 50902, "1700000902", RoleCoordCarrera));

        // 6. Flujo hasta Aprobado sincronizando DocPea
        Assert.True((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("RevisadoCoord"), 50902, "1700000902", RoleCoordCarrera)).Success);
        Assert.True((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("RevisadoAcad"), 50999, null, RoleCoordAcad)).Success);
        Assert.True((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("Aprobado"), 50998, null, RoleVicerrector)).Success);

        // Ya aprobado -> rechaza nueva transición
        Assert.False((await sut.TransitionStateAsync(inst.Uuid, new TransitionWorkflowRequest("Observado"), 50998, null, RoleAdmin)).Success);

        var peaDb = await db.DocPeas.FirstAsync(p => p.IdPea == 50901);
        Assert.Equal("Aprobado", peaDb.Estado);
        Assert.NotNull(peaDb.FechaRevisadoCoord);
        Assert.NotNull(peaDb.FechaRevisadoAcad);
        Assert.NotNull(peaDb.FechaAprobado);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task PeriodoHistoricoYColaboracionDeshabilitadaYDirectorio_BloqueaYListaCorrectamente()
    {
        await using var db = CreateContext();
        db.Profesores.AddRange(
            new Profesore { IdProfesor = "1700000910", Nombres = "Ana", Apellidos = "Ejemplo", Email = "ana@ejemplo.edu.ec", Activo = 1 },
            new Profesore { IdProfesor = "1700000911", Nombres = "Luis", Apellidos = "Prueba", Email = "luis@ejemplo.edu.ec", Activo = 1 });

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            "SOLO_INDIVIDUAL",
            "Documento Individual",
            "<html/>",
            DocumentCategory.PeaCurricular,
            workflowConfigJson: "{\"allowCollaboration\":false,\"steps\":[]}"));

        var instHist = DocumentInstance.Create("SOLO_INDIVIDUAL", 1, "e-hist", "50910", idPeriodo: "2025B", idDocentePropietario: "1700000910");
        db.DocumentInstances.Add(instHist);
        await db.SaveChangesAsync();

        var sut = CreateSut(db, periodoActivo: "2026A");

        // Período histórico bloquea transición
        var resHist = await sut.TransitionStateAsync(instHist.Uuid, new TransitionWorkflowRequest("EnRevision"), 50910, "1700000910", RoleAdmin);
        Assert.False(resHist.Success);
        Assert.Contains("período académico anterior", resHist.Error);

        // Plantilla con allowCollaboration:false bloquea invitación
        var invDenied = await sut.InviteColaboradorAsync(instHist.Uuid, new InviteColaboradorRequest("1700000911"), 50910, "1700000910", RoleDocente);
        Assert.Null(invDenied);

        // Directorio de docentes excluye al solicitante y filtra por query
        var dir = await sut.GetDocentesDirectorioAsync("luis", "1700000910");
        Assert.Single(dir);
        Assert.Equal("1700000911", dir[0].IdSigafi);
    }
}
