using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using dosier_application.Academico;
using dosier_infrastructure.Academico;
using dosier_infrastructure.data.models;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dosier.Infrastructure.Common.Documents;

public class DocumentPortfolioService : IDocumentPortfolioService
{
    private sealed record ParentVersionInfo(string Uuid, string TemplateCode, int ContentVersion);

    private readonly DosierContext _db;
    private readonly IPeriodoInstitucionalResolver _periodoResolver;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public DocumentPortfolioService(DosierContext db, IPeriodoInstitucionalResolver? periodoResolver = null)
    {
        _db = db;
        _periodoResolver = periodoResolver ?? new PeriodoInstitucionalResolver(
            db,
            NullLogger<PeriodoInstitucionalResolver>.Instance);
    }

    public async Task<IReadOnlyList<TemplateCatalogItemDto>> GetTemplateCatalogAsync(
        string? scopeType = null,
        CancellationToken cancellationToken = default)
    {
        var query = _db.DocumentTemplates.AsNoTracking().Where(t => t.IsActive);
        if (!string.IsNullOrWhiteSpace(scopeType))
        {
            var normalized = scopeType.Trim().ToUpperInvariant();
            query = query.Where(t => t.ScopeType == normalized);
        }

        var list = await query.OrderBy(t => t.Name).ToListAsync(cancellationToken);
        return list.Select(MapTemplate).ToList();
    }

    public async Task<ExpedientePortfolioDto?> GetExpedientePortfolioAsync(
        int idExpediente,
        string? idSigafiCaller = null,
        bool isAdmin = false,
        CancellationToken cancellationToken = default)
    {
        var exp = await _db.DocExpedientesCurriculares
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.IdExpediente == idExpediente, cancellationToken);

        if (exp == null) return null;

        var asig = await _db.Asignaturas.AsNoTracking()
            .Where(a => a.IdAsignatura == exp.IdAsignatura)
            .Select(a => new { a.Asignatura1, a.Codigo })
            .FirstOrDefaultAsync(cancellationToken);

        var carreraNombre = await _db.Carreras.AsNoTracking()
            .Where(c => c.IdCarrera == exp.IdCarrera)
            .Select(c => c.Carrera1)
            .FirstOrDefaultAsync(cancellationToken);

        var templates = await GetTemplateCatalogAsync("ASIGNATURA", cancellationToken);

        var instances = await _db.DocumentInstances
            .AsNoTracking()
            .Where(i => i.IdExpediente == idExpediente && i.State != DocumentState.Annulled)
            .OrderBy(i => i.TemplateCode)
            .ThenBy(i => i.SequenceNumber)
            .ToListAsync(cancellationToken);

        var summaries = (await BuildSummariesAsync(instances, cancellationToken)).ToList();

        // Conciliación con DocPeas (flujo clásico del PEA) para reflejar siempre el estado real
        // del PEA en el expediente aunque su DocumentInstance aún no tenga IdExpediente enlazado.
        var hasPeaSummary = summaries.Any(s => string.Equals(s.TemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase));
        if (!hasPeaSummary)
        {
            var linkedPea = await _db.DocPeas
                .AsNoTracking()
                .Where(p =>
                    p.IdExpediente == idExpediente ||
                    (exp.IdAsignacion.HasValue && p.IdAsignacion == exp.IdAsignacion.Value) ||
                    (p.IdAsignatura == exp.IdAsignatura && p.IdCarrera == exp.IdCarrera && p.IdPeriodo == exp.IdPeriodo))
                .OrderByDescending(p => p.IdExpediente == idExpediente)
                .ThenByDescending(p => p.FechaModificacion)
                .FirstOrDefaultAsync(cancellationToken);

            if (linkedPea != null)
            {
                var peaTpl = templates.FirstOrDefault(t => string.Equals(t.Code, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase));
                int firmasCompletadas = 0;
                if (!string.IsNullOrWhiteSpace(linkedPea.FirmaElaboradoDocente)) firmasCompletadas++;
                if (!string.IsNullOrWhiteSpace(linkedPea.FirmaRevisadoCoord)) firmasCompletadas++;
                if (!string.IsNullOrWhiteSpace(linkedPea.FirmaRevisadoAcad)) firmasCompletadas++;
                if (!string.IsNullOrWhiteSpace(linkedPea.FirmaAprobadoVicerrector)) firmasCompletadas++;

                summaries.Insert(0, new PortfolioDocumentSummaryDto(
                    Uuid: linkedPea.Uuid,
                    TemplateCode: "PEA_OFICIAL",
                    TemplateName: peaTpl?.Name ?? "Programa de Estudio de la Asignatura (PEA)",
                    ScopeType: "ASIGNATURA",
                    Cardinality: peaTpl?.Cardinality ?? "SINGLE",
                    SequenceNumber: 1,
                    Title: asig?.Asignatura1,
                    WorkflowState: string.IsNullOrWhiteSpace(linkedPea.Estado) ? "Borrador" : linkedPea.Estado,
                    State: string.Equals(linkedPea.Estado, "Aprobado", StringComparison.OrdinalIgnoreCase)
                        ? (int)DocumentState.Signed
                        : string.Equals(linkedPea.Estado, "EnRevision", StringComparison.OrdinalIgnoreCase)
                            ? (int)DocumentState.Review
                            : (int)DocumentState.Draft,
                    ContentVersion: linkedPea.Version,
                    FirmasCompletadas: firmasCompletadas,
                    FirmasRequeridas: 4,
                    HasParentUpdate: false,
                    ParentTemplateCode: null,
                    ParentInstanceUuid: null,
                    UpdatedAt: linkedPea.FechaModificacion,
                    ApprovedAt: linkedPea.FechaAprobado
                ));
            }
        }

        bool esPropietario = isAdmin
            || string.IsNullOrWhiteSpace(idSigafiCaller)
            || (!string.IsNullOrWhiteSpace(exp.IdDocenteResponsable) &&
                string.Equals(exp.IdDocenteResponsable.Trim(), idSigafiCaller.Trim(), StringComparison.OrdinalIgnoreCase))
            || instances.Any(i =>
                !string.IsNullOrWhiteSpace(i.IdDocentePropietario) &&
                string.Equals(i.IdDocentePropietario.Trim(), idSigafiCaller.Trim(), StringComparison.OrdinalIgnoreCase));

