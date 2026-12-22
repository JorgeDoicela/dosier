namespace dosier_application.Calendario;

public record CalendarioCarreraDto(
    int IdCarrera,
    string Nombre
);

public record CalendarioPlantillaDto(
    string Codigo,
    string Nombre,
    string ScopeType
);

public record CalendarioDocenteDto(
    string IdSigafi,
    string Nombre,
    int IdCarrera
);

public record CalendarioDestinatarioDto(
    int? IdCarrera,
    string? NombreCarrera,
    string? IdDocenteSigafi,
    string? NombreDocente,
    DateOnly? FechaLimitePropia
);

public record CalendarioDestinatarioInputDto(
    int? IdCarrera = null,
    string? IdDocenteSigafi = null,
    DateOnly? FechaLimitePropia = null
);

public record CalendarioCatalogoDto(
    string? IdPeriodoActivo,
    string? NombrePeriodoActivo,
    IReadOnlyList<CalendarioPlantillaDto> Plantillas,
    IReadOnlyList<CalendarioCarreraDto> Carreras,
    IReadOnlyList<CalendarioDocenteDto> Docentes
);

public record CalendarioCumplimientoItemDto(
    string Clave,
    string Nombre,
    string Tipo,
    string? Subtitulo,
    string Estado,
    int TotalEsperado,
    int TotalEntregados,
    int TotalEnProgreso,
    int TotalPendientes,
    int TotalVencidos,
    DateOnly? FechaLimite
);

public record CalendarioCumplimientoDto(
    string UuidEvento,
    string Titulo,
    string? CodigoPlantilla,
    string? NombrePlantilla,
    DateOnly FechaLimite,
    bool EsVencido,
    int TotalEsperado,
    int TotalEntregados,
    int TotalEnProgreso,
    int TotalPendientes,
    int TotalVencidos,
    IReadOnlyList<CalendarioCumplimientoItemDto> Detalle
);

public record DesglosarEventoRequest(
    string? Titulo,
    string? Descripcion,
    DateOnly FechaInicio,
    DateOnly? FechaFin,
    int? IdCarrera,
    List<string>? DocentesSigafi,
    int? AlertaDias,
    string? ColorHex,
    string? Prioridad
);

public record CalendarioOperacionResult(
    bool Success,
    string? Uuid = null,
    bool Forbidden = false,
    bool NotFound = false,
    string? ErrorMessage = null
);

public record CalendarioEventoDto(
    string IdEventoCalendario,
    string Uuid,
    string Titulo,
    string? Descripcion,
    string CategoriaGlobal,
    string Subcategoria,
    DateOnly FechaInicio,
    DateOnly? FechaFin,
    bool EsTodoElDia,
    string? ColorHex,
    int? IdEntidadOrigen,
    string? UuidEntidadOrigen,
    string TipoEntidadOrigen,
    string? UrlAccion,
    string? RolesVisibles,
    bool EsPrivado,
    string Prioridad,
    string Estado,
    int? CreadoPor,
    int? AlertaDias,
    bool RecurrenciaAnual,
    int? IdCarrera = null,
    string? NombreCarrera = null,
    string? NombreDocente = null,
    bool PuedeGestionar = false,
    int? IdEventoPadre = null,
    string? UuidEventoPadre = null,
    string? TituloEventoPadre = null,
    DateOnly? FechaTechoPadre = null,
    string? IdPeriodo = null,
    string? CodigoPlantilla = null,
    string? NombrePlantilla = null,
    string Alcance = "INSTITUTO",
    IReadOnlyList<CalendarioDestinatarioDto>? Destinatarios = null,
    int CantidadDesgloses = 0
);

