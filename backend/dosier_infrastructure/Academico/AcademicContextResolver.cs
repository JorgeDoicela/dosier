using dosier_application.Academico;
using dosier_application.Academico.Dtos;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace dosier_infrastructure.Academico;

public class AcademicContextResolver : IAcademicContextResolver
{
    private readonly DosierContext _context;
    private readonly ILogger<AcademicContextResolver> _logger;
    private readonly ICatalogoAcademicoResolver? _catalogoResolver;
    private readonly IPeriodoInstitucionalResolver? _periodoResolver;

    public AcademicContextResolver(
        DosierContext context,
        ILogger<AcademicContextResolver> logger,
        ICatalogoAcademicoResolver? catalogoResolver = null,
        IPeriodoInstitucionalResolver? periodoResolver = null)
    {
        _context = context;
        _logger = logger;
        _catalogoResolver = catalogoResolver;
        _periodoResolver = periodoResolver;
    }

    private ICatalogoAcademicoResolver GetCatalogoResolver() =>
        _catalogoResolver ?? new CatalogoAcademicoResolver(_context);

    private IPeriodoInstitucionalResolver GetPeriodoResolver() =>
        _periodoResolver ?? new PeriodoInstitucionalResolver(
            _context,
            Microsoft.Extensions.Logging.Abstractions.NullLogger<PeriodoInstitucionalResolver>.Instance);

    public async Task<AcademicContextDto?> ResolveByAssignmentAsync(
        int idAsignacion,
        string? expectedProfessorId = null,
        CancellationToken cancellationToken = default)
    {
        var assignment = await _context.AsignacionesProfesores
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.IdAsignacion == idAsignacion && a.Activo == 1, cancellationToken);

        if (assignment == null ||
            (!string.IsNullOrWhiteSpace(expectedProfessorId) && assignment.IdProfesor != expectedProfessorId))
        {
            return null;
        }

        var course = await _context.Cursos.AsNoTracking()
            .FirstOrDefaultAsync(c => c.IdNivel == assignment.IdNivel, cancellationToken);
        if (course == null) return null;

        var catalogo = GetCatalogoResolver();
        var career = await catalogo.GetCarreraByIdAsync(course.IdCarrera, cancellationToken);
        if (career == null) return null;

        var mappedGridId = await (
            from mp in _context.MallasPeriodos.AsNoTracking()
            join m in _context.Mallas.AsNoTracking() on mp.IdMalla equals m.IdMalla
            where mp.IdPeriodo == assignment.IdPeriodo
                  && mp.IdNivel == assignment.IdNivel
                  && m.IdCarrera == career.IdCarrera
            select (int?)m.IdMalla)
            .FirstOrDefaultAsync(cancellationToken);

        var source = "mallas_periodos";
        var gridId = mappedGridId;
        var warnings = new List<string>();

        if (gridId == null)
        {
            source = "malla_activa_fallback";
            gridId = await _context.Mallas.AsNoTracking()
                .Where(m => m.IdCarrera == career.IdCarrera && m.Activa == true)
                .OrderByDescending(m => m.IdMalla)
                .Select(m => (int?)m.IdMalla)
                .FirstOrDefaultAsync(cancellationToken);
            warnings.Add("SIGAFI no tiene una malla asociada al periodo y nivel; se uso la malla activa de la carrera.");
        }

        if (gridId == null) return null;

        var grid = await _context.Mallas.AsNoTracking()
            .FirstAsync(m => m.IdMalla == gridId.Value, cancellationToken);
        var detail = await _context.DetalleMallas.AsNoTracking()
            .FirstOrDefaultAsync(d => d.IdMalla == grid.IdMalla
                                      && d.IdAsignatura == assignment.IdAsignatura
                                      && d.Anulada != true,
                cancellationToken);

        // Fallback resiliente: Si la asignatura no se encuentra en la malla activa/seleccionada,
        // buscarla en cualquier malla histórica de la carrera que cubra la materia
        if (detail == null)
        {
            var alternativeGridDetail = await (
                from d in _context.DetalleMallas.AsNoTracking()
                join m in _context.Mallas.AsNoTracking() on d.IdMalla equals m.IdMalla
                where m.IdCarrera == career.IdCarrera
                      && d.IdAsignatura == assignment.IdAsignatura
                      && d.Anulada != true
                orderby (d.IdNivel == assignment.IdNivel ? 1 : 0) descending, m.Activa descending, m.Vigencia descending, m.IdMalla descending
                select new { Detail = d, Grid = m })
                .FirstOrDefaultAsync(cancellationToken);

            if (alternativeGridDetail != null)
            {
                detail = alternativeGridDetail.Detail;
                grid = alternativeGridDetail.Grid;
                gridId = grid.IdMalla;
                source = "malla_historica_fallback";
                warnings.Add($"SIGAFI no tiene esta asignatura en la malla activa actual. Se vinculó automáticamente a la versión de malla '{grid.Descripcion ?? grid.IdMalla.ToString()}'.");
            }
        }

