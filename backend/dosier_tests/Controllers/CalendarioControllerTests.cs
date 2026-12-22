using System.Security.Claims;
using dosier_api.Controllers;
using dosier_application.Calendario;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Xunit;

namespace dosier_tests.Controllers;

public class CalendarioControllerTests
{
    private static (CalendarioController Controller, Mock<ICalendarioService> Service) CreateController(IEnumerable<Claim> claims)
    {
        var svc = new Mock<ICalendarioService>();
        var ctrl = new CalendarioController(svc.Object)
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

    private static EventoNormativoDto SampleEventoDto() => new(
        Uuid: null,
        Titulo: "Entrega PEA",
        Descripcion: "Descripción",
        TipoEvento: "Hito",
        FechaInicio: new DateOnly(2026, 5, 1),
        FechaFin: new DateOnly(2026, 5, 15),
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
        IdCarrera: 10);

    private static DesglosarEventoRequest SampleDesglose() => new(
        "Subplazo",
        "Detalle",
        new DateOnly(2026, 5, 2),
        new DateOnly(2026, 5, 10),
        10,
        null,
        2,
        "#0070f3",
        "Media");

    [Fact]
    [Trait("Category", "Unit")]
    public async Task Endpoints_SinUsuarioAutenticado_RetornanUnauthorized()
    {
        var (ctrl, _) = CreateController(Array.Empty<Claim>());

        Assert.IsType<UnauthorizedResult>(await ctrl.GetCarrerasUsuario());
        Assert.IsType<UnauthorizedResult>(await ctrl.GetCatalogoPlanificacion());
        Assert.IsType<UnauthorizedResult>(await ctrl.GetCumplimientoEvento("e1"));
        Assert.IsType<UnauthorizedResult>(await ctrl.DesglosarEvento("e1", SampleDesglose()));
        Assert.IsType<UnauthorizedResult>(await ctrl.GetEventos(new DateOnly(2026, 1, 1), new DateOnly(2026, 12, 31)));
        Assert.IsType<UnauthorizedResult>(await ctrl.CreateUsuarioEvento(SampleEventoDto()));
        Assert.IsType<UnauthorizedResult>(await ctrl.UpdateUsuarioEvento("e1", SampleEventoDto()));
        Assert.IsType<UnauthorizedResult>(await ctrl.DeleteUsuarioEvento("e1"));
        Assert.IsType<UnauthorizedResult>(await ctrl.CreateNormativo(SampleEventoDto()));
        Assert.IsType<UnauthorizedResult>(await ctrl.UpdateNormativo("e1", SampleEventoDto()));
        Assert.IsType<UnauthorizedResult>(await ctrl.DeleteNormativo("e1"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task Endpoints_RutasExitoYErrores_CubreTodasLasRamas()
    {
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "1700000401"),
            new Claim(ClaimTypes.Role, "dosier_coord_acad")
        };
        var (ctrl, svc) = CreateController(claims);
        svc.Setup(s => s.ResolveUserIdBySigafiAsync("1700000401")).ReturnsAsync(50401);

        svc.Setup(s => s.GetCarrerasUsuarioAsync(50401, "dosier_coord_acad")).ReturnsAsync(Array.Empty<CalendarioCarreraDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetCarrerasUsuario());

        svc.Setup(s => s.GetCatalogoPlanificacionAsync(50401, "dosier_coord_acad", 10))
            .ReturnsAsync(new CalendarioCatalogoDto("2026A", "2026-I", Array.Empty<CalendarioPlantillaDto>(), Array.Empty<CalendarioCarreraDto>(), Array.Empty<CalendarioDocenteDto>()));
        Assert.IsType<OkObjectResult>(await ctrl.GetCatalogoPlanificacion(10));

        svc.SetupSequence(s => s.GetCumplimientoEventoAsync("ev1", 50401, "dosier_coord_acad"))
            .ReturnsAsync((CalendarioCumplimientoDto?)null)
            .ReturnsAsync(new CalendarioCumplimientoDto("ev1", "Entrega", "PEA_OFICIAL", "PEA", new DateOnly(2026, 5, 15), false, 0, 0, 0, 0, 0, Array.Empty<CalendarioCumplimientoItemDto>()));
        Assert.IsType<NotFoundResult>(await ctrl.GetCumplimientoEvento("ev1"));
        Assert.IsType<OkObjectResult>(await ctrl.GetCumplimientoEvento("ev1"));

        svc.SetupSequence(s => s.DesglosarEventoAsync("ev1", It.IsAny<DesglosarEventoRequest>(), 50401, "dosier_coord_acad"))
            .ReturnsAsync(new CalendarioOperacionResult(false, NotFound: true))
            .ReturnsAsync(new CalendarioOperacionResult(false, Forbidden: true))
            .ReturnsAsync(new CalendarioOperacionResult(false, ErrorMessage: "Fecha inválida"))
            .ReturnsAsync(new CalendarioOperacionResult(true, Uuid: "sub-1"));
        Assert.IsType<NotFoundObjectResult>(await ctrl.DesglosarEvento("ev1", SampleDesglose()));
        Assert.IsType<ForbidResult>(await ctrl.DesglosarEvento("ev1", SampleDesglose()));
        Assert.IsType<BadRequestObjectResult>(await ctrl.DesglosarEvento("ev1", SampleDesglose()));
        Assert.IsType<CreatedResult>(await ctrl.DesglosarEvento("ev1", SampleDesglose()));

        svc.Setup(s => s.GetEventosAsync(It.IsAny<DateOnly>(), It.IsAny<DateOnly>(), "dosier_coord_acad", 50401, null))
            .ReturnsAsync(Array.Empty<CalendarioEventoDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetEventos(new DateOnly(2026, 1, 1), new DateOnly(2026, 6, 30)));

        svc.SetupSequence(s => s.CreateEventoValidadoAsync(It.IsAny<EventoNormativoDto>(), 50401, "dosier_coord_acad"))
            .ReturnsAsync(new CalendarioOperacionResult(false, Forbidden: true))
            .ReturnsAsync(new CalendarioOperacionResult(false))
            .ReturnsAsync(new CalendarioOperacionResult(true, Uuid: "ev-new"));
        Assert.IsType<ForbidResult>(await ctrl.CreateUsuarioEvento(SampleEventoDto()));
        Assert.IsType<BadRequestObjectResult>(await ctrl.CreateUsuarioEvento(SampleEventoDto()));
        Assert.IsType<CreatedResult>(await ctrl.CreateUsuarioEvento(SampleEventoDto()));

        svc.SetupSequence(s => s.UpdateEventoValidadoAsync("ev1", It.IsAny<EventoNormativoDto>(), 50401, "dosier_coord_acad"))
            .ReturnsAsync(new CalendarioOperacionResult(false, NotFound: true))
            .ReturnsAsync(new CalendarioOperacionResult(false, Forbidden: true))
            .ReturnsAsync(new CalendarioOperacionResult(false))
            .ReturnsAsync(new CalendarioOperacionResult(true));
        Assert.IsType<NotFoundResult>(await ctrl.UpdateUsuarioEvento("ev1", SampleEventoDto()));
        Assert.IsType<ForbidResult>(await ctrl.UpdateUsuarioEvento("ev1", SampleEventoDto()));
        Assert.IsType<BadRequestObjectResult>(await ctrl.UpdateUsuarioEvento("ev1", SampleEventoDto()));
        Assert.IsType<OkObjectResult>(await ctrl.UpdateUsuarioEvento("ev1", SampleEventoDto()));

        svc.SetupSequence(s => s.DeleteUsuarioEventoAsync("ev1", 50401, "dosier_coord_acad"))
            .ReturnsAsync((bool?)null)
            .ReturnsAsync(false)
            .ReturnsAsync(true);
        Assert.IsType<NotFoundResult>(await ctrl.DeleteUsuarioEvento("ev1"));
        Assert.IsType<ForbidResult>(await ctrl.DeleteUsuarioEvento("ev1"));
        Assert.IsType<OkObjectResult>(await ctrl.DeleteUsuarioEvento("ev1"));

        // Normativos
        svc.Setup(s => s.GetNormativosAsync()).ReturnsAsync(Array.Empty<EventoNormativoDto>());
        Assert.IsType<OkObjectResult>(await ctrl.GetNormativos());

        svc.SetupSequence(s => s.CreateEventoValidadoAsync(It.IsAny<EventoNormativoDto>(), 50401, "dosier_coord_acad"))
            .ReturnsAsync(new CalendarioOperacionResult(false, Forbidden: true))
            .ReturnsAsync(new CalendarioOperacionResult(false))
            .ReturnsAsync(new CalendarioOperacionResult(true, Uuid: "norm-1"));
        Assert.IsType<ForbidResult>(await ctrl.CreateNormativo(SampleEventoDto()));
        Assert.IsType<BadRequestObjectResult>(await ctrl.CreateNormativo(SampleEventoDto()));
        Assert.IsType<CreatedAtActionResult>(await ctrl.CreateNormativo(SampleEventoDto()));

        svc.SetupSequence(s => s.UpdateEventoValidadoAsync("norm-1", It.IsAny<EventoNormativoDto>(), 50401, "dosier_coord_acad"))
            .ReturnsAsync(new CalendarioOperacionResult(false, NotFound: true))
            .ReturnsAsync(new CalendarioOperacionResult(false, Forbidden: true))
            .ReturnsAsync(new CalendarioOperacionResult(false))
            .ReturnsAsync(new CalendarioOperacionResult(true));
        Assert.IsType<NotFoundResult>(await ctrl.UpdateNormativo("norm-1", SampleEventoDto()));
        Assert.IsType<ForbidResult>(await ctrl.UpdateNormativo("norm-1", SampleEventoDto()));
        Assert.IsType<BadRequestObjectResult>(await ctrl.UpdateNormativo("norm-1", SampleEventoDto()));
        Assert.IsType<OkObjectResult>(await ctrl.UpdateNormativo("norm-1", SampleEventoDto()));

        svc.SetupSequence(s => s.DeleteUsuarioEventoAsync("norm-1", 50401, "dosier_coord_acad"))
            .ReturnsAsync((bool?)null)
            .ReturnsAsync(false)
            .ReturnsAsync(true);
        Assert.IsType<NotFoundResult>(await ctrl.DeleteNormativo("norm-1"));
        Assert.IsType<ForbidResult>(await ctrl.DeleteNormativo("norm-1"));
        Assert.IsType<OkObjectResult>(await ctrl.DeleteNormativo("norm-1"));
    }

    [Theory]
    [Trait("Category", "Unit")]
    [InlineData("dosier_admin")]
    [InlineData("dosier_vicerrector")]
    [InlineData("dosier_coord_carrera")]
    [InlineData("dosier_docente")]
    public async Task ResolvePrimaryRole_PriorizaCorrectamenteCadaRol(string expectedRole)
    {
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "1700000402"),
            new Claim("roles", expectedRole)
        };
        var (ctrl, svc) = CreateController(claims);
        svc.Setup(s => s.ResolveUserIdBySigafiAsync("1700000402")).ReturnsAsync(50402);
        svc.Setup(s => s.GetCarrerasUsuarioAsync(50402, expectedRole)).ReturnsAsync(Array.Empty<CalendarioCarreraDto>());

        var res = await ctrl.GetCarrerasUsuario();
        Assert.IsType<OkObjectResult>(res);
        svc.Verify(s => s.GetCarrerasUsuarioAsync(50402, expectedRole), Times.Once);
    }
}
