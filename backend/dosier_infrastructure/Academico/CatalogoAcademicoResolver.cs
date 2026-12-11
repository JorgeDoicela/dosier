using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using dosier_application.Academico;
using dosier_application.Academico.Dtos;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Academico;

/// <summary>
/// Implementación SSOT unificada para Carreras Institucionales, Modalidades y Tipos de Asignatura de SIGAFI.
/// Evita consultas repetidas a tablas casi estáticas e invalida selectiva o globalmente la caché en memoria.
/// </summary>
public class CatalogoAcademicoResolver : CarreraInstitucionalResolver, ICatalogoAcademicoResolver
{
    public const string CacheKeyModalidades = "dosier_modalidades_academicas_ssot_v1";
    public const string CacheKeyTiposAsignatura = "dosier_tipos_asignatura_ssot_v1";
    private static readonly TimeSpan CacheDurationCatalogos = TimeSpan.FromMinutes(30);

    private readonly DosierContext _context;
    private readonly IMemoryCache? _cache;

    public CatalogoAcademicoResolver(
        DosierContext context,
        IMemoryCache? cache = null)
        : base(context, cache)
    {
        _context = context;
        _cache = cache;
    }

    public async Task<List<ModalidadAcademicaDto>> GetModalidadesAsync(
        bool incluirInactivas = false,
        CancellationToken cancellationToken = default)
    {
        List<ModalidadAcademicaDto> todas;

        if (_cache != null &&
            _cache.TryGetValue(CacheKeyModalidades, out List<ModalidadAcademicaDto>? cached) &&
            cached != null)
        {
            todas = cached;
        }
        else
        {
            var raw = await _context.Modalidades
                .AsNoTracking()
                .OrderBy(m => m.IdModalidad)
                .Select(m => new
                {
                    m.IdModalidad,
                    m.Modalidad1,
                    m.ModalidadImpresion,
                    m.Sufijo
                })
                .ToListAsync(cancellationToken);

            todas = raw.Select(m => new ModalidadAcademicaDto
            {
                IdModalidad = m.IdModalidad,
                Nombre = (!string.IsNullOrWhiteSpace(m.ModalidadImpresion)
                    ? m.ModalidadImpresion
                    : (m.Modalidad1 ?? $"Modalidad #{m.IdModalidad}")).Trim(),
                Sufijo = string.IsNullOrWhiteSpace(m.Sufijo) ? null : m.Sufijo.Trim(),
                Activa = true
            }).ToList();

            if (_cache != null && todas.Count > 0)
            {
                _cache.Set(CacheKeyModalidades, todas, CacheDurationCatalogos);
            }
        }

        return incluirInactivas
            ? todas.ToList()
            : todas.Where(m => m.Activa).ToList();
    }

    public async Task<Dictionary<int, ModalidadAcademicaDto>> GetModalidadesMapAsync(
        bool incluirInactivas = true,
        CancellationToken cancellationToken = default)
    {
        var list = await GetModalidadesAsync(incluirInactivas, cancellationToken);
        return list.ToDictionary(m => m.IdModalidad, m => m);
    }

    public async Task<List<TipoAsignaturaAcademicoDto>> GetTiposAsignaturaAsync(
        bool incluirInactivas = false,
        CancellationToken cancellationToken = default)
    {
        List<TipoAsignaturaAcademicoDto> todos;

        if (_cache != null &&
            _cache.TryGetValue(CacheKeyTiposAsignatura, out List<TipoAsignaturaAcademicoDto>? cached) &&
            cached != null)
        {
            todos = cached;
        }
        else
        {
            var raw = await _context.TiposAsignatura
                .AsNoTracking()
                .OrderBy(t => t.IdTipoAsignatura)
                .Select(t => new
                {
                    t.IdTipoAsignatura,
                    t.TipoAsignatura1,
                    t.Activo,
                    t.NoDefinida
                })
                .ToListAsync(cancellationToken);

            todos = raw.Select(t =>
            {
                var nombreRaw = (t.TipoAsignatura1 ?? string.Empty).Trim();
                var activa = (t.Activo == 1 || t.Activo == null) && (t.NoDefinida == 0 || t.NoDefinida == null);
                return new TipoAsignaturaAcademicoDto
                {
                    IdTipoAsignatura = t.IdTipoAsignatura,
                    Nombre = nombreRaw,
                    UnidadOrganizacionNormalizada = AcademicContextResolver.NormalizarUnidadOrganizacion(nombreRaw, null),
                    Activa = activa
                };
            }).ToList();

            if (_cache != null && todos.Count > 0)
            {
                _cache.Set(CacheKeyTiposAsignatura, todos, CacheDurationCatalogos);
            }
        }

        return incluirInactivas
            ? todos.ToList()
            : todos.Where(t => t.Activa).ToList();
    }

    public async Task<Dictionary<int, TipoAsignaturaAcademicoDto>> GetTiposAsignaturaMapAsync(
        bool incluirInactivas = true,
        CancellationToken cancellationToken = default)
    {
        var list = await GetTiposAsignaturaAsync(incluirInactivas, cancellationToken);
        return list.ToDictionary(t => t.IdTipoAsignatura, t => t);
    }

    public void InvalidateCarrerasCache()
    {
        base.InvalidateCache();
    }

    public void InvalidateModalidadesCache()
    {
        _cache?.Remove(CacheKeyModalidades);
    }

    public void InvalidateTiposAsignaturaCache()
    {
        _cache?.Remove(CacheKeyTiposAsignatura);
    }

    public override void InvalidateCache()
    {
        base.InvalidateCache();
        _cache?.Remove(CacheKeyModalidades);
        _cache?.Remove(CacheKeyTiposAsignatura);
    }
}
