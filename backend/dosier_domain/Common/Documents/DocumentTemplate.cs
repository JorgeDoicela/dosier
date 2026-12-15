using dosier_domain.Common.MultiSystem;

namespace Dosier.Domain.Common.Documents
{
    /// <summary>
    /// Entidad de dominio que representa una plantilla de documento institucional.
    /// Almacena el contenido HTML en base de datos para permitir edición sin recompilación.
    /// Cumple con la lógica de versioning para no invalidar documentos históricos.
    /// </summary>
    public class DocumentTemplate : ISystemScopedEntity
    {
        public int Id { get; private set; }
        public int IdSistema { get; set; } = SistemaIds.Dosier;

        /// <summary>
        /// Código único e inmutable de la plantilla. Ej: "PROTOCOLO_INVESTIGACION", "ACTA_APROBACION", "INFORME_CACES"
        /// Se usa como clave de búsqueda desde el código; no debe cambiarse en producción.
        /// </summary>
        public string Code { get; private set; } = string.Empty;

        /// <summary>Nombre legible para el administrador del instituto.</summary>
        public string Name { get; private set; } = string.Empty;

        /// <summary>Descripción del propósito del documento (visible en el panel admin).</summary>
        public string? Description { get; private set; }

        /// <summary>
        /// Contenido HTML con variables Scriban. Ej: {{ proyecto.titulo }}, {{ fecha_emision }}
        /// </summary>
        public string HtmlContent { get; private set; } = string.Empty;

        /// <summary>Número de versión. Se incrementa automáticamente en cada actualización.</summary>
        public int Version { get; private set; } = 1;

        /// <summary>Código normativo oficial CACES/ISTPET.</summary>
        public string? RegulatoryCode { get; private set; }

        /// <summary>Clasificación del documento para el motor de cumplimiento legal.</summary>
        public DocumentCategory Category { get; private set; }

        /// <summary>Si true, el motor inyecta automáticamente la cláusula LOPDP en el pie de página.</summary>
        public bool RequiresLopdpClause { get; private set; } = true;

        /// <summary>Si true, el motor puede generar versión anonimizada (Doble Ciego) de este documento.</summary>
        public bool SupportsBlindMode { get; private set; } = false;

        /// <summary>Si true, se genera un UUID de trazabilidad + QR de verificación en el pie.</summary>
        public bool RequiresTraceabilityCode { get; private set; } = true;

        /// <summary>Si true, el documento incluye bloques de firma electrónica FirmaEC.</summary>
        public bool RequiresElectronicSignature { get; private set; } = false;

        /// <summary>Tipo de firma requerida para la plantilla (DOSIER, ECUADOR_P12, HIBRIDO).</summary>
        public string SignatureType { get; private set; } = "DOSIER";

        /// <summary>Ámbito documental: ASIGNATURA, DOCENTE, CARRERA, INSTITUCIONAL.</summary>
        public string ScopeType { get; private set; } = "ASIGNATURA";

        /// <summary>Cardinalidad por ámbito: SINGLE (1:1) o MULTIPLE (1:N).</summary>
        public string Cardinality { get; private set; } = "SINGLE";

        /// <summary>Definición declarativa JSON de etapas, transiciones y roles del workflow.</summary>
        public string? WorkflowConfigJson { get; private set; }

        /// <summary>Política declarativa JSON de slots, orden y roles firmantes.</summary>
        public string? SignaturePolicyJson { get; private set; }

        /// <summary>Reglas declarativas JSON de herencia de datos desde documento padre.</summary>
        public string? InheritanceConfigJson { get; private set; }

        /// <summary>
        /// Patrón configurable de nomenclatura para el nombre de archivo y título del PDF.
        /// Soporta variables: {code}, {carrera}, {asignatura}, {periodo}, {docente}, {fecha}, {version}.
        /// </summary>
        public string? FilenamePattern { get; private set; }

        /// <summary>
        /// CSS personalizado adicional para la plantilla. El motor inyecta el CSS base institucional
        /// y luego aplica este override.
        /// </summary>
        public string? CustomCss { get; private set; }

        /// <summary>
        /// JSON que define los campos colaborativos de esta plantilla.
        /// Ej: ["antecedentes", "justificacion", "metodologia"]
        /// </summary>
        public string? CollaborativeFieldsJson { get; private set; }

