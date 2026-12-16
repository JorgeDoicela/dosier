using System.Text.Json;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents.Validators;
using Xunit;

namespace dosier_tests.Documents;

public class PlanAnaliticoValidatorTests
{
    [Fact]
    public async Task ValidateAsync_RetornaErrores_CuandoFaltanSeccionesObligatorias()
    {
        var validator = new PlanAnaliticoValidator();
        var instance = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-1", "10");

        var result = await validator.ValidateAsync(instance);

        Assert.False(result.IsValid);
        Assert.NotEmpty(result.Errors);
    }

    [Fact]
    public async Task ValidateAsync_RetornaValidoYMetricas_CuandoPlanAnaliticoEstaCompleto()
    {
        var validator = new PlanAnaliticoValidator();
        var instance = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-2", "10");
        instance.UpdateDataSnapshot(JsonSerializer.Serialize(new
        {
            ObjetivoGeneral = "<p>Desarrollar aplicaciones empresariales con arquitectura limpia.</p>",
            ResultadosAprendizaje = new[]
            {
                new { id = "RA1", description = "Diseña modelos relacionales normalizados.", level = "Medio" },
                new { id = "RA2", description = "Implementa APIs seguras con pruebas unitarias.", level = "Alto" }
            },
            TotalHoras = 160,
            Unidades = new[]
            {
                new
                {
                    unitTitle = "UNIDAD 1.",
                    rows = new[]
                    {
                        new { tema = "Tema 1: Fundamentos", semana = "1" },
                        new { tema = "Evaluación Primer Parcial", semana = "9" }
                    }
                }
            },
            AdaptacionCurricular = "no_aplica",
            RecursosDidacticos = "<p>Entorno virtual Moodle, laboratorios de cómputo y Git.</p>"
        }));

        var result = await validator.ValidateAsync(instance);

        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
        Assert.NotNull(result.Metrics);
        Assert.Equal(2, result.Metrics!["rdas_count"]);
        Assert.Equal(1, result.Metrics["unidades_count"]);
        Assert.Equal(2, result.Metrics["temas_count"]);
        Assert.Equal(160m, result.Metrics["total_horas"]);
        Assert.Equal("no_aplica", result.Metrics["adaptacion_curricular"]);
    }

    [Fact]
    public async Task ValidateAsync_RechazaNivelRdaInvalido()
    {
        var validator = new PlanAnaliticoValidator();
        var instance = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-3", "10");
        instance.UpdateDataSnapshot(JsonSerializer.Serialize(new
        {
            ObjetivoGeneral = "Objetivo válido",
            ResultadosAprendizaje = new[]
            {
                new { id = "RA1", description = "Resultado 1", level = "Experto" }
            },
            Unidades = new[]
            {
                new { unitTitle = "UNIDAD 1.", rows = new[] { new { tema = "Tema 1" } } }
            },
            RecursosDidacticos = "Recursos válidos"
        }));

        var result = await validator.ValidateAsync(instance);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.Contains("Experto"));
    }
}
