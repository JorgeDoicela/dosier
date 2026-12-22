using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using dosier_application.Calendario;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using Dosier.Domain.Common.Documents;

namespace dosier_infrastructure.Calendario;

public partial class CalendarioService
{
    private static readonly HashSet<string> EstadosEntregados = new(StringComparer.OrdinalIgnoreCase)
    {
        "EnRevision", "Corregido", "RevisadoCoord", "RevisadoAcad", "Aprobado", "Publicado"
    };

    private static readonly HashSet<string> EstadosEnProgreso = new(StringComparer.OrdinalIgnoreCase)
    {
        "Borrador", "Observado"
    };

    // ─────────────────────────────────────────────────────────────────────────
    // CATÁLOGO DE PLANIFICACIÓN (Plantillas + Período Activo + Carreras + Docentes)
    // ─────────────────────────────────────────────────────────────────────────
    public async Task<CalendarioCatalogoDto> GetCatalogoPlanificacionAsync(int idUsuario, string rolUsuario, int? idCarreraFiltro = null)
    {
        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        var periodoActivo = await _periodoResolver.GetPeriodoActivoAsync();
        var idPeriodoActivo = periodoActivo?.IdPeriodo;
        if (string.IsNullOrWhiteSpace(idPeriodoActivo))
        {
            var idFallback = await _periodoResolver.GetIdPeriodoActivoAsync();
            idPeriodoActivo = string.IsNullOrWhiteSpace(idFallback) ? null : idFallback;
        }
        var nombrePeriodoActivo = !string.IsNullOrWhiteSpace(periodoActivo?.Detalle)
            ? periodoActivo!.Detalle
            : idPeriodoActivo;

        var plantillas = await _context.DocumentTemplates.AsNoTracking()
            .Where(t => t.IsActive)
            .OrderBy(t => t.Name)
            .Select(t => new CalendarioPlantillaDto(t.Code, t.Name, t.ScopeType))
            .ToListAsync();

        var todasInst = await GetCarrerasInstitucionalesAsync(incluirInactivas: true);
        var carreras = todasInst
            .Where(c => scope.CarreraIds.Contains(c.IdCarrera))
            .Select(c => new CalendarioCarreraDto(c.IdCarrera, c.Nombre))
            .OrderBy(c => c.Nombre)
            .ToList();

        var docentes = new List<CalendarioDocenteDto>();
        bool isAutoridadSuperior = scope.IsAdmin || scope.IsVicerrector || scope.IsCoordAcad;
        if (isAutoridadSuperior || scope.IsCoordCarrera)
        {
            var carrerasObjetivo = idCarreraFiltro.HasValue
                ? (scope.CarreraIds.Contains(idCarreraFiltro.Value) ? new HashSet<int> { idCarreraFiltro.Value } : new HashSet<int>())
                : (scope.IsCoordCarrera && !isAutoridadSuperior
                    ? scope.CarrerasCoordinadas.ToHashSet()
                    : scope.CarreraIds);

            if (carrerasObjetivo.Count > 0)
            {
                docentes = await ResolveDocentesPorCarrerasAsync(carrerasObjetivo, idPeriodoActivo);
            }
        }

        return new CalendarioCatalogoDto(
            idPeriodoActivo,
            nombrePeriodoActivo,
            plantillas,
            carreras,
            docentes
        );
    }

