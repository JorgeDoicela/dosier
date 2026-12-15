using dosier_domain.Common.MultiSystem;

namespace Dosier.Domain.Common.Documents;

/// <summary>
/// Registro inmutable de transición de estado de workflow para cualquier instancia documental.
/// </summary>
public class DocDocumentoTrazabilidad : ISystemScopedEntity
{
    public int IdTrazabilidad { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public string InstanceUuid { get; set; } = string.Empty;
    public string? EstadoAnterior { get; set; }
    public string EstadoNuevo { get; set; } = string.Empty;
    public string? EtapaWorkflow { get; set; }
    public string? Motivo { get; set; }
    public int? IdUsuario { get; set; }
    public string? RolUsuario { get; set; }
    public string? HashIntegridadSha256 { get; set; }
    public DateTime FechaTransicion { get; set; } = DateTime.UtcNow;
}
