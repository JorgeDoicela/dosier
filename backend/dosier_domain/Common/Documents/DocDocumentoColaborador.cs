using dosier_domain.Common.MultiSystem;

namespace Dosier.Domain.Common.Documents;

/// <summary>
/// Control de acceso y co-redacción colegiada agnóstica por instancia documental.
/// </summary>
public class DocDocumentoColaborador : ISystemScopedEntity
{
    public int IdColaborador { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public string InstanceUuid { get; set; } = string.Empty;
    public string IdSigafiDocente { get; set; } = string.Empty;
    public string RolColaboracion { get; set; } = "COAUTOR";
    public string EstadoInvitacion { get; set; } = "Pendiente";
    public int? InvitadoPor { get; set; }
    public DateTime FechaInvitacion { get; set; } = DateTime.UtcNow;
    public DateTime? FechaRespuesta { get; set; }
}
