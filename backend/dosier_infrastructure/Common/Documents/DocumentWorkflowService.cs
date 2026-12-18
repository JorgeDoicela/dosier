using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using dosier_application.Academico;
using dosier_infrastructure.Academico;
using dosier_infrastructure.data.models;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dosier.Infrastructure.Common.Documents;

public class DocumentWorkflowService : IDocumentWorkflowService
{
    private readonly DosierContext _db;
    private readonly IDocumentAccessPolicy _accessPolicy;
    private readonly IEnumerable<IDocumentValidator> _validators;
    private readonly IPeriodoInstitucionalResolver _periodoResolver;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public DocumentWorkflowService(
        DosierContext db,
        IDocumentAccessPolicy accessPolicy,
        IEnumerable<IDocumentValidator> validators,
        IPeriodoInstitucionalResolver? periodoResolver = null)
    {
        _db = db;
        _accessPolicy = accessPolicy;
        _validators = validators;
        _periodoResolver = periodoResolver ?? new PeriodoInstitucionalResolver(
            db,
            NullLogger<PeriodoInstitucionalResolver>.Instance);
    }

    private async Task<bool> EsInstanciaPeriodoHistoricoAsync(DocumentInstance instance, CancellationToken ct)
    {
        var idPeriodo = instance.IdPeriodo;
        if (string.IsNullOrWhiteSpace(idPeriodo) && instance.IdExpediente.HasValue)
        {
            idPeriodo = await _db.DocExpedientesCurriculares.AsNoTracking()
                .Where(e => e.IdExpediente == instance.IdExpediente.Value)
                .Select(e => e.IdPeriodo)
                .FirstOrDefaultAsync(ct);
        }
        if (string.IsNullOrWhiteSpace(idPeriodo) &&
            string.Equals(instance.TemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase) &&
            !string.IsNullOrWhiteSpace(instance.EntityUuid))
        {
            idPeriodo = await _db.DocPeas.AsNoTracking()
                .Where(p => p.Uuid == instance.EntityUuid && p.Activo)
                .Select(p => p.IdPeriodo)
                .FirstOrDefaultAsync(ct);
        }

        if (string.IsNullOrWhiteSpace(idPeriodo)) return false;
        var periodoActivo = await _periodoResolver.GetIdPeriodoActivoAsync(ct);
        if (string.IsNullOrWhiteSpace(periodoActivo)) return false;

        return !string.Equals(idPeriodo.Trim(), periodoActivo.Trim(), StringComparison.OrdinalIgnoreCase);
    }