        return new ExpedientePortfolioDto(
            IdExpediente: exp.IdExpediente,
            UuidExpediente: exp.Uuid,
            IdAsignacion: exp.IdAsignacion,
            IdPeriodo: exp.IdPeriodo,
            IdCarrera: exp.IdCarrera,
            IdAsignatura: exp.IdAsignatura,
            NombreAsignatura: asig?.Asignatura1,
            CodigoAsignatura: asig?.Codigo,
            NombreCarrera: carreraNombre,
            PlantillasDisponibles: templates,
            Documentos: summaries,
            EsPropietario: esPropietario
        );
    }

    public async Task<IReadOnlyList<PortfolioDocumentSummaryDto>> GetScopeDocumentsAsync(
        string scopeType,
        string? idPeriodo = null,
        int? idCarrera = null,
        string? idDocente = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default)
    {
        var normalized = string.IsNullOrWhiteSpace(scopeType)
            ? "DOCENTE"
            : scopeType.Trim().ToUpperInvariant();

        if (allowedCarreraIds != null)
        {
            if (allowedCarreraIds.Count == 0)
                return Array.Empty<PortfolioDocumentSummaryDto>();

            if (idCarrera.HasValue && !allowedCarreraIds.Contains(idCarrera.Value))
                return Array.Empty<PortfolioDocumentSummaryDto>();
        }

        var query = _db.DocumentInstances
            .AsNoTracking()
            .Where(i => i.ScopeType == normalized && i.State != DocumentState.Annulled);

        if (!string.IsNullOrWhiteSpace(idPeriodo))
            query = query.Where(i => i.IdPeriodo == idPeriodo);
        if (idCarrera.HasValue)
            query = query.Where(i => i.IdCarrera == idCarrera.Value);
        if (allowedCarreraIds != null)
            query = query.Where(i => i.IdCarrera.HasValue && allowedCarreraIds.Contains(i.IdCarrera.Value));
        if (!string.IsNullOrWhiteSpace(idDocente))
            query = query.Where(i => i.IdDocentePropietario == idDocente);

        var instances = await query
            .OrderByDescending(i => i.UpdatedAt)
            .ToListAsync(cancellationToken);

        return await BuildSummariesAsync(instances, cancellationToken);
    }

    public async Task<CreatePortfolioInstanceResult> CreatePortfolioInstanceAsync(
        CreatePortfolioInstanceRequest request,
        int idUsuario,
        string? idSigafi,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.TemplateCode))
            return new CreatePortfolioInstanceResult(false, "El código de plantilla es obligatorio.");

        var template = await _db.DocumentTemplates
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Code == request.TemplateCode.Trim() && t.IsActive, cancellationToken);

        if (template == null)
            return new CreatePortfolioInstanceResult(false, $"Plantilla '{request.TemplateCode}' no encontrada o inactiva.");

        int? idExpediente = request.IdExpediente;
        string? idPeriodo = request.IdPeriodo;
        int? idCarrera = request.IdCarrera;
        int? idAsignatura = request.IdAsignatura;
        int? idAsignacion = request.IdAsignacion;
        string? entityUuid = request.EntityUuid;

        if (idExpediente.HasValue)
        {
            var exp = await _db.DocExpedientesCurriculares
                .AsNoTracking()
                .FirstOrDefaultAsync(e => e.IdExpediente == idExpediente.Value, cancellationToken);
            if (exp == null)
                return new CreatePortfolioInstanceResult(false, $"Expediente curricular #{idExpediente.Value} no encontrado.");

            idPeriodo ??= exp.IdPeriodo;
            idCarrera ??= exp.IdCarrera;
            idAsignatura ??= exp.IdAsignatura;
            idAsignacion ??= exp.IdAsignacion;
            entityUuid ??= exp.Uuid;

            // Si se solicita crear PEA_OFICIAL y ya existe un DocPea vinculado a este expediente/asignación,
            // preservar su identidad única (EntityUuid = pea.Uuid) para no bifurcar registros.
            if (string.Equals(template.Code, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase))
            {
                var existingPeaUuid = await _db.DocPeas
                    .AsNoTracking()
                    .Where(p => p.IdExpediente == idExpediente.Value || (idAsignacion.HasValue && p.IdAsignacion == idAsignacion.Value))
                    .OrderByDescending(p => p.FechaModificacion)
                    .Select(p => p.Uuid)
                    .FirstOrDefaultAsync(cancellationToken);

                if (!string.IsNullOrWhiteSpace(existingPeaUuid))
                {
                    entityUuid = existingPeaUuid;
                }
            }
        }

        // Bloquear creación de nuevos documentos en períodos académicos históricos (solo lectura)
        if (!string.IsNullOrWhiteSpace(idPeriodo))
        {
            var periodoActivo = await _periodoResolver.GetIdPeriodoActivoAsync(cancellationToken);
            if (!string.IsNullOrWhiteSpace(periodoActivo) &&
                !string.Equals(idPeriodo.Trim(), periodoActivo.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                return new CreatePortfolioInstanceResult(
                    false,
                    $"No se pueden crear documentos nuevos en el período '{idPeriodo}' porque ya concluyó (solo lectura).");
            }
        }

        // Control de cardinalidad (SINGLE vs MULTIPLE)
        var existingScopeQuery = _db.DocumentInstances
            .AsNoTracking()
            .Where(i => i.TemplateCode == template.Code && i.State != DocumentState.Annulled);

        if (idExpediente.HasValue)
        {
            existingScopeQuery = existingScopeQuery.Where(i => i.IdExpediente == idExpediente.Value);
        }
        else if (template.ScopeType == "DOCENTE")
        {
            existingScopeQuery = existingScopeQuery.Where(i =>
                i.ScopeType == "DOCENTE" &&
                i.IdPeriodo == idPeriodo &&
                i.IdDocentePropietario == idSigafi);
        }
        else if (template.ScopeType == "CARRERA")
        {
            existingScopeQuery = existingScopeQuery.Where(i =>
                i.ScopeType == "CARRERA" &&
                i.IdPeriodo == idPeriodo &&
                i.IdCarrera == idCarrera);
        }

        var existingInstances = await existingScopeQuery.ToListAsync(cancellationToken);

        if (string.Equals(template.Cardinality, "SINGLE", StringComparison.OrdinalIgnoreCase) && existingInstances.Count > 0)
        {
            return new CreatePortfolioInstanceResult(
                false,
                $"Ya existe una instancia activa de '{template.Name}' para este ámbito (cardinalidad SINGLE).");
        }

        int nextSequence = existingInstances.Count > 0
            ? existingInstances.Max(i => i.SequenceNumber) + 1
            : 1;

        var initialData = new Dictionary<string, object?>();
        if (!string.IsNullOrWhiteSpace(idPeriodo)) initialData["Periodo"] = idPeriodo;

        // Herencia declarativa desde documento padre (ej. PEA_OFICIAL -> PLAN_ANALITICO / GUIA_APE)
        DocumentInstance? parentInstance = null;
        bool inherited = false;
        var inheritance = ParseInheritance(template.InheritanceConfigJson);

        if (request.InheritFromParent && inheritance != null && !string.IsNullOrWhiteSpace(inheritance.SourceTemplateCode))
        {
            var parentQuery = _db.DocumentInstances
                .AsNoTracking()
                .Where(i => i.TemplateCode == inheritance.SourceTemplateCode && i.State != DocumentState.Annulled);

            if (idExpediente.HasValue)
                parentQuery = parentQuery.Where(i => i.IdExpediente == idExpediente.Value);
            else if (idAsignacion.HasValue)
                parentQuery = parentQuery.Where(i => i.IdAsignacion == idAsignacion.Value);
            else
                parentQuery = parentQuery.Where(_ => false);

            parentInstance = await parentQuery
                .OrderByDescending(i => i.WorkflowState == "Aprobado" ? 1 : 0)
                .ThenByDescending(i => i.ContentVersion)
                .ThenByDescending(i => i.UpdatedAt)
                .FirstOrDefaultAsync(cancellationToken);

            // Fallback de herencia cuando el PEA base fue creado por el flujo clásico (doc_peas)
            // y su DocumentInstance está enlazada por EntityUuid sin IdExpediente poblado.
            if (parentInstance == null &&
                string.Equals(inheritance.SourceTemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase) &&
                (idExpediente.HasValue || idAsignacion.HasValue))
            {
                var linkedPeaUuid = await _db.DocPeas
                    .AsNoTracking()
                    .Where(p =>
                        (idExpediente.HasValue && p.IdExpediente == idExpediente.Value) ||
                        (idAsignacion.HasValue && p.IdAsignacion == idAsignacion.Value))
                    .OrderByDescending(p => p.FechaModificacion)
                    .Select(p => p.Uuid)
                    .FirstOrDefaultAsync(cancellationToken);

                if (!string.IsNullOrWhiteSpace(linkedPeaUuid))
                {
                    parentInstance = await _db.DocumentInstances
                        .AsNoTracking()
                        .Where(i => i.EntityUuid == linkedPeaUuid && i.TemplateCode == "PEA_OFICIAL" && i.State != DocumentState.Annulled)
                        .OrderByDescending(i => i.ContentVersion)
                        .ThenByDescending(i => i.UpdatedAt)
                        .FirstOrDefaultAsync(cancellationToken);
                }
            }

            if (parentInstance != null && !string.IsNullOrWhiteSpace(parentInstance.DataSnapshotJson))
            {
                inherited = ApplyFieldMappings(parentInstance.DataSnapshotJson, initialData, inheritance.FieldMappings, overwriteExisting: true) > 0;
            }
        }

        string effectiveEntityUuid = !string.IsNullOrWhiteSpace(entityUuid)
            ? entityUuid
            : Guid.NewGuid().ToString();

        string defaultTitle = !string.IsNullOrWhiteSpace(request.Title)
            ? request.Title.Trim()
            : string.Equals(template.Cardinality, "MULTIPLE", StringComparison.OrdinalIgnoreCase)
                ? $"{template.Name} #{nextSequence}"
                : template.Name;

        string? snapshotJson = initialData.Count > 0 ? JsonSerializer.Serialize(initialData) : null;

        var newInstance = DocumentInstance.Create(
            templateCode: template.Code,
            templateVersion: template.Version,
            entityUuid: effectiveEntityUuid,
            createdBy: idUsuario.ToString(),
            title: defaultTitle,
            entityType: template.ScopeType,
            dataSnapshotJson: snapshotJson,
            scopeType: template.ScopeType,
            idExpediente: idExpediente,
            idPeriodo: idPeriodo,
            idCarrera: idCarrera,
            idAsignatura: idAsignatura,
            idAsignacion: idAsignacion,
            idDocentePropietario: idSigafi,
            sequenceNumber: nextSequence,
            regulatoryCode: template.RegulatoryCode
        );

        _db.DocumentInstances.Add(newInstance);

        if (parentInstance != null)
        {
            _db.DocDocumentoRelaciones.Add(new DocDocumentoRelacion
            {
                IdSistema = newInstance.IdSistema,
                SourceInstanceUuid = parentInstance.Uuid,
                TargetInstanceUuid = newInstance.Uuid,
                RelationType = "DERIVED_FROM",
                SourceContentVersion = parentInstance.ContentVersion,
                SyncedAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            });
        }

        await _db.SaveChangesAsync(cancellationToken);

        var summary = (await BuildSummariesAsync(new[] { newInstance }, cancellationToken)).First();
        return new CreatePortfolioInstanceResult(true, null, summary, inherited, parentInstance?.Uuid);
    }

    public async Task<SyncFromParentResult> SyncFromParentAsync(
        string targetInstanceUuid,
        bool overwriteExisting = false,
        CancellationToken cancellationToken = default)
    {
        var target = await _db.DocumentInstances
            .FirstOrDefaultAsync(i => i.Uuid == targetInstanceUuid, cancellationToken);
        if (target == null)
            return new SyncFromParentResult(false, "Instancia destino no encontrada.");

        if (target.State is DocumentState.Signed or DocumentState.Archived)
            return new SyncFromParentResult(false, "No se puede sincronizar un documento firmado o archivado.");

        var rel = await _db.DocDocumentoRelaciones
            .FirstOrDefaultAsync(r => r.TargetInstanceUuid == targetInstanceUuid && r.RelationType == "DERIVED_FROM", cancellationToken);
        if (rel == null)
            return new SyncFromParentResult(false, "Esta instancia no tiene un documento padre vinculado.");

        var source = await _db.DocumentInstances
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Uuid == rel.SourceInstanceUuid, cancellationToken);
        if (source == null || string.IsNullOrWhiteSpace(source.DataSnapshotJson))
            return new SyncFromParentResult(false, "El documento padre no contiene datos disponibles para sincronizar.");

        var template = await _db.DocumentTemplates
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Code == target.TemplateCode, cancellationToken);
        var inheritance = ParseInheritance(template?.InheritanceConfigJson);
        if (inheritance == null || inheritance.FieldMappings.Count == 0)
            return new SyncFromParentResult(false, "La plantilla no declara reglas de herencia.");

        var targetDict = ParseJsonToDict(target.DataSnapshotJson);
        int synced = ApplyFieldMappings(source.DataSnapshotJson, targetDict, inheritance.FieldMappings, overwriteExisting);

        target.UpdateDataSnapshot(JsonSerializer.Serialize(targetDict));
        rel.SourceContentVersion = source.ContentVersion;
        rel.SyncedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(cancellationToken);

        return new SyncFromParentResult(true, null, synced, source.ContentVersion);
    }

    public async Task<IReadOnlyList<PortfolioTrayItemDto>> GetPortfolioTrayAsync(
        string? templateCode = null,
        string? idPeriodo = null,
        int? idCarrera = null,
        string? workflowState = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default)
    {
        var query = _db.DocumentInstances
            .AsNoTracking()
            .Where(i => i.State != DocumentState.Annulled);

        if (allowedCarreraIds != null)
        {
            if (allowedCarreraIds.Count == 0) return Array.Empty<PortfolioTrayItemDto>();
            query = query.Where(i => i.IdCarrera.HasValue && allowedCarreraIds.Contains(i.IdCarrera.Value));
        }

        if (!string.IsNullOrWhiteSpace(templateCode))
            query = query.Where(i => i.TemplateCode == templateCode.Trim());
        if (!string.IsNullOrWhiteSpace(idPeriodo))
            query = query.Where(i => i.IdPeriodo == idPeriodo.Trim());
        if (idCarrera.HasValue)
            query = query.Where(i => i.IdCarrera == idCarrera.Value);
        if (!string.IsNullOrWhiteSpace(workflowState))
            query = query.Where(i => i.WorkflowState == workflowState.Trim());

        var instances = await query
            .OrderByDescending(i => i.UpdatedAt)
            .Take(300)
            .ToListAsync(cancellationToken);

        if (instances.Count == 0) return Array.Empty<PortfolioTrayItemDto>();

        var codes = instances.Select(i => i.TemplateCode).Distinct().ToList();
        var templatesMap = await _db.DocumentTemplates.AsNoTracking()
            .Where(t => codes.Contains(t.Code))
            .ToDictionaryAsync(t => t.Code, cancellationToken);

        var carreraIds = instances.Where(i => i.IdCarrera.HasValue).Select(i => i.IdCarrera!.Value).Distinct().ToList();
        var carrerasMap = carreraIds.Count > 0
            ? await _db.Carreras.AsNoTracking()
                .Where(c => carreraIds.Contains(c.IdCarrera))
                .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1, cancellationToken)
            : new Dictionary<int, string?>();

        var asigIds = instances.Where(i => i.IdAsignatura.HasValue).Select(i => i.IdAsignatura!.Value).Distinct().ToList();
        var asigsMap = asigIds.Count > 0
            ? await _db.Asignaturas.AsNoTracking()
                .Where(a => asigIds.Contains(a.IdAsignatura))
                .ToDictionaryAsync(a => a.IdAsignatura, a => (Nombre: a.Asignatura1, Codigo: a.Codigo), cancellationToken)
            : new Dictionary<int, (string? Nombre, string? Codigo)>();

        var expIds = instances.Where(i => i.IdExpediente.HasValue).Select(i => i.IdExpediente!.Value).Distinct().ToList();
        var expsMap = expIds.Count > 0
            ? await _db.DocExpedientesCurriculares.AsNoTracking()
                .Where(e => expIds.Contains(e.IdExpediente))
                .ToDictionaryAsync(e => e.IdExpediente, cancellationToken)
            : new Dictionary<int, dosier_domain.Curriculum.Entities.DocExpedienteCurricular>();

        var nivelIds = expsMap.Values.Where(e => e.IdNivel.HasValue).Select(e => e.IdNivel!.Value).Distinct().ToList();
        var nivelesMap = nivelIds.Count > 0
            ? await _db.Cursos.AsNoTracking()
                .Where(c => nivelIds.Contains(c.IdNivel))
                .ToDictionaryAsync(c => c.IdNivel, c => c.Nivel, cancellationToken)
            : new Dictionary<int, string?>();

        var modIds = expsMap.Values.Where(e => e.IdModalidad.HasValue).Select(e => e.IdModalidad!.Value).Distinct().ToList();
        var modsMap = modIds.Count > 0
            ? await _db.Modalidades.AsNoTracking()
                .Where(m => modIds.Contains(m.IdModalidad))
                .ToDictionaryAsync(m => m.IdModalidad, m => m.Modalidad1, cancellationToken)
            : new Dictionary<int, string?>();

        var docIds = instances.Where(i => !string.IsNullOrWhiteSpace(i.IdDocentePropietario))
            .Select(i => i.IdDocentePropietario!).Distinct().ToList();
        var profsMap = docIds.Count > 0
            ? (await _db.Profesores.AsNoTracking()
                .Where(p => docIds.Contains(p.IdProfesor))
                .Select(p => new { p.IdProfesor, p.Nombres, p.Apellidos })
                .ToListAsync(cancellationToken))
                .GroupBy(p => p.IdProfesor)
                .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim())
            : new Dictionary<string, string>();

        var allUuids = instances.Select(i => i.Uuid).Union(instances.Select(i => i.EntityUuid)).Distinct().ToList();
        var firmas = await _db.DocDocumentoFirmas.AsNoTracking()
            .Where(f => allUuids.Contains(f.DocumentoUuid) && f.EsValida)
            .Select(f => f.DocumentoUuid)
            .ToListAsync(cancellationToken);

        return instances.Select(inst =>
        {
            templatesMap.TryGetValue(inst.TemplateCode, out var tpl);
            int reqFirmas = CountRequiredSignatureSlots(tpl?.SignaturePolicyJson);
            int compFirmas = firmas.Count(f => f == inst.Uuid || f == inst.EntityUuid);

            expsMap.TryGetValue(inst.IdExpediente ?? -1, out var exp);
            string? nivel = exp?.IdNivel.HasValue == true && nivelesMap.TryGetValue(exp.IdNivel.Value, out var nv) ? nv : null;
            string? modalidad = exp?.IdModalidad.HasValue == true && modsMap.TryGetValue(exp.IdModalidad.Value, out var md) ? md : null;
            string? nombreAsig = null;
            string? codigoAsig = null;
            if (inst.IdAsignatura.HasValue && asigsMap.TryGetValue(inst.IdAsignatura.Value, out var asigInfo))
            {
                nombreAsig = asigInfo.Nombre;
                codigoAsig = asigInfo.Codigo;
            }

            return new PortfolioTrayItemDto(
                Uuid: inst.Uuid,
                TemplateCode: inst.TemplateCode,
                TemplateName: tpl?.Name ?? inst.TemplateCode,
                ScopeType: inst.ScopeType,
                SequenceNumber: inst.SequenceNumber,
                Title: inst.Title,
                WorkflowState: inst.WorkflowState,
                IdPeriodo: inst.IdPeriodo,
                IdCarrera: inst.IdCarrera,
                NombreCarrera: inst.IdCarrera.HasValue && carrerasMap.TryGetValue(inst.IdCarrera.Value, out var cn) ? cn : null,
                IdAsignatura: inst.IdAsignatura,
                NombreAsignatura: nombreAsig,
                IdDocentePropietario: inst.IdDocentePropietario,
                NombreDocente: !string.IsNullOrWhiteSpace(inst.IdDocentePropietario) && profsMap.TryGetValue(inst.IdDocentePropietario, out var dn) ? dn : null,
                FirmasCompletadas: compFirmas,
                FirmasRequeridas: reqFirmas,
                UpdatedAt: inst.UpdatedAt,
                ApprovedAt: inst.ApprovedAt,
                IdExpediente: inst.IdExpediente,
                EntityUuid: inst.EntityUuid,
                CodigoAsignatura: codigoAsig,
                Nivel: nivel,
                Modalidad: modalidad,
                Paralelo: exp?.Paralelo
            );
        }).ToList();
    }

    public async Task<IReadOnlyList<SupervisionExpedienteDto>> GetSupervisionExpedientesAsync(
        string? idPeriodo = null,
        int? idCarrera = null,
        string? templateCode = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default)
    {
        if (allowedCarreraIds != null && allowedCarreraIds.Count == 0)
            return Array.Empty<SupervisionExpedienteDto>();

        var expQuery = _db.DocExpedientesCurriculares
            .AsNoTracking()
            .Where(e => e.Activo);

        if (allowedCarreraIds != null)
            expQuery = expQuery.Where(e => allowedCarreraIds.Contains(e.IdCarrera));

        if (!string.IsNullOrWhiteSpace(idPeriodo))
            expQuery = expQuery.Where(e => e.IdPeriodo == idPeriodo.Trim());

        if (idCarrera.HasValue)
            expQuery = expQuery.Where(e => e.IdCarrera == idCarrera.Value);

        var expedientes = await expQuery
            .OrderByDescending(e => e.FechaApertura)
            .Take(400)
            .ToListAsync(cancellationToken);

        if (expedientes.Count == 0) return Array.Empty<SupervisionExpedienteDto>();

        var expIds = expedientes.Select(e => e.IdExpediente).ToList();

        var instQuery = _db.DocumentInstances
            .AsNoTracking()
            .Where(i => i.State != DocumentState.Annulled
                        && i.IdExpediente.HasValue
                        && expIds.Contains(i.IdExpediente.Value));

        if (!string.IsNullOrWhiteSpace(templateCode))
        {
            var codeNorm = templateCode.Trim().ToUpperInvariant();
            instQuery = instQuery.Where(i => i.TemplateCode == codeNorm);
        }

        var instances = await instQuery.ToListAsync(cancellationToken);

        // Conciliación con DocPeas clásicos para expedientes cuyo PEA aún no tiene IdExpediente en DocumentInstance
        bool includePea = string.IsNullOrWhiteSpace(templateCode)
                          || string.Equals(templateCode.Trim(), "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase);

        var peasByExp = new Dictionary<int, dosier_domain.Curriculum.Entities.DocPea>();
        if (includePea)
        {
            var expCarreraIds = expedientes.Select(e => e.IdCarrera).Distinct().ToList();
            var expAsigIds = expedientes.Select(e => e.IdAsignatura).Distinct().ToList();

            var peas = await _db.DocPeas
                .AsNoTracking()
                .Where(p => p.Activo && (
                    (p.IdExpediente.HasValue && expIds.Contains(p.IdExpediente.Value)) ||
                    (expCarreraIds.Contains(p.IdCarrera) && expAsigIds.Contains(p.IdAsignatura))))
                .ToListAsync(cancellationToken);

            var orderedPeas = peas.OrderByDescending(x => x.IdExpediente.HasValue).ThenByDescending(x => x.FechaModificacion).ToList();

            foreach (var p in orderedPeas)
            {
                if (p.IdExpediente.HasValue && expIds.Contains(p.IdExpediente.Value) && !peasByExp.ContainsKey(p.IdExpediente.Value))
                {
                    peasByExp[p.IdExpediente.Value] = p;
                }
            }

            // Emparejar PEAs históricos sin IdExpediente por (IdCarrera, IdAsignatura, IdPeriodo)
            foreach (var exp in expedientes)
            {
                if (peasByExp.ContainsKey(exp.IdExpediente)) continue;
                var match = orderedPeas.FirstOrDefault(p =>
                    p.IdCarrera == exp.IdCarrera
                    && p.IdAsignatura == exp.IdAsignatura
                    && string.Equals(p.IdPeriodo, exp.IdPeriodo, StringComparison.OrdinalIgnoreCase));
                if (match != null)
                {
                    peasByExp[exp.IdExpediente] = match;
                }
            }
        }

        var allTemplates = await _db.DocumentTemplates
            .AsNoTracking()
            .Where(t => t.IsActive)
            .ToListAsync(cancellationToken);

        var templatesMap = allTemplates.ToDictionary(t => t.Code, StringComparer.OrdinalIgnoreCase);
        int totalPlantillasAsignatura = allTemplates.Count(t =>
            string.Equals(t.ScopeType, "ASIGNATURA", StringComparison.OrdinalIgnoreCase));

        var carreraIds = expedientes.Select(e => e.IdCarrera).Distinct().ToList();
        var carrerasMap = carreraIds.Count > 0
            ? await _db.Carreras.AsNoTracking()
                .Where(c => carreraIds.Contains(c.IdCarrera))
                .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1, cancellationToken)
            : new Dictionary<int, string?>();

        var asigIds = expedientes.Select(e => e.IdAsignatura).Distinct().ToList();
        var asigsMap = asigIds.Count > 0
            ? await _db.Asignaturas.AsNoTracking()
                .Where(a => asigIds.Contains(a.IdAsignatura))
                .ToDictionaryAsync(a => a.IdAsignatura, a => (Nombre: a.Asignatura1, Codigo: a.Codigo), cancellationToken)
            : new Dictionary<int, (string? Nombre, string? Codigo)>();

        var nivelIds = expedientes.Where(e => e.IdNivel.HasValue).Select(e => e.IdNivel!.Value).Distinct().ToList();
        var nivelesMap = nivelIds.Count > 0
            ? await _db.Cursos.AsNoTracking()
                .Where(c => nivelIds.Contains(c.IdNivel))
                .ToDictionaryAsync(c => c.IdNivel, c => c.Nivel, cancellationToken)
            : new Dictionary<int, string?>();

        var modIds = expedientes.Where(e => e.IdModalidad.HasValue).Select(e => e.IdModalidad!.Value).Distinct().ToList();
        var modsMap = modIds.Count > 0
            ? await _db.Modalidades.AsNoTracking()
                .Where(m => modIds.Contains(m.IdModalidad))
                .ToDictionaryAsync(m => m.IdModalidad, m => m.Modalidad1, cancellationToken)
            : new Dictionary<int, string?>();

        var docIds = expedientes
            .Where(e => !string.IsNullOrWhiteSpace(e.IdDocenteResponsable))
            .Select(e => e.IdDocenteResponsable!)
            .Union(instances.Where(i => !string.IsNullOrWhiteSpace(i.IdDocentePropietario)).Select(i => i.IdDocentePropietario!))
            .Distinct()
            .ToList();

        var profsMap = docIds.Count > 0
            ? (await _db.Profesores.AsNoTracking()
                .Where(p => docIds.Contains(p.IdProfesor))
                .Select(p => new { p.IdProfesor, p.Nombres, p.Apellidos })
                .ToListAsync(cancellationToken))
                .GroupBy(p => p.IdProfesor)
                .ToDictionary(g => g.Key, g => $"{g.First().Nombres} {g.First().Apellidos}".Trim())
            : new Dictionary<string, string>();

        var allDocUuids = instances.Select(i => i.Uuid)
            .Union(instances.Select(i => i.EntityUuid))
            .Union(peasByExp.Values.Select(p => p.Uuid))
            .Distinct()
            .ToList();

        var firmas = allDocUuids.Count > 0
            ? await _db.DocDocumentoFirmas.AsNoTracking()
                .Where(f => allDocUuids.Contains(f.DocumentoUuid) && f.EsValida)
                .Select(f => f.DocumentoUuid)
                .ToListAsync(cancellationToken)
            : new List<string>();

        var instancesByExp = instances
            .Where(i => i.IdExpediente.HasValue)
            .GroupBy(i => i.IdExpediente!.Value)
            .ToDictionary(g => g.Key, g => g.ToList());

        var result = new List<SupervisionExpedienteDto>();

        foreach (var exp in expedientes)
        {
            var expInstances = instancesByExp.TryGetValue(exp.IdExpediente, out var list)
                ? list
                : new List<DocumentInstance>();

            string? nombreCarrera = carrerasMap.TryGetValue(exp.IdCarrera, out var cn) ? cn : null;
            string? nombreAsig = null;
            string? codigoAsig = null;
            if (asigsMap.TryGetValue(exp.IdAsignatura, out var asigInfo))
            {
                nombreAsig = asigInfo.Nombre;
                codigoAsig = asigInfo.Codigo;
            }
            string? nivel = exp.IdNivel.HasValue && nivelesMap.TryGetValue(exp.IdNivel.Value, out var nv) ? nv : null;
            string? modalidad = exp.IdModalidad.HasValue && modsMap.TryGetValue(exp.IdModalidad.Value, out var md) ? md : null;
            string? nombreDocenteExp = !string.IsNullOrWhiteSpace(exp.IdDocenteResponsable) && profsMap.TryGetValue(exp.IdDocenteResponsable, out var dn)
                ? dn
                : null;

            var docs = new List<PortfolioTrayItemDto>();

            foreach (var inst in expInstances.OrderBy(i => i.TemplateCode).ThenBy(i => i.SequenceNumber))
            {
                templatesMap.TryGetValue(inst.TemplateCode, out var tpl);
                int reqFirmas = CountRequiredSignatureSlots(tpl?.SignaturePolicyJson);
                int compFirmas = firmas.Count(f => f == inst.Uuid || f == inst.EntityUuid);
                string? docPropietario = !string.IsNullOrWhiteSpace(inst.IdDocentePropietario) && profsMap.TryGetValue(inst.IdDocentePropietario, out var pd)
                    ? pd
                    : nombreDocenteExp;

                docs.Add(new PortfolioTrayItemDto(
                    Uuid: inst.Uuid,
                    TemplateCode: inst.TemplateCode,
                    TemplateName: tpl?.Name ?? inst.TemplateCode,
                    ScopeType: inst.ScopeType,
                    SequenceNumber: inst.SequenceNumber,
                    Title: inst.Title ?? nombreAsig,
                    WorkflowState: inst.WorkflowState,
                    IdPeriodo: inst.IdPeriodo ?? exp.IdPeriodo,
                    IdCarrera: inst.IdCarrera ?? exp.IdCarrera,
                    NombreCarrera: nombreCarrera,
                    IdAsignatura: inst.IdAsignatura ?? exp.IdAsignatura,
                    NombreAsignatura: nombreAsig,
                    IdDocentePropietario: inst.IdDocentePropietario ?? exp.IdDocenteResponsable,
                    NombreDocente: docPropietario,
                    FirmasCompletadas: compFirmas,
                    FirmasRequeridas: reqFirmas,
                    UpdatedAt: inst.UpdatedAt,
                    ApprovedAt: inst.ApprovedAt,
                    IdExpediente: exp.IdExpediente,
                    EntityUuid: inst.EntityUuid,
                    CodigoAsignatura: codigoAsig,
                    Nivel: nivel,
                    Modalidad: modalidad,
                    Paralelo: exp.Paralelo
                ));
            }

            // Conciliar PEA clásico si no existe DocumentInstance de PEA_OFICIAL en este expediente
            bool hasPeaDoc = docs.Any(d => string.Equals(d.TemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase));
            if (includePea && !hasPeaDoc && peasByExp.TryGetValue(exp.IdExpediente, out var pea))
            {
                templatesMap.TryGetValue("PEA_OFICIAL", out var peaTpl);
                int compFirmas = 0;
                if (!string.IsNullOrWhiteSpace(pea.FirmaElaboradoDocente)) compFirmas++;
                if (!string.IsNullOrWhiteSpace(pea.FirmaRevisadoCoord)) compFirmas++;
                if (!string.IsNullOrWhiteSpace(pea.FirmaRevisadoAcad)) compFirmas++;
                if (!string.IsNullOrWhiteSpace(pea.FirmaAprobadoVicerrector)) compFirmas++;

                docs.Insert(0, new PortfolioTrayItemDto(
                    Uuid: pea.Uuid,
                    TemplateCode: "PEA_OFICIAL",
                    TemplateName: peaTpl?.Name ?? "Programa de Estudio de la Asignatura (PEA)",
                    ScopeType: "ASIGNATURA",
                    SequenceNumber: 1,
                    Title: nombreAsig,
                    WorkflowState: string.IsNullOrWhiteSpace(pea.Estado) ? "Borrador" : pea.Estado,
                    IdPeriodo: pea.IdPeriodo ?? exp.IdPeriodo,
                    IdCarrera: pea.IdCarrera,
                    NombreCarrera: nombreCarrera,
                    IdAsignatura: pea.IdAsignatura,
                    NombreAsignatura: nombreAsig,
                    IdDocentePropietario: pea.IdDocenteElaborador ?? exp.IdDocenteResponsable,
                    NombreDocente: nombreDocenteExp,
                    FirmasCompletadas: compFirmas,
                    FirmasRequeridas: 4,
                    UpdatedAt: pea.FechaModificacion,
                    ApprovedAt: pea.FechaAprobado,
                    IdExpediente: exp.IdExpediente,
                    EntityUuid: pea.Uuid,
                    CodigoAsignatura: codigoAsig,
                    Nivel: nivel,
                    Modalidad: modalidad,
                    Paralelo: exp.Paralelo
                ));
            }

            if (docs.Count == 0) continue;

            int borradores = docs.Count(d => d.WorkflowState.Equals("Borrador", StringComparison.OrdinalIgnoreCase));
            int observados = docs.Count(d => d.WorkflowState.Equals("Observado", StringComparison.OrdinalIgnoreCase));
            int aprobados = docs.Count(d => d.WorkflowState.Equals("Aprobado", StringComparison.OrdinalIgnoreCase)
                                            || d.WorkflowState.Equals("Publicado", StringComparison.OrdinalIgnoreCase));
            int pendientesRevision = docs.Count - borradores - observados - aprobados;
            DateTime ultimaAct = docs.Max(d => d.UpdatedAt);

            result.Add(new SupervisionExpedienteDto(
                IdExpediente: exp.IdExpediente,
                UuidExpediente: exp.Uuid,
                IdPeriodo: exp.IdPeriodo,
                IdCarrera: exp.IdCarrera,
                NombreCarrera: nombreCarrera,
                IdAsignatura: exp.IdAsignatura,
                NombreAsignatura: nombreAsig,
                CodigoAsignatura: codigoAsig,
                Nivel: nivel,
                Modalidad: modalidad,
                Paralelo: exp.Paralelo,
                IdDocenteResponsable: exp.IdDocenteResponsable,
                NombreDocente: nombreDocenteExp,
                TotalPlantillasRequeridas: Math.Max(totalPlantillasAsignatura, docs.Count),
                TotalDocumentos: docs.Count,
                PendientesRevision: Math.Max(0, pendientesRevision),
                Observados: observados,
                Aprobados: aprobados,
                Borradores: borradores,
                UltimaActualizacion: ultimaAct,
                Documentos: docs
            ));
        }

        return result
            .OrderByDescending(e => e.PendientesRevision > 0)
            .ThenByDescending(e => e.UltimaActualizacion)
            .ToList();
    }

    public async Task<IReadOnlyList<PortfolioTemplateAnalyticsDto>> GetPortfolioAnalyticsAsync(
        string? idPeriodo = null,
        int? idCarrera = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default)
    {
        var query = _db.DocumentInstances
            .AsNoTracking()
            .Where(i => i.State != DocumentState.Annulled);

        if (allowedCarreraIds != null)
        {
            if (allowedCarreraIds.Count == 0)
            {
                var emptyTemplates = await _db.DocumentTemplates.AsNoTracking()
                    .Where(t => t.IsActive)
                    .OrderBy(t => t.Name)
                    .ToListAsync(cancellationToken);
                return emptyTemplates.Select(t => new PortfolioTemplateAnalyticsDto(t.Code, t.Name, t.ScopeType, 0, 0, 0, 0, 0)).ToList();
            }
            query = query.Where(i => i.IdCarrera.HasValue && allowedCarreraIds.Contains(i.IdCarrera.Value));
        }

        if (!string.IsNullOrWhiteSpace(idPeriodo))
            query = query.Where(i => i.IdPeriodo == idPeriodo.Trim());
        if (idCarrera.HasValue)
            query = query.Where(i => i.IdCarrera == idCarrera.Value);

        var grouped = await query
            .GroupBy(i => new { i.TemplateCode, i.WorkflowState })
            .Select(g => new { g.Key.TemplateCode, g.Key.WorkflowState, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var templates = await _db.DocumentTemplates.AsNoTracking()
            .Where(t => t.IsActive)
            .OrderBy(t => t.Name)
            .ToListAsync(cancellationToken);

        return templates.Select(t =>
        {
            var rows = grouped.Where(g => g.TemplateCode == t.Code).ToList();
            int total = rows.Sum(r => r.Count);
            int borrador = rows.Where(r => r.WorkflowState.Equals("Borrador", StringComparison.OrdinalIgnoreCase)).Sum(r => r.Count);
            int observado = rows.Where(r => r.WorkflowState.Equals("Observado", StringComparison.OrdinalIgnoreCase)).Sum(r => r.Count);
            int aprobado = rows.Where(r => r.WorkflowState.Equals("Aprobado", StringComparison.OrdinalIgnoreCase)
                                           || r.WorkflowState.Equals("Publicado", StringComparison.OrdinalIgnoreCase)).Sum(r => r.Count);
            int enRevision = total - borrador - observado - aprobado;

            return new PortfolioTemplateAnalyticsDto(
                TemplateCode: t.Code,
                TemplateName: t.Name,
                ScopeType: t.ScopeType,
                Total: total,
                Borrador: borrador,
                EnRevision: Math.Max(0, enRevision),
                Observado: observado,
                Aprobado: aprobado
            );
        }).ToList();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────
    private async Task<IReadOnlyList<PortfolioDocumentSummaryDto>> BuildSummariesAsync(
        IReadOnlyList<DocumentInstance> instances,
        CancellationToken ct)
    {
        if (instances.Count == 0) return Array.Empty<PortfolioDocumentSummaryDto>();

        var codes = instances.Select(i => i.TemplateCode).Distinct().ToList();
        var templatesMap = await _db.DocumentTemplates
            .AsNoTracking()
            .Where(t => codes.Contains(t.Code))
            .ToDictionaryAsync(t => t.Code, ct);

        var uuids = instances.Select(i => i.Uuid).ToList();
        var entityUuids = instances.Select(i => i.EntityUuid).Distinct().ToList();
        var allDocUuids = uuids.Union(entityUuids).Distinct().ToList();

        var firmas = await _db.DocDocumentoFirmas
            .AsNoTracking()
            .Where(f => allDocUuids.Contains(f.DocumentoUuid) && f.EsValida)
            .Select(f => f.DocumentoUuid)
            .ToListAsync(ct);

        var relaciones = await _db.DocDocumentoRelaciones
            .AsNoTracking()
            .Where(r => uuids.Contains(r.TargetInstanceUuid) && r.RelationType == "DERIVED_FROM")
            .ToListAsync(ct);

        var parentUuids = relaciones.Select(r => r.SourceInstanceUuid).Distinct().ToList();
        var parentsMap = parentUuids.Count > 0
            ? await _db.DocumentInstances
                .AsNoTracking()
                .Where(p => parentUuids.Contains(p.Uuid))
                .Select(p => new ParentVersionInfo(p.Uuid, p.TemplateCode, p.ContentVersion))
                .ToDictionaryAsync(p => p.Uuid, ct)
            : new Dictionary<string, ParentVersionInfo>();

        var colabsPorInstancia = await _db.DocDocumentoColaboradores
            .AsNoTracking()
            .Where(c => uuids.Contains(c.InstanceUuid) &&
                        (c.EstadoInvitacion == "Aceptado" || c.EstadoInvitacion == "Pendiente"))
            .GroupBy(c => c.InstanceUuid)
            .Select(g => new
            {
                InstanceUuid = g.Key,
                Activos = g.Count(c => c.EstadoInvitacion == "Aceptado"),
                Pendientes = g.Count(c => c.EstadoInvitacion == "Pendiente")
            })
            .ToDictionaryAsync(x => x.InstanceUuid, ct);

        var result = new List<PortfolioDocumentSummaryDto>(instances.Count);
        foreach (var inst in instances)
        {
            templatesMap.TryGetValue(inst.TemplateCode, out var tpl);
            int firmasRequeridas = CountRequiredSignatureSlots(tpl?.SignaturePolicyJson);
            int firmasCompletadas = firmas.Count(f => f == inst.Uuid || f == inst.EntityUuid);

            var rel = relaciones.FirstOrDefault(r => r.TargetInstanceUuid == inst.Uuid);
            bool hasParentUpdate = false;
            string? parentTemplateCode = null;
            string? parentUuid = null;

            if (rel != null && parentsMap.TryGetValue(rel.SourceInstanceUuid, out var parentInfo))
            {
                parentUuid = parentInfo.Uuid;
                parentTemplateCode = parentInfo.TemplateCode;
                hasParentUpdate = parentInfo.ContentVersion > rel.SourceContentVersion;
            }

            colabsPorInstancia.TryGetValue(inst.Uuid, out var colabCounts);

            result.Add(new PortfolioDocumentSummaryDto(
                Uuid: inst.Uuid,
                TemplateCode: inst.TemplateCode,
                TemplateName: tpl?.Name ?? inst.TemplateCode,
                ScopeType: inst.ScopeType,
                Cardinality: tpl?.Cardinality ?? "SINGLE",
                SequenceNumber: inst.SequenceNumber,
                Title: inst.Title,
                WorkflowState: inst.WorkflowState,
                State: (int)inst.State,
                ContentVersion: inst.ContentVersion,
                FirmasCompletadas: firmasCompletadas,
                FirmasRequeridas: firmasRequeridas,
                HasParentUpdate: hasParentUpdate,
                ParentTemplateCode: parentTemplateCode,
                ParentInstanceUuid: parentUuid,
                UpdatedAt: inst.UpdatedAt,
                ApprovedAt: inst.ApprovedAt,
                ColaboradoresActivos: colabCounts?.Activos ?? 0,
                ColaboradoresPendientes: colabCounts?.Pendientes ?? 0
            ));
        }

        return result;
    }

    private static TemplateCatalogItemDto MapTemplate(DocumentTemplate t)
    {
        var inh = ParseInheritance(t.InheritanceConfigJson);
        bool allowsCollaboration = ParseAllowsCollaboration(t.WorkflowConfigJson);
        return new TemplateCatalogItemDto(
            Code: t.Code,
            Name: t.Name,
            Description: t.Description,
            ScopeType: t.ScopeType,
            Cardinality: t.Cardinality,
            Version: t.Version,
            RequiresSignature: t.RequiresElectronicSignature,
            HasInheritance: inh != null && !string.IsNullOrWhiteSpace(inh.SourceTemplateCode),
            SourceTemplateCode: inh?.SourceTemplateCode,
            AllowsCollaboration: allowsCollaboration
        );
    }

    private static bool ParseAllowsCollaboration(string? workflowConfigJson)
    {
        if (string.IsNullOrWhiteSpace(workflowConfigJson)) return true;
        try
        {
            var wf = JsonSerializer.Deserialize<WorkflowConfigModel>(workflowConfigJson, JsonOpts);
            return wf?.AllowCollaboration ?? true;
        }
        catch
        {
            return true;
        }
    }

    private static InheritanceConfigModel? ParseInheritance(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            return JsonSerializer.Deserialize<InheritanceConfigModel>(json, JsonOpts);
        }
        catch
        {
            return null;
        }
    }

    private static int CountRequiredSignatureSlots(string? signaturePolicyJson)
    {
        if (string.IsNullOrWhiteSpace(signaturePolicyJson)) return 1;
        try
        {
            var policy = JsonSerializer.Deserialize<SignaturePolicyModel>(signaturePolicyJson, JsonOpts);
            var req = policy?.Slots?.Count(s => s.Required) ?? 0;
            return req > 0 ? req : 1;
        }
        catch
        {
            return 1;
        }
    }

    private static Dictionary<string, object?> ParseJsonToDict(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new Dictionary<string, object?>();
        try
        {
            return JsonSerializer.Deserialize<Dictionary<string, object?>>(json) ?? new Dictionary<string, object?>();
        }
        catch
        {
            return new Dictionary<string, object?>();
        }
    }

    private static int ApplyFieldMappings(
        string sourceJson,
        Dictionary<string, object?> targetDict,
        Dictionary<string, string> fieldMappings,
        bool overwriteExisting)
    {
        int copied = 0;
        try
        {
            using var srcDoc = JsonDocument.Parse(sourceJson);
            if (srcDoc.RootElement.ValueKind != JsonValueKind.Object) return 0;

            foreach (var (targetKey, sourceKey) in fieldMappings)
            {
                if (!overwriteExisting && targetDict.TryGetValue(targetKey, out var existing) && existing != null && !string.IsNullOrWhiteSpace(existing.ToString()))
                    continue;

                if (TryGetCaseInsensitiveProperty(srcDoc.RootElement, sourceKey, out var val))
                {
                    targetDict[targetKey] = JsonSerializer.Deserialize<object?>(val.GetRawText());
                    copied++;
                }
            }
        }
        catch
        {
            return copied;
        }
        return copied;
    }

    private static bool TryGetCaseInsensitiveProperty(JsonElement obj, string key, out JsonElement value)
    {
        if (obj.TryGetProperty(key, out value)) return true;
        foreach (var prop in obj.EnumerateObject())
        {
            if (string.Equals(prop.Name, key, StringComparison.OrdinalIgnoreCase))
            {
                value = prop.Value;
                return true;
            }
        }
        value = default;
        return false;
    }
}
