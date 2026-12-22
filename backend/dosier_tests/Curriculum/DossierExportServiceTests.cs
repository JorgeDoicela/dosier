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
        private static readonly int[] Carrera9 = [9];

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

        [Fact]
        public async Task ExportarLoteAsync_GeneraZipConFiltrosYAislaPorCarreraCoordinada()
        {
            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseInMemoryDatabase(nameof(ExportarLoteAsync_GeneraZipConFiltrosYAislaPorCarreraCoordinada))
                .Options;

            await using var ctx = new DosierContext(options);
            ctx.Carreras.AddRange(
                new Carrera { IdCarrera = 9, Carrera1 = "Desarrollo de Software", EsInstituto = 1 },
                new Carrera { IdCarrera = 19, Carrera1 = "Gastronomía", EsInstituto = 1 }
            );
            ctx.Asignaturas.AddRange(
                new Asignatura { IdAsignatura = 100, Codigo = "SOF-101", Asignatura1 = "Programación I" },
                new Asignatura { IdAsignatura = 200, Codigo = "GAS-101", Asignatura1 = "Cocina Básica" }
            );

            var uuidSof = "pea-lote-sof-001";
            var uuidGas = "pea-lote-gas-002";
            ctx.DocPeas.AddRange(
                new DocPea
                {
                    IdPea = 10,
                    Uuid = uuidSof,
                    IdCarrera = 9,
                    IdAsignatura = 100,
                    IdPeriodo = "OCT2026",
                    Estado = "EnRevision",
                    Activo = true
                },
                new DocPea
                {
                    IdPea = 11,
                    Uuid = uuidGas,
                    IdCarrera = 19,
                    IdAsignatura = 200,
                    IdPeriodo = "OCT2026",
                    Estado = "Borrador",
                    Activo = true
                }
            );
            await ctx.SaveChangesAsync();

            byte[] pdfSample;
            using (var ms = new MemoryStream())
            {
                HtmlConverter.ConvertToPdf("<html><body><h1>PEA LOTE</h1></body></html>", ms);
                pdfSample = ms.ToArray();
            }

            var instSof = DocumentInstance.Create("PEA_OFICIAL", 1, uuidSof, "doc1", "PEA SOF");
            instSof.SetFinalPdfPath("peas/lote-sof.pdf");
            var instGas = DocumentInstance.Create("PEA_OFICIAL", 1, uuidGas, "doc2", "PEA GAS");
            instGas.SetFinalPdfPath("peas/lote-gas.pdf");

            var instanceMock = new Mock<IDocumentInstanceService>();
            instanceMock.Setup(s => s.GetByEntityAsync(uuidSof, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<DocumentInstance> { instSof });
            instanceMock.Setup(s => s.GetByEntityAsync(uuidGas, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<DocumentInstance> { instGas });

            var storageMock = new Mock<IFileStorageService>();
            storageMock.Setup(s => s.FileExists(It.IsAny<string>())).Returns(true);
            storageMock.Setup(s => s.GetFileAsync(It.IsAny<string>())).ReturnsAsync(pdfSample);

            var service = new DossierExportService(
                ctx,
                instanceMock.Object,
                Mock.Of<IDocumentDataOrchestrator>(),
                Mock.Of<IDocumentEngine>(),
                storageMock.Object,
                NullLogger<DossierExportService>.Instance);

            // 1. Coordinador de Carrera 9 con AllMatchingFilter=true recibe solo el PEA de su carrera en ZIP
            var zipCoord = await service.ExportarLoteAsync(
                new dosier_application.Curriculum.Interfaces.DescargaLotePeaRequestDto
                {
                    Formato = "zip",
                    AllMatchingFilter = true,
                    IdPeriodo = "OCT2026"
                },
                "Coord Software",
                allowedCarreraIds: Carrera9);

            Assert.Equal("application/zip", zipCoord.ContentType);
            Assert.Equal(1, zipCoord.TotalDocumentos);
            Assert.EndsWith(".zip", zipCoord.FileName);

            using (var zipMs = new MemoryStream(zipCoord.FileBytes))
            using (var archive = new System.IO.Compression.ZipArchive(zipMs, System.IO.Compression.ZipArchiveMode.Read))
            {
                Assert.Single(archive.Entries);
                Assert.Contains("SOF-101", archive.Entries[0].FullName);
            }

            // 2. Coordinador de Carrera 9 intentando pedir carrera 19 -> 403 (UnauthorizedAccessException)
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.ExportarLoteAsync(
                    new dosier_application.Curriculum.Interfaces.DescargaLotePeaRequestDto
                    {
                        Formato = "zip",
                        AllMatchingFilter = true,
                        IdCarrera = 19
                    },
                    "Coord Software",
                    allowedCarreraIds: Carrera9));

            // 3. Autoridad transversal recibe ambos PEAs sin restringir solo a Aprobados
            var zipGlobal = await service.ExportarLoteAsync(
                new dosier_application.Curriculum.Interfaces.DescargaLotePeaRequestDto
                {
                    Formato = "zip",
                    AllMatchingFilter = true,
                    IdPeriodo = "OCT2026"
                },
                "Vicerrectorado");
            Assert.Equal(2, zipGlobal.TotalDocumentos);
        }
    }
}
