using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using dosier_application.Academico;
using dosier_application.Calendario;
using dosier_application.Common.Notifications;
using dosier_application.Curriculum.Interfaces;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using dosier_domain.Identity.Entities;
using dosier_domain.Curriculum.Entities;

namespace dosier_infrastructure.Calendario;

public partial class CalendarioService : ICalendarioService
{
    private readonly DosierContext _context;
    private readonly IEmailEngineService _emailEngine;
    private readonly IPeriodoInstitucionalResolver _periodoResolver;
    private readonly ILogger<CalendarioService> _logger;
    private readonly IAutoridadCurricularResolver? _autoridadResolver;
    private readonly ICarreraInstitucionalResolver? _carreraResolver;

    public CalendarioService(
        DosierContext context,
        IEmailEngineService emailEngine,
        IPeriodoInstitucionalResolver periodoResolver,
        ILogger<CalendarioService> logger,
        IAutoridadCurricularResolver? autoridadResolver = null,
        ICarreraInstitucionalResolver? carreraResolver = null)
    {
        _context = context;
        _emailEngine = emailEngine;
        _periodoResolver = periodoResolver;
        _logger = logger;
        _autoridadResolver = autoridadResolver;
        _carreraResolver = carreraResolver;
    }

    private Task<List<dosier_application.Academico.Dtos.CarreraInstitucionalDto>> GetCarrerasInstitucionalesAsync(bool incluirInactivas = true) =>
        _carreraResolver != null
            ? _carreraResolver.GetCarrerasInstitucionalesAsync(incluirInactivas)
            : new dosier_infrastructure.Academico.CarreraInstitucionalResolver(_context).GetCarrerasInstitucionalesAsync(incluirInactivas);

    // ─────────────────────────────────────────────────────────────────────────
    private sealed record UserCalendarScope(
        User? User,
        List<string> Roles,
        bool IsAdmin,
        bool IsVicerrector,
        bool IsCoordAcad,
        bool IsCoordCarrera,
        List<int> CarrerasCoordinadas,
        HashSet<int> CarreraIds
    );

    private async Task<UserCalendarScope> ResolveUserScopeAsync(int idUsuario, string rolUsuario)
    {
        var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.IdUsuario == idUsuario);
        var userRoles = await _context.UserRoles.AsNoTracking()
            .Where(ur => ur.IdUsuario == idUsuario && (ur.EsActivo ?? true) && ur.Role != null && (ur.Role.EsActivo ?? true))
            .Select(ur => ur.Role.CodigoRol.ToLower())
            .Distinct()
            .ToListAsync();

        if (!string.IsNullOrEmpty(rolUsuario) && !userRoles.Contains(rolUsuario))
            userRoles.Add(rolUsuario);

        bool isAdmin = userRoles.Contains("dosier_admin");
        bool isVicerrector = userRoles.Contains("dosier_vicerrector");
        bool isCoordAcad = userRoles.Contains("dosier_coord_acad");
        bool isCoordCarrera = userRoles.Contains("dosier_coord_carrera");

        var carrerasCoordinadas = new List<int>();
        var carreraIds = new HashSet<int>();

        if (isAdmin || isVicerrector || isCoordAcad)
        {
            var todasInstituto = await GetCarrerasInstitucionalesAsync(incluirInactivas: true);
            foreach (var c in todasInstituto) carreraIds.Add(c.IdCarrera);
        }
        else if (user != null && !string.IsNullOrEmpty(user.IdSigafi))
        {
            var idPeriodoActivo = await _periodoResolver.GetIdPeriodoActivoAsync();
            bool hasPeriodoActivo = !string.IsNullOrWhiteSpace(idPeriodoActivo);

            if (isCoordCarrera)
            {
                if (_autoridadResolver != null)
                {
                    carrerasCoordinadas = await _autoridadResolver.GetCarrerasCoordinadasAsync(user.IdSigafi, idPeriodoActivo);
                }
                else
                {
                    var activas = await _context.DocAutoridadesCurriculares.AsNoTracking()
                        .Where(a => a.EsActivo)
                        .OrderByDescending(a => a.FechaDesignacion)
                        .ThenByDescending(a => a.IdAutoridad)
                        .ToListAsync();

                    carrerasCoordinadas = AutoridadCurricularResolver
                        .SeleccionarAutoridadesVigentes(activas, idPeriodoActivo, idPeriodoActivo)
                        .Where(a => string.Equals(a.IdSigafi?.Trim(), user.IdSigafi.Trim(), StringComparison.OrdinalIgnoreCase)
                            && string.Equals(a.CargoCurricular, "COORD_CARRERA", StringComparison.OrdinalIgnoreCase)
                            && a.IdCarrera.HasValue)
                        .Select(a => a.IdCarrera!.Value)
                        .Distinct()
                        .ToList();
                }
                foreach (var id in carrerasCoordinadas) carreraIds.Add(id);
            }

            // Carreras donde el docente tiene carga asignada en el período activo de SIGAFI (solo lectura)
            var carrerasProfPeriodo = await _context.ProfesoresCarrerasPeriodos.AsNoTracking()
                .Where(pc => pc.IdProfesor == user.IdSigafi
                    && pc.IdCarrera != null
                    && pc.EsActivo == 1
                    && (!hasPeriodoActivo || pc.IdPeriodo == idPeriodoActivo))
                .Select(pc => pc.IdCarrera!.Value)
                .Distinct()
                .ToListAsync();
            foreach (var id in carrerasProfPeriodo) carreraIds.Add(id);

            var nivelIds = await _context.AsignacionesProfesores.AsNoTracking()
                .Where(am => am.IdProfesor == user.IdSigafi
                    && am.Activo == 1
                    && (!hasPeriodoActivo || am.IdPeriodo == idPeriodoActivo))
                .Select(am => am.IdNivel)
                .Distinct()
                .ToListAsync();

            if (nivelIds.Any())
            {
                var carrerasAsignadas = await _context.Cursos.AsNoTracking()
                    .Where(c => nivelIds.Contains(c.IdNivel))
                    .Select(c => c.IdCarrera)
                    .Distinct()
                    .ToListAsync();
                foreach (var id in carrerasAsignadas) carreraIds.Add(id);
            }

            // Carreras donde tiene PEAs elaborados en el período activo
            var carrerasPeas = await _context.DocPeas.AsNoTracking()
                .Where(p => p.Activo
                    && p.IdDocenteElaborador == user.IdSigafi
                    && (!hasPeriodoActivo || p.IdPeriodo == idPeriodoActivo))
                .Select(p => p.IdCarrera)
                .Distinct()
                .ToListAsync();
            foreach (var id in carrerasPeas) carreraIds.Add(id);

            // Filtrar solo carreras pertenecientes al instituto (esInstituto == 1) vía SSOT
            if (carreraIds.Any())
            {
                var todasInst = await GetCarrerasInstitucionalesAsync(incluirInactivas: true);
                var validasSet = todasInst.Select(c => c.IdCarrera).ToHashSet();
                carreraIds = carreraIds.Where(id => validasSet.Contains(id)).ToHashSet();
            }
        }

