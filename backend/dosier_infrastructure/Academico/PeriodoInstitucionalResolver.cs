using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using dosier_application.Academico;
using dosier_application.Academico.Dtos;
using dosier_application.Common.Dtos;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Academico;

/// <summary>
/// Implementación de la Fuente Única de Verdad (SSOT) para la resolución de períodos académicos del ISTPET.
/// Centraliza la frontera de lectura sobre `sigafi_es.periodos` garantizando el aislamiento de la
/// Escuela de Conducción y la invariante matemática de un solo período activo a la vez.
/// Incorpora caché en memoria de alto rendimiento para eliminar consultas repetitivas a SIGAFI.
/// </summary>
public class PeriodoInstitucionalResolver : IPeriodoInstitucionalResolver
{
    private readonly DosierContext _context;
    private readonly IMemoryCache? _cache;
    private readonly ILogger<PeriodoInstitucionalResolver> _logger;
    private const string CacheKeyPeriodos = "dosier_periodos_institucionales_ssot_v1";
    private const string CacheKeyConfigPeriodos = "dosier_periodos_visibilidad_config_v1";
    public const string ConfigKeyMaxVisibles = "Periodos.MaxVisibles";
    public const string ConfigKeyMostrarFuturos = "Periodos.MostrarFuturos";
    public const string ConfigKeyDeshabilitadosJson = "Periodos.DeshabilitadosJson";
    private static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(10);

    public PeriodoInstitucionalResolver(
        DosierContext context, 
        ILogger<PeriodoInstitucionalResolver> logger,
        IMemoryCache? cache = null)
    {
        _context = context;
        _logger = logger;
        _cache = cache;
    }

    public async Task<PeriodoAcademicoDto?> GetPeriodoActivoAsync(CancellationToken cancellationToken = default)
    {
        var periodos = await GetPeriodosInstitucionalesAsync(limite: null, incluirFuturos: true, cancellationToken);
        return periodos.FirstOrDefault(p => p.EsActivo) ?? periodos.FirstOrDefault();
    }

    public async Task<string> GetIdPeriodoActivoAsync(CancellationToken cancellationToken = default)
    {
        var activo = await GetPeriodoActivoAsync(cancellationToken);
        if (activo == null || string.IsNullOrWhiteSpace(activo.IdPeriodo))
        {
            _logger.LogWarning("No se encontró ningún período académico institucional activo en SIGAFI.");
            return string.Empty;
        }
        return activo.IdPeriodo;
    }

    public Task<List<PeriodoAcademicoDto>> GetPeriodosInstitucionalesAsync(int? limite = null, CancellationToken cancellationToken = default)
        => GetPeriodosInstitucionalesAsync(limite, incluirFuturos: false, cancellationToken);

    public async Task<List<PeriodoAcademicoDto>> GetPeriodosInstitucionalesAsync(int? limite, bool incluirFuturos, CancellationToken cancellationToken = default)
    {
        List<PeriodoAcademicoDto> listaCompleta;

        if (_cache != null && _cache.TryGetValue(CacheKeyPeriodos, out List<PeriodoAcademicoDto>? cachedList) && cachedList != null)
        {
            listaCompleta = cachedList;
        }
        else
        {
            listaCompleta = await ConsultarPeriodosDesdeBaseDatosAsync(cancellationToken);
            if (_cache != null && listaCompleta.Any())
            {
                _cache.Set(CacheKeyPeriodos, listaCompleta, CacheDuration);
            }
        }

        IEnumerable<PeriodoAcademicoDto> filtrados = listaCompleta;
        if (!incluirFuturos)
        {
            var activo = listaCompleta.FirstOrDefault(p => p.EsActivo);
            if (activo?.FechaInicial != null)
            {
                var fechaActivo = activo.FechaInicial.Value;
                filtrados = listaCompleta.Where(p =>
                    p.EsActivo || !p.FechaInicial.HasValue || p.FechaInicial.Value <= fechaActivo);
            }
        }

        if (limite.HasValue && limite.Value > 0)
        {
            return filtrados.Take(limite.Value).ToList();
        }

        return filtrados.ToList();
    }

