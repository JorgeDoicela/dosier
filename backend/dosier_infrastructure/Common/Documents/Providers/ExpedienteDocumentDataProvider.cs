using Microsoft.EntityFrameworkCore;
using Dosier.Application.Common.Documents;
using dosier_infrastructure.data.models;

namespace Dosier.Infrastructure.Common.Documents.Providers;

/// <summary>
/// Proveedor de datos agnóstico para documentos del portafolio curricular
/// vinculados a un Expediente Curricular, Asignatura, Docente o Carrera
/// (Plan Analítico, Guías APE, Guías de Estudio, Tutorías, Informes de Carrera).
/// </summary>
public class ExpedienteDocumentDataProvider : IDocumentDataProvider
{
    private readonly DosierContext _db;
    private readonly dosier_application.Academico.IPeriodoInstitucionalResolver _periodoResolver;

    public ExpedienteDocumentDataProvider(
        DosierContext db,
        dosier_application.Academico.IPeriodoInstitucionalResolver? periodoResolver = null)
    {
        _db = db;
        _periodoResolver = periodoResolver ?? new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
            db,
            Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance);
    }

    public bool CanHandle(string entityType) =>
        entityType.Equals("Expediente", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("ASIGNATURA", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("DOCENTE", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("CARRERA", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("PLAN_ANALITICO", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("SEGUIMIENTO_TUTORIAS", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("INFORME_ACOMPANAMIENTO_CARRERA", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("GUIA_APE", StringComparison.OrdinalIgnoreCase) ||
        entityType.Equals("GUIA_ESTUDIO", StringComparison.OrdinalIgnoreCase);

    public async Task<object> GetDocumentDataAsync(string entityUuid, CancellationToken ct = default)
    {
        var exp = await _db.DocExpedientesCurriculares
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Uuid == entityUuid, ct);

        if (exp != null)
        {
            var carrera = await _db.Carreras.AsNoTracking()
                .Where(c => c.IdCarrera == exp.IdCarrera)
                .Select(c => new { c.Carrera1, c.CodigoCases, c.AliasCarrera })
                .FirstOrDefaultAsync(ct);

            var asig = await _db.Asignaturas.AsNoTracking()
                .Where(a => a.IdAsignatura == exp.IdAsignatura)
                .Select(a => new { a.Asignatura1, a.Codigo })
                .FirstOrDefaultAsync(ct);

            var periodoDetalle = await _periodoResolver.GetNombrePeriodoAsync(exp.IdPeriodo, ct);

            var docenteNombre = !string.IsNullOrWhiteSpace(exp.IdDocenteResponsable)
                ? await _db.Profesores.AsNoTracking()
                    .Where(p => p.IdProfesor == exp.IdDocenteResponsable)
                    .Select(p => (p.Nombres + " " + p.Apellidos).Trim())
                    .FirstOrDefaultAsync(ct)
                : null;

            var docenteEmail = !string.IsNullOrWhiteSpace(exp.IdDocenteResponsable)
                ? await _db.Users.AsNoTracking()
                    .Where(u => u.IdSigafi == exp.IdDocenteResponsable)
                    .Select(u => u.EmailInstitucional)
                    .FirstOrDefaultAsync(ct)
                : null;

            var pea = await _db.DocPeas.AsNoTracking()
                .Where(p => p.IdAsignacion == exp.IdAsignacion ||
                            (p.IdAsignatura == exp.IdAsignatura && p.IdPeriodo == exp.IdPeriodo))
                .OrderByDescending(p => p.IdPea)
                .Select(p => new
                {
                    p.Creditos,
                    p.Modalidad,
                    p.SemestreNivel,
                    p.HorasContactoDocente,
                    p.HorasPracticoExperimental,
                    p.HorasAutonomo,
                    p.TotalHorasAsignatura
                })
                .FirstOrDefaultAsync(ct);

            var periodoDisplay = !string.IsNullOrWhiteSpace(periodoDetalle) ? periodoDetalle : exp.IdPeriodo;
            decimal hDoc = pea?.HorasContactoDocente ?? 0;
            decimal hPrac = pea?.HorasPracticoExperimental ?? 0;
            decimal hAuto = pea?.HorasAutonomo ?? 0;
            decimal hTotal = pea?.TotalHorasAsignatura ?? (hDoc + hPrac + hAuto);

            static string Weekly(decimal h) => h <= 0 ? "0" : Math.Round(h / 19m, 1).ToString("0.#", System.Globalization.CultureInfo.InvariantCulture);

            return new
            {
                IdExpediente = exp.IdExpediente,
                UuidExpediente = exp.Uuid,
                CodigoExpediente = exp.CodigoExpediente,
                IdPeriodo = exp.IdPeriodo,
                Periodo = periodoDisplay,
                PeriodoAcademico = periodoDisplay,
                NombrePeriodo = periodoDisplay,
                IdCarrera = exp.IdCarrera,
                Carrera = carrera?.Carrera1 ?? string.Empty,
                CodigoCarrera = !string.IsNullOrWhiteSpace(carrera?.CodigoCases) ? carrera!.CodigoCases : (carrera?.AliasCarrera ?? string.Empty),
                IdAsignatura = exp.IdAsignatura,
                NombreAsignatura = asig?.Asignatura1 ?? string.Empty,
                CodigoAsignatura = asig?.Codigo ?? string.Empty,
                Modalidad = pea?.Modalidad ?? "Presencial",
                Nivel = pea?.SemestreNivel ?? string.Empty,
                Creditos = pea != null ? pea.Creditos.ToString(System.Globalization.CultureInfo.InvariantCulture) : string.Empty,
                Paralelo = exp.Paralelo,
                DocenteElaborador = docenteNombre ?? string.Empty,
                ProfesorResponsable = docenteNombre ?? string.Empty,
                EmailDocente = docenteEmail ?? string.Empty,
                HorasDocencia = hDoc,
                HorasPractico = hPrac,
                HorasAutonomo = hAuto,
                TotalHoras = hTotal,
                HorasDocenciaSemana = Weekly(hDoc),
                HorasPracticoSemana = Weekly(hPrac),
                HorasAutonomoSemana = Weekly(hAuto),
                SnapshotCurricularJson = exp.SnapshotCurricularJson
            };
        }

        // Fallback para instancias de ámbito DOCENTE o CARRERA sin expediente de asignatura
        var inst = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.EntityUuid == entityUuid || i.Uuid == entityUuid, ct);

        if (inst == null)
        {
            return new { EntityUuid = entityUuid };
        }

        var carrName = inst.IdCarrera.HasValue
            ? await _db.Carreras.AsNoTracking()
                .Where(c => c.IdCarrera == inst.IdCarrera.Value)
                .Select(c => c.Carrera1)
                .FirstOrDefaultAsync(ct)
            : null;

        var perName = await _periodoResolver.GetNombrePeriodoAsync(inst.IdPeriodo, ct);

        var docName = !string.IsNullOrWhiteSpace(inst.IdDocentePropietario)
            ? await _db.Profesores.AsNoTracking()
                .Where(p => p.IdProfesor == inst.IdDocentePropietario)
                .Select(p => (p.Nombres + " " + p.Apellidos).Trim())
                .FirstOrDefaultAsync(ct)
            : null;

        return new
        {
            InstanceUuid = inst.Uuid,
            EntityUuid = inst.EntityUuid,
            ScopeType = inst.ScopeType,
            IdPeriodo = inst.IdPeriodo,
            Periodo = !string.IsNullOrWhiteSpace(perName) ? perName : inst.IdPeriodo,
            NombrePeriodo = !string.IsNullOrWhiteSpace(perName) ? perName : inst.IdPeriodo,
            IdCarrera = inst.IdCarrera,
            Carrera = carrName ?? string.Empty,
            DocenteElaborador = docName ?? string.Empty
        };
    }
}
