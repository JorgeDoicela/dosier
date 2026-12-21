using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using dosier_application.Academico;
using dosier_application.Curriculum.Interfaces;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Curriculum
{
    /// <summary>
    /// Resolvedor centralizado de autoridades curriculares parametrizadas por período académico.
    /// Orden de precedencia por cargo/carrera:
    /// 1) Designación activa del período solicitado.
    /// 2) Designación base sin período (idPeriodo IS NULL).
    /// 3) Designación activa del período institucional vigente (si difiere del solicitado).
    /// 4) Última designación activa histórica registrada para ese cargo/carrera.
    /// </summary>
    public class AutoridadCurricularResolver : IAutoridadCurricularResolver
    {
        private readonly DosierContext _context;
        private readonly IPeriodoInstitucionalResolver _periodoResolver;

        public AutoridadCurricularResolver(
            DosierContext context,
            IPeriodoInstitucionalResolver periodoResolver)
        {
            _context = context;
            _periodoResolver = periodoResolver;
        }

        public async Task<List<DocAutoridadCurricular>> GetAutoridadesVigentesAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default)
        {
            var periodoActivo = (await _periodoResolver.GetIdPeriodoActivoAsync(cancellationToken))?.Trim();
            var targetPeriodo = string.IsNullOrWhiteSpace(idPeriodo) ? periodoActivo : idPeriodo.Trim();

            var todasActivas = await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.EsActivo)
                .OrderByDescending(a => a.FechaDesignacion)
                .ThenByDescending(a => a.IdAutoridad)
                .ToListAsync(cancellationToken);

            if (!todasActivas.Any())
                return new List<DocAutoridadCurricular>();

            var periodosIds = todasActivas
                .Select(a => a.IdPeriodo?.Trim())
                .Concat(new[] { targetPeriodo, periodoActivo })
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            Dictionary<string, DateOnly?>? fechasPeriodos = null;
            if (periodosIds.Count > 0)
            {
                var periodosMap = await _periodoResolver.GetPeriodosMapAsync(cancellationToken);
                if (periodosMap != null && periodosMap.Count > 0)
                {
                    fechasPeriodos = new Dictionary<string, DateOnly?>(StringComparer.OrdinalIgnoreCase);
                    foreach (var pid in periodosIds)
                    {
                        if (!string.IsNullOrWhiteSpace(pid) && periodosMap.TryGetValue(pid, out var pDto))
                        {
                            fechasPeriodos[pid] = pDto.FechaInicial;
                        }
                    }
                }
            }

            return SeleccionarAutoridadesVigentes(todasActivas, targetPeriodo, periodoActivo, fechasPeriodos);
        }

        internal static List<DocAutoridadCurricular> SeleccionarAutoridadesVigentes(
            IEnumerable<DocAutoridadCurricular> todasActivas,
            string? targetPeriodo,
            string? periodoActivo,
            IReadOnlyDictionary<string, DateOnly?>? fechasPeriodos = null)
        {
            DateOnly? ObtenerFechaPeriodo(string? p)
            {
                if (fechasPeriodos == null || string.IsNullOrWhiteSpace(p))
                    return null;
                return fechasPeriodos.TryGetValue(p.Trim(), out var fecha) ? fecha : null;
            }

            var fechaTarget = ObtenerFechaPeriodo(targetPeriodo);

            bool EsPeriodoFuturoRespectoTarget(string? p)
            {
                if (fechaTarget == null || string.IsNullOrWhiteSpace(p))
                    return false;
                if (!string.IsNullOrWhiteSpace(targetPeriodo) &&
                    string.Equals(p.Trim(), targetPeriodo.Trim(), StringComparison.OrdinalIgnoreCase))
                    return false;

                var fechaCand = ObtenerFechaPeriodo(p);
                return fechaCand.HasValue && fechaCand.Value > fechaTarget.Value;
            }

            int PrioridadPeriodo(string? p)
            {
                var pNorm = string.IsNullOrWhiteSpace(p) ? null : p.Trim();
                if (!string.IsNullOrWhiteSpace(targetPeriodo) &&
                    string.Equals(pNorm, targetPeriodo, StringComparison.OrdinalIgnoreCase))
                    return 0;

                if (pNorm == null)
                    return 1;

                if (!string.IsNullOrWhiteSpace(periodoActivo) &&
                    string.Equals(pNorm, periodoActivo, StringComparison.OrdinalIgnoreCase) &&
                    !EsPeriodoFuturoRespectoTarget(pNorm))
                    return 2;

                return 3;
            }

            static string NormalizarCargo(string? cargo) =>
                string.Equals(cargo?.Trim(), "COORD_ACAD", StringComparison.OrdinalIgnoreCase)
                    ? "COORD_ACADEMICO"
                    : (cargo?.Trim().ToUpperInvariant() ?? string.Empty);

            return todasActivas
                .Where(a => !EsPeriodoFuturoRespectoTarget(a.IdPeriodo))
                .GroupBy(a => new
                {
                    Cargo = NormalizarCargo(a.CargoCurricular),
                    IdCarrera = NormalizarCargo(a.CargoCurricular) == "COORD_CARRERA" ? a.IdCarrera : null
                })
                .Select(g => g
                    .OrderBy(a => PrioridadPeriodo(a.IdPeriodo))
                    .ThenByDescending(a => ObtenerFechaPeriodo(a.IdPeriodo) ?? DateOnly.MinValue)
                    .ThenByDescending(a => a.FechaDesignacion)
                    .ThenByDescending(a => a.IdAutoridad)
                    .First())
                .ToList();
        }

        public async Task<DocAutoridadCurricular?> GetRectorAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default)
        {
            var autoridades = await GetAutoridadesVigentesAsync(idPeriodo, cancellationToken);
            return autoridades.FirstOrDefault(a =>
                string.Equals(a.CargoCurricular, "RECTOR", StringComparison.OrdinalIgnoreCase));
        }

        public async Task<DocAutoridadCurricular?> GetVicerrectorAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default)
        {
            var autoridades = await GetAutoridadesVigentesAsync(idPeriodo, cancellationToken);
            return autoridades.FirstOrDefault(a =>
                string.Equals(a.CargoCurricular, "VICERRECTOR", StringComparison.OrdinalIgnoreCase));
        }

        public async Task<DocAutoridadCurricular?> GetCoordinadorAcademicoAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default)
        {
            var autoridades = await GetAutoridadesVigentesAsync(idPeriodo, cancellationToken);
            return autoridades.FirstOrDefault(a =>
                string.Equals(a.CargoCurricular, "COORD_ACADEMICO", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(a.CargoCurricular, "COORD_ACAD", StringComparison.OrdinalIgnoreCase));
        }

        public async Task<DocAutoridadCurricular?> GetCoordinadorCarreraAsync(
            int idCarrera,
            string? idPeriodo = null,
            CancellationToken cancellationToken = default)
        {
            var autoridades = await GetAutoridadesVigentesAsync(idPeriodo, cancellationToken);
            return autoridades.FirstOrDefault(a =>
                string.Equals(a.CargoCurricular, "COORD_CARRERA", StringComparison.OrdinalIgnoreCase) &&
                a.IdCarrera == idCarrera);
        }

        public async Task<List<int>> GetCarrerasCoordinadasAsync(
            string idSigafi,
            string? idPeriodo = null,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(idSigafi))
                return new List<int>();

            var sigafiNorm = idSigafi.Trim();
            var autoridades = await GetAutoridadesVigentesAsync(idPeriodo, cancellationToken);

            return autoridades
                .Where(a => string.Equals(a.CargoCurricular, "COORD_CARRERA", StringComparison.OrdinalIgnoreCase) &&
                            a.IdCarrera.HasValue &&
                            string.Equals(a.IdSigafi?.Trim(), sigafiNorm, StringComparison.OrdinalIgnoreCase))
                .Select(a => a.IdCarrera!.Value)
                .Distinct()
                .ToList();
        }

        public async Task<bool> EsAutoridadActivaAsync(
            string idSigafi,
            string? idPeriodo = null,
            params string[] cargos)
        {
            if (string.IsNullOrWhiteSpace(idSigafi))
                return false;

            var sigafiNorm = idSigafi.Trim();
            var autoridades = await GetAutoridadesVigentesAsync(idPeriodo);
            var cargosSet = cargos != null && cargos.Length > 0
                ? cargos.Select(c => string.Equals(c?.Trim(), "COORD_ACAD", StringComparison.OrdinalIgnoreCase)
                    ? "COORD_ACADEMICO"
                    : (c?.Trim().ToUpperInvariant() ?? string.Empty)).ToHashSet()
                : null;

            return autoridades.Any(a =>
                string.Equals(a.IdSigafi?.Trim(), sigafiNorm, StringComparison.OrdinalIgnoreCase) &&
                (cargosSet == null || cargosSet.Contains(
                    string.Equals(a.CargoCurricular?.Trim(), "COORD_ACAD", StringComparison.OrdinalIgnoreCase)
                        ? "COORD_ACADEMICO"
                        : (a.CargoCurricular?.Trim().ToUpperInvariant() ?? string.Empty))));
        }
    }
}