        return new UserCalendarScope(user, userRoles, isAdmin, isVicerrector, isCoordAcad, isCoordCarrera, carrerasCoordinadas, carreraIds);
    }

    public async Task<IEnumerable<CalendarioCarreraDto>> GetCarrerasUsuarioAsync(int idUsuario, string rolUsuario)
    {
        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        if (!scope.CarreraIds.Any()) return Enumerable.Empty<CalendarioCarreraDto>();

        var todasInst = await GetCarrerasInstitucionalesAsync(incluirInactivas: true);

        return todasInst
            .Where(c => scope.CarreraIds.Contains(c.IdCarrera))
            .Select(c => new CalendarioCarreraDto(c.IdCarrera, c.Nombre))
            .OrderBy(c => c.Nombre)
            .ToList();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // EVENTOS — Agregación Fuertemente Tipada con EF Core (PEA y Normativos)
    // ─────────────────────────────────────────────────────────────────────────
    public async Task<IEnumerable<CalendarioEventoDto>> GetEventosAsync(
        DateOnly desde, DateOnly hasta, string rolUsuario, int idUsuario, int? idCarreraFiltro = null)
    {
        var resultado = new List<CalendarioEventoDto>();

        // 0. RESOLUCIÓN DE IDENTIDAD, ROLES Y CARRERAS DEL USUARIO
        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        var user = scope.User;
        var userRoles = scope.Roles;
        bool isAdmin = scope.IsAdmin;
        bool isVicerrector = scope.IsVicerrector;
        bool isCoordAcad = scope.IsCoordAcad;
        bool isCoordCarrera = scope.IsCoordCarrera;
        bool isAutoridadSuperior = isAdmin || isVicerrector || isCoordAcad;

        // 1. INSTRUMENTOS CURRICULARES (PEA) — Unificado por carrera para que toda la carrera vea el mismo cronograma
        var peasQuery = _context.DocPeas.AsNoTracking().Where(p => p.Activo);

        if (idCarreraFiltro.HasValue)
        {
            if (!isAutoridadSuperior && !scope.CarreraIds.Contains(idCarreraFiltro.Value))
            {
                peasQuery = peasQuery.Where(_ => false);
            }
            else
            {
                peasQuery = peasQuery.Where(p => p.IdCarrera == idCarreraFiltro.Value);
            }
        }
        else if (!isAutoridadSuperior)
        {
            if (scope.CarreraIds.Any() || (user != null && !string.IsNullOrEmpty(user.IdSigafi)))
            {
                var idSigafi = user?.IdSigafi ?? "";
                peasQuery = peasQuery.Where(p =>
                    scope.CarreraIds.Contains(p.IdCarrera) ||
                    (!string.IsNullOrEmpty(idSigafi) && p.IdDocenteElaborador == idSigafi));
            }
            else
            {
                peasQuery = peasQuery.Where(_ => false);
            }
        }

        var rawPeas = await peasQuery
            .Select(p => new
            {
                p.IdPea,
                p.Uuid,
                p.IdAsignatura,
                p.IdCarrera,
                p.IdPeriodo,
                p.IdDocenteElaborador,
                p.Paralelo,
                p.SemestreNivel,
                p.Estado,
                p.FechaCreacion,
                p.FechaModificacion,
                p.FechaElaborado,
                p.FechaRevisadoCoord,
                p.FechaRevisadoAcad,
                p.FechaAprobado,
                UltimoMotivoObservado = p.Trazabilidades
                    .Where(t => t.EstadoNuevo == "Observado")
                    .OrderByDescending(t => t.FechaTransicion)
                    .Select(t => t.Motivo)
                    .FirstOrDefault()
            })
            .ToListAsync();

        if (rawPeas.Any())
        {
            var carreraIds = rawPeas.Select(p => p.IdCarrera).Distinct().ToList();
            var asignaturaIds = rawPeas.Select(p => p.IdAsignatura).Distinct().ToList();
            var docenteIds = rawPeas.Where(p => !string.IsNullOrEmpty(p.IdDocenteElaborador))
                                    .Select(p => p.IdDocenteElaborador!)
                                    .Distinct().ToList();

            var carrerasInst = await GetCarrerasInstitucionalesAsync(incluirInactivas: true);
            var carrerasMap = carrerasInst
                .Where(c => carreraIds.Contains(c.IdCarrera))
                .ToDictionary(c => c.IdCarrera, c => (string?)c.Nombre);

            var asignaturasList = await _context.Asignaturas.AsNoTracking()
                .Where(a => asignaturaIds.Contains(a.IdAsignatura))
                .Select(a => new { a.IdAsignatura, a.Asignatura1, a.Codigo })
                .ToListAsync();
            var asignaturasMap = asignaturasList
                .GroupBy(a => a.IdAsignatura)
                .ToDictionary(g => g.Key, g => new { Nombre = g.First().Asignatura1, Codigo = g.First().Codigo });

            var profesoresList = await _context.Profesores.AsNoTracking()
                .Where(pr => docenteIds.Contains(pr.IdProfesor))
                .Select(pr => new { pr.IdProfesor, pr.Nombres, pr.Apellidos })
                .ToListAsync();
            var profesoresMap = profesoresList
                .GroupBy(pr => pr.IdProfesor)
                .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim());

            foreach (var p in rawPeas)
            {
                var nombreAsignatura = asignaturasMap.TryGetValue(p.IdAsignatura, out var asig) && !string.IsNullOrWhiteSpace(asig.Nombre)
                    ? asig.Nombre
                    : $"Asignatura #{p.IdAsignatura}";
                var codigoAsignatura = asig?.Codigo ?? "";
                var nombreCarrera = carrerasMap.TryGetValue(p.IdCarrera, out var carr) && !string.IsNullOrWhiteSpace(carr)
                    ? carr
                    : "Carrera Institucional";
                var nombreDocente = (!string.IsNullOrEmpty(p.IdDocenteElaborador) && profesoresMap.TryGetValue(p.IdDocenteElaborador, out var prof))
                    ? prof
                    : "Docente de Asignatura";

                DateOnly fechaEvento;
                string titulo;
                string descripcion;
                string categoriaGlobal;
                string subcategoria;
                string colorHex;
                string prioridad;
                string estadoKanban;
                string urlAccion;

                var esPropio = user != null && !string.IsNullOrEmpty(user.IdSigafi) &&
                    string.Equals(p.IdDocenteElaborador, user.IdSigafi, StringComparison.OrdinalIgnoreCase);
                var workspaceUrl = esPropio
                    ? $"/documentacion/mis-proyectos/workspace/pea-oficial/{p.Uuid}?edit=pea-oficial"
                    : $"/documentacion/workspace/pea-oficial/{p.Uuid}?edit=pea-oficial";
                var revisionUrl = $"/documentacion/revision-tecnica/{p.Uuid}";

                switch (p.Estado)
                {
                    case "Observado":
                        fechaEvento = DateOnly.FromDateTime(p.FechaModificacion);
                        if (!string.IsNullOrWhiteSpace(p.UltimoMotivoObservado))
                        {
                            var match = System.Text.RegularExpressions.Regex.Match(p.UltimoMotivoObservado, @"\b(\d{4}-\d{2}-\d{2})\b");
                            if (match.Success && DateOnly.TryParse(match.Groups[1].Value, out var fechaParsed))
                            {
                                fechaEvento = fechaParsed;
                            }
                        }
                        titulo = $"Límite Subsanación PEA: {nombreAsignatura}";
                        descripcion = $"Plazo límite de entrega de correcciones para {nombreAsignatura} ({nombreCarrera}). Docente: {nombreDocente}.";
                        categoriaGlobal = "Revision";
                        subcategoria = "Revision";
                        colorHex = "#EF4444";
                        prioridad = "Alta";
                        estadoKanban = "Pendiente";
                        urlAccion = workspaceUrl;
                        break;

                    case "EnRevision":
                        fechaEvento = p.FechaElaborado.HasValue ? DateOnly.FromDateTime(p.FechaElaborado.Value) : DateOnly.FromDateTime(p.FechaModificacion);
                        if (isCoordCarrera)
                        {
                            titulo = $"Revisión Disciplinar: {nombreAsignatura}";
                            descripcion = $"Pendiente de validación de contenidos mínimos de {nombreCarrera}. Formulado por {nombreDocente}.";
                            categoriaGlobal = "Revision";
                            subcategoria = "Revision";
                            colorHex = "#8B5CF6";
                            prioridad = "Alta";
                            estadoKanban = "Pendiente";
                            urlAccion = revisionUrl;
                        }
                        else
                        {
                            titulo = $"PEA en Revisión: {nombreAsignatura}";
                            descripcion = $"Instrumento curricular remitido a Coordinación de Carrera para revisión disciplinar.";
                            categoriaGlobal = "Curricular";
                            subcategoria = "EntregaPea";
                            colorHex = "#8B5CF6";
                            prioridad = "Media";
                            estadoKanban = "Pendiente";
                            urlAccion = workspaceUrl;
                        }
                        break;

                    case "Corregido":
                        fechaEvento = p.FechaElaborado.HasValue ? DateOnly.FromDateTime(p.FechaElaborado.Value) : DateOnly.FromDateTime(p.FechaModificacion);
                        if (isCoordCarrera)
                        {
                            titulo = $"Revisión Disciplinar (Corregido): {nombreAsignatura}";
                            descripcion = $"Observaciones subsanadas por {nombreDocente} ({nombreCarrera}). Pendiente de segunda revisión.";
                            categoriaGlobal = "Revision";
                            subcategoria = "Revision";
                            colorHex = "#8B5CF6";
                            prioridad = "Alta";
                            estadoKanban = "Pendiente";
                            urlAccion = revisionUrl;
                        }
                        else
                        {
                            titulo = $"PEA Corregido: {nombreAsignatura}";
                            descripcion = $"Correcciones remitidas a Coordinación de Carrera para segunda revisión.";
                            categoriaGlobal = "Curricular";
                            subcategoria = "Revision";
                            colorHex = "#8B5CF6";
                            prioridad = "Media";
                            estadoKanban = "EnProgreso";
                            urlAccion = workspaceUrl;
                        }
                        break;

                    case "RevisadoCoord":
                        fechaEvento = p.FechaRevisadoCoord.HasValue ? DateOnly.FromDateTime(p.FechaRevisadoCoord.Value) : DateOnly.FromDateTime(p.FechaModificacion);
                        if (isCoordAcad)
                        {
                            titulo = $"Validación Académica: {nombreAsignatura}";
                            descripcion = $"Aprobación de carrera emitida. Pendiente de control de coherencia institucional por Coordinación Académica.";
                            categoriaGlobal = "Revision";
                            subcategoria = "Revision";
                            colorHex = "#3B82F6";
                            prioridad = "Alta";
                            estadoKanban = "Pendiente";
                            urlAccion = revisionUrl;
                        }
                        else
                        {
                            titulo = $"Aprobación de Carrera Concedida: {nombreAsignatura}";
                            descripcion = $"Aprobado por coordinación de carrera, en trámite de validación institucional.";
                            categoriaGlobal = "Curricular";
                            subcategoria = "Revision";
                            colorHex = "#3B82F6";
                            prioridad = "Media";
                            estadoKanban = "EnProgreso";
                            urlAccion = workspaceUrl;
                        }
                        break;

                    case "RevisadoAcad":
                        fechaEvento = p.FechaRevisadoAcad.HasValue ? DateOnly.FromDateTime(p.FechaRevisadoAcad.Value) : DateOnly.FromDateTime(p.FechaModificacion);
                        if (isVicerrector)
                        {
                            titulo = $"Firma Vicerrectoral: {nombreAsignatura}";
                            descripcion = $"Validación curricular completa. Pendiente de firma y legalización final (DFRM / FirmaEC).";
                            categoriaGlobal = "Firmas";
                            subcategoria = "Firmas";
                            colorHex = "#10B981";
                            prioridad = "Alta";
                            estadoKanban = "Pendiente";
                            urlAccion = revisionUrl;
                        }
                        else
                        {
                            titulo = $"Validación Académica Completada: {nombreAsignatura}";
                            descripcion = $"Validado por Coordinación Académica, en proceso de firma vicerrectoral.";
                            categoriaGlobal = "Curricular";
                            subcategoria = "Firmas";
                            colorHex = "#3B82F6";
                            prioridad = "Baja";
                            estadoKanban = "EnProgreso";
                            urlAccion = workspaceUrl;
                        }
                        break;

                    case "Aprobado":
                    case "Publicado":
                        fechaEvento = p.FechaAprobado.HasValue ? DateOnly.FromDateTime(p.FechaAprobado.Value) : DateOnly.FromDateTime(p.FechaModificacion);
                        titulo = $"PEA Aprobado: {nombreAsignatura}";
                        descripcion = $"Instrumento curricular legalizado y oficializado para el período. Docente: {nombreDocente}.";
                        categoriaGlobal = "Curricular";
                        subcategoria = "Firmas";
                        colorHex = "#10B981";
                        prioridad = "Baja";
                        estadoKanban = "Completado";
                        urlAccion = workspaceUrl;
                        break;

                    default: // Borrador / NoIniciado
                        fechaEvento = DateOnly.FromDateTime(p.FechaModificacion);
                        titulo = $"Elaboración PEA: {nombreAsignatura}";
                        descripcion = $"Instrumento curricular de {nombreAsignatura} ({nombreCarrera}) en formulación.";
                        categoriaGlobal = "Curricular";
                        subcategoria = "EntregaPea";
                        colorHex = "#F59E0B";
                        prioridad = "Media";
                        estadoKanban = "EnProgreso";
                        urlAccion = workspaceUrl;
                        break;
                }

                if (fechaEvento >= desde && fechaEvento <= hasta)
                {
                    resultado.Add(new CalendarioEventoDto(
                        $"PEA-{p.IdPea}",
                        p.Uuid,
                        titulo,
                        descripcion,
                        categoriaGlobal,
                        subcategoria,
                        fechaEvento,
                        null,
                        true,
                        colorHex,
                        p.IdPea,
                        p.Uuid,
                        "PEA",
                        urlAccion,
                        "dosier_docente,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector,dosier_admin",
                        false,
                        prioridad,
                        estadoKanban,
                        null,
                        null,
                        false,
                        p.IdCarrera,
                        nombreCarrera,
                        nombreDocente,
                        PuedeGestionar: false,
                        CodigoPlantilla: "PEA_OFICIAL",
                        NombrePlantilla: "Programa de Estudio de la Asignatura (PEA)"
                    ));
                }
            }
        }

        // 1b. ACTIVIDAD DE OTROS DOCUMENTOS DEL MOTOR DOCUMENTAL (Plan Analítico, Tutorías, Informes, etc.)
        var docsQuery = _context.DocumentInstances.AsNoTracking()
            .Where(d => d.TemplateCode != "PEA_OFICIAL"
                && d.State != Dosier.Domain.Common.Documents.DocumentState.Annulled);

        if (idCarreraFiltro.HasValue)
        {
            if (!isAutoridadSuperior && !scope.CarreraIds.Contains(idCarreraFiltro.Value))
            {
                docsQuery = docsQuery.Where(_ => false);
            }
            else
            {
                docsQuery = docsQuery.Where(d => d.IdCarrera == idCarreraFiltro.Value);
            }
        }
        else if (!isAutoridadSuperior)
        {
            var idSigafiDoc = user?.IdSigafi ?? string.Empty;
            docsQuery = docsQuery.Where(d =>
                (d.IdCarrera.HasValue && scope.CarreraIds.Contains(d.IdCarrera.Value))
                || (!string.IsNullOrEmpty(idSigafiDoc) && d.IdDocentePropietario == idSigafiDoc));
        }

        var rawDocs = await docsQuery
            .Select(d => new
            {
                d.Id,
                d.Uuid,
                d.EntityUuid,
                d.TemplateCode,
                d.Title,
                d.ScopeType,
                d.IdCarrera,
                d.IdDocentePropietario,
                d.WorkflowState,
                d.State,
                d.UpdatedAt,
                d.ApprovedAt
            })
            .ToListAsync();

        if (rawDocs.Count > 0)
        {
            var docTemplateCodes = rawDocs.Select(d => d.TemplateCode).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            var docTemplateNames = (await _context.DocumentTemplates.AsNoTracking()
                .Where(t => docTemplateCodes.Contains(t.Code))
                .Select(t => new { t.Code, t.Name })
                .ToListAsync())
                .GroupBy(t => t.Code, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First().Name, StringComparer.OrdinalIgnoreCase);

            var docCarreraIds = rawDocs.Where(d => d.IdCarrera.HasValue).Select(d => d.IdCarrera!.Value).Distinct().ToList();
            var docCarrerasMap = docCarreraIds.Count > 0
                ? (await GetCarrerasInstitucionalesAsync(incluirInactivas: true))
                    .Where(c => docCarreraIds.Contains(c.IdCarrera))
                    .ToDictionary(c => c.IdCarrera, c => c.Nombre)
                : new Dictionary<int, string>();

            var docProfIds = rawDocs.Where(d => !string.IsNullOrEmpty(d.IdDocentePropietario))
                .Select(d => d.IdDocentePropietario!)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            var docProfMap = docProfIds.Count > 0
                ? (await _context.Profesores.AsNoTracking()
                    .Where(pr => docProfIds.Contains(pr.IdProfesor))
                    .Select(pr => new { pr.IdProfesor, pr.Nombres, pr.Apellidos })
                    .ToListAsync())
                    .GroupBy(pr => pr.IdProfesor, StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim(), StringComparer.OrdinalIgnoreCase)
                : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            foreach (var d in rawDocs)
            {
                var fechaDoc = DateOnly.FromDateTime(d.ApprovedAt ?? d.UpdatedAt);
                if (fechaDoc < desde || fechaDoc > hasta) continue;

                var nombrePlantilla = docTemplateNames.TryGetValue(d.TemplateCode, out var tn) ? tn : d.TemplateCode;
                var nombreCarrera = d.IdCarrera.HasValue && docCarrerasMap.TryGetValue(d.IdCarrera.Value, out var cn) ? cn : null;
                var nombreDocente = !string.IsNullOrEmpty(d.IdDocentePropietario) && docProfMap.TryGetValue(d.IdDocentePropietario, out var pn) ? pn : null;
                var slug = d.TemplateCode.ToLowerInvariant().Replace('_', '-');
                var esPropio = user != null && !string.IsNullOrEmpty(user.IdSigafi)
                    && string.Equals(d.IdDocentePropietario, user.IdSigafi, StringComparison.OrdinalIgnoreCase);
                var docUrl = esPropio
                    ? $"/documentacion/mis-proyectos/workspace/{slug}/{d.EntityUuid}"
                    : $"/documentacion/workspace/{slug}/{d.EntityUuid}";

                var (colorHex, estadoKanban) = d.State == Dosier.Domain.Common.Documents.DocumentState.Signed || d.WorkflowState == "Aprobado"
                    ? ("#10B981", "Completado")
                    : d.WorkflowState == "Observado"
                        ? ("#EF4444", "Pendiente")
                        : d.WorkflowState is "EnRevision" or "Corregido" or "RevisadoCoord" or "RevisadoAcad"
                            ? ("#8B5CF6", "Pendiente")
                            : ("#F59E0B", "EnProgreso");

                resultado.Add(new CalendarioEventoDto(
                    $"DOC-{d.Id}",
                    d.Uuid,
                    !string.IsNullOrWhiteSpace(d.Title) ? d.Title : $"{nombrePlantilla}",
                    $"Actividad reciente de {nombrePlantilla} (estado: {d.WorkflowState}).",
                    "Curricular",
                    d.WorkflowState,
                    fechaDoc,
                    null,
                    true,
                    colorHex,
                    d.Id,
                    d.EntityUuid,
                    "DOCUMENTO_ACTIVIDAD",
                    docUrl,
                    null,
                    false,
                    "Media",
                    estadoKanban,
                    null,
                    null,
                    false,
                    d.IdCarrera,
                    nombreCarrera,
                    nombreDocente,
                    PuedeGestionar: false,
                    CodigoPlantilla: d.TemplateCode,
                    NombrePlantilla: nombrePlantilla
                ));
            }
        }

        // 2. HITOS DE PERÍODOS ACADÉMICOS INSTITUCIONALES (SSOT vía IPeriodoInstitucionalResolver)
        var periodos = await _periodoResolver.GetPeriodosInstitucionalesAsync()
            ?? new List<dosier_application.Academico.Dtos.PeriodoAcademicoDto>();

        foreach (var per in periodos)
        {
            if (per.FechaInicial.HasValue && per.FechaInicial.Value >= desde && per.FechaInicial.Value <= hasta)
            {
                resultado.Add(new CalendarioEventoDto(
                    $"PER-INI-{per.IdPeriodo}",
                    $"00000000-0000-0000-0001-{per.IdPeriodo:D12}",
                    $"Inicio Período Académico: {per.Detalle}",
                    $"Apertura del período lectivo institucional {per.Detalle}.",
                    "Normativo",
                    "PeriodoAcademico",
                    per.FechaInicial.Value,
                    null,
                    true,
                    "#1E3A8A",
                    null,
                    null,
                    "PERIODO",
                    null,
                    null,
                    false,
                    "Alta",
                    "Pendiente",
                    null,
                    null,
                    false
                ));
            }

            if (per.FechaFinal.HasValue && per.FechaFinal.Value >= desde && per.FechaFinal.Value <= hasta)
            {
                resultado.Add(new CalendarioEventoDto(
                    $"PER-FIN-{per.IdPeriodo}",
                    $"00000000-0000-0000-0002-{per.IdPeriodo:D12}",
                    $"Cierre Período Académico: {per.Detalle}",
                    $"Finalización del ciclo lectivo y cierre de actas institucionales.",
                    "Normativo",
                    "PeriodoAcademico",
                    per.FechaFinal.Value,
                    null,
                    true,
                    "#1E3A8A",
                    null,
                    null,
                    "PERIODO",
                    null,
                    null,
                    false,
                    "Alta",
                    "Pendiente",
                    null,
                    null,
                    false
                ));
            }
        }

        // 3. HITOS NORMATIVOS, DE CARRERA, COORDINACIÓN Y DOCENTES (doc_calendario_eventos_normativos)
        var normativos = await _context.Set<DocCalendarioEventoNormativo>()
            .AsNoTracking()
            .Where(e => e.Activo)
            .ToListAsync();

        var normById = normativos.ToDictionary(n => n.IdEvento);
        var normDestinatariosMap = normativos.ToDictionary(n => n.IdEvento, n => n.ObtenerDestinatarios());
        var childrenCountByParentId = normativos
            .Where(n => n.IdEventoPadre.HasValue)
            .GroupBy(n => n.IdEventoPadre!.Value)
            .ToDictionary(g => g.Key, g => g.Count());

        var normCarreraIds = normativos
            .Where(n => n.IdCarrera.HasValue)
            .Select(n => n.IdCarrera!.Value)
            .Concat(normDestinatariosMap.Values.SelectMany(d => d).Where(d => d.IdCarrera.HasValue).Select(d => d.IdCarrera!.Value))
            .Distinct()
            .ToList();

        var normCarrerasMap = normCarreraIds.Any()
            ? (await GetCarrerasInstitucionalesAsync(incluirInactivas: true))
                .Where(c => normCarreraIds.Contains(c.IdCarrera))
                .ToDictionary(c => c.IdCarrera, c => c.Nombre)
            : new Dictionary<int, string>();

        var normDocenteIds = normDestinatariosMap.Values
            .SelectMany(d => d)
            .Where(d => !string.IsNullOrWhiteSpace(d.IdDocenteSigafi))
            .Select(d => d.IdDocenteSigafi!.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var normDocentesMap = normDocenteIds.Count > 0
            ? (await _context.Profesores.AsNoTracking()
                .Where(pr => normDocenteIds.Contains(pr.IdProfesor))
                .Select(pr => new { pr.IdProfesor, pr.Nombres, pr.Apellidos })
                .ToListAsync())
                .GroupBy(pr => pr.IdProfesor, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim(), StringComparer.OrdinalIgnoreCase)
            : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        var normPlantillaCodes = normativos
            .Where(n => !string.IsNullOrWhiteSpace(n.CodigoPlantilla))
            .Select(n => n.CodigoPlantilla!.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var normPlantillasMap = normPlantillaCodes.Count > 0
            ? (await _context.DocumentTemplates.AsNoTracking()
                .Where(t => normPlantillaCodes.Contains(t.Code))
                .Select(t => new { t.Code, t.Name })
                .ToListAsync())
                .GroupBy(t => t.Code, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First().Name, StringComparer.OrdinalIgnoreCase)
            : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        var normCreadorIds = normativos
            .Where(n => n.CreadoPor.HasValue)
            .Select(n => n.CreadoPor!.Value)
            .Distinct()
            .ToList();

        var normCreadoresMap = normCreadorIds.Any()
            ? (await _context.Users.AsNoTracking()
                .Where(u => normCreadorIds.Contains(u.IdUsuario))
                .Select(u => new { u.IdUsuario, u.Nombre })
                .ToListAsync())
                .GroupBy(u => u.IdUsuario)
                .ToDictionary(g => g.Key, g => g.First().Nombre ?? $"Usuario #{g.Key}")
            : new Dictionary<int, string>();

        foreach (var norm in normativos)
        {
            if (!norm.FechaInicio.HasValue) continue;

            // Filtro de roles visibles
            if (!string.IsNullOrEmpty(norm.RolesVisibles))
            {
                var targetRoles = norm.RolesVisibles
                    .Split(',', StringSplitOptions.RemoveEmptyEntries)
                    .Select(r => r.Trim())
                    .ToList();

                if (!userRoles.Any(ur => targetRoles.Contains(ur)))
                {
                    continue;
                }
            }

            if (!IsNormativoVisibleForScope(norm, scope, idUsuario, idCarreraFiltro))
                continue;

            var destsNorm = normDestinatariosMap[norm.IdEvento];
            var alcanceNorm = ResolveAlcance(norm.Alcance, norm.EsPrivado, norm.IdCarrera, destsNorm);
            var nombreCarreraNorm = norm.IdCarrera.HasValue && normCarrerasMap.TryGetValue(norm.IdCarrera.Value, out var nc)
                ? nc
                : null;
            var nombreCreadorNorm = norm.CreadoPor.HasValue && normCreadoresMap.TryGetValue(norm.CreadoPor.Value, out var cr)
                ? cr
                : null;
            var nombrePlantillaNorm = !string.IsNullOrWhiteSpace(norm.CodigoPlantilla)
                && normPlantillasMap.TryGetValue(norm.CodigoPlantilla.Trim(), out var np)
                ? np
                : null;

            string? uuidPadre = null;
            string? tituloPadre = null;
            DateOnly? fechaTechoPadre = null;
            if (norm.IdEventoPadre.HasValue && normById.TryGetValue(norm.IdEventoPadre.Value, out var padre))
            {
                uuidPadre = padre.Uuid;
                tituloPadre = padre.Titulo;
                fechaTechoPadre = ResolveFechaTechoPadre(padre, norm.IdCarrera);
            }

            var destinatariosDto = destsNorm.Count > 0
                ? destsNorm.Select(d => new CalendarioDestinatarioDto(
                    d.IdCarrera,
                    d.IdCarrera.HasValue && normCarrerasMap.TryGetValue(d.IdCarrera.Value, out var dnc) ? dnc : null,
                    d.IdDocenteSigafi,
                    !string.IsNullOrWhiteSpace(d.IdDocenteSigafi) && normDocentesMap.TryGetValue(d.IdDocenteSigafi.Trim(), out var dnd) ? dnd : null,
                    d.FechaLimitePropia
                )).ToList()
                : null;

            var cantidadDesgloses = childrenCountByParentId.TryGetValue(norm.IdEvento, out var cnt) ? cnt : 0;
            var categoriaGlobal = ResolveCategoriaGlobal(norm);
            var puedeGestionar = norm.EsPrivado
                ? (norm.CreadoPor == idUsuario || isAdmin)
                : (norm.CreadoPor == idUsuario ||
                    isAutoridadSuperior ||
                    (scope.IsCoordCarrera && (
                        (norm.IdCarrera.HasValue && scope.CarrerasCoordinadas.Contains(norm.IdCarrera.Value)) ||
                        (alcanceNorm == "CARRERA" && norm.IdCarrera.HasValue && scope.CarreraIds.Contains(norm.IdCarrera.Value)))));

            if (norm.RecurrenciaAnual)
            {
                int añoDesde = desde.Year;
                int añoHasta = hasta.Year;
                for (int año = añoDesde; año <= añoHasta; año++)
                {
                    if (norm.RecurrenciaHasta.HasValue && año > norm.RecurrenciaHasta.Value.Year) break;
                    var fechaOcurrencia = new DateOnly(año, norm.FechaInicio.Value.Month, norm.FechaInicio.Value.Day);
                    if (fechaOcurrencia < desde || fechaOcurrencia > hasta) continue;

                    var idCompuesto = $"NORM-{norm.IdEvento}-{año}";
                    resultado.Add(new CalendarioEventoDto(
                        idCompuesto, norm.Uuid, norm.Titulo, norm.Descripcion,
                        categoriaGlobal, norm.TipoEvento,
                        fechaOcurrencia, norm.FechaFin.HasValue
                            ? new DateOnly(año, norm.FechaFin.Value.Month, norm.FechaFin.Value.Day)
                            : null,
                        norm.EsTodoElDia, norm.ColorHex,
                        norm.IdEvento, norm.Uuid, "CALENDARIO_NORMATIVO",
                        norm.UrlAccion, norm.RolesVisibles,
                        norm.EsPrivado, norm.Prioridad, norm.Estado, norm.CreadoPor,
                        norm.AlertaDias, norm.RecurrenciaAnual,
                        norm.IdCarrera, nombreCarreraNorm, nombreCreadorNorm, puedeGestionar,
                        norm.IdEventoPadre, uuidPadre, tituloPadre, fechaTechoPadre,
                        norm.IdPeriodo, norm.CodigoPlantilla, nombrePlantillaNorm, alcanceNorm,
                        destinatariosDto, cantidadDesgloses
                    ));
                }
            }
            else
            {
                var fInicio = norm.FechaInicio.Value;
                var fFin = norm.FechaFin ?? fInicio;
                if (fInicio <= hasta && fFin >= desde)
                {
                    resultado.Add(new CalendarioEventoDto(
                        $"NORM-{norm.IdEvento}", norm.Uuid, norm.Titulo, norm.Descripcion,
                        categoriaGlobal, norm.TipoEvento,
                        fInicio, norm.FechaFin,
                        norm.EsTodoElDia, norm.ColorHex,
                        norm.IdEvento, norm.Uuid, "CALENDARIO_NORMATIVO",
                        norm.UrlAccion, norm.RolesVisibles,
                        norm.EsPrivado, norm.Prioridad, norm.Estado, norm.CreadoPor,
                        norm.AlertaDias, norm.RecurrenciaAnual,
                        norm.IdCarrera, nombreCarreraNorm, nombreCreadorNorm, puedeGestionar,
                        norm.IdEventoPadre, uuidPadre, tituloPadre, fechaTechoPadre,
                        norm.IdPeriodo, norm.CodigoPlantilla, nombrePlantillaNorm, alcanceNorm,
                        destinatariosDto, cantidadDesgloses
                    ));
                }
            }
        }

        return resultado.OrderBy(e => e.FechaInicio);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CRUD Normativos
    // ─────────────────────────────────────────────────────────────────────────
    public async Task<IEnumerable<EventoNormativoDto>> GetNormativosAsync()
    {
        return await _context.Set<DocCalendarioEventoNormativo>()
            .AsNoTracking()
            .Where(e => !e.EsPrivado && e.FechaInicio != null)
            .OrderBy(e => e.FechaInicio)
            .Select(e => ToDto(e))
            .ToListAsync();
    }

    public async Task<string> CreateNormativoAsync(EventoNormativoDto dto, int idUsuarioAdmin)
    {
        var uuid = Guid.NewGuid().ToString();
        var alcance = ResolveAlcanceFromDto(dto);
        var entity = new DocCalendarioEventoNormativo
        {
            Uuid = uuid,
            Titulo = dto.Titulo,
            Descripcion = dto.Descripcion,
            TipoEvento = dto.TipoEvento,
            FechaInicio = dto.FechaInicio,
            FechaFin = dto.FechaFin,
            EsTodoElDia = dto.EsTodoElDia,
            RecurrenciaAnual = dto.RecurrenciaAnual,
            RecurrenciaHasta = dto.RecurrenciaHasta,
            RolesVisibles = dto.RolesVisibles,
            IdCarrera = dto.IdCarrera,
            IdEventoPadre = dto.IdEventoPadre,
            IdPeriodo = string.IsNullOrWhiteSpace(dto.IdPeriodo) ? null : dto.IdPeriodo.Trim(),
            CodigoPlantilla = string.IsNullOrWhiteSpace(dto.CodigoPlantilla) ? null : dto.CodigoPlantilla.Trim().ToUpperInvariant(),
            Alcance = alcance,
            ModuloOrigen = dto.ModuloOrigen,
            UrlAccion = dto.UrlAccion,
            ColorHex = dto.ColorHex ?? "#6B7280",
            AlertaDias = dto.AlertaDias,
            Activo = dto.Activo,
            EsPrivado = dto.EsPrivado,
            Prioridad = dto.Prioridad,
            Estado = dto.Estado,
            CreadoPor = idUsuarioAdmin
        };

        if (dto.Destinatarios != null && dto.Destinatarios.Count > 0)
        {
            entity.EstablecerDestinatarios(dto.Destinatarios.Select(d =>
                new CalendarioDestinatarioJsonItem(d.IdCarrera, d.IdDocenteSigafi, d.FechaLimitePropia)));
        }

        _context.Set<DocCalendarioEventoNormativo>().Add(entity);
        await _context.SaveChangesAsync();
        return uuid;
    }

    public async Task<bool> UpdateNormativoAsync(string uuid, EventoNormativoDto dto)
    {
        var entity = await _context.Set<DocCalendarioEventoNormativo>()
            .FirstOrDefaultAsync(e => e.Uuid == uuid);
        if (entity == null) return false;

        entity.Titulo = dto.Titulo;
        entity.Descripcion = dto.Descripcion;
        entity.TipoEvento = dto.TipoEvento;
        entity.FechaInicio = dto.FechaInicio;
        entity.FechaFin = dto.FechaFin;
        entity.EsTodoElDia = dto.EsTodoElDia;
        entity.RecurrenciaAnual = dto.RecurrenciaAnual;
        entity.RecurrenciaHasta = dto.RecurrenciaHasta;
        entity.RolesVisibles = dto.RolesVisibles;
        entity.IdCarrera = dto.IdCarrera;
        entity.IdEventoPadre = dto.IdEventoPadre ?? entity.IdEventoPadre;
        entity.IdPeriodo = dto.IdPeriodo != null
            ? (string.IsNullOrWhiteSpace(dto.IdPeriodo) ? null : dto.IdPeriodo.Trim())
            : entity.IdPeriodo;
        entity.CodigoPlantilla = dto.CodigoPlantilla != null
            ? (string.IsNullOrWhiteSpace(dto.CodigoPlantilla) ? null : dto.CodigoPlantilla.Trim().ToUpperInvariant())
            : entity.CodigoPlantilla;
        entity.Alcance = ResolveAlcanceFromDto(dto);
        entity.ModuloOrigen = dto.ModuloOrigen;
        entity.UrlAccion = dto.UrlAccion;
        entity.ColorHex = dto.ColorHex ?? "#6B7280";
        entity.AlertaDias = dto.AlertaDias;
        entity.Activo = dto.Activo;
        entity.EsPrivado = dto.EsPrivado;
        entity.Prioridad = dto.Prioridad;
        entity.Estado = dto.Estado;

        if (dto.Destinatarios != null)
        {
            entity.EstablecerDestinatarios(dto.Destinatarios.Select(d =>
                new CalendarioDestinatarioJsonItem(d.IdCarrera, d.IdDocenteSigafi, d.FechaLimitePropia)));
        }

        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<bool> DeleteNormativoAsync(string uuid)
    {
        var entity = await _context.Set<DocCalendarioEventoNormativo>()
            .FirstOrDefaultAsync(e => e.Uuid == uuid);
        if (entity == null) return false;
        _context.Set<DocCalendarioEventoNormativo>().Remove(entity);
        await _context.SaveChangesAsync();
        return true;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ALERTAS DIARIAS
    // ─────────────────────────────────────────────────────────────────────────
    public async Task ProcesarAlertasDiariasAsync()
    {
        _logger.LogInformation("[Calendario] Procesando alertas diarias...");

        var usuarios = await _context.Users
            .Where(u => u.Activo)
            .ToListAsync();

        var hoy = DateOnly.FromDateTime(DateTime.Today);

        var eventos = await _context.Set<DocCalendarioEventoNormativo>()
            .Where(e => e.Activo && e.AlertaDias.HasValue && e.AlertaDias.Value >= 0)
            .ToListAsync();

        foreach (var usuario in usuarios)
        {
            try
            {
                var userScope = await ResolveUserScopeAsync(usuario.IdUsuario, "");
                var rolesEfectivos = userScope.Roles.Count > 0
                    ? userScope.Roles
                    : new List<string> { "dosier_docente" };

                foreach (var evento in eventos)
                {
                    if (!evento.FechaInicio.HasValue) continue;

                    if (evento.EsPrivado && evento.CreadoPor != usuario.IdUsuario) continue;

                    if (!evento.EsPrivado && !string.IsNullOrEmpty(evento.RolesVisibles))
                    {
                        var targetRoles = evento.RolesVisibles
                            .Split(',', StringSplitOptions.RemoveEmptyEntries)
                            .Select(r => r.Trim())
                            .ToList();
                        if (!rolesEfectivos.Any(r => targetRoles.Contains(r))) continue;
                    }

                    if (!IsNormativoVisibleForScope(evento, userScope, usuario.IdUsuario, null))
                        continue;

                    DateOnly fechaInicioOcurrencia = evento.FechaInicio.Value;
                    if (evento.RecurrenciaAnual)
                    {
                        if (evento.RecurrenciaHasta.HasValue && hoy.Year > evento.RecurrenciaHasta.Value.Year) continue;
                        fechaInicioOcurrencia = new DateOnly(hoy.Year, evento.FechaInicio.Value.Month, evento.FechaInicio.Value.Day);
                    }

                    if (fechaInicioOcurrencia < hoy) continue;

                    var fechaAlerta = fechaInicioOcurrencia.AddDays(-(evento.AlertaDias ?? 0));
                    if (fechaAlerta > hoy) continue;

                    var idCompuesto = $"NORM-{evento.IdEvento}";

                    var yaEnviada = await _context.Set<DocCalendarioAlertaEnviada>()
                        .AnyAsync(a =>
                            a.IdEventoCalendario == idCompuesto &&
                            a.IdUsuario == usuario.IdUsuario &&
                            a.FechaEvento == fechaInicioOcurrencia);

                    if (yaEnviada) continue;

                    try
                    {
                        var diasRestantes = fechaInicioOcurrencia.DayNumber - hoy.DayNumber;
                        var sendRequest = new EmailSendRequest
                        {
                            TemplateCodigo = "CALENDARIO_ALERTA_EVENTO",
                            DestinatariosEmails = new List<string> { usuario.EmailInstitucional ?? "" },
                            TemplateData = new Dictionary<string, string>
                            {
                                ["[[titulo_evento]]"]      = evento.Titulo,
                                ["[[dias_restantes]]"]     = diasRestantes.ToString(),
                                ["[[fecha_evento]]"]       = fechaInicioOcurrencia.ToString("dd 'de' MMMM 'de' yyyy"),
                                ["[[descripcion_evento]]"] = evento.Descripcion ?? "",
                                ["[[url_accion]]"]         = evento.UrlAccion ?? "/calendario",
                                ["[[nombre_usuario]]"]     = usuario.Nombre ?? usuario.EmailInstitucional ?? ""
                            }
                        };

                        await _emailEngine.SendTemplatedEmailAsync(sendRequest);

                        _context.Set<DocCalendarioAlertaEnviada>().Add(new DocCalendarioAlertaEnviada
                        {
                            IdEventoCalendario = idCompuesto,
                            IdUsuario          = usuario.IdUsuario,
                            FechaEvento        = fechaInicioOcurrencia,
                            FechaEnvio         = DateTime.UtcNow
                        });
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "[Calendario] Error al enviar alerta al usuario {Id}", usuario.IdUsuario);
                    }
                }

                await _context.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[Calendario] Error procesando usuario {Id}", usuario.IdUsuario);
            }
        }

        _logger.LogInformation("[Calendario] Alertas diarias procesadas.");
    }

    public async Task<int?> ResolveUserIdBySigafiAsync(string idSigafi)
    {
        var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.IdSigafi == idSigafi);
        return user?.IdUsuario;
    }

    private static string ResolveCategoriaGlobal(DocCalendarioEventoNormativo norm)
    {
        var alcance = ResolveAlcance(norm.Alcance, norm.EsPrivado, norm.IdCarrera, norm.ObtenerDestinatarios());
        if (alcance == "COORDINACION" || norm.EsPrivado) return "Coordinacion";
        if (alcance is "CARRERA" or "DOCENTE" || norm.IdCarrera.HasValue) return "Carrera";
        return (norm.TipoEvento is "Normativo" or "Academico" or "Institucional" or "Feriado")
            ? "Normativo"
            : "Coordinacion";
    }

    private static string ResolveAlcanceFromDto(EventoNormativoDto dto)
    {
        if (!string.IsNullOrWhiteSpace(dto.Alcance))
        {
            var upper = dto.Alcance.Trim().ToUpperInvariant();
            if (upper is "INSTITUTO" or "COORDINACION" or "CARRERA" or "DOCENTE")
                return upper;
        }
        if (dto.Destinatarios?.Any(d => !string.IsNullOrWhiteSpace(d.IdDocenteSigafi)) == true)
            return "DOCENTE";
        if (dto.EsPrivado) return "COORDINACION";
        if (dto.IdCarrera.HasValue || dto.Destinatarios?.Any(d => d.IdCarrera.HasValue) == true)
            return "CARRERA";
        return "INSTITUTO";
    }

    private static string ResolveAlcance(
        string? alcanceDb,
        bool esPrivado,
        int? idCarrera,
        IReadOnlyList<CalendarioDestinatarioJsonItem>? destinatarios)
    {
        if (!string.IsNullOrWhiteSpace(alcanceDb))
        {
            var upper = alcanceDb.Trim().ToUpperInvariant();
            if (upper is "INSTITUTO" or "COORDINACION" or "CARRERA" or "DOCENTE")
            {
                if (upper == "INSTITUTO" && esPrivado) return "COORDINACION";
                if (upper == "INSTITUTO" && idCarrera.HasValue) return "CARRERA";
                return upper;
            }
        }
        if (destinatarios?.Any(d => !string.IsNullOrWhiteSpace(d.IdDocenteSigafi)) == true)
            return "DOCENTE";
        if (esPrivado) return "COORDINACION";
        if (idCarrera.HasValue || destinatarios?.Any(d => d.IdCarrera.HasValue) == true)
            return "CARRERA";
        return "INSTITUTO";
    }

    private static DateOnly? ResolveFechaTechoPadre(DocCalendarioEventoNormativo padre, int? idCarreraHijo)
    {
        if (idCarreraHijo.HasValue)
        {
            var overrideCarrera = padre.ObtenerDestinatarios()
                .FirstOrDefault(d => d.IdCarrera == idCarreraHijo.Value && d.FechaLimitePropia.HasValue);
            if (overrideCarrera?.FechaLimitePropia != null)
                return overrideCarrera.FechaLimitePropia;
        }
        return padre.FechaFin ?? padre.FechaInicio;
    }

    private static bool IsNormativoVisibleForScope(
        DocCalendarioEventoNormativo norm,
        UserCalendarScope scope,
        int idUsuario,
        int? idCarreraFiltro)
    {
        bool isAutoridadSuperior = scope.IsAdmin || scope.IsVicerrector || scope.IsCoordAcad;
        var destinatarios = norm.ObtenerDestinatarios();
        var alcance = ResolveAlcance(norm.Alcance, norm.EsPrivado, norm.IdCarrera, destinatarios);
        var carrerasDest = destinatarios
            .Where(d => d.IdCarrera.HasValue)
            .Select(d => d.IdCarrera!.Value)
            .ToHashSet();
        if (norm.IdCarrera.HasValue) carrerasDest.Add(norm.IdCarrera.Value);

        var docentesDest = destinatarios
            .Where(d => !string.IsNullOrWhiteSpace(d.IdDocenteSigafi))
            .Select(d => d.IdDocenteSigafi!.Trim())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        if (alcance == "DOCENTE")
        {
            bool esCreador = norm.CreadoPor == idUsuario;
            bool esDocenteDest = !string.IsNullOrWhiteSpace(scope.User?.IdSigafi)
                && docentesDest.Contains(scope.User.IdSigafi.Trim());
            bool esCoordDeCarrera = scope.IsCoordCarrera && carrerasDest.Any(c => scope.CarrerasCoordinadas.Contains(c));

            if (!isAutoridadSuperior && !esCreador && !esDocenteDest && !esCoordDeCarrera)
                return false;

            if (idCarreraFiltro.HasValue && carrerasDest.Count > 0 && !carrerasDest.Contains(idCarreraFiltro.Value))
                return false;

            return true;
        }

        if (norm.EsPrivado)
        {
            bool esCreador = norm.CreadoPor == idUsuario;
            if (!esCreador && !isAutoridadSuperior) return false;

            if (idCarreraFiltro.HasValue)
            {
                if (carrerasDest.Count > 0)
                {
                    if (!carrerasDest.Contains(idCarreraFiltro.Value)) return false;
                }
                else if (!esCreador)
                {
                    return false;
                }
            }
            return true;
        }

        if (alcance == "COORDINACION")
        {
            // Plazo/evento asignado a Coordinadores de Carrera (oculto a docentes)
            bool esCreador = norm.CreadoPor == idUsuario;
            if (!isAutoridadSuperior && !scope.IsCoordCarrera && !esCreador)
                return false;

            if (scope.IsCoordCarrera && !isAutoridadSuperior && !esCreador)
            {
                if (carrerasDest.Count > 0 && !carrerasDest.Any(c => scope.CarrerasCoordinadas.Contains(c)))
                    return false;
            }

            if (idCarreraFiltro.HasValue && carrerasDest.Count > 0 && !carrerasDest.Contains(idCarreraFiltro.Value))
                return false;

            return true;
        }

        if (alcance == "CARRERA" || carrerasDest.Count > 0)
        {
            if (!isAutoridadSuperior && !carrerasDest.Any(c => scope.CarreraIds.Contains(c)))
                return false;
            if (idCarreraFiltro.HasValue && !carrerasDest.Contains(idCarreraFiltro.Value))
                return false;
            return true;
        }

        // INSTITUTO visible para todos
        return true;
    }

    private static EventoNormativoDto NormalizeEventoDto(EventoNormativoDto dto)
    {
        var fechaFin = !dto.FechaInicio.HasValue
            ? null
            : (dto.FechaFin.HasValue && dto.FechaFin.Value < dto.FechaInicio.Value
                ? dto.FechaInicio
                : dto.FechaFin);
        var estado = string.IsNullOrWhiteSpace(dto.Estado)
            ? "Pendiente"
            : dto.Estado;
        var alcance = ResolveAlcanceFromDto(dto);
        return dto with { FechaFin = fechaFin, Estado = estado, Alcance = alcance };
    }

    private static bool CanPublishWithScope(EventoNormativoDto dto, UserCalendarScope scope)
    {
        if (!dto.FechaInicio.HasValue) return false;

        bool isAutoridadSuperior = scope.IsAdmin || scope.IsVicerrector || scope.IsCoordAcad;
        bool canCreateCoordinacion = scope.IsCoordCarrera || isAutoridadSuperior;
        var alcance = ResolveAlcanceFromDto(dto);

        if (alcance == "DOCENTE")
        {
            if (!canCreateCoordinacion) return false;
            var tieneDocentes = dto.Destinatarios?.Any(d => !string.IsNullOrWhiteSpace(d.IdDocenteSigafi)) == true;
            if (!tieneDocentes) return false;
            if (dto.IdCarrera.HasValue && !isAutoridadSuperior && !scope.CarrerasCoordinadas.Contains(dto.IdCarrera.Value))
                return false;
            return true;
        }

        if (dto.EsPrivado)
        {
            // Gestión interna de Coordinación (visible para el creador y autoridades superiores, oculto a docentes)
            if (!canCreateCoordinacion) return false;
            if (dto.IdCarrera.HasValue && !isAutoridadSuperior && !scope.CarreraIds.Contains(dto.IdCarrera.Value))
                return false;
            return true;
        }

        if (alcance == "COORDINACION")
        {
            // Asignación dirigida a Coordinadores de Carrera: solo autoridades superiores
            return isAutoridadSuperior;
        }

        if (alcance == "INSTITUTO")
        {
            // Evento para todo el instituto: solo autoridades superiores / admin
            return isAutoridadSuperior;
        }

        // Evento para carrera(s): docentes y coordinadores dentro de sus carreras asignadas, o autoridades superiores
        var carrerasObjetivo = new HashSet<int>();
        if (dto.IdCarrera.HasValue) carrerasObjetivo.Add(dto.IdCarrera.Value);
        if (dto.Destinatarios != null)
        {
            foreach (var d in dto.Destinatarios.Where(x => x.IdCarrera.HasValue))
                carrerasObjetivo.Add(d.IdCarrera!.Value);
        }

        if (carrerasObjetivo.Count == 0) return false;
        return isAutoridadSuperior || carrerasObjetivo.All(c => scope.CarreraIds.Contains(c));
    }

    public async Task<(string? Uuid, bool Forbidden)> CreateUsuarioEventoAsync(EventoNormativoDto dto, int idUsuario, string rolUsuario)
    {
        var result = await CreateEventoValidadoAsync(dto, idUsuario, rolUsuario);
        if (!result.Success) return (null, result.Forbidden || !string.IsNullOrEmpty(result.ErrorMessage));
        return (result.Uuid, false);
    }

    public async Task<bool?> UpdateUsuarioEventoAsync(string uuid, EventoNormativoDto dto, int idUsuario, string rolUsuario = "")
    {
        var result = await UpdateEventoValidadoAsync(uuid, dto, idUsuario, rolUsuario);
        if (result.NotFound) return null;
        if (!result.Success) return false;
        return true;
    }

    private async Task<bool> CanManageEventoAsync(DocCalendarioEventoNormativo existing, int idUsuario, string rolUsuario)
    {
        if (existing.CreadoPor == idUsuario) return true;

        var scope = await ResolveUserScopeAsync(idUsuario, rolUsuario);
        if (existing.EsPrivado)
        {
            // En Gestión de Coordinación, el Coordinador Académico/Vicerrector supervisan en solo lectura; solo el autor o Admin gestionan
            return scope.IsAdmin;
        }

        if (scope.IsAdmin || scope.IsVicerrector || scope.IsCoordAcad) return true;
        if (scope.IsCoordCarrera && existing.IdCarrera.HasValue && scope.CarreraIds.Contains(existing.IdCarrera.Value))
            return true;

        return false;
    }

    public async Task<bool?> DeleteUsuarioEventoAsync(string uuid, int idUsuario, string rolUsuario = "")
    {
        var existing = await _context.Set<DocCalendarioEventoNormativo>().FirstOrDefaultAsync(e => e.Uuid == uuid);
        if (existing == null) return null;
        if (!await CanManageEventoAsync(existing, idUsuario, rolUsuario)) return false;

        return await DeleteNormativoAsync(uuid);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────
    private static EventoNormativoDto ToDto(DocCalendarioEventoNormativo e) => new(
        e.Uuid, e.Titulo, e.Descripcion, e.TipoEvento,
        e.FechaInicio, e.FechaFin, e.EsTodoElDia,
        e.RecurrenciaAnual, e.RecurrenciaHasta,
        e.RolesVisibles, e.ModuloOrigen, e.UrlAccion,
        e.ColorHex, e.AlertaDias, e.Activo,
        e.EsPrivado, e.Prioridad, e.Estado,
        e.IdCarrera, e.IdEventoPadre, e.IdPeriodo, e.CodigoPlantilla, e.Alcance
    );
}