        /// <summary>
        /// JSON que define los estilos estructurados (Schema-Driven) de tematización (colores, márgenes, tipografías).
        /// Permite la personalización visual de la plantilla sin alterar código CSS ni HTML.
        /// Se inyecta dinámicamente en el motor de renderizado (Scriban/iText) al generar el PDF.
        /// </summary>
        public string? ThemeConfigJson { get; private set; }

        public bool IsActive { get; private set; } = true;
        public DateTime CreatedAt { get; private set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; private set; } = DateTime.UtcNow;
        public string? UpdatedBy { get; private set; }

        // Para EF Core
        protected DocumentTemplate() { }

        public static DocumentTemplate Create(
            string code, string name, string htmlContent,
            DocumentCategory category, string? description = null,
            bool requiresLopdp = true, bool supportsBlind = false,
            bool requiresTraceability = true, bool requiresSignature = false,
            string signatureType = "DOSIER",
            string? collaborativeFields = null, int version = 1,
            string? themeConfigJson = null,
            string scopeType = "ASIGNATURA",
            string cardinality = "SINGLE",
            string? workflowConfigJson = null,
            string? signaturePolicyJson = null,
            string? inheritanceConfigJson = null,
            string? regulatoryCode = null)
        {
            return new DocumentTemplate
            {
                Code = code,
                Name = name,
                HtmlContent = htmlContent,
                Category = category,
                Description = description,
                RequiresLopdpClause = requiresLopdp,
                SupportsBlindMode = supportsBlind,
                RequiresTraceabilityCode = requiresTraceability,
                RequiresElectronicSignature = requiresSignature,
                SignatureType = signatureType,
                CollaborativeFieldsJson = collaborativeFields,
                Version = version,
                ThemeConfigJson = themeConfigJson,
                ScopeType = scopeType,
                Cardinality = cardinality,
                WorkflowConfigJson = workflowConfigJson,
                SignaturePolicyJson = signaturePolicyJson,
                InheritanceConfigJson = inheritanceConfigJson,
                RegulatoryCode = regulatoryCode
            };
        }

        public void UpdateContent(string newHtmlContent, string? customCss, string? collaborativeFieldsJson, string updatedBy)
        {
            HtmlContent = newHtmlContent;
            CustomCss = customCss;
            if (collaborativeFieldsJson != null)
            {
                CollaborativeFieldsJson = collaborativeFieldsJson;
            }
            Version++;
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = updatedBy;
        }

        public void UpdateContent(string newHtmlContent, string? customCss, string updatedBy)
        {
            UpdateContent(newHtmlContent, customCss, null, updatedBy);
        }

        public void UpdateSignatureConfig(bool requiresSignature, string signatureType, string updatedBy)
        {
            RequiresElectronicSignature = requiresSignature;
            SignatureType = signatureType;
            Version++;
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = updatedBy;
        }

        /// <summary>
        /// Actualiza la configuración visual de tematización estructurada (Schema-Driven) sin código para la plantilla.
        /// </summary>
        public void UpdateThemeConfig(string? themeConfigJson, string updatedBy)
        {
            ThemeConfigJson = themeConfigJson;
            Version++;
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = updatedBy;
        }

        /// <summary>
        /// Actualiza el patrón de nomenclatura para el archivo PDF y metadatos de título institucional.
        /// </summary>
        public void UpdateFilenamePattern(string? filenamePattern, string updatedBy)
        {
            FilenamePattern = string.IsNullOrWhiteSpace(filenamePattern) ? null : filenamePattern.Trim();
            Version++;
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = updatedBy;
        }

        public void UpdateMultiDocumentPolicy(
            string scopeType,
            string cardinality,
            string? workflowConfigJson,
            string? signaturePolicyJson,
            string? inheritanceConfigJson,
            string updatedBy)
        {
            ScopeType = string.IsNullOrWhiteSpace(scopeType) ? "ASIGNATURA" : scopeType.Trim().ToUpperInvariant();
            Cardinality = string.IsNullOrWhiteSpace(cardinality) ? "SINGLE" : cardinality.Trim().ToUpperInvariant();
            WorkflowConfigJson = workflowConfigJson;
            SignaturePolicyJson = signaturePolicyJson;
            InheritanceConfigJson = inheritanceConfigJson;
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = updatedBy;
        }

