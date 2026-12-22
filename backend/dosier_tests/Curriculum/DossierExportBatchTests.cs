using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Storage;
using dosier_application.Curriculum.Interfaces;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using iText.Html2pdf;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace dosier_tests.Curriculum;

public class DossierExportBatchTests
{
    private static readonly int[] Carrera10 = [10];
    private static readonly int[] Carrera51001 = [51001];
    private static readonly int[] Carrera51002 = [51002];

    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"DossierBatchTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    private static byte[] GenerateMinimalPdfBytes(string text)
    {
        using var ms = new MemoryStream();
        HtmlConverter.ConvertToPdf($"<html><body><h1>{text}</h1></body></html>", ms);
        return ms.ToArray();
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ExportarLoteAsync_ValidacionesSeguridadYArgumentos()
    {
        await using var db = CreateContext();
        var sut = new DossierExportService(
            db,
            Mock.Of<IDocumentInstanceService>(),
            Mock.Of<IDocumentDataOrchestrator>(),
            Mock.Of<IDocumentEngine>(),
            Mock.Of<IFileStorageService>(),
            NullLogger<DossierExportService>.Instance);

        await Assert.ThrowsAsync<ArgumentNullException>(() =>
            sut.ExportarLoteAsync(null!, "Admin"));

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.ExportarLoteAsync(new DescargaLotePeaRequestDto(), "Coord", allowedCarreraIds: Array.Empty<int>()));

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.ExportarLoteAsync(new DescargaLotePeaRequestDto { IdCarrera = 99 }, "Coord", allowedCarreraIds: Carrera10));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ExportarLoteAsync_InstanciasNoPea_ExportaZipYPdfConsolidado()
    {
        await using var db = CreateContext();
        db.Carreras.Add(new Carrera { IdCarrera = 51001, Carrera1 = "Desarrollo de Software", EsInstituto = 1, Activa = true });
        db.Asignaturas.Add(new Asignatura { IdAsignatura = 51001, Codigo = "SW-101", Asignatura1 = "Algoritmos" });

        var inst = DocumentInstance.Create(
            "PLAN_ANALITICO", 1, "exp-51001", "1700001001",
            title: "Plan Analítico Algoritmos",
            idPeriodo: "2026A",
            idCarrera: 51001,
            idAsignatura: 51001,
            idDocentePropietario: "1700001001");
        inst.SetWorkflowState("Aprobado", markApproved: true);
        inst.SetFinalPdfPath("plan_51001.pdf");
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var pdfBytes = GenerateMinimalPdfBytes("Plan Analitico Algoritmos");
        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.FileExists("plan_51001.pdf")).Returns(true);
        storage.Setup(s => s.GetFileAsync("plan_51001.pdf")).ReturnsAsync(pdfBytes);

        var sut = new DossierExportService(
            db,
            Mock.Of<IDocumentInstanceService>(),
            Mock.Of<IDocumentDataOrchestrator>(),
            Mock.Of<IDocumentEngine>(),
            storage.Object,
            NullLogger<DossierExportService>.Instance);

        var reqZip = new DescargaLotePeaRequestDto
        {
            TemplateCode = "PLAN_ANALITICO",
            AllMatchingFilter = true,
            IdPeriodo = "2026A",
            IdCarrera = 51001,
            Search = "algoritmos",
            Formato = "zip"
        };
        var zipRes = await sut.ExportarLoteAsync(reqZip, "Admin Ejemplo", Carrera51001);
        Assert.Equal("application/zip", zipRes.ContentType);
        Assert.Equal(1, zipRes.TotalDocumentos);
        Assert.True(zipRes.FileBytes.Length > 0);

        var reqPdf = new DescargaLotePeaRequestDto
        {
            TemplateCode = "PLAN_ANALITICO",
            Uuids = new List<string> { inst.Uuid },
            Formato = "pdf_consolidado"
        };
        var pdfRes = await sut.ExportarLoteAsync(reqPdf, "Admin Ejemplo", Carrera51001);
        Assert.Equal("application/pdf", pdfRes.ContentType);
        Assert.Equal(1, pdfRes.TotalDocumentos);
        Assert.True(pdfRes.FileBytes.Length > 0);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ExportarLoteAsync_ModoPeaConFiltrosYSearch_ExportaPdfConsolidado()
    {
        await using var db = CreateContext();
        db.Carreras.Add(new Carrera { IdCarrera = 51002, Carrera1 = "Redes", EsInstituto = 1, Activa = true });
        db.Asignaturas.Add(new Asignatura { IdAsignatura = 51002, Codigo = "RD-201", Asignatura1 = "Enrutamiento" });
        db.DocPeas.Add(new DocPea
        {
            IdPea = 51002,
            Uuid = "pea-51002",
            IdCarrera = 51002,
            IdAsignatura = 51002,
            IdPeriodo = "2026A",
            IdDocenteElaborador = "1700001002",
            Estado = "Aprobado",
            Modalidad = "Presencial",
            Activo = true
        });
        await db.SaveChangesAsync();

        var pdfBytes = GenerateMinimalPdfBytes("PEA Enrutamiento");
        var inst = DocumentInstance.Create("PEA_OFICIAL", 1, "pea-51002", "1700001002", "PEA Enrutamiento");
        inst.SetFinalPdfPath("peas/51002.pdf");

        var instanceMock = new Mock<IDocumentInstanceService>();
        instanceMock.Setup(s => s.GetByEntityAsync("pea-51002", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<DocumentInstance> { inst });

        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.FileExists("peas/51002.pdf")).Returns(true);
        storage.Setup(s => s.GetFileAsync("peas/51002.pdf")).ReturnsAsync(pdfBytes);

        var sut = new DossierExportService(
            db,
            instanceMock.Object,
            Mock.Of<IDocumentDataOrchestrator>(),
            Mock.Of<IDocumentEngine>(),
            storage.Object,
            NullLogger<DossierExportService>.Instance);

        var res = await sut.ExportarLoteAsync(new DescargaLotePeaRequestDto
        {
            AllMatchingFilter = true,
            IdPeriodo = "2026A",
            Estado = "Aprobado",
            Modalidad = "presen",
            IdDocente = "1700001002",
            Search = "enrutamiento",
            Formato = "pdf_consolidado"
        }, "Admin Ejemplo", Carrera51002);

        Assert.Equal("application/pdf", res.ContentType);
        Assert.Equal(1, res.TotalDocumentos);
        Assert.True(res.FileBytes.Length > 0);
    }
}
