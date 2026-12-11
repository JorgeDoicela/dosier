using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Xunit;
using dosier_infrastructure.Academico;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;

namespace dosier_tests.Academico;

public class CarreraInstitucionalResolverTests
{
    [Fact]
    public async Task GetCarrerasInstitucionales_FiltraInstituto_ResuelveCodigoOficial_Y_SeparaActivasDeInactivas()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        await using var ctx = new DosierContext(options);
        ctx.Carreras.AddRange(
            new Carrera { IdCarrera = 9, Carrera1 = "Desarrollo de Software", CodigoCases = "550613A01-P-1701", AliasCarrera = "SOF", EsInstituto = 1, Activa = true },
            new Carrera { IdCarrera = 19, Carrera1 = "Gastronomía", CodigoCases = null, AliasCarrera = "GAS", EsInstituto = 1, Activa = true },
            new Carrera { IdCarrera = 25, Carrera1 = "Carrera Cerrada", CodigoCases = "OLD-01", AliasCarrera = "OLD", EsInstituto = 1, Activa = false },
            new Carrera { IdCarrera = 90, Carrera1 = "Escuela de Conducción", CodigoCases = "COND", AliasCarrera = "COND", EsInstituto = 0, Activa = true }
        );
        await ctx.SaveChangesAsync();

        var resolver = new CarreraInstitucionalResolver(ctx);

        var soloActivas = await resolver.GetCarrerasInstitucionalesAsync(incluirInactivas: false);
        Assert.Equal(2, soloActivas.Count);
        Assert.DoesNotContain(soloActivas, c => c.IdCarrera == 25 || c.IdCarrera == 90);

        var soft = soloActivas.First(c => c.IdCarrera == 9);
        Assert.Equal("550613A01-P-1701", soft.CodigoOficial);

        var gas = soloActivas.First(c => c.IdCarrera == 19);
        Assert.Equal("GAS", gas.CodigoOficial);

        var todas = await resolver.GetCarrerasInstitucionalesAsync(incluirInactivas: true);
        Assert.Equal(3, todas.Count);
        Assert.Contains(todas, c => c.IdCarrera == 25 && !c.Activa);
    }

    [Fact]
    public async Task InvalidateCache_TrasCambiarEstadoEnGestionCarrera_RefrescaCatalogoSsot()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        await using var ctx = new DosierContext(options);
        ctx.Carreras.Add(new Carrera
        {
            IdCarrera = 9,
            Carrera1 = "Desarrollo de Software",
            AliasCarrera = "SOF",
            EsInstituto = 1,
            Activa = true
        });
        await ctx.SaveChangesAsync();

        using var memoryCache = new MemoryCache(new MemoryCacheOptions());
        var resolver = new CarreraInstitucionalResolver(ctx, memoryCache);

        // 1. Calentar caché
        var antes = await resolver.GetCarrerasInstitucionalesAsync(incluirInactivas: false);
        Assert.Single(antes);

        // 2. Desactivar carrera vía GestionCarreraService (debe invalidar caché a través del resolver)
        var gestion = new GestionCarreraService(ctx, memoryCache, carreraResolver: resolver);
        await gestion.CambiarEstadoCarreraSigafiAsync(9, activa: false, idUsuario: 1);

        // 3. Sin esperar TTL, el resolver refleja la carrera desactivada
        var despues = await resolver.GetCarrerasInstitucionalesAsync(incluirInactivas: false);
        Assert.Empty(despues);
    }

    [Fact]
    public async Task CatalogsService_GetMiCarrera_ExcluyeCarrerasDeConduccionViaSsot()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        await using var ctx = new DosierContext(options);
        ctx.Carreras.AddRange(
            new Carrera { IdCarrera = 9, Carrera1 = "Desarrollo de Software", AliasCarrera = "SOF", EsInstituto = 1, Activa = true },
            new Carrera { IdCarrera = 90, Carrera1 = "Escuela de Conducción", AliasCarrera = "COND", EsInstituto = 0, Activa = true }
        );
        ctx.Users.Add(new dosier_domain.Identity.Entities.User
        {
            IdUsuario = 15,
            IdSigafi = "1701234567",
            Nombre = "DOCENTE MIXTO",
            TablaSigafi = "profesor",
            Activo = true
        });
        ctx.ProfesoresCarrerasPeriodos.AddRange(
            new ProfesoresCarrerasPeriodo { IdProfesor = "1701234567", IdCarrera = 9, IdPeriodo = "OCT2026", EsActivo = 1 },
            new ProfesoresCarrerasPeriodo { IdProfesor = "1701234567", IdCarrera = 90, IdPeriodo = "OCT2026", EsActivo = 1 }
        );
        await ctx.SaveChangesAsync();

        var periodoResolver = new PeriodoInstitucionalResolver(
            ctx,
            Microsoft.Extensions.Logging.Abstractions.NullLogger<PeriodoInstitucionalResolver>.Instance);
        var carreraResolver = new CarreraInstitucionalResolver(ctx);
        var catalogs = new dosier_infrastructure.Common.CatalogsService(
            ctx,
            periodoResolver,
            carreraResolver: carreraResolver);

        var misCarreras = await catalogs.GetMiCarreraAsync("1701234567");
        Assert.Single(misCarreras);
        Assert.Equal(9, misCarreras[0].IdCarrera);
    }
}