    private async Task<List<CalendarioDocenteDto>> ResolveDocentesPorCarrerasAsync(HashSet<int> carrerasObjetivo, string? idPeriodo)
    {
        bool hasPeriodo = !string.IsNullOrWhiteSpace(idPeriodo);
        var pares = new HashSet<(string IdSigafi, int IdCarrera)>();

        // 1. Profesores asignados por carrera y período en SIGAFI
        var profCarr = await _context.ProfesoresCarrerasPeriodos.AsNoTracking()
            .Where(pc => pc.IdCarrera != null
                && carrerasObjetivo.Contains(pc.IdCarrera.Value)
                && pc.EsActivo == 1
                && (!hasPeriodo || pc.IdPeriodo == idPeriodo))
            .Select(pc => new { pc.IdProfesor, IdCarrera = pc.IdCarrera!.Value })
            .ToListAsync();

        foreach (var item in profCarr)
        {
            if (!string.IsNullOrWhiteSpace(item.IdProfesor))
                pares.Add((item.IdProfesor.Trim(), item.IdCarrera));
        }

        // 2. Asignaciones de materias (vía Cursos -> IdCarrera)
        var cursosCarr = await _context.Cursos.AsNoTracking()
            .Where(c => carrerasObjetivo.Contains(c.IdCarrera))
            .Select(c => new { c.IdNivel, c.IdCarrera })
            .ToListAsync();
        var nivelToCarrera = cursosCarr
            .GroupBy(c => c.IdNivel)
            .ToDictionary(g => g.Key, g => g.First().IdCarrera);

        if (nivelToCarrera.Count > 0)
        {
            var nivelIds = nivelToCarrera.Keys.ToList();
            var asignaciones = await _context.AsignacionesProfesores.AsNoTracking()
                .Where(a => a.Activo == 1
                    && nivelIds.Contains(a.IdNivel)
                    && (!hasPeriodo || a.IdPeriodo == idPeriodo))
                .Select(a => new { a.IdProfesor, a.IdNivel })
                .ToListAsync();

            foreach (var a in asignaciones)
            {
                if (!string.IsNullOrWhiteSpace(a.IdProfesor) && nivelToCarrera.TryGetValue(a.IdNivel, out var idCarr))
                    pares.Add((a.IdProfesor.Trim(), idCarr));
            }
        }

        // 3. Docentes con PEAs activos en esas carreras
        var peasDoc = await _context.DocPeas.AsNoTracking()
            .Where(p => p.Activo
                && carrerasObjetivo.Contains(p.IdCarrera)
                && !string.IsNullOrEmpty(p.IdDocenteElaborador)
                && (!hasPeriodo || p.IdPeriodo == idPeriodo))
            .Select(p => new { IdProfesor = p.IdDocenteElaborador!, p.IdCarrera })
            .ToListAsync();

        foreach (var p in peasDoc)
        {
            if (!string.IsNullOrWhiteSpace(p.IdProfesor))
                pares.Add((p.IdProfesor.Trim(), p.IdCarrera));
        }

        if (pares.Count == 0) return new List<CalendarioDocenteDto>();

        var idsSigafi = pares.Select(p => p.IdSigafi).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var profesoresMap = (await _context.Profesores.AsNoTracking()
            .Where(pr => idsSigafi.Contains(pr.IdProfesor))
            .Select(pr => new { pr.IdProfesor, pr.Nombres, pr.Apellidos })
            .ToListAsync())
            .GroupBy(pr => pr.IdProfesor, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim(), StringComparer.OrdinalIgnoreCase);

        var usersMap = (await _context.Users.AsNoTracking()
            .Where(u => u.IdSigafi != null && idsSigafi.Contains(u.IdSigafi))
            .Select(u => new { u.IdSigafi, u.Nombre })
            .ToListAsync())
            .GroupBy(u => u.IdSigafi!, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First().Nombre ?? string.Empty, StringComparer.OrdinalIgnoreCase);

        return pares
            .Select(p =>
            {
                var nombre = profesoresMap.TryGetValue(p.IdSigafi, out var np) && !string.IsNullOrWhiteSpace(np)
                    ? np
                    : (usersMap.TryGetValue(p.IdSigafi, out var nu) && !string.IsNullOrWhiteSpace(nu) ? nu : p.IdSigafi);
                return new CalendarioDocenteDto(p.IdSigafi, nombre, p.IdCarrera);
            })
            .OrderBy(d => d.Nombre)
            .ToList();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CREACIÓN / ACTUALIZACIÓN VALIDADA (Permisos + Techo en Cascada + Notificaciones)
    // ─────────────────────────────────────────────────────────────────────────
    public async Task<CalendarioOperacionResult> CreateEventoValidadoAsync(EventoNormativoDto dto, int idUsuario, string rolUsuario)
    {
        var normalized = NormalizeEventoDto(dto);
        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        if (!CanPublishWithScope(normalized, scope))
            return new CalendarioOperacionResult(false, Forbidden: true, ErrorMessage: "No tienes permisos para crear un evento con este alcance.");

        bool isAutoridadSuperior = scope.IsAdmin || scope.IsVicerrector || scope.IsCoordAcad;
        if (normalized.EsPrivado && normalized.FechaInicio.HasValue && !normalized.IdCarrera.HasValue && scope.IsCoordCarrera && !isAutoridadSuperior)
        {
            var carreraDefault = scope.CarrerasCoordinadas.Count == 1
                ? scope.CarrerasCoordinadas[0]
                : (scope.CarreraIds.Count == 1 ? scope.CarreraIds.First() : (int?)null);
            if (carreraDefault.HasValue)
            {
                normalized = normalized with { IdCarrera = carreraDefault.Value };
            }
        }

        // Autocompletar período activo cuando el evento está vinculado a una plantilla y no se envió período
        if (!string.IsNullOrWhiteSpace(normalized.CodigoPlantilla) && string.IsNullOrWhiteSpace(normalized.IdPeriodo))
        {
            var periodoActivo = await _periodoResolver.GetIdPeriodoActivoAsync();
            if (!string.IsNullOrWhiteSpace(periodoActivo))
                normalized = normalized with { IdPeriodo = periodoActivo };
        }

        // Validar techo si tiene evento padre
        var techoError = await ValidateParentCeilingAsync(normalized.IdEventoPadre, normalized.FechaInicio, normalized.FechaFin, normalized.IdCarrera);
        if (techoError != null)
            return new CalendarioOperacionResult(false, ErrorMessage: techoError);

        var uuid = await CreateNormativoAsync(normalized, idUsuario);
        await EmitirNotificacionesPlanificacionAsync(uuid, normalized, idUsuario);

        return new CalendarioOperacionResult(true, Uuid: uuid);
    }

    public async Task<CalendarioOperacionResult> UpdateEventoValidadoAsync(string uuid, EventoNormativoDto dto, int idUsuario, string rolUsuario = "")
    {
        var existing = await _context.Set<DocCalendarioEventoNormativo>()
            .FirstOrDefaultAsync(e => e.Uuid == uuid);
        if (existing == null)
            return new CalendarioOperacionResult(false, NotFound: true);

        if (!await CanManageEventoAsync(existing, idUsuario, rolUsuario))
            return new CalendarioOperacionResult(false, Forbidden: true);

        var normalized = NormalizeEventoDto(dto);
        if (normalized.Destinatarios == null)
        {
            var existingDest = existing.ObtenerDestinatarios();
            if (existingDest.Count > 0)
            {
                normalized = normalized with
                {
                    Destinatarios = existingDest
                        .Select(d => new CalendarioDestinatarioInputDto(d.IdCarrera, d.IdDocenteSigafi, d.FechaLimitePropia))
                        .ToList()
                };
            }
        }

        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        if (!CanPublishWithScope(normalized, scope))
            return new CalendarioOperacionResult(false, Forbidden: true);

        var parentId = normalized.IdEventoPadre ?? existing.IdEventoPadre;
        var techoError = await ValidateParentCeilingAsync(parentId, normalized.FechaInicio, normalized.FechaFin, normalized.IdCarrera);
        if (techoError != null)
            return new CalendarioOperacionResult(false, ErrorMessage: techoError);

        var ok = await UpdateNormativoAsync(uuid, normalized);
        return ok
            ? new CalendarioOperacionResult(true, Uuid: uuid)
            : new CalendarioOperacionResult(false, NotFound: true);
    }

    private async Task<string?> ValidateParentCeilingAsync(int? idEventoPadre, DateOnly? fechaInicio, DateOnly? fechaFin, int? idCarreraHijo)
    {
        if (!idEventoPadre.HasValue) return null;

        var padre = await _context.Set<DocCalendarioEventoNormativo>()
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.IdEvento == idEventoPadre.Value && e.Activo);

        if (padre == null)
            return "El plazo superior de referencia no existe o ya no está activo.";

        var fechaTecho = ResolveFechaTechoPadre(padre, idCarreraHijo);
        var fechaLimiteHijo = fechaFin ?? fechaInicio;

        if (fechaTecho.HasValue && fechaLimiteHijo.HasValue && fechaLimiteHijo.Value > fechaTecho.Value)
        {
            return $"La fecha límite ({fechaLimiteHijo.Value:yyyy-MM-dd}) supera la fecha techo asignada ({fechaTecho.Value:yyyy-MM-dd}).";
        }

        return null;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // DESGLOSE EN CASCADA (Coordinador de Carrera -> Toda su Carrera o Docentes)
    // ─────────────────────────────────────────────────────────────────────────
    public async Task<CalendarioOperacionResult> DesglosarEventoAsync(string uuidPadre, DesglosarEventoRequest request, int idUsuario, string rolUsuario)
    {
        var padre = await _context.Set<DocCalendarioEventoNormativo>()
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Uuid == uuidPadre && e.Activo);

        if (padre == null)
            return new CalendarioOperacionResult(false, NotFound: true, ErrorMessage: "El evento superior no existe.");

        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        bool isAutoridadSuperior = scope.IsAdmin || scope.IsVicerrector || scope.IsCoordAcad;

        if (!isAutoridadSuperior && !scope.IsCoordCarrera)
            return new CalendarioOperacionResult(false, Forbidden: true, ErrorMessage: "Solo Coordinación de Carrera o Autoridades pueden desglosar plazos.");

        // Resolver carrera objetivo
        int? carreraEfectiva = request.IdCarrera;
        if (!carreraEfectiva.HasValue)
        {
            if (scope.CarrerasCoordinadas.Count == 1)
                carreraEfectiva = scope.CarrerasCoordinadas[0];
            else if (padre.IdCarrera.HasValue)
                carreraEfectiva = padre.IdCarrera.Value;
            else if (scope.CarreraIds.Count == 1)
                carreraEfectiva = scope.CarreraIds.First();
        }

        if (!carreraEfectiva.HasValue)
            return new CalendarioOperacionResult(false, ErrorMessage: "Debes seleccionar la carrera para asignar esta fecha.");

        if (!isAutoridadSuperior && !scope.CarrerasCoordinadas.Contains(carreraEfectiva.Value))
            return new CalendarioOperacionResult(false, Forbidden: true, ErrorMessage: "No tienes autorización para asignar fechas en la carrera seleccionada.");

        var docentesLimpios = (request.DocentesSigafi ?? new List<string>())
            .Where(d => !string.IsNullOrWhiteSpace(d))
            .Select(d => d.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var alcance = docentesLimpios.Count > 0 ? "DOCENTE" : "CARRERA";
        var destinatarios = docentesLimpios.Count > 0
            ? docentesLimpios.Select(d => new CalendarioDestinatarioInputDto(carreraEfectiva.Value, d, request.FechaFin ?? request.FechaInicio)).ToList()
            : null;

        var titulo = string.IsNullOrWhiteSpace(request.Titulo) ? padre.Titulo : request.Titulo.Trim();
        var descripcion = request.Descripcion ?? padre.Descripcion;

        var dtoHijo = new EventoNormativoDto(
            Uuid: null,
            Titulo: titulo,
            Descripcion: descripcion,
            TipoEvento: padre.TipoEvento,
            FechaInicio: request.FechaInicio,
            FechaFin: request.FechaFin,
            EsTodoElDia: true,
            RecurrenciaAnual: false,
            RecurrenciaHasta: null,
            RolesVisibles: null,
            ModuloOrigen: padre.ModuloOrigen ?? "PLANIFICACION",
            UrlAccion: padre.UrlAccion,
            ColorHex: string.IsNullOrWhiteSpace(request.ColorHex) ? (alcance == "DOCENTE" ? "#8B5CF6" : "#0070f3") : request.ColorHex,
            AlertaDias: request.AlertaDias ?? padre.AlertaDias ?? 3,
            Activo: true,
            EsPrivado: false,
            Prioridad: string.IsNullOrWhiteSpace(request.Prioridad) ? padre.Prioridad : request.Prioridad,
            Estado: "Pendiente",
            IdCarrera: carreraEfectiva.Value,
            IdEventoPadre: padre.IdEvento,
            IdPeriodo: padre.IdPeriodo,
            CodigoPlantilla: padre.CodigoPlantilla,
            Alcance: alcance,
            Destinatarios: destinatarios
        );

        return await CreateEventoValidadoAsync(dtoHijo, idUsuario, rolUsuario);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // NOTIFICACIONES INTERNAS AL ASIGNAR PLAZOS
    // ─────────────────────────────────────────────────────────────────────────
    private async Task EmitirNotificacionesPlanificacionAsync(string uuidEvento, EventoNormativoDto dto, int idUsuarioCreador)
    {
        try
        {
            if (dto.EsPrivado) return;
            var alcance = ResolveAlcanceFromDto(dto);
            if (alcance == "INSTITUTO" && string.IsNullOrWhiteSpace(dto.CodigoPlantilla)) return;

            var destinatarioUserIds = new HashSet<int>();
            var carrerasObjetivo = new HashSet<int>();
            if (dto.IdCarrera.HasValue) carrerasObjetivo.Add(dto.IdCarrera.Value);
            if (dto.Destinatarios != null)
            {
                foreach (var d in dto.Destinatarios.Where(x => x.IdCarrera.HasValue))
                    carrerasObjetivo.Add(d.IdCarrera!.Value);
            }

            if (alcance == "DOCENTE" && dto.Destinatarios != null)
            {
                var sigafiIds = dto.Destinatarios
                    .Where(d => !string.IsNullOrWhiteSpace(d.IdDocenteSigafi))
                    .Select(d => d.IdDocenteSigafi!.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();

                if (sigafiIds.Count > 0)
                {
                    var users = await _context.Users.AsNoTracking()
                        .Where(u => u.Activo && u.IdSigafi != null && sigafiIds.Contains(u.IdSigafi))
                        .Select(u => u.IdUsuario)
                        .ToListAsync();
                    foreach (var uid in users) destinatarioUserIds.Add(uid);
                }
            }
            else if (alcance == "COORDINACION" || (alcance == "INSTITUTO" && !string.IsNullOrWhiteSpace(dto.CodigoPlantilla)))
            {
                // Notificar a los Coordinadores de Carrera vigentes de las carreras objetivo (o todos si no hay filtro)
                var idPeriodo = dto.IdPeriodo ?? await _periodoResolver.GetIdPeriodoActivoAsync();
                var autoridades = await _context.DocAutoridadesCurriculares.AsNoTracking()
                    .Where(a => a.EsActivo && a.CargoCurricular == "COORD_CARRERA")
                    .ToListAsync();

                var vigentes = AutoridadCurricularResolver.SeleccionarAutoridadesVigentes(autoridades, idPeriodo, idPeriodo);
                var sigafiCoords = vigentes
                    .Where(a => !string.IsNullOrWhiteSpace(a.IdSigafi)
                        && (carrerasObjetivo.Count == 0 || (a.IdCarrera.HasValue && carrerasObjetivo.Contains(a.IdCarrera.Value))))
                    .Select(a => a.IdSigafi!.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();

                if (sigafiCoords.Count > 0)
                {
                    var users = await _context.Users.AsNoTracking()
                        .Where(u => u.Activo && u.IdSigafi != null && sigafiCoords.Contains(u.IdSigafi))
                        .Select(u => u.IdUsuario)
                        .ToListAsync();
                    foreach (var uid in users) destinatarioUserIds.Add(uid);
                }
            }
            else if (alcance == "CARRERA" && carrerasObjetivo.Count > 0)
            {
                // Solo emitir notificaciones en carrera si es un plazo documental o derivado de un padre
                if (!string.IsNullOrWhiteSpace(dto.CodigoPlantilla) || dto.IdEventoPadre.HasValue)
                {
                    var idPeriodo = dto.IdPeriodo ?? await _periodoResolver.GetIdPeriodoActivoAsync();
                    var docentes = await ResolveDocentesPorCarrerasAsync(carrerasObjetivo, idPeriodo);
                    var sigafiIds = docentes.Select(d => d.IdSigafi).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                    if (sigafiIds.Count > 0)
                    {
                        var users = await _context.Users.AsNoTracking()
                            .Where(u => u.Activo && u.IdSigafi != null && sigafiIds.Contains(u.IdSigafi))
                            .Select(u => u.IdUsuario)
                            .ToListAsync();
                        foreach (var uid in users) destinatarioUserIds.Add(uid);
                    }
                }
            }

            destinatarioUserIds.Remove(idUsuarioCreador);
            if (destinatarioUserIds.Count == 0) return;

            var fechaLimite = dto.FechaFin ?? dto.FechaInicio;
            var fechaTexto = fechaLimite.HasValue ? fechaLimite.Value.ToString("yyyy-MM-dd") : "sin fecha";
            var mensaje = string.IsNullOrWhiteSpace(dto.Descripcion)
                ? $"Se ha programado el plazo \"{dto.Titulo}\" con fecha límite {fechaTexto}."
                : $"{dto.Descripcion} (Fecha límite: {fechaTexto})";

            foreach (var uid in destinatarioUserIds)
            {
                _context.DocNotificaciones.Add(new DocNotificacion
                {
                    EntidadTipo = "CALENDARIO",
                    EntidadId = uuidEvento,
                    Destinatario = uid,
                    TipoDestinatario = "Usuario",
                    Categoria = "CALENDARIO",
                    Prioridad = string.Equals(dto.Prioridad, "Alta", StringComparison.OrdinalIgnoreCase) ? "ALTA" : "NORMAL",
                    Titulo = $"Nuevo plazo programado: {dto.Titulo}",
                    Mensaje = mensaje,
                    UrlAccion = "/calendario?view=calendar",
                    Leido = false,
                    FechaEnvio = DateTime.UtcNow
                });
            }

            await _context.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "[Calendario] No se pudieron generar notificaciones internas para evento {Uuid}", uuidEvento);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // SEGUIMIENTO REAL DE CUMPLIMIENTO (PEA y Documentos Genéricos)
    // ─────────────────────────────────────────────────────────────────────────
    public async Task<CalendarioCumplimientoDto?> GetCumplimientoEventoAsync(string uuidEvento, int idUsuario, string rolUsuario)
    {
        var evento = await _context.Set<DocCalendarioEventoNormativo>()
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Uuid == uuidEvento && e.Activo);

        if (evento == null) return null;

        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        if (!IsNormativoVisibleForScope(evento, scope, idUsuario, null)) return null;

        var fechaLimite = evento.FechaFin ?? evento.FechaInicio ?? DateOnly.FromDateTime(DateTime.Today);
        var hoy = DateOnly.FromDateTime(DateTime.Today);
        bool esVencido = hoy > fechaLimite;

        if (string.IsNullOrWhiteSpace(evento.CodigoPlantilla))
        {
            return new CalendarioCumplimientoDto(
                evento.Uuid,
                evento.Titulo,
                null,
                null,
                fechaLimite,
                esVencido,
                0, 0, 0, 0, 0,
                Array.Empty<CalendarioCumplimientoItemDto>()
            );
        }

        var codigoPlantilla = evento.CodigoPlantilla.Trim().ToUpperInvariant();
        var plantilla = await _context.DocumentTemplates.AsNoTracking()
            .FirstOrDefaultAsync(t => t.Code == codigoPlantilla);
        var nombrePlantilla = plantilla?.Name ?? codigoPlantilla;

        var idPeriodo = !string.IsNullOrWhiteSpace(evento.IdPeriodo)
            ? evento.IdPeriodo.Trim()
            : await _periodoResolver.GetIdPeriodoActivoAsync();
        bool hasPeriodo = !string.IsNullOrWhiteSpace(idPeriodo);

        bool isAutoridadSuperior = scope.IsAdmin || scope.IsVicerrector || scope.IsCoordAcad;
        var destinatarios = evento.ObtenerDestinatarios();
        var alcance = ResolveAlcance(evento.Alcance, evento.EsPrivado, evento.IdCarrera, destinatarios);

        // Determinar carreras y docentes objetivo
        var carrerasObjetivo = new HashSet<int>();
        if (evento.IdCarrera.HasValue) carrerasObjetivo.Add(evento.IdCarrera.Value);
        foreach (var d in destinatarios.Where(x => x.IdCarrera.HasValue))
            carrerasObjetivo.Add(d.IdCarrera!.Value);

        if (carrerasObjetivo.Count == 0)
        {
            var todasInst = await GetCarrerasInstitucionalesAsync(incluirInactivas: true);
            foreach (var c in todasInst.Where(c => isAutoridadSuperior || scope.CarreraIds.Contains(c.IdCarrera)))
                carrerasObjetivo.Add(c.IdCarrera);
        }
        else if (!isAutoridadSuperior)
        {
            carrerasObjetivo.IntersectWith(scope.CarreraIds);
        }

        var docentesFiltro = destinatarios
            .Where(d => !string.IsNullOrWhiteSpace(d.IdDocenteSigafi))
            .Select(d => d.IdDocenteSigafi!.Trim())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        if (!isAutoridadSuperior && !scope.IsCoordCarrera && !string.IsNullOrWhiteSpace(scope.User?.IdSigafi))
        {
            docentesFiltro = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { scope.User.IdSigafi.Trim() };
        }

        // Agrupar por carrera para Autoridad Superior en eventos macro; por docente/instancia en carrera o docente
        bool agruparPorCarrera = isAutoridadSuperior && alcance is "INSTITUTO" or "COORDINACION" && docentesFiltro.Count == 0;

        var detalle = new List<CalendarioCumplimientoItemDto>();

        if (string.Equals(codigoPlantilla, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase))
        {
            var peas = await _context.DocPeas.AsNoTracking()
                .Where(p => p.Activo
                    && carrerasObjetivo.Contains(p.IdCarrera)
                    && (!hasPeriodo || p.IdPeriodo == idPeriodo))
                .Select(p => new { p.IdPea, p.IdCarrera, p.IdDocenteElaborador, p.Estado })
                .ToListAsync();

            if (docentesFiltro.Count > 0)
            {
                peas = peas.Where(p => !string.IsNullOrWhiteSpace(p.IdDocenteElaborador) && docentesFiltro.Contains(p.IdDocenteElaborador.Trim())).ToList();
            }

            if (agruparPorCarrera)
            {
                var carrerasInst = (await GetCarrerasInstitucionalesAsync(incluirInactivas: true))
                    .ToDictionary(c => c.IdCarrera, c => c.Nombre);

                foreach (var idCarr in carrerasObjetivo.OrderBy(c => carrerasInst.TryGetValue(c, out var n) ? n : c.ToString()))
                {
                    var peasCarr = peas.Where(p => p.IdCarrera == idCarr).ToList();
                    var fechaCarr = ResolveFechaTechoPadre(evento, idCarr) ?? fechaLimite;
                    bool vencidoCarr = hoy > fechaCarr;
                    int entregados = peasCarr.Count(p => EstadosEntregados.Contains(p.Estado));
                    int enProgreso = peasCarr.Count(p => EstadosEnProgreso.Contains(p.Estado));
                    int total = peasCarr.Count;
                    int pendientes = Math.Max(0, total - entregados - enProgreso);
                    int vencidos = vencidoCarr ? (enProgreso + pendientes) : 0;

                    var estadoItem = total == 0 ? "Sin iniciar"
                        : entregados == total ? "Completado"
                        : vencidoCarr ? "Vencido"
                        : "En progreso";

                    detalle.Add(new CalendarioCumplimientoItemDto(
                        $"CARR-{idCarr}",
                        carrerasInst.TryGetValue(idCarr, out var nom) ? nom : $"Carrera #{idCarr}",
                        "CARRERA",
                        $"{entregados} de {total} entregados",
                        estadoItem,
                        total, entregados, enProgreso, pendientes, vencidos,
                        fechaCarr
                    ));
                }
            }
            else
            {
                var docentesCatalogo = await ResolveDocentesPorCarrerasAsync(carrerasObjetivo, idPeriodo);
                if (docentesFiltro.Count > 0)
                    docentesCatalogo = docentesCatalogo.Where(d => docentesFiltro.Contains(d.IdSigafi)).ToList();

                var docenteKeys = docentesCatalogo.Select(d => d.IdSigafi).ToHashSet(StringComparer.OrdinalIgnoreCase);
                foreach (var p in peas.Where(x => !string.IsNullOrWhiteSpace(x.IdDocenteElaborador)))
                    docenteKeys.Add(p.IdDocenteElaborador!.Trim());

                var nombresMap = docentesCatalogo
                    .GroupBy(d => d.IdSigafi, StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => g.First().Nombre, StringComparer.OrdinalIgnoreCase);

                foreach (var idDoc in docenteKeys.OrderBy(k => nombresMap.TryGetValue(k, out var n) ? n : k))
                {
                    var peasDoc = peas.Where(p => string.Equals(p.IdDocenteElaborador?.Trim(), idDoc, StringComparison.OrdinalIgnoreCase)).ToList();
                    int entregados = peasDoc.Count(p => EstadosEntregados.Contains(p.Estado));
                    int enProgreso = peasDoc.Count(p => EstadosEnProgreso.Contains(p.Estado));
                    int total = Math.Max(1, peasDoc.Count);
                    int pendientes = peasDoc.Count == 0 ? 1 : Math.Max(0, total - entregados - enProgreso);
                    int vencidos = esVencido ? (enProgreso + pendientes) : 0;

                    var estadoItem = peasDoc.Count == 0 ? (esVencido ? "Vencido" : "Sin iniciar")
                        : entregados == peasDoc.Count ? "Entregado"
                        : esVencido ? "Vencido"
                        : "En borrador";

                    detalle.Add(new CalendarioCumplimientoItemDto(
                        $"DOC-{idDoc}",
                        nombresMap.TryGetValue(idDoc, out var nom) ? nom : idDoc,
                        "DOCENTE",
                        peasDoc.Count == 0 ? "Sin documento iniciado" : $"{entregados} de {peasDoc.Count} entregados",
                        estadoItem,
                        total, entregados, enProgreso, pendientes, vencidos,
                        fechaLimite
                    ));
                }
            }
        }
        else
        {
            // Cualquier otra plantilla del motor documental (Plan Analítico, Tutorías, Informe de Acompañamiento, nuevas plantillas)
            var instancias = await _context.DocumentInstances.AsNoTracking()
                .Where(i => i.TemplateCode == codigoPlantilla
                    && i.State != DocumentState.Annulled
                    && (!hasPeriodo || i.IdPeriodo == null || i.IdPeriodo == idPeriodo)
                    && (i.IdCarrera == null || carrerasObjetivo.Contains(i.IdCarrera.Value)))
                .Select(i => new { i.Id, i.IdCarrera, i.IdDocentePropietario, i.WorkflowState, i.State, i.Title })
                .ToListAsync();

            if (docentesFiltro.Count > 0)
            {
                instancias = instancias
                    .Where(i => !string.IsNullOrWhiteSpace(i.IdDocentePropietario) && docentesFiltro.Contains(i.IdDocentePropietario.Trim()))
                    .ToList();
            }

            if (agruparPorCarrera)
            {
                var carrerasInst = (await GetCarrerasInstitucionalesAsync(incluirInactivas: true))
                    .ToDictionary(c => c.IdCarrera, c => c.Nombre);

                foreach (var idCarr in carrerasObjetivo.OrderBy(c => carrerasInst.TryGetValue(c, out var n) ? n : c.ToString()))
                {
                    var instCarr = instancias.Where(i => i.IdCarrera == idCarr).ToList();
                    var fechaCarr = ResolveFechaTechoPadre(evento, idCarr) ?? fechaLimite;
                    bool vencidoCarr = hoy > fechaCarr;
                    int entregados = instCarr.Count(i => i.State == DocumentState.Signed || EstadosEntregados.Contains(i.WorkflowState));
                    int enProgreso = instCarr.Count(i => i.State != DocumentState.Signed && EstadosEnProgreso.Contains(i.WorkflowState));
                    int total = Math.Max(plantilla?.ScopeType == "CARRERA" ? 1 : 0, instCarr.Count);
                    int pendientes = Math.Max(0, total - entregados - enProgreso);
                    int vencidos = vencidoCarr ? (enProgreso + pendientes) : 0;

                    var estadoItem = instCarr.Count == 0 ? (vencidoCarr ? "Vencido" : "Sin iniciar")
                        : entregados == instCarr.Count ? "Completado"
                        : vencidoCarr ? "Vencido"
                        : "En progreso";

                    detalle.Add(new CalendarioCumplimientoItemDto(
                        $"CARR-{idCarr}",
                        carrerasInst.TryGetValue(idCarr, out var nom) ? nom : $"Carrera #{idCarr}",
                        "CARRERA",
                        instCarr.Count == 0 ? "Sin registros aún" : $"{entregados} de {instCarr.Count} entregados",
                        estadoItem,
                        total, entregados, enProgreso, pendientes, vencidos,
                        fechaCarr
                    ));
                }
            }
            else
            {
                var docentesCatalogo = await ResolveDocentesPorCarrerasAsync(carrerasObjetivo, idPeriodo);
                if (docentesFiltro.Count > 0)
                    docentesCatalogo = docentesCatalogo.Where(d => docentesFiltro.Contains(d.IdSigafi)).ToList();

                var docenteKeys = docentesCatalogo.Select(d => d.IdSigafi).ToHashSet(StringComparer.OrdinalIgnoreCase);
                foreach (var inst in instancias.Where(x => !string.IsNullOrWhiteSpace(x.IdDocentePropietario)))
                    docenteKeys.Add(inst.IdDocentePropietario!.Trim());

                var nombresMap = docentesCatalogo
                    .GroupBy(d => d.IdSigafi, StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => g.First().Nombre, StringComparer.OrdinalIgnoreCase);

                foreach (var idDoc in docenteKeys.OrderBy(k => nombresMap.TryGetValue(k, out var n) ? n : k))
                {
                    var instDoc = instancias.Where(i => string.Equals(i.IdDocentePropietario?.Trim(), idDoc, StringComparison.OrdinalIgnoreCase)).ToList();
                    int entregados = instDoc.Count(i => i.State == DocumentState.Signed || EstadosEntregados.Contains(i.WorkflowState));
                    int enProgreso = instDoc.Count(i => i.State != DocumentState.Signed && EstadosEnProgreso.Contains(i.WorkflowState));
                    int total = Math.Max(1, instDoc.Count);
                    int pendientes = instDoc.Count == 0 ? 1 : Math.Max(0, total - entregados - enProgreso);
                    int vencidos = esVencido ? (enProgreso + pendientes) : 0;

                    var estadoItem = instDoc.Count == 0 ? (esVencido ? "Vencido" : "Sin iniciar")
                        : entregados == instDoc.Count ? "Entregado"
                        : esVencido ? "Vencido"
                        : "En borrador";

                    detalle.Add(new CalendarioCumplimientoItemDto(
                        $"DOC-{idDoc}",
                        nombresMap.TryGetValue(idDoc, out var nom) ? nom : idDoc,
                        "DOCENTE",
                        instDoc.Count == 0 ? "Sin documento iniciado" : $"{entregados} de {instDoc.Count} entregados",
                        estadoItem,
                        total, entregados, enProgreso, pendientes, vencidos,
                        fechaLimite
                    ));
                }
            }
        }

        return new CalendarioCumplimientoDto(
            evento.Uuid,
            evento.Titulo,
            codigoPlantilla,
            nombrePlantilla,
            fechaLimite,
            esVencido,
            detalle.Sum(d => d.TotalEsperado),
            detalle.Sum(d => d.TotalEntregados),
            detalle.Sum(d => d.TotalEnProgreso),
            detalle.Sum(d => d.TotalPendientes),
            detalle.Sum(d => d.TotalVencidos),
            detalle
        );
    }
}
