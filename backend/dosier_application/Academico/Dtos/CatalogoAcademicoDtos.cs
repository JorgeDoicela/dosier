namespace dosier_application.Academico.Dtos;

/// <summary>
/// Representación canónica e inmutable de una modalidad de estudio en SIGAFI.
/// </summary>
public sealed record ModalidadAcademicaDto
{
    public int IdModalidad { get; init; }
    public string Nombre { get; init; } = string.Empty;
    public string? Sufijo { get; init; }
    public bool Activa { get; init; } = true;
}

/// <summary>
/// Representación canónica e inmutable de un tipo de asignatura / Unidad de Organización Curricular (CACES/RRA).
/// </summary>
public sealed record TipoAsignaturaAcademicoDto
{
    public int IdTipoAsignatura { get; init; }
    public string Nombre { get; init; } = string.Empty;
    public string UnidadOrganizacionNormalizada { get; init; } = string.Empty;
    public bool Activa { get; init; } = true;
}