        if (detail == null)
        {
            // Si es actividad de acompañamiento o extracurricular (ej. PAIT, Clubes), proveer contexto seguro
            var isExtra = (assignment.ExtraCurricular == 1);
            if (isExtra)
            {
                var extraSubject = await _context.Asignaturas.AsNoTracking()
                    .FirstOrDefaultAsync(a => a.IdAsignatura == assignment.IdAsignatura, cancellationToken);
                var modalidadesMapExtra = await catalogo.GetModalidadesMapAsync(incluirInactivas: true, cancellationToken);
                modalidadesMapExtra.TryGetValue(assignment.IdModalidad, out var extraModality);
                var extraSection = await _context.Secciones.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.IdSeccion == assignment.IdSeccion, cancellationToken);
                var extraPeriodNombre = await GetPeriodoResolver().GetNombrePeriodoAsync(assignment.IdPeriodo, cancellationToken);

                return new AcademicContextDto
                {
                    IdAsignacion = assignment.IdAsignacion,
                    IdProfesor = assignment.IdProfesor,
                    IdPeriodo = assignment.IdPeriodo,
                    NombrePeriodo = extraPeriodNombre ?? assignment.IdPeriodo,
                    IdCarrera = career.IdCarrera,
                    NombreCarrera = career.Nombre,
                    CodigoCarrera = !string.IsNullOrWhiteSpace(career.AliasCarrera) ? career.AliasCarrera : career.CodigoCases,
                    IdMalla = 0,
                    DescripcionMalla = "Actividad Institucional",
                    IdDetalleMalla = 0,
                    IdAsignatura = extraSubject?.IdAsignatura ?? assignment.IdAsignatura,
                    CodigoAsignatura = extraSubject?.Codigo,
                    NombreAsignatura = extraSubject?.Asignatura1 ?? "Actividad Institucional",
                    IdNivel = assignment.IdNivel,
                    NombreNivel = course.Nivel,
                    IdModalidad = assignment.IdModalidad,
                    NombreModalidad = extraModality?.Nombre,
                    IdSeccion = assignment.IdSeccion,
                    NombreSeccion = extraSection?.Nombre,
                    Paralelo = assignment.Paralelo,
                    HorasTotales = (int)(assignment.NumeroHoras ?? 0),
                    HorasDocencia = assignment.NumeroHoras ?? 0,
                    HorasPracticoExperimental = assignment.HorasPracticoExperimental ?? 0,
                    HorasAutonomo = 0,
                    Creditos = 0,
                    HorasSemanales = assignment.NumeroHoras,
                    EsExtracurricular = true,
                    UnidadOrganizacionCurricular = "Acompañamiento",
                    ModalidadAutorizada = true,
                    FuenteMalla = "actividad_extracurricular",
                    Advertencias = new List<string> { "Actividad de acompañamiento institucional; no requiere formulación de PEA microcurricular." }
                };
            }

