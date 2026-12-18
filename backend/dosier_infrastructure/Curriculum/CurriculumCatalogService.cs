using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using dosier_application.Academico;
using dosier_application.Curriculum.Dtos;
using dosier_application.Curriculum.Interfaces;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Curriculum
{
    public class CurriculumCatalogService : ICurriculumCatalogService
    {
        private readonly DosierContext _context;
        private readonly IPeriodoInstitucionalResolver _periodoResolver;
        private readonly ICarreraInstitucionalResolver? _carreraResolver;

        public CurriculumCatalogService(
            DosierContext context,
            IPeriodoInstitucionalResolver periodoResolver,
            ICarreraInstitucionalResolver? carreraResolver = null)
        {
            _context = context;
            _periodoResolver = periodoResolver;
            _carreraResolver = carreraResolver;
        }

        public async Task<List<PeriodoAcademicoDto>> GetPeriodosAcademicosAsync()
        {
            var periodos = await _periodoResolver.GetPeriodosInstitucionalesAsync(limite: IPeriodoInstitucionalResolver.MaxPeriodosVisibles);

            return periodos.Select(p => new PeriodoAcademicoDto
            {
                IdPeriodo = p.IdPeriodo,
                Detalle = p.Detalle ?? p.IdPeriodo,
                Activo = p.EsActivo,
                FechaInicial = p.FechaInicial?.ToString("yyyy-MM-dd"),
                FechaFinal = p.FechaFinal?.ToString("yyyy-MM-dd")
            }).ToList();
        }

        public async Task<List<CarreraDocenteDto>> GetCarrerasDocenteAsync(string? idProfesor, string? idPeriodo)
        {
            string periodoActivo = idPeriodo ?? await ObtenerPeriodoActivoAsync();

            var carrerasInst = _carreraResolver != null
                ? await _carreraResolver.GetCarrerasInstitucionalesAsync(incluirInactivas: false)
                : await new dosier_infrastructure.Academico.CarreraInstitucionalResolver(_context).GetCarrerasInstitucionalesAsync(incluirInactivas: false);

            IEnumerable<dosier_application.Academico.Dtos.CarreraInstitucionalDto> carrerasFiltradas = carrerasInst;

            if (!string.IsNullOrEmpty(idProfesor))
            {
                var carrerasProfesor = await _context.ProfesoresCarrerasPeriodos
                    .AsNoTracking()
                    .Where(pc => pc.IdProfesor == idProfesor && pc.IdPeriodo == periodoActivo && pc.EsActivo == 1)
                    .Select(pc => pc.IdCarrera)
                    .Distinct()
                    .ToListAsync();

                if (carrerasProfesor.Any())
                {
                    var idsSet = carrerasProfesor.ToHashSet();
                    carrerasFiltradas = carrerasInst.Where(c => idsSet.Contains(c.IdCarrera));
                }
            }

            var carreras = carrerasFiltradas.ToList();

            var resultado = new List<CarreraDocenteDto>();
            foreach (var c in carreras)
            {
                var totalAsignaturas = await (
                    from m in _context.Mallas.AsNoTracking()
                    join dm in _context.DetalleMallas.AsNoTracking() on m.IdMalla equals dm.IdMalla
                    where m.IdCarrera == c.IdCarrera && (m.Activa == true || m.Activa == null) && (dm.Anulada == false || dm.Anulada == null)
                    select dm.IdAsignatura
                ).Distinct().CountAsync();

                resultado.Add(new CarreraDocenteDto
                {
                    IdCarrera = c.IdCarrera,
                    NombreCarrera = c.Nombre,
                    AliasCarrera = c.AliasCarrera,
                    CodigoCarrera = !string.IsNullOrWhiteSpace(c.AliasCarrera) ? c.AliasCarrera : c.CodigoCases,
                    TotalAsignaturas = totalAsignaturas
                });
            }

            return resultado;
        }

        public async Task<List<DocenteAsignaturaMallaDto>> GetAsignaturasMallaAsync(int idCarrera, string? idProfesor, string? idPeriodo)
        {
            string periodoActivo = idPeriodo ?? await ObtenerPeriodoActivoAsync();

            var carreraObj = await _context.Carreras.AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1);
            if (carreraObj == null)
                return new List<DocenteAsignaturaMallaDto>();
            string nombreCarrera = carreraObj?.Carrera1 ?? "Carrera";

            var mallaActiva = await _context.Mallas
                .AsNoTracking()
                    .Where(m => m.IdCarrera == idCarrera && (m.Activa == true || m.Activa == null))
                .OrderByDescending(m => m.IdMalla)
                .FirstOrDefaultAsync();

            if (mallaActiva == null)
                return new List<DocenteAsignaturaMallaDto>();

            var detallesMalla = await (
                from dm in _context.DetalleMallas.AsNoTracking()
                join a in _context.Asignaturas.AsNoTracking() on dm.IdAsignatura equals a.IdAsignatura
                where dm.IdMalla == mallaActiva.IdMalla && (dm.Anulada == false || dm.Anulada == null)
                select new
                {
                    Detalle = dm,
                    dm.IdDetalleMalla,
                    dm.IdAsignatura,
                    CodigoAsignatura = a.Codigo,
                    NombreAsignatura = a.Asignatura1 ?? "Asignatura",
                    Semestre = dm.IdNivel.ToString(),
                    Creditos = (decimal)(dm.Creditos ?? 0)
                }
            ).ToListAsync();

            var idsDetalleMalla = detallesMalla.Select(d => d.IdDetalleMalla).ToList();
            var prerequisitosRaw = await (
                from p in _context.Prerequisitos.AsNoTracking()
                join a in _context.Asignaturas.AsNoTracking() on p.IdAsignatura equals a.IdAsignatura
                where idsDetalleMalla.Contains(p.IdDetalleMalla) && (p.Activa == 1 || p.Activa == null)
                select new
                {
                    p.IdDetalleMalla,
                    NombrePrerequisito = a.Asignatura1 ?? ""
                }
            ).ToListAsync();

            var prerequisitosPorDetalle = prerequisitosRaw
                .GroupBy(p => p.IdDetalleMalla)
                .ToDictionary(g => g.Key, g => g.Select(x => x.NombrePrerequisito).ToList());

            // Cruzar con los 4 documentos existentes en DOSIER
            var peasExistentes = await _context.DocPeas
                .AsNoTracking()
                    .Where(p => p.IdCarrera == idCarrera && p.IdPeriodo == periodoActivo && p.Activo)
                .ToListAsync();

            var resultado = new List<DocenteAsignaturaMallaDto>();
            foreach (var dm in detallesMalla)
            {
                var pea = peasExistentes.FirstOrDefault(p => p.IdAsignatura == dm.IdAsignatura);
                prerequisitosPorDetalle.TryGetValue(dm.IdDetalleMalla, out var prereqs);
                var resolvedHours = dosier_infrastructure.Academico.DetalleMallaHoursHelper.ResolvePeriodHours(dm.Detalle);

                resultado.Add(new DocenteAsignaturaMallaDto
                {
                    IdAsignatura = dm.IdAsignatura,
                    CodigoAsignatura = dm.CodigoAsignatura,
                    NombreAsignatura = dm.NombreAsignatura,
                    IdCarrera = idCarrera,
                    NombreCarrera = nombreCarrera,
                    Semestre = dm.Semestre,
                    TotalHoras = resolvedHours.TotalHoras,
                    Creditos = dm.Creditos,
                    HorasDocencia = (int)Math.Round(resolvedHours.HorasDocente, MidpointRounding.AwayFromZero),
                    HorasPracticas = (int)Math.Round(resolvedHours.HorasPracticoExperimental, MidpointRounding.AwayFromZero),
                    HorasAutonomas = (int)Math.Round(Math.Max(0m, resolvedHours.HorasAutonomas), MidpointRounding.AwayFromZero),
                    Prerrequisitos = prereqs ?? new List<string>(),
                    IdPeaExistente = pea?.IdPea,
                    PeaEstado = pea?.Estado
                });
            }

            return resultado.OrderBy(r => r.Semestre).ThenBy(r => r.NombreAsignatura).ToList();
        }

        private Task<string> ObtenerPeriodoActivoAsync()
        {
            return _periodoResolver.GetIdPeriodoActivoAsync();
        }
    }
}
