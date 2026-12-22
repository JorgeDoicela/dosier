using System;
using System.Linq;
using System.Threading.Tasks;
using System.Collections.Generic;
using Xunit;
using Microsoft.EntityFrameworkCore;
using dosier_infrastructure.data.models;

namespace dosier_tests.Controllers;

/// <summary>
/// Tests unitarios para catalogos e indicadores del sistema.
/// Valida la consulta de catalogos institucionales:
///  - Catalogos de periodos academicos activos (Activo = true, Cerrado = false)
///  - Proyectos e indicadores por periodo
/// </summary>
public class CatalogsControllerTests
{
    private static DosierContext CreateInMemoryContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "Catalogos")]
    public async Task PeriodosAcademicos_SoloRetornaPeriodosActivos()
    {
        var dbName = nameof(PeriodosAcademicos_SoloRetornaPeriodosActivos);
        await using var context = CreateInMemoryContext(dbName);

        context.Periodos.AddRange(
            new Periodo { IdPeriodo = "2026-1", Detalle = "Mayo - Octubre 2026", Activo = true,  Cerrado = false },
            new Periodo { IdPeriodo = "2026-2", Detalle = "Noviembre - Abril 2026", Activo = true, Cerrado = false },
            new Periodo { IdPeriodo = "2024-1", Detalle = "2024-I Cerrado",          Activo = false, Cerrado = true }
        );
        await context.SaveChangesAsync();

        var periodosActivos = await context.Periodos
            .Where(p => p.Activo == true && p.Cerrado != true)
            .ToListAsync();

        Assert.Equal(2, periodosActivos.Count);
        Assert.All(periodosActivos, p => Assert.True(p.Activo));
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "Catalogos")]
    public async Task PeriodoAcademico_BúsquedaPorId_RetornaPeriodoCorrecto()
    {
        var dbName = nameof(PeriodoAcademico_BúsquedaPorId_RetornaPeriodoCorrecto);
        await using var context = CreateInMemoryContext(dbName);

        context.Periodos.Add(new Periodo { IdPeriodo = "2026-REGULAR", Detalle = "Periodo Ordinario", Activo = true });
        await context.SaveChangesAsync();

        var periodo = await context.Periodos.FirstOrDefaultAsync(p => p.IdPeriodo == "2026-REGULAR");
        Assert.NotNull(periodo);
        Assert.Equal("Periodo Ordinario", periodo!.Detalle);
    }

    [Theory]
    [InlineData(nameof(dosier_api.Controllers.CatalogsController.CreatePeriodo))]
    [InlineData(nameof(dosier_api.Controllers.CatalogsController.UpdatePeriodo))]
    [InlineData(nameof(dosier_api.Controllers.CatalogsController.TogglePeriodo))]
    [Trait("Category", "Unit")]
    [Trait("Feature", "Catalogos")]
    public void MutacionesPeriodo_RequierenRolAdministrador(string methodName)
    {
        var method = typeof(dosier_api.Controllers.CatalogsController).GetMethod(methodName);
        Assert.NotNull(method);

        var authorizeAttr = method!
            .GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), inherit: true)
            .OfType<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>()
            .FirstOrDefault();

        Assert.NotNull(authorizeAttr);
        Assert.Contains("dosier_admin", authorizeAttr!.Roles ?? string.Empty, StringComparison.OrdinalIgnoreCase);
    }
}
