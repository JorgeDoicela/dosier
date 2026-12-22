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
        decimal sumUnidadesCd = 0;
        decimal sumUnidadesApe = 0;
        decimal sumUnidadesTa = 0;
        decimal sumUnidadesTotal = 0;
        var unidadesErrors = new List<string>();
        bool tieneSnapshotJson = false;

        bool parsedFromSnapshot = false;
        if (!string.IsNullOrWhiteSpace(instance.DataSnapshotJson))
        {
            try
            {
                using var doc = JsonDocument.Parse(instance.DataSnapshotJson);
                var root = doc.RootElement;
                tieneSnapshotJson = root.ValueKind == JsonValueKind.Object;
                horasCd = ReadDecimal(root, "HorasContactoDocente", "horas_contacto_docente", "horasContactoDocente");
                horasApe = ReadDecimal(root, "HorasPracticoExperimental", "horas_practico_experimental", "horasPracticoExperimental");
                horasTa = ReadDecimal(root, "HorasAutonomo", "horas_autonomo", "horasAutonomo");
                totalHoras = ReadDecimal(root, "TotalHorasAsignatura", "total_horas_asignatura", "totalHorasAsignatura");
                practicasCount = ReadArrayCount(root, "ActividadesPracticas", "actividades_practicas");
                parsedFromSnapshot = totalHoras > 0 || (horasCd + horasApe + horasTa) > 0;

                if (TryGetArray(root, out var unidadesArr, "Unidades", "contenidos_unidades", "unidades"))
                {
                    unidadesCount = unidadesArr.GetArrayLength();
                    int idx = 1;
                    foreach (var u in unidadesArr.EnumerateArray())
                    {
                        if (u.ValueKind != JsonValueKind.Object)
                        {
                            idx++;
                            continue;
                        }

                        var titulo = ReadString(u, "titulo", "Titulo", "NombreUnidad", "nombre_unidad", "nombreUnidad", "0");
                        var contenidos = ReadString(u, "contenidos", "Contenidos", "1");
                        bool tieneTemas = TryGetArray(u, out var temasArr, "Temas", "temas") &&
                            temasArr.EnumerateArray().Any(tm =>
                                tm.ValueKind == JsonValueKind.Object && (
                                    !string.IsNullOrWhiteSpace(ReadString(tm, "tituloTema", "TituloTema", "titulo_tema", "titulo", "nombre")) ||
                                    !string.IsNullOrWhiteSpace(ReadString(tm, "descripcionSubtemas", "DescripcionSubtemas", "descripcion_subtemas", "descripcion"))
                                ));

                        if (string.IsNullOrWhiteSpace(titulo))
                        {
                            unidadesErrors.Add($"La Unidad {idx} debe tener un título descriptivo.");
                        }

                        if (string.IsNullOrWhiteSpace(contenidos) && !tieneTemas)
                        {
                            unidadesErrors.Add($"La Unidad {idx} debe incluir al menos un tema o contenido temático.");
                        }

                        decimal uCd = ReadDecimal(u, "horasCD", "HorasCD", "horasDocencia", "horas_docencia", "2");
                        decimal uApe = ReadDecimal(u, "horasAPE", "HorasAPE", "horasPracticoExp", "horas_practica", "3");
                        decimal uTa = ReadDecimal(u, "horasTA", "HorasTA", "horasAutonomo", "horas_autonomo", "4");

                        sumUnidadesCd += uCd;
                        sumUnidadesApe += uApe;
                        sumUnidadesTa += uTa;
                        sumUnidadesTotal += (uCd + uApe + uTa);
                        idx++;
                    }
                }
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

                if (unidadesCount == 0 && !string.IsNullOrWhiteSpace(pea.ContenidoEstructuradoJson))
                {
                    var contenido = pea.ObtenerContenidoEstructurado();
                    var unidadesList = contenido?.Unidades ?? new List<dosier_domain.Curriculum.Entities.DocPeaUnidad>();
                    unidadesCount = unidadesList.Count;
                    int idx = 1;
                    foreach (var u in unidadesList)
                    {
                        if (string.IsNullOrWhiteSpace(u.NombreUnidad))
                            unidadesErrors.Add($"La Unidad {idx} debe tener un título descriptivo.");
                        bool tieneContenido = u.Temas != null && u.Temas.Any(t =>
                            !string.IsNullOrWhiteSpace(t.TituloTema) || !string.IsNullOrWhiteSpace(t.DescripcionSubtemas));
                        if (!tieneContenido)
                            unidadesErrors.Add($"La Unidad {idx} debe incluir al menos un tema o contenido temático.");

                        sumUnidadesCd += u.HorasDocencia;
                        sumUnidadesApe += u.HorasPracticoExp;
                        sumUnidadesTa += u.HorasAutonomo;
                        sumUnidadesTotal += (u.HorasDocencia + u.HorasPracticoExp + u.HorasAutonomo);
                        idx++;
                    }
                }
            }
        }

        var errors = new List<string>();
        decimal sumaComponentes = horasCd + horasApe + horasTa;
        if (totalHoras > 0 && Math.Abs(sumaComponentes - totalHoras) > 0.05m)
        {
            errors.Add(
                $"Desfase horario RRA Art. 21: la suma de componentes (CD={horasCd} + APE={horasApe} + TA={horasTa} = {sumaComponentes}h) " +
                $"no coincide con el total oficial de la asignatura ({totalHoras}h).");
        }

        if (tieneSnapshotJson && unidadesCount == 0)
        {
            errors.Add("El PEA debe registrar al menos una unidad temática en la Sección de Contenidos.");
        }

        errors.AddRange(unidadesErrors);

        if (unidadesCount > 0 && totalHoras > 0)
        {
            if (Math.Abs(sumUnidadesCd - horasCd) > 0.05m)
            {
                errors.Add($"Desfase en unidades (CD): la suma de Contacto Docente en unidades ({sumUnidadesCd}h) no coincide con la Sección 1 ({horasCd}h).");
            }
            if (Math.Abs(sumUnidadesApe - horasApe) > 0.05m)
            {
                errors.Add($"Desfase en unidades (APE): la suma de Práctico-Experimental en unidades ({sumUnidadesApe}h) no coincide con la Sección 1 ({horasApe}h).");
            }
            if (Math.Abs(sumUnidadesTa - horasTa) > 0.05m)
            {
                errors.Add($"Desfase en unidades (TA): la suma de Aprendizaje Autónomo en unidades ({sumUnidadesTa}h) no coincide con la Sección 1 ({horasTa}h).");
            }
            if (Math.Abs(sumUnidadesTotal - totalHoras) > 0.05m)
            {
                errors.Add($"Desfase total en unidades: la suma horaria de todas las unidades ({sumUnidadesTotal}h) no coincide con el total de la asignatura ({totalHoras}h).");
            }
        }

        var metrics = new Dictionary<string, object?>
        {
            ["horas_cd"] = horasCd,
            ["horas_ape"] = horasApe,
            ["horas_ta"] = horasTa,
            ["total_horas"] = totalHoras,
            ["unidades_count"] = unidadesCount,
            ["unidades_horas_cd"] = sumUnidadesCd,
            ["unidades_horas_ape"] = sumUnidadesApe,
            ["unidades_horas_ta"] = sumUnidadesTa,
            ["unidades_horas_total"] = sumUnidadesTotal,
            ["practicas_count"] = practicasCount
        };

        return errors.Count == 0
            ? DocumentValidationResult.Ok(metrics)
            : new DocumentValidationResult(false, errors, metrics);
    }

    private static bool TryGetArray(JsonElement root, out JsonElement arrayElement, params string[] keys)
    {
        if (root.ValueKind == JsonValueKind.Object)
        {
            foreach (var key in keys)
            {
                if (root.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.Array)
                {
                    arrayElement = prop;
                    return true;
                }
            }
        }
        arrayElement = default;
        return false;
    }

    private static string ReadString(JsonElement root, params string[] keys)
    {
        if (root.ValueKind != JsonValueKind.Object) return string.Empty;
        foreach (var key in keys)
        {
            if (!root.TryGetProperty(key, out var prop)) continue;
            if (prop.ValueKind == JsonValueKind.String) return prop.GetString()?.Trim() ?? string.Empty;
            if (prop.ValueKind == JsonValueKind.Array)
            {
                var joined = string.Join("\n", prop.EnumerateArray().Select(e => e.ToString()).Where(s => !string.IsNullOrWhiteSpace(s)));
                if (!string.IsNullOrWhiteSpace(joined)) return joined.Trim();
            }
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
