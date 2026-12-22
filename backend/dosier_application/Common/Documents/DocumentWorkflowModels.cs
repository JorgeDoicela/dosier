using System.Text.Json.Serialization;

namespace Dosier.Application.Common.Documents;

public sealed class WorkflowConfigModel
{
    [JsonPropertyName("allowCollaboration")]
    public bool AllowCollaboration { get; set; } = true;

    [JsonPropertyName("steps")]
    public List<WorkflowStepDefinition> Steps { get; set; } = new();
}

public sealed class WorkflowStepDefinition
{
    [JsonPropertyName("order")]
    public int Order { get; set; }

    [JsonPropertyName("state")]
    public string State { get; set; } = string.Empty;

    [JsonPropertyName("role")]
    public string Role { get; set; } = string.Empty;

    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    [JsonPropertyName("canObserve")]
    public bool CanObserve { get; set; }

    [JsonPropertyName("finalizes")]
    public bool Finalizes { get; set; }
}

public sealed class SignaturePolicyModel
{
    [JsonPropertyName("layout")]
    public string Layout { get; set; } = "matrix_2";

    [JsonPropertyName("slots")]
    public List<SignatureSlotDefinition> Slots { get; set; } = new();
}

public sealed class SignatureSlotDefinition
{
    [JsonPropertyName("order")]
    public int Order { get; set; }

    [JsonPropertyName("key")]
    public string Key { get; set; } = string.Empty;

    [JsonPropertyName("role")]
    public string Role { get; set; } = string.Empty;

    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    [JsonPropertyName("required")]
    public bool Required { get; set; } = true;
}

public sealed record DocumentCapabilitiesDto(
    string InstanceUuid,
    string TemplateCode,
    string ScopeType,
    string WorkflowState,
    int EtapaActual,
    int TotalEtapas,
    string? RolRequeridoActual,
    string? SiguienteEstado,
    bool PuedeEditar,
    bool PuedeEnviarRevision,
    bool PuedeObservar,
    bool PuedeFirmar,
    string? RolFirmaActual,
    int FirmasCompletadas,
    int FirmasRequeridas,
    bool EsAprobado,
    string RolAcceso
);

public sealed record DocumentValidationResult(
    bool IsValid,
    IReadOnlyList<string> Errors,
    Dictionary<string, object?>? Metrics = null
)
{
    public static DocumentValidationResult Ok(Dictionary<string, object?>? metrics = null) =>
        new(true, Array.Empty<string>(), metrics);

    public static DocumentValidationResult Fail(params string[] errors) =>
        new(false, errors, null);
}

public sealed record TransitionWorkflowRequest(
    string EstadoDestino,
    string? Motivo = null
);

public sealed record TransitionWorkflowResult(
    bool Success,
    string? Error,
    string? EstadoAnterior,
    string? EstadoNuevo,
    bool EsAprobado,
    IReadOnlyList<string>? ValidationErrors = null
);

public sealed record DocumentObservacionDto(
    int IdObservacion,
    string Uuid,
    string InstanceUuid,
    string Seccion,
    string Descripcion,
    string Estado,
    int? IdUsuarioAutor,
    string? NombreAutor,
    string? RolAutor,
    string? RespuestaDocente,
    DateTime FechaCreacion,
    DateTime? FechaSubsanacion
);

public sealed record CreateObservacionRequest(
    string Seccion,
    string Descripcion
);

public sealed record SubsanarObservacionRequest(
    string RespuestaDocente
);

public sealed record DocumentTrazabilidadDto(
    int IdTrazabilidad,
    string InstanceUuid,
    string? EstadoAnterior,
    string EstadoNuevo,
    string? EtapaWorkflow,
    string? Motivo,
    int? IdUsuario,
    string? NombreUsuario,
    string? RolUsuario,
    string? HashIntegridadSha256,
    DateTime FechaTransicion
);

public sealed record DocumentColaboradorDto(
    int IdColaborador,
    string InstanceUuid,
    string IdSigafiDocente,
    string? NombreDocente,
    string RolColaboracion,
    string EstadoInvitacion,
    DateTime FechaInvitacion,
    DateTime? FechaRespuesta
);

public sealed record InviteColaboradorRequest(
    string IdSigafiDocente,
    string RolColaboracion = "COAUTOR"
);

public sealed record RespondColaboracionRequest(
    bool Aceptar
);

public sealed record DocumentColaboracionInvitacionDto(
    int IdColaborador,
    string InstanceUuid,
    string TemplateCode,
    string TemplateName,
    string? Title,
    int? IdExpediente,
    string? NombreAsignatura,
    string? NombreCarrera,
    string? IdPeriodo,
    string? NombrePropietario,
    string RolColaboracion,
    string EstadoInvitacion,
    DateTime FechaInvitacion,
    string? WorkflowState = null
);

public sealed record DocenteDirectorioItemDto(
    string IdSigafi,
    string NombreCompleto,
    string? Correo
);

public enum DocumentAccessRole
{
    SinAcceso = 0,
    Propietario = 1,
    Colaborador = 2,
    Revisor = 3,
    Lector = 4
}
