using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Xunit;
using dosier_infrastructure.Academico;
using dosier_infrastructure.data.models;

namespace dosier_tests.Academico;

public class CatalogoAcademicoResolverTests
{
    [Fact]
    public async Task GetModalidades_Y_TiposAsignatura_PriorizaImpresion_NormalizaUnidadYCachea()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        await using var ctx = new DosierContext(options);
        ctx.Modalidades.AddRange(
            new Modalidad { IdModalidad = 1, Modalidad1 = "PRESENCIAL", ModalidadImpresion = "Presencial", Sufijo = "P" },
            new Modalidad { IdModalidad = 2, Modalidad1 = "EN LINEA", ModalidadImpresion = "En Línea", Sufijo = "L" }
        );
        ctx.TiposAsignatura.AddRange(
            new TipoAsignatura { IdTipoAsignatura = 1, TipoAsignatura1 = "BASICA", Activo = 1, NoDefinida = 0 },
            new TipoAsignatura { IdTipoAsignatura = 2, TipoAsignatura1 = "PROFESIONAL", Activo = 1, NoDefinida = 0 },
            new TipoAsignatura { IdTipoAsignatura = 3, TipoAsignatura1 = "NO DEFINIDA", Activo = 1, NoDefinida = 1 }
        );
        await ctx.SaveChangesAsync();

        using var memoryCache = new MemoryCache(new MemoryCacheOptions());
        var resolver = new CatalogoAcademicoResolver(ctx, memoryCache);

        var modActivas = await resolver.GetModalidadesAsync(incluirInactivas: false);
        Assert.Equal(2, modActivas.Count);
        Assert.Equal("Presencial", modActivas.First(m => m.IdModalidad == 1).Nombre);
        Assert.Equal("En Línea", modActivas.First(m => m.IdModalidad == 2).Nombre);

        var tiposActivos = await resolver.GetTiposAsignaturaAsync(incluirInactivas: false);
        Assert.Equal(2, tiposActivos.Count);
        Assert.Equal("Unidad Básica", tiposActivos.First(t => t.IdTipoAsignatura == 1).UnidadOrganizacionNormalizada);
        Assert.Equal("Unidad Profesional", tiposActivos.First(t => t.IdTipoAsignatura == 2).UnidadOrganizacionNormalizada);

        // Mutar BD directamente sin invalidar caché -> sigue leyendo de caché
        ctx.Modalidades.Add(new Modalidad { IdModalidad = 3, Modalidad1 = "HIBRIDA", ModalidadImpresion = "Híbrida" });
        await ctx.SaveChangesAsync();
        Assert.Equal(2, (await resolver.GetModalidadesAsync(incluirInactivas: false)).Count);

        // Invalidar caché global -> recarga inmediatamente desde BD
        resolver.InvalidateCache();
        Assert.Equal(3, (await resolver.GetModalidadesAsync(incluirInactivas: false)).Count);
    }
}
