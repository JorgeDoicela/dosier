using System;
using dosier_domain.Common.MultiSystem;

namespace dosier_infrastructure.data.models;

/// <summary>
/// [SISTEMA] Reportes de incidencias, errores y sugerencias de los usuarios institucionales
/// Mapea la tabla doc_feedback_reportes
/// </summary>
public partial class DocFeedbackReporte : ISystemScopedEntity
{
    public int IdFeedback { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public string Uuid { get; set; } = Guid.NewGuid().ToString();
    public int? IdUsuario { get; set; }
    public string? Cedula { get; set; }
    public string NombreUsuario { get; set; } = null!;
    public string RolUsuario { get; set; } = null!;
    public string Tipo { get; set; } = "SUGERENCIA"; // SUGERENCIA | ERROR | DUDA
    public string Titulo { get; set; } = null!;
    public string Descripcion { get; set; } = null!;
    public string? RutaOrigen { get; set; }
    public string? ArchivosAdjuntosJson { get; set; }
    public string? ConversacionJson { get; set; }
    public string Estado { get; set; } = "PENDIENTE"; // PENDIENTE | EN_REVISION | ATENDIDO | DESCARTADO
    public string? ObservacionAdmin { get; set; }
    public DateTime FechaCreacion { get; set; } = DateTime.Now;
    public DateTime? FechaActualizacion { get; set; }
}
