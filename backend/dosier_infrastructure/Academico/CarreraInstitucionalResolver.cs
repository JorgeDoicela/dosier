using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using dosier_application.Academico;
using dosier_application.Academico.Dtos;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Academico;

/// <summary>
/// Implementación SSOT del catálogo de carreras institucionales del ISTPET (esInstituto = 1).
/// Evita consultas repetidas a SIGAFI y centraliza la invalidación de caché en un único punto.
/// </summary>
public class CarreraInstitucionalResolver : ICarreraInstitucionalResolver
{
    public const string CacheKeyCarreras = "dosier_carreras_institucionales_ssot_v1";
    private static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(15);

    private readonly DosierContext _context;
    private readonly IMemoryCache? _cache;

    public CarreraInstitucionalResolver(
        DosierContext context,
        IMemoryCache? cache = null)
    {
        _context = context;
        _cache = cache;
    }

    public async Task<List<CarreraInstitucionalDto>> GetCarrerasInstitucionalesAsync(
        bool incluirInactivas = false,
        CancellationToken cancellationToken = default)
    {
        List<CarreraInstitucionalDto> todas;

        if (_cache != null &&
            _cache.TryGetValue(CacheKeyCarreras, out List<CarreraInstitucionalDto>? cached) &&
            cached != null)
        {
            todas = cached;
        }
        else
        {
            var raw = await _context.Carreras
                .AsNoTracking()
                .Where(c => c.EsInstituto == 1)
                .OrderBy(c => c.Carrera1)
                .Select(c => new
                {
                    c.IdCarrera,
                    c.Carrera1,
                    c.CodigoCases,
                    c.AliasCarrera,
                    c.DirectorCarrera,
                    c.Activa
                })
                .ToListAsync(cancellationToken);

            todas = raw.Select(c => new CarreraInstitucionalDto
            {
                IdCarrera = c.IdCarrera,
                Nombre = (c.Carrera1 ?? $"Carrera #{c.IdCarrera}").Trim(),
                CodigoCases = string.IsNullOrWhiteSpace(c.CodigoCases) ? null : c.CodigoCases.Trim(),
                AliasCarrera = string.IsNullOrWhiteSpace(c.AliasCarrera) ? null : c.AliasCarrera.Trim(),
                CodigoOficial = !string.IsNullOrWhiteSpace(c.CodigoCases)
                    ? c.CodigoCases.Trim()
                    : (!string.IsNullOrWhiteSpace(c.AliasCarrera) ? c.AliasCarrera.Trim() : string.Empty),
                DirectorCarrera = string.IsNullOrWhiteSpace(c.DirectorCarrera) ? null : c.DirectorCarrera.Trim(),
                Activa = c.Activa == true || c.Activa == null
            }).ToList();

            if (_cache != null && todas.Count > 0)
            {
                _cache.Set(CacheKeyCarreras, todas, CacheDuration);
            }
        }

        return incluirInactivas
            ? todas.ToList()
            : todas.Where(c => c.Activa).ToList();
    }

    public async Task<CarreraInstitucionalDto?> GetCarreraByIdAsync(
        int idCarrera,
        CancellationToken cancellationToken = default)
    {
        if (idCarrera <= 0) return null;
        var todas = await GetCarrerasInstitucionalesAsync(incluirInactivas: true, cancellationToken);
        return todas.FirstOrDefault(c => c.IdCarrera == idCarrera);
    }

    public async Task<Dictionary<int, CarreraInstitucionalDto>> GetCarrerasMapAsync(
        bool incluirInactivas = true,
        CancellationToken cancellationToken = default)
    {
        var list = await GetCarrerasInstitucionalesAsync(incluirInactivas, cancellationToken);
        return list.ToDictionary(c => c.IdCarrera, c => c);
    }

    public virtual void InvalidateCache()
    {
        _cache?.Remove(CacheKeyCarreras);
    }
}