    public async Task<DocumentCapabilitiesDto?> GetCapabilitiesAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var instance = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);

        if (instance == null) return null;

        var template = await _db.DocumentTemplates
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Code == instance.TemplateCode, cancellationToken);

        var workflow = ParseWorkflow(template?.WorkflowConfigJson);
        var signaturePolicy = ParseSignaturePolicy(template?.SignaturePolicyJson);
        var accessRole = await _accessPolicy.ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);

        var normalizedRoles = roles
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Select(r => r.Trim().ToLowerInvariant())
            .ToHashSet();
        bool isAdmin = normalizedRoles.Contains("dosier_admin");

        int totalEtapas = workflow.Steps.Count;
        bool esAprobado = string.Equals(instance.WorkflowState, "Aprobado", StringComparison.OrdinalIgnoreCase)
                          || instance.State == DocumentState.Signed;

        var (etapaActual, nextStep) = ResolveCurrentAndNextStep(workflow, instance.WorkflowState);

        bool esPeriodoHistorico = await EsInstanciaPeriodoHistoricoAsync(instance, cancellationToken);

        bool inEditableState = instance.WorkflowState.Equals("Borrador", StringComparison.OrdinalIgnoreCase)
                               || instance.WorkflowState.Equals("Observado", StringComparison.OrdinalIgnoreCase)
                               || instance.WorkflowState.Equals("Corregido", StringComparison.OrdinalIgnoreCase);

        bool puedeEditar = !esAprobado
                           && !esPeriodoHistorico
                           && inEditableState
                           && (accessRole is DocumentAccessRole.Propietario or DocumentAccessRole.Colaborador || isAdmin);

        bool puedeEnviarRevision = !esAprobado
                                   && !esPeriodoHistorico
                                   && inEditableState
                                   && nextStep != null
                                   && (accessRole == DocumentAccessRole.Propietario || isAdmin || HasRole(normalizedRoles, nextStep.Role));

        bool puedeObservar = !esAprobado
                             && !esPeriodoHistorico
                             && !inEditableState
                             && nextStep != null
                             && nextStep.CanObserve
                             && (isAdmin || (accessRole == DocumentAccessRole.Revisor && HasRole(normalizedRoles, nextStep.Role)));

        var firmasActivas = await _db.DocDocumentoFirmas
            .AsNoTracking()
            .Where(f => (f.DocumentoUuid == instance.Uuid || f.DocumentoUuid == instance.EntityUuid) && f.EsValida)
            .ToListAsync(cancellationToken);

        int firmasRequeridas = signaturePolicy.Slots.Count(s => s.Required);
        int firmasCompletadas = firmasActivas.Count;

        SignatureSlotDefinition? nextSlot = signaturePolicy.Slots
            .OrderBy(s => s.Order)
            .FirstOrDefault(slot => !firmasActivas.Any(f =>
                string.Equals(f.FirmanteRol, slot.Key, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(f.FirmanteRol, slot.Role, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(f.FirmanteRol, slot.Label, StringComparison.OrdinalIgnoreCase)));

        bool puedeFirmar = !esAprobado
                           && !esPeriodoHistorico
                           && nextSlot != null
                           && (isAdmin || HasRole(normalizedRoles, nextSlot.Role)
                               || (nextSlot.Order == 1 && accessRole == DocumentAccessRole.Propietario));

        return new DocumentCapabilitiesDto(
            InstanceUuid: instance.Uuid,
            TemplateCode: instance.TemplateCode,
            ScopeType: instance.ScopeType,
            WorkflowState: instance.WorkflowState,
            EtapaActual: etapaActual,
            TotalEtapas: totalEtapas,
            RolRequeridoActual: nextStep?.Role,
            SiguienteEstado: nextStep?.State,
            PuedeEditar: puedeEditar,
            PuedeEnviarRevision: puedeEnviarRevision,
            PuedeObservar: puedeObservar,
            PuedeFirmar: puedeFirmar,
            RolFirmaActual: nextSlot?.Key,
            FirmasCompletadas: firmasCompletadas,
            FirmasRequeridas: firmasRequeridas,
            EsAprobado: esAprobado,
            RolAcceso: accessRole.ToString()
        );
    }

    public async Task<TransitionWorkflowResult> TransitionStateAsync(
        string instanceUuid,
        TransitionWorkflowRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.EstadoDestino))
            return new TransitionWorkflowResult(false, "El estado destino es obligatorio.", null, null, false);

        var instance = await _db.DocumentInstances
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);

        if (instance == null)
            return new TransitionWorkflowResult(false, "Instancia documental no encontrada.", null, null, false);

        if (string.Equals(instance.WorkflowState, "Aprobado", StringComparison.OrdinalIgnoreCase))
            return new TransitionWorkflowResult(false, "El documento ya se encuentra aprobado e inmutable.", instance.WorkflowState, instance.WorkflowState, true);

        if (await EsInstanciaPeriodoHistoricoAsync(instance, cancellationToken))
            return new TransitionWorkflowResult(false, "El documento pertenece a un período académico anterior y es de solo lectura.", instance.WorkflowState, instance.WorkflowState, false);

        var template = await _db.DocumentTemplates
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Code == instance.TemplateCode, cancellationToken);

        var workflow = ParseWorkflow(template?.WorkflowConfigJson);
        var accessRole = await _accessPolicy.ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
        var normalizedRoles = roles.Select(r => r.Trim().ToLowerInvariant()).ToHashSet();
        bool isAdmin = normalizedRoles.Contains("dosier_admin");

        string estadoAnterior = instance.WorkflowState;
        string estadoDestino = request.EstadoDestino.Trim();
        string? etapaNombre = null;
        bool finaliza = false;

        if (estadoDestino.Equals("Observado", StringComparison.OrdinalIgnoreCase))
        {
            var (_, currentNext) = ResolveCurrentAndNextStep(workflow, estadoAnterior);
            bool isSupervisorAuthority = accessRole == DocumentAccessRole.Revisor
                || normalizedRoles.Contains("dosier_coord_carrera")
                || normalizedRoles.Contains("dosier_coord_acad")
                || normalizedRoles.Contains("dosier_vicerrector");
            if (!isAdmin && !(currentNext?.CanObserve == true && isSupervisorAuthority && HasRole(normalizedRoles, currentNext.Role)))
            {
                return new TransitionWorkflowResult(false, "No tiene permisos para observar el documento en su etapa actual.", estadoAnterior, null, false);
            }
            etapaNombre = "Devolución con observaciones";
            instance.ReopenForRevision();
            instance.SetWorkflowState("Observado", markApproved: false);
        }
        else if (estadoDestino.Equals("Corregido", StringComparison.OrdinalIgnoreCase))
        {
            if (!estadoAnterior.Equals("Observado", StringComparison.OrdinalIgnoreCase))
                return new TransitionWorkflowResult(false, "Solo un documento en estado Observado puede pasar a Corregido.", estadoAnterior, null, false);

            if (!isAdmin && accessRole is not (DocumentAccessRole.Propietario or DocumentAccessRole.Colaborador))
                return new TransitionWorkflowResult(false, "Solo el propietario o colaborador puede marcar el documento como corregido.", estadoAnterior, null, false);

            var validation = await RunValidatorsAsync(instance, cancellationToken);
            if (!validation.IsValid)
                return new TransitionWorkflowResult(false, "El documento no cumple las validaciones normativas.", estadoAnterior, null, false, validation.Errors);

            etapaNombre = "Subsanación de observaciones";
            instance.IncrementContentVersion();
            instance.SetWorkflowState("Corregido", markApproved: false);
            instance.TransitionTo(DocumentState.Review);
        }
        else
        {
            var (_, expectedNext) = ResolveCurrentAndNextStep(workflow, estadoAnterior);
            var targetStep = workflow.Steps.FirstOrDefault(s =>
                string.Equals(s.State, estadoDestino, StringComparison.OrdinalIgnoreCase));

            if (targetStep == null)
                return new TransitionWorkflowResult(false, $"El estado '{estadoDestino}' no está definido en el workflow de '{instance.TemplateCode}'.", estadoAnterior, null, false);

            if (!isAdmin && expectedNext != null && !string.Equals(expectedNext.State, targetStep.State, StringComparison.OrdinalIgnoreCase))
                return new TransitionWorkflowResult(false, $"Transición inválida desde '{estadoAnterior}'. La etapa esperada es '{expectedNext.State}'.", estadoAnterior, null, false);

            bool hasStepPermission = isAdmin
                                     || HasRole(normalizedRoles, targetStep.Role)
                                     || (targetStep.Order == 1 && accessRole == DocumentAccessRole.Propietario);

            if (!hasStepPermission)
                return new TransitionWorkflowResult(false, $"Se requiere el rol '{targetStep.Role}' para avanzar a '{targetStep.State}'.", estadoAnterior, null, false);

            // Ejecutar validadores Strategy antes de salir de Borrador/Observado o aprobar
            var validation = await RunValidatorsAsync(instance, cancellationToken);
            if (!validation.IsValid)
                return new TransitionWorkflowResult(false, "El documento no cumple las validaciones normativas.", estadoAnterior, null, false, validation.Errors);

            etapaNombre = targetStep.Label;
            finaliza = targetStep.Finalizes || estadoDestino.Equals("Aprobado", StringComparison.OrdinalIgnoreCase);

            instance.SetWorkflowState(targetStep.State, markApproved: finaliza);
            instance.TransitionTo(finaliza ? DocumentState.Signed : DocumentState.Review);
        }

        string hash = ComputeSnapshotSha256(instance.DataSnapshotJson ?? instance.Uuid);
        string rolPrincipal = ResolvePrimaryRole(normalizedRoles);

        _db.DocDocumentoTrazabilidades.Add(new DocDocumentoTrazabilidad
        {
            IdSistema = instance.IdSistema,
            InstanceUuid = instance.Uuid,
            EstadoAnterior = estadoAnterior,
            EstadoNuevo = instance.WorkflowState,
            EtapaWorkflow = etapaNombre,
            Motivo = request.Motivo,
            IdUsuario = idUsuario,
            RolUsuario = rolPrincipal,
            HashIntegridadSha256 = hash,
            FechaTransicion = DateTime.UtcNow
        });

        // Sincronización bidireccional con DocPea cuando el documento es PEA_OFICIAL
        if (string.Equals(instance.TemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(instance.EntityUuid))
        {
            var pea = await _db.DocPeas
                .FirstOrDefaultAsync(p => p.Uuid == instance.EntityUuid && p.Activo, cancellationToken);
            if (pea != null)
            {
                var now = DateTime.UtcNow;
                pea.Estado = instance.WorkflowState;
                pea.FechaModificacion = now;
                if (instance.WorkflowState.Equals("RevisadoCoord", StringComparison.OrdinalIgnoreCase))
                    pea.FechaRevisadoCoord = now;
                else if (instance.WorkflowState.Equals("RevisadoAcad", StringComparison.OrdinalIgnoreCase))
                    pea.FechaRevisadoAcad = now;
                else if (finaliza)
                    pea.FechaAprobado = now;
            }
        }

        await _db.SaveChangesAsync(cancellationToken);

        return new TransitionWorkflowResult(true, null, estadoAnterior, instance.WorkflowState, finaliza);
    }

    public async Task<DocumentValidationResult?> ValidateInstanceAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default)
    {
        var instance = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);

        if (instance == null) return null;

        return await RunValidatorsAsync(instance, cancellationToken);
    }

    public async Task<IReadOnlyList<DocumentObservacionDto>> GetObservacionesAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default)
    {
        var items = await _db.DocDocumentoObservaciones
            .AsNoTracking()
            .Where(o => o.InstanceUuid == instanceUuid)
            .OrderByDescending(o => o.FechaCreacion)
            .ToListAsync(cancellationToken);

        var userIds = items.Where(i => i.IdUsuarioAutor.HasValue).Select(i => i.IdUsuarioAutor!.Value).Distinct().ToList();
        var usersMap = userIds.Count > 0
            ? await _db.Users.AsNoTracking()
                .Where(u => userIds.Contains(u.IdUsuario))
                .ToDictionaryAsync(u => u.IdUsuario, u => u.Nombre, cancellationToken)
            : new Dictionary<int, string?>();

        return items.Select(o => new DocumentObservacionDto(
            o.IdObservacion,
            o.Uuid,
            o.InstanceUuid,
            o.Seccion,
            o.Descripcion,
            o.Estado,
            o.IdUsuarioAutor,
            o.IdUsuarioAutor.HasValue && usersMap.TryGetValue(o.IdUsuarioAutor.Value, out var name) ? name : null,
            o.RolAutor,
            o.RespuestaDocente,
            o.FechaCreacion,
            o.FechaSubsanacion
        )).ToList();
    }

    public async Task<DocumentObservacionDto?> AddObservacionAsync(
        string instanceUuid,
        CreateObservacionRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var instance = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);
        if (instance == null) return null;

        var access = await _accessPolicy.ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
        var normalizedRoles = roles.Select(r => r.Trim().ToLowerInvariant()).ToHashSet();
        bool hasReviewerRole = normalizedRoles.Contains("dosier_admin")
            || normalizedRoles.Contains("dosier_coord_carrera")
            || normalizedRoles.Contains("dosier_coord_acad")
            || normalizedRoles.Contains("dosier_vicerrector");
        if (access != DocumentAccessRole.Revisor && !(access == DocumentAccessRole.Propietario && hasReviewerRole) && !normalizedRoles.Contains("dosier_admin"))
            return null;

        var entity = new DocDocumentoObservacion
        {
            IdSistema = instance.IdSistema,
            Uuid = Guid.NewGuid().ToString(),
            InstanceUuid = instanceUuid,
            Seccion = request.Seccion.Trim(),
            Descripcion = request.Descripcion.Trim(),
            Estado = "Pendiente",
            IdUsuarioAutor = idUsuario,
            RolAutor = ResolvePrimaryRole(normalizedRoles),
            FechaCreacion = DateTime.UtcNow
        };

        _db.DocDocumentoObservaciones.Add(entity);
        await _db.SaveChangesAsync(cancellationToken);

        var autorNombre = await _db.Users.AsNoTracking()
            .Where(u => u.IdUsuario == idUsuario)
            .Select(u => u.Nombre)
            .FirstOrDefaultAsync(cancellationToken);

        return new DocumentObservacionDto(
            entity.IdObservacion, entity.Uuid, entity.InstanceUuid, entity.Seccion, entity.Descripcion,
            entity.Estado, entity.IdUsuarioAutor, autorNombre, entity.RolAutor,
            entity.RespuestaDocente, entity.FechaCreacion, entity.FechaSubsanacion);
    }

    public async Task<bool> SubsanarObservacionAsync(
        string instanceUuid,
        string observacionUuid,
        SubsanarObservacionRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var access = await _accessPolicy.ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
        bool isAdmin = roles.Any(r => string.Equals(r, "dosier_admin", StringComparison.OrdinalIgnoreCase));
        if (access is not (DocumentAccessRole.Propietario or DocumentAccessRole.Colaborador) && !isAdmin)
            return false;

        var obs = await _db.DocDocumentoObservaciones
            .FirstOrDefaultAsync(o => o.InstanceUuid == instanceUuid && o.Uuid == observacionUuid, cancellationToken);
        if (obs == null) return false;

        obs.RespuestaDocente = request.RespuestaDocente.Trim();
        obs.Estado = "Subsanada";
        obs.FechaSubsanacion = DateTime.UtcNow;

        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<bool> DeleteObservacionAsync(
        string instanceUuid,
        int idObservacion,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var obs = await _db.DocDocumentoObservaciones
            .FirstOrDefaultAsync(o => o.InstanceUuid == instanceUuid && o.IdObservacion == idObservacion, cancellationToken);
        if (obs == null) return false;

        var normalizedRoles = roles.Select(r => r.Trim().ToLowerInvariant()).ToHashSet();
        bool isAdmin = normalizedRoles.Contains("dosier_admin");
        bool isAuthor = obs.IdUsuarioAutor.HasValue && obs.IdUsuarioAutor.Value == idUsuario;

        if (!isAdmin && !isAuthor)
        {
            var access = await _accessPolicy.ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
            if (access != DocumentAccessRole.Revisor) return false;
        }

        _db.DocDocumentoObservaciones.Remove(obs);
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<IReadOnlyList<DocumentTrazabilidadDto>> GetTrazabilidadAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default)
    {
        var items = await _db.DocDocumentoTrazabilidades
            .AsNoTracking()
            .Where(t => t.InstanceUuid == instanceUuid)
            .OrderByDescending(t => t.FechaTransicion)
            .ToListAsync(cancellationToken);

        var userIds = items.Where(i => i.IdUsuario.HasValue).Select(i => i.IdUsuario!.Value).Distinct().ToList();
        var usersMap = userIds.Count > 0
            ? await _db.Users.AsNoTracking()
                .Where(u => userIds.Contains(u.IdUsuario))
                .ToDictionaryAsync(u => u.IdUsuario, u => u.Nombre, cancellationToken)
            : new Dictionary<int, string?>();

        return items.Select(t => new DocumentTrazabilidadDto(
            t.IdTrazabilidad,
            t.InstanceUuid,
            t.EstadoAnterior,
            t.EstadoNuevo,
            t.EtapaWorkflow,
            t.Motivo,
            t.IdUsuario,
            t.IdUsuario.HasValue && usersMap.TryGetValue(t.IdUsuario.Value, out var name) ? name : null,
            t.RolUsuario,
            t.HashIntegridadSha256,
            t.FechaTransicion
        )).ToList();
    }

    public async Task<IReadOnlyList<DocumentColaboradorDto>> GetColaboradoresAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default)
    {
        var colabs = await _db.DocDocumentoColaboradores
            .AsNoTracking()
            .Where(c => c.InstanceUuid == instanceUuid)
            .OrderBy(c => c.FechaInvitacion)
            .ToListAsync(cancellationToken);

        var ids = colabs.Select(c => c.IdSigafiDocente).Distinct().ToList();
        var profsMap = ids.Count > 0
            ? (await _db.Profesores.AsNoTracking()
                .Where(p => ids.Contains(p.IdProfesor))
                .Select(p => new { p.IdProfesor, p.Nombres, p.Apellidos })
                .ToListAsync(cancellationToken))
                .GroupBy(p => p.IdProfesor)
                .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim())
            : new Dictionary<string, string>();

        return colabs.Select(c => new DocumentColaboradorDto(
            c.IdColaborador,
            c.InstanceUuid,
            c.IdSigafiDocente,
            profsMap.TryGetValue(c.IdSigafiDocente, out var n) ? n : null,
            c.RolColaboracion,
            c.EstadoInvitacion,
            c.FechaInvitacion,
            c.FechaRespuesta
        )).ToList();
    }

    public async Task<DocumentColaboradorDto?> InviteColaboradorAsync(
        string instanceUuid,
        InviteColaboradorRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var instance = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);
        if (instance == null) return null;

        var access = await _accessPolicy.ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
        bool isAdmin = roles.Any(r => string.Equals(r, "dosier_admin", StringComparison.OrdinalIgnoreCase));
        if (access != DocumentAccessRole.Propietario && !isAdmin)
            return null;

        // Verificar que la plantilla admita colaboración (defensa en profundidad)
        var templateWorkflowJson = await _db.DocumentTemplates
            .AsNoTracking()
            .Where(t => t.Code == instance.TemplateCode && t.IsActive)
            .Select(t => t.WorkflowConfigJson)
            .FirstOrDefaultAsync(cancellationToken);

        if (!string.IsNullOrWhiteSpace(templateWorkflowJson))
        {
            try
            {
                var wfCfg = JsonSerializer.Deserialize<WorkflowConfigModel>(templateWorkflowJson, JsonOpts);
                if (wfCfg != null && !wfCfg.AllowCollaboration)
                    return null;
            }
            catch
            {
                // Si el JSON de workflow no especifica allowCollaboration, mantener habilitado por defecto
            }
        }

        var existing = await _db.DocDocumentoColaboradores
            .FirstOrDefaultAsync(c => c.InstanceUuid == instanceUuid && c.IdSigafiDocente == request.IdSigafiDocente, cancellationToken);

        if (existing != null)
        {
            existing.EstadoInvitacion = "Pendiente";
            existing.RolColaboracion = string.IsNullOrWhiteSpace(request.RolColaboracion) ? "COAUTOR" : request.RolColaboracion.Trim().ToUpperInvariant();
            existing.InvitadoPor = idUsuario;
            existing.FechaInvitacion = DateTime.UtcNow;
            existing.FechaRespuesta = null;
        }
        else
        {
            existing = new DocDocumentoColaborador
            {
                IdSistema = instance.IdSistema,
                InstanceUuid = instanceUuid,
                IdSigafiDocente = request.IdSigafiDocente.Trim(),
                RolColaboracion = string.IsNullOrWhiteSpace(request.RolColaboracion) ? "COAUTOR" : request.RolColaboracion.Trim().ToUpperInvariant(),
                EstadoInvitacion = "Pendiente",
                InvitadoPor = idUsuario,
                FechaInvitacion = DateTime.UtcNow
            };
            _db.DocDocumentoColaboradores.Add(existing);
        }

        await _db.SaveChangesAsync(cancellationToken);

        var profName = await _db.Profesores.AsNoTracking()
            .Where(p => p.IdProfesor == existing.IdSigafiDocente)
            .Select(p => (p.Nombres + " " + p.Apellidos).Trim())
            .FirstOrDefaultAsync(cancellationToken);

        return new DocumentColaboradorDto(
            existing.IdColaborador, existing.InstanceUuid, existing.IdSigafiDocente, profName,
            existing.RolColaboracion, existing.EstadoInvitacion, existing.FechaInvitacion, existing.FechaRespuesta);
    }

    public async Task<bool> RespondColaboracionAsync(
        string instanceUuid,
        RespondColaboracionRequest request,
        string? idSigafi,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(idSigafi)) return false;

        var colab = await _db.DocDocumentoColaboradores
            .FirstOrDefaultAsync(c => c.InstanceUuid == instanceUuid && c.IdSigafiDocente == idSigafi, cancellationToken);

        if (colab == null) return false;

        colab.EstadoInvitacion = request.Aceptar ? "Aceptado" : "Rechazado";
        colab.FechaRespuesta = DateTime.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<bool> RemoveColaboradorAsync(
        string instanceUuid,
        int idColaborador,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        var access = await _accessPolicy.ResolveAccessRoleAsync(instanceUuid, idUsuario, idSigafi, roles, cancellationToken);
        bool isAdmin = roles.Any(r => string.Equals(r, "dosier_admin", StringComparison.OrdinalIgnoreCase));
        if (access != DocumentAccessRole.Propietario && !isAdmin)
            return false;

        var colab = await _db.DocDocumentoColaboradores
            .FirstOrDefaultAsync(c => c.InstanceUuid == instanceUuid && c.IdColaborador == idColaborador, cancellationToken);
        if (colab == null) return false;

        _db.DocDocumentoColaboradores.Remove(colab);
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public Task<IReadOnlyList<DocumentColaboracionInvitacionDto>> GetMisInvitacionesColaboracionAsync(
        string? idSigafi,
        CancellationToken cancellationToken = default) =>
        BuildColaboracionItemsAsync(idSigafi, "Pendiente", cancellationToken);

    public Task<IReadOnlyList<DocumentColaboracionInvitacionDto>> GetMisColaboracionesActivasAsync(
        string? idSigafi,
        CancellationToken cancellationToken = default) =>
        BuildColaboracionItemsAsync(idSigafi, "Aceptado", cancellationToken);

    private async Task<IReadOnlyList<DocumentColaboracionInvitacionDto>> BuildColaboracionItemsAsync(
        string? idSigafi,
        string estadoInvitacion,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(idSigafi))
            return Array.Empty<DocumentColaboracionInvitacionDto>();

        var cleanId = idSigafi.Trim();
        var colabs = await _db.DocDocumentoColaboradores
            .AsNoTracking()
            .Where(c => c.IdSigafiDocente == cleanId && c.EstadoInvitacion == estadoInvitacion)
            .OrderByDescending(c => c.FechaRespuesta ?? c.FechaInvitacion)
            .ToListAsync(cancellationToken);

        if (colabs.Count == 0)
            return Array.Empty<DocumentColaboracionInvitacionDto>();

        var uuids = colabs.Select(c => c.InstanceUuid).Distinct().ToList();
        var instances = await _db.DocumentInstances
            .AsNoTracking()
            .Where(i => uuids.Contains(i.Uuid) && i.State != DocumentState.Annulled)
            .ToListAsync(cancellationToken);
        var instMap = instances.ToDictionary(i => i.Uuid);

        var tplCodes = instances.Select(i => i.TemplateCode).Distinct().ToList();
        var tplMap = tplCodes.Count > 0
            ? (await _db.DocumentTemplates.AsNoTracking()
                .Where(t => tplCodes.Contains(t.Code))
                .Select(t => new { t.Code, t.Name })
                .ToListAsync(cancellationToken))
                .GroupBy(t => t.Code)
                .ToDictionary(g => g.Key, g => g.First().Name)
            : new Dictionary<string, string>();

        var asigIds = instances.Where(i => i.IdAsignatura.HasValue).Select(i => i.IdAsignatura!.Value).Distinct().ToList();
        var asigMap = asigIds.Count > 0
            ? (await _db.Asignaturas.AsNoTracking()
                .Where(a => asigIds.Contains(a.IdAsignatura))
                .Select(a => new { a.IdAsignatura, a.Asignatura1 })
                .ToListAsync(cancellationToken))
                .GroupBy(a => a.IdAsignatura)
                .ToDictionary(g => g.Key, g => g.First().Asignatura1 ?? string.Empty)
            : new Dictionary<int, string>();

        var carreraIds = instances.Where(i => i.IdCarrera.HasValue).Select(i => i.IdCarrera!.Value).Distinct().ToList();
        var carreraMap = carreraIds.Count > 0
            ? (await _db.Carreras.AsNoTracking()
                .Where(c => carreraIds.Contains(c.IdCarrera))
                .Select(c => new { c.IdCarrera, c.Carrera1 })
                .ToListAsync(cancellationToken))
                .GroupBy(c => c.IdCarrera)
                .ToDictionary(g => g.Key, g => g.First().Carrera1 ?? string.Empty)
            : new Dictionary<int, string>();

        var ownerIds = instances
            .Where(i => !string.IsNullOrWhiteSpace(i.IdDocentePropietario))
            .Select(i => i.IdDocentePropietario!)
            .Distinct()
            .ToList();
        var ownerMap = ownerIds.Count > 0
            ? (await _db.Profesores.AsNoTracking()
                .Where(p => ownerIds.Contains(p.IdProfesor))
                .Select(p => new { p.IdProfesor, p.Nombres, p.Apellidos })
                .ToListAsync(cancellationToken))
                .GroupBy(p => p.IdProfesor)
                .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim())
            : new Dictionary<string, string>();

        var result = new List<DocumentColaboracionInvitacionDto>();
        foreach (var c in colabs)
        {
            if (!instMap.TryGetValue(c.InstanceUuid, out var inst)) continue;

            tplMap.TryGetValue(inst.TemplateCode, out var tplName);
            string? nombreAsig = inst.IdAsignatura.HasValue && asigMap.TryGetValue(inst.IdAsignatura.Value, out var aName) ? aName : null;
            string? nombreCar = inst.IdCarrera.HasValue && carreraMap.TryGetValue(inst.IdCarrera.Value, out var cName) ? cName : null;
            string? nombreOwner = !string.IsNullOrWhiteSpace(inst.IdDocentePropietario) && ownerMap.TryGetValue(inst.IdDocentePropietario, out var oName) ? oName : null;

            result.Add(new DocumentColaboracionInvitacionDto(
                c.IdColaborador,
                c.InstanceUuid,
                inst.TemplateCode,
                tplName ?? inst.TemplateCode,
                inst.Title,
                inst.IdExpediente,
                nombreAsig,
                nombreCar,
                inst.IdPeriodo,
                nombreOwner,
                c.RolColaboracion,
                c.EstadoInvitacion,
                c.FechaInvitacion,
                inst.WorkflowState
            ));
        }

        return result;
    }

    public async Task<IReadOnlyList<DocenteDirectorioItemDto>> GetDocentesDirectorioAsync(
        string? query,
        string? excludeIdSigafi,
        CancellationToken cancellationToken = default)
    {
        var q = _db.Profesores.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(excludeIdSigafi))
        {
            var excluded = excludeIdSigafi.Trim();
            q = q.Where(p => p.IdProfesor != excluded);
        }

        var rawList = await q
            .Select(p => new { p.IdProfesor, p.Nombres, p.Apellidos, p.Email })
            .ToListAsync(cancellationToken);

        var items = rawList
            .GroupBy(p => p.IdProfesor)
            .Select(g =>
            {
                var first = g.First();
                var nombre = $"{first.Nombres} {first.Apellidos}".Trim();
                return new DocenteDirectorioItemDto(
                    first.IdProfesor,
                    string.IsNullOrWhiteSpace(nombre) ? first.IdProfesor : nombre,
                    first.Email
                );
            });

        if (!string.IsNullOrWhiteSpace(query))
        {
            var term = query.Trim();
            items = items.Where(i =>
                i.NombreCompleto.Contains(term, StringComparison.OrdinalIgnoreCase) ||
                i.IdSigafi.Contains(term, StringComparison.OrdinalIgnoreCase) ||
                (!string.IsNullOrWhiteSpace(i.Correo) && i.Correo.Contains(term, StringComparison.OrdinalIgnoreCase)));
        }

        return items
            .OrderBy(i => i.NombreCompleto)
            .Take(50)
            .ToList();
    }

    public async Task<bool> HasCompletedAllRequiredSignaturesAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default)
    {
        var instance = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == instanceUuid, cancellationToken);
        if (instance == null) return false;

        var template = await _db.DocumentTemplates
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Code == instance.TemplateCode, cancellationToken);

        var policy = ParseSignaturePolicy(template?.SignaturePolicyJson);
        var requiredSlots = policy.Slots.Where(s => s.Required).ToList();
        if (requiredSlots.Count <= 1) return true;

        var firmas = await _db.DocDocumentoFirmas
            .AsNoTracking()
            .Where(f => (f.DocumentoUuid == instance.Uuid || f.DocumentoUuid == instance.EntityUuid) && f.EsValida)
            .Select(f => f.FirmanteRol)
            .ToListAsync(cancellationToken);

        return requiredSlots.All(slot => firmas.Any(r =>
            string.Equals(r, slot.Key, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(r, slot.Role, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(r, slot.Label, StringComparison.OrdinalIgnoreCase)));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers internos
    // ─────────────────────────────────────────────────────────────────────────
    private async Task<DocumentValidationResult> RunValidatorsAsync(DocumentInstance instance, CancellationToken ct)
    {
        var matching = _validators
            .Where(v => string.Equals(v.TemplateCode, instance.TemplateCode, StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (matching.Count == 0)
            return DocumentValidationResult.Ok();

        var allErrors = new List<string>();
        var mergedMetrics = new Dictionary<string, object?>();

        foreach (var validator in matching)
        {
            var res = await validator.ValidateAsync(instance, ct);
            if (!res.IsValid) allErrors.AddRange(res.Errors);
            if (res.Metrics != null)
            {
                foreach (var kv in res.Metrics)
                    mergedMetrics[kv.Key] = kv.Value;
            }
        }

        if (mergedMetrics.Count > 0)
        {
            instance.UpdateMetrics(JsonSerializer.Serialize(mergedMetrics));
        }

        return allErrors.Count == 0
            ? DocumentValidationResult.Ok(mergedMetrics)
            : new DocumentValidationResult(false, allErrors, mergedMetrics);
    }

    private static WorkflowConfigModel ParseWorkflow(string? json)
    {
        if (!string.IsNullOrWhiteSpace(json))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<WorkflowConfigModel>(json, JsonOpts);
                if (parsed?.Steps?.Count > 0)
                {
                    parsed.Steps = parsed.Steps.OrderBy(s => s.Order).ToList();
                    return parsed;
                }
            }
            catch { }
        }

        // Fallback seguro de 2 etapas (Docente -> Coordinación de Carrera) si la plantilla aún no declara workflow_config_json
        return new WorkflowConfigModel
        {
            Steps = new List<WorkflowStepDefinition>
            {
                new() { Order = 1, State = "EnRevision", Role = "dosier_docente", Label = "Elaboración Docente" },
                new() { Order = 2, State = "Aprobado", Role = "dosier_coord_carrera", Label = "Aprobación Coordinación", CanObserve = true, Finalizes = true }
            }
        };
    }

    private static SignaturePolicyModel ParseSignaturePolicy(string? json)
    {
        if (!string.IsNullOrWhiteSpace(json))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<SignaturePolicyModel>(json, JsonOpts);
                if (parsed?.Slots?.Count > 0)
                {
                    parsed.Slots = parsed.Slots.OrderBy(s => s.Order).ToList();
                    return parsed;
                }
            }
            catch { }
        }

        return new SignaturePolicyModel
        {
            Layout = "matrix_2",
            Slots = new List<SignatureSlotDefinition>
            {
                new() { Order = 1, Key = "ELABORADO", Role = "dosier_docente", Label = "Elaborado por", Required = true }
            }
        };
    }

    private static (int etapaActual, WorkflowStepDefinition? nextStep) ResolveCurrentAndNextStep(
        WorkflowConfigModel workflow,
        string currentState)
    {
        if (workflow.Steps.Count == 0) return (0, null);

        if (currentState.Equals("Borrador", StringComparison.OrdinalIgnoreCase) ||
            currentState.Equals("Observado", StringComparison.OrdinalIgnoreCase))
        {
            return (0, workflow.Steps[0]);
        }

        if (currentState.Equals("Corregido", StringComparison.OrdinalIgnoreCase))
        {
            var nextAfterSubmit = workflow.Steps.Count > 1 ? workflow.Steps[1] : workflow.Steps[0];
            return (1, nextAfterSubmit);
        }

        var currentIdx = workflow.Steps.FindIndex(s =>
            string.Equals(s.State, currentState, StringComparison.OrdinalIgnoreCase));

        if (currentIdx < 0)
            return (0, workflow.Steps[0]);

        var next = currentIdx + 1 < workflow.Steps.Count ? workflow.Steps[currentIdx + 1] : null;
        return (currentIdx + 1, next);
    }

    private static bool HasRole(HashSet<string> userRoles, string requiredRole) =>
        !string.IsNullOrWhiteSpace(requiredRole) && userRoles.Contains(requiredRole.Trim().ToLowerInvariant());

    private static string ResolvePrimaryRole(HashSet<string> roles)
    {
        if (roles.Contains("dosier_admin")) return "dosier_admin";
        if (roles.Contains("dosier_vicerrector")) return "dosier_vicerrector";
        if (roles.Contains("dosier_coord_acad")) return "dosier_coord_acad";
        if (roles.Contains("dosier_coord_carrera")) return "dosier_coord_carrera";
        return "dosier_docente";
    }

    private static string ComputeSnapshotSha256(string content)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(content));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