    public async Task<PeriodoAcademicoDto?> GetPeriodoByIdAsync(string? idPeriodo, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(idPeriodo)) return null;
        var map = await GetPeriodosMapAsync(cancellationToken);
        return map.TryGetValue(idPeriodo.Trim(), out var periodo) ? periodo : null;
    }

    public async Task<string?> GetNombrePeriodoAsync(string? idPeriodo, CancellationToken cancellationToken = default)
    {
        var periodo = await GetPeriodoByIdAsync(idPeriodo, cancellationToken);
        return string.IsNullOrWhiteSpace(periodo?.Detalle) ? null : periodo.Detalle;
    }

    public async Task<IReadOnlyDictionary<string, PeriodoAcademicoDto>> GetPeriodosMapAsync(CancellationToken cancellationToken = default)
    {
        var periodos = await GetPeriodosInstitucionalesAsync(limite: null, incluirFuturos: true, cancellationToken);
        var map = new Dictionary<string, PeriodoAcademicoDto>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in periodos)
        {
            if (!string.IsNullOrWhiteSpace(p.IdPeriodo))
            {
                map[p.IdPeriodo.Trim()] = p;
            }
        }
        return map;
    }

    public async Task<bool> ExistePeriodoInstitucionalAsync(string? idPeriodo, CancellationToken cancellationToken = default)
    {
        return await GetPeriodoByIdAsync(idPeriodo, cancellationToken) != null;
    }

    public async Task<PeriodosVisibilidadConfigDto> GetVisibilidadConfigAsync(CancellationToken cancellationToken = default)
    {
        if (_cache != null && _cache.TryGetValue(CacheKeyConfigPeriodos, out PeriodosVisibilidadConfigDto? cached) && cached != null)
        {
            return new PeriodosVisibilidadConfigDto
            {
                MaxPeriodosVisibles = cached.MaxPeriodosVisibles,
                MostrarFuturos = cached.MostrarFuturos,
                PeriodosDeshabilitados = new List<string>(cached.PeriodosDeshabilitados)
            };
        }

        var keys = new[] { ConfigKeyMaxVisibles, ConfigKeyMostrarFuturos, ConfigKeyDeshabilitadosJson };
        var configs = await _context.DocConfigsGenerales
            .AsNoTracking()
            .Where(c => keys.Contains(c.Clave))
            .ToListAsync(cancellationToken);

        var dto = new PeriodosVisibilidadConfigDto
        {
            MaxPeriodosVisibles = IPeriodoInstitucionalResolver.MaxPeriodosVisibles,
            MostrarFuturos = false,
            PeriodosDeshabilitados = new List<string>()
        };

        var maxStr = configs.FirstOrDefault(c => c.Clave == ConfigKeyMaxVisibles)?.Valor;
        if (int.TryParse(maxStr, out int parsedMax) && parsedMax >= 0)
        {
            dto.MaxPeriodosVisibles = parsedMax;
        }

        var futurosStr = configs.FirstOrDefault(c => c.Clave == ConfigKeyMostrarFuturos)?.Valor;
        if (bool.TryParse(futurosStr, out bool parsedFuturos))
        {
            dto.MostrarFuturos = parsedFuturos;
        }

        var deshabStr = configs.FirstOrDefault(c => c.Clave == ConfigKeyDeshabilitadosJson)?.Valor;
        if (!string.IsNullOrWhiteSpace(deshabStr))
        {
            try
            {
                var parsedList = JsonSerializer.Deserialize<List<string>>(deshabStr);
                if (parsedList != null)
                {
                    dto.PeriodosDeshabilitados = parsedList
                        .Where(s => !string.IsNullOrWhiteSpace(s))
                        .Select(s => s.Trim())
                        .Distinct(StringComparer.OrdinalIgnoreCase)
                        .ToList();
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Valor JSON inválido en doc_config_general[{Key}]. Se usará lista vacía.", ConfigKeyDeshabilitadosJson);
            }
        }

        _cache?.Set(CacheKeyConfigPeriodos, dto, CacheDuration);
        return new PeriodosVisibilidadConfigDto
        {
            MaxPeriodosVisibles = dto.MaxPeriodosVisibles,
            MostrarFuturos = dto.MostrarFuturos,
            PeriodosDeshabilitados = new List<string>(dto.PeriodosDeshabilitados)
        };
    }

    public async Task<List<PeriodoAcademicoDto>> GetPeriodosVisiblesOperativosAsync(CancellationToken cancellationToken = default)
    {
        var config = await GetVisibilidadConfigAsync(cancellationToken);
        var todos = await GetPeriodosInstitucionalesAsync(limite: null, incluirFuturos: config.MostrarFuturos, cancellationToken);

        var deshabilitados = new HashSet<string>(config.PeriodosDeshabilitados, StringComparer.OrdinalIgnoreCase);
        IEnumerable<PeriodoAcademicoDto> visibles = todos.Where(p =>
            p.EsActivo || !deshabilitados.Contains(p.IdPeriodo.Trim()));

        if (config.MaxPeriodosVisibles > 0)
        {
            visibles = visibles.Take(config.MaxPeriodosVisibles);
        }

        return visibles.ToList();
    }

    public void InvalidateCache()
    {
        _cache?.Remove(CacheKeyPeriodos);
        _cache?.Remove(CacheKeyConfigPeriodos);
    }

    private async Task<List<PeriodoAcademicoDto>> ConsultarPeriodosDesdeBaseDatosAsync(CancellationToken cancellationToken)
    {
        // 1. Obtener identificadores de periodos que cuentan con asignaciones reales en carreras del instituto (esInstituto = 1)
        var periodosInstitutoQuery = await (
            from a in _context.AsignacionesProfesores.AsNoTracking()
            join cu in _context.Cursos.AsNoTracking() on a.IdNivel equals cu.IdNivel
            join c in _context.Carreras.AsNoTracking() on cu.IdCarrera equals c.IdCarrera
            where c.EsInstituto == 1
            select a.IdPeriodo
        ).Distinct().ToListAsync(cancellationToken);

        // 2. Filtrar únicamente los períodos oficiales del instituto (excluyendo Conducción y legados no institucionales)
        var query = _context.Periodos
            .AsNoTracking()
            .Where(p =>
                (p.EsConduccion == 0 || p.EsConduccion == null) &&
                (p.Periodoactivoinstituto == 1 ||
                 p.EsInstituto == 1 ||
                 periodosInstitutoQuery.Contains(p.IdPeriodo))
            );

        var periodosRaw = await query.ToListAsync(cancellationToken);

        // 3. Invariante de Período Activo Único:
        // Prioridad 1: periodoactivoinstituto == 1 (marcado explícito institucional de secretaría/rectoría)
        // Prioridad 2: Período más reciente por FechaInicial
        var periodoActivoOficial = periodosRaw.FirstOrDefault(p => p.Periodoactivoinstituto == 1)
            ?? periodosRaw.OrderByDescending(p => p.FechaInicial).FirstOrDefault();

        var idPeriodoActivo = periodoActivoOficial?.IdPeriodo;

        var ordenados = periodosRaw
            .OrderByDescending(p => p.IdPeriodo == idPeriodoActivo)
            .ThenByDescending(p => p.FechaInicial)
            .Select(p => new PeriodoAcademicoDto
            {
                IdPeriodo = p.IdPeriodo,
                Detalle = p.Detalle?.Trim(),
                FechaInicial = p.FechaInicial,
                FechaFinal = p.FechaFinal,
                EsActivo = (p.IdPeriodo == idPeriodoActivo)
            })
            .ToList();

        return ordenados;
    }
}