            return null;
        }

        var subject = await _context.Asignaturas.AsNoTracking()
            .FirstOrDefaultAsync(a => a.IdAsignatura == assignment.IdAsignatura, cancellationToken);
        if (subject == null) return null;

        var modalidadesMap = await catalogo.GetModalidadesMapAsync(incluirInactivas: true, cancellationToken);
        modalidadesMap.TryGetValue(assignment.IdModalidad, out var modality);
        var section = await _context.Secciones.AsNoTracking()
            .FirstOrDefaultAsync(s => s.IdSeccion == assignment.IdSeccion, cancellationToken);
        var tiposMap = await catalogo.GetTiposAsignaturaMapAsync(incluirInactivas: true, cancellationToken);
        tiposMap.TryGetValue(detail.IdTipoAsignatura, out var subjectType);

        var configuredModalities = await _context.ModalidadesCarreras.AsNoTracking()
            .Where(mc => mc.IdCarrera == career.IdCarrera && mc.EsActivo == 1)
            .Select(mc => mc.IdModalidad)
            .ToListAsync(cancellationToken);
        var modalityAuthorized = configuredModalities.Count == 0 || configuredModalities.Contains(assignment.IdModalidad);
        if (!modalityAuthorized)
            warnings.Add("La modalidad de la asignacion no figura como activa para la carrera en SIGAFI.");

        var prerequisiteEntities = await _context.Prerequisitos.AsNoTracking()
            .Where(p => p.IdDetalleMalla == detail.IdDetalleMalla && p.Activa == 1)
            .ToListAsync(cancellationToken);
        var prerequisiteIds = prerequisiteEntities.Select(p => p.IdAsignatura).Distinct().ToList();
        var prerequisites = await _context.Asignaturas.AsNoTracking()
            .Where(a => prerequisiteIds.Contains(a.IdAsignatura))
            .Select(a => new PrerrequisitoItemDto
            {
                IdAsignatura = a.IdAsignatura,
                Codigo = a.Codigo,
                Asignatura = a.Asignatura1
            })
            .ToListAsync(cancellationToken);

        var resolvedHours = DetalleMallaHoursHelper.ResolvePeriodHours(detail);
        var totalHours = resolvedHours.TotalHoras;
        var credits = detail.Creditos ?? 0;
        if ((detail.Horas ?? 0) <= 0 && credits > 0)
        {
            warnings.Add($"SIGAFI no registraba horas totales; se pre-cargaron {totalHours} horas normativas según {credits} créditos (48h/crédito).");
        }

        var teachingHours = resolvedHours.HorasDocente;
        var practicalHours = resolvedHours.HorasPracticoExperimental;
        var autonomousHours = resolvedHours.HorasAutonomas;

        // Distribución inteligente y normativa CACES/CES alineada con la carga semanal del distributivo institucional (16 semanas de clase)
        if (totalHours > 0 && !resolvedHours.HasBreakdown)
        {
            var weeklyHours = assignment.NumeroHoras ?? 0m;
            if (weeklyHours > 0m && (weeklyHours * 16m) < totalHours)
            {
                teachingHours = weeklyHours * 16m;
                var remaining = totalHours - teachingHours;
                practicalHours = Math.Floor(remaining / 2m);
            }
            else
            {
                var third = Math.Floor((decimal)totalHours / 3m);
                teachingHours = third;
                practicalHours = third;
            }
            autonomousHours = Math.Max(0m, (decimal)totalHours - teachingHours - practicalHours);
        }

        var periodNombre = await GetPeriodoResolver().GetNombrePeriodoAsync(assignment.IdPeriodo, cancellationToken);

        _logger.LogDebug(
            "Contexto academico resuelto para asignacion {AssignmentId} mediante {GridSource}",
            idAsignacion,
            source);

        return new AcademicContextDto
        {
            IdAsignacion = assignment.IdAsignacion,
            IdProfesor = assignment.IdProfesor,
            IdPeriodo = assignment.IdPeriodo,
            NombrePeriodo = periodNombre ?? assignment.IdPeriodo,
            IdCarrera = career.IdCarrera,
            NombreCarrera = career.Nombre,
            CodigoCarrera = !string.IsNullOrWhiteSpace(career.AliasCarrera) ? career.AliasCarrera : career.CodigoCases,
            IdMalla = grid.IdMalla,
            DescripcionMalla = grid.Descripcion,
            IdDetalleMalla = detail.IdDetalleMalla,
            IdAsignatura = subject.IdAsignatura,
            CodigoAsignatura = subject.Codigo,
            NombreAsignatura = subject.Asignatura1,
            IdNivel = assignment.IdNivel,
            NombreNivel = course.Nivel,
            IdModalidad = assignment.IdModalidad,
            NombreModalidad = modality?.Nombre,
            IdSeccion = assignment.IdSeccion,
            NombreSeccion = section?.Nombre,
            Paralelo = assignment.Paralelo,
            HorasTotales = totalHours,
            HorasDocencia = teachingHours,
            HorasPracticoExperimental = practicalHours,
            HorasAutonomo = autonomousHours,
            Creditos = credits,
            HorasSemanales = assignment.NumeroHoras,
            EsExtracurricular = (subject.ExtraCurricular == 1) || (assignment.ExtraCurricular == 1),
            UnidadOrganizacionCurricular = NormalizarUnidadOrganizacion(subjectType?.Nombre, detail.Tipo),
            ModalidadAutorizada = modalityAuthorized,
            FuenteMalla = source,
            Prerrequisitos = prerequisites,
            Advertencias = warnings
        };
    }

    public static string NormalizarModalidad(string? modalidad)
    {
        if (string.IsNullOrWhiteSpace(modalidad)) return "Presencial";
        var upper = modalidad.Trim().ToUpperInvariant();
        if (upper.Contains("SEMI")) return "Semipresencial";
        if (upper.Contains("LINEA") || upper.Contains("LÍNEA") || upper.Contains("ONLINE") || upper.Contains("VIRTUAL")) return "En Línea";
        if (upper.Contains("HIBRID") || upper.Contains("HÍBRID")) return "Híbrida";
        if (upper.Contains("DUAL")) return "Dual";
        if (upper.Contains("PRESENCIAL")) return "Presencial";
        return modalidad.Trim();
    }

    public static string ResolverSiglaCarrera(string? aliasCarrera, string? codigoCases, string? nombreCarrera, string? modalidad = null)
    {
        var upperNombre = (nombreCarrera ?? string.Empty).Trim().ToUpperInvariant();
        if (upperNombre.Contains("SOFTWARE") && NormalizarModalidad(modalidad) == "En Línea")
        {
            return "DSL";
        }

        if (!string.IsNullOrWhiteSpace(aliasCarrera))
        {
            var cleanAlias = aliasCarrera.Trim().ToUpperInvariant();
            if (cleanAlias != "---" && !cleanAlias.Contains('-'))
            {
                return cleanAlias;
            }
        }

        if (upperNombre.Contains("GASTRONOM")) return "GT";
        if (upperNombre.Contains("SOFTWARE")) return "DS";
        if (upperNombre.Contains("DEPORTIV") || upperNombre.Contains("ENTRENAMIENTO")) return "ED";
        if (upperNombre.Contains("AUTOMOTRIZ") || upperNombre.Contains("MECANICA") || upperNombre.Contains("MECÁNICA")) return "MA";
        if (upperNombre.Contains("TRIBUTAR") || upperNombre.Contains("CONTABILIDAD")) return "CAT";
        if (upperNombre.Contains("TALENTO") || upperNombre.Contains("HUMANO")) return "ATH";
        if (upperNombre.Contains("GRAFICO") || upperNombre.Contains("GRÁFICO")) return "DG";
        if (upperNombre.Contains("INICIAL")) return "EI";
        if (upperNombre.Contains("MARKETING")) return "MKC";
        if (upperNombre.Contains("INCLUSIVA")) return "EIC";
        if (upperNombre.Contains("BASICA") || upperNombre.Contains("BÁSICA")) return "EB";
        if (upperNombre.Contains("TELECOMUNICACION") || upperNombre.Contains("REDES")) return "RT";
        if (upperNombre.Contains("ELECTRONIC") || upperNombre.Contains("ELECTRÓNIC")) return "ET";

        if (!string.IsNullOrWhiteSpace(codigoCases))
        {
            var cleanCases = codigoCases.Trim().ToUpperInvariant();
            if (cleanCases != "---" && !cleanCases.Contains('-'))
            {
                return cleanCases;
            }
        }

        return upperNombre.Length >= 3 ? upperNombre.Substring(0, 3) : string.Empty;
    }

    public static string NormalizarUnidadOrganizacion(string? tipoAsignatura, string? tipoCortoDetalle = null)
    {
        if (!string.IsNullOrWhiteSpace(tipoCortoDetalle))
        {
            var shortUpper = tipoCortoDetalle.Trim().ToUpperInvariant();
            if (shortUpper is "U" or "INTEGRACION" or "INTEGRACIÓN" or "TITULACION" or "TITULACIÓN")
                return "Unidad de Integración Curricular";
            if (shortUpper is "P" or "PROFESIONAL")
                return "Unidad Profesional";
            if (shortUpper is "B" or "BASICA" or "BÁSICA")
                return "Unidad Básica";
        }

        if (string.IsNullOrWhiteSpace(tipoAsignatura)) return "Unidad Profesional";
        var upper = tipoAsignatura.Trim().ToUpperInvariant();
        return upper switch
        {
            "B" or "BASICA" or "BÁSICA" or "UNIDAD BASICA" or "UNIDAD BÁSICA" => "Unidad Básica",
            "P" or "PROFESIONAL" or "UNIDAD PROFESIONAL" => "Unidad Profesional",
            "U" or "TITULACION" or "TITULACIÓN" or "INTEGRACION" or "INTEGRACIÓN" or "INTEGRACION CURRICULAR" or "INTEGRACIÓN CURRICULAR" or "UNIDAD DE INTEGRACION CURRICULAR" or "UNIDAD DE INTEGRACIÓN CURRICULAR" => "Unidad de Integración Curricular",
            "TRONCO COMUN" or "TRONCO COMÚN" => "Unidad Básica",
            _ => tipoAsignatura
        };
    }
}
