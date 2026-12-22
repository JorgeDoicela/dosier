using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using dosier_application.Academico;
using dosier_infrastructure.Academico;
using dosier_infrastructure.data.models;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dosier.Infrastructure.Common.Documents;

public class DocumentAccessPolicy : IDocumentAccessPolicy
{
    private readonly DosierContext _db;
    private readonly IPeriodoInstitucionalResolver _periodoResolver;

    public DocumentAccessPolicy(DosierContext db, IPeriodoInstitucionalResolver? periodoResolver = null)
    {
        _db = db;
        _periodoResolver = periodoResolver ?? new PeriodoInstitucionalResolver(
            db,
            NullLogger<PeriodoInstitucionalResolver>.Instance);
    }

    public async Task<DocumentAccessRole> ResolveAccessRoleAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var normalizedRoles = roles
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Select(r => r.Trim().ToLowerInvariant())
            .ToHashSet();

        bool isAdmin = normalizedRoles.Contains("dosier_admin");
        bool isVicerrector = normalizedRoles.Contains("dosier_vicerrector");
        bool isCoordAcad = normalizedRoles.Contains("dosier_coord_acad");
        bool isCoordCarrera = normalizedRoles.Contains("dosier_coord_carrera");

        var instance = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);

        if (instance == null)
        {
            return isAdmin ? DocumentAccessRole.Revisor : DocumentAccessRole.SinAcceso;
        }

        // 1. Verificar titularidad directa por id_docente_propietario o created_by
        if (!string.IsNullOrWhiteSpace(idSigafi) &&
            !string.IsNullOrWhiteSpace(instance.IdDocentePropietario) &&
            string.Equals(instance.IdDocentePropietario.Trim(), idSigafi.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return DocumentAccessRole.Propietario;
        }

        if (string.Equals(instance.CreatedBy, idUsuario.ToString(), StringComparison.OrdinalIgnoreCase) ||
            (!string.IsNullOrWhiteSpace(idSigafi) && string.Equals(instance.CreatedBy, idSigafi, StringComparison.OrdinalIgnoreCase)))
        {
            return DocumentAccessRole.Propietario;
        }

        // 2. Verificar colaboración agnóstica aceptada en doc_documento_colaboradores
        if (!string.IsNullOrWhiteSpace(idSigafi))
        {
            bool isColab = await _db.DocDocumentoColaboradores
                .AsNoTracking()
                .AnyAsync(c =>
                    c.InstanceUuid == instanceUuid &&
                    c.IdSigafiDocente == idSigafi &&
                    c.EstadoInvitacion == "Aceptado", cancellationToken);

            if (isColab)
                return DocumentAccessRole.Colaborador;
        }

        // 3. Fallback retrocompatible para instancias PEA históricas cuyo propietario solo figure en doc_pea
        if (string.Equals(instance.TemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase))
        {
            var pea = await _db.DocPeas
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.Uuid == instance.EntityUuid, cancellationToken);

            if (pea != null && !string.IsNullOrWhiteSpace(idSigafi))
            {
                if (string.Equals(pea.IdDocenteElaborador?.Trim(), idSigafi.Trim(), StringComparison.OrdinalIgnoreCase))
                    return DocumentAccessRole.Propietario;

                if (pea.EstadoColaboracion == "Aprobada" &&
                    string.Equals(pea.IdDocenteColaborador?.Trim(), idSigafi.Trim(), StringComparison.OrdinalIgnoreCase))
                    return DocumentAccessRole.Colaborador;

                if (!string.IsNullOrWhiteSpace(pea.ColaboradoresJson))
                {
                    try
                    {
                        var list = JsonSerializer.Deserialize<List<Dictionary<string, object>>>(pea.ColaboradoresJson);
                        if (list?.Any(c =>
                                c.TryGetValue("id_docente", out var id) &&
                                string.Equals(id?.ToString()?.Trim(), idSigafi.Trim(), StringComparison.OrdinalIgnoreCase) &&
                                c.TryGetValue("estado", out var st) &&
                                string.Equals(st?.ToString(), "Aprobada", StringComparison.OrdinalIgnoreCase)) == true)
                        {
                            return DocumentAccessRole.Colaborador;
                        }
                    }
                    catch
                    {
                        // Ignorar JSON legado malformado sin conceder acceso
                    }
                }
            }
        }

        // 4. Autoridades superiores (alcance institucional)
        if (isAdmin || isVicerrector || isCoordAcad)
            return DocumentAccessRole.Revisor;

        // 5. Coordinador de Carrera: acceso a documentos de su carrera o de ámbito CARRERA/ASIGNATURA bajo su coordinación
        if (isCoordCarrera)
        {
            if (!instance.IdCarrera.HasValue || string.IsNullOrWhiteSpace(idSigafi))
                return DocumentAccessRole.Revisor;

            bool coordinaCarrera = await _db.DocAutoridadesCurriculares
                .AsNoTracking()
                .AnyAsync(a =>
                    a.EsActivo &&
                    a.IdCarrera == instance.IdCarrera &&
                    a.IdSigafi == idSigafi &&
                    a.CargoCurricular == "COORD_CARRERA", cancellationToken);

            if (coordinaCarrera)
                return DocumentAccessRole.Revisor;
        }

        // 6. Consulta histórica en modo solo lectura: documentos de períodos anteriores aprobados o de asignaturas que el docente dicta en el período activo
        var instancePeriodo = instance.IdPeriodo;
        if (string.IsNullOrWhiteSpace(instancePeriodo) && instance.IdExpediente.HasValue)
        {
            instancePeriodo = await _db.DocExpedientesCurriculares.AsNoTracking()
                .Where(e => e.IdExpediente == instance.IdExpediente.Value)
                .Select(e => e.IdPeriodo)
                .FirstOrDefaultAsync(cancellationToken);
        }

        if (!string.IsNullOrWhiteSpace(instancePeriodo))
        {
            var periodoActivo = await _periodoResolver.GetIdPeriodoActivoAsync(cancellationToken);
            if (!string.IsNullOrWhiteSpace(periodoActivo) &&
                !string.Equals(instancePeriodo.Trim(), periodoActivo.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                if (instance.State == DocumentState.Signed ||
                    string.Equals(instance.WorkflowState, "Aprobado", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(instance.WorkflowState, "Publicado", StringComparison.OrdinalIgnoreCase))
                {
                    return DocumentAccessRole.Lector;
                }

                if (!string.IsNullOrWhiteSpace(idSigafi) && instance.IdAsignatura.HasValue)
                {
                    bool dictaActiva = await _db.AsignacionesProfesores.AsNoTracking()
                        .AnyAsync(a => a.IdProfesor == idSigafi
                            && a.IdPeriodo == periodoActivo
                            && a.IdAsignatura == instance.IdAsignatura.Value
                            && a.Activo == 1, cancellationToken);
                    if (dictaActiva)
                        return DocumentAccessRole.Lector;
                }
            }
        }

        return DocumentAccessRole.SinAcceso;
    }

    public async Task<bool> CanReadAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var access = await ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
        return access != DocumentAccessRole.SinAcceso;
    }

    public async Task<bool> CanEditAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var instance = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);

        if (instance == null) return false;
        if (instance.State is DocumentState.Signed or DocumentState.Archived or DocumentState.Annulled) return false;

        var instancePeriodo = instance.IdPeriodo;
        if (string.IsNullOrWhiteSpace(instancePeriodo) && instance.IdExpediente.HasValue)
        {
            instancePeriodo = await _db.DocExpedientesCurriculares.AsNoTracking()
                .Where(e => e.IdExpediente == instance.IdExpediente.Value)
                .Select(e => e.IdPeriodo)
                .FirstOrDefaultAsync(cancellationToken);
        }
        if (!string.IsNullOrWhiteSpace(instancePeriodo))
        {
            var periodoActivo = await _periodoResolver.GetIdPeriodoActivoAsync(cancellationToken);
            if (!string.IsNullOrWhiteSpace(periodoActivo) &&
                !string.Equals(instancePeriodo.Trim(), periodoActivo.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }
        }

        var editableStates = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Borrador", "Observado", "Corregido"
        };
        if (!editableStates.Contains(instance.WorkflowState))
            return false;

        var access = await ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
        return access is DocumentAccessRole.Propietario or DocumentAccessRole.Colaborador
               || roles.Any(r => string.Equals(r, "dosier_admin", StringComparison.OrdinalIgnoreCase));
    }
}
