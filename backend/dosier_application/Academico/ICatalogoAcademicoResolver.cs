using dosier_application.Academico.Dtos;

namespace dosier_application.Academico;

/// <summary>
/// Fuente Única de Verdad (SSOT) para los catálogos académicos institucionales de SIGAFI:
/// Carreras (esInstituto = 1), Modalidades de estudio y Tipos de Asignatura (Unidades de Organización Curricular).
/// </summary>
public interface ICatalogoAcademicoResolver : ICarreraInstitucionalResolver
{
    Task<List<ModalidadAcademicaDto>> GetModalidadesAsync(
        bool incluirInactivas = false,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, ModalidadAcademicaDto>> GetModalidadesMapAsync(
        bool incluirInactivas = true,
        CancellationToken cancellationToken = default);

    Task<List<TipoAsignaturaAcademicoDto>> GetTiposAsignaturaAsync(
        bool incluirInactivas = false,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, TipoAsignaturaAcademicoDto>> GetTiposAsignaturaMapAsync(
        bool incluirInactivas = true,
        CancellationToken cancellationToken = default);

    void InvalidateCarrerasCache();
    void InvalidateModalidadesCache();
    void InvalidateTiposAsignaturaCache();
}
