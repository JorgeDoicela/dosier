using dosier_application.Academico.Dtos;
using dosier_application.Common.Dtos;

namespace dosier_application.Academico;

/// <summary>
/// Fuente Única de Verdad (SSOT) para la resolución de períodos académicos institucionales del ISTPET.
/// Centraliza la frontera de datos entre SIGAFI y DOSIER:
/// 1. Aislamiento absoluto de la Escuela de Conducción (esConduccion == 0 o null).
/// 2. Filtro estricto de carreras del instituto (carreras con esInstituto = 1).
/// 3. Invariante de Período Activo Único: exactamente UN período puede tener EsActivo = true (prioridad: periodoactivoinstituto == 1).
/// 4. Ordenamiento canónico institucional: período activo oficial primero, seguido de orden cronológico descendente.
/// </summary>
public interface IPeriodoInstitucionalResolver
{
    /// <summary>
    /// Límite canónico institucional de períodos académicos visibles en listados y selectores (los 3 más recientes).
    /// </summary>
    const int MaxPeriodosVisibles = 3;

    /// <summary>
    /// Resuelve el único período académico activo oficial del instituto ISTPET.
    /// </summary>
    Task<PeriodoAcademicoDto?> GetPeriodoActivoAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Resuelve el identificador de texto del período académico activo oficial (ej. "OCT2026").
    /// </summary>
    Task<string> GetIdPeriodoActivoAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Obtiene la lista oficial de períodos académicos del instituto ISTPET,
    /// asegurando que exactamente un período tenga EsActivo = true.
    /// Por defecto excluye períodos futuros pre-creados posteriores al período activo oficial.
    /// </summary>
    Task<List<PeriodoAcademicoDto>> GetPeriodosInstitucionalesAsync(int? limite = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Obtiene la lista oficial de períodos académicos del instituto ISTPET con control explícito
    /// sobre la inclusión de períodos futuros pre-creados (ej. administración/activación de períodos).
    /// </summary>
    Task<List<PeriodoAcademicoDto>> GetPeriodosInstitucionalesAsync(int? limite, bool incluirFuturos, CancellationToken cancellationToken = default);

    /// <summary>
    /// Obtiene un período académico institucional por su identificador desde la caché SSOT.
    /// </summary>
    Task<PeriodoAcademicoDto?> GetPeriodoByIdAsync(string? idPeriodo, CancellationToken cancellationToken = default);

    /// <summary>
    /// Resuelve el nombre descriptivo oficial (`Detalle`) de un período institucional desde la caché SSOT.
    /// Retorna null si el período no existe o no posee detalle registrado.
    /// </summary>
    Task<string?> GetNombrePeriodoAsync(string? idPeriodo, CancellationToken cancellationToken = default);

    /// <summary>
    /// Retorna un diccionario indexado por `IdPeriodo` (case-insensitive) con todos los períodos institucionales en caché.
    /// </summary>
    Task<IReadOnlyDictionary<string, PeriodoAcademicoDto>> GetPeriodosMapAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Verifica si el identificador corresponde a un período académico institucional válido (excluye Conducción).
    /// </summary>
    Task<bool> ExistePeriodoInstitucionalAsync(string? idPeriodo, CancellationToken cancellationToken = default);

    /// <summary>
    /// Obtiene la configuración persistida de visibilidad de períodos académicos desde `doc_config_general`.
    /// </summary>
    Task<PeriodosVisibilidadConfigDto> GetVisibilidadConfigAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Obtiene la lista oficial de períodos visibles en selectores operativos aplicando la configuración
    /// persistida en `doc_config_general` (límite máximo, inclusión de futuros y períodos deshabilitados).
    /// </summary>
    Task<List<PeriodoAcademicoDto>> GetPeriodosVisiblesOperativosAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Invalida la caché en memoria de períodos institucionales tras cualquier mutación administrativa.
    /// </summary>
    void InvalidateCache();
}

