using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Storage;
using dosier_api.Controllers;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using iText.Html2pdf;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace dosier_tests.Curriculum
{
    public class DossierExportServiceTests
    {
        private static DosierContext CrearContextoEnMemoria(string dbName)
        {
            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseInMemoryDatabase(databaseName: dbName)
                .Options;
            return new DosierContext(options);
        }

        [Fact]
        public async Task CompilarDossierPeriodo_SinPeasAprobados_LanzaKeyNotFoundException()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CompilarDossierPeriodo_SinPeasAprobados_LanzaKeyNotFoundException));
            ctx.Periodos.Add(new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026 - MARZO 2027", Periodoactivoinstituto = 1 });
            await ctx.SaveChangesAsync();

            var service = new DossierExportService(
                ctx,
                Mock.Of<IDocumentInstanceService>(),
                Mock.Of<IDocumentDataOrchestrator>(),
                Mock.Of<IDocumentEngine>(),
                Mock.Of<IFileStorageService>(),
                NullLogger<DossierExportService>.Instance);

            await Assert.ThrowsAsync<KeyNotFoundException>(() =>
                service.CompilarDossierPeriodoAsync("OCT2026", null, "Vicerrector Test"));
        }

        [Fact]
        public async Task CompilarDossierPeriodo_ConPeasAprobados_CompilaPdfValidoYCombinaAnexos()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CompilarDossierPeriodo_ConPeasAprobados_CompilaPdfValidoYCombinaAnexos));
            ctx.Periodos.Add(new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026 - MARZO 2027", Periodoactivoinstituto = 1 });
            ctx.Carreras.Add(new Carrera { IdCarrera = 9, Carrera1 = "DESARROLLO DE SOFTWARE", EsInstituto = 1, Activa = true });
            ctx.Asignaturas.Add(new Asignatura { IdAsignatura = 101, Codigo = "SOF-101", Asignatura1 = "PROGRAMACION I" });

            var peaUuid = Guid.NewGuid().ToString();
            ctx.DocPeas.Add(new DocPea
            {
                IdPea = 1,
                Uuid = peaUuid,
                IdCarrera = 9,
                IdAsignatura = 101,
                IdPeriodo = "OCT2026",
                Estado = "Aprobado",
                Activo = true,
                FechaAprobado = DateTime.UtcNow
            });
            await ctx.SaveChangesAsync();

            // Generar un PDF real mínimo con iText para simular el anexo del PEA firmado
            byte[] anexoPdf;
            using (var ms = new MemoryStream())
            {
                HtmlConverter.ConvertToPdf("<html><body><h1>PEA PROGRAMACION I</h1></body></html>", ms);
                anexoPdf = ms.ToArray();
            }

            var instancia = DocumentInstance.Create("PEA_OFICIAL", 1, peaUuid, "docente", "PEA Programación I");
            instancia.SetFinalPdfPath("peas/inst-001.pdf");

            var instanceMock = new Mock<IDocumentInstanceService>();
            instanceMock
                .Setup(s => s.GetByEntityAsync(peaUuid, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<DocumentInstance> { instancia });

            var storageMock = new Mock<IFileStorageService>();
            storageMock.Setup(s => s.FileExists("peas/inst-001.pdf")).Returns(true);
            storageMock.Setup(s => s.GetFileAsync("peas/inst-001.pdf")).ReturnsAsync(anexoPdf);

            var service = new DossierExportService(
                ctx,
                instanceMock.Object,
                Mock.Of<IDocumentDataOrchestrator>(),
                Mock.Of<IDocumentEngine>(),
                storageMock.Object,
                NullLogger<DossierExportService>.Instance);

            var result = await service.CompilarDossierPeriodoAsync("OCT2026", null, "FREDDY BAÑO");

            Assert.Equal(1, result.TotalDocumentos);
            Assert.Equal("DOSSIER_INSTITUCIONAL_PEA_OCT2026.pdf", result.FileName);
            Assert.True(result.PdfBytes.Length > anexoPdf.Length);
            Assert.StartsWith("%PDF-", Encoding.ASCII.GetString(result.PdfBytes, 0, 5));

            var method = typeof(PeaController).GetMethod(nameof(PeaController.DescargarDossierInstitucionalPdf));
            var auth = method?.GetCustomAttribute<AuthorizeAttribute>();
            Assert.NotNull(auth);
            Assert.Contains("dosier_vicerrector", auth!.Roles);
        }
    }
}
