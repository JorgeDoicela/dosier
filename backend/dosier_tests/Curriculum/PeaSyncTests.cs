using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Xunit;
using Moq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using dosier_infrastructure.data.models;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.Signatures;
using dosier_infrastructure.Signatures.Subservices;
using dosier_application.Common;
using dosier_application.Common.Notifications;
using dosier_domain.Identity.Entities;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
using Dosier.Infrastructure.Common.Documents.Providers;
using Dosier.Infrastructure.Common.Storage;
using dosier_application.Academico;
using dosier_application.Curriculum.Dtos;
using dosier_application.Curriculum.Interfaces;
using dosier_application.Security;
using dosier_infrastructure.Security;

namespace dosier_tests.Curriculum
{
    public class PeaSyncTests
    {
        private static DosierContext CreateInMemoryContext(string dbName)
        {
            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseInMemoryDatabase(databaseName: dbName)
                .Options;
            return new DosierContext(options);
        }

        private static PeaService CreatePeaService(DosierContext context, INotificationService? notificationService = null)
        {
            var mockResolver = new Mock<IAcademicContextResolver>();
            var mockExpedienteService = new Mock<IExpedienteCurricularService>();
            var mockFirmaElectronicaService = new Mock<IFirmaElectronicaService>();
            
            var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                {"DosierFirma:SigningSecret", "ClaveSecretaInstitucionalDOSIER2026SuperSegura!"},
                {"App:FrontendUrl", "https://dosier.istpet.edu.ec"}
            }).Build();

            var hashService = new SignatureHashService(config);

            var mockUrlService = new Mock<IAppUrlService>();
            mockUrlService.Setup(u => u.BuildFrontendUrl(It.IsAny<string>()))
                .Returns<string>(path => $"https://dosier.istpet.edu.ec{path}");

