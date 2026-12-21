using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;
using dosier_application.Academico;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;

namespace dosier_tests.Curriculum
{
    public class AutoridadCurricularResolverTests
    {
        private static DosierContext CrearContexto(string dbName)
        {
            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseInMemoryDatabase(databaseName: dbName)
                .Options;
            return new DosierContext(options);
        }

        private static Mock<IPeriodoInstitucionalResolver> CrearMockPeriodoActivo(string idPeriodoActivo = "OCT2026")
        {
            var mock = new Mock<IPeriodoInstitucionalResolver>();
            mock.Setup(m => m.GetIdPeriodoActivoAsync(It.IsAny<CancellationToken>()))
                .ReturnsAsync(idPeriodoActivo);
            return mock;
        }

        [Fact]
        public async Task GetAutoridadesVigentes_PriorizaPeriodoSolicitadoSobreBaseYActivo()
        {
            using var ctx = CrearContexto(nameof(GetAutoridadesVigentes_PriorizaPeriodoSolicitadoSobreBaseYActivo));
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1800000001",
                    NombreCompleto = "VICERRECTOR BASE",
                    CargoCurricular = "VICERRECTOR",
                    IdPeriodo = null,
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2024, 1, 1)
                },
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1800000002",
                    NombreCompleto = "VICERRECTOR OCT2026",
                    CargoCurricular = "VICERRECTOR",
                    IdPeriodo = "OCT2026",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2026, 10, 1)
                },
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1800000003",
                    NombreCompleto = "VICERRECTOR ENE2027",
                    CargoCurricular = "VICERRECTOR",
                    IdPeriodo = "ENE2027",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2027, 1, 1)
                },
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1700000009",
                    NombreCompleto = "COORD SOFT OCT2026",
                    CargoCurricular = "COORD_CARRERA",
                    IdCarrera = 9,
                    IdPeriodo = "OCT2026",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2026, 10, 1)
                }
            );
            await ctx.SaveChangesAsync();

            var resolver = new AutoridadCurricularResolver(ctx, CrearMockPeriodoActivo("OCT2026").Object);

            // Período activo OCT2026 devuelve VICERRECTOR OCT2026
            var viceActivo = await resolver.GetVicerrectorAsync();
            Assert.NotNull(viceActivo);
            Assert.Equal("1800000002", viceActivo!.IdSigafi);

            // Período futuro ENE2027 devuelve VICERRECTOR ENE2027, y para carrera 9 hace fallback al período activo
            var viceFuturo = await resolver.GetVicerrectorAsync("ENE2027");
            Assert.Equal("1800000003", viceFuturo!.IdSigafi);

            var coordCarreraFuturo = await resolver.GetCoordinadorCarreraAsync(9, "ENE2027");
            Assert.NotNull(coordCarreraFuturo);
            Assert.Equal("1700000009", coordCarreraFuturo!.IdSigafi);

            // Período sin datos propios (ABR2026) hace fallback a designación base (NULL) antes que a otro período
            var viceSinParam = await resolver.GetVicerrectorAsync("ABR2026");
            Assert.Equal("1800000001", viceSinParam!.IdSigafi);
        }

        [Fact]
        public async Task GetCarrerasCoordinadas_Y_EsAutoridadActiva_ResuelvenPorPeriodo()
        {
            using var ctx = CrearContexto(nameof(GetCarrerasCoordinadas_Y_EsAutoridadActiva_ResuelvenPorPeriodo));
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1700000001",
                    NombreCompleto = "DOCENTE A",
                    CargoCurricular = "COORD_CARRERA",
                    IdCarrera = 9,
                    IdPeriodo = "ABR2026",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2026, 4, 1)
                },
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1700000002",
                    NombreCompleto = "DOCENTE B",
                    CargoCurricular = "COORD_CARRERA",
                    IdCarrera = 9,
                    IdPeriodo = "OCT2026",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2026, 10, 1)
                },
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1720004793",
                    NombreCompleto = "COORD ACAD",
                    CargoCurricular = "COORD_ACADEMICO",
                    IdPeriodo = "OCT2026",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2026, 10, 1)
                }
            );
            await ctx.SaveChangesAsync();

            var resolver = new AutoridadCurricularResolver(ctx, CrearMockPeriodoActivo("OCT2026").Object);

            var carrerasAbr = await resolver.GetCarrerasCoordinadasAsync("1700000001", "ABR2026");
            Assert.Single(carrerasAbr);
            Assert.Equal(9, carrerasAbr[0]);

            var carrerasOctDocA = await resolver.GetCarrerasCoordinadasAsync("1700000001", "OCT2026");
            Assert.Empty(carrerasOctDocA);

            var carrerasOctDocB = await resolver.GetCarrerasCoordinadasAsync("1700000002", "OCT2026");
            Assert.Single(carrerasOctDocB);
            Assert.Equal(9, carrerasOctDocB[0]);

            Assert.True(await resolver.EsAutoridadActivaAsync("1720004793", "OCT2026", "COORD_ACAD"));
            Assert.True(await resolver.EsAutoridadActivaAsync("1720004793", "OCT2026", "COORD_ACADEMICO"));
            Assert.False(await resolver.EsAutoridadActivaAsync("1700000001", "OCT2026", "COORD_CARRERA"));
        }

        [Fact]
        public async Task GetAutoridadesVigentes_PeriodoHistoricoNoHeredaDePeriodoFuturo()
        {
            using var ctx = CrearContexto(nameof(GetAutoridadesVigentes_PeriodoHistoricoNoHeredaDePeriodoFuturo));
            ctx.Periodos.AddRange(
                new Periodo { IdPeriodo = "ABR2025", FechaInicial = new DateOnly(2025, 4, 1), EsInstituto = 1 },
                new Periodo { IdPeriodo = "OCT2026", FechaInicial = new DateOnly(2026, 10, 1), Periodoactivoinstituto = 1, EsInstituto = 1 },
                new Periodo { IdPeriodo = "ENE2027", FechaInicial = new DateOnly(2027, 1, 1), EsInstituto = 1 }
            );
            ctx.DocAutoridadesCurriculares.AddRange(
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1800000099",
                    NombreCompleto = "VICERRECTOR FUTURO",
                    CargoCurricular = "VICERRECTOR",
                    IdPeriodo = "ENE2027",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2027, 1, 1)
                },
                new DocAutoridadCurricular
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdSigafi = "1800000010",
                    NombreCompleto = "VICERRECTOR OCT2026",
                    CargoCurricular = "VICERRECTOR",
                    IdPeriodo = "OCT2026",
                    EsActivo = true,
                    FechaDesignacion = new DateOnly(2026, 10, 1)
                }
            );
            await ctx.SaveChangesAsync();

            var periodoResolver = new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
                ctx,
                Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance);
            var resolver = new AutoridadCurricularResolver(ctx, periodoResolver);

            // ABR2025 es anterior a OCT2026 y ENE2027: no debe heredar autoridades de períodos futuros
            var viceHistorico = await resolver.GetVicerrectorAsync("ABR2025");
            Assert.Null(viceHistorico);

            // ENE2027 (futuro) sí devuelve su propio Vicerrector
            var viceFuturo = await resolver.GetVicerrectorAsync("ENE2027");
            Assert.Equal("1800000099", viceFuturo?.IdSigafi);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "AutoridadesPorPeriodo")]
        public async Task GetRectorAsync_Y_PermisosCoordAcademicoEnDesignacion()
        {
            await using var ctx = CrearContexto(nameof(GetRectorAsync_Y_PermisosCoordAcademicoEnDesignacion));

            ctx.Periodos.Add(new Periodo
            {
                IdPeriodo = "OCT2026",
                Detalle = "OCTUBRE 2026 - MARZO 2027",
                EsInstituto = 1,
                EsConduccion = 0,
                Periodoactivoinstituto = 1,
                FechaInicial = new DateOnly(2026, 10, 1)
            });

            var roleCoordAcad = new dosier_domain.Identity.Entities.Role
            {
                IdRol = 50,
                CodigoRol = "dosier_coord_acad",
                Nombre = "Coordinador Académico",
                EsActivo = true
            };
            ctx.Roles.Add(roleCoordAcad);

            var userCoordAcad = new dosier_domain.Identity.Entities.User
            {
                IdUsuario = 500,
                Nombre = "Coord Acad Actual",
                IdSigafi = "1700000500",
                Activo = true,
                Administrador = false
            };
            ctx.Users.Add(userCoordAcad);
            ctx.UserRoles.Add(new dosier_domain.Identity.Entities.UserRole
            {
                IdUsuario = 500,
                IdRol = 50,
                Role = roleCoordAcad,
                EsActivo = true
            });

            ctx.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                Uuid = Guid.NewGuid().ToString(),
                IdSigafi = "1800000001",
                NombreCompleto = "RECTOR ISTPET",
                CargoCurricular = "RECTOR",
                IdPeriodo = "OCT2026",
                EsActivo = true,
                FechaDesignacion = new DateOnly(2026, 10, 1)
            });
            await ctx.SaveChangesAsync();

            var periodoResolver = new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
                ctx,
                Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance);
            var resolver = new AutoridadCurricularResolver(ctx, periodoResolver);

            var rector = await resolver.GetRectorAsync("OCT2026");
            Assert.NotNull(rector);
            Assert.Equal("RECTOR ISTPET", rector!.NombreCompleto);

            var gestion = new GestionCarreraService(ctx, periodoResolver: periodoResolver, autoridadResolver: resolver);

            // Coord. Académico NO puede designar VICERRECTOR ni RECTOR
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                gestion.DesignarAutoridadPeriodoAsync(new dosier_application.Curriculum.Dtos.DesignarAutoridadPeriodoRequest
                {
                    IdPeriodo = "OCT2026",
                    CargoCurricular = "VICERRECTOR",
                    IdSigafi = "1700000501",
                    NombreCompleto = "INTENTO VICERRECTOR"
                }, idUsuario: 500));

            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                gestion.DesignarAutoridadPeriodoAsync(new dosier_application.Curriculum.Dtos.DesignarAutoridadPeriodoRequest
                {
                    IdPeriodo = "OCT2026",
                    CargoCurricular = "RECTOR",
                    IdSigafi = "1700000502",
                    NombreCompleto = "INTENTO RECTOR"
                }, idUsuario: 500));

            // Coord. Académico SÍ puede designar COORD_ACADEMICO
            var okAcad = await gestion.DesignarAutoridadPeriodoAsync(new dosier_application.Curriculum.Dtos.DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = "OCT2026",
                CargoCurricular = "COORD_ACADEMICO",
                IdSigafi = "1700000503",
                NombreCompleto = "NUEVO COORD ACADEMICO"
            }, idUsuario: 500);
            Assert.Equal("COORD_ACADEMICO", okAcad.CargoCurricular);
            Assert.Equal("1700000503", okAcad.IdSigafi);
        }
    }
}
