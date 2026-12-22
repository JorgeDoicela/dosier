using Dosier.Domain.Common.Documents;
using dosier_application.Academico;
using dosier_application.Calendario;
using dosier_application.Common.Notifications;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.Calendario;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace dosier_tests.Calendario;

public class CalendarioPlanificacionTests
{
    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"CalPlanifTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    private static CalendarioService CreateSut(DosierContext db, string periodoActivo = "2026A")
    {
        var emailMock = new Mock<IEmailEngineService>();
        var periodoMock = new Mock<IPeriodoInstitucionalResolver>();
        periodoMock.Setup(p => p.GetIdPeriodoActivoAsync(It.IsAny<CancellationToken>())).ReturnsAsync(periodoActivo);
        return new CalendarioService(db, emailMock.Object, periodoMock.Object, NullLogger<CalendarioService>.Instance);
    }

    private static void SeedBase(DosierContext db)
    {
        db.Carreras.AddRange(
            new Carrera { IdCarrera = 50801, Carrera1 = "Desarrollo de Software", EsInstituto = 1, Activa = true },
            new Carrera { IdCarrera = 50802, Carrera1 = "Redes", EsInstituto = 1, Activa = true });

        db.Cursos.Add(new Curso { IdNivel = 50801, IdCarrera = 50801, Nivel = "Primero" });
        db.Profesores.AddRange(
            new Profesore { IdProfesor = "1700000801", Nombres = "Docente", Apellidos = "Uno", Activo = 1 },
            new Profesore { IdProfesor = "1700000802", Nombres = "Coord", Apellidos = "Software", Activo = 1 });

        db.Users.AddRange(
            new User { IdUsuario = 50801, IdSigafi = "1700000801", Nombre = "Docente Uno", EmailInstitucional = "doc1@ejemplo.edu.ec", Activo = true },
            new User { IdUsuario = 50802, IdSigafi = "1700000802", Nombre = "Coord Software", EmailInstitucional = "coord@ejemplo.edu.ec", Activo = true },
            new User { IdUsuario = 50899, IdSigafi = "1700000899", Nombre = "Admin Plan", EmailInstitucional = "admin@ejemplo.edu.ec", Activo = true, Administrador = true });

        db.ProfesoresCarrerasPeriodos.Add(new ProfesoresCarrerasPeriodo
        {
            IdProfesor = "1700000801",
            IdCarrera = 50801,
            IdPeriodo = "2026A",
            EsActivo = 1
        });
        db.AsignacionesProfesores.Add(new AsignacionesProfesore
        {
            IdAsignacion = 50801,
            IdProfesor = "1700000801",
            IdNivel = 50801,
            IdAsignatura = 50801,
            IdPeriodo = "2026A",
            Paralelo = "A",
            Activo = 1
        });
        db.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
        {
            IdAutoridad = 50802,
            IdSigafi = "1700000802",
            CargoCurricular = "COORD_CARRERA",
            IdCarrera = 50801,
            IdPeriodo = "2026A",
            EsActivo = true
        });
        db.DocumentTemplates.AddRange(
            DocumentTemplate.Create("PEA_OFICIAL", "PEA Oficial", "<html/>", DocumentCategory.PeaCurricular, scopeType: "ASIGNATURA"),
            DocumentTemplate.Create("PLAN_ANALITICO", "Plan Analítico", "<html/>", DocumentCategory.PeaCurricular, scopeType: "ASIGNATURA"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GetCatalogoPlanificacion_AdminYCoordCarrera_RetornaPlantillasCarrerasYDocentes()
    {
        await using var db = CreateContext();
        SeedBase(db);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        var catAdmin = await sut.GetCatalogoPlanificacionAsync(50899, "dosier_admin", 50801);
        Assert.Equal("2026A", catAdmin.IdPeriodoActivo);
        Assert.Equal(2, catAdmin.Plantillas.Count);
        Assert.Single(catAdmin.Docentes);
        Assert.Equal("1700000801", catAdmin.Docentes[0].IdSigafi);

        var catCoord = await sut.GetCatalogoPlanificacionAsync(50802, "dosier_coord_carrera");
        Assert.Single(catCoord.Carreras);
        Assert.Single(catCoord.Docentes);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task CreateUpdateYDesgloseEnCascada_ValidaTechoYEmiteNotificaciones()
    {
        await using var db = CreateContext();
        SeedBase(db);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        // 1. Admin crea evento macro COORDINACION con plantilla PEA_OFICIAL -> notifica a coord_carrera
        var macroDto = new EventoNormativoDto(
            Uuid: null,
            Titulo: "Entrega Macro PEA",
            Descripcion: "Plazo institucional",
            TipoEvento: "Hito",
            FechaInicio: new DateOnly(2026, 5, 1),
            FechaFin: new DateOnly(2026, 5, 20),
            EsTodoElDia: true,
            RecurrenciaAnual: false,
            RecurrenciaHasta: null,
            RolesVisibles: null,
            ModuloOrigen: "PLANIFICACION",
            UrlAccion: null,
            ColorHex: "#0070f3",
            AlertaDias: 3,
            Activo: true,
            EsPrivado: false,
            Prioridad: "Alta",
            Estado: "Pendiente",
            IdCarrera: null,
            IdEventoPadre: null,
            IdPeriodo: null,
            CodigoPlantilla: "PEA_OFICIAL",
            Alcance: "COORDINACION",
            Destinatarios: new List<CalendarioDestinatarioInputDto> { new(50801, null, new DateOnly(2026, 5, 20)) });

        var createMacro = await sut.CreateEventoValidadoAsync(macroDto, 50899, "dosier_admin");
        Assert.True(createMacro.Success);
        Assert.NotNull(createMacro.Uuid);
        Assert.True(await db.DocNotificaciones.AnyAsync(n => n.Destinatario == 50802));

        // 2. Docente intenta crear evento institucional -> Forbidden
        var forbidRes = await sut.CreateEventoValidadoAsync(macroDto, 50801, "dosier_docente");
        Assert.True(forbidRes.Forbidden);

        // 3. Desglosar evento inexistente -> NotFound
        var nfDesglose = await sut.DesglosarEventoAsync("no-existe", new DesglosarEventoRequest("Hijo", null, new DateOnly(2026, 5, 5), new DateOnly(2026, 5, 10), 50801, null, 2, null, null), 50802, "dosier_coord_carrera");
        Assert.True(nfDesglose.NotFound);

        // 4. Docente intenta desglosar -> Forbidden
        var docDesglose = await sut.DesglosarEventoAsync(createMacro.Uuid!, new DesglosarEventoRequest("Hijo", null, new DateOnly(2026, 5, 5), new DateOnly(2026, 5, 10), 50801, null, 2, null, null), 50801, "dosier_docente");
        Assert.True(docDesglose.Forbidden);

        // 5. Coord intenta desglosar en carrera ajena -> Forbidden
        var otherCarr = await sut.DesglosarEventoAsync(createMacro.Uuid!, new DesglosarEventoRequest("Hijo", null, new DateOnly(2026, 5, 5), new DateOnly(2026, 5, 10), 50802, null, 2, null, null), 50802, "dosier_coord_carrera");
        Assert.True(otherCarr.Forbidden);

        // 6. Coord intenta desglosar superando la fecha techo (2026-05-25 > 2026-05-20) -> Error
        var overCeiling = await sut.DesglosarEventoAsync(createMacro.Uuid!, new DesglosarEventoRequest("Hijo Tarde", null, new DateOnly(2026, 5, 5), new DateOnly(2026, 5, 25), 50801, new List<string> { "1700000801" }, 2, null, null), 50802, "dosier_coord_carrera");
        Assert.False(overCeiling.Success);
        Assert.Contains("supera la fecha techo", overCeiling.ErrorMessage);

        // 7. Coord desglosa correctamente para docente específico -> emite notificación al docente
        var okDocente = await sut.DesglosarEventoAsync(createMacro.Uuid!, new DesglosarEventoRequest("Entrega Docente", "Subir PEA", new DateOnly(2026, 5, 5), new DateOnly(2026, 5, 18), 50801, new List<string> { "1700000801" }, 2, null, "Alta"), 50802, "dosier_coord_carrera");
        Assert.True(okDocente.Success);
        Assert.True(await db.DocNotificaciones.AnyAsync(n => n.Destinatario == 50801));

        // 8. Coord desglosa para toda la carrera
        var okCarrera = await sut.DesglosarEventoAsync(createMacro.Uuid!, new DesglosarEventoRequest(null, null, new DateOnly(2026, 5, 5), new DateOnly(2026, 5, 15), null, null, null, null, null), 50802, "dosier_coord_carrera");
        Assert.True(okCarrera.Success);

        // 9. UpdateEventoValidadoAsync: NotFound, Forbidden, y Ok preservando destinatarios
        Assert.True((await sut.UpdateEventoValidadoAsync("no-existe", macroDto, 50899, "dosier_admin")).NotFound);
        Assert.True((await sut.UpdateEventoValidadoAsync(createMacro.Uuid!, macroDto, 50801, "dosier_docente")).Forbidden);

        var updDto = macroDto with { Titulo = "Entrega Macro PEA V2", Destinatarios = null };
        var updRes = await sut.UpdateEventoValidadoAsync(createMacro.Uuid!, updDto, 50899, "dosier_admin");
        Assert.True(updRes.Success);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GetCumplimientoEvento_PeaYDocumentoGenerico_AgrupadoPorCarreraYPorDocente()
    {
        await using var db = CreateContext();
        SeedBase(db);

        db.DocPeas.AddRange(
            new DocPea { IdPea = 50810, Uuid = "pea-50810", IdCarrera = 50801, IdPeriodo = "2026A", IdDocenteElaborador = "1700000801", Estado = "Aprobado", Activo = true },
            new DocPea { IdPea = 50811, Uuid = "pea-50811", IdCarrera = 50801, IdPeriodo = "2026A", IdDocenteElaborador = "1700000801", Estado = "Borrador", Activo = true });

        var planInst = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-50810", "1700000801", idPeriodo: "2026A", idCarrera: 50801, idDocentePropietario: "1700000801");
        planInst.SetWorkflowState("EnRevision");
        db.DocumentInstances.Add(planInst);

        var evSinPlantilla = new DocCalendarioEventoNormativo
        {
            IdEvento = 50820,
            Uuid = "ev-sin-tpl",
            Titulo = "Reunión general",
            TipoEvento = "Reunion",
            FechaInicio = new DateOnly(2026, 6, 1),
            Alcance = "INSTITUTO",
            Activo = true
        };
        var evPea = new DocCalendarioEventoNormativo
        {
            IdEvento = 50821,
            Uuid = "ev-pea-macro",
            Titulo = "Plazo PEA",
            TipoEvento = "Hito",
            FechaInicio = new DateOnly(2025, 1, 1),
            FechaFin = new DateOnly(2025, 1, 15),
            IdPeriodo = "2026A",
            CodigoPlantilla = "PEA_OFICIAL",
            Alcance = "INSTITUTO",
            RolesVisibles = "dosier_admin,dosier_coord_carrera",
            Activo = true
        };
        var evPlan = new DocCalendarioEventoNormativo
        {
            IdEvento = 50822,
            Uuid = "ev-plan-macro",
            Titulo = "Plazo Plan Analítico",
            TipoEvento = "Hito",
            FechaInicio = new DateOnly(2026, 12, 1),
            FechaFin = new DateOnly(2026, 12, 30),
            IdPeriodo = "2026A",
            CodigoPlantilla = "PLAN_ANALITICO",
            Alcance = "INSTITUTO",
            RolesVisibles = "dosier_admin,dosier_coord_carrera,dosier_docente",
            Activo = true
        };
        var evPlanDoc = new DocCalendarioEventoNormativo
        {
            IdEvento = 50823,
            Uuid = "ev-plan-doc",
            Titulo = "Plazo Plan Analítico Carrera",
            TipoEvento = "Hito",
            FechaInicio = new DateOnly(2026, 12, 1),
            FechaFin = new DateOnly(2026, 12, 30),
            IdPeriodo = "2026A",
            IdCarrera = 50801,
            CodigoPlantilla = "PLAN_ANALITICO",
            Alcance = "CARRERA",
            CreadoPor = 50802,
            Activo = true
        };
        var evPeaCarrera = new DocCalendarioEventoNormativo
        {
            IdEvento = 50824,
            Uuid = "ev-pea-carrera",
            Titulo = "Plazo PEA Carrera",
            TipoEvento = "Hito",
            FechaInicio = new DateOnly(2025, 1, 1),
            FechaFin = new DateOnly(2025, 1, 15),
            IdPeriodo = "2026A",
            IdCarrera = 50801,
            CodigoPlantilla = "PEA_OFICIAL",
            Alcance = "CARRERA",
            CreadoPor = 50802,
            Activo = true
        };
        db.DocCalendarioEventosNormativos.AddRange(evSinPlantilla, evPea, evPlan, evPlanDoc, evPeaCarrera);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        Assert.Null(await sut.GetCumplimientoEventoAsync("no-existe", 50899, "dosier_admin"));

        var sinTpl = await sut.GetCumplimientoEventoAsync("ev-sin-tpl", 50899, "dosier_admin");
        Assert.NotNull(sinTpl);
        Assert.Empty(sinTpl.Detalle);

        // PEA agrupado por carrera (Admin) y por docente (CoordCarrera)
        var peaAdmin = await sut.GetCumplimientoEventoAsync("ev-pea-macro", 50899, "dosier_admin");
        Assert.NotNull(peaAdmin);
        Assert.True(peaAdmin.EsVencido);
        Assert.Equal(2, peaAdmin.TotalEsperado);
        Assert.Equal(1, peaAdmin.TotalEntregados);

        var peaCoord = await sut.GetCumplimientoEventoAsync("ev-pea-carrera", 50802, "dosier_coord_carrera");
        Assert.NotNull(peaCoord);
        Assert.Single(peaCoord.Detalle);
        Assert.Equal("DOCENTE", peaCoord.Detalle[0].Tipo);

        // Plan Analítico (genérico) agrupado por carrera (Admin) y por docente (Docente)
        var planAdmin = await sut.GetCumplimientoEventoAsync("ev-plan-macro", 50899, "dosier_admin");
        Assert.NotNull(planAdmin);
        Assert.Equal(1, planAdmin.TotalEntregados);

        var planDoc = await sut.GetCumplimientoEventoAsync("ev-plan-doc", 50802, "dosier_coord_carrera");
        Assert.NotNull(planDoc);
        Assert.Single(planDoc.Detalle);
        Assert.Equal("Entregado", planDoc.Detalle[0].Estado);
    }
}