        public DocDocumentTemplateVersion CreateVersionSnapshot(string? createdBy = null) => new()
        {
            IdSistema = IdSistema,
            TemplateId = Id,
            TemplateCode = Code,
            Version = Version,
            HtmlContent = HtmlContent,
            CustomCss = CustomCss,
            CollaborativeFieldsJson = CollaborativeFieldsJson,
            ThemeConfigJson = ThemeConfigJson,
            WorkflowConfigJson = WorkflowConfigJson,
            SignaturePolicyJson = SignaturePolicyJson,
            CreatedBy = createdBy ?? UpdatedBy ?? "SYSTEM",
            CreatedAt = DateTime.UtcNow
        };

        public void UpdateHtmlContentOnly(string newHtmlContent)
        {
            HtmlContent = newHtmlContent;
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = "PHYSICAL_FILE_SYNC";
        }

        public void UpdateCustomCssOnly(string? newCustomCss)
        {
            CustomCss = newCustomCss;
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = "PHYSICAL_FILE_SYNC";
        }

        public void SyncWithSeed(DocumentTemplate seed)
        {
            if (seed.HtmlContent != null && 
                !seed.HtmlContent.TrimStart().StartsWith("<!--", StringComparison.OrdinalIgnoreCase))
            {
                HtmlContent = seed.HtmlContent;
            }
            Version = seed.Version;
            RequiresLopdpClause = seed.RequiresLopdpClause;
            SupportsBlindMode = seed.SupportsBlindMode;
            RequiresElectronicSignature = seed.RequiresElectronicSignature;
            SignatureType = seed.SignatureType;
            if (seed.FilenamePattern != null && FilenamePattern == null)
            {
                FilenamePattern = seed.FilenamePattern;
            }
            if (seed.ThemeConfigJson != null)
            {
                ThemeConfigJson = seed.ThemeConfigJson;
            }
            if (!string.IsNullOrWhiteSpace(seed.ScopeType))
            {
                ScopeType = seed.ScopeType;
            }
            if (!string.IsNullOrWhiteSpace(seed.Cardinality))
            {
                Cardinality = seed.Cardinality;
            }
            if (seed.WorkflowConfigJson != null && WorkflowConfigJson == null)
            {
                WorkflowConfigJson = seed.WorkflowConfigJson;
            }
            if (seed.SignaturePolicyJson != null && SignaturePolicyJson == null)
            {
                SignaturePolicyJson = seed.SignaturePolicyJson;
            }
            if (seed.InheritanceConfigJson != null && InheritanceConfigJson == null)
            {
                InheritanceConfigJson = seed.InheritanceConfigJson;
            }
            if (seed.RegulatoryCode != null && RegulatoryCode == null)
            {
                RegulatoryCode = seed.RegulatoryCode;
            }
            UpdatedAt = DateTime.UtcNow;
            UpdatedBy = "SYSTEM_SYNC";
        }

        public void Deactivate() => IsActive = false;
        public void Activate() => IsActive = true;
    }

    public enum DocumentCategory
    {
        // Ciclo de vida del proyecto
        Protocolo = 1,
        ActaAprobacion = 2,
        ActaLiquidacion = 5,

        // Gestión de presupuesto público (SERCOP)
        TerminosDeReferencia = 10,
        EspecificacionTecnica = 11,
        CertificacionPresupuestaria = 12,
        ActaRecepcion = 13,

        // Comité de Ética (CEISH)
        ProtocoloBioetico = 20,
        ConsentimientoInformado = 21,
        ActaExencion = 22,

        // Propiedad intelectual (SENADI)
        CesionDerechos = 30,
        SolicitudRegistroSoftware = 31,
        InformeTransferenciaTecnologica = 32,

        // Semilleros y estudiantes
        ActaConformacionSemillero = 40,
        PropuestaGrupoInvestigacion = 44,

        // Convenios y redes
        ConvenioMarco = 50,
        ConvenioEspecifico = 51,

        // Reportes CACES/SENESCYT
        MatrizIndicadoresCaces = 60,
        ReporteAnualSenescyt = 61,
        ReporteDistributivoCruce = 62,
        ReporteAnaliticas = 63,

        // Comité Editorial
        ActaRevisionEditorial = 70,
        ContratoAutorRevista = 71,

        // Administrativos
        ResolucionCargaHoraria = 80,

        // Curricular (PEA - RRA Art. 21)
        PeaCurricular = 90,
    }
}
