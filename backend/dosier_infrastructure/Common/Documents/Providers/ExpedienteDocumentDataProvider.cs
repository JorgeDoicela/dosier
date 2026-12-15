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

    public ExpedienteDocumentDataProvider(DosierContext db)
    {
        _db = db;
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

            var periodoDetalle = !string.IsNullOrWhiteSpace(exp.IdPeriodo)
                ? await _db.Periodos.AsNoTracking()
                    .Where(p => p.IdPeriodo == exp.IdPeriodo)
                    .Select(p => p.Detalle)
                    .FirstOrDefaultAsync(ct)
                : null;

            var docenteNombre = !string.IsNullOrWhiteSpace(exp.IdDocenteResponsable)
                ? await _db.Profesores.AsNoTracking()
                    .Where(p => p.IdProfesor == exp.IdDocenteResponsable)
                    .Select(p => (p.Nombres + " " + p.Apellidos).Trim())
                    .FirstOrDefaultAsync(ct)
                : null;

            return new
            {
                IdExpediente = exp.IdExpediente,
                UuidExpediente = exp.Uuid,
                CodigoExpediente = exp.CodigoExpediente,
                IdPeriodo = exp.IdPeriodo,
                Periodo = !string.IsNullOrWhiteSpace(periodoDetalle) ? periodoDetalle : exp.IdPeriodo,
                NombrePeriodo = !string.IsNullOrWhiteSpace(periodoDetalle) ? periodoDetalle : exp.IdPeriodo,
                IdCarrera = exp.IdCarrera,
                Carrera = carrera?.Carrera1 ?? string.Empty,
                CodigoCarrera = !string.IsNullOrWhiteSpace(carrera?.CodigoCases) ? carrera!.CodigoCases : (carrera?.AliasCarrera ?? string.Empty),
                IdAsignatura = exp.IdAsignatura,
                NombreAsignatura = asig?.Asignatura1 ?? string.Empty,
                CodigoAsignatura = asig?.Codigo ?? string.Empty,
                Paralelo = exp.Paralelo,
                DocenteElaborador = docenteNombre ?? string.Empty,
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

        var perName = !string.IsNullOrWhiteSpace(inst.IdPeriodo)
            ? await _db.Periodos.AsNoTracking()
                .Where(p => p.IdPeriodo == inst.IdPeriodo)
                .Select(p => p.Detalle)
                .FirstOrDefaultAsync(ct)
            : null;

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
