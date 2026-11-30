using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Xunit;
using dosier_application.Curriculum.Dtos;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;

namespace dosier_tests.Curriculum
{
    public class GestionCarreraServiceTests
    {
        private static DosierContext CrearContextoEnMemoria(string dbName)
        {
            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseInMemoryDatabase(databaseName: dbName)
                .Options;
            return new DosierContext(options);
        }

        private static async Task SeedBaseAsync(DosierContext ctx)
        {
            ctx.Carreras.AddRange(
                new Carrera { IdCarrera = 9, Carrera1 = "Desarrollo de Software", AliasCarrera = "SOF", CodigoCases = "650613B01", EsInstituto = 1, Activa = true },
                new Carrera { IdCarrera = 19, Carrera1 = "Gastronomía", AliasCarrera = "GAS", CodigoCases = null, EsInstituto = 1, Activa = true },
                new Carrera { IdCarrera = 99, Carrera1 = "Programa Externo", AliasCarrera = "EXT", EsInstituto = 0, Activa = true }
            );

            ctx.Mallas.AddRange(
                new Malla { IdMalla = 23, IdCarrera = 9, Descripcion = "Malla Rediseño 2024", Vigencia = 2024, Activa = true },
                new Malla { IdMalla = 30, IdCarrera = 19, Descripcion = "Malla Gastronomía 2024", Vigencia = 2024, Activa = true }
            );

            ctx.Asignaturas.AddRange(
                new Asignatura { IdAsignatura = 101, Codigo = "SOF-101", Asignatura1 = "Programación I" },
                new Asignatura { IdAsignatura = 102, Codigo = "SOF-201", Asignatura1 = "Bases de Datos" }
            );

            ctx.DetalleMallas.AddRange(
                new DetalleMalla { IdDetalleMalla = 1, IdMalla = 23, IdAsignatura = 101, IdNivel = 1, IdTipoAsignatura = 1, Creditos = 3, Horas = 144, Anulada = false },
                new DetalleMalla { IdDetalleMalla = 2, IdMalla = 23, IdAsignatura = 102, IdNivel = 2, IdTipoAsignatura = 2, Creditos = 3, Horas = 144, Anulada = false }
            );

            ctx.Users.Add(new User
            {
                IdUsuario = 50,
                IdSigafi = "1709890626",
                Nombre = "Coordinador Software",
                Activo = true
            });

            ctx.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                Uuid = Guid.NewGuid().ToString(),
                IdSigafi = "1709890626",
                NombreCompleto = "WILFRIDO TRUJILLO",
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = 9,
                EsActivo = true,
                FechaDesignacion = new DateOnly(2024, 1, 1)
            });

