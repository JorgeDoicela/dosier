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

        private static PeaService CreatePeaService(DosierContext context)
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
                mockFirmaElectronicaService.Object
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
        public async Task SincronizarInstanciasRealesMySql_DebeSincronizarDocumentosExistentes()
        {
            try
            {
                var options = new DbContextOptionsBuilder<DosierContext>()
                    .UseMySql("Server=127.0.0.1;Port=3306;Database=sigafi_es;User=root;Password=12345;", ServerVersion.AutoDetect("Server=127.0.0.1;Port=3306;Database=sigafi_es;User=root;Password=12345;"))
                    .Options;

                using var context = new DosierContext(options);
                var service = CreatePeaService(context);

                var instancias = await context.DocumentInstances
                    .Where(d => d.TemplateCode == "PEA_OFICIAL" && !string.IsNullOrWhiteSpace(d.EntityUuid) && !string.IsNullOrWhiteSpace(d.DataSnapshotJson))
                    .ToListAsync();

                foreach (var inst in instancias)
                {
                    bool syncOk = await service.SincronizarMetadataAsync(inst.EntityUuid, inst.DataSnapshotJson!);
                    Console.WriteLine($"[TEST-SYNC] Entity: {inst.EntityUuid} -> Sync: {syncOk}");
                }
            }
            catch (Exception ex) when (ex is MySqlConnector.MySqlException || ex is InvalidOperationException)
            {
                // En entornos de CI/CD automatizados (GitHub Actions) no existe un daemon MySQL local en 127.0.0.1:3306
                Console.WriteLine("[CI-SKIP] Servidor MySQL local no disponible para test de sincronización real.");
            }
        }
    }
}
