using System;
using dosier_domain.Common.MultiSystem;

namespace Dosier.Domain.Common.Documents
{
    /// <summary>
    /// Representa una instancia específica de un documento (ej: el Informe de Mayo del Proyecto X).
    /// Maneja el ciclo de vida desde borrador hasta documento firmado e inmutable.
    /// </summary>
    public class DocumentInstance : ISystemScopedEntity
    {
        public int Id { get; private set; }
        public int IdSistema { get; set; } = SistemaIds.Dosier;
        public string Uuid { get; private set; } = Guid.NewGuid().ToString();
        
        public string TemplateCode { get; private set; } = string.Empty;
        public int TemplateVersion { get; private set; }
        public string? RegulatoryCode { get; private set; }
        
        /// <summary>
        /// UUID de la entidad que "es dueña" del documento (Proyecto, Convocatoria, etc).
        /// </summary>
        public string EntityUuid { get; private set; } = string.Empty;

        /// <summary>
        /// Tipo de entidad (Proyecto, Informe, Acta, etc.) para que el orquestador sepa qué proveedor usar.
        /// </summary>
        public string EntityType { get; private set; } = "Proyecto";

        // Contexto académico y de portafolio multi-documento (indexado para analíticas y consultas)
        public int? IdExpediente { get; private set; }
        public string ScopeType { get; private set; } = "ASIGNATURA";
        public string? IdPeriodo { get; private set; }
        public int? IdCarrera { get; private set; }
        public int? IdAsignatura { get; private set; }
        public int? IdAsignacion { get; private set; }
        public string? IdDocentePropietario { get; private set; }
        public int SequenceNumber { get; private set; } = 1;
        
        public string? Title { get; private set; }
        public DocumentState State { get; private set; } = DocumentState.Draft;
        public string WorkflowState { get; private set; } = "Borrador";
        public int ContentVersion { get; private set; } = 1;
        public DateTime? ApprovedAt { get; private set; }
        
        public DateTime CreatedAt { get; private set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; private set; } = DateTime.UtcNow;
        public string CreatedBy { get; private set; } = string.Empty;

        // Propiedades de Inmutabilidad (se llenan al finalizar)
        public string? FinalPdfPath { get; private set; }
        public string? FileHash { get; private set; }
        public string? TraceabilityCode { get; private set; }
        public string? DataSnapshotJson { get; private set; }

        public string? TemplateConfigSnapshotJson { get; private set; }
        public string? MetricsJson { get; private set; }

        public bool IsFilePurged { get; private set; } = false;
        public DateTime? PurgedAt { get; private set; }
        public string? PurgedBy { get; private set; }

        protected DocumentInstance() { }

        public static DocumentInstance Create(
            string templateCode, 
            int templateVersion, 
            string entityUuid, 
            string createdBy, 
            string? title = null,
            string entityType = "Proyecto",
            string? dataSnapshotJson = null,
            string? templateConfigSnapshotJson = null,
            string scopeType = "ASIGNATURA",
            int? idExpediente = null,
            string? idPeriodo = null,
            int? idCarrera = null,
            int? idAsignatura = null,
            int? idAsignacion = null,
            string? idDocentePropietario = null,
            int sequenceNumber = 1,
            string? regulatoryCode = null)
        {
            return new DocumentInstance
            {
                TemplateCode = templateCode,
                TemplateVersion = templateVersion,
                RegulatoryCode = regulatoryCode,
                EntityUuid = entityUuid,
                EntityType = entityType,
                IdExpediente = idExpediente,
                ScopeType = string.IsNullOrWhiteSpace(scopeType) ? "ASIGNATURA" : scopeType,
                IdPeriodo = idPeriodo,
                IdCarrera = idCarrera,
                IdAsignatura = idAsignatura,
                IdAsignacion = idAsignacion,
                IdDocentePropietario = idDocentePropietario,
                SequenceNumber = sequenceNumber > 0 ? sequenceNumber : 1,
                CreatedBy = createdBy,
                Title = title,
                State = DocumentState.Draft,
                WorkflowState = "Borrador",
                ContentVersion = 1,
                DataSnapshotJson = dataSnapshotJson,
                TemplateConfigSnapshotJson = templateConfigSnapshotJson
            };
        }

