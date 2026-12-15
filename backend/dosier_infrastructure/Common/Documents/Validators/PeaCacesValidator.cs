using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using dosier_infrastructure.data.models;

namespace Dosier.Infrastructure.Common.Documents.Validators;

/// <summary>
/// Validador normativo CACES / RRA Art. 21 para instancias PEA_OFICIAL.
/// Verifica la ecuación horaria (CD + APE + TA == TotalHorasAsignatura)
/// y extrae métricas estructuradas para analíticas.
/// </summary>
public class PeaCacesValidator : IDocumentValidator
{
    private readonly DosierContext _db;

    public PeaCacesValidator(DosierContext db)
    {
        _db = db;
    }

    public string TemplateCode => "PEA_OFICIAL";

    public async Task<DocumentValidationResult> ValidateAsync(
        DocumentInstance instance,
        CancellationToken cancellationToken = default)
    {
        decimal horasCd = 0;
        decimal horasApe = 0;
        decimal horasTa = 0;
        decimal totalHoras = 0;
        int unidadesCount = 0;
        int practicasCount = 0;

        bool parsedFromSnapshot = false;
        if (!string.IsNullOrWhiteSpace(instance.DataSnapshotJson))
        {
            try
            {
                using var doc = JsonDocument.Parse(instance.DataSnapshotJson);
                var root = doc.RootElement;
                horasCd = ReadDecimal(root, "HorasContactoDocente", "horas_contacto_docente", "horasContactoDocente");
                horasApe = ReadDecimal(root, "HorasPracticoExperimental", "horas_practico_experimental", "horasPracticoExperimental");
                horasTa = ReadDecimal(root, "HorasAutonomo", "horas_autonomo", "horasAutonomo");
                totalHoras = ReadDecimal(root, "TotalHorasAsignatura", "total_horas_asignatura", "totalHorasAsignatura");
                unidadesCount = ReadArrayCount(root, "Unidades", "contenidos_unidades", "unidades");
                practicasCount = ReadArrayCount(root, "ActividadesPracticas", "actividades_practicas");
                parsedFromSnapshot = totalHoras > 0 || (horasCd + horasApe + horasTa) > 0;
            }
            catch
            {
                parsedFromSnapshot = false;
            }
        }

        if (!parsedFromSnapshot)
        {
            var pea = await _db.DocPeas
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.Uuid == instance.EntityUuid, cancellationToken);

            if (pea != null)
            {
                horasCd = pea.HorasContactoDocente;
                horasApe = pea.HorasPracticoExperimental;
                horasTa = pea.HorasAutonomo;
                totalHoras = pea.TotalHorasAsignatura;
            }
        }

        var errors = new List<string>();
        decimal sumaComponentes = horasCd + horasApe + horasTa;
        if (totalHoras > 0 && sumaComponentes != totalHoras)
        {
            errors.Add(
                $"Desfase horario RRA Art. 21: la suma de componentes (CD={horasCd} + APE={horasApe} + TA={horasTa} = {sumaComponentes}h) " +
                $"no coincide con el total oficial de la asignatura ({totalHoras}h).");
        }

        var metrics = new Dictionary<string, object?>
        {
            ["horas_cd"] = horasCd,
            ["horas_ape"] = horasApe,
            ["horas_ta"] = horasTa,
            ["total_horas"] = totalHoras,
            ["unidades_count"] = unidadesCount,
            ["practicas_count"] = practicasCount
        };

        return errors.Count == 0
            ? DocumentValidationResult.Ok(metrics)
            : new DocumentValidationResult(false, errors, metrics);
    }

    private static decimal ReadDecimal(JsonElement root, params string[] keys)
    {
        if (root.ValueKind != JsonValueKind.Object) return 0;
        foreach (var key in keys)
        {
            if (!root.TryGetProperty(key, out var prop)) continue;
            if (prop.ValueKind == JsonValueKind.Number && prop.TryGetDecimal(out var n)) return n;
            if (prop.ValueKind == JsonValueKind.String && decimal.TryParse(prop.GetString(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var parsed)) return parsed;
        }
        return 0;
    }

    private static int ReadArrayCount(JsonElement root, params string[] keys)
    {
        if (root.ValueKind != JsonValueKind.Object) return 0;
        foreach (var key in keys)
        {
            if (root.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.Array)
                return prop.GetArrayLength();
        }
        return 0;
    }
}
