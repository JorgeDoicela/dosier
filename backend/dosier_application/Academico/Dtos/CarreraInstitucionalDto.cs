namespace dosier_application.Academico.Dtos;

/// <summary>
/// Representación canónica e inmutable de una carrera institucional del ISTPET (esInstituto = 1 en SIGAFI).
/// </summary>
public sealed record CarreraInstitucionalDto
{
    public int IdCarrera { get; init; }
    public string Nombre { get; init; } = string.Empty;
    public string? CodigoCases { get; init; }
    public string? AliasCarrera { get; init; }
    public string CodigoOficial { get; init; } = string.Empty;
    public string? DirectorCarrera { get; init; }
    public bool Activa { get; init; } = true;
}
