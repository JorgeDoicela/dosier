using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using dosier_application.Academico;
using dosier_application.Academico.Dtos;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Academico;

public class AsignaturasDocenteService : IAsignaturasDocenteService
{
    private readonly DosierContext _context;
    private readonly IPeriodoInstitucionalResolver _periodoResolver;
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<AsignaturasDocenteService> _logger;
    private readonly ICatalogoAcademicoResolver? _catalogoResolver;

    public AsignaturasDocenteService(
        DosierContext context, 
        IPeriodoInstitucionalResolver periodoResolver,
        IServiceProvider serviceProvider,
        ILogger<AsignaturasDocenteService> logger,
        ICatalogoAcademicoResolver? catalogoResolver = null)
    {
        _context = context;
        _periodoResolver = periodoResolver;
        _serviceProvider = serviceProvider;
        _logger = logger;
        _catalogoResolver = catalogoResolver;
    }

    private ICatalogoAcademicoResolver GetCatalogoResolver() =>
        _catalogoResolver
        ?? _serviceProvider?.GetService<ICatalogoAcademicoResolver>()
        ?? new CatalogoAcademicoResolver(_context);

    public Task<PeriodoAcademicoDto?> GetPeriodoActivoAsync()
    {
        return _periodoResolver.GetPeriodoActivoAsync();
    }

    public Task<List<PeriodoAcademicoDto>> GetPeriodosDisponiblesAsync()
    {
        return _periodoResolver.GetPeriodosInstitucionalesAsync(limite: IPeriodoInstitucionalResolver.MaxPeriodosVisibles);
    }