        public void SetAcademicContext(
            int? idExpediente,
            string? scopeType,
            string? idPeriodo,
            int? idCarrera,
            int? idAsignatura,
            int? idAsignacion,
            string? idDocentePropietario,
            int? sequenceNumber = null)
        {
            IdExpediente = idExpediente;
            if (!string.IsNullOrWhiteSpace(scopeType)) ScopeType = scopeType;
            IdPeriodo = idPeriodo;
            IdCarrera = idCarrera;
            IdAsignatura = idAsignatura;
            IdAsignacion = idAsignacion;
            IdDocentePropietario = idDocentePropietario;
            if (sequenceNumber.HasValue && sequenceNumber.Value > 0) SequenceNumber = sequenceNumber.Value;
            UpdatedAt = DateTime.UtcNow;
        }

        public void SetWorkflowState(string workflowState, bool markApproved = false)
        {
            WorkflowState = string.IsNullOrWhiteSpace(workflowState) ? "Borrador" : workflowState.Trim();
            if (markApproved)
            {
                ApprovedAt = DateTime.UtcNow;
            }
            UpdatedAt = DateTime.UtcNow;
        }

        public void IncrementContentVersion()
        {
            ContentVersion++;
            UpdatedAt = DateTime.UtcNow;
        }

        public void UpdateMetrics(string? metricsJson)
        {
            MetricsJson = metricsJson;
            UpdatedAt = DateTime.UtcNow;
        }

        public void TransitionTo(DocumentState newState)
        {
            State = newState;
            UpdatedAt = DateTime.UtcNow;
        }

        public void ReopenForRevision()
        {
            State = DocumentState.Draft;
            FinalPdfPath = null;
            UpdatedAt = DateTime.UtcNow;
        }

        public void Finalize(string pdfPath, string hash, string traceabilityCode)
        {
            FinalPdfPath = pdfPath;
            FileHash = hash;
            TraceabilityCode = traceabilityCode;
            State = DocumentState.Signed;
            UpdatedAt = DateTime.UtcNow;
        }

        public void SetFinalPdfPath(string? pdfPath)
        {
            FinalPdfPath = pdfPath;
            UpdatedAt = DateTime.UtcNow;
        }

        public void PurgeFile(string purgedBy)
        {
            IsFilePurged = true;
            PurgedAt = DateTime.UtcNow;
            PurgedBy = purgedBy;
            State = DocumentState.Archived;
            UpdatedAt = DateTime.UtcNow;
        }

        public void UpdateDataSnapshot(string? json)
        {
            if (State == DocumentState.Archived)
                throw new InvalidOperationException("No se puede modificar la data de un documento archivado.");

            DataSnapshotJson = json;
            UpdatedAt = DateTime.UtcNow;
        }


        public void SetEntityUuid(string entityUuid)
        {
            if (State == DocumentState.Signed || State == DocumentState.Archived)
                throw new InvalidOperationException("No se puede modificar la entidad vinculada de un documento inmutable.");
            
            EntityUuid = entityUuid;
            UpdatedAt = DateTime.UtcNow;
        }

        public void UpdateTemplateConfigSnapshot(string? json)
        {
            if (State == DocumentState.Signed || State == DocumentState.Archived)
                throw new InvalidOperationException("No se puede modificar la configuración de plantilla de un documento inmutable.");

            TemplateConfigSnapshotJson = json;
            UpdatedAt = DateTime.UtcNow;
        }

        public void UpgradeTemplate(string? templateConfigSnapshotJson, int newVersion)
        {
            if (State == DocumentState.Signed || State == DocumentState.Archived)
                throw new InvalidOperationException("No se puede actualizar la versión de plantilla de un documento inmutable.");

            TemplateConfigSnapshotJson = templateConfigSnapshotJson;
            TemplateVersion = newVersion;
            UpdatedAt = DateTime.UtcNow;
        }
    }

    public enum DocumentState
    {
        Draft = 1,
        Review = 2,
        Signed = 3,
        Archived = 4,
        Annulled = 5
    }
}
