using System.Security.Claims;
using dosier_api.Controllers;
using dosier_application.Curriculum.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace dosier_tests.Controllers;

public class PeaControllerBatchTests
{
    private static PeaController CreateController(
        IDossierExportService? exportService,
        IEnumerable<Claim> claims,
        IAutoridadCurricularResolver? autoridadResolver = null)
    {
        var services = new ServiceCollection();
        if (autoridadResolver != null) services.AddSingleton(autoridadResolver);
        var provider = services.BuildServiceProvider();

        return new PeaController(
            Mock.Of<IPeaService>(),
            Mock.Of<IPeaAiAssistantService>(),
            Mock.Of<IPeaDocumentExtractorService>(),
            NullLogger<PeaController>.Instance,
            exportService)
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
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task DescargarLote_SinServicio_Retorna503()
    {
        var ctrl = CreateController(null, Array.Empty<Claim>());
        var res = Assert.IsType<ObjectResult>(await ctrl.DescargarLote(new DescargaLotePeaRequestDto()));
        Assert.Equal(503, res.StatusCode);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task DescargarLote_AdminCoordYExcepciones_CubreTodasLasRamas()
    {
        var exportMock = new Mock<IDossierExportService>();
        exportMock.Setup(e => e.ExportarLoteAsync(It.IsAny<DescargaLotePeaRequestDto>(), "Admin Ejemplo", null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new BatchExportResult(new byte[] { 1, 2, 3 }, "application/zip", "lote.zip", 3));

        var ctrlAdmin = CreateController(exportMock.Object, new[]
        {
            new Claim("nombre", "Admin Ejemplo"),
            new Claim(ClaimTypes.Role, "dosier_admin")
        });

        var fileRes = Assert.IsType<FileContentResult>(await ctrlAdmin.DescargarLote(new DescargaLotePeaRequestDto { IdPeriodo = "2026A" }));
        Assert.Equal("application/zip", fileRes.ContentType);
        Assert.Equal("3", ctrlAdmin.Response.Headers["X-Batch-Total-Documents"].ToString());

        // Coordinador de carrera con IAutoridadCurricularResolver
        var autMock = new Mock<IAutoridadCurricularResolver>();
        autMock.Setup(a => a.GetCarrerasCoordinadasAsync("1700001201", "2026A", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<int> { 5 });

        exportMock.Setup(e => e.ExportarLoteAsync(It.IsAny<DescargaLotePeaRequestDto>(), It.IsAny<string>(), It.Is<IReadOnlyCollection<int>?>(c => c != null && c.Contains(5)), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new BatchExportResult(new byte[] { 4, 5 }, "application/pdf", "lote.pdf", 1));

        var ctrlCoord = CreateController(exportMock.Object, new[]
        {
            new Claim("id_sigafi", "1700001201"),
            new Claim(ClaimTypes.Name, "Coord Ejemplo"),
            new Claim(ClaimTypes.Role, "dosier_coord_carrera")
        }, autMock.Object);
        Assert.IsType<FileContentResult>(await ctrlCoord.DescargarLote(new DescargaLotePeaRequestDto { IdPeriodo = "2026A" }));

        // Coordinador sin resolver -> pasa arreglo vacío y maneja excepciones 403, 404, 400, 500
        var exportErr = new Mock<IDossierExportService>();
        exportErr.SetupSequence(e => e.ExportarLoteAsync(It.IsAny<DescargaLotePeaRequestDto>(), It.IsAny<string>(), It.IsAny<IReadOnlyCollection<int>?>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new UnauthorizedAccessException("Sin carrera"))
            .ThrowsAsync(new KeyNotFoundException("Sin docs"))
            .ThrowsAsync(new ArgumentException("Filtro inválido"))
            .ThrowsAsync(new InvalidOperationException("Fallo interno"));

        var ctrlCoordNoRes = CreateController(exportErr.Object, new[] { new Claim(ClaimTypes.Role, "dosier_coord_carrera") });
        Assert.Equal(403, Assert.IsType<ObjectResult>(await ctrlCoordNoRes.DescargarLote(new DescargaLotePeaRequestDto())).StatusCode);
        Assert.IsType<NotFoundObjectResult>(await ctrlCoordNoRes.DescargarLote(new DescargaLotePeaRequestDto()));
        Assert.IsType<BadRequestObjectResult>(await ctrlCoordNoRes.DescargarLote(new DescargaLotePeaRequestDto()));
        Assert.Equal(500, Assert.IsType<ObjectResult>(await ctrlCoordNoRes.DescargarLote(new DescargaLotePeaRequestDto())).StatusCode);
    }
}
