using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using Xunit;
using dosier_api.Controllers;
using dosier_application.Curriculum.Dtos;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;

namespace dosier_tests.Curriculum
{
    public class GestionCarreraServiceTests
    {
        private static readonly InMemoryDatabaseRoot _dbRoot = new();

        private static DosierContext CrearContextoEnMemoria(string dbName)
        {
            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseInMemoryDatabase(databaseName: dbName, databaseRoot: _dbRoot)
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
                    DescripcionGeneral = "Intento no autorizado"
                }, idUsuario: 50, esSuperAutoridad: false));
        }

        [Fact]
        public async Task FlujoCompleto_PerfilRdasYConsultaPea_FuncionaCorrectamente()
        {
            using var ctx = CrearContextoEnMemoria(nameof(FlujoCompleto_PerfilRdasYConsultaPea_FuncionaCorrectamente));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            // 1. Guardar Perfil de Egreso
            var perfil = await service.GuardarPerfilEgresoAsync(new GuardarPerfilEgresoRequest
            {
                IdCarrera = 9,
                IdMalla = 23,
                DescripcionGeneral = "Desarrolla software escalable bajo estándares de calidad."
            }, idUsuario: 50, esSuperAutoridad: false);

            Assert.True(perfil.IdPerfilEgreso > 0);

            // 2. Agregar dos resultados de aprendizaje de carrera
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

            // 3. Consultar resultados oficiales para el editor del PEA (Sección D)
            var peaRdas = await service.GetRdasOficialesParaPeaAsync(idCarrera: 9, idMalla: 23, idAsignatura: 101);
            Assert.NotNull(peaRdas);
            Assert.Equal(2, peaRdas!.Resultados.Count);

            // 4. Eliminar RDA-SOF-01
            var eliminado = await service.EliminarResultadoPerfilAsync(rda1.IdResultadoPerfil, idUsuario: 50, esSuperAutoridad: false);
            Assert.True(eliminado);
            Assert.Equal(1, await ctx.DocPerfilEgresoResultados.CountAsync());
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

        [Fact]
        public async Task CrearCarreraSigafi_CreaCarreraModalidadesNivelesMallaYAuditoria()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CrearCarreraSigafi_CreaCarreraModalidadesNivelesMallaYAuditoria));
            await SeedBaseAsync(ctx);
            ctx.Modalidades.AddRange(
                new Modalidad { IdModalidad = 1, Modalidad1 = "PRESENCIAL", ModalidadImpresion = "Presencial", Sufijo = "P" },
                new Modalidad { IdModalidad = 2, Modalidad1 = "EN LINEA", ModalidadImpresion = "En línea", Sufijo = "L" }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var creada = await service.CrearCarreraSigafiAsync(new CrearCarreraSigafiRequest
            {
                NombreCarrera = "ciberseguridad",
                AliasCarrera = "cib",
                CodigoCases = "550619a-p-01",
                NumeroCreditos = 60,
                DirectorCarrera = "MGS. CARLOS PEREZ",
                ModalidadesIds = new List<int> { 1, 2 },
                NumeroNiveles = 4,
                CrearMallaInicial = true,
                DescripcionMallaInicial = "Malla 2026 Ciberseguridad",
                VigenciaMallaInicial = 4
            }, idUsuario: 2);

            Assert.True(creada.IdCarrera > 0);
            Assert.Equal("CIBERSEGURIDAD", creada.NombreCarrera);
            Assert.Equal("CIB", creada.AliasCarrera);
            Assert.Equal("550619A-P-01", creada.CodigoCarrera);
            Assert.True(creada.Activa);
            Assert.Single(creada.Mallas);
            Assert.Equal("MALLA 2026 CIBERSEGURIDAD", creada.Mallas[0].Descripcion);
            Assert.True(creada.Mallas[0].Activa);

            var carreraDb = await ctx.Carreras.FirstAsync(c => c.IdCarrera == creada.IdCarrera);
            Assert.Equal((sbyte)1, carreraDb.EsInstituto);
            Assert.True(carreraDb.Activa);

            var modalidadesDb = await ctx.ModalidadesCarreras
                .Where(mc => mc.IdCarrera == creada.IdCarrera && mc.EsActivo == 1)
                .ToListAsync();
            Assert.Equal(2, modalidadesDb.Count);

            var cursosDb = await ctx.Cursos
                .Where(c => c.IdCarrera == creada.IdCarrera)
                .OrderBy(c => c.Orden)
                .ToListAsync();
            Assert.Equal(4, cursosDb.Count);
            Assert.Equal("PRIMERO", cursosDb[0].Nivel);
            Assert.Equal("1ERO", cursosDb[0].AliasCurso);
            Assert.Equal(cursosDb[1].IdNivel, cursosDb[0].Jerarquia);
            Assert.Equal("CUARTO", cursosDb[3].Nivel);
            Assert.Equal(cursosDb[3].IdNivel, cursosDb[3].Jerarquia);

            var auditCount = await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "CREAR_CARRERA_SIGAFI");
            Assert.Equal(1, auditCount);
        }

        [Fact]
        public async Task CrearCarreraSigafi_AliasONombreDuplicado_LanzaArgumentException()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CrearCarreraSigafi_AliasONombreDuplicado_LanzaArgumentException));
            await SeedBaseAsync(ctx);
            ctx.Modalidades.Add(new Modalidad { IdModalidad = 1, Modalidad1 = "PRESENCIAL", ModalidadImpresion = "Presencial", Sufijo = "P" });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.CrearCarreraSigafiAsync(new CrearCarreraSigafiRequest
                {
                    NombreCarrera = "Desarrollo de Software",
                    AliasCarrera = "NUE",
                    ModalidadesIds = new List<int> { 1 },
                    NumeroNiveles = 4
                }, idUsuario: 2));

            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.CrearCarreraSigafiAsync(new CrearCarreraSigafiRequest
                {
                    NombreCarrera = "Inteligencia Artificial",
                    AliasCarrera = "sof",
                    ModalidadesIds = new List<int> { 1 },
                    NumeroNiveles = 4
                }, idUsuario: 2));
        }

        [Fact]
        public async Task CambiarEstadoCarreraSigafi_InactivaYReactivaConAuditoriaYVisibilidadControlada()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CambiarEstadoCarreraSigafi_InactivaYReactivaConAuditoriaYVisibilidadControlada));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            var inactivada = await service.CambiarEstadoCarreraSigafiAsync(19, false, idUsuario: 2);
            Assert.False(inactivada.Activa);

            var soloActivas = await service.GetCarrerasGestionablesAsync(idUsuario: 2, esSuperAutoridad: true, incluirInactivas: false);
            Assert.DoesNotContain(soloActivas, c => c.IdCarrera == 19);

            var todasConInactivas = await service.GetCarrerasGestionablesAsync(idUsuario: 2, esSuperAutoridad: true, incluirInactivas: true);
            Assert.Contains(todasConInactivas, c => c.IdCarrera == 19 && !c.Activa);

            var reactivada = await service.CambiarEstadoCarreraSigafiAsync(19, true, idUsuario: 2);
            Assert.True(reactivada.Activa);

            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "INACTIVAR_CARRERA_SIGAFI"));
            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "ACTIVAR_CARRERA_SIGAFI"));
        }

        [Fact]
        public async Task GetGobernanzaCarrera_CarreraSinMalla_DevuelveResumenValidoSinError()
        {
            using var ctx = CrearContextoEnMemoria(nameof(GetGobernanzaCarrera_CarreraSinMalla_DevuelveResumenValidoSinError));
            await SeedBaseAsync(ctx);
            ctx.Carreras.Add(new Carrera
            {
                IdCarrera = 45,
                Carrera1 = "MECATRONICA",
                AliasCarrera = "MCT",
                EsInstituto = 1,
                Activa = true
            });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var resumen = await service.GetGobernanzaCarreraAsync(45, null, idUsuario: 2, esSuperAutoridad: true);

            Assert.NotNull(resumen);
            Assert.Equal(45, resumen!.IdCarrera);
            Assert.Equal(0, resumen.IdMalla);
            Assert.Empty(resumen.Asignaturas);
            Assert.True(resumen.DatosSigafi.Activa);
        }

        [Fact]
        public void CarreraCurricularController_AccionesEstructurales_RestringidasAVicerrectorYAdmin()
        {
            var crearMethod = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.CrearCarrera));
            var estadoMethod = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.CambiarEstadoCarrera));

            Assert.NotNull(crearMethod);
            Assert.NotNull(estadoMethod);

            var crearAuth = crearMethod!.GetCustomAttribute<AuthorizeAttribute>();
            var estadoAuth = estadoMethod!.GetCustomAttribute<AuthorizeAttribute>();

            Assert.NotNull(crearAuth);
            Assert.NotNull(estadoAuth);
            Assert.Equal("dosier_admin,dosier_vicerrector", crearAuth!.Roles);
            Assert.Equal("dosier_admin,dosier_vicerrector", estadoAuth!.Roles);
        }

        [Fact]
        public async Task CrearMallaSigafi_ClonaAsignaturasYPrerrequisitosYConmutaVigencia()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CrearMallaSigafi_ClonaAsignaturasYPrerrequisitosYConmutaVigencia));
            await SeedBaseAsync(ctx);
            ctx.Prerequisitos.Add(new Prerequisito { IdDetalleMalla = 2, IdAsignatura = 101, Activa = 1 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var nueva = await service.CrearMallaSigafiAsync(9, new CrearMallaSigafiRequest
            {
                Descripcion = "Malla Rediseño 2026",
                Vigencia = 4,
                CreditosMinimo = 54,
                CreditosMaximo = 60,
                ActivarComoVigente = true,
                IdMallaOrigenClonar = 23
            }, idUsuario: 2);

            Assert.True(nueva.IdMalla > 0);
            Assert.Equal("MALLA REDISEÑO 2026", nueva.Descripcion);
            Assert.True(nueva.Activa);
            Assert.Equal(2, nueva.TotalAsignaturas);

            var mallaAnterior = await ctx.Mallas.FirstAsync(m => m.IdMalla == 23);
            Assert.False(mallaAnterior.Activa);

            var detallesClonados = await ctx.DetalleMallas
                .Where(dm => dm.IdMalla == nueva.IdMalla && (dm.Anulada == false || dm.Anulada == null))
                .ToListAsync();
            Assert.Equal(2, detallesClonados.Count);

            var detalle201 = detallesClonados.First(d => d.IdAsignatura == 102);
            var prereqClonado = await ctx.Prerequisitos
                .FirstOrDefaultAsync(p => p.IdDetalleMalla == detalle201.IdDetalleMalla && p.IdAsignatura == 101);
            Assert.NotNull(prereqClonado);
            Assert.Equal((sbyte)1, prereqClonado!.Activa);

            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "CREAR_MALLA_SIGAFI"));
        }

        [Fact]
        public async Task CrearMallaSigafi_DescripcionDuplicada_LanzaArgumentException()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CrearMallaSigafi_DescripcionDuplicada_LanzaArgumentException));
            await SeedBaseAsync(ctx);
            var service = new GestionCarreraService(ctx);

            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.CrearMallaSigafiAsync(9, new CrearMallaSigafiRequest
                {
                    Descripcion = "malla rediseño 2024",
                    Vigencia = 4,
                    ActivarComoVigente = false
                }, idUsuario: 2));
        }

        [Fact]
        public async Task ActivarMallaSigafi_ConmutaVigenciaExclusivaYRegistraAuditoria()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ActivarMallaSigafi_ConmutaVigenciaExclusivaYRegistraAuditoria));
            await SeedBaseAsync(ctx);
            ctx.Mallas.Add(new Malla { IdMalla = 40, IdCarrera = 9, Descripcion = "Malla Alterna 2025", Vigencia = 4, Activa = false });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var activada = await service.ActivarMallaSigafiAsync(9, 40, idUsuario: 2);

            Assert.Equal(40, activada.IdMalla);
            Assert.True(activada.Activa);

            var malla23 = await ctx.Mallas.FirstAsync(m => m.IdMalla == 23);
            var malla40 = await ctx.Mallas.FirstAsync(m => m.IdMalla == 40);
            Assert.False(malla23.Activa);
            Assert.True(malla40.Activa);

            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "ACTIVAR_MALLA_SIGAFI"));
        }

        [Fact]
        public void CarreraCurricularController_AccionesMallas_RestringidasAVicerrectorYAdmin()
        {
            var crearMalla = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.CrearMalla));
            var activarMalla = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.ActivarMalla));

            Assert.NotNull(crearMalla);
            Assert.NotNull(activarMalla);

            var crearAuth = crearMalla!.GetCustomAttribute<AuthorizeAttribute>();
            var activarAuth = activarMalla!.GetCustomAttribute<AuthorizeAttribute>();

            Assert.Equal("dosier_admin,dosier_vicerrector", crearAuth?.Roles);
            Assert.Equal("dosier_admin,dosier_vicerrector", activarAuth?.Roles);
        }

        [Fact]
        public async Task AgregarMateriaMallaSigafi_CreaNuevaAsignaturaConPrerrequisitosYAuditoria()
        {
            using var ctx = CrearContextoEnMemoria(nameof(AgregarMateriaMallaSigafi_CreaNuevaAsignaturaConPrerrequisitosYAuditoria));
            await SeedBaseAsync(ctx);
            ctx.Cursos.Add(new Curso { IdNivel = 50, IdCarrera = 9, Nivel = "TERCERO", AliasCurso = "3RO", Orden = 3, EsRecuperacion = 0 });
            ctx.TiposAsignatura.Add(new TipoAsignatura { IdTipoAsignatura = 2, TipoAsignatura1 = "PROFESIONAL", Activo = 1, NoDefinida = 0 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var agregada = await service.AgregarMateriaMallaSigafiAsync(9, 23, new AgregarMateriaMallaSigafiRequest
            {
                NombreAsignatura = "Arquitectura de Software",
                CodigoAsignatura = "sof-301",
                IdNivel = 50,
                IdTipoAsignatura = 2,
                Creditos = 3,
                Horas = 144,
                HorasDocente = 48,
                HorasPracticoExperimental = 32,
                PrerrequisitosIds = new List<int> { 101, 102 }
            }, idUsuario: 2);

            Assert.True(agregada.IdDetalleMalla > 0);
            Assert.True(agregada.IdAsignatura > 0);
            Assert.Equal("ARQUITECTURA DE SOFTWARE", agregada.NombreAsignatura);
            Assert.Equal("SOF-301", agregada.Codigo);
            Assert.Equal("Unidad Profesional", agregada.UnidadOrganizacion);
            Assert.Equal(64, agregada.HorasAutonomas);
            Assert.Equal(2, agregada.Prerrequisitos.Count);

            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "AGREGAR_MATERIA_MALLA_SIGAFI"));
        }

        [Fact]
        public async Task AgregarMateriaMallaSigafi_ReutilizaAsignaturaExistenteYRechazaDuplicadoEnMalla()
        {
            using var ctx = CrearContextoEnMemoria(nameof(AgregarMateriaMallaSigafi_ReutilizaAsignaturaExistenteYRechazaDuplicadoEnMalla));
            await SeedBaseAsync(ctx);
            ctx.Cursos.Add(new Curso { IdNivel = 51, IdCarrera = 19, Nivel = "PRIMERO", AliasCurso = "1ERO", Orden = 1, EsRecuperacion = 0 });
            ctx.TiposAsignatura.Add(new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1, NoDefinida = 0 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var agregada = await service.AgregarMateriaMallaSigafiAsync(19, 30, new AgregarMateriaMallaSigafiRequest
            {
                IdAsignaturaExistente = 101,
                IdNivel = 51,
                IdTipoAsignatura = 1,
                Creditos = 2,
                Horas = 96,
                HorasDocente = 32,
                HorasPracticoExperimental = 16
            }, idUsuario: 2);

            Assert.Equal(101, agregada.IdAsignatura);

            // Re-agregar la misma asignatura en la misma malla debe fallar
            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.AgregarMateriaMallaSigafiAsync(19, 30, new AgregarMateriaMallaSigafiRequest
                {
                    IdAsignaturaExistente = 101,
                    IdNivel = 51,
                    IdTipoAsignatura = 1,
                    Creditos = 2,
                    Horas = 96,
                    HorasDocente = 32,
                    HorasPracticoExperimental = 16
                }, idUsuario: 2));
        }

        [Fact]
        public async Task AgregarMateriaMallaSigafi_HorasExcedidas_LanzaArgumentException()
        {
            using var ctx = CrearContextoEnMemoria(nameof(AgregarMateriaMallaSigafi_HorasExcedidas_LanzaArgumentException));
            await SeedBaseAsync(ctx);
            ctx.Cursos.Add(new Curso { IdNivel = 50, IdCarrera = 9, Nivel = "TERCERO", AliasCurso = "3RO", Orden = 3, EsRecuperacion = 0 });
            ctx.TiposAsignatura.Add(new TipoAsignatura { IdTipoAsignatura = 2, TipoAsignatura1 = "PROFESIONAL", Activo = 1, NoDefinida = 0 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.AgregarMateriaMallaSigafiAsync(9, 23, new AgregarMateriaMallaSigafiRequest
                {
                    NombreAsignatura = "Redes Avanzadas",
                    IdNivel = 50,
                    IdTipoAsignatura = 2,
                    Creditos = 2,
                    Horas = 96,
                    HorasDocente = 60,
                    HorasPracticoExperimental = 50
                }, idUsuario: 2));
        }

        [Fact]
        public async Task AnularMateriaMallaSigafi_BajaLogicaDesactivaPrerrequisitosYAudita()
        {
            using var ctx = CrearContextoEnMemoria(nameof(AnularMateriaMallaSigafi_BajaLogicaDesactivaPrerrequisitosYAudita));
            await SeedBaseAsync(ctx);
            ctx.Prerequisitos.Add(new Prerequisito { IdDetalleMalla = 2, IdAsignatura = 101, Activa = 1 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var anulada = await service.AnularMateriaMallaSigafiAsync(9, 23, 2, idUsuario: 2);
            Assert.True(anulada);

            var detalle = await ctx.DetalleMallas.FirstAsync(dm => dm.IdDetalleMalla == 2);
            Assert.True(detalle.Anulada);

            var prereq = await ctx.Prerequisitos.FirstAsync(p => p.IdDetalleMalla == 2 && p.IdAsignatura == 101);
            Assert.Equal((sbyte)0, prereq.Activa);

            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "ANULAR_MATERIA_MALLA_SIGAFI"));
        }

        [Fact]
        public void CarreraCurricularController_AccionesMateriasEstructurales_RestringidasAVicerrectorYAdmin()
        {
            var catalogos = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.GetCatalogosMalla));
            var agregar = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.AgregarMateriaMalla));
            var anular = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.AnularMateriaMalla));

            Assert.Equal("dosier_admin,dosier_vicerrector", catalogos?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
            Assert.Equal("dosier_admin,dosier_vicerrector", agregar?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
            Assert.Equal("dosier_admin,dosier_vicerrector", anular?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
        }

        [Fact]
        public async Task DesignarCoordinadorCarrera_RelevaAnteriorSincronizaDirectorYRbacYAudita()
        {
            using var ctx = CrearContextoEnMemoria(nameof(DesignarCoordinadorCarrera_RelevaAnteriorSincronizaDirectorYRbacYAudita));
            await SeedBaseAsync(ctx);

            ctx.Roles.Add(new Role { IdRol = 10, CodigoRol = "dosier_coord_carrera", Nombre = "Coordinador de Carrera", EsActivo = true });
            ctx.Users.Add(new User { IdUsuario = 51, IdSigafi = "1711111111", Nombre = "MARIA LOPEZ", Activo = true, TablaSigafi = "profesor", EmailInstitucional = "mlopez@istpet.edu.ec" });
            ctx.UserRoles.Add(new UserRole { IdUsuarioRol = 1, IdUsuario = 50, IdRol = 10, EsActivo = true, FechaCreacion = new DateOnly(2024, 1, 1) });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var designado = await service.DesignarCoordinadorCarreraAsync(9, new DesignarCoordinadorCarreraRequest
            {
                IdSigafi = "1711111111"
            }, idUsuario: 2);

            Assert.Equal("1711111111", designado.IdSigafi);
            Assert.Equal("MARIA LOPEZ", designado.NombreCompleto);

            var carreraDb = await ctx.Carreras.FirstAsync(c => c.IdCarrera == 9);
            Assert.Equal("MARIA LOPEZ", carreraDb.DirectorCarrera);

            var autAnterior = await ctx.DocAutoridadesCurriculares.FirstAsync(a => a.IdSigafi == "1709890626" && a.IdCarrera == 9);
            Assert.False(autAnterior.EsActivo);

            var autNueva = await ctx.DocAutoridadesCurriculares.FirstAsync(a => a.IdSigafi == "1711111111" && a.IdCarrera == 9);
            Assert.True(autNueva.EsActivo);

            // RBAC: anterior pierde rol (no coordina otra carrera), nueva gana rol
            var rolAnterior = await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 50 && ur.IdRol == 10);
            Assert.False(rolAnterior.EsActivo);

            var rolNuevo = await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 51 && ur.IdRol == 10);
            Assert.True(rolNuevo.EsActivo);

            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "DESIGNAR_COORDINADOR_CARRERA"));
        }

        [Fact]
        public async Task DesignarCoordinadorCarrera_NoRevocaRolSiCoordinaOtraCarreraActiva()
        {
            using var ctx = CrearContextoEnMemoria(nameof(DesignarCoordinadorCarrera_NoRevocaRolSiCoordinaOtraCarreraActiva));
            await SeedBaseAsync(ctx);

            ctx.Roles.Add(new Role { IdRol = 10, CodigoRol = "dosier_coord_carrera", Nombre = "Coordinador de Carrera", EsActivo = true });
            ctx.Users.Add(new User { IdUsuario = 51, IdSigafi = "1711111111", Nombre = "MARIA LOPEZ", Activo = true, TablaSigafi = "profesor" });
            ctx.UserRoles.Add(new UserRole { IdUsuarioRol = 1, IdUsuario = 50, IdRol = 10, EsActivo = true, FechaCreacion = new DateOnly(2024, 1, 1) });
            // Usuario 50 también coordina la carrera 19
            ctx.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                Uuid = Guid.NewGuid().ToString(),
                IdSigafi = "1709890626",
                NombreCompleto = "WILFRIDO TRUJILLO",
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = 19,
                EsActivo = true,
                FechaDesignacion = new DateOnly(2024, 1, 1)
            });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            await service.DesignarCoordinadorCarreraAsync(9, new DesignarCoordinadorCarreraRequest
            {
                IdSigafi = "1711111111"
            }, idUsuario: 2);

            // Como sigue coordinando la carrera 19, conserva el rol dosier_coord_carrera activo
            var rolAnterior = await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 50 && ur.IdRol == 10);
            Assert.True(rolAnterior.EsActivo);
        }

        [Fact]
        public async Task BuscarCandidatosCoordinador_FiltraYIncluyeCarrerasActuales()
        {
            using var ctx = CrearContextoEnMemoria(nameof(BuscarCandidatosCoordinador_FiltraYIncluyeCarrerasActuales));
            await SeedBaseAsync(ctx);
            ctx.Profesores.AddRange(
                new Profesore { IdProfesor = "1752781128", PrimerNombre = "JOSUE", PrimerApellido = "MINO", Activo = 1, EmailInstitucional = "jmino@istpet.edu.ec", TipoSangre = "O+" },
                new Profesore { IdProfesor = "1799999999", PrimerNombre = "INACTIVO", PrimerApellido = "DOCENTE", Activo = 0, EmailInstitucional = "inactivo@istpet.edu.ec", TipoSangre = "O+" }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var candidatos = await service.BuscarCandidatosCoordinadorAsync("1709890626");
            Assert.Single(candidatos);
            Assert.Equal("1709890626", candidatos[0].IdSigafi);
            Assert.Contains("Desarrollo de Software", candidatos[0].CarrerasActuales);

            var todos = await service.BuscarCandidatosCoordinadorAsync();
            Assert.Contains(todos, c => c.IdSigafi == "1752781128");
            Assert.DoesNotContain(todos, c => c.IdSigafi == "1799999999");
        }

        [Fact]
        public async Task DesignarCoordinadorCarrera_ProfesorSinCuentaUsuarios_AprovisionaUsuarioYAsignaRolRbac()
        {
            using var ctx = CrearContextoEnMemoria(nameof(DesignarCoordinadorCarrera_ProfesorSinCuentaUsuarios_AprovisionaUsuarioYAsignaRolRbac));
            await SeedBaseAsync(ctx);

            ctx.Roles.Add(new Role { IdRol = 46, CodigoRol = "dosier_coord_carrera", Nombre = "Coordinador de Carrera", EsActivo = true });
            ctx.Profesores.Add(new Profesore
            {
                IdProfesor = "1752781128",
                PrimerNombre = "JOSUE",
                SegundoNombre = "ISRAEL",
                PrimerApellido = "MIÑO",
                SegundoApellido = "SOLIZ",
                Activo = 1,
                EmailInstitucional = "jmino@istpet.edu.ec",
                TipoSangre = "O+"
            });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var designado = await service.DesignarCoordinadorCarreraAsync(19, new DesignarCoordinadorCarreraRequest
            {
                IdSigafi = "1752781128"
            }, idUsuario: 2);

            Assert.Equal("1752781128", designado.IdSigafi);
            Assert.Equal("JOSUE ISRAEL MIÑO SOLIZ", designado.NombreCompleto);

            var usuarioCreado = await ctx.Users.FirstOrDefaultAsync(u => u.IdSigafi == "1752781128");
            Assert.NotNull(usuarioCreado);
            Assert.Equal("profesor", usuarioCreado!.TablaSigafi);

            var metadata = await ctx.DocUsuariosMetadata.FirstOrDefaultAsync(m => m.IdUsuario == usuarioCreado.IdUsuario);
            Assert.NotNull(metadata);

            var rolAsignado = await ctx.UserRoles.FirstOrDefaultAsync(ur => ur.IdUsuario == usuarioCreado.IdUsuario && ur.IdRol == 46);
            Assert.NotNull(rolAsignado);
            Assert.True(rolAsignado!.EsActivo);
        }

        [Fact]
        public void CarreraCurricularController_AccionesCoordinador_AutorizaRolesEsperados()
        {
            var buscar = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.BuscarCandidatosCoordinador));
            var designar = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.DesignarCoordinadorCarrera));

            Assert.Equal("dosier_admin,dosier_vicerrector,dosier_coord_acad", buscar?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
            Assert.Equal("dosier_admin,dosier_vicerrector", designar?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
        }

        [Fact]
        public async Task DesignarAutoridadPeriodo_PeriodoActivoVsFuturo_ProtegeRbacActivo()
        {
            using var ctx = CrearContextoEnMemoria(nameof(DesignarAutoridadPeriodo_PeriodoActivoVsFuturo_ProtegeRbacActivo));
            await SeedBaseAsync(ctx);

            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026 - MARZO 2027", Periodoactivoinstituto = 1, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", Detalle = "ENERO - JULIO 2027", Periodoactivoinstituto = 0, EsInstituto = 1 }
            );
            ctx.Roles.AddRange(
                new Role { IdRol = 46, CodigoRol = "dosier_coord_carrera", Nombre = "Coordinador de Carrera", EsActivo = true },
                new Role { IdRol = 48, CodigoRol = "dosier_vicerrector", Nombre = "Vicerrector", EsActivo = true }
            );
            ctx.Users.AddRange(
                new User { IdUsuario = 60, IdSigafi = "1802707511", Nombre = "FREDDY BANO", Activo = true, TablaSigafi = "profesor" },
                new User { IdUsuario = 61, IdSigafi = "1809999999", Nombre = "VICERRECTOR FUTURO", Activo = true, TablaSigafi = "profesor" }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            // 1. Designar Vicerrector en período activo OCT2026 -> asigna RBAC dosier_vicerrector
            var viceActivo = await service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = "OCT2026",
                CargoCurricular = "VICERRECTOR",
                IdSigafi = "1802707511"
            }, idUsuario: 2);

            Assert.Equal("OCT2026", viceActivo.IdPeriodo);
            Assert.True((await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 60 && ur.IdRol == 48)).EsActivo);

            // 2. Designar Vicerrector distinto para período futuro ENE2027 -> NO debe revocar RBAC de usuario 60 ni dar RBAC a usuario 61 aún
            var viceFuturo = await service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = "ENE2027",
                CargoCurricular = "VICERRECTOR",
                IdSigafi = "1809999999"
            }, idUsuario: 2);

            Assert.Equal("ENE2027", viceFuturo.IdPeriodo);
            Assert.True((await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 60 && ur.IdRol == 48)).EsActivo);
            Assert.False(await ctx.UserRoles.AnyAsync(ur => ur.IdUsuario == 61 && ur.IdRol == 48 && (ur.EsActivo ?? true)));

            // 3. Consultar resumen de ENE2027 muestra Vicerrector propio y Coordinador de carrera heredado
            var resumenFuturo = await service.GetAutoridadesPorPeriodoAsync("ENE2027");
            Assert.False(resumenFuturo.EsPeriodoActivo);
            Assert.True(resumenFuturo.TieneConfiguracionPropia);
            Assert.Equal("1809999999", resumenFuturo.Vicerrector?.IdSigafi);
            Assert.False(resumenFuturo.Vicerrector!.EsHeredada);

            var coordSoftEnFuturo = resumenFuturo.CoordinadoresCarrera.First(c => c.IdCarrera == 9);
            Assert.NotNull(coordSoftEnFuturo.Autoridad);
            Assert.True(coordSoftEnFuturo.Autoridad!.EsHeredada);
        }

        [Fact]
        public async Task ClonarAutoridadesPeriodo_CopiaYOmitiendoExistentes_RegistraAuditoria()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ClonarAutoridadesPeriodo_CopiaYOmitiendoExistentes_RegistraAuditoria));
            await SeedBaseAsync(ctx);
            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026 - MARZO 2027", Periodoactivoinstituto = 1, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", Detalle = "ENERO - JULIO 2027", Periodoactivoinstituto = 0, EsInstituto = 1 }
            );
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1802707511", NombreCompleto = "VICERRECTOR A", CargoCurricular = "VICERRECTOR", IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1720004793", NombreCompleto = "COORD ACAD A", CargoCurricular = "COORD_ACADEMICO", IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1809999999", NombreCompleto = "VICERRECTOR FUTURO", CargoCurricular = "VICERRECTOR", IdPeriodo = "ENE2027", EsActivo = true }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            // Sin sobrescribir: copia COORD_ACADEMICO y omite VICERRECTOR porque ya existe en ENE2027
            var resSinSobrescribir = await service.ClonarAutoridadesPeriodoAsync(new ClonarAutoridadesPeriodoRequest
            {
                IdPeriodoOrigen = "OCT2026",
                IdPeriodoDestino = "ENE2027",
                SobrescribirExistentes = false
            }, idUsuario: 2);

            Assert.Equal(1, resSinSobrescribir.TotalCopiadas);
            Assert.Equal(1, resSinSobrescribir.TotalOmitidas);
            Assert.False(resSinSobrescribir.SincronizoRbac);

            var resumen = await service.GetAutoridadesPorPeriodoAsync("ENE2027");
            Assert.Equal("1809999999", resumen.Vicerrector?.IdSigafi);
            Assert.Equal("1720004793", resumen.CoordinadorAcademico?.IdSigafi);
            Assert.Equal(1, await ctx.DocAuditAdmin.CountAsync(a => a.Accion == "CLONAR_AUTORIDADES_PERIODO"));
        }

        [Fact]
        public void CarreraCurricularController_AccionesAutoridadesPeriodo_AutorizaRolesEsperados()
        {
            var get = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.GetAutoridadesPorPeriodo));
            var put = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.DesignarAutoridadPeriodo));
            var clonar = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.ClonarAutoridadesPeriodo));

            Assert.Equal("dosier_admin,dosier_vicerrector,dosier_coord_acad", get?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
            Assert.Equal("dosier_admin,dosier_vicerrector,dosier_coord_acad", put?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
            Assert.Equal("dosier_admin,dosier_vicerrector", clonar?.GetCustomAttribute<AuthorizeAttribute>()?.Roles);
        }

        [Fact]
        public async Task GetResumenCarrera_UsaHorasPeriodoYTipoCortoSigafi()
        {
            using var ctx = CrearContextoEnMemoria(nameof(GetResumenCarrera_UsaHorasPeriodoYTipoCortoSigafi));
            await SeedBaseAsync(ctx);

            ctx.TiposAsignatura.AddRange(
                new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1, NoDefinida = 0 },
                new TipoAsignatura { IdTipoAsignatura = 2, TipoAsignatura1 = "PROFESIONAL", Activo = 1, NoDefinida = 0 },
                new TipoAsignatura { IdTipoAsignatura = 3, TipoAsignatura1 = "TRONCO COMUN", Activo = 1, NoDefinida = 0 }
            );
            ctx.Asignaturas.AddRange(
                new Asignatura { IdAsignatura = 201, Codigo = "C-26-26", Asignatura1 = "ALGEBRA LINEAL" },
                new Asignatura { IdAsignatura = 202, Codigo = "SOF-02", Asignatura1 = "SISTEMAS WEB" },
                new Asignatura { IdAsignatura = 203, Codigo = "UIC-01", Asignatura1 = "UNIDAD DE INTEGRACION CURRICULAR" },
                new Asignatura { IdAsignatura = 204, Codigo = "TRI-01-01", Asignatura1 = "COMUNICACION Y REDACCION ACADEMICA" }
            );
            ctx.DetalleMallas.AddRange(
                new DetalleMalla
                {
                    IdDetalleMalla = 850,
                    IdMalla = 23,
                    IdAsignatura = 201,
                    IdNivel = 1,
                    IdTipoAsignatura = 1,
                    Tipo = "B",
                    Creditos = 2,
                    Horas = 96,
                    HorasDocente = 2m,
                    HorasPracticoExperimental = 2m,
                    HorasAutonomas = 2m,
                    HorasDocentePeriodo = 32m,
                    HorasPracticoExperimentalPeriodo = 32m,
                    HorasAutonomasPeriodo = 32m,
                    Anulada = false
                },
                new DetalleMalla
                {
                    IdDetalleMalla = 851,
                    IdMalla = 23,
                    IdAsignatura = 202,
                    IdNivel = 1,
                    IdTipoAsignatura = 1,
                    Tipo = "P",
                    Creditos = 2,
                    Horas = 96,
                    HorasDocente = 2m,
                    HorasPracticoExperimental = 3m,
                    HorasAutonomas = 1m,
                    HorasDocentePeriodo = 32m,
                    HorasPracticoExperimentalPeriodo = 48m,
                    HorasAutonomasPeriodo = 16m,
                    Anulada = false
                },
                new DetalleMalla
                {
                    IdDetalleMalla = 852,
                    IdMalla = 23,
                    IdAsignatura = 203,
                    IdNivel = 1,
                    IdTipoAsignatura = 1,
                    Tipo = "U",
                    Creditos = 2,
                    Horas = 96,
                    HorasDocente = 2m,
                    HorasPracticoExperimental = 2m,
                    HorasAutonomas = 2m,
                    HorasDocentePeriodo = 32m,
                    HorasPracticoExperimentalPeriodo = 32m,
                    HorasAutonomasPeriodo = 32m,
                    Anulada = false
                },
                new DetalleMalla
                {
                    IdDetalleMalla = 853,
                    IdMalla = 23,
                    IdAsignatura = 204,
                    IdNivel = 1,
                    IdTipoAsignatura = 3,
                    Tipo = "B",
                    Creditos = 1,
                    Horas = 48,
                    HorasDocente = 1m,
                    HorasPracticoExperimental = 0m,
                    HorasAutonomas = 2m,
                    HorasDocentePeriodo = 16m,
                    HorasPracticoExperimentalPeriodo = 0m,
                    HorasAutonomasPeriodo = 32m,
                    Anulada = false
                }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var resumen = await service.GetGobernanzaCarreraAsync(9, 23, idUsuario: 2, esSuperAutoridad: true);
            Assert.NotNull(resumen);

            var algebra = Assert.Single(resumen.Asignaturas, a => a.IdDetalleMalla == 850);
            Assert.Equal(32m, algebra.HorasDocente);
            Assert.Equal(32m, algebra.HorasPracticoExperimental);
            Assert.Equal(32m, algebra.HorasAutonomas);
            Assert.Equal("Unidad Básica", algebra.UnidadOrganizacion);

            var web = Assert.Single(resumen.Asignaturas, a => a.IdDetalleMalla == 851);
            Assert.Equal(32m, web.HorasDocente);
            Assert.Equal(48m, web.HorasPracticoExperimental);
            Assert.Equal(16m, web.HorasAutonomas);
            Assert.Equal("Unidad Profesional", web.UnidadOrganizacion);
            Assert.Equal(2, web.IdTipoAsignatura);

            var uic = Assert.Single(resumen.Asignaturas, a => a.IdDetalleMalla == 852);
            Assert.Equal("Unidad de Integración Curricular", uic.UnidadOrganizacion);

            var tronco = Assert.Single(resumen.Asignaturas, a => a.IdDetalleMalla == 853);
            Assert.Equal("Tronco Común", tronco.UnidadOrganizacion);
            Assert.Equal(3, tronco.IdTipoAsignatura);
            Assert.Equal(16m, tronco.HorasDocente);
            Assert.Equal(0m, tronco.HorasPracticoExperimental);
            Assert.Equal(32m, tronco.HorasAutonomas);
        }

        [Fact]
        public async Task ActualizarMateriaMallaSigafi_SincronizaHorasPeriodoYSemanalesYTipoCorto()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ActualizarMateriaMallaSigafi_SincronizaHorasPeriodoYSemanalesYTipoCorto));
            await SeedBaseAsync(ctx);

            ctx.TiposAsignatura.AddRange(
                new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1, NoDefinida = 0 },
                new TipoAsignatura { IdTipoAsignatura = 2, TipoAsignatura1 = "PROFESIONAL", Activo = 1, NoDefinida = 0 }
            );
            ctx.Asignaturas.Add(new Asignatura { IdAsignatura = 301, Codigo = "C-26-26", Asignatura1 = "ALGEBRA LINEAL" });
            ctx.DetalleMallas.Add(new DetalleMalla
            {
                IdDetalleMalla = 950,
                IdMalla = 23,
                IdAsignatura = 301,
                IdNivel = 1,
                IdTipoAsignatura = 1,
                Tipo = "B",
                Creditos = 2,
                Horas = 96,
                HorasDocente = 2m,
                HorasPracticoExperimental = 2m,
                HorasAutonomas = 2m,
                HorasDocentePeriodo = 32m,
                HorasPracticoExperimentalPeriodo = 32m,
                HorasAutonomasPeriodo = 32m,
                Anulada = false
            });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var updated = await service.ActualizarMateriaMallaSigafiAsync(new ActualizarMateriaMallaSigafiRequest
            {
                IdCarrera = 9,
                IdMalla = 23,
                IdDetalleMalla = 950,
                CodigoAsignatura = "SOF-101",
                IdTipoAsignatura = 2,
                HorasDocente = 48m,
                HorasPracticoExperimental = 16m,
                PrerrequisitosIds = new List<int>()
            }, idUsuario: 2, esSuperAutoridad: true);

            Assert.Equal(48m, updated.HorasDocente);
            Assert.Equal(16m, updated.HorasPracticoExperimental);
            Assert.Equal(32m, updated.HorasAutonomas);
            Assert.Equal("Unidad Profesional", updated.UnidadOrganizacion);

            var detalleDb = await ctx.DetalleMallas.FirstAsync(d => d.IdDetalleMalla == 950);
            Assert.Equal(48m, detalleDb.HorasDocentePeriodo);
            Assert.Equal(16m, detalleDb.HorasPracticoExperimentalPeriodo);
            Assert.Equal(32m, detalleDb.HorasAutonomasPeriodo);
            Assert.Equal(3m, detalleDb.HorasDocente);
            Assert.Equal(1m, detalleDb.HorasPracticoExperimental);
            Assert.Equal(2m, detalleDb.HorasAutonomas);
            Assert.Equal("P", detalleDb.Tipo);
        }

        [Fact]
        public async Task DesignarAutoridadPeriodo_SegregacionDeFunciones_RechazaCargosIncompatiblesEnMismoPeriodo()
        {
            using var ctx = CrearContextoEnMemoria(nameof(DesignarAutoridadPeriodo_SegregacionDeFunciones_RechazaCargosIncompatiblesEnMismoPeriodo));
            await SeedBaseAsync(ctx);

            ctx.Periodos.Add(new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", Periodoactivoinstituto = 1, EsInstituto = 1 });
            ctx.Users.Add(new User { IdUsuario = 70, IdSigafi = "1802707511", Nombre = "AUTORIDAD UNICA", Activo = true, TablaSigafi = "profesor" });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            await service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = "OCT2026",
                CargoCurricular = "VICERRECTOR",
                IdSigafi = "1802707511"
            }, idUsuario: 2);

            var exAcad = await Assert.ThrowsAsync<ArgumentException>(() =>
                service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
                {
                    IdPeriodo = "OCT2026",
                    CargoCurricular = "COORD_ACADEMICO",
                    IdSigafi = "1802707511"
                }, idUsuario: 2));

            Assert.Contains("Segregación de funciones", exAcad.Message);

            var exCarrera = await Assert.ThrowsAsync<ArgumentException>(() =>
                service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
                {
                    IdPeriodo = "OCT2026",
                    CargoCurricular = "COORD_CARRERA",
                    IdCarrera = 9,
                    IdSigafi = "1802707511"
                }, idUsuario: 2));

            Assert.Contains("Segregación de funciones", exCarrera.Message);
        }

        [Fact]
        public async Task DesignarAutoridadPeriodo_AutoReemplazoVicerrectorEnPeriodoActivo_ExigeConfirmacion()
        {
            using var ctx = CrearContextoEnMemoria(nameof(DesignarAutoridadPeriodo_AutoReemplazoVicerrectorEnPeriodoActivo_ExigeConfirmacion));
            await SeedBaseAsync(ctx);

            ctx.Periodos.Add(new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", Periodoactivoinstituto = 1, EsInstituto = 1 });
            ctx.Roles.Add(new Role { IdRol = 48, CodigoRol = "dosier_vicerrector", Nombre = "Vicerrector", EsActivo = true });
            ctx.Users.AddRange(
                new User { IdUsuario = 80, IdSigafi = "1802707511", Nombre = "VICE ACTUAL", Activo = true, Administrador = false, TablaSigafi = "profesor" },
                new User { IdUsuario = 81, IdSigafi = "1809999999", Nombre = "VICE NUEVO", Activo = true, Administrador = false, TablaSigafi = "profesor" }
            );
            ctx.UserRoles.Add(new UserRole { IdUsuario = 80, IdRol = 48, EsActivo = true });
            ctx.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                Uuid = Guid.NewGuid().ToString(),
                IdSigafi = "1802707511",
                NombreCompleto = "VICE ACTUAL",
                CargoCurricular = "VICERRECTOR",
                IdPeriodo = "OCT2026",
                EsActivo = true
            });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            // Sin confirmación explícita -> rechaza
            var ex = await Assert.ThrowsAsync<ArgumentException>(() =>
                service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
                {
                    IdPeriodo = "OCT2026",
                    CargoCurricular = "VICERRECTOR",
                    IdSigafi = "1809999999",
                    ConfirmarReemplazoPropio = false
                }, idUsuario: 80));

            Assert.Contains("reemplazando su propia designación", ex.Message);

            // Con confirmación explícita -> transfiere y revoca rol del anterior
            var nuevo = await service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = "OCT2026",
                CargoCurricular = "VICERRECTOR",
                IdSigafi = "1809999999",
                ConfirmarReemplazoPropio = true
            }, idUsuario: 80);

            Assert.Equal("1809999999", nuevo.IdSigafi);
            Assert.False((await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 80 && ur.IdRol == 48)).EsActivo);
            Assert.True((await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 81 && ur.IdRol == 48)).EsActivo);
        }

        [Fact]
        public async Task DesignarAutoridadPeriodo_PrimeraDesignacionEnNuevoPeriodoActivo_RevocaRbacDelAnteriorHeredado()
        {
            using var ctx = CrearContextoEnMemoria(nameof(DesignarAutoridadPeriodo_PrimeraDesignacionEnNuevoPeriodoActivo_RevocaRbacDelAnteriorHeredado));
            await SeedBaseAsync(ctx);

            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", FechaInicial = new DateOnly(2026, 10, 1), Periodoactivoinstituto = 0, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", Detalle = "ENERO 2027", FechaInicial = new DateOnly(2027, 1, 1), Periodoactivoinstituto = 1, EsInstituto = 1 }
            );
            ctx.Roles.Add(new Role { IdRol = 46, CodigoRol = "dosier_coord_carrera", Nombre = "Coordinador de Carrera", EsActivo = true });
            ctx.Users.AddRange(
                new User { IdUsuario = 90, IdSigafi = "1701111111", Nombre = "COORD ANTERIOR", Activo = true, TablaSigafi = "profesor" },
                new User { IdUsuario = 91, IdSigafi = "1702222222", Nombre = "COORD NUEVO", Activo = true, TablaSigafi = "profesor" }
            );
            ctx.UserRoles.Add(new UserRole { IdUsuario = 90, IdRol = 46, EsActivo = true });
            ctx.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                Uuid = Guid.NewGuid().ToString(),
                IdSigafi = "1701111111",
                NombreCompleto = "COORD ANTERIOR",
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = 19,
                IdPeriodo = "OCT2026",
                EsActivo = true
            });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            await service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = "ENE2027",
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = 19,
                IdSigafi = "1702222222"
            }, idUsuario: 2);

            Assert.False((await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 90 && ur.IdRol == 46)).EsActivo);
            Assert.True((await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 91 && ur.IdRol == 46)).EsActivo);
        }

        [Fact]
        public async Task ClonarAutoridadesPeriodo_OmiteCarrerasInactivasYPersonalInactivo()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ClonarAutoridadesPeriodo_OmiteCarrerasInactivasYPersonalInactivo));
            await SeedBaseAsync(ctx);

            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", Periodoactivoinstituto = 1, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", Detalle = "ENERO 2027", Periodoactivoinstituto = 0, EsInstituto = 1 }
            );
            ctx.Carreras.Add(new Carrera { IdCarrera = 199, Carrera1 = "CARRERA CERRADA", EsInstituto = 1, Activa = false });
            ctx.Users.AddRange(
                new User { IdUsuario = 100, IdSigafi = "1705555551", Nombre = "ACTIVO", Activo = true, TablaSigafi = "profesor" },
                new User { IdUsuario = 101, IdSigafi = "1705555552", Nombre = "INACTIVO", Activo = false, TablaSigafi = "profesor" }
            );
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1705555551", NombreCompleto = "ACTIVO", CargoCurricular = "VICERRECTOR", IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1705555552", NombreCompleto = "INACTIVO", CargoCurricular = "COORD_ACADEMICO", IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1705555551", NombreCompleto = "ACTIVO", CargoCurricular = "COORD_CARRERA", IdCarrera = 199, IdPeriodo = "OCT2026", EsActivo = true }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var res = await service.ClonarAutoridadesPeriodoAsync(new ClonarAutoridadesPeriodoRequest
            {
                IdPeriodoOrigen = "OCT2026",
                IdPeriodoDestino = "ENE2027",
                SobrescribirExistentes = false
            }, idUsuario: 2);

            Assert.Equal(1, res.TotalCopiadas);
            Assert.Equal(2, res.TotalOmitidas);
        }

        [Fact]
        public async Task RbacService_RotacionPeriodoActivo_RevocaRolDeAutoridadDePeriodoAnterior()
        {
            using var ctx = CrearContextoEnMemoria(nameof(RbacService_RotacionPeriodoActivo_RevocaRolDeAutoridadDePeriodoAnterior));
            await SeedBaseAsync(ctx);

            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", FechaInicial = new DateOnly(2026, 10, 1), Periodoactivoinstituto = 0, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", Detalle = "ENERO 2027", FechaInicial = new DateOnly(2027, 1, 1), Periodoactivoinstituto = 1, EsInstituto = 1 }
            );
            ctx.Roles.Add(new Role { IdRol = 46, CodigoRol = "dosier_coord_carrera", Nombre = "Coordinador de Carrera", EsActivo = true });
            var saliente = new User { IdUsuario = 110, IdSigafi = "1708888881", Nombre = "SALIENTE", Activo = true, TablaSigafi = "administrativo" };
            ctx.Users.Add(saliente);
            ctx.UserRoles.Add(new UserRole { IdUsuario = 110, IdRol = 46, EsActivo = true });
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1708888881", NombreCompleto = "SALIENTE", CargoCurricular = "COORD_CARRERA", IdCarrera = 9, IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1708888882", NombreCompleto = "ENTRANTE", CargoCurricular = "COORD_CARRERA", IdCarrera = 9, IdPeriodo = "ENE2027", EsActivo = true }
            );
            await ctx.SaveChangesAsync();

            var periodoResolver = new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
                ctx,
                Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance);
            var autResolver = new AutoridadCurricularResolver(ctx, periodoResolver);
            var config = new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build();
            var rbac = new dosier_infrastructure.Security.RbacService(ctx, config, autResolver);

            await rbac.SynchronizeUserRolesAsync(saliente);

            var rolSaliente = await ctx.UserRoles.FirstAsync(ur => ur.IdUsuario == 110 && ur.IdRol == 46);
            Assert.False(rolSaliente.EsActivo);
        }

        [Fact]
        public async Task ActualizarDatosSigafi_RenombraCarreraYValidaDuplicados()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ActualizarDatosSigafi_RenombraCarreraYValidaDuplicados));
            await SeedBaseAsync(ctx);
            ctx.Modalidades.Add(new Modalidad { IdModalidad = 1, Modalidad1 = "PRESENCIAL", Sufijo = "P" });
            ctx.ModalidadesCarreras.Add(new ModalidadCarrera { IdCarrera = 9, IdModalidad = 1, EsActivo = 1 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var actualizado = await service.ActualizarDatosSigafiCarreraAsync(new ActualizarDatosSigafiCarreraRequest
            {
                IdCarrera = 9,
                NombreCarrera = "Tecnología en Desarrollo de Software",
                AliasCarrera = "TDS",
                CodigoCases = "650613B01",
                NumeroCreditos = 64,
                DirectorCarrera = "DIRECTOR NUEVO",
                ModalidadesIds = new List<int> { 1 }
            }, idUsuario: 37, esSuperAutoridad: true);

            Assert.Equal("TECNOLOGÍA EN DESARROLLO DE SOFTWARE", actualizado.NombreCarrera);
            Assert.Equal("TDS", actualizado.AliasCarrera);

            var carreraDb = await ctx.Carreras.FirstAsync(c => c.IdCarrera == 9);
            Assert.Equal("TECNOLOGÍA EN DESARROLLO DE SOFTWARE", carreraDb.Carrera1);

            // Rechazar alias duplicado con carrera 19 (GAS)
            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.ActualizarDatosSigafiCarreraAsync(new ActualizarDatosSigafiCarreraRequest
                {
                    IdCarrera = 9,
                    NombreCarrera = "Tecnología en Desarrollo de Software",
                    AliasCarrera = "GAS",
                    ModalidadesIds = new List<int> { 1 }
                }, idUsuario: 37, esSuperAutoridad: true));

            // Rechazar nombre duplicado con carrera 19 (Gastronomía)
            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.ActualizarDatosSigafiCarreraAsync(new ActualizarDatosSigafiCarreraRequest
                {
                    IdCarrera = 9,
                    NombreCarrera = "Gastronomía",
                    AliasCarrera = "TDS",
                    ModalidadesIds = new List<int> { 1 }
                }, idUsuario: 37, esSuperAutoridad: true));
        }

        [Fact]
        public async Task CrearYActualizarMallaSigafi_AsignaModalidadYActualizaCampos()
        {
            using var ctx = CrearContextoEnMemoria(nameof(CrearYActualizarMallaSigafi_AsignaModalidadYActualizaCampos));
            await SeedBaseAsync(ctx);
            ctx.Modalidades.AddRange(
                new Modalidad { IdModalidad = 1, Modalidad1 = "PRESENCIAL", Sufijo = "P" },
                new Modalidad { IdModalidad = 4, Modalidad1 = "SEMIPRESENCIAL", Sufijo = "S" }
            );
            ctx.ModalidadesCarreras.Add(new ModalidadCarrera { IdCarrera = 19, IdModalidad = 4, EsActivo = 1 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var creada = await service.CrearMallaSigafiAsync(19, new CrearMallaSigafiRequest
            {
                Descripcion = "Malla 2026 Gastronomía",
                Vigencia = 4,
                CreditosMinimo = 60,
                CreditosMaximo = 64,
                ActivarComoVigente = true
            }, idUsuario: 37);

            Assert.Equal(4, creada.IdModalidad);
            Assert.Equal(60, creada.CreditosMinimo);
            Assert.Equal(64, creada.CreditosMaximo);

            var actualizada = await service.ActualizarMallaSigafiAsync(19, creada.IdMalla, new ActualizarMallaSigafiRequest
            {
                Descripcion = "Malla 2026 Gastronomía Actualizada",
                Vigencia = 5,
                CreditosMinimo = 62,
                CreditosMaximo = 68,
                IdModalidad = 1
            }, idUsuario: 37);

            Assert.Equal("MALLA 2026 GASTRONOMÍA ACTUALIZADA", actualizada.Descripcion);
            Assert.Equal(5, actualizada.Vigencia);
            Assert.Equal(62, actualizada.CreditosMinimo);
            Assert.Equal(68, actualizada.CreditosMaximo);
            Assert.Equal(1, actualizada.IdModalidad);

            // Rechazar créditos mínimos > máximos
            await Assert.ThrowsAsync<ArgumentException>(() =>
                service.ActualizarMallaSigafiAsync(19, creada.IdMalla, new ActualizarMallaSigafiRequest
                {
                    Descripcion = "Malla 2026 Gastronomía Actualizada",
                    CreditosMinimo = 80,
                    CreditosMaximo = 60
                }, idUsuario: 37));

            // Verificar atributo Authorize en controlador
            var method = typeof(CarreraCurricularController).GetMethod(nameof(CarreraCurricularController.ActualizarMalla));
            var auth = method?.GetCustomAttribute<AuthorizeAttribute>();
            Assert.NotNull(auth);
            Assert.Contains("dosier_vicerrector", auth!.Roles);
        }

        [Fact]
        public async Task ActualizarYAnularMateriaMalla_ActualizaCamposEstructuralesYLimpiaPrerrequisitosInversos()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ActualizarYAnularMateriaMalla_ActualizaCamposEstructuralesYLimpiaPrerrequisitosInversos));
            await SeedBaseAsync(ctx);
            ctx.Cursos.AddRange(
                new Curso { IdNivel = 1, IdCarrera = 9, Nivel = "PRIMERO", Orden = 1 },
                new Curso { IdNivel = 2, IdCarrera = 9, Nivel = "SEGUNDO", Orden = 2 },
                new Curso { IdNivel = 3, IdCarrera = 9, Nivel = "TERCERO", Orden = 3 }
            );
            ctx.TiposAsignatura.AddRange(
                new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1 },
                new TipoAsignatura { IdTipoAsignatura = 2, TipoAsignatura1 = "PROFESIONAL", Activo = 1 }
            );
            ctx.Prerequisitos.Add(new Prerequisito { IdDetalleMalla = 2, IdAsignatura = 101, Activa = 1 });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            var updated = await service.ActualizarMateriaMallaSigafiAsync(new ActualizarMateriaMallaSigafiRequest
            {
                IdCarrera = 9,
                IdMalla = 23,
                IdDetalleMalla = 2,
                NombreAsignatura = "Bases de Datos Avanzadas",
                CodigoAsignatura = "SOF-301",
                IdNivel = 3,
                IdTipoAsignatura = 2,
                Creditos = 4,
                Horas = 192,
                HorasDocente = 64,
                HorasPracticoExperimental = 48,
                PrerrequisitosIds = new List<int> { 101 }
            }, idUsuario: 37, esSuperAutoridad: true);

            Assert.Equal("BASES DE DATOS AVANZADAS", updated.NombreAsignatura);
            Assert.Equal("SOF-301", updated.Codigo);
            Assert.Equal(3, updated.IdNivel);
            Assert.Equal(4, updated.Creditos);
            Assert.Equal(192, updated.Horas);
            Assert.Equal(64m, updated.HorasDocente);
            Assert.Equal(48m, updated.HorasPracticoExperimental);
            Assert.Equal(80m, updated.HorasAutonomas);
            Assert.Single(updated.Prerrequisitos);

            // Al anular la materia 101 (IdDetalleMalla = 1), el prerrequisito inverso en IdDetalleMalla = 2 debe quedar inactivo
            var anulada = await service.AnularMateriaMallaSigafiAsync(9, 23, 1, idUsuario: 37);
            Assert.True(anulada);

            var prereqInverso = await ctx.Prerequisitos.FirstAsync(p => p.IdDetalleMalla == 2 && p.IdAsignatura == 101);
            Assert.Equal((sbyte)0, prereqInverso.Activa);
        }

        [Fact]
        public async Task BuscarCandidatosCoordinador_PeriodoFuturoSinConfiguracion_NoBloqueaSoDConCargosHeredados()
        {
            using var ctx = CrearContextoEnMemoria(nameof(BuscarCandidatosCoordinador_PeriodoFuturoSinConfiguracion_NoBloqueaSoDConCargosHeredados));
            await SeedBaseAsync(ctx);

            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", FechaInicial = new DateOnly(2026, 10, 1), Periodoactivoinstituto = 1, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", Detalle = "ENERO 2027", FechaInicial = new DateOnly(2027, 1, 1), Periodoactivoinstituto = 0, EsInstituto = 1 }
            );
            ctx.Users.Add(new User { IdUsuario = 120, IdSigafi = "1707777771", Nombre = "CANDIDATO PROMOVIBLE", Activo = true, TablaSigafi = "profesor" });
            ctx.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                Uuid = Guid.NewGuid().ToString(),
                IdSigafi = "1707777771",
                NombreCompleto = "CANDIDATO PROMOVIBLE",
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = 19,
                IdPeriodo = "OCT2026",
                EsActivo = true
            });
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);

            // En el período activo (OCT2026) sí reporta el cargo explícito para SoD
            var enActivo = await service.BuscarCandidatosCoordinadorAsync("1707777771", "OCT2026");
            Assert.Single(enActivo);
            Assert.Contains("COORD_CARRERA", enActivo[0].CargosActuales);

            // En el período futuro sin configuración propia (ENE2027) no debe arrastrar el cargo heredado de OCT2026
            var enFuturo = await service.BuscarCandidatosCoordinadorAsync("1707777771", "ENE2027");
            Assert.Single(enFuturo);
            Assert.Empty(enFuturo[0].CargosActuales);

            // Y debe poder ser designado como COORD_ACADEMICO en ENE2027 sin conflicto SoD
            var promovido = await service.DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = "ENE2027",
                CargoCurricular = "COORD_ACADEMICO",
                IdSigafi = "1707777771"
            }, idUsuario: 2);

            Assert.Equal("COORD_ACADEMICO", promovido.CargoCurricular);
            Assert.Equal("ENE2027", promovido.IdPeriodo);
        }

        [Fact]
        public async Task ClonarAutoridadesPeriodo_OmiteConflictosSegregacionFuncionesEnDestino()
        {
            using var ctx = CrearContextoEnMemoria(nameof(ClonarAutoridadesPeriodo_OmiteConflictosSegregacionFuncionesEnDestino));
            await SeedBaseAsync(ctx);

            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", FechaInicial = new DateOnly(2026, 10, 1), Periodoactivoinstituto = 1, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", Detalle = "ENERO 2027", FechaInicial = new DateOnly(2027, 1, 1), Periodoactivoinstituto = 0, EsInstituto = 1 }
            );
            ctx.Users.AddRange(
                new User { IdUsuario = 130, IdSigafi = "1706666661", Nombre = "FUNCIONARIO A", Activo = true, TablaSigafi = "profesor" },
                new User { IdUsuario = 131, IdSigafi = "1706666662", Nombre = "FUNCIONARIO B", Activo = true, TablaSigafi = "profesor" }
            );
            // En OCT2026: A es COORD_ACADEMICO, B es VICERRECTOR
            // En ENE2027: A ya fue designado explícitamente como COORD_CARRERA de carrera 19
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1706666661", NombreCompleto = "FUNCIONARIO A", CargoCurricular = "COORD_ACADEMICO", IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1706666662", NombreCompleto = "FUNCIONARIO B", CargoCurricular = "VICERRECTOR", IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1706666661", NombreCompleto = "FUNCIONARIO A", CargoCurricular = "COORD_CARRERA", IdCarrera = 19, IdPeriodo = "ENE2027", EsActivo = true }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var res = await service.ClonarAutoridadesPeriodoAsync(new ClonarAutoridadesPeriodoRequest
            {
                IdPeriodoOrigen = "OCT2026",
                IdPeriodoDestino = "ENE2027",
                SobrescribirExistentes = false
            }, idUsuario: 2);

            // B (VICERRECTOR) se copia; A (COORD_ACADEMICO) se omite por conflicto SoD con su COORD_CARRERA en ENE2027
            Assert.Equal(1, res.TotalCopiadas);
            Assert.Equal(1, res.TotalOmitidas);

            var activosAEnDestino = await ctx.DocAutoridadesCurriculares
                .Where(a => a.EsActivo && a.IdPeriodo == "ENE2027" && a.IdSigafi == "1706666661")
                .ToListAsync();
            Assert.Single(activosAEnDestino);
            Assert.Equal("COORD_CARRERA", activosAEnDestino[0].CargoCurricular);
        }

        [Fact]
        public async Task GetAutoridadesPorPeriodo_TotalConfiguradasExcluyeCarrerasInactivas()
        {
            using var ctx = CrearContextoEnMemoria(nameof(GetAutoridadesPorPeriodo_TotalConfiguradasExcluyeCarrerasInactivas));
            await SeedBaseAsync(ctx);

            ctx.Periodos.Add(new Periodo { IdPeriodo = "OCT2026", Detalle = "OCTUBRE 2026", Periodoactivoinstituto = 1, EsInstituto = 1 });
            ctx.Carreras.Add(new Carrera { IdCarrera = 250, Carrera1 = "CARRERA CERRADA", EsInstituto = 1, Activa = false });
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1802707511", NombreCompleto = "VICE", CargoCurricular = "VICERRECTOR", IdPeriodo = "OCT2026", EsActivo = true },
                new DocAutoridadCurricular { Uuid = Guid.NewGuid().ToString(), IdSigafi = "1709999999", NombreCompleto = "COORD CERRADA", CargoCurricular = "COORD_CARRERA", IdCarrera = 250, IdPeriodo = "OCT2026", EsActivo = true }
            );
            await ctx.SaveChangesAsync();

            var service = new GestionCarreraService(ctx);
            var resumen = await service.GetAutoridadesPorPeriodoAsync("OCT2026");

            // Solo debe contar VICERRECTOR (1), no la carrera inactiva 250 que no aparece en CoordinadoresCarrera
            Assert.Equal(1, resumen.TotalConfiguradasPeriodo);
            Assert.True(resumen.TieneConfiguracionPropia);
            Assert.DoesNotContain(resumen.CoordinadoresCarrera, c => c.IdCarrera == 250);
        }
    }
}