public record EventoNormativoDto(
    string? Uuid,
    string Titulo,
    string? Descripcion,
    string TipoEvento,
    DateOnly? FechaInicio,
    DateOnly? FechaFin,
    bool EsTodoElDia,
    bool RecurrenciaAnual,
    DateOnly? RecurrenciaHasta,
    string? RolesVisibles,
    string? ModuloOrigen,
    string? UrlAccion,
    string? ColorHex,
    int? AlertaDias,
    bool Activo,
    bool EsPrivado,
    string Prioridad,
    string Estado,
    int? IdCarrera = null,
    int? IdEventoPadre = null,
    string? IdPeriodo = null,
    string? CodigoPlantilla = null,
    string? Alcance = null,
    List<CalendarioDestinatarioInputDto>? Destinatarios = null
);

public interface ICalendarioService
{
    /// <summary>Obtiene las carreras del instituto accesibles para el usuario según su rol y asignación académica.</summary>
    Task<IEnumerable<CalendarioCarreraDto>> GetCarrerasUsuarioAsync(int idUsuario, string rolUsuario);

    /// <summary>Obtiene el catálogo de planificación (período activo, plantillas activas, carreras y docentes disponibles).</summary>
    Task<CalendarioCatalogoDto> GetCatalogoPlanificacionAsync(int idUsuario, string rolUsuario, int? idCarreraFiltro = null);

    /// <summary>Obtiene todos los eventos del rango indicado, filtrados por rol, carreras del usuario, filtro opcional de carrera y idUsuario.</summary>
    Task<IEnumerable<CalendarioEventoDto>> GetEventosAsync(DateOnly desde, DateOnly hasta, string rolUsuario, int idUsuario, int? idCarreraFiltro = null);

    // ── CRUD normativos y personales ──────────────────────────────────────────────
    Task<IEnumerable<EventoNormativoDto>> GetNormativosAsync();
    Task<string> CreateNormativoAsync(EventoNormativoDto dto, int idUsuarioAdmin);
    Task<bool> UpdateNormativoAsync(string uuid, EventoNormativoDto dto);
    Task<bool> DeleteNormativoAsync(string uuid);

    /// <summary>Crea un evento validando permisos de alcance, techo en cascada y destinatarios.</summary>
    Task<CalendarioOperacionResult> CreateEventoValidadoAsync(EventoNormativoDto dto, int idUsuario, string rolUsuario);

    /// <summary>Actualiza un evento validando permisos, techo en cascada y destinatarios.</summary>
    Task<CalendarioOperacionResult> UpdateEventoValidadoAsync(string uuid, EventoNormativoDto dto, int idUsuario, string rolUsuario = "");

    /// <summary>Desglosa un evento padre hacia toda una carrera o docentes específicos validando la fecha techo superior.</summary>
    Task<CalendarioOperacionResult> DesglosarEventoAsync(string uuidPadre, DesglosarEventoRequest request, int idUsuario, string rolUsuario);

    /// <summary>Calcula el avance real de cumplimiento documental cruzando el evento con PEA o instancias de plantillas.</summary>
    Task<CalendarioCumplimientoDto?> GetCumplimientoEventoAsync(string uuidEvento, int idUsuario, string rolUsuario);

    /// <summary>Crea un evento de usuario validando permisos de alcance (Gestión de Coordinación, Carrera, Instituto).</summary>
    Task<(string? Uuid, bool Forbidden)> CreateUsuarioEventoAsync(EventoNormativoDto dto, int idUsuario, string rolUsuario);

    /// <summary>Resuelve el IdUsuario interno a partir del IdSigafi o identificador de sesión.</summary>
    Task<int?> ResolveUserIdBySigafiAsync(string idSigafi);

    /// <summary>Actualiza un evento validando permisos del solicitante. Retorna null si no existe, false si no tiene permisos, true si se actualizó con éxito.</summary>
    Task<bool?> UpdateUsuarioEventoAsync(string uuid, EventoNormativoDto dto, int idUsuario, string rolUsuario = "");

    /// <summary>Elimina un evento validando permisos del solicitante. Retorna null si no existe, false si no tiene permisos, true si se eliminó con éxito.</summary>
    Task<bool?> DeleteUsuarioEventoAsync(string uuid, int idUsuario, string rolUsuario = "");

    /// <summary>Llamado por el job diario: envía alertas por email de eventos próximos.</summary>
    Task ProcesarAlertasDiariasAsync();
}
