using dosier_domain.Common.MultiSystem;

namespace dosier_infrastructure.data.models;

public partial class DocCalendarioAlertaEnviada : ISystemScopedEntity
{
    public int IdAlerta { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public string IdEventoCalendario { get; set; } = null!;
    public int IdUsuario { get; set; }
    public DateOnly FechaEvento { get; set; }
    public DateTime FechaEnvio { get; set; }
}
