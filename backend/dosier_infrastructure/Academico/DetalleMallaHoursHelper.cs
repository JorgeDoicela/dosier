using System;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Academico
{
    public readonly record struct DetalleMallaPeriodHours(
        int TotalHoras,
        decimal HorasDocente,
        decimal HorasPracticoExperimental,
        decimal HorasAutonomas,
        bool HasBreakdown);

    /// <summary>
    /// Resuelve y sincroniza de forma consistente las horas del periodo y semanales de SIGAFI (detallemallas).
    /// En SIGAFI:
    /// - horasDocente, horasPracticoExperimental, horasAutonomas almacenan horas SEMANALES (decimal 10,2).
    /// - horasDocentePeriodo, horasPracticoExperimentalPeriodo, horasAutonomasPeriodo almacenan horas TOTALES DEL PERIODO.
    /// - horas almacena el total de horas de la asignatura en el periodo (creditos * 48).
    /// </summary>
    public static class DetalleMallaHoursHelper
    {
        public const decimal DefaultSemanasPeriodo = 16m;

        public static DetalleMallaPeriodHours ResolvePeriodHours(DetalleMalla? detalle)
        {
            if (detalle == null)
                return new DetalleMallaPeriodHours(0, 0m, 0m, 0m, false);

            var totalHoras = detalle.Horas ?? 0;
            if (totalHoras <= 0 && (detalle.Creditos ?? 0) > 0)
            {
                totalHoras = (detalle.Creditos ?? 0) * 48;
            }

            var cdPeriodo = detalle.HorasDocentePeriodo ?? 0m;
            var apePeriodo = detalle.HorasPracticoExperimentalPeriodo ?? 0m;
            var aaPeriodo = detalle.HorasAutonomasPeriodo ?? 0m;
            var sumaPeriodo = cdPeriodo + apePeriodo + aaPeriodo;

            if (sumaPeriodo > 0m)
            {
                if (totalHoras <= 0)
                {
                    totalHoras = (int)Math.Round(sumaPeriodo, MidpointRounding.AwayFromZero);
                }

                var aaFinal = aaPeriodo > 0m || Math.Abs(sumaPeriodo - totalHoras) < 0.01m
                    ? aaPeriodo
                    : Math.Max(0m, totalHoras - cdPeriodo - apePeriodo);

                return new DetalleMallaPeriodHours(totalHoras, cdPeriodo, apePeriodo, aaFinal, true);
            }

            // Fallback para mallas historicas/pruebas donde solo existan horasDocente / horasPracticoExperimental
            var cdSem = detalle.HorasDocente ?? 0m;
            var apeSem = detalle.HorasPracticoExperimental ?? 0m;
            var aaSem = detalle.HorasAutonomas ?? 0m;
            var sumaSem = cdSem + apeSem + aaSem;

            if (sumaSem > 0m)
            {
                if (aaSem > 0m && totalHoras > 0 && sumaSem < totalHoras)
                {
                    var factor = totalHoras / sumaSem;
                    if (factor >= 2m && factor <= 24m && Math.Abs(factor - Math.Round(factor)) < 0.05m)
                    {
                        var semanas = Math.Round(factor);
                        var cdCalc = Math.Round(cdSem * semanas, 2);
                        var apeCalc = Math.Round(apeSem * semanas, 2);
                        var aaCalc = Math.Max(0m, totalHoras - cdCalc - apeCalc);
                        return new DetalleMallaPeriodHours(totalHoras, cdCalc, apeCalc, aaCalc, true);
                    }
                }

                // Compatibilidad con registros legacy donde horasDocente/APE ya contenian horas totales del periodo
                var aaFallback = totalHoras > 0
                    ? Math.Max(0m, totalHoras - cdSem - apeSem)
                    : aaSem;

                if (totalHoras <= 0)
                {
                    totalHoras = (int)Math.Round(cdSem + apeSem + aaFallback, MidpointRounding.AwayFromZero);
                }

                return new DetalleMallaPeriodHours(totalHoras, cdSem, apeSem, aaFallback, true);
            }

            return new DetalleMallaPeriodHours(totalHoras, 0m, 0m, totalHoras, false);
        }

        public static decimal InferirSemanasPeriodo(DetalleMalla? detalle, decimal defaultSemanas = DefaultSemanasPeriodo)
        {
            if (detalle != null)
            {
                var sumaPeriodo = (detalle.HorasDocentePeriodo ?? 0m)
                    + (detalle.HorasPracticoExperimentalPeriodo ?? 0m)
                    + (detalle.HorasAutonomasPeriodo ?? 0m);
                var sumaSemanal = (detalle.HorasDocente ?? 0m)
                    + (detalle.HorasPracticoExperimental ?? 0m)
                    + (detalle.HorasAutonomas ?? 0m);

                if (sumaPeriodo > 0m && sumaSemanal > 0m)
                {
                    var ratio = sumaPeriodo / sumaSemanal;
                    if (ratio >= 1m && ratio <= 32m)
                    {
                        return ratio;
                    }
                }
            }

            return defaultSemanas > 0m ? defaultSemanas : DefaultSemanasPeriodo;
        }

        public static void ApplyPeriodHours(
            DetalleMalla detalle,
            int totalHoras,
            decimal horasDocentePeriodo,
            decimal horasPracticoPeriodo,
            decimal defaultSemanas = DefaultSemanasPeriodo)
        {
            var semanas = InferirSemanasPeriodo(detalle, defaultSemanas);
            var horasAutonomasPeriodo = Math.Max(0m, totalHoras - horasDocentePeriodo - horasPracticoPeriodo);

            detalle.HorasDocentePeriodo = Math.Round(horasDocentePeriodo, 2);
            detalle.HorasPracticoExperimentalPeriodo = Math.Round(horasPracticoPeriodo, 2);
            detalle.HorasAutonomasPeriodo = Math.Round(horasAutonomasPeriodo, 2);

            detalle.HorasDocente = Math.Round(horasDocentePeriodo / semanas, 2);
            detalle.HorasPracticoExperimental = Math.Round(horasPracticoPeriodo / semanas, 2);
            detalle.HorasAutonomas = Math.Round(horasAutonomasPeriodo / semanas, 2);
        }
    }
}
