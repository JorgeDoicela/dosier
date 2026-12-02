using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using dosier_application.Academico;
using dosier_application.Common.Dtos;
using dosier_application.Common.Interfaces;
using dosier_application.Curriculum.Interfaces;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Common
{
    public class CatalogsService : ICatalogsService
    {
        private readonly DosierContext _context;
        private readonly IPeriodoInstitucionalResolver _periodoResolver;
        private readonly IAutoridadCurricularResolver? _autoridadResolver;
        private readonly IMemoryCache? _cache;
        private const string CacheKeyCarreras = "dosier_catalogo_carreras_instituto_v1";
        private static readonly TimeSpan CacheDurationCarreras = TimeSpan.FromMinutes(30);

        public CatalogsService(
            DosierContext context, 
            IPeriodoInstitucionalResolver periodoResolver,
            IMemoryCache? cache = null,
            IAutoridadCurricularResolver? autoridadResolver = null)
        {
            _context = context;
            _periodoResolver = periodoResolver;
            _cache = cache;
            _autoridadResolver = autoridadResolver;
        }

        public async Task<List<ConfigGeneralDto>> GetConfigGeneralAsync(string? prefix = null)
        {
            var query = _context.DocConfigsGenerales.AsNoTracking().AsQueryable();
            if (!string.IsNullOrEmpty(prefix))
            {
                query = query.Where(c => c.Clave.StartsWith(prefix));
            }

            return await query.Select(c => new ConfigGeneralDto
            {
                Clave = c.Clave,
                Valor = c.Valor,
                Descripcion = c.Descripcion
            }).ToListAsync();
        }

        public async Task<List<CarreraCatalogoDto>> GetCarrerasAsync()
        {
            if (_cache != null && _cache.TryGetValue(CacheKeyCarreras, out List<CarreraCatalogoDto>? cached) && cached != null)
            {
                return cached;
            }

            var carreras = await _context.Carreras
                .AsNoTracking()
                .Where(c => c.EsInstituto == 1)
                .OrderBy(c => c.Carrera1)
                .Select(c => new CarreraCatalogoDto
                {
                    IdCarrera = c.IdCarrera,
                    Carrera1 = c.Carrera1 ?? string.Empty,
                    AliasCarrera = c.AliasCarrera,
                    CodigoCases = c.CodigoCases,
                    EsInstituto = c.EsInstituto,
                    Activa = c.Activa
                })
                .ToListAsync();

            if (_cache != null && carreras.Any())
            {
                _cache.Set(CacheKeyCarreras, carreras, CacheDurationCarreras);
            }

            return carreras;
        }

        public async Task<List<CarreraCatalogoDto>> GetMiCarreraAsync(string idReferencia)
        {
            if (string.IsNullOrWhiteSpace(idReferencia))
                return new List<CarreraCatalogoDto>();

            var trimmedRef = idReferencia.Trim();
            var dbUser = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.IdSigafi.Trim() == trimmedRef);
            if (dbUser == null)
                return new List<CarreraCatalogoDto>();

            var currentPeriod = await _periodoResolver.GetPeriodoActivoAsync();
            var careerIds = new HashSet<int>();

            // 1. Carreras como profesor asignado en el período
            if (dbUser.TablaSigafi == "profesor")
            {
                var profCareersQuery = _context.ProfesoresCarrerasPeriodos
                    .AsNoTracking()
                    .Where(pc => pc.IdProfesor.Trim() == trimmedRef && pc.EsActivo == 1);

                if (currentPeriod != null)
                    profCareersQuery = profCareersQuery.Where(pc => pc.IdPeriodo == currentPeriod.IdPeriodo);

                var profIds = await profCareersQuery
                    .Where(pc => pc.IdCarrera != null)
                    .Select(pc => pc.IdCarrera!.Value)
                    .ToListAsync();
                foreach (var id in profIds)
                    careerIds.Add(id);
            }

            // 2. Carreras como Coordinador de Carrera en el período vigente
            var coordCareers = _autoridadResolver != null
                ? await _autoridadResolver.GetCarrerasCoordinadasAsync(trimmedRef, currentPeriod?.IdPeriodo)
                : await _context.DocAutoridadesCurriculares
                    .AsNoTracking()
                    .Where(a => a.IdSigafi.Trim() == trimmedRef && a.EsActivo && a.CargoCurricular == "COORD_CARRERA" && a.IdCarrera != null)
                    .Select(a => a.IdCarrera!.Value)
                    .ToListAsync();

            foreach (var id in coordCareers)
                careerIds.Add(id);

            if (!careerIds.Any())
                return new List<CarreraCatalogoDto>();

            return await _context.Carreras
                .AsNoTracking()
                .Where(c => careerIds.Contains(c.IdCarrera))
                .OrderBy(c => c.Carrera1)
                .Select(c => new CarreraCatalogoDto
                {
                    IdCarrera = c.IdCarrera,
                    Carrera1 = c.Carrera1 ?? string.Empty,
                    AliasCarrera = c.AliasCarrera,
                    CodigoCases = c.CodigoCases,
                    EsInstituto = c.EsInstituto,
                    Activa = c.Activa
                })
                .ToListAsync();
        }

        public async Task<List<PeriodoCatalogoDto>> GetPeriodosAsync()
        {
            var periodos = await _periodoResolver.GetPeriodosInstitucionalesAsync();

            return periodos.Select(p => new PeriodoCatalogoDto
            {
                IdPeriodo = p.IdPeriodo,
                Detalle = p.Detalle,
                FechaInicial = p.FechaInicial,
                FechaFinal = p.FechaFinal,
                Activo = p.EsActivo,
                Cerrado = false,
                EsInstituto = 1,
                Periodoactivoinstituto = p.EsActivo ? 1 : 0
            }).ToList();
        }

        public async Task<PeriodoCatalogoDto> CreatePeriodoAsync(PeriodoMutationDto model)
        {
            if (string.IsNullOrEmpty(model.IdPeriodo))
                throw new ArgumentException("Id de período requerido (ej. 2026-A)");
            if (string.IsNullOrEmpty(model.Detalle))
                throw new ArgumentException("Detalle requerido");

            var entity = new Periodo
            {
                IdPeriodo = model.IdPeriodo,
                Detalle = model.Detalle,
                FechaInicial = model.FechaInicial,
                FechaFinal = model.FechaFinal,
                Activo = true,
                Cerrado = false,
                EsInstituto = 1
            };

            _context.Periodos.Add(entity);
            await _context.SaveChangesAsync();

            return new PeriodoCatalogoDto
            {
                IdPeriodo = entity.IdPeriodo,
                Detalle = entity.Detalle,
                FechaInicial = entity.FechaInicial,
                FechaFinal = entity.FechaFinal,
                Activo = entity.Activo,
                Cerrado = entity.Cerrado,
                EsInstituto = entity.EsInstituto,
                Periodoactivoinstituto = entity.Periodoactivoinstituto
            };
        }

        public async Task<PeriodoCatalogoDto?> UpdatePeriodoAsync(string id, PeriodoMutationDto model)
        {
            var existing = await _context.Periodos.FirstOrDefaultAsync(p => p.IdPeriodo == id && p.EsInstituto == 1);
            if (existing == null) return null;

            existing.Detalle = model.Detalle;
            existing.FechaInicial = model.FechaInicial;
            existing.FechaFinal = model.FechaFinal;
            existing.Activo = model.Activo;
            existing.Cerrado = model.Cerrado;

            await _context.SaveChangesAsync();

            return new PeriodoCatalogoDto
            {
                IdPeriodo = existing.IdPeriodo,
                Detalle = existing.Detalle,
                FechaInicial = existing.FechaInicial,
                FechaFinal = existing.FechaFinal,
                Activo = existing.Activo,
                Cerrado = existing.Cerrado,
                EsInstituto = existing.EsInstituto,
                Periodoactivoinstituto = existing.Periodoactivoinstituto
            };
        }

        public async Task<PeriodoCatalogoDto?> TogglePeriodoAsync(string id)
        {
            var existing = await _context.Periodos.FirstOrDefaultAsync(p => p.IdPeriodo == id && p.EsInstituto == 1);
            if (existing == null) return null;

            existing.Activo = !(existing.Activo ?? true);
            await _context.SaveChangesAsync();

            return new PeriodoCatalogoDto
            {
                IdPeriodo = existing.IdPeriodo,
                Detalle = existing.Detalle,
                FechaInicial = existing.FechaInicial,
                FechaFinal = existing.FechaFinal,
                Activo = existing.Activo,
                Cerrado = existing.Cerrado,
                EsInstituto = existing.EsInstituto,
                Periodoactivoinstituto = existing.Periodoactivoinstituto
            };
        }

        public Task<List<WorkflowEstadoDto>> GetWorkflowEstadosAsync()
        {
            var estados = new List<WorkflowEstadoDto>
            {
                new() { Estado = "NoIniciado", Etiqueta = "No Iniciado", Color = "#94A3B8" },
                new() { Estado = "Borrador", Etiqueta = "Borrador", Color = "#64748B" },
                new() { Estado = "EnRevision", Etiqueta = "En Revisión", Color = "#F59E0B" },
                new() { Estado = "Observado", Etiqueta = "Con Observaciones", Color = "#F97316" },
                new() { Estado = "RevisadoCoord", Etiqueta = "Aprobado por Carrera", Color = "#0070F3" },
                new() { Estado = "RevisadoAcad", Etiqueta = "Aprobado por Académica", Color = "#0284C7" },
                new() { Estado = "Aprobado", Etiqueta = "Aprobado Oficial", Color = "#10B981" }
            };

            return Task.FromResult(estados);
        }
    }
}
