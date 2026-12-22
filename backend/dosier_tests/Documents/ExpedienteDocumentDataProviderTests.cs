using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents.Providers;
using dosier_application.Academico;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace dosier_tests.Documents;

public class ExpedienteDocumentDataProviderTests
{
    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"ExpedienteProviderTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    [Theory]
    [Trait("Category", "Unit")]
    [InlineData("Expediente", true)]
    [InlineData("ASIGNATURA", true)]
    [InlineData("DOCENTE", true)]
    [InlineData("CARRERA", true)]
    [InlineData("PLAN_ANALITICO", true)]
    [InlineData("SEGUIMIENTO_TUTORIAS", true)]
    [InlineData("INFORME_ACOMPANAMIENTO_CARRERA", true)]
    [InlineData("GUIA_APE", true)]
    [InlineData("GUIA_ESTUDIO", true)]
    [InlineData("PLANTILLA_DESCONOCIDA", false)]
    public void CanHandle_RetornaEsperadoPorTipoEntidad(string entityType, bool expected)
    {
        using var db = CreateContext();
        var sut = new ExpedienteDocumentDataProvider(db);
        Assert.Equal(expected, sut.CanHandle(entityType));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GetDocumentDataAsync_ConExpedienteYPeaCompleto_ResuelveTodosLosCampos()
    {
        await using var db = CreateContext();

        db.Carreras.Add(new Carrera { IdCarrera = 50101, Carrera1 = "Desarrollo de Software", CodigoCases = "SW-CACES", AliasCarrera = "SW" });
        db.Asignaturas.Add(new Asignatura { IdAsignatura = 50101, Codigo = "SW-301", Asignatura1 = "Ingeniería de Software" });
        db.Profesores.Add(new Profesore { IdProfesor = "1700000101", Nombres = "Docente", Apellidos = "Ejemplo" });
        db.Users.Add(new User { IdUsuario = 50101, IdSigafi = "1700000101", Nombre = "Docente Ejemplo", EmailInstitucional = "docente@ejemplo.edu.ec", Activo = true });
        db.DocExpedientesCurriculares.Add(new DocExpedienteCurricular
        {
            IdExpediente = 50101,
            Uuid = "exp-50101",
            CodigoExpediente = "EXP-2026A-SW-50101",
            IdPeriodo = "2026A",
            IdCarrera = 50101,
            IdAsignatura = 50101,
            IdAsignacion = 50101,
            Paralelo = "A",
            IdDocenteResponsable = "1700000101",
            SnapshotCurricularJson = "{\"version\":1}"
        });
        db.DocPeas.Add(new DocPea
        {
            IdPea = 50101,
            Uuid = "pea-50101",
            IdAsignacion = 50101,
            IdAsignatura = 50101,
            IdCarrera = 50101,
            IdPeriodo = "2026A",
            Creditos = 3,
            Modalidad = "Híbrida",
            SemestreNivel = "Tercero",
            HorasContactoDocente = 57,
            HorasPracticoExperimental = 38,
            HorasAutonomo = 0,
            TotalHorasAsignatura = 95,
            Activo = true
        });
        await db.SaveChangesAsync();

        var periodoResolver = new Mock<IPeriodoInstitucionalResolver>();
        periodoResolver.Setup(p => p.GetNombrePeriodoAsync("2026A", It.IsAny<CancellationToken>()))
            .ReturnsAsync("2026-I (Abril - Septiembre)");

        var sut = new ExpedienteDocumentDataProvider(db, periodoResolver.Object);
        var data = await sut.GetDocumentDataAsync("exp-50101");

        var props = data.GetType().GetProperties().ToDictionary(p => p.Name, p => p.GetValue(data));
        Assert.Equal("EXP-2026A-SW-50101", props["CodigoExpediente"]);
        Assert.Equal("2026-I (Abril - Septiembre)", props["Periodo"]);
        Assert.Equal("Desarrollo de Software", props["Carrera"]);
        Assert.Equal("SW-CACES", props["CodigoCarrera"]);
        Assert.Equal("Ingeniería de Software", props["NombreAsignatura"]);
        Assert.Equal("Híbrida", props["Modalidad"]);
        Assert.Equal("Docente Ejemplo", props["DocenteElaborador"]);
        Assert.Equal("docente@ejemplo.edu.ec", props["EmailDocente"]);
        Assert.Equal("3", props["HorasDocenciaSemana"]);
        Assert.Equal("2", props["HorasPracticoSemana"]);
        Assert.Equal("0", props["HorasAutonomoSemana"]);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GetDocumentDataAsync_ConExpedienteSinPeaNiDocente_UsaFallbacks()
    {
        await using var db = CreateContext();
        db.Carreras.Add(new Carrera { IdCarrera = 50102, Carrera1 = "Contabilidad", CodigoCases = null, AliasCarrera = "CONT" });
        db.DocExpedientesCurriculares.Add(new DocExpedienteCurricular
        {
            IdExpediente = 50102,
            Uuid = "exp-50102",
            CodigoExpediente = "EXP-50102",
            IdPeriodo = "2026A",
            IdCarrera = 50102,
            IdAsignatura = 50199,
            IdAsignacion = 50199,
            IdDocenteResponsable = null
        });
        await db.SaveChangesAsync();

        var sut = new ExpedienteDocumentDataProvider(db);
        var data = await sut.GetDocumentDataAsync("exp-50102");

        var props = data.GetType().GetProperties().ToDictionary(p => p.Name, p => p.GetValue(data));
        Assert.Equal("CONT", props["CodigoCarrera"]);
        Assert.Equal("Presencial", props["Modalidad"]);
        Assert.Equal("2026A", props["Periodo"]);
        Assert.Equal(string.Empty, props["DocenteElaborador"]);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GetDocumentDataAsync_FallbackADocumentInstanceYNoEncontrado()
    {
        await using var db = CreateContext();
        db.Carreras.Add(new Carrera { IdCarrera = 50103, Carrera1 = "Gastronomía" });
        db.Profesores.Add(new Profesore { IdProfesor = "1700000103", Nombres = "Docente", Apellidos = "Carrera" });

        var inst = DocumentInstance.Create(
            templateCode: "INFORME_ACOMPANAMIENTO_CARRERA",
            templateVersion: 1,
            entityUuid: "carrera-50103",
            createdBy: "1700000103",
            scopeType: "CARRERA",
            idPeriodo: "2026A",
            idCarrera: 50103,
            idDocentePropietario: "1700000103");
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var sut = new ExpedienteDocumentDataProvider(db);

        var dataInst = await sut.GetDocumentDataAsync("carrera-50103");
        var props = dataInst.GetType().GetProperties().ToDictionary(p => p.Name, p => p.GetValue(dataInst));
        Assert.Equal("CARRERA", props["ScopeType"]);
        Assert.Equal("Gastronomía", props["Carrera"]);
        Assert.Equal("Docente Carrera", props["DocenteElaborador"]);

        var notFound = await sut.GetDocumentDataAsync("uuid-inexistente");
        var nfProps = notFound.GetType().GetProperties().ToDictionary(p => p.Name, p => p.GetValue(notFound));
        Assert.Equal("uuid-inexistente", nfProps["EntityUuid"]);
    }
}