            await ctx.SaveChangesAsync();
        }

        [Fact]
        public async Task GetCarrerasGestionables_CoordCarrera_SoloDevuelveSuCarreraAsignada()
        {
            using var ctx = CrearContextoEnMemoria(nameof(GetCarrerasGestionables_CoordCarrera_SoloDevuelveSuCarreraAsignada));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            var carreras = await service.GetCarrerasGestionablesAsync(idUsuario: 50, esSuperAutoridad: false);

            Assert.Single(carreras);
            Assert.Equal(9, carreras[0].IdCarrera);
            Assert.Single(carreras[0].Mallas);
            Assert.Equal(2, carreras[0].Mallas[0].TotalAsignaturas);
        }

        [Fact]
        public async Task GetCarrerasGestionables_SuperAutoridad_DevuelveTodasDelInstitutoExcluyendoExternas()
        {
            using var ctx = CrearContextoEnMemoria(nameof(GetCarrerasGestionables_SuperAutoridad_DevuelveTodasDelInstitutoExcluyendoExternas));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            var carreras = await service.GetCarrerasGestionablesAsync(idUsuario: 1, esSuperAutoridad: true);

            Assert.Equal(2, carreras.Count);
            Assert.Contains(carreras, c => c.IdCarrera == 9);
            Assert.Contains(carreras, c => c.IdCarrera == 19);
            Assert.DoesNotContain(carreras, c => c.IdCarrera == 99);
        }

        [Fact]
        public async Task GuardarPerfilEgreso_CoordOtraCarrera_LanzaUnauthorizedAccessException()
        {
            using var ctx = CrearContextoEnMemoria(nameof(GuardarPerfilEgreso_CoordOtraCarrera_LanzaUnauthorizedAccessException));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.GuardarPerfilEgresoAsync(new GuardarPerfilEgresoRequest
                {
                    IdCarrera = 19,
                    IdMalla = 30,
                    Version = "1.0",
                    DescripcionGeneral = "Intento no autorizado"
                }, idUsuario: 50, esSuperAutoridad: false));
        }

        [Fact]
        public async Task FlujoCompleto_PerfilRdasTributacionYConsultaPea_FuncionaCorrectamente()
        {
            using var ctx = CrearContextoEnMemoria(nameof(FlujoCompleto_PerfilRdasTributacionYConsultaPea_FuncionaCorrectamente));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            // 1. Guardar Perfil de Egreso
            var perfil = await service.GuardarPerfilEgresoAsync(new GuardarPerfilEgresoRequest
            {
                IdCarrera = 9,
                IdMalla = 23,
                Version = "2.0",
                DescripcionGeneral = "Desarrolla software escalable bajo estándares de calidad."
            }, idUsuario: 50, esSuperAutoridad: false);

            Assert.True(perfil.IdPerfilEgreso > 0);

            // 3. Agregar dos RDAs de Carrera
            var rda1 = await service.GuardarResultadoPerfilAsync(9, 23, new GuardarResultadoPerfilRequest
            {
                Codigo = "rda-sof-01",
                Descripcion = "Diseñar algoritmos y estructuras de datos.",
                Orden = 1
            }, idUsuario: 50, esSuperAutoridad: false);

            var rda2 = await service.GuardarResultadoPerfilAsync(9, 23, new GuardarResultadoPerfilRequest
            {
                Codigo = "rda-sof-02",
                Descripcion = "Modelar bases de datos relacionales.",
                Orden = 2
            }, idUsuario: 50, esSuperAutoridad: false);

            Assert.Equal("RDA-SOF-01", rda1.Codigo);
            Assert.Equal("RDA-SOF-02", rda2.Codigo);

            // 4. Registrar tributación en matriz (Asignatura 101 tributa a RDA-SOF-01 nivel Introductorio)
            var trib = await service.ToggleTributacionAsync(new ToggleTributacionCellRequest
            {
                IdCarrera = 9,
                IdMalla = 23,
                IdAsignatura = 101,
                IdResultadoPerfil = rda1.IdResultadoPerfil,
                NivelAporte = "Introductorio"
            }, idUsuario: 50, esSuperAutoridad: false);

            Assert.NotNull(trib);
            Assert.Equal("Introductorio", trib!.NivelAporte);

            // 5. Consultar RDAs oficiales para el editor del PEA (Sección D)
            var peaRdas = await service.GetRdasOficialesParaPeaAsync(idCarrera: 9, idMalla: 23, idAsignatura: 101);
            Assert.NotNull(peaRdas);
            Assert.Equal(2, peaRdas!.Resultados.Count);

            var item1 = peaRdas.Resultados.Single(r => r.IdResultadoPerfil == rda1.IdResultadoPerfil);
            var item2 = peaRdas.Resultados.Single(r => r.IdResultadoPerfil == rda2.IdResultadoPerfil);
            Assert.True(item1.TributaAsignatura);
            Assert.Equal("Introductorio", item1.NivelAporte);
            Assert.False(item2.TributaAsignatura);

            // 6. Eliminar RDA-SOF-01 elimina también su tributación
            var eliminado = await service.EliminarResultadoPerfilAsync(rda1.IdResultadoPerfil, idUsuario: 50, esSuperAutoridad: false);
            Assert.True(eliminado);
            Assert.Equal(0, await ctx.DocAsignaturasResultadosPerfil.CountAsync());
        }

        [Fact]
        public async Task ToggleTributacion_NivelInvalido_LanzaArgumentException()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ToggleTributacion_NivelInvalido_LanzaArgumentException));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            var rda = await service.GuardarResultadoPerfilAsync(9, 23, new GuardarResultadoPerfilRequest
            {
                Codigo = "RDA-01",
                Descripcion = "Resultado prueba",
                Orden = 1
            }, idUsuario: 50, esSuperAutoridad: false);

            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.ToggleTributacionAsync(new ToggleTributacionCellRequest
                {
                    IdCarrera = 9,
                    IdMalla = 23,
                    IdAsignatura = 101,
                    IdResultadoPerfil = rda.IdResultadoPerfil,
                    NivelAporte = "Experto"
                }, idUsuario: 50, esSuperAutoridad: false));
        }

        [Fact]
        public async Task ActualizarDatosSigafiCarrera_CoordCarrera_EditaDirectoYRegistraAuditoria()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ActualizarDatosSigafiCarrera_CoordCarrera_EditaDirectoYRegistraAuditoria));
            await SeedBaseAsync(ctx);
            ctx.Modalidades.AddRange(
                new Modalidad { IdModalidad = 1, Modalidad1 = "PRESENCIAL", ModalidadImpresion = "Presencial", Sufijo = "P" },
                new Modalidad { IdModalidad = 2, Modalidad1 = "HIBRIDA", ModalidadImpresion = "Híbrida", Sufijo = "H" }
            );
            ctx.ModalidadesCarreras.Add(new ModalidadCarrera { IdModalidadCarrera = 1, IdCarrera = 9, IdModalidad = 1, EsActivo = 1 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var actualizado = await service.ActualizarDatosSigafiCarreraAsync(new ActualizarDatosSigafiCarreraRequest
            {
                IdCarrera = 9,
                CodigoCases = "550613a-p-01",
                AliasCarrera = "tds",
                NumeroCreditos = 54,
                DirectorCarrera = "ING. WILFRIDO TRUJILLO",
                ModalidadesIds = new List<int> { 2 }
            }, idUsuario: 50, esSuperAutoridad: false);

            Assert.Equal("550613A-P-01", actualizado.CodigoCases);
            Assert.Equal("TDS", actualizado.AliasCarrera);
            Assert.Equal(54, actualizado.NumeroCreditos);
            Assert.Single(actualizado.ModalidadesActivas);
            Assert.Equal("Híbrida", actualizado.ModalidadesActivas[0]);

            var carreraDb = await ctx.Carreras.FirstAsync(c => c.IdCarrera == 9);
            Assert.Equal("550613A-P-01", carreraDb.CodigoCases);
            Assert.Equal("TDS", carreraDb.AliasCarrera);

            var auditCount = await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "ACTUALIZAR_DATOS_CARRERA_SIGAFI");
            Assert.Equal(1, auditCount);

            // Intento sobre otra carrera debe ser rechazado
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.ActualizarDatosSigafiCarreraAsync(new ActualizarDatosSigafiCarreraRequest
                {
                    IdCarrera = 19,
                    CodigoCases = "OTRO",
                    AliasCarrera = "GAS",
                    ModalidadesIds = new List<int> { 1 }
                }, idUsuario: 50, esSuperAutoridad: false));
        }

        [Fact]
        public async Task ActualizarMateriaMallaSigafi_ActualizaCodigoUnidadHorasYPrerrequisitos()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ActualizarMateriaMallaSigafi_ActualizaCodigoUnidadHorasYPrerrequisitos));
            await SeedBaseAsync(ctx);
            ctx.TiposAsignatura.AddRange(
                new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1, NoDefinida = 0 },
                new TipoAsignatura { IdTipoAsignatura = 2, TipoAsignatura1 = "PROFESIONAL", Activo = 1, NoDefinida = 0 }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var updated = await service.ActualizarMateriaMallaSigafiAsync(new ActualizarMateriaMallaSigafiRequest
            {
                IdCarrera = 9,
                IdMalla = 23,
                IdDetalleMalla = 2,
                CodigoAsignatura = "sof-201-n",
                IdTipoAsignatura = 2,
                HorasDocente = 48,
                HorasPracticoExperimental = 32,
                PrerrequisitosIds = new List<int> { 101 }
            }, idUsuario: 50, esSuperAutoridad: false);

            Assert.Equal("SOF-201-N", updated.Codigo);
            Assert.Equal(2, updated.IdTipoAsignatura);
            Assert.Equal("Unidad Profesional", updated.UnidadOrganizacion);
            Assert.Equal(48, updated.HorasDocente);
            Assert.Equal(32, updated.HorasPracticoExperimental);
            Assert.Equal(64, updated.HorasAutonomas);
            Assert.Single(updated.Prerrequisitos);
            Assert.Equal(101, updated.Prerrequisitos[0].IdAsignatura);

            var auditCount = await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "ACTUALIZAR_MATERIA_MALLA_SIGAFI");
            Assert.Equal(1, auditCount);
        }

        [Fact]
        public async Task ActualizarMateriaMallaSigafi_HorasExcedidas_LanzaArgumentException()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ActualizarMateriaMallaSigafi_HorasExcedidas_LanzaArgumentException));
            await SeedBaseAsync(ctx);
            ctx.TiposAsignatura.Add(new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1, NoDefinida = 0 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.ActualizarMateriaMallaSigafiAsync(new ActualizarMateriaMallaSigafiRequest
                {
                    IdCarrera = 9,
                    IdMalla = 23,
                    IdDetalleMalla = 2,
                    CodigoAsignatura = "SOF-201",
                    IdTipoAsignatura = 1,
                    HorasDocente = 100,
                    HorasPracticoExperimental = 60,
                    PrerrequisitosIds = new List<int>()
                }, idUsuario: 50, esSuperAutoridad: false));
        }
    }
}
