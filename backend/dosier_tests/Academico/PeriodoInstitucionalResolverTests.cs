using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;
using dosier_infrastructure.Academico;
using dosier_infrastructure.data.models;

namespace dosier_tests.Academico;

public class PeriodoInstitucionalResolverTests
{
    private static readonly string[] ExpectedTop3Periodos = ["OCT2026", "ABR2026", "OCT2025"];
    private static readonly string[] ExpectedDisabledAbr2026 = ["ABR2026"];
    private static readonly string[] ExpectedVisiblesConFuturo = ["OCT2026", "ABR2027", "OCT2025", "ABR2025"];
    private static readonly string[] RoleDocente = ["dosier_docente"];
    private static DosierContext CreateInMemoryContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "PeriodoInstitucional")]
    public async Task GetPeriodosInstitucionales_GarantizaUnicoActivo_YAislaConduccion()
    {
        var dbName = nameof(GetPeriodosInstitucionales_GarantizaUnicoActivo_YAislaConduccion);
        await using var context = CreateInMemoryContext(dbName);

        // 1. Arrange: Períodos mezclados de instituto y conducción con flags legados activo=1
        context.Periodos.AddRange(
            // Conducción (debe excluirse totalmente)
            new Periodo
            {
                IdPeriodo = "ENC2027",
                Detalle = "ENERO - JULIO 2027 CONDUCCION",
                EsConduccion = 1,
                EsInstituto = 0,
                Periodoactivoinstituto = 0,
                Activo = true,
                FechaInicial = new DateOnly(2027, 1, 9)
            },
            // Período activo oficial del instituto
            new Periodo
            {
                IdPeriodo = "OCT2026",
                Detalle = "OCTUBRE 2026 - MARZO 2027",
                EsConduccion = 0,
                EsInstituto = 1,
                Periodoactivoinstituto = 1,
                Activo = true,
                FechaInicial = new DateOnly(2026, 10, 2)
            },
            // Período anterior del instituto (concluido)
            new Periodo
            {
                IdPeriodo = "ABR2026",
                Detalle = "ABRIL - SEPTIEMBRE 2026",
                EsConduccion = 0,
                EsInstituto = 1,
                Periodoactivoinstituto = 0,
                Activo = true,
                FechaInicial = new DateOnly(2026, 4, 27)
            },
            // Período histórico de 2022 que tenía activo=1 por error humano en SIGAFI
            new Periodo
            {
                IdPeriodo = "OCT2022",
                Detalle = "OCTUBRE 2022 - MARZO 2023",
                EsConduccion = 0,
                EsInstituto = 1,
                Periodoactivoinstituto = 0,
                Activo = true, // Flag legado que antes causaba el bug
                FechaInicial = new DateOnly(2022, 10, 1)
            }
        );
        await context.SaveChangesAsync();

        var resolver = new PeriodoInstitucionalResolver(context, NullLogger<PeriodoInstitucionalResolver>.Instance);

        // 2. Act
        var periodos = await resolver.GetPeriodosInstitucionalesAsync();
        var activo = await resolver.GetPeriodoActivoAsync();
        var idActivo = await resolver.GetIdPeriodoActivoAsync();

        // 3. Assert
        // Aislamiento de Conducción: No debe existir ENC2027
        Assert.DoesNotContain(periodos, p => p.IdPeriodo == "ENC2027");

        // Exactamente 3 períodos institucionales
        Assert.Equal(3, periodos.Count);

        // Invariante de Único Activo: Solo uno tiene EsActivo == true
        var activos = periodos.Where(p => p.EsActivo).ToList();
        Assert.Single(activos);
        Assert.Equal("OCT2026", activos.First().IdPeriodo);

        // OCT2022 NO debe ser activo a pesar de tener activo = 1 en la BD
        var oct2022 = periodos.First(p => p.IdPeriodo == "OCT2022");
        Assert.False(oct2022.EsActivo);

        // El período activo resuelto debe ser OCT2026
        Assert.NotNull(activo);
        Assert.Equal("OCT2026", activo.IdPeriodo);
        Assert.Equal("OCT2026", idActivo);
    }

    [Fact]
    public async Task InvalidateCache_Y_CatalogsService_TogglePeriodo_MantieneUnicoActivoYRefrescaSsot()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        await using var context = new DosierContext(options);
        context.Periodos.AddRange(
            new Periodo
            {
                IdPeriodo = "OCT2026",
                Detalle = "OCTUBRE 2026 - MARZO 2027",
                EsConduccion = 0,
                EsInstituto = 1,
                Periodoactivoinstituto = 1,
                Activo = true,
                FechaInicial = new DateOnly(2026, 10, 1)
            },
            new Periodo
            {
                IdPeriodo = "ENE2027",
                Detalle = "ENERO 2027 - JUNIO 2027",
                EsConduccion = 0,
                EsInstituto = 1,
                Periodoactivoinstituto = 0,
                Activo = false,
                FechaInicial = new DateOnly(2027, 1, 1)
            }
        );
        await context.SaveChangesAsync();

        using var memoryCache = new Microsoft.Extensions.Caching.Memory.MemoryCache(
            new Microsoft.Extensions.Caching.Memory.MemoryCacheOptions());
        var logger = Microsoft.Extensions.Logging.Abstractions.NullLogger<PeriodoInstitucionalResolver>.Instance;
        var resolver = new PeriodoInstitucionalResolver(context, logger, memoryCache);

        // 1. Calentar caché: activo inicial = OCT2026
        Assert.Equal("OCT2026", await resolver.GetIdPeriodoActivoAsync());

        // 2. Activar ENE2027 vía CatalogsService -> debe desactivar OCT2026, activar ENE2027 e invalidar caché
        var catalogsService = new dosier_infrastructure.Common.CatalogsService(context, resolver);
        await catalogsService.TogglePeriodoAsync("ENE2027");

        // 3. Sin esperar expiración del TTL, el resolver devuelve inmediatamente ENE2027 como único activo
        var periodosTrasToggle = await resolver.GetPeriodosInstitucionalesAsync();
        Assert.Single(periodosTrasToggle, p => p.EsActivo);
        Assert.Equal("ENE2027", await resolver.GetIdPeriodoActivoAsync());
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "PeriodoInstitucional")]
    public async Task MetodosLookupSsot_ResuelvenDesdeCacheYAislanConduccion()
    {
        await using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
        context.Periodos.AddRange(
            new Periodo
            {
                IdPeriodo = "ENC2027",
                Detalle = "CONDUCCION 2027",
                EsConduccion = 1,
                EsInstituto = 0,
                Periodoactivoinstituto = 0,
                Activo = true,
                FechaInicial = new DateOnly(2027, 1, 9)
            },
            new Periodo
            {
                IdPeriodo = "OCT2026",
                Detalle = "  OCTUBRE 2026 - MARZO 2027  ",
                EsConduccion = 0,
                EsInstituto = 1,
                Periodoactivoinstituto = 1,
                Activo = true,
                FechaInicial = new DateOnly(2026, 10, 2)
            }
        );
        await context.SaveChangesAsync();

        var resolver = new PeriodoInstitucionalResolver(context, NullLogger<PeriodoInstitucionalResolver>.Instance);

        Assert.True(await resolver.ExistePeriodoInstitucionalAsync("oct2026"));
        Assert.False(await resolver.ExistePeriodoInstitucionalAsync("ENC2027"));
        Assert.Equal("OCTUBRE 2026 - MARZO 2027", await resolver.GetNombrePeriodoAsync("OCT2026"));
        Assert.Null(await resolver.GetNombrePeriodoAsync("ENC2027"));

        var map = await resolver.GetPeriodosMapAsync();
        Assert.Single(map);
        Assert.True(map.ContainsKey("OCT2026"));
        Assert.False(map.ContainsKey("ENC2027"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "PeriodoInstitucional")]
    public async Task CreatePeriodoAsync_ConActivoTrue_MantieneInvarianteUnicoActivo()
    {
        await using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
        context.Periodos.Add(new Periodo
        {
            IdPeriodo = "OCT2026",
            Detalle = "OCTUBRE 2026 - MARZO 2027",
            EsConduccion = 0,
            EsInstituto = 1,
            Periodoactivoinstituto = 1,
            Activo = true,
            FechaInicial = new DateOnly(2026, 10, 1)
        });
        await context.SaveChangesAsync();

        using var memoryCache = new Microsoft.Extensions.Caching.Memory.MemoryCache(
            new Microsoft.Extensions.Caching.Memory.MemoryCacheOptions());
        var resolver = new PeriodoInstitucionalResolver(context, NullLogger<PeriodoInstitucionalResolver>.Instance, memoryCache);
        var catalogsService = new dosier_infrastructure.Common.CatalogsService(context, resolver);

        // Calentar caché
        Assert.Equal("OCT2026", await resolver.GetIdPeriodoActivoAsync());

        // Crear nuevo período marcado como activo
        await catalogsService.CreatePeriodoAsync(new dosier_application.Common.Dtos.PeriodoMutationDto
        {
            IdPeriodo = "ABR2027",
            Detalle = "ABRIL - SEPTIEMBRE 2027",
            FechaInicial = new DateOnly(2027, 4, 1),
            FechaFinal = new DateOnly(2027, 9, 30),
            Activo = true
        });

        var periodos = await resolver.GetPeriodosInstitucionalesAsync();
        Assert.Single(periodos, p => p.EsActivo);
        Assert.Equal("ABR2027", await resolver.GetIdPeriodoActivoAsync());
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "PeriodoInstitucional")]
    public async Task LimiteMaxPeriodosVisibles_RetornaSoloLos3MasRecientes_YPreservaLookupHistorico()
    {
        await using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
        context.Periodos.AddRange(
            new Periodo { IdPeriodo = "ABR2027", Detalle = "ABRIL - SEPTIEMBRE 2027", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2027, 4, 1) },
            new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026 - MARZO 2027", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 1, FechaInicial = new DateOnly(2026, 10, 1) },
            new Periodo { IdPeriodo = "ABR2026", Detalle = "ABRIL - SEPTIEMBRE 2026", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2026, 4, 1) },
            new Periodo { IdPeriodo = "OCT2025", Detalle = "OCTUBRE 2025 - MARZO 2026", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2025, 10, 1) },
            new Periodo { IdPeriodo = "ABR2025", Detalle = "ABRIL - SEPTIEMBRE 2025", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2025, 4, 1) }
        );
        await context.SaveChangesAsync();

        var resolver = new PeriodoInstitucionalResolver(context, NullLogger<PeriodoInstitucionalResolver>.Instance);
        var catalogsService = new dosier_infrastructure.Common.CatalogsService(context, resolver);

        // Los listados visibles operativos excluyen períodos futuros (ABR2027) y devuelven el activo + los 2 anteriores
        var visibles = await resolver.GetPeriodosInstitucionalesAsync(
            limite: dosier_application.Academico.IPeriodoInstitucionalResolver.MaxPeriodosVisibles);
        var visiblesCatalogo = await catalogsService.GetPeriodosAsync();
        var todosCatalogo = await catalogsService.GetPeriodosAsync(incluirTodos: true);

        Assert.Equal(3, visibles.Count);
        Assert.Equal(ExpectedTop3Periodos, visibles.Select(p => p.IdPeriodo).ToArray());
        Assert.DoesNotContain(visibles, p => p.IdPeriodo == "ABR2027");

        // El catálogo operativo por defecto también respeta MostrarFuturos=false y el límite configurable
        Assert.Equal(3, visiblesCatalogo.Count);
        Assert.Equal(ExpectedTop3Periodos, visiblesCatalogo.Select(p => p.IdPeriodo).ToArray());

        // En el catálogo administrativo (incluirTodos: true) sí se incluyen períodos futuros pre-creados para poder activarlos
        Assert.Equal(5, todosCatalogo.Count);
        Assert.Contains(todosCatalogo, p => p.IdPeriodo == "ABR2027");

        // Los lookups históricos y futuros por ID siguen resolviendo períodos fuera del top 3
        Assert.Equal("ABRIL - SEPTIEMBRE 2027", await resolver.GetNombrePeriodoAsync("ABR2027"));
        Assert.Equal("OCTUBRE 2025 - MARZO 2026", await resolver.GetNombrePeriodoAsync("OCT2025"));
        Assert.Equal("ABRIL - SEPTIEMBRE 2025", await resolver.GetNombrePeriodoAsync("ABR2025"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "PeriodoInstitucional")]
    public async Task PeriodoHistorico_DocenteNuevoVeReferenciaHistoricaYSoloLecturaEnMotorDocumental()
    {
        await using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
        context.Periodos.AddRange(
            new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026 - MARZO 2027", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 1, FechaInicial = new DateOnly(2026, 10, 1) },
            new Periodo { IdPeriodo = "ABR2026", Detalle = "ABRIL - SEPTIEMBRE 2026", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2026, 4, 1) }
        );
        context.Carreras.Add(new Carrera { IdCarrera = 9, Carrera1 = "Desarrollo de Software", AliasCarrera = "TDS", EsInstituto = 1, Activa = true });
        context.Cursos.Add(new Curso { IdNivel = 1, IdCarrera = 9, Nivel = "PRIMERO" });
        context.Mallas.Add(new Malla { IdMalla = 1, IdCarrera = 9, Activa = true, Vigencia = 2026, Descripcion = "Malla 2026" });
        context.TiposAsignatura.Add(new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1 });
        context.Asignaturas.Add(new Asignatura { IdAsignatura = 101, Asignatura1 = "Programación I", Codigo = "TDS-101" });
        context.DetalleMallas.Add(new DetalleMalla { IdDetalleMalla = 10, IdMalla = 1, IdAsignatura = 101, IdNivel = 1, IdTipoAsignatura = 1, Creditos = 3, Horas = 144 });
        context.Modalidades.Add(new Modalidad { IdModalidad = 1, Modalidad1 = "PRESENCIAL", Sufijo = "P" });
        context.Profesores.Add(new Profesore { IdProfesor = "DOC-ANT", Nombres = "Carlos", Apellidos = "Mendoza", Activo = 1 });
        context.AsignacionesProfesores.AddRange(
            new AsignacionesProfesore { IdAsignacion = 500, IdProfesor = "DOC-ANT", IdPeriodo = "ABR2026", IdNivel = 1, IdAsignatura = 101, IdModalidad = 1, Paralelo = "A", Activo = 1 },
            new AsignacionesProfesore { IdAsignacion = 600, IdProfesor = "DOC-NUEVO", IdPeriodo = "OCT2026", IdNivel = 1, IdAsignatura = 101, IdModalidad = 1, Paralelo = "A", Activo = 1 }
        );
        var expAnt = new dosier_domain.Curriculum.Entities.DocExpedienteCurricular
        {
            IdExpediente = 70,
            Uuid = Guid.NewGuid().ToString(),
            CodigoExpediente = "EXP-70",
            IdAsignacion = 500,
            IdPeriodo = "ABR2026",
            IdCarrera = 9,
            IdAsignatura = 101,
            IdDocenteResponsable = "DOC-ANT"
        };
        context.DocExpedientesCurriculares.Add(expAnt);
        var docHist = Dosier.Domain.Common.Documents.DocumentInstance.Create(
            "PLAN_ANALITICO", 1, expAnt.Uuid, "DOC-ANT", "Plan Analítico Histórico", "PLAN_ANALITICO",
            idExpediente: 70, idPeriodo: "ABR2026", idCarrera: 9, idAsignatura: 101, idAsignacion: 500, idDocentePropietario: "DOC-ANT");
        context.DocumentInstances.Add(docHist);
        context.DocumentTemplates.Add(Dosier.Domain.Common.Documents.DocumentTemplate.Create(
            code: "PLAN_ANALITICO",
            name: "Plan Analítico",
            htmlContent: "<html></html>",
            category: Dosier.Domain.Common.Documents.DocumentCategory.PeaCurricular,
            scopeType: "ASIGNATURA",
            cardinality: "SINGLE"));
        await context.SaveChangesAsync();

        var resolver = new PeriodoInstitucionalResolver(context, NullLogger<PeriodoInstitucionalResolver>.Instance);
        var serviceProviderMock = new Moq.Mock<IServiceProvider>();
        var asigService = new AsignaturasDocenteService(
            context,
            resolver,
            serviceProviderMock.Object,
            NullLogger<AsignaturasDocenteService>.Instance);

        // 1. Docente nuevo consultando período anterior ABR2026 ve su asignatura por referencia histórica en solo lectura
        var listaHist = await asigService.GetMisAsignaturasAsync("DOC-NUEVO", "ABR2026");
        var itemHist = Assert.Single(listaHist);
        Assert.True(itemHist.EsPeriodoHistorico);
        Assert.True(itemHist.EsReferenciaHistorica);
        Assert.Equal("Carlos Mendoza", itemHist.NombreDocenteTitular);
        Assert.Equal(70, itemHist.IdExpediente);

        // 2. El motor documental bloquea creación de nuevos documentos en ABR2026
        var portfolioService = new Dosier.Infrastructure.Common.Documents.DocumentPortfolioService(context, resolver);
        var createBlocked = await portfolioService.CreatePortfolioInstanceAsync(
            new Dosier.Application.Common.Documents.CreatePortfolioInstanceRequest("PLAN_ANALITICO", IdExpediente: 70),
            idUsuario: 99,
            idSigafi: "DOC-NUEVO");
        Assert.False(createBlocked.Success);

        // 3. AccessPolicy concede rol Lector al docente nuevo y WorkflowService bloquea edición/firma aunque esté en Borrador
        var accessPolicy = new Dosier.Infrastructure.Common.Documents.DocumentAccessPolicy(context, resolver);
        var accessRole = await accessPolicy.ResolveAccessRoleAsync(docHist.Uuid, 99, "DOC-NUEVO", RoleDocente);
        Assert.Equal(Dosier.Application.Common.Documents.DocumentAccessRole.Lector, accessRole);

        var workflow = new Dosier.Infrastructure.Common.Documents.DocumentWorkflowService(
            context,
            accessPolicy,
            Array.Empty<Dosier.Application.Common.Documents.IDocumentValidator>(),
            resolver);
        var caps = await workflow.GetCapabilitiesAsync(docHist.Uuid, 99, "DOC-NUEVO", RoleDocente);
        Assert.NotNull(caps);
        Assert.False(caps!.PuedeEditar);
        Assert.False(caps.PuedeFirmar);
        Assert.False(caps.PuedeEnviarRevision);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "PeriodoInstitucional")]
    public async Task ConfiguracionDinamicaVisibilidad_AplicaLimiteDeshabilitadosYFuturos_SinOcultarActivo()
    {
        await using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
        context.Periodos.AddRange(
            new Periodo { IdPeriodo = "ABR2027", Detalle = "ABRIL 2027", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2027, 4, 1) },
            new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 1, FechaInicial = new DateOnly(2026, 10, 1) },
            new Periodo { IdPeriodo = "ABR2026", Detalle = "ABRIL 2026", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2026, 4, 1) },
            new Periodo { IdPeriodo = "OCT2025", Detalle = "OCTUBRE 2025", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2025, 10, 1) },
            new Periodo { IdPeriodo = "ABR2025", Detalle = "ABRIL 2025", EsConduccion = 0, EsInstituto = 1, Periodoactivoinstituto = 0, FechaInicial = new DateOnly(2025, 4, 1) }
        );
        await context.SaveChangesAsync();

        var resolver = new PeriodoInstitucionalResolver(context, NullLogger<PeriodoInstitucionalResolver>.Instance);
        var catalogsService = new dosier_infrastructure.Common.CatalogsService(context, resolver);

        // Configurar límite = 4, incluir futuros = true y deshabilitar ABR2026 + intento de deshabilitar el activo OCT2026
        var saved = await catalogsService.UpdatePeriodosVisibilidadConfigAsync(
            new dosier_application.Common.Dtos.PeriodosVisibilidadConfigDto
            {
                MaxPeriodosVisibles = 4,
                MostrarFuturos = true,
                PeriodosDeshabilitados = new List<string> { "ABR2026", "OCT2026" }
            },
            idUsuarioActor: 1);

        Assert.Equal(4, saved.MaxPeriodosVisibles);
        Assert.True(saved.MostrarFuturos);
        Assert.Equal(ExpectedDisabledAbr2026, saved.PeriodosDeshabilitados);

        var visibles = await resolver.GetPeriodosVisiblesOperativosAsync();
        Assert.Equal(ExpectedVisiblesConFuturo, visibles.Select(p => p.IdPeriodo).ToArray());

        // El catálogo administrativo con incluirTodos = true sigue mostrando todos (incluido el oculto) con su bandera
        var todosAdmin = await catalogsService.GetPeriodosAsync(incluirTodos: true);
        Assert.Equal(5, todosAdmin.Count);
        Assert.False(todosAdmin.Single(p => p.IdPeriodo == "ABR2026").HabilitadoEnSelectores);
        Assert.True(todosAdmin.Single(p => p.IdPeriodo == "OCT2026").HabilitadoEnSelectores);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "PeriodoInstitucional")]
    public void CatalogsController_AutorizaVicerrectorEnGestionYConfiguracionDePeriodos()
    {
        var controllerType = typeof(dosier_api.Controllers.CatalogsController);
        var methods = new[] { "CreatePeriodo", "UpdatePeriodo", "TogglePeriodo", "GetPeriodosConfig", "UpdatePeriodosConfig" };

        foreach (var methodName in methods)
        {
            var method = controllerType.GetMethod(methodName);
            Assert.NotNull(method);
            var authAttr = method!
                .GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), inherit: true)
                .OfType<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>()
                .FirstOrDefault();

            Assert.NotNull(authAttr);
            Assert.Contains("dosier_vicerrector", authAttr!.Roles ?? string.Empty, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("dosier_admin", authAttr.Roles ?? string.Empty, StringComparison.OrdinalIgnoreCase);
        }
    }
}

