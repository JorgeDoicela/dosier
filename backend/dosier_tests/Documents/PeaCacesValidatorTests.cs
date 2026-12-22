using System.Text.Json;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents.Validators;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace dosier_tests.Documents;

public class PeaCacesValidatorTests
{
    private static readonly string[] TemasUnidad1 = ["Tema 1", "Tema 2"];

    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"PeaCacesValidatorTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ValidateAsync_SnapshotValidoConUnidadesYTemas_RetornaOk()
    {
        await using var db = CreateContext();
        var sut = new PeaCacesValidator(db);
        Assert.Equal("PEA_OFICIAL", sut.TemplateCode);

        var snapshot = JsonSerializer.Serialize(new
        {
            HorasContactoDocente = 48,
            HorasPracticoExperimental = 32,
            HorasAutonomo = 64,
            TotalHorasAsignatura = 144,
            ActividadesPracticas = new[] { new { nombre = "Lab 1" } },
            Unidades = new object[]
            {
                new
                {
                    titulo = "Unidad 1: Fundamentos",
                    contenidos = TemasUnidad1,
                    horasCD = "24",
                    horasAPE = 16,
                    horasTA = 32
                },
                new
                {
                    titulo = "Unidad 2: Arquitectura",
                    temas = new[] { new { tituloTema = "Patrones", descripcionSubtemas = "Clean Architecture" } },
                    horasCD = 24,
                    horasAPE = 16,
                    horasTA = 32
                }
            }
        });

        var inst = DocumentInstance.Create("PEA_OFICIAL", 1, "pea-50601", "1700000601", dataSnapshotJson: snapshot);
        var result = await sut.ValidateAsync(inst);

        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
        Assert.Equal(2, result.Metrics!["unidades_count"]);
        Assert.Equal(1, result.Metrics["practicas_count"]);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ValidateAsync_SnapshotConDesfasesYUnidadesIncompletas_ReportaTodosLosErrores()
    {
        await using var db = CreateContext();
        var sut = new PeaCacesValidator(db);

        var snapshot = JsonSerializer.Serialize(new
        {
            horas_contacto_docente = 40,
            horas_practico_experimental = 20,
            horas_autonomo = 20,
            total_horas_asignatura = 100, // Desfase: 80 != 100
            Unidades = new object[]
            {
                "elemento-no-objeto",
                new { titulo = "", contenidos = "", horasCD = 10, horasAPE = 5, horasTA = 5 }
            }
        });

        var inst = DocumentInstance.Create("PEA_OFICIAL", 1, "pea-50602", "1700000601", dataSnapshotJson: snapshot);
        var result = await sut.ValidateAsync(inst);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.Contains("Desfase horario RRA Art. 21"));
        Assert.Contains(result.Errors, e => e.Contains("título descriptivo"));
        Assert.Contains(result.Errors, e => e.Contains("contenido temático"));
        Assert.Contains(result.Errors, e => e.Contains("Desfase en unidades (CD)"));
        Assert.Contains(result.Errors, e => e.Contains("Desfase en unidades (APE)"));
        Assert.Contains(result.Errors, e => e.Contains("Desfase en unidades (TA)"));
        Assert.Contains(result.Errors, e => e.Contains("Desfase total en unidades"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ValidateAsync_SnapshotSinUnidades_ReportaErrorFaltaUnidades()
    {
        await using var db = CreateContext();
        var sut = new PeaCacesValidator(db);

        var snapshot = JsonSerializer.Serialize(new
        {
            HorasContactoDocente = 30,
            HorasPracticoExperimental = 10,
            HorasAutonomo = 20,
            TotalHorasAsignatura = 60
        });
        var inst = DocumentInstance.Create("PEA_OFICIAL", 1, "pea-50603", "1700000601", dataSnapshotJson: snapshot);
        var result = await sut.ValidateAsync(inst);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.Contains("al menos una unidad temática"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ValidateAsync_SnapshotInvalido_FallbackADocPeaEnBaseDeDatos()
    {
        await using var db = CreateContext();
        var contenido = new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad>
            {
                new()
                {
                    NombreUnidad = "",
                    HorasDocencia = 20,
                    HorasPracticoExp = 10,
                    HorasAutonomo = 10,
                    Temas = new List<DocPeaTema>()
                }
            }
        };
        var pea = new DocPea
        {
            IdPea = 50604,
            Uuid = "pea-50604",
            HorasContactoDocente = 20,
            HorasPracticoExperimental = 10,
            HorasAutonomo = 10,
            TotalHorasAsignatura = 40,
            ContenidoEstructuradoJson = JsonSerializer.Serialize(contenido),
            Activo = true
        };
        db.DocPeas.Add(pea);
        await db.SaveChangesAsync();

        var sut = new PeaCacesValidator(db);
        var inst = DocumentInstance.Create("PEA_OFICIAL", 1, "pea-50604", "1700000601", dataSnapshotJson: "{json-invalido");
        var result = await sut.ValidateAsync(inst);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.Contains("título descriptivo"));
        Assert.Contains(result.Errors, e => e.Contains("contenido temático"));
    }
}