    public async Task<List<DocenteAsignaturaDto>> GetMisAsignaturasAsync(string idProfesor, string? idPeriodo = null)
    {
        var periodoActivoId = await _periodoResolver.GetIdPeriodoActivoAsync();
        if (string.IsNullOrWhiteSpace(idPeriodo))
        {
            idPeriodo = periodoActivoId;
        }

        if (string.IsNullOrWhiteSpace(idPeriodo))
            return new List<DocenteAsignaturaDto>();

        bool esPeriodoHistorico = !string.IsNullOrWhiteSpace(periodoActivoId)
            && !string.Equals(idPeriodo.Trim(), periodoActivoId.Trim(), StringComparison.OrdinalIgnoreCase);

        // 1. Obtener asignaciones propias del docente para el período solicitado
        var asignaciones = await _context.AsignacionesProfesores
            .AsNoTracking()
            .Where(a => a.IdProfesor == idProfesor && a.IdPeriodo == idPeriodo && a.Activo == 1)
            .ToListAsync();

        var referenciaHistoricaIds = new HashSet<int>();
        var profesoresReferenciaMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        // 1b. En períodos históricos, si un docente nuevo (o con nuevas materias) consulta un período anterior,
        // mostrar en modo solo lectura los documentos históricos de sus asignaturas del período activo.
        if (esPeriodoHistorico && !string.IsNullOrWhiteSpace(periodoActivoId))
        {
            var misAsignaturaIdsActivas = await _context.AsignacionesProfesores
                .AsNoTracking()
                .Where(a => a.IdProfesor == idProfesor && a.IdPeriodo == periodoActivoId && a.Activo == 1 && a.ExtraCurricular != 1)
                .Select(a => a.IdAsignatura)
                .Distinct()
                .ToListAsync();

            var asignaturasYaCubiertas = asignaciones.Select(a => a.IdAsignatura).ToHashSet();
            var asignaturasFaltantes = misAsignaturaIdsActivas.Where(id => !asignaturasYaCubiertas.Contains(id)).ToList();

            if (asignaturasFaltantes.Count > 0)
            {
                var candidatasHistoricas = await _context.AsignacionesProfesores
                    .AsNoTracking()
                    .Where(a => a.IdPeriodo == idPeriodo
                        && a.Activo == 1
                        && a.ExtraCurricular != 1
                        && a.IdProfesor != idProfesor
                        && asignaturasFaltantes.Contains(a.IdAsignatura))
                    .ToListAsync();

                if (candidatasHistoricas.Count > 0)
                {
                    var candIds = candidatasHistoricas.Select(c => c.IdAsignacion).ToList();
                    var peasCand = await _context.DocPeas
                        .AsNoTracking()
                        .Where(p => p.IdAsignacion.HasValue && candIds.Contains(p.IdAsignacion.Value) && p.Activo)
                        .Select(p => new { IdAsignacion = p.IdAsignacion!.Value, p.Estado })
                        .ToListAsync();
                    var peaEstadoPorAsig = peasCand
                        .GroupBy(p => p.IdAsignacion)
                        .ToDictionary(g => g.Key, g => g.First().Estado);

                    var expsCand = await _context.DocExpedientesCurriculares
                        .AsNoTracking()
                        .Where(e => e.IdAsignacion.HasValue && candIds.Contains(e.IdAsignacion.Value))
                        .Select(e => e.IdAsignacion!.Value)
                        .ToListAsync();
                    var expSet = expsCand.ToHashSet();

                    var seleccionadas = candidatasHistoricas
                        .GroupBy(c => c.IdAsignatura)
                        .Select(g => g
                            .OrderByDescending(c => peaEstadoPorAsig.TryGetValue(c.IdAsignacion, out var st) && (st == "Aprobado" || st == "Publicado") ? 3
                                : peaEstadoPorAsig.ContainsKey(c.IdAsignacion) ? 2
                                : expSet.Contains(c.IdAsignacion) ? 1 : 0)
                            .ThenByDescending(c => c.IdAsignacion)
                            .First())
                        .ToList();

                    foreach (var sel in seleccionadas)
                    {
                        asignaciones.Add(sel);
                        referenciaHistoricaIds.Add(sel.IdAsignacion);
                    }

                    var profIds = seleccionadas.Select(s => s.IdProfesor).Where(p => !string.IsNullOrWhiteSpace(p)).Distinct().ToList();
                    if (profIds.Count > 0)
                    {
                        var profs = await _context.Profesores.AsNoTracking()
                            .Where(p => profIds.Contains(p.IdProfesor))
                            .ToListAsync();
                        foreach (var pr in profs)
                        {
                            var nombre = $"{pr.Nombres} {pr.Apellidos}".Trim();
                            if (!string.IsNullOrWhiteSpace(nombre))
                                profesoresReferenciaMap[pr.IdProfesor] = nombre;
                        }
                    }
                }
            }
        }

        if (!asignaciones.Any())
            return new List<DocenteAsignaturaDto>();

        var asignaturaIds = asignaciones.Select(a => a.IdAsignatura).Distinct().ToList();
        var nivelIds = asignaciones.Select(a => a.IdNivel).Distinct().ToList();
        var modalidadIds = asignaciones.Select(a => a.IdModalidad).Distinct().ToList();

        var asignaturasList = await _context.Asignaturas.AsNoTracking()
            .Where(a => asignaturaIds.Contains(a.IdAsignatura))
            .ToListAsync();
        var asignaturasMap = asignaturasList
            .GroupBy(a => a.IdAsignatura)
            .ToDictionary(g => g.Key, g => g.First());

        var cursosList = await _context.Cursos.AsNoTracking()
            .Where(c => nivelIds.Contains(c.IdNivel))
            .ToListAsync();
        var cursosMap = cursosList
            .GroupBy(c => c.IdNivel)
            .ToDictionary(g => g.Key, g => g.First());

        var catalogo = GetCatalogoResolver();
        var carreraIds = cursosMap.Values.Select(c => c.IdCarrera).Distinct().ToList();
        var carrerasMap = await catalogo.GetCarrerasMapAsync(incluirInactivas: true);
        var modalidadesMap = await catalogo.GetModalidadesMapAsync(incluirInactivas: true);

        var mallasPeriodo = await (
            from mp in _context.MallasPeriodos.AsNoTracking()
            join m in _context.Mallas.AsNoTracking() on mp.IdMalla equals m.IdMalla
            where mp.IdPeriodo == idPeriodo
                  && nivelIds.Contains(mp.IdNivel)
                  && carreraIds.Contains(m.IdCarrera)
            select new { mp.IdNivel, mp.IdMalla, m.IdCarrera })
            .ToListAsync();
        var mallasDeCarreras = await _context.Mallas.AsNoTracking()
            .Where(m => carreraIds.Contains(m.IdCarrera))
            .ToListAsync();
        var mallasActivas = mallasDeCarreras.Where(m => m.Activa == true).ToList();
        var mallaIds = mallasDeCarreras.Select(m => m.IdMalla).Distinct().ToList();
        var mallasRelevantes = mallasDeCarreras;
        var detallesMalla = await _context.DetalleMallas.AsNoTracking()
            .Where(d => mallaIds.Contains(d.IdMalla)
                        && asignaturaIds.Contains(d.IdAsignatura)
                        && d.Anulada != true)
            .ToListAsync();
        var tiposAsignaturaMap = await catalogo.GetTiposAsignaturaMapAsync(incluirInactivas: true);

        var detalleIds = detallesMalla.Select(d => d.IdDetalleMalla).ToList();
        var prerequisitos = await _context.Prerequisitos.AsNoTracking()
            .Where(p => detalleIds.Contains(p.IdDetalleMalla) && p.Activa == 1)
            .ToListAsync();
        var prerequisitoIds = prerequisitos.Select(p => p.IdAsignatura).Distinct().ToList();
        var prerequisitoList = await _context.Asignaturas.AsNoTracking()
            .Where(a => prerequisitoIds.Contains(a.IdAsignatura))
            .ToListAsync();
        var prerequisitoNombres = prerequisitoList
            .GroupBy(a => a.IdAsignatura)
            .ToDictionary(g => g.Key, g => g.First().Asignatura1 ?? g.First().Codigo ?? string.Empty);

        var periodo = await _periodoResolver.GetPeriodoByIdAsync(idPeriodo);

        // Consultar estado real de PEAs existentes para estas asignaciones
        var asignacionIds = asignaciones.Select(a => a.IdAsignacion).ToList();
        var peasList = await _context.DocPeas.AsNoTracking()
            .Where(p => p.IdAsignacion.HasValue && asignacionIds.Contains(p.IdAsignacion.Value) && p.Activo)
            .ToListAsync();
        var peasExistentes = peasList
            .GroupBy(p => p.IdAsignacion!.Value)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(p => p.Version).First());