            return new PeaService(
                context,
                mockResolver.Object,
                mockExpedienteService.Object,
                hashService,
                mockUrlService.Object,
                mockFirmaElectronicaService.Object,
                notificationService: notificationService
            );
        }

        [Fact]
        public async Task SincronizarMetadataAsync_DebeSincronizarTodosLosCamposDelDocenteExitosamente()
        {
            // Arrange
            using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
            var service = CreatePeaService(context);

            string peaUuid = Guid.NewGuid().ToString();
            var pea = new DocPea
            {
                IdPea = 10,
                Uuid = peaUuid,
                Estado = "EnRevision",
                Activo = true,
                TotalHorasAsignatura = 144,
                Creditos = 3
            };
            context.DocPeas.Add(pea);
            await context.SaveChangesAsync();

            string snapshotJson = @"{
                ""NombreAsignatura"": ""GASTRONOMIA INTERNACIONAL"",
                ""ObjetivoAsignatura"": ""<p>Formar profesionales capaces de dominar la alta cocina internacional.</p>"",
                ""RdaCarrera"": ""<p>Aplica técnicas culinarias globales con rigor técnico.</p>"",
                ""TotalHorasAsignatura"": ""144"",
                ""Creditos"": ""3"",
                ""HorasContactoDocente"": ""48"",
                ""HorasPracticoExperimental"": ""48"",
                ""HorasAutonomo"": ""48"",
                ""Prerrequisitos"": [
                    { ""Asignatura"": ""COCINA BASICA"", ""Observacion"": ""Aprobada obligatoria"" },
                    { ""Asignatura"": ""HIGIENE ALIMENTARIA"", ""Observacion"": ""Requisito previo"" }
                ],
                ""ResultadosAprendizaje"": ""<p>Dominar cocinas europeas y asiáticas</p>"",
                ""Unidades"": [
                    {
                        ""titulo"": ""Unidad 1: Cocina Francesa Clásica"",
                        ""horasCD"": ""16"",
                        ""horasAPE"": ""16"",
                        ""horasTA"": ""16"",
                        ""horasTotal"": ""48"",
                        ""contenidos"": ""Fondos, salsas madre y técnicas de cocción francesas.""
                    }
                ],
                ""ActividadesPracticas"": [
                    {
                        ""unidad"": ""Unidad 1"",
                        ""nombre"": ""Elaboración de Salsas Madre"",
                        ""horas"": ""4"",
                        ""caracterizacion"": ""Taller de cocina caliente | Informe técnico de brigada""
                    }
                ],
                ""Evaluaciones"": [
                    {
                        ""Denominacion"": ""Examen Teórico Parcial 1"",
                        ""TipoEvaluacion"": ""Evaluación Escrita"",
                        ""CalificacionMaxima"": ""10""
                    }
                ],
                ""Bibliografias"": [
                    {
                        ""TipoBibliografia"": ""Basica"",
                        ""Autor"": ""Escoffier, Auguste"",
                        ""TituloLibro"": ""Le Guide Culinaire"",
                        ""CitaCompletaApa"": ""Escoffier, A. (1903). Le Guide Culinaire.""
                    }
                ]
            }";

            // Act
            bool resultado = await service.SincronizarMetadataAsync(peaUuid, snapshotJson);

            // Assert
            Assert.True(resultado);

            var peaActualizado = await context.DocPeas
                .FirstOrDefaultAsync(p => p.Uuid == peaUuid);

            Assert.NotNull(peaActualizado);
            var contenido = peaActualizado.ObtenerContenidoEstructurado();
            Assert.Contains("Formar profesionales", peaActualizado.ObjetivoAsignatura);
            Assert.Equal(48, peaActualizado.HorasContactoDocente);
            Assert.Equal(2, contenido.Prerrequisitos.Count);
            Assert.Equal("COCINA BASICA", contenido.Prerrequisitos.First().NombreAsignatura);

            // RDA de Carrera y RDA de Asignatura
            Assert.Contains(contenido.ResultadosAprendizaje, r => r.TipoRda == "Carrera");
            Assert.Contains(contenido.ResultadosAprendizaje, r => r.TipoRda == "Asignatura");

            // Unidades y Temas
            Assert.Single(contenido.Unidades);
            Assert.True(contenido.Unidades.First().IdUnidad > 0);
            Assert.Equal("Unidad 1: Cocina Francesa Clásica", contenido.Unidades.First().NombreUnidad);
            Assert.Equal(16, contenido.Unidades.First().HorasDocencia);
            Assert.Equal(16, contenido.Unidades.First().HorasPracticoExp);
            Assert.Equal(16, contenido.Unidades.First().HorasAutonomo);
            Assert.Equal(48, contenido.Unidades.First().TotalHorasUnidad);
            Assert.Single(contenido.Unidades.First().Temas);
            Assert.True(contenido.Unidades.First().Temas.First().IdTema > 0);
            Assert.Equal(contenido.Unidades.First().IdUnidad, contenido.Unidades.First().Temas.First().IdUnidad);

            // Actividades Prácticas
            Assert.Single(contenido.ActividadesPracticas);
            Assert.True(contenido.ActividadesPracticas.First().IdPractica > 0);
            Assert.Equal(contenido.Unidades.First().IdUnidad, contenido.ActividadesPracticas.First().IdUnidad);
            Assert.Equal("Elaboración de Salsas Madre", contenido.ActividadesPracticas.First().NombrePractica);
            Assert.Equal(4, contenido.ActividadesPracticas.First().DuracionHoras);

            // Evaluaciones
            Assert.Single(contenido.Evaluaciones);
            Assert.Equal("Examen Teórico Parcial 1", contenido.Evaluaciones.First().Denominacion);
            Assert.Equal(10m, contenido.Evaluaciones.First().CalificacionMaxima);

            // Bibliografía
            Assert.Single(contenido.Bibliografias);
            Assert.Equal("Basica", contenido.Bibliografias.First().TipoBibliografia);
            Assert.Equal("Le Guide Culinaire", contenido.Bibliografias.First().TituloLibro);
        }

        [Fact]
        public async Task GuardarPeaAsync_DebePersistirYReconstruirContenidoEstructuradoCompleto()
        {
            // Arrange
            using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
            var service = CreatePeaService(context);

            var dto = new PeaDto
            {
                IdExpediente = 1,
                IdCarrera = 19,
                IdAsignatura = 101,
                IdPeriodo = "ABR2026",
                IdDocenteElaborador = "1720000001",
                Modalidad = "Presencial",
                UnidadOrganizacion = "BASICA",
                SemestreNivel = "PRIMERO",
                TotalHorasAsignatura = 144,
                Creditos = 3,
                HorasContactoDocente = 48,
                HorasPracticoExperimental = 48,
                HorasAutonomo = 48,
                ObjetivoAsignatura = "Dominar los fundamentos de programación estructurada.",
                MetodologiaEnsenanza = "Aprendizaje basado en problemas",
                RecursosDidacticos = "Laboratorio de cómputo",
                EvaluacionAprendizaje = "Evaluación continua sobre 10",
                Unidades = new List<PeaUnidadDto>
                {
                    new()
                    {
                        NumeroUnidad = 1,
                        NombreUnidad = "Fundamentos de Algoritmos",
                        TotalHorasUnidad = 48,
                        HorasDocencia = 16,
                        HorasPracticoExp = 16,
                        HorasAutonomo = 16,
                        Orden = 1,
                        Temas = new List<PeaTemaDto>
                        {
                            new()
                            {
                                NumeroTema = 1,
                                TituloTema = "Estructuras de control",
                                DescripcionSubtemas = "Condicionales y bucles",
                                Orden = 1
                            }
                        }
                    }
                },
                ResultadosAprendizaje = new List<PeaResultadoAprendizajeDto>
                {
                    new()
                    {
                        IdResultadoPerfil = 1,
                        TipoRda = "Asignatura",
                        CodigoRda = "RDA-1",
                        Descripcion = "Diseña algoritmos estructurados.",
                        NivelDesarrollo = "Alto",
                        Orden = 1
                    }
                },
                ActividadesPracticas = new List<PeaActividadPracticaDto>
                {
                    new()
                    {
                        IdUnidad = 1,
                        UnidadesReferencia = "Unidad 1 - Referencia sumamente extensa que supera cincuenta caracteres exactos",
                        NumeroPractica = 1,
                        NombrePractica = "Laboratorio de algoritmos",
                        Caracterizacion = "Taller práctico",
                        DuracionHoras = 8,
                        Orden = 1
                    },
                    new()
                    {
                        IdUnidad = 1,
                        UnidadesReferencia = "   ",
                        NumeroPractica = 2,
                        NombrePractica = "Taller de depuración",
                        Caracterizacion = "Práctica guiada",
                        DuracionHoras = 4,
                        Orden = 2
                    }
                },
                Bibliografias = new List<PeaBibliografiaDto>
                {
                    new()
                    {
                        TipoBibliografia = "Basica",
                        Autor = "Joyanes Aguilar, Luis",
                        Anio = 2020,
                        TituloLibro = "Fundamentos de Programación",
                        EditorialCiudad = "McGraw-Hill",
                        Isbn = "978-8448161118",
                        UrlRecurso = "https://biblioteca.istpet.edu.ec/libro/1",
                        CitaCompletaApa = "Joyanes Aguilar, L. (2020). Fundamentos de Programación.",
                        Orden = 1
                    }
                },
                Prerrequisitos = new List<PeaPrerrequisitoDto>
                {
                    new()
                    {
                        IdAsignaturaOrigen = 50,
                        CodigoAsignatura = "MAT-101",
                        NombreAsignatura = "Matemática Discreta",
                        Observacion = "Aprobada",
                        Orden = 1
                    }
                },
                Evaluaciones = new List<PeaEvaluacionDto>
                {
                    new()
                    {
                        Denominacion = "Examen Parcial",
                        TipoEvaluacion = "Escrita",
                        CalificacionMaxima = 10m,
                        Orden = 1
                    }
                }
            };

            // Act - Creación
            var creado = await service.GuardarPeaAsync(dto, "1720000001");

            // Assert - Creación y serialización JSON estructurada
            Assert.True(creado.IdPea > 0);
            Assert.Single(creado.Unidades);
            Assert.Single(creado.Unidades[0].Temas);
            Assert.Single(creado.ResultadosAprendizaje);
            Assert.Equal(2, creado.ActividadesPracticas.Count);
            Assert.Equal(50, creado.ActividadesPracticas[0].UnidadesReferencia!.Length);
            Assert.Null(creado.ActividadesPracticas[1].UnidadesReferencia);
            Assert.Single(creado.Bibliografias);
            Assert.Single(creado.Prerrequisitos);
            Assert.Single(creado.Evaluaciones);

            // Act - Actualización existente
            creado.ObjetivoAsignatura = "Objetivo actualizado para segundo ciclo.";
            var actualizado = await service.GuardarPeaAsync(creado, "1720000001");
            Assert.Equal("Objetivo actualizado para segundo ciclo.", actualizado.ObjetivoAsignatura);
            Assert.Single(actualizado.Unidades);
        }

        [Fact]
        public void PeaContenidoEstructurado_DesdeJsonYNormalizar_CubreRamasNulasYExistentes()
        {
            var vacio = PeaContenidoEstructurado.DesdeJson(null);
            Assert.Empty(vacio.Unidades);

            var desdeNullLiteral = PeaContenidoEstructurado.DesdeJson("null");
            Assert.Empty(desdeNullLiteral.Evaluaciones);

            var conNulos = PeaContenidoEstructurado.DesdeJson(
                "{\"unidades\":[{\"temas\":null}],\"resultadosAprendizaje\":null,\"actividadesPracticas\":null,\"bibliografias\":null,\"prerrequisitos\":null,\"evaluaciones\":null}");
            Assert.Single(conNulos.Unidades);
            Assert.NotNull(conNulos.Unidades[0].Temas);
            Assert.NotNull(conNulos.ResultadosAprendizaje);
            Assert.NotNull(conNulos.ActividadesPracticas);
            Assert.NotNull(conNulos.Bibliografias);
            Assert.NotNull(conNulos.Prerrequisitos);
            Assert.NotNull(conNulos.Evaluaciones);

            // Normalizar con idPea == 0 y elementos que ya tienen Uuid e Id positivos
            var existente = new PeaContenidoEstructurado
            {
                Unidades = new List<DocPeaUnidad>
                {
                    new()
                    {
                        Uuid = "u-1", IdUnidad = 5,
                        Temas = new List<DocPeaTema> { new() { Uuid = "t-1", IdTema = 7 } }
                    },
                    new() { Uuid = "", IdUnidad = 0, Temas = null! }
                },
                ResultadosAprendizaje = new List<DocPeaResultadoAprendizaje>
                {
                    new() { Uuid = "r-1", IdRda = 3 },
                    new() { Uuid = "", IdRda = 0 }
                },
                ActividadesPracticas = new List<DocPeaActividadPractica>
                {
                    new() { Uuid = "p-1", IdPractica = 4 },
                    new() { Uuid = "", IdPractica = 0 }
                },
                Bibliografias = new List<DocPeaBibliografia>
                {
                    new() { Uuid = "b-1", IdBiblio = 2 },
                    new() { Uuid = "", IdBiblio = 0 }
                },
                Prerrequisitos = new List<DocPeaPrerequisito>
                {
                    new() { Uuid = "pr-1", IdPrerequisito = 9 },
                    new() { Uuid = "", IdPrerequisito = 0 }
                },
                Evaluaciones = new List<DocPeaEvaluacion>
                {
                    new() { Uuid = "e-1", IdEvaluacion = 6 },
                    new() { Uuid = "", IdEvaluacion = 0 }
                }
            };
            existente.NormalizarIdentificadores(0);
            Assert.Equal("u-1", existente.Unidades[0].Uuid);
            Assert.False(string.IsNullOrWhiteSpace(existente.Unidades[1].Uuid));
            Assert.True(existente.Unidades[1].IdUnidad > 5);

            var pea = new DocPea();
            pea.EstablecerContenidoEstructurado(null!);
            Assert.NotNull(pea.ContenidoEstructuradoJson);
        }

        [Fact]
        public async Task CambiarEstadoAsync_ConNotificacionYAutoridadesAcademicas_ResuelveAutoridadesDelPeriodo()
        {
            using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
            var mockNotif = new Mock<INotificationService>();
            var service = CreatePeaService(context, mockNotif.Object);

            var pea = new DocPea
            {
                IdPea = 77,
                Uuid = Guid.NewGuid().ToString(),
                IdCarrera = 19,
                IdAsignatura = 101,
                IdPeriodo = "ABR2026",
                IdDocenteElaborador = "1720000001",
                Estado = "Borrador",
                TotalHorasAsignatura = 144,
                HorasContactoDocente = 48,
                HorasPracticoExperimental = 48,
                HorasAutonomo = 48,
                Activo = true
            };
            context.DocPeas.Add(pea);

            context.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular
                {
                    IdAutoridad = 1,
                    IdSigafi = "1700000010",
                    NombreCompleto = "Vicerrector Institucional",
                    CargoCurricular = "VICERRECTOR",
                    IdPeriodo = "ABR2026",
                    EsActivo = true
                },
                new DocAutoridadCurricular
                {
                    IdAutoridad = 2,
                    IdSigafi = "1700000011",
                    NombreCompleto = "Coordinador Academico",
                    CargoCurricular = "COORD_ACADEMICO",
                    IdPeriodo = "ABR2026",
                    EsActivo = true
                },
                new DocAutoridadCurricular
                {
                    IdAutoridad = 3,
                    IdSigafi = "1700000012",
                    NombreCompleto = "Coordinador Carrera",
                    CargoCurricular = "COORD_CARRERA",
                    IdCarrera = 19,
                    IdPeriodo = "ABR2026",
                    EsActivo = true
                });

            context.Users.AddRange(
                new User
                {
                    IdUsuario = 10,
                    IdSigafi = "1700000010",
                    Nombre = "Vicerrector Institucional",
                    EmailInstitucional = "vicerrector@istpet.edu.ec",
                    Activo = true
                },
                new User
                {
                    IdUsuario = 11,
                    IdSigafi = "1700000012",
                    Nombre = "Coordinador Carrera",
                    EmailInstitucional = "coord@istpet.edu.ec",
                    Activo = true
                });

            await context.SaveChangesAsync();

            var ok = await service.CambiarEstadoAsync(77, "EnRevision", null, null);
            Assert.True(ok);
            Assert.Equal("EnRevision", (await context.DocPeas.FindAsync(77))!.Estado);
        }

        [Fact]
        public async Task DocumentInstanceService_Y_PeaDataProvider_SincronizanDesdeContenidoEstructurado()
        {
            using var context = CreateInMemoryContext(Guid.NewGuid().ToString());
            var peaUuid = Guid.NewGuid().ToString();

            var pea = new DocPea
            {
                IdPea = 88,
                Uuid = peaUuid,
                IdCarrera = 19,
                IdAsignatura = 101,
                IdPeriodo = "ABR2026",
                IdDocenteElaborador = "1720000001",
                Modalidad = "Presencial",
                UnidadOrganizacion = "PROFESIONAL",
                SemestreNivel = "CUARTO",
                TotalHorasAsignatura = 144,
                Creditos = 3,
                HorasContactoDocente = 48,
                HorasPracticoExperimental = 48,
                HorasAutonomo = 48,
                Estado = "Borrador",
                Activo = true
            };
            pea.EstablecerContenidoEstructurado(new PeaContenidoEstructurado
            {
                Unidades = new List<DocPeaUnidad>
                {
                    new()
                    {
                        NumeroUnidad = 1,
                        NombreUnidad = "Arquitectura Limpia",
                        TotalHorasUnidad = 48,
                        HorasDocencia = 16,
                        HorasPracticoExp = 16,
                        HorasAutonomo = 16,
                        Orden = 1,
                        Temas = new List<DocPeaTema>
                        {
                            new() { NumeroTema = 1, TituloTema = "Capas", DescripcionSubtemas = "Dominio y Aplicacion", Orden = 1 }
                        }
                    }
                },
                ResultadosAprendizaje = new List<DocPeaResultadoAprendizaje>
                {
                    new() { TipoRda = "Carrera", CodigoRda = "RDA-EGRESO", Descripcion = "Disena software escalable.", Orden = 1 },
                    new() { TipoRda = "Asignatura", CodigoRda = "RDA-1", Descripcion = "Aplica patrones limpios.", Orden = 2 }
                },
                ActividadesPracticas = new List<DocPeaActividadPractica>
                {
                    new() { NumeroPractica = 1, UnidadesReferencia = "Unidad 1", NombrePractica = "Taller API", Caracterizacion = "Lab", DuracionHoras = 4, Orden = 1 },
                    new() { NumeroPractica = 2, UnidadesReferencia = "", NombrePractica = "Taller Test", Caracterizacion = "Lab", DuracionHoras = 4, Orden = 2 }
                },
                Bibliografias = new List<DocPeaBibliografia>
                {
                    new() { TipoBibliografia = "Basica", Autor = "Martin, R.", Anio = 2018, TituloLibro = "Clean Architecture", EditorialCiudad = "Prentice Hall", CitaCompletaApa = "Martin, R. (2018).", Orden = 1 }
                },
                Prerrequisitos = new List<DocPeaPrerequisito>
                {
                    new() { NombreAsignatura = "POO", Observacion = "Aprobada", Orden = 1 }
                },
                Evaluaciones = new List<DocPeaEvaluacion>
                {
                    new() { Denominacion = "Examen Final", TipoEvaluacion = "Escrita", CalificacionMaxima = 10m, Orden = 1 }
                }
            });
            context.DocPeas.Add(pea);

            var template = DocumentTemplate.Create("PEA_OFICIAL", "PEA Oficial", "<html><body>PEA</body></html>", default);
            context.DocumentTemplates.Add(template);
            await context.SaveChangesAsync();

            var provider = new PeaDocumentDataProvider(context);
            Assert.True(provider.CanHandle("PEA_OFICIAL"));
            var dataObj = await provider.GetDocumentDataAsync(peaUuid);
            Assert.NotNull(dataObj);

            var storageMock = new Mock<IFileStorageService>();
            var spMock = new Mock<IServiceProvider>();
            var instanceService = new DocumentInstanceService(context, storageMock.Object, spMock.Object);

            var instance = await instanceService.ResolveAsync("PEA_OFICIAL", peaUuid, "1720000001", "PEA Test", "PEA");
            Assert.NotNull(instance);
            Assert.Contains("Arquitectura Limpia", instance.DataSnapshotJson);
            Assert.Contains("Examen Final", instance.DataSnapshotJson);
        }

        [Fact]
        public async Task SincronizarInstanciasRealesMySql_DebeSincronizarDocumentosExistentes()
        {
            var conn = Environment.GetEnvironmentVariable("SMOKE_MYSQL_CONN");
            if (string.IsNullOrWhiteSpace(conn))
            {
                Assert.True(true);
                return;
            }

            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseMySql(conn, ServerVersion.AutoDetect(conn))
                .Options;

            using var context = new DosierContext(options);
            var service = CreatePeaService(context);

            var instancias = await context.DocumentInstances
                .Where(d => d.TemplateCode == "PEA_OFICIAL" && !string.IsNullOrWhiteSpace(d.EntityUuid) && !string.IsNullOrWhiteSpace(d.DataSnapshotJson))
                .ToListAsync();

            Assert.NotNull(instancias);
            foreach (var inst in instancias)
            {
                bool syncOk = await service.SincronizarMetadataAsync(inst.EntityUuid, inst.DataSnapshotJson!);
                Console.WriteLine($"[TEST-SYNC] Entity: {inst.EntityUuid} -> Sync: {syncOk}");
            }
        }
    }
}
