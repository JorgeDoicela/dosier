using System.Text.Json;
using System.Text.RegularExpressions;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;

namespace Dosier.Infrastructure.Common.Documents.Validators;

/// <summary>
/// Validador normativo del Formato Plan Analítico 2026 (ISTPET).
/// Verifica completitud estructural antes de pasar a revisión:
/// Objetivo General, Resultados de Aprendizaje con nivel (Inicial/Medio/Alto),
/// Matriz de 19 Semanas con unidades/temas, Adaptación Curricular y Recursos Didácticos.
/// </summary>
public partial class PlanAnaliticoValidator : IDocumentValidator
{
    private static readonly HashSet<string> ValidLevels = new(StringComparer.OrdinalIgnoreCase)
    {
        "Inicial", "Medio", "Alto"
    };

    [GeneratedRegex("<[^>]+>", RegexOptions.None, matchTimeoutMilliseconds: 2000)]
    private static partial Regex HtmlTagRegex();

    public string TemplateCode => "PLAN_ANALITICO";

    public Task<DocumentValidationResult> ValidateAsync(
        DocumentInstance instance,
        CancellationToken cancellationToken = default)
    {
        var errors = new List<string>();
        int rdasCount = 0;
        int unidadesCount = 0;
        int temasCount = 0;
        decimal totalHoras = 0;
        string adaptacion = "no_aplica";

        if (string.IsNullOrWhiteSpace(instance.DataSnapshotJson))
        {
            errors.Add("El Plan Analítico no contiene datos guardados.");
            return Task.FromResult(new DocumentValidationResult(false, errors, BuildMetrics(0, 0, 0, 0, adaptacion)));
        }

        try
        {
            using var doc = JsonDocument.Parse(instance.DataSnapshotJson);
            var root = doc.RootElement;

            var objetivo = StripHtml(ReadString(root, "ObjetivoGeneral", "objetivo_general"));
            if (string.IsNullOrWhiteSpace(objetivo))
            {
                errors.Add("Sección 2 (Objetivo General): debe redactar el objetivo general de la asignatura.");
            }

            if (TryGetArray(root, out var rdas, "ResultadosAprendizaje", "resultados_aprendizaje"))
            {
                foreach (var item in rdas.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.Object) continue;
                    var desc = StripHtml(ReadString(item, "description", "descripcion"));
                    var level = ReadString(item, "level", "nivel");
                    if (!string.IsNullOrWhiteSpace(desc))
                    {
                        rdasCount++;
                        if (!string.IsNullOrWhiteSpace(level) && !ValidLevels.Contains(level))
                        {
                            errors.Add($"Sección 3 (Resultados de Aprendizaje): nivel '{level}' inválido (use Inicial, Medio o Alto).");
                        }
                    }
                }
            }

            if (rdasCount == 0)
            {
                errors.Add("Sección 3 (Resultados de Aprendizaje): registre al menos un resultado de aprendizaje.");
            }

            if (TryGetArray(root, out var unidades, "Unidades", "unidades"))
            {
                foreach (var unit in unidades.EnumerateArray())
                {
                    if (unit.ValueKind != JsonValueKind.Object) continue;
                    unidadesCount++;
                    if (TryGetArray(unit, out var rows, "rows", "filas"))
                    {
                        foreach (var row in rows.EnumerateArray())
                        {
                            if (row.ValueKind != JsonValueKind.Object) continue;
                            var tema = ReadString(row, "tema");
                            if (!string.IsNullOrWhiteSpace(tema))
                            {
                                temasCount++;
                            }
                        }
                    }
                }
            }

            if (unidadesCount == 0 || temasCount == 0)
            {
                errors.Add("Sección 4 (Matriz de 19 Semanas): registre al menos una unidad con temas planificados.");
            }

            var rawAdaptacion = ReadString(root, "AdaptacionCurricular", "adaptacion_curricular");
            if (!string.IsNullOrWhiteSpace(rawAdaptacion))
            {
                adaptacion = rawAdaptacion.Trim().ToLowerInvariant();
            }

            var recursos = StripHtml(ReadString(root, "RecursosDidacticos", "recursos_didacticos"));
            if (string.IsNullOrWhiteSpace(recursos))
            {
                errors.Add("Sección 5 (Recursos Didácticos): detalle los recursos didácticos e informatización del aprendizaje.");
            }

            totalHoras = ReadDecimal(root, "TotalHoras", "total_horas");
        }
        catch (JsonException)
        {
            errors.Add("El contenido JSON del Plan Analítico presenta un formato inválido.");
        }

        var metrics = BuildMetrics(rdasCount, unidadesCount, temasCount, totalHoras, adaptacion);
        return Task.FromResult(
            errors.Count == 0
                ? DocumentValidationResult.Ok(metrics)
                : new DocumentValidationResult(false, errors, metrics));
    }

    private static Dictionary<string, object?> BuildMetrics(
        int rdasCount,
        int unidadesCount,
        int temasCount,
        decimal totalHoras,
        string adaptacion) => new()
    {
        ["rdas_count"] = rdasCount,
        ["unidades_count"] = unidadesCount,
        ["temas_count"] = temasCount,
        ["total_horas"] = totalHoras,
        ["adaptacion_curricular"] = adaptacion
    };

    private static string ReadString(JsonElement root, params string[] keys)
    {
        if (root.ValueKind != JsonValueKind.Object) return string.Empty;
        foreach (var key in keys)
        {
            if (root.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.String)
                return prop.GetString()?.Trim() ?? string.Empty;
        }
        return string.Empty;
    }

    private static decimal ReadDecimal(JsonElement root, params string[] keys)
    {
        if (root.ValueKind != JsonValueKind.Object) return 0;
        foreach (var key in keys)
        {
            if (!root.TryGetProperty(key, out var prop)) continue;
            if (prop.ValueKind == JsonValueKind.Number && prop.TryGetDecimal(out var n)) return n;
            if (prop.ValueKind == JsonValueKind.String &&
                decimal.TryParse(prop.GetString(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var parsed))
                return parsed;
        }
        return 0;
    }

    private static bool TryGetArray(JsonElement root, out JsonElement array, params string[] keys)
    {
        if (root.ValueKind == JsonValueKind.Object)
        {
            foreach (var key in keys)
            {
                if (root.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.Array)
                {
                    array = prop;
                    return true;
                }
            }
        }
        array = default;
        return false;
    }

    private static string StripHtml(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        return HtmlTagRegex().Replace(raw, " ").Replace("&nbsp;", " ").Trim();
    }
}