        // Auto-aprovisionar PEA oficial únicamente en el período activo (nunca mutar períodos históricos)
        var missingAsignaciones = !esPeriodoHistorico
            ? asignaciones
                .Where(a => a.ExtraCurricular != 1 && !peasExistentes.ContainsKey(a.IdAsignacion))
                .ToList()
            : new List<dosier_infrastructure.data.models.AsignacionesProfesore>();

        if (missingAsignaciones.Any())
        {
            try
            {
                using var scope = _serviceProvider.CreateScope();
                var peaService = scope.ServiceProvider.GetService<dosier_application.Curriculum.Interfaces.IPeaService>();
                if (peaService != null)
                {
                    foreach (var missing in missingAsignaciones)
                    {
                        try
                        {
                            var newPea = await peaService.CrearDesdeAsignacionAsync(missing.IdAsignacion, idProfesor);
                            if (newPea != null && !string.IsNullOrWhiteSpace(newPea.Uuid))
                            {
                                var createdEntity = await _context.DocPeas.AsNoTracking()
                                    .FirstOrDefaultAsync(p => p.IdPea == newPea.IdPea);
                                if (createdEntity != null)
                                {
                                    peasExistentes[missing.IdAsignacion] = createdEntity;
                                }
                            }
                        }
                        catch (Exception exMissing)
                        {
                            _logger.LogWarning(exMissing, "Auto-aprovisionamiento diferido para asignación {IdAsignacion}", missing.IdAsignacion);
                        }
                    }
                }
            }
            catch (Exception exScope)
            {
                _logger.LogWarning(exScope, "No se pudo completar el auto-aprovisionamiento de PEAs para el docente {IdProfesor}", idProfesor);
            }
        }

