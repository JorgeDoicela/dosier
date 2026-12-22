using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using dosier_application.Academico;
using dosier_application.Common.Dtos;
using dosier_application.Common.Interfaces;
using dosier_application.Curriculum.Interfaces;
using dosier_domain.Common.MultiSystem;
using dosier_infrastructure.Academico;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Common
{
    public class CatalogsService : ICatalogsService
    {
        private readonly DosierContext _context;
        private readonly IPeriodoInstitucionalResolver _periodoResolver;
        private readonly IAutoridadCurricularResolver? _autoridadResolver;
        private readonly ICarreraInstitucionalResolver? _carreraResolver;
        private readonly IMemoryCache? _cache;

        public CatalogsService(
            DosierContext context, 
            IPeriodoInstitucionalResolver periodoResolver,
            IMemoryCache? cache = null,
            IAutoridadCurricularResolver? autoridadResolver = null,
            ICarreraInstitucionalResolver? carreraResolver = null)
        {
            _context = context;
            _periodoResolver = periodoResolver;
            _cache = cache;
            _autoridadResolver = autoridadResolver;
            _carreraResolver = carreraResolver;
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
            var resolver = _carreraResolver ?? new dosier_infrastructure.Academico.CarreraInstitucionalResolver(_context, _cache);
            var carreras = await resolver.GetCarrerasInstitucionalesAsync(incluirInactivas: true);

            return carreras.Select(c => new CarreraCatalogoDto
            {
                IdCarrera = c.IdCarrera,
                Carrera1 = c.Nombre,
                AliasCarrera = c.AliasCarrera,
                CodigoCases = c.CodigoCases,
                EsInstituto = 1,
                Activa = c.Activa
            }).ToList();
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

            var resolver = _carreraResolver ?? new dosier_infrastructure.Academico.CarreraInstitucionalResolver(_context, _cache);
            var todasInst = await resolver.GetCarrerasInstitucionalesAsync(incluirInactivas: true);

            return todasInst
                .Where(c => careerIds.Contains(c.IdCarrera))
                .OrderBy(c => c.Nombre)
                .Select(c => new CarreraCatalogoDto
                {
                    IdCarrera = c.IdCarrera,
                    Carrera1 = c.Nombre,
                    AliasCarrera = c.AliasCarrera,
                    CodigoCases = c.CodigoCases,
                    EsInstituto = 1,
                    Activa = c.Activa
                })
                .ToList();
        }

        public async Task<List<PeriodoCatalogoDto>> GetPeriodosAsync(bool incluirTodos = false)
        {
            var config = await _periodoResolver.GetVisibilidadConfigAsync();
            var deshabilitados = new HashSet<string>(config.PeriodosDeshabilitados, StringComparer.OrdinalIgnoreCase);

            var periodos = incluirTodos
                ? await _periodoResolver.GetPeriodosInstitucionalesAsync(limite: null, incluirFuturos: true)
                : await _periodoResolver.GetPeriodosVisiblesOperativosAsync();

            return periodos.Select(p => new PeriodoCatalogoDto
            {
                IdPeriodo = p.IdPeriodo,
                Detalle = p.Detalle,
                FechaInicial = p.FechaInicial,
                FechaFinal = p.FechaFinal,
                Activo = p.EsActivo,
                Cerrado = false,
                EsInstituto = 1,
                Periodoactivoinstituto = p.EsActivo ? 1 : 0,
                HabilitadoEnSelectores = p.EsActivo || !deshabilitados.Contains(p.IdPeriodo.Trim())
            }).ToList();
        }

        public Task<PeriodosVisibilidadConfigDto> GetPeriodosVisibilidadConfigAsync()
            => _periodoResolver.GetVisibilidadConfigAsync();

        public async Task<PeriodosVisibilidadConfigDto> UpdatePeriodosVisibilidadConfigAsync(
            PeriodosVisibilidadConfigDto config,
            int? idUsuarioActor = null)
        {
            if (config == null)
                throw new ArgumentNullException(nameof(config));

            int maxVisibles = Math.Clamp(config.MaxPeriodosVisibles, 0, 50);
            var periodoActivoId = await _periodoResolver.GetIdPeriodoActivoAsync();

            var deshabilitadosLimpios = (config.PeriodosDeshabilitados ?? new List<string>())
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .Select(s => s.Trim())
                .Where(s => string.IsNullOrWhiteSpace(periodoActivoId) ||
                            !string.Equals(s, periodoActivoId, StringComparison.OrdinalIgnoreCase))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            string deshabilitadosJson = JsonSerializer.Serialize(deshabilitadosLimpios);

            await UpsertConfigGeneralAsync(
                PeriodoInstitucionalResolver.ConfigKeyMaxVisibles,
                maxVisibles.ToString(),
                "Cantidad máxima de períodos académicos visibles en selectores operativos (0 = sin límite).");

            await UpsertConfigGeneralAsync(
                PeriodoInstitucionalResolver.ConfigKeyMostrarFuturos,
                config.MostrarFuturos ? "true" : "false",
                "Permite mostrar períodos futuros pre-creados en los selectores operativos.");

            await UpsertConfigGeneralAsync(
                PeriodoInstitucionalResolver.ConfigKeyDeshabilitadosJson,
                deshabilitadosJson,
                "Lista JSON de códigos idPeriodo ocultos manualmente en selectores operativos.");

            if (idUsuarioActor.HasValue && idUsuarioActor.Value > 0)
            {
                _context.DocAuditAdmin.Add(new DocAuditAdmin
                {
                    IdUsuarioAdmin = idUsuarioActor.Value,
                    Accion = "UPDATE_PERIODOS_VISIBILIDAD",
                    Modulo = "CATALOGOS_PERIODOS",
                    Detalle = $"Actualización de visibilidad de períodos: MaxVisibles={maxVisibles}, MostrarFuturos={config.MostrarFuturos}.",
                    ValoresNuevos = JsonSerializer.Serialize(new
                    {
                        max_periodos_visibles = maxVisibles,
                        mostrar_futuros = config.MostrarFuturos,
                        periodos_deshabilitados = deshabilitadosLimpios
                    }),
                    Fecha = DateTime.UtcNow
                });
            }

            await _context.SaveChangesAsync();
            _periodoResolver.InvalidateCache();

            return new PeriodosVisibilidadConfigDto
            {
                MaxPeriodosVisibles = maxVisibles,
                MostrarFuturos = config.MostrarFuturos,
                PeriodosDeshabilitados = deshabilitadosLimpios
            };
        }

        private async Task UpsertConfigGeneralAsync(string clave, string valor, string descripcion)
        {
            var existing = await _context.DocConfigsGenerales
                .FirstOrDefaultAsync(c => c.Clave == clave);

            if (existing != null)
            {
                existing.Valor = valor;
                if (string.IsNullOrWhiteSpace(existing.Descripcion))
                    existing.Descripcion = descripcion;
            }
            else
            {
                _context.DocConfigsGenerales.Add(new DocConfigGeneral
                {
                    IdSistema = SistemaIds.Dosier,
                    Clave = clave,
                    Valor = valor,
                    Descripcion = descripcion
                });
            }
        }

        public async Task<PeriodoCatalogoDto> CreatePeriodoAsync(PeriodoMutationDto model)
        {
            if (string.IsNullOrEmpty(model.IdPeriodo))
                throw new ArgumentException("Id de período requerido (ej. 2026-A)");
            if (string.IsNullOrEmpty(model.Detalle))
                throw new ArgumentException("Detalle requerido");

            var entity = new Periodo
            {
                IdPeriodo = model.IdPeriodo.Trim(),
                Detalle = model.Detalle.Trim(),
                FechaInicial = model.FechaInicial,
                FechaFinal = model.FechaFinal,
                Activo = false,
                Cerrado = model.Cerrado ?? false,
                EsInstituto = 1,
                EsConduccion = 0,
                Periodoactivoinstituto = 0
            };

            _context.Periodos.Add(entity);
            if (model.Activo == true)
            {
                await ActivarUnicoPeriodoInstitucionalAsync(entity);
            }
            await _context.SaveChangesAsync();
            _periodoResolver.InvalidateCache();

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
            var existing = await _context.Periodos.FirstOrDefaultAsync(p =>
                p.IdPeriodo == id && (p.EsConduccion == 0 || p.EsConduccion == null));
            if (existing == null) return null;

            existing.Detalle = model.Detalle;
            existing.FechaInicial = model.FechaInicial;
            existing.FechaFinal = model.FechaFinal;
            existing.Cerrado = model.Cerrado;

            if (model.Activo.HasValue)
            {
                if (model.Activo.Value)
                {
                    await ActivarUnicoPeriodoInstitucionalAsync(existing);
                }
                else
                {
                    existing.Activo = false;
                    existing.Periodoactivoinstituto = 0;
                }
            }

            await _context.SaveChangesAsync();
            _periodoResolver.InvalidateCache();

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
            var existing = await _context.Periodos.FirstOrDefaultAsync(p =>
                p.IdPeriodo == id && (p.EsConduccion == 0 || p.EsConduccion == null));
            if (existing == null) return null;

            var actualmenteActivo = existing.Periodoactivoinstituto == 1 || (existing.Activo ?? false);
            if (!actualmenteActivo)
            {
                await ActivarUnicoPeriodoInstitucionalAsync(existing);
            }
            else
            {
                existing.Activo = false;
                existing.Periodoactivoinstituto = 0;
            }

            await _context.SaveChangesAsync();
            _periodoResolver.InvalidateCache();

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

        private async Task ActivarUnicoPeriodoInstitucionalAsync(Periodo target)
        {
            var otrosActivos = await _context.Periodos
                .Where(p => p.IdPeriodo != target.IdPeriodo &&
                            (p.EsConduccion == 0 || p.EsConduccion == null) &&
                            (p.Periodoactivoinstituto == 1 || p.Activo == true))
                .ToListAsync();

            foreach (var otro in otrosActivos)
            {
                otro.Periodoactivoinstituto = 0;
                otro.Activo = false;
            }

            target.Periodoactivoinstituto = 1;
            target.Activo = true;
            target.EsInstituto = 1;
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
