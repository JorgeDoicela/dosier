using dosier_application.Academico.Dtos;

namespace dosier_application.Academico;

/// <summary>
/// Fuente Única de Verdad (SSOT) para el catálogo de carreras institucionales del ISTPET.
/// Centraliza:
/// 1. Filtro obligatorio de carreras del instituto (esInstituto = 1 en SIGAFI).
/// 2. Resolución canónica de código oficial (CodigoCases con fallback a AliasCarrera).
/// 3. Caché en memoria compartida con invalidación controlada ante mutaciones de Gestión de Carrera.
/// </summary>
public interface ICarreraInstitucionalResolver
{
    Task<List<CarreraInstitucionalDto>> GetCarrerasInstitucionalesAsync(
        bool incluirInactivas = false,
        CancellationToken cancellationToken = default);

    Task<CarreraInstitucionalDto?> GetCarreraByIdAsync(
        int idCarrera,
        CancellationToken cancellationToken = default);

    Task<Dictionary<int, CarreraInstitucionalDto>> GetCarrerasMapAsync(
        bool incluirInactivas = true,
        CancellationToken cancellationToken = default);

    void InvalidateCache();
}