        var expedientesExistentes = (await _context.DocExpedientesCurriculares
            .AsNoTracking()
            .Where(e => e.IdAsignacion.HasValue && asignacionIds.Contains(e.IdAsignacion.Value))
            .Select(e => new { IdAsignacion = e.IdAsignacion!.Value, e.IdExpediente })
            .ToListAsync())
            .GroupBy(e => e.IdAsignacion)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.IdExpediente).First().IdExpediente);

        // Métricas multi-documento del portafolio por expediente (1 sola consulta por lote)
        var totalPlantillasAsignatura = await _context.DocumentTemplates
            .AsNoTracking()
            .CountAsync(t => t.IsActive && t.ScopeType == "ASIGNATURA");

        var allExpedienteIds = expedientesExistentes.Values
            .Concat(peasExistentes.Values.Where(p => p.IdExpediente.HasValue).Select(p => p.IdExpediente!.Value))
            .Distinct()
            .ToList();

        var instanciasPorExpediente = allExpedienteIds.Count > 0
            ? (await _context.DocumentInstances
                .AsNoTracking()
                .Where(i => i.IdExpediente.HasValue
                    && allExpedienteIds.Contains(i.IdExpediente.Value)
                    && i.State != Dosier.Domain.Common.Documents.DocumentState.Annulled)
                .Select(i => new { IdExpediente = i.IdExpediente!.Value, i.TemplateCode, i.WorkflowState })
                .ToListAsync())
                .GroupBy(i => i.IdExpediente)
                .ToDictionary(g => g.Key, g => g.Select(x => (x.TemplateCode, x.WorkflowState)).ToList())
            : new Dictionary<int, List<(string TemplateCode, string WorkflowState)>>();

        var result = new List<DocenteAsignaturaDto>();

        foreach (var asig in asignaciones)
        {
            if (!cursosMap.TryGetValue(asig.IdNivel, out var curso)
                || !carrerasMap.TryGetValue(curso.IdCarrera, out var carrera)
                || !asignaturasMap.TryGetValue(asig.IdAsignatura, out var asignatura))
                continue;

            modalidadesMap.TryGetValue(asig.IdModalidad, out var modalidad);
            var mallaPeriodo = mallasPeriodo.FirstOrDefault(m =>
                m.IdNivel == asig.IdNivel && m.IdCarrera == carrera.IdCarrera);
            var malla = mallaPeriodo == null
                ? mallasActivas.FirstOrDefault(m => m.IdCarrera == carrera.IdCarrera)
                : mallasRelevantes.FirstOrDefault(m => m.IdMalla == mallaPeriodo.IdMalla);

            dosier_infrastructure.data.models.DetalleMalla? detalle = null;
            if (malla != null)
            {
                detalle = detallesMalla.FirstOrDefault(d =>
                    d.IdMalla == malla.IdMalla && d.IdAsignatura == asig.IdAsignatura);
            }

            // Fallback resiliente a cualquier malla histórica de la carrera que cubra la materia
            if (detalle == null)
            {
                var alternative = (from d in detallesMalla
                                   join m in mallasDeCarreras on d.IdMalla equals m.IdMalla
                                   where m.IdCarrera == carrera.IdCarrera
                                         && d.IdAsignatura == asig.IdAsignatura
                                   orderby (d.IdNivel == asig.IdNivel ? 1 : 0) descending, m.Activa descending, m.Vigencia descending, m.IdMalla descending
                                   select new { Detail = d, Grid = m }).FirstOrDefault();

                if (alternative != null)
                {
                    detalle = alternative.Detail;
                    malla = alternative.Grid;
                }
            }

            // Si es actividad de acompañamiento o extracurricular (ej. PAIT, Clubes), proveer contexto seguro sin descartar
            var isExtra = (asignatura.ExtraCurricular == 1) || (asig.ExtraCurricular == 1) || (detalle == null);
            if (isExtra && detalle == null)
            {
                result.Add(new DocenteAsignaturaDto
                {
                    IdAsignacion = asig.IdAsignacion,
                    IdAsignatura = asignatura.IdAsignatura,
                    CodigoAsignatura = asignatura.Codigo,
                    NombreAsignatura = asignatura.Asignatura1,

                    IdCarrera = carrera.IdCarrera,
                    CodigoCarrera = !string.IsNullOrWhiteSpace(carrera.AliasCarrera) ? carrera.AliasCarrera : carrera.CodigoCases,
                    NombreCarrera = carrera.Nombre,
                    AliasCarrera = carrera.AliasCarrera,

                    IdPeriodo = asig.IdPeriodo,
                    DetallePeriodo = periodo?.Detalle,

                    IdModalidad = asig.IdModalidad,
                    NombreModalidad = !string.IsNullOrWhiteSpace(modalidad?.Nombre)
                        ? modalidad.Nombre
                        : (asig.IdModalidad == 2 || asig.IdModalidad == 3 ? "En línea" : "Presencial"),

                    IdNivel = asig.IdNivel,
                    NombreNivel = curso.Nivel ?? $"Nivel {asig.IdNivel}",
                    Paralelo = asig.Paralelo,

                    IdMalla = 0,
                    IdDetalleMalla = 0,
                    FuenteMalla = "actividad_institucional",

                    HorasTotales = (int)(asig.NumeroHoras ?? 0),
                    HorasDocencia = asig.NumeroHoras ?? 0,
                    HorasPracticoExperimental = asig.HorasPracticoExperimental ?? 0,
                    HorasAutonomo = 0,
                    Creditos = 0,
                    HorasSemanales = asig.NumeroHoras,
                    EsExtracurricular = true,
                    UnidadOrganizacionCurricular = "Acompañamiento",

                    Prerrequisitos = new List<string>(),
                    AdvertenciasContexto = new List<string> { "Actividad de acompañamiento institucional; no requiere formulación de PEA microcurricular." },

                    EstadoPea = "NoAplica",
                    EstadoPortafolio = "NoAplica",
                    IdPea = null,
                    UuidPea = null,
                    VersionPea = null,
                    EsPeriodoHistorico = esPeriodoHistorico,
                    EsReferenciaHistorica = referenciaHistoricaIds.Contains(asig.IdAsignacion),
                    NombreDocenteTitular = referenciaHistoricaIds.Contains(asig.IdAsignacion) && profesoresReferenciaMap.TryGetValue(asig.IdProfesor, out var docRefExtra)
                        ? docRefExtra
                        : null
                });
                continue;
            }

            if (malla == null || detalle == null)
                continue;

            tiposAsignaturaMap.TryGetValue(detalle.IdTipoAsignatura, out var tipoAsignatura);
            var resolvedHours = DetalleMallaHoursHelper.ResolvePeriodHours(detalle);
            var horasTotales = resolvedHours.TotalHoras;
            var creditos = detalle.Creditos ?? 0;
            var horasDocencia = resolvedHours.HorasDocente;
            var horasApe = resolvedHours.HorasPracticoExperimental;
            var horasAutonomo = resolvedHours.HorasAutonomas;
            if (horasTotales > 0 && !resolvedHours.HasBreakdown)
            {
                var weeklyHours = asig.NumeroHoras ?? 0m;
                if (weeklyHours > 0m && (weeklyHours * 16m) < horasTotales)
                {
                    horasDocencia = weeklyHours * 16m;
                    var remaining = horasTotales - horasDocencia;
                    horasApe = Math.Floor(remaining / 2m);
                }
                else
                {
                    var third = Math.Floor((decimal)horasTotales / 3m);
                    horasDocencia = third;
                    horasApe = third;
                }
                horasAutonomo = Math.Max(0m, horasTotales - horasDocencia - horasApe);
            }
            var prereqList = prerequisitos
                .Where(p => p.IdDetalleMalla == detalle.IdDetalleMalla)
                .Select(p => prerequisitoNombres.GetValueOrDefault(p.IdAsignatura))
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .Cast<string>()
                .ToList();
            var source = mallaPeriodo == null ? (malla.Activa == true ? "malla_activa_fallback" : "malla_historica_fallback") : "mallas_periodos";
            var warnings = mallaPeriodo == null
                ? new List<string> { $"SIGAFI no tiene una malla asociada al periodo y nivel; se vinculó a '{malla.Descripcion ?? malla.IdMalla.ToString()}'." }
                : new List<string>();

            peasExistentes.TryGetValue(asig.IdAsignacion, out var peaExistente);
            int? resolvedIdExpediente = expedientesExistentes.TryGetValue(asig.IdAsignacion, out var idExp)
                ? idExp
                : peaExistente?.IdExpediente;

            // Calcular métricas y estado agregado del portafolio completo de la asignatura
            var docEstados = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (resolvedIdExpediente.HasValue && instanciasPorExpediente.TryGetValue(resolvedIdExpediente.Value, out var instList))
            {
                foreach (var inst in instList)
                {
                    string code = inst.TemplateCode ?? "";
                    string wf = inst.WorkflowState ?? "Borrador";
                    if (!string.IsNullOrWhiteSpace(code))
                    {
                        docEstados[code] = wf;
                    }
                }
            }
            if (!docEstados.ContainsKey("PEA_OFICIAL") && peaExistente != null && !string.IsNullOrWhiteSpace(peaExistente.Estado))
            {
                docEstados["PEA_OFICIAL"] = peaExistente.Estado;
            }

            int docsRequeridos = totalPlantillasAsignatura > 0 ? totalPlantillasAsignatura : 1;
            int docsCreados = docEstados.Count;
            int docsAprobados = docEstados.Values.Count(s =>
                string.Equals(s, "Aprobado", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(s, "Publicado", StringComparison.OrdinalIgnoreCase));
            int docsObservados = docEstados.Values.Count(s =>
                string.Equals(s, "Observado", StringComparison.OrdinalIgnoreCase));
            int docsEnRevision = docEstados.Values.Count(s =>
                string.Equals(s, "EnRevision", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(s, "Corregido", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(s, "RevisadoCoord", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(s, "RevisadoAcad", StringComparison.OrdinalIgnoreCase));

            string estadoPortafolio;
            if (docsObservados > 0)
                estadoPortafolio = "Observado";
            else if (docsRequeridos > 0 && docsAprobados >= docsRequeridos)
                estadoPortafolio = "Aprobado";
            else if (docsEnRevision > 0 && docsCreados >= docsRequeridos)
                estadoPortafolio = "EnRevision";
            else if (docsCreados > 0)
                estadoPortafolio = "EnProgreso";
            else
                estadoPortafolio = "SinIniciar";

            result.Add(new DocenteAsignaturaDto
            {
                IdAsignacion = asig.IdAsignacion,
                IdAsignatura = asignatura.IdAsignatura,
                CodigoAsignatura = asignatura.Codigo,
                NombreAsignatura = asignatura.Asignatura1,

                IdCarrera = carrera.IdCarrera,
                CodigoCarrera = !string.IsNullOrWhiteSpace(carrera.AliasCarrera) ? carrera.AliasCarrera : carrera.CodigoCases,
                NombreCarrera = carrera.Nombre,
                AliasCarrera = carrera.AliasCarrera,

                IdPeriodo = asig.IdPeriodo,
                DetallePeriodo = periodo?.Detalle,

                IdModalidad = asig.IdModalidad,
                NombreModalidad = !string.IsNullOrWhiteSpace(modalidad?.Nombre)
                    ? modalidad.Nombre
                    : (asig.IdModalidad == 2 || asig.IdModalidad == 3 ? "En línea" : "Presencial"),

                IdNivel = asig.IdNivel,
                NombreNivel = curso.Nivel ?? $"Nivel {asig.IdNivel}",
                Paralelo = asig.Paralelo,

                IdMalla = malla.IdMalla,
                IdDetalleMalla = detalle.IdDetalleMalla,
                FuenteMalla = source,

                HorasTotales = horasTotales,
                HorasDocencia = horasDocencia,
                HorasPracticoExperimental = horasApe,
                HorasAutonomo = horasAutonomo,
                Creditos = creditos,
                HorasSemanales = asig.NumeroHoras,
                EsExtracurricular = (asignatura.ExtraCurricular == 1) || (asig.ExtraCurricular == 1),
                UnidadOrganizacionCurricular = AcademicContextResolver.NormalizarUnidadOrganizacion(tipoAsignatura?.Nombre, detalle.Tipo),

                Prerrequisitos = prereqList,
                AdvertenciasContexto = warnings,

                // Estado oficial del PEA y expediente curricular vinculado a la asignación
                EstadoPea = peaExistente?.Estado ?? "NoIniciado",
                IdPea = peaExistente?.IdPea,
                UuidPea = peaExistente?.Uuid,
                VersionPea = peaExistente?.Version,
                IdExpediente = resolvedIdExpediente,

                EstadoPortafolio = estadoPortafolio,
                DocumentosRequeridos = docsRequeridos,
                DocumentosCreados = docsCreados,
                DocumentosAprobados = docsAprobados,
                DocumentosObservados = docsObservados,
                DocumentosEnRevision = docsEnRevision,
                EsPeriodoHistorico = esPeriodoHistorico,
                EsReferenciaHistorica = referenciaHistoricaIds.Contains(asig.IdAsignacion),
                NombreDocenteTitular = referenciaHistoricaIds.Contains(asig.IdAsignacion) && profesoresReferenciaMap.TryGetValue(asig.IdProfesor, out var docRef)
                    ? docRef
                    : null
            });
        }

        return result.OrderBy(r => r.NombreCarrera).ThenBy(r => r.NombreNivel).ThenBy(r => r.NombreAsignatura).ToList();
    }

    public async Task<CurriculoAsignaturaDetalleDto?> GetCurriculoAsignaturaAsync(int idAsignatura, int idCarrera)
    {
        var asignatura = await _context.Asignaturas.AsNoTracking().FirstOrDefaultAsync(a => a.IdAsignatura == idAsignatura);
        if (asignatura == null) return null;

        var catalogo = GetCatalogoResolver();
        var carrera = await catalogo.GetCarreraByIdAsync(idCarrera);
        if (carrera == null) return null;
        var mallaActiva = await _context.Mallas.AsNoTracking().FirstOrDefaultAsync(m => m.IdCarrera == idCarrera && m.Activa == true);

        DetalleMalla? detalle = null;
        if (mallaActiva != null)
        {
            detalle = await _context.DetalleMallas
                .AsNoTracking()
                .FirstOrDefaultAsync(d => d.IdMalla == mallaActiva.IdMalla && d.IdAsignatura == idAsignatura && d.Anulada != true);
        }

        Curso? curso = null;
        if (detalle != null)
        {
            curso = await _context.Cursos.AsNoTracking().FirstOrDefaultAsync(c => c.IdNivel == detalle.IdNivel);
        }

        dosier_application.Academico.Dtos.TipoAsignaturaAcademicoDto? tipoAsig = null;
        if (detalle != null)
        {
            var tiposMap = await catalogo.GetTiposAsignaturaMapAsync(incluirInactivas: true);
            tiposMap.TryGetValue(detalle.IdTipoAsignatura, out tipoAsig);
        }

        var prerequisitosItems = new List<PrerrequisitoItemDto>();
        if (detalle != null)
        {
            var prereqEntities = await _context.Prerequisitos
                .AsNoTracking()
                .Where(p => p.IdDetalleMalla == detalle.IdDetalleMalla && p.Activa == 1)
                .ToListAsync();

            var prereqAsigIds = prereqEntities.Select(p => p.IdAsignatura).ToList();
            var prereqAsignaturas = await _context.Asignaturas
                .AsNoTracking()
                .Where(a => prereqAsigIds.Contains(a.IdAsignatura))
                .ToListAsync();

            prerequisitosItems = prereqAsignaturas.Select(a => new PrerrequisitoItemDto
            {
                IdAsignatura = a.IdAsignatura,
                Codigo = a.Codigo,
                Asignatura = a.Asignatura1
            }).ToList();
        }

        var resolvedDetalle = DetalleMallaHoursHelper.ResolvePeriodHours(detalle);
        var horasTotales = resolvedDetalle.TotalHoras;
        var horasDocencia = resolvedDetalle.HorasDocente;
        var horasApe = resolvedDetalle.HorasPracticoExperimental;
        var horasAutonomo = resolvedDetalle.HorasAutonomas;
        if (horasTotales > 0 && !resolvedDetalle.HasBreakdown)
        {
            var third = Math.Floor((decimal)horasTotales / 3m);
            horasDocencia = third;
            horasApe = third;
            horasAutonomo = Math.Max(0m, (decimal)horasTotales - (horasDocencia + horasApe));
        }

        return new CurriculoAsignaturaDetalleDto
        {
            IdAsignatura = asignatura.IdAsignatura,
            CodigoAsignatura = asignatura.Codigo,
            NombreAsignatura = asignatura.Asignatura1,

            IdCarrera = idCarrera,
            NombreCarrera = carrera.Nombre,
            CodigoCases = !string.IsNullOrWhiteSpace(carrera.CodigoOficial) ? carrera.CodigoOficial : carrera.AliasCarrera,

            IdNivel = detalle?.IdNivel ?? 0,
            Nivel = curso?.Nivel,

            HorasTotales = horasTotales,
            HorasDocencia = horasDocencia,
            HorasPracticoExperimental = horasApe,
            HorasAutonomo = horasAutonomo,
            Creditos = detalle?.Creditos ?? 0,
            UnidadOrganizacionCurricular = AcademicContextResolver.NormalizarUnidadOrganizacion(tipoAsig?.Nombre, detalle?.Tipo),
            DescripcionMalla = mallaActiva?.Descripcion,

            Prerrequisitos = prerequisitosItems
        };
    }
}
