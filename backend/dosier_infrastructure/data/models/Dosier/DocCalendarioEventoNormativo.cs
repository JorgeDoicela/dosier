using System.Text.Json;
using dosier_domain.Common.MultiSystem;

namespace dosier_infrastructure.data.models;

public sealed record CalendarioDestinatarioJsonItem(
    int? IdCarrera = null,
    string? IdDocenteSigafi = null,
    DateOnly? FechaLimitePropia = null
);

public partial class DocCalendarioEventoNormativo : ISystemScopedEntity
{
    private static readonly JsonSerializerOptions DestinatariosJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    public int IdEvento { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public string Uuid { get; set; } = null!;
    public string Titulo { get; set; } = null!;
    public string? Descripcion { get; set; }
    public string TipoEvento { get; set; } = "Normativo";
    public DateOnly? FechaInicio { get; set; }
    public DateOnly? FechaFin { get; set; }
    public bool EsTodoElDia { get; set; } = true;
    public bool RecurrenciaAnual { get; set; } = false;
    public DateOnly? RecurrenciaHasta { get; set; }
    public string? RolesVisibles { get; set; }
    public int? IdCarrera { get; set; }
    public int? IdEventoPadre { get; set; }
    public string? IdPeriodo { get; set; }
    public string? CodigoPlantilla { get; set; }
    public string Alcance { get; set; } = "INSTITUTO";
    public string? DestinatariosJson { get; set; }
    public string? ModuloOrigen { get; set; }
    public string? UrlAccion { get; set; }
    public string? ColorHex { get; set; } = "#6B7280";
    public int? AlertaDias { get; set; } = 7;
    public bool Activo { get; set; } = true;
    public bool EsPrivado { get; set; } = true;
    public string Prioridad { get; set; } = "Media";
    public string Estado { get; set; } = "Pendiente";
    public int? CreadoPor { get; set; }
    public DateTime FechaRegistro { get; set; }
    public DateTime FechaModificacion { get; set; }

    public virtual DocCalendarioEventoNormativo? EventoPadre { get; set; }
    public virtual ICollection<DocCalendarioEventoNormativo> EventosHijos { get; set; } = new List<DocCalendarioEventoNormativo>();

    public IReadOnlyList<CalendarioDestinatarioJsonItem> ObtenerDestinatarios()
    {
        if (string.IsNullOrWhiteSpace(DestinatariosJson))
            return Array.Empty<CalendarioDestinatarioJsonItem>();

        try
        {
            return JsonSerializer.Deserialize<List<CalendarioDestinatarioJsonItem>>(DestinatariosJson, DestinatariosJsonOptions)
                ?? new List<CalendarioDestinatarioJsonItem>();
        }
        catch (JsonException)
        {
            return Array.Empty<CalendarioDestinatarioJsonItem>();
        }
    }

    public void EstablecerDestinatarios(IEnumerable<CalendarioDestinatarioJsonItem>? items)
    {
        var limpios = (items ?? Enumerable.Empty<CalendarioDestinatarioJsonItem>())
            .Where(d => d.IdCarrera.HasValue || !string.IsNullOrWhiteSpace(d.IdDocenteSigafi))
            .Select(d => new CalendarioDestinatarioJsonItem(
                d.IdCarrera,
                string.IsNullOrWhiteSpace(d.IdDocenteSigafi) ? null : d.IdDocenteSigafi.Trim(),
                d.FechaLimitePropia))
            .ToList();

        DestinatariosJson = limpios.Count > 0
            ? JsonSerializer.Serialize(limpios, DestinatariosJsonOptions)
            : null;
    }
}
