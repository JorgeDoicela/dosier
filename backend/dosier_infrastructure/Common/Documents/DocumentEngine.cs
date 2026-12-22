using Dosier.Application.Common.Documents;
using Dosier.Application.Common;
using System.Text.Json;
using Dosier.Domain.Common.Documents;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System.Text.RegularExpressions;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Cryptography;
using System.Collections.Concurrent;
using Dosier.Infrastructure.Common.Documents.Engine;
// TemplateImages.cs eliminado — imágenes cargadas desde Resources/Images/ vía ImageResourceLoader
using iText.IO.Image;
using Microsoft.Extensions.Configuration;
using Microsoft.EntityFrameworkCore;
using dosier_infrastructure.data.models;

namespace Dosier.Infrastructure.Common.Documents
{
    /// <summary>
    /// Implementación de DOSIER Builder.
    /// Orquestador encargado de transformar datos colaborativos en documentos legales.
    /// 
    /// Implementa IDocumentEngine y coordina todos los sub-componentes del motor:
    ///   1. HandlebarsTemplateEngine → Inyecta datos en el HTML de la plantilla
    ///   2. LegalComplianceInjector → Añade encabezado institucional, pie LOPDP, código QR
    ///   3. ITextHtmlPdfRenderer    → Convierte el HTML enriquecido a PDF de alta calidad
    ///   4. PdfMergerService        → Ensambla el PDF con los anexos (paquetes CACES)
    ///   5. IDocumentAuditRepository → Registra cada emisión en el log de auditoría
    /// 
    /// VISIÓN DE EVOLUCIÓN NO-CODE (FUTURE ROADMAP):
    /// Para extender este motor de tematización dinámico sin código en el futuro:
    ///   1. Inyección de Web Fonts: Soportar el mapeo y descarga temporal de fuentes de Google Fonts
    ///      desde la propiedad 'theme.typography.fontUrl' o 'fontFamily' para incrustarlas en iText.
    ///   2. Configuración de Logos: Parametrizar la ruta, alineación y escalado de los logotipos de
    ///      cabecera de portada y páginas (ej. 'theme.brand.logoScale') desde el JSON del tema.
    ///   3. UI Dinámica en Frontend (JSON Schema): Renderizar dinámicamente campos de estilo en la barra
    ///      lateral a partir de una especificación schema, facilitando añadir nuevos tokens sin cambiar React.
    ///   4. Consistencia Multiformato (DOCX): Aplicar los mismos tokens de color y márgenes al exportar 
    ///      los documentos colaborativos de CoWork a formatos Word.
    /// 
    /// Uso desde cualquier módulo del sistema:
    ///   var result = await _documentEngine.GenerateAsync(new DocumentRequest {
    ///       TemplateCode = "ACTA_APROBACION",
    ///       Data = proyectoDto,
    ///       RequestedBy = currentUser.Email
    ///   });
    ///   return File(result.PdfBytes, "application/pdf", result.FileName);
    /// 
    /// NOTA DE RESILIENCIA: Este motor es agnóstico. No depende de 'Proyectos' ni 'Informes'.
    /// Recibe datos genéricos y los inyecta en plantillas, permitiendo que DOSIER escale
    /// a cualquier tipo de documento institucional sin cambiar el código del núcleo.
    /// </summary>
    public class DocumentEngine : IDocumentEngine
    {
        private readonly IDocumentTemplateRepository _templateRepository;
        private readonly IDocumentAuditRepository _auditRepository;
        private readonly ILogger<DocumentEngine> _logger;
        private readonly IConfiguration _configuration;
        private readonly TemplateFileLoader _templateFileLoader;
        private readonly ImageResourceLoader _imageLoader;
        private readonly DosierContext _db;
        private readonly dosier_application.Common.IAppUrlService _appUrlService;
        private readonly dosier_application.Academico.IPeriodoInstitucionalResolver _periodoResolver;

        // Stateless engines: safe to share across requests
        private static readonly HandlebarsTemplateEngine _handlebarsEngine = new();
        private static readonly LegalComplianceInjector _complianceInjector = new();

        // Stateful iText engines: must be per-request to avoid PDF indirect object corruption
        // when concurrent requests share the same PdfDocument/PdfWriter instances.
        private readonly ITextHtmlPdfRenderer _pdfRenderer = new();
        private readonly PdfMergerService _mergerService = new();

        public DocumentEngine(
            IDocumentTemplateRepository templateRepository,
            IDocumentAuditRepository auditRepository,
            ILogger<DocumentEngine> logger,
            IConfiguration configuration,
            IHostEnvironment environment,
            DosierContext db,
            dosier_application.Common.IAppUrlService appUrlService,
            dosier_application.Academico.IPeriodoInstitucionalResolver? periodoResolver = null)
        {
            _templateRepository = templateRepository;
            _auditRepository = auditRepository;
            _logger = logger;
            _configuration = configuration;
            _templateFileLoader = new TemplateFileLoader(environment);
            _imageLoader = new ImageResourceLoader(environment);
            _db = db;
            _appUrlService = appUrlService;
            _periodoResolver = periodoResolver ?? new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
                db,
                Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance);
        }

        public async Task<DocumentResult> GenerateAsync(
            DocumentRequest request,
            CancellationToken cancellationToken = default)
        {
            try 
            {
                _logger.LogInformation(
                    "DOSIER DocumentEngine: Generando [{TemplateCode}] por [{User}] BlindMode={Blind}, DraftMode={Draft}",
                    request.TemplateCode, request.RequestedBy ?? "system", request.IsBlindMode, request.IsDraftMode);

                object renderData = request.Data ?? new { };

                // 0. Auto-completar campos colaborativos desde CoWork en BD (resiliencia ante ceguera de campos en Frontend)
                string? documentInstanceUuid = null;
                if (renderData != null)
                {
                    try
                    {
                        var rawText = renderData is System.Text.Json.JsonElement je 
                            ? je.GetRawText() 
                            : System.Text.Json.JsonSerializer.Serialize(renderData);

                        using var doc = System.Text.Json.JsonDocument.Parse(rawText);
                        if (doc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object)
                        {
                            if (doc.RootElement.TryGetProperty("Uuid", out var uuidProp) ||
                                doc.RootElement.TryGetProperty("uuid", out uuidProp) ||
                                doc.RootElement.TryGetProperty("EntityUuid", out uuidProp) ||
                                doc.RootElement.TryGetProperty("entityUuid", out uuidProp) ||
                                doc.RootElement.TryGetProperty("id", out uuidProp) ||
                                doc.RootElement.TryGetProperty("Id", out uuidProp) ||
                                doc.RootElement.TryGetProperty("projectUuid", out uuidProp) ||
                                doc.RootElement.TryGetProperty("project_uuid", out uuidProp) ||
                                doc.RootElement.TryGetProperty("proyectoId", out uuidProp) ||
                                doc.RootElement.TryGetProperty("proyecto_id", out uuidProp))
                            {
                                documentInstanceUuid = uuidProp.GetString();
                            }
                        }
                    }
                    catch { }
                }

                if (string.IsNullOrEmpty(documentInstanceUuid))
                {
                    documentInstanceUuid = request.EntityUuid ?? request.ProjectUuid;
                }

                var targetUuids = new List<string>();
                if (!string.IsNullOrEmpty(documentInstanceUuid)) targetUuids.Add(documentInstanceUuid);
                if (!string.IsNullOrEmpty(request.EntityUuid)) targetUuids.Add(request.EntityUuid);
                if (!string.IsNullOrEmpty(request.ProjectUuid)) targetUuids.Add(request.ProjectUuid);

                if (renderData != null)
                {
                    try
                    {
                        var rawCheckText = renderData is System.Text.Json.JsonElement je 
                            ? je.GetRawText() 
                            : System.Text.Json.JsonSerializer.Serialize(renderData);

                        using var checkDoc = System.Text.Json.JsonDocument.Parse(rawCheckText);
                        if (checkDoc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object)
                        {
                            foreach (var pName in new[] { "Uuid", "uuid", "EntityUuid", "entityUuid", "ProjectUuid", "projectUuid", "proyectoId", "id", "Id" })
                            {
                                if (checkDoc.RootElement.TryGetProperty(pName, out var pVal) && pVal.ValueKind == System.Text.Json.JsonValueKind.String)
                                {
                                    var strVal = pVal.GetString()?.Trim();
                                    if (!string.IsNullOrEmpty(strVal) && !targetUuids.Contains(strVal))
                                    {
                                        targetUuids.Add(strVal);
                                    }
                                }
                            }
                        }
                    }
                    catch { }
                }

                targetUuids = targetUuids.Distinct().ToList();

                if (targetUuids.Count > 0)
                {
                    try
                    {
                        var coworkDocs = await _db.DocCoworkDocumentos
                            .AsNoTracking()
                            .Where(d => targetUuids.Contains(d.EntidadUuid) || targetUuids.Contains(d.Uuid))
                            .ToListAsync(cancellationToken);

                        var rawText = renderData is System.Text.Json.JsonElement je 
                            ? je.GetRawText() 
                            : System.Text.Json.JsonSerializer.Serialize(renderData);
                        
                        var dataDict = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object?>>(rawText) 
                            ?? new Dictionary<string, object?>();

                        bool IsHtmlEmpty(object? val)
                        {
                            if (val == null) return true;
                            var str = val.ToString()?.Trim();
                            if (string.IsNullOrWhiteSpace(str)) return true;
                            var clean = Regex.Replace(str, @"<[^>]*>", "").Trim();
                            return string.IsNullOrWhiteSpace(clean);
                        }

                        foreach (var doc in coworkDocs)
                        {
                            if (!string.IsNullOrEmpty(doc.CampoNombre) && !IsHtmlEmpty(doc.ContentHtml))
                            {
                                var htmlVal = doc.ContentHtml;
                                var key = doc.CampoNombre;
                                var pascalKey = key.Length > 0 && char.IsLower(key[0])
                                    ? char.ToUpper(key[0]) + key.Substring(1)
                                    : key;
                                var snakeKey = Regex.Replace(key, @"([A-Z])", "_$1").ToLower().TrimStart('_');

                                bool hasClientVal = !IsHtmlEmpty(dataDict.GetValueOrDefault(key)) ||
                                                     !IsHtmlEmpty(dataDict.GetValueOrDefault(pascalKey)) ||
                                                     !IsHtmlEmpty(dataDict.GetValueOrDefault(snakeKey));

                                var valToUse = hasClientVal
                                    ? (dataDict.GetValueOrDefault(key) ?? dataDict.GetValueOrDefault(pascalKey) ?? dataDict.GetValueOrDefault(snakeKey))
                                    : htmlVal;

                                dataDict[key] = valToUse;
                                dataDict[key.ToLower()] = valToUse;
                                dataDict[key.ToUpper()] = valToUse;
                                dataDict[pascalKey] = valToUse;
                                dataDict[snakeKey] = valToUse;

                                if (key.StartsWith("field_", StringComparison.OrdinalIgnoreCase))
                                {
                                    var upperField = "FIELD_" + key.Substring(6);
                                    dataDict[upperField] = valToUse;
                                    var lowerField = "field_" + key.Substring(6);
                                    dataDict[lowerField] = valToUse;
                                }
                            }
                        }

                        // Además, propagar llaves alternativas para cualquier propiedad enviada por el cliente que no esté en CoWork DB
                        var existingKeys = dataDict.Keys.ToList();
                        foreach (var k in existingKeys)
                        {
                            var val = dataDict[k];
                            if (!IsHtmlEmpty(val))
                            {
                                var pascalKey = k.Length > 0 && char.IsLower(k[0]) ? char.ToUpper(k[0]) + k.Substring(1) : k;
                                var snakeKey = Regex.Replace(k, @"([A-Z])", "_$1").ToLower().TrimStart('_');
                                if (!dataDict.ContainsKey(pascalKey)) dataDict[pascalKey] = val;
                                if (!dataDict.ContainsKey(snakeKey)) dataDict[snakeKey] = val;
                            }
                        }

                        renderData = dataDict;

                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "DOSIER DocumentEngine: Error al intentar fusionar contenidos colaborativos de CoWork para {Uuid}", documentInstanceUuid);
                    }
                }

                // 1. Obtener y Sincronizar Plantilla
                var template = await _templateRepository.FindByCodeAsync(request.TemplateCode, cancellationToken);
                if (template == null || !template.IsActive)
                {
                    var seed = DocumentTemplateRegistry.GetByCode(request.TemplateCode);
                    if (seed != null)
                    {
                        _logger.LogWarning("DOSIER DocumentEngine: Plantilla '{Code}' no encontrada. Restaurando...", request.TemplateCode);
                        await _templateRepository.SaveAsync(seed, cancellationToken);
                        template = seed;
                    }
                    else throw new KeyNotFoundException($"Plantilla '{request.TemplateCode}' no disponible.");
                }


                // 2. Validaciones
                if (request.IsBlindMode && !template.SupportsBlindMode)
                    throw new InvalidOperationException($"La plantilla '{template.Name}' no soporta Doble Ciego.");

                var traceabilityCode = GenerateTraceabilityCode(template.Category);

                // 3. HTML y CSS: Arquitectura Fallback (File-First Default + DB Customization Override)
                //    - Si el Administrador personalizó la plantilla desde la web, usa el Override de la BD.
                //    - De lo contrario, lee directamente el archivo físico oficial de Git (desarrollador).
                var fileHtml = await _templateFileLoader.LoadAsync(template.Code);
                var fileCss  = await _templateFileLoader.LoadCssAsync(template.Code);

                var htmlToRender = !string.IsNullOrWhiteSpace(request.CustomHtmlContent)
                    ? request.CustomHtmlContent
                    : (!string.IsNullOrWhiteSpace(fileHtml) ? fileHtml : template.HtmlContent);

                var cssToUse = !string.IsNullOrWhiteSpace(request.CustomCss)
                    ? request.CustomCss
                    : (!string.IsNullOrWhiteSpace(fileCss) ? fileCss : template.CustomCss);


                // 4. Cargar imágenes desde disco e inyectar como variables extra en Handlebars
                //    Cada plantilla puede referenciar {{portada_base64}}, {{logo_base64}}, etc.
                var extraImageVars = new Dictionary<string, object?>();

                // Tema base estructurado (Schema-Driven): primero intentamos leer el tema global de la BD,
                // si no existe, usamos el fallback institucional de Traversari.
                var baseThemeDict = new Dictionary<string, object>();
                
                try
                {
                    var globalThemeEntry = await _db.DocConfigsGenerales
                        .AsNoTracking()
                        .FirstOrDefaultAsync(c => c.Clave == "Theme.GlobalConfigJson", cancellationToken);
                        
                    if (globalThemeEntry != null && !string.IsNullOrEmpty(globalThemeEntry.Valor))
                    {
                        var parsedGlobal = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object>>(globalThemeEntry.Valor);
                        if (parsedGlobal != null)
                        {
                            baseThemeDict = parsedGlobal;
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "DOSIER DocumentEngine: Error al cargar el tema global desde doc_config_general. Usando fallback.");
                }

                // Fallback institucional en caso de que la BD esté vacía o tenga esquemas dañados
                if (baseThemeDict.Count == 0)
                {
                    baseThemeDict = new Dictionary<string, object>
                    {
                        { "colors", new Dictionary<string, string>
                            {
                                { "primary", "#222c57" },
                                { "secondary", "#c4a857" },
                                { "text", "#222c57" },
                                { "tableHeaderBg", "#222c57" },
                                { "tableHeaderColor", "#ffffff" },
                                { "accent", "#9ad3de" }
                            }
                        },
                        { "typography", new Dictionary<string, string>
                            {
                                { "fontFamily", "'Calibri', 'Open Sans', Arial, sans-serif" },
                                { "baseSize", "10pt" },
                                { "lineHeight", "1.4" }
                            }
                        },
                        { "layout", new Dictionary<string, string>
                            {
                                { "marginTop", "3cm" },
                                { "marginBottom", "2cm" },
                                { "marginLeft", "2cm" },
                                { "marginRight", "2cm" },
                                { "landscapeMarginTop", "1.8cm" },
                                { "landscapeMarginBottom", "1.5cm" },
                                { "landscapeMarginLeft", "1.2cm" },
                                { "landscapeMarginRight", "1.2cm" }
                            }
                        },
                        { "brand", new Dictionary<string, object>
                            {
                                { "showCoverPage", true },
                                { "logoScale", "100%" }
                            }
                        }
                    };
                }

                // Aplicar Overrides por Plantilla (si existen)
                if (!string.IsNullOrEmpty(template.ThemeConfigJson))
                {
                    try
                    {
                        var templateTheme = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object>>(template.ThemeConfigJson);
                        if (templateTheme != null)
                        {
                            // Mezclar categorías
                            foreach (var categoryKey in templateTheme.Keys)
                            {
                                if (templateTheme[categoryKey] is System.Text.Json.JsonElement catVal && catVal.ValueKind == System.Text.Json.JsonValueKind.Object)
                                {
                                    var categoryDict = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object>>(catVal.GetRawText()) ?? new Dictionary<string, object>();
                                    
                                    if (baseThemeDict.TryGetValue(categoryKey, out var existingCategory) && existingCategory is Dictionary<string, object> baseCatDict)
                                    {
                                        foreach (var kv in categoryDict)
                                        {
                                            baseCatDict[kv.Key] = kv.Value;
                                        }
                                    }
                                    else if (baseThemeDict.TryGetValue(categoryKey, out var existingCategoryStrDict) && existingCategoryStrDict is Dictionary<string, string> baseCatStrDict)
                                    {
                                        foreach (var kv in categoryDict)
                                        {
                                            baseCatStrDict[kv.Key] = kv.Value?.ToString() ?? "";
                                        }
                                    }
                                    else
                                    {
                                        baseThemeDict[categoryKey] = categoryDict;
                                    }
                                }
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "DOSIER DocumentEngine: Error al fusionar ThemeConfigJson para {Code}.", template.Code);
                    }
                }

                // Aplicar Overrides en Caliente para Diseñador / Previsualización
                if (!string.IsNullOrEmpty(request.CustomThemeConfigJson))
                {
                    try
                    {
                        var customTheme = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object>>(request.CustomThemeConfigJson);
                        if (customTheme != null)
                        {
                            foreach (var categoryKey in customTheme.Keys)
                            {
                                if (customTheme[categoryKey] is System.Text.Json.JsonElement catVal && catVal.ValueKind == System.Text.Json.JsonValueKind.Object)
                                {
                                    var categoryDict = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object>>(catVal.GetRawText()) ?? new Dictionary<string, object>();
                                    if (baseThemeDict.TryGetValue(categoryKey, out var existingCategory) && existingCategory is Dictionary<string, object> baseCatDict)
                                    {
                                        foreach (var kv in categoryDict)
                                        {
                                            baseCatDict[kv.Key] = kv.Value;
                                        }
                                    }
                                    else
                                    {
                                        baseThemeDict[categoryKey] = categoryDict;
                                    }
                                }
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "DOSIER DocumentEngine: Error al fusionar CustomThemeConfigJson de previsualización.");
                    }
                }

                extraImageVars["theme"] = baseThemeDict;

                if (request.ExtraVariables != null)
                {
                    foreach (var kv in request.ExtraVariables)
                    {
                        extraImageVars[kv.Key] = kv.Value;
                    }
                }

                // CARGA DE PORTADA DESACOPLADA (Schema-driven desde Tema Global o Plantilla con Fallback Histórico)
                string? coverBase64 = null;
                bool isCoverConfigured = false;

                if (baseThemeDict.TryGetValue("brand", out var brandObj) && brandObj != null)
                {
                    try
                    {
                        string? rawVal = null;
                        if (brandObj is JsonElement brandEl && brandEl.ValueKind == JsonValueKind.Object)
                        {
                            if (brandEl.TryGetProperty("coverImage", out var cEl) || brandEl.TryGetProperty("cover_image", out cEl))
                            {
                                isCoverConfigured = true;
                                if (cEl.ValueKind == JsonValueKind.String) rawVal = cEl.GetString();
                            }
                        }
                        else if (brandObj is Dictionary<string, object> brandDict)
                        {
                            if (brandDict.TryGetValue("coverImage", out var cVal) || brandDict.TryGetValue("cover_image", out cVal))
                            {
                                isCoverConfigured = true;
                                rawVal = cVal?.ToString();
                            }
                        }

                        if (!string.IsNullOrEmpty(rawVal))
                        {
                            coverBase64 = rawVal.Contains(",") ? rawVal.Split(',')[1] : rawVal;
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "Error decodificando coverImage del tema para la plantilla [{Code}].", template.Code);
                    }
                }

                // Cargar fallback de disco SOLO SI la portada no ha sido configurada en el tema
                if (string.IsNullOrEmpty(coverBase64) && !isCoverConfigured)
                {
                    var possibleCoverNames = new[]
                    {
                        $"portada_{template.Code.ToLower()}",
                        $"portada_{template.Category.ToString().ToLower()}"
                    }.Where(n => n != null).Cast<string>();

                    foreach (var coverName in possibleCoverNames)
                    {
                        var tempCover = await _imageLoader.LoadAsBase64Async(coverName);
                        if (tempCover != null)
                        {
                            coverBase64 = tempCover;
                            break;
                        }
                    }
                }

                if (coverBase64 != null)
                {
                    extraImageVars["portada_base64"] = coverBase64;
                }

                var logoHeaderBase64 = await _imageLoader.LoadAsBase64Async("ISTPET-ORIGINAL.png");
                if (logoHeaderBase64 != null)
                {
                    extraImageVars["logo_header_base64"] = logoHeaderBase64;
                }

                var logoBase64 = await _imageLoader.LoadAsBase64Async("logo_istpet_negro.png");
                if (logoBase64 != null)
                {
                    extraImageVars["logo_base64"] = logoBase64;
                }

                // 4.1 Enriquecimiento Curricular Integral para PEA_OFICIAL (Failsafe institucional ante snapshots incompletos)
                if (string.Equals(template.Code, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase))
                {
                    try
                    {
                        var rawText = renderData is System.Text.Json.JsonElement je 
                            ? je.GetRawText() 
                            : System.Text.Json.JsonSerializer.Serialize(renderData);
                        
                        var dataDict = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object?>>(rawText) 
                            ?? new Dictionary<string, object?>();

                        bool NeedsField(string key)
                        {
                            if (!dataDict.TryGetValue(key, out var val) || val == null) return true;
                            var str = val.ToString()?.Trim();
                            return string.IsNullOrWhiteSpace(str) || str == "---" || str == "--" || str == "-" || str == "...";
                        }

                        bool NeedsList(string key)
                        {
                            if (!dataDict.TryGetValue(key, out var val) || val == null) return true;
                            if (val is System.Text.Json.JsonElement jeList && jeList.ValueKind == System.Text.Json.JsonValueKind.Array)
                                return jeList.GetArrayLength() == 0;
                            if (val is System.Collections.ICollection col)
                                return col.Count == 0;
                            return false;
                        }

                        dosier_domain.Curriculum.Entities.DocPea? pea = null;
                        if (targetUuids.Count > 0)
                        {
                            pea = await _db.DocPeas
                                .FirstOrDefaultAsync(p => targetUuids.Contains(p.Uuid) && p.Activo, cancellationToken);

                            if (pea == null)
                            {
                                var inst = await _db.DocumentInstances.FirstOrDefaultAsync(i => targetUuids.Contains(i.Uuid), cancellationToken);
                                if (inst != null && !string.IsNullOrEmpty(inst.EntityUuid))
                                {
                                    pea = await _db.DocPeas
                                        .FirstOrDefaultAsync(p => p.Uuid == inst.EntityUuid && p.Activo, cancellationToken);
                                }
                            }
                        }

                        if (pea != null)
                        {
                            var peaContenido = pea.ObtenerContenidoEstructurado();
                            var carrera = await _db.Carreras.AsNoTracking().FirstOrDefaultAsync(c => c.IdCarrera == pea.IdCarrera, cancellationToken);
                            var asignatura = await _db.Asignaturas.AsNoTracking().FirstOrDefaultAsync(a => a.IdAsignatura == pea.IdAsignatura, cancellationToken);
                            var docente = !string.IsNullOrEmpty(pea.IdDocenteElaborador)
                                ? await _db.Profesores.AsNoTracking().FirstOrDefaultAsync(p => p.IdProfesor == pea.IdDocenteElaborador, cancellationToken)
                                : null;

                            var docenteNombre = docente != null ? $"{docente.Nombres} {docente.Apellidos}".Trim() : "";
                            var materiaNombre = asignatura?.Asignatura1 ?? "Asignatura ISTPET";
                            var carreraNombre = carrera?.Carrera1 ?? "Carrera ISTPET";

                            var periodoNombre = await _periodoResolver.GetNombrePeriodoAsync(pea.IdPeriodo, cancellationToken)
                                ?? (pea.IdPeriodo ?? "");

                            void Put(string k, object? v)
                            {
                                if (v != null)
                                {
                                    dataDict[k] = v;
                                    var pascal = char.ToUpper(k[0]) + k.Substring(1);
                                    var snake = Regex.Replace(k, @"([A-Z])", "_$1").ToLower().TrimStart('_');
                                    dataDict[pascal] = v;
                                    dataDict[snake] = v;
                                }
                            }

                            if (NeedsField("NombreAsignatura")) Put("NombreAsignatura", materiaNombre);
                            if (NeedsField("titulo")) Put("titulo", materiaNombre);
                            if (NeedsField("Carrera")) Put("Carrera", carreraNombre);
                            if (NeedsField("Periodo")) Put("Periodo", periodoNombre);
                            if (NeedsField("CodigoAsignatura")) Put("CodigoAsignatura", asignatura?.Codigo ?? "");
                            if (NeedsField("Modalidad")) Put("Modalidad", pea.Modalidad);
                            if (NeedsField("Nivel")) Put("Nivel", pea.SemestreNivel);
                            if (NeedsField("UnidadOrganizacion")) Put("UnidadOrganizacion", dosier_infrastructure.Academico.AcademicContextResolver.NormalizarUnidadOrganizacion(pea.UnidadOrganizacion));
                            if (NeedsField("DocenteElaborador")) Put("DocenteElaborador", docenteNombre);
                            int SafeToInt(object? val)
                            {
                                if (val == null) return 0;
                                if (val is int i) return i;
                                if (val is long l) return (int)l;
                                if (val is System.Text.Json.JsonElement je)
                                {
                                    if (je.ValueKind == System.Text.Json.JsonValueKind.Number && je.TryGetInt32(out var num)) return num;
                                    if (je.ValueKind == System.Text.Json.JsonValueKind.String && int.TryParse(je.GetString(), out var strNum)) return strNum;
                                    return 0;
                                }
                                if (int.TryParse(val.ToString(), out var parsed)) return parsed;
                                return 0;
                            }

                            decimal SafeToDecimal(object? val)
                            {
                                if (val == null) return 0m;
                                if (val is decimal dec) return dec;
                                if (val is double d) return (decimal)d;
                                if (val is float f) return (decimal)f;
                                if (val is int i) return i;
                                if (val is System.Text.Json.JsonElement je)
                                {
                                    if (je.ValueKind == System.Text.Json.JsonValueKind.Number && je.TryGetDecimal(out var num)) return num;
                                    if (je.ValueKind == System.Text.Json.JsonValueKind.String && decimal.TryParse(je.GetString(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var strNum)) return strNum;
                                    return 0m;
                                }
                                if (decimal.TryParse(val.ToString(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var parsed)) return parsed;
                                return 0m;
                            }

                            if (NeedsField("TotalHorasAsignatura") || SafeToInt(dataDict.GetValueOrDefault("TotalHorasAsignatura")) == 0)
                                Put("TotalHorasAsignatura", pea.TotalHorasAsignatura);
                            if (NeedsField("Creditos") || SafeToDecimal(dataDict.GetValueOrDefault("Creditos")) == 0m)
                                Put("Creditos", pea.Creditos);
                            if (NeedsField("HorasContactoDocente") || SafeToInt(dataDict.GetValueOrDefault("HorasContactoDocente")) == 0)
                                Put("HorasContactoDocente", pea.HorasContactoDocente);
                            if (NeedsField("HorasPracticoExperimental") || SafeToInt(dataDict.GetValueOrDefault("HorasPracticoExperimental")) == 0)
                                Put("HorasPracticoExperimental", pea.HorasPracticoExperimental);
                            if (NeedsField("HorasAutonomo") || SafeToInt(dataDict.GetValueOrDefault("HorasAutonomo")) == 0)
                                Put("HorasAutonomo", pea.HorasAutonomo);

                            if (NeedsField("ObjetivoAsignatura")) Put("ObjetivoAsignatura", pea.ObjetivoAsignatura);
                            if (NeedsField("MetodologiaEnsenanza")) Put("MetodologiaEnsenanza", pea.MetodologiaEnsenanza);
                            if (NeedsField("RecursosDidacticos")) Put("RecursosDidacticos", pea.RecursosDidacticos);
                            if (NeedsField("EvaluacionAprendizaje")) Put("EvaluacionAprendizaje", pea.EvaluacionAprendizaje);

                            // d) Resultado de Aprendizaje de Carrera (Perfil de Egreso)
                            var rdaCarreraEntity = peaContenido.ResultadosAprendizaje
                                .FirstOrDefault(r => string.Equals(r.TipoRda, "Carrera", StringComparison.OrdinalIgnoreCase) || r.CodigoRda == "RDA-EGRESO");

                            if (NeedsField("RdaCarrera") && rdaCarreraEntity != null && !string.IsNullOrWhiteSpace(rdaCarreraEntity.Descripcion))
                            {
                                string cDesc = rdaCarreraEntity.Descripcion.Trim();
                                if (!cDesc.StartsWith("<p", StringComparison.OrdinalIgnoreCase) &&
                                    !cDesc.StartsWith("<div", StringComparison.OrdinalIgnoreCase) &&
                                    !cDesc.StartsWith("<ul", StringComparison.OrdinalIgnoreCase))
                                {
                                    var lines = cDesc.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                                    cDesc = string.Join("", lines.Select(l => $"<p>{l.Trim()}</p>"));
                                }
                                Put("RdaCarrera", cDesc);
                                dataDict["rda_carrera"] = cDesc;
                            }

                            // e) Resultados de Aprendizaje de la Asignatura (HTML String)
                            // En PEA_OFICIAL.html se renderiza con {{{default ResultadosAprendizaje (default rda_asignatura "---")}}}
                            // Por lo tanto, DEBE ser una cadena HTML con formato <p><strong>RDA:</strong> ...</p>, JAMÁS una List<object>.
                            string FormatSubjectRdas(IEnumerable<dosier_domain.Curriculum.Entities.DocPeaResultadoAprendizaje> list)
                            {
                                var filtered = list
                                    .Where(r => !string.Equals(r.TipoRda, "Carrera", StringComparison.OrdinalIgnoreCase) && r.CodigoRda != "RDA-EGRESO")
                                    .OrderBy(r => r.Orden)
                                    .ToList();

                                if (!filtered.Any()) return "";
                                return string.Join("", filtered.Select(r =>
                                {
                                    var cleanDesc = System.Text.RegularExpressions.Regex.Replace(
                                        r.Descripcion ?? "",
                                        @"^(?i)\s*(?:<strong\b[^>]*>|<b\b[^>]*>)?\s*rda\s*\d+\s*:?\s*(?:<\/strong>|<\/b>)?\s*",
                                        "").Trim();
                                    return $"<p>{cleanDesc}</p>";
                                }));
                            }

                            bool rdaAsigNeedsEnrich = NeedsField("ResultadosAprendizaje");
                            if (!rdaAsigNeedsEnrich && dataDict.TryGetValue("ResultadosAprendizaje", out var existingRda))
                            {
                                if (existingRda == null) rdaAsigNeedsEnrich = true;
                                else if (existingRda is System.Collections.IEnumerable enumerable && !(existingRda is string))
                                {
                                    var itemsList = new List<string>();
                                    foreach (var item in enumerable)
                                    {
                                        if (item == null) continue;
                                        string desc = "";
                                        if (item is IDictionary<string, object?> dict)
                                        {
                                            object? codeVal = null, descVal = null, tipoVal = null;
                                            dict.TryGetValue("CodigoRda", out codeVal);
                                            if (codeVal == null) dict.TryGetValue("codigo_rda", out codeVal);
                                            var code = codeVal?.ToString() ?? "";

                                            dict.TryGetValue("Descripcion", out descVal);
                                            if (descVal == null) dict.TryGetValue("descripcion", out descVal);
                                            desc = descVal?.ToString() ?? "";

                                            dict.TryGetValue("TipoRda", out tipoVal);
                                            if (tipoVal == null) dict.TryGetValue("tipo_rda", out tipoVal);
                                            var tipo = tipoVal?.ToString();
                                            if (string.Equals(tipo, "Carrera", StringComparison.OrdinalIgnoreCase) || code == "RDA-EGRESO") continue;
                                        }
                                        else
                                        {
                                            desc = item.ToString() ?? "";
                                        }

                                        var cleanDesc = System.Text.RegularExpressions.Regex.Replace(
                                            desc,
                                            @"^(?i)\s*(?:<strong\b[^>]*>|<b\b[^>]*>)?\s*rda\s*\d+\s*:?\s*(?:<\/strong>|<\/b>)?\s*",
                                            "").Trim();

                                        if (!string.IsNullOrWhiteSpace(cleanDesc))
                                        {
                                            itemsList.Add($"<p>{cleanDesc}</p>");
                                        }
                                    }
                                    if (itemsList.Any())
                                    {
                                        var htmlStr = string.Join("", itemsList);
                                        Put("ResultadosAprendizaje", htmlStr);
                                        dataDict["rda_asignatura"] = htmlStr;
                                        dataDict["resultados_aprendizaje"] = htmlStr;
                                    }
                                    else
                                    {
                                        rdaAsigNeedsEnrich = true;
                                    }
                                }
                                else if (existingRda is string strVal && strVal.Trim().StartsWith("[{"))
                                {
                                    rdaAsigNeedsEnrich = true;
                                }
                            }

                            if (rdaAsigNeedsEnrich && peaContenido.ResultadosAprendizaje.Count > 0)
                            {
                                var formatted = FormatSubjectRdas(peaContenido.ResultadosAprendizaje);
                                if (!string.IsNullOrWhiteSpace(formatted))
                                {
                                    Put("ResultadosAprendizaje", formatted);
                                    dataDict["rda_asignatura"] = formatted;
                                    dataDict["resultados_aprendizaje"] = formatted;
                                }
                            }

                            if (NeedsList("Unidades") && peaContenido.Unidades.Count > 0)
                            {
                                dataDict["Unidades"] = peaContenido.Unidades.OrderBy(u => u.Orden).Select(u => new
                                {
                                    NumeroUnidad = u.NumeroUnidad,
                                    NombreUnidad = u.NombreUnidad,
                                    TotalHorasUnidad = u.TotalHorasUnidad,
                                    HorasDocencia = u.HorasDocencia,
                                    HorasPracticoExp = u.HorasPracticoExp,
                                    HorasAutonomo = u.HorasAutonomo,
                                    Temas = u.Temas.OrderBy(t => t.Orden).Select(t => new
                                    {
                                        NumeroTema = t.NumeroTema,
                                        TituloTema = t.TituloTema,
                                        DescripcionSubtemas = t.DescripcionSubtemas
                                    }).ToList()
                                }).ToList();
                            }

                            if (NeedsList("ActividadesPracticas") && peaContenido.ActividadesPracticas.Count > 0)
                            {
                                dataDict["ActividadesPracticas"] = peaContenido.ActividadesPracticas.OrderBy(p => p.Orden).Select(p => new
                                {
                                    Unidad = !string.IsNullOrWhiteSpace(p.UnidadesReferencia) ? p.UnidadesReferencia : $"Unidad {p.NumeroPractica}",
                                    UnidadesReferencia = p.UnidadesReferencia,
                                    NumeroPractica = p.NumeroPractica,
                                    NombrePractica = p.NombrePractica,
                                    Caracterizacion = p.Caracterizacion,
                                    DuracionHoras = p.DuracionHoras
                                }).ToList();
                            }

                            if (NeedsList("Bibliografias") && peaContenido.Bibliografias.Count > 0)
                            {
                                dataDict["Bibliografias"] = peaContenido.Bibliografias.OrderBy(b => b.Orden).Select(b => new
                                {
                                    TipoBibliografia = b.TipoBibliografia,
                                    Autor = b.Autor,
                                    Anio = b.Anio,
                                    TituloLibro = b.TituloLibro,
                                    EditorialCiudad = b.EditorialCiudad,
                                    CitaCompletaApa = b.CitaCompletaApa
                                }).ToList();
                            }

                            if (NeedsList("Prerrequisitos") && peaContenido.Prerrequisitos.Count > 0)
                            {
                                dataDict["Prerrequisitos"] = peaContenido.Prerrequisitos.OrderBy(p => p.Orden).Select(p => new
                                {
                                    NombreAsignatura = p.NombreAsignatura,
                                    Observacion = p.Observacion
                                }).ToList();
                            }

                            if (NeedsList("Evaluaciones") && peaContenido.Evaluaciones.Count > 0)
                            {
                                dataDict["Evaluaciones"] = peaContenido.Evaluaciones.OrderBy(e => e.Orden).Select(e => new
                                {
                                    Denominacion = e.Denominacion,
                                    TipoEvaluacion = e.TipoEvaluacion,
                                    CalificacionMaxima = e.CalificacionMaxima
                                }).ToList();
                            }

                            if (pea.FechaElaborado.HasValue)
                            {
                                dataDict["FechaElaborado"] = pea.FechaElaborado.Value.ToString("dd/MM/yyyy");
                                dataDict["fecha_elaborado"] = pea.FechaElaborado.Value.ToString("dd/MM/yyyy");
                            }
                            if (pea.FechaRevisadoCoord.HasValue)
                            {
                                dataDict["FechaRevisadoCarrera"] = pea.FechaRevisadoCoord.Value.ToString("dd/MM/yyyy");
                                dataDict["fecha_revisado_carrera"] = pea.FechaRevisadoCoord.Value.ToString("dd/MM/yyyy");
                            }
                            if (pea.FechaRevisadoAcad.HasValue)
                            {
                                dataDict["FechaRevisadoAcademico"] = pea.FechaRevisadoAcad.Value.ToString("dd/MM/yyyy");
                                dataDict["fecha_revisado_academico"] = pea.FechaRevisadoAcad.Value.ToString("dd/MM/yyyy");
                            }
                            if (pea.FechaAprobado.HasValue)
                            {
                                dataDict["FechaAprobado"] = pea.FechaAprobado.Value.ToString("dd/MM/yyyy");
                                dataDict["fecha_aprobado"] = pea.FechaAprobado.Value.ToString("dd/MM/yyyy");
                            }

                            if (!string.IsNullOrEmpty(pea.FirmaElaboradoDocente))
                            {
                                dataDict["FirmaElaboradoDocente"] = pea.FirmaElaboradoDocente;
                                dataDict["firma_elaborado_docente"] = pea.FirmaElaboradoDocente;
                                dataDict["firma_docente_base64"] = @"<div style=""height: 85px; width: 100%;""></div>";
                            }
                            if (!string.IsNullOrEmpty(pea.FirmaRevisadoCoord))
                            {
                                dataDict["FirmaRevisadoCoord"] = pea.FirmaRevisadoCoord;
                                dataDict["firma_revisado_coord"] = pea.FirmaRevisadoCoord;
                                dataDict["firma_coordinador_carrera_base64"] = @"<div style=""height: 85px; width: 100%;""></div>";
                            }
                            if (!string.IsNullOrEmpty(pea.FirmaRevisadoAcad))
                            {
                                dataDict["FirmaRevisadoAcad"] = pea.FirmaRevisadoAcad;
                                dataDict["firma_revisado_acad"] = pea.FirmaRevisadoAcad;
                                dataDict["firma_coordinador_academico_base64"] = @"<div style=""height: 85px; width: 100%;""></div>";
                            }
                            if (!string.IsNullOrEmpty(pea.FirmaAprobadoVicerrector))
                            {
                                dataDict["FirmaAprobadoVicerrector"] = pea.FirmaAprobadoVicerrector;
                                dataDict["firma_aprobado_vicerrector"] = pea.FirmaAprobadoVicerrector;
                                dataDict["firma_vicerrector_base64"] = @"<div style=""height: 85px; width: 100%;""></div>";
                            }
                        }

                        renderData = dataDict;
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "DOSIER DocumentEngine: Error al enriquecer datos de PEA_OFICIAL");
                    }
                }

                // 5. Inyectar datos + imágenes con Handlebars
                var renderedHtml = await _handlebarsEngine.RenderAsync(htmlToRender ?? string.Empty, renderData ?? new object(), extraImageVars.Count > 0 ? extraImageVars : null, request.IsBlindMode);
                
                // 5. Optimizar HTML (Inyectar estilos base y sanitizar imágenes)
                var optimizedHtml = ProcessAndOptimizeHtml(renderedHtml);

                // 6. Inyectar Cumplimiento Legal (Header/Footer, QR, Traceability)
                var finalHtml = _complianceInjector.InjectLegalFooter(optimizedHtml, template, traceabilityCode, request.IsBlindMode);

                var verificationBaseUrl = _appUrlService.GetFrontendUrl();

                // 7. Renderizado a PDF
                //    Carga de fondo de hojas (vertical y horizontal) desacoplada (Schema-driven desde Tema Global o Plantilla)
                ImageData? stationaryImage = null;
                ImageData? stationaryLandscapeImage = null;
                bool isExplicitlyConfigured = false;
                bool isLandscapeExplicitlyConfigured = false;

                if (baseThemeDict.TryGetValue("brand", out var bgBrandObj) && bgBrandObj != null)
                {
                    (stationaryImage, isExplicitlyConfigured) = ExtractThemeImageData(
                        bgBrandObj, "backgroundImage", "background_image", template.Code);

                    (stationaryLandscapeImage, isLandscapeExplicitlyConfigured) = ExtractThemeImageData(
                        bgBrandObj, "landscapeBackgroundImage", "landscape_background_image", template.Code);
                }

                // Cargar fallback de disco SOLO SI la propiedad no ha sido configurada en el esquema del tema
                if (stationaryImage == null && !isExplicitlyConfigured)
                {
                    var possibleBackgroundNames = new[]
                    {
                        $"fondo_{template.Code.ToLower()}",
                        $"fondo_hojas_{template.Code.ToLower()}",
                        $"fondo_hojas_{template.Category.ToString().ToLower()}"
                    }.Where(n => n != null).Cast<string>();

                    foreach (var bgName in possibleBackgroundNames)
                    {
                        var img = await _imageLoader.LoadAsImageDataAsync(bgName);
                        if (img != null)
                        {
                            stationaryImage = img;
                            break;
                        }
                    }
                }

                if (stationaryLandscapeImage == null && !isLandscapeExplicitlyConfigured)
                {
                    var possibleLandscapeNames = new[]
                    {
                        $"fondo_{template.Code.ToLower()}_horizontal",
                        $"fondo_hojas_{template.Code.ToLower()}_horizontal",
                        $"fondo_hojas_{template.Category.ToString().ToLower()}_horizontal"
                    };

                    foreach (var bgName in possibleLandscapeNames)
                    {
                        var img = await _imageLoader.LoadAsImageDataAsync(bgName);
                        if (img != null)
                        {
                            stationaryLandscapeImage = img;
                            break;
                        }
                    }
                }

                // Renderizar el CSS asociado a través de Scriban para admitir variables dinámicas (ej: {{portada_base64}})
                string? renderedCss = null;
                if (!string.IsNullOrEmpty(cssToUse))
                {
                    renderedCss = await _handlebarsEngine.RenderAsync(
                        cssToUse,
                        renderData ?? new object(),
                        extraImageVars.Count > 0 ? extraImageVars : null,
                        request.IsBlindMode
                    );
                }

                var resolvedFileName = ResolveFilename(template.FilenamePattern, template.Code, template.Version, renderData);
                var resolvedTitle = ResolveDocumentTitle(template.FilenamePattern, template.Code, renderData);

                var pdfBytes = await _pdfRenderer.RenderWithMetadataAsync(finalHtml, new DocumentRenderingMetadata
                {
                    TemplateCode = template.Code,
                    DocumentTitle = resolvedTitle,
                    TraceabilityCode = traceabilityCode,
                    IsDraft = request.IsDraftMode,
                    StationaryImageData = stationaryImage,
                    StationaryLandscapeImageData = stationaryLandscapeImage,
                    VerificationBaseUrl = verificationBaseUrl,
                    IsBlindMode = request.IsBlindMode
                }, renderedCss);

                // 6. Sello de Integridad (SHA-256)
                var fileHash = CalculateHash(pdfBytes);

                // 7. Auditoría Forense (Resiliencia CACES 2026)
                var fileName = resolvedFileName;
                try 
                {
                    string? snapshot = null;
                    bool requiresSnapshot = template.Category is DocumentCategory.Protocolo 
                                            or DocumentCategory.ActaAprobacion;

                    if (renderData != null)
                    {
                        snapshot = System.Text.Json.JsonSerializer.Serialize(renderData);
                    }
                    else if (requiresSnapshot)
                    {
                        _logger.LogWarning("DOSIER Forensic: Se intenta generar [{Code}] sin datos de origen. El snapshot será nulo, comprometiendo la resiliencia.", template.Code);
                    }

                    var auditEntry = DocumentAuditEntry.Create(
                        traceabilityCode, template.Code, template.Version, template.Category,
                        request.RequestedBy ?? "sistema", request.IsBlindMode, fileName,
                        request.ProjectUuid, request.EntityUuid, fileHash, snapshot);

                    await _auditRepository.RegisterEmissionAsync(auditEntry, cancellationToken);
                    
                    if (snapshot != null)
                    {
                        _logger.LogInformation("DOSIER Forensic: Snapshot inyectado para [{Code}]. Integridad vinculada a Hash {Hash}.", template.Code, fileHash);
                    }
                }
                catch (Exception ex) { _logger.LogError(ex, "DOSIER DocumentEngine: Error crítico en el log de auditoría forense."); }

                return new DocumentResult
                {
                    PdfBytes = pdfBytes,
                    FileName = fileName,
                    TraceabilityCode = traceabilityCode,
                    TemplateVersion = template.Version,
                    WasBlindMode = request.IsBlindMode,
                    FileHash = fileHash
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DOSIER DocumentEngine FAILURE.");
                throw;
            }
        }

        public async Task<byte[]> MergeDocumentsAsync(
            IEnumerable<byte[]> pdfDocuments,
            CancellationToken cancellationToken = default)
        {
            return await _mergerService.MergeAsync(pdfDocuments);
        }

        public async Task<IEnumerable<DocumentTemplate>> GetAvailableTemplatesAsync(
            CancellationToken cancellationToken = default)
        {
            return await _templateRepository.GetAllActiveAsync(cancellationToken);
        }

        public async Task ResetTemplateToDefaultAsync(
            string templateCode, string updatedBy,
            CancellationToken cancellationToken = default)
        {
            var template = await _templateRepository.FindByCodeAsync(templateCode, cancellationToken)
                ?? throw new KeyNotFoundException($"Plantilla '{templateCode}' no encontrada.");

            // Al restablecer a fábrica, se limpian las columnas de Override en la BD,
            // de modo que el motor vuelve a leer directamente los archivos físicos en disco.
            template.UpdateHtmlContentOnly(string.Empty);
            template.UpdateCustomCssOnly(null);

            await _templateRepository.SaveAsync(template, cancellationToken);
            _logger.LogInformation("DOSIER DocumentEngine: Plantilla [{Code}] restablecida a la versión por defecto de fábrica por [{User}].", templateCode, updatedBy);
        }

        public async Task UpdateTemplateAsync(
            string templateCode, string newHtmlContent,
            string? customCss, string? collaborativeFieldsJson, string? themeConfigJson, string updatedBy,
            CancellationToken cancellationToken = default)
        {
            var template = await _templateRepository.FindByCodeAsync(templateCode, cancellationToken)
                ?? throw new KeyNotFoundException($"Plantilla '{templateCode}' no encontrada.");

            template.UpdateContent(newHtmlContent, customCss, collaborativeFieldsJson, updatedBy);
            template.UpdateThemeConfig(themeConfigJson, updatedBy);
            await _templateRepository.SaveAsync(template, cancellationToken);

            // Sincronización bidireccional en disco para mantener 100% de paridad con los archivos en caliente (.html/.css)
            await _templateFileLoader.SaveAsync(templateCode, newHtmlContent, customCss);

            _logger.LogInformation(
                "DOSIER DocumentEngine: Plantilla [{Code}] actualizada a v{Version} por [{User}] (BD + Disco).",
                templateCode, template.Version, updatedBy);
        }

        public async Task UpdateSignatureConfigAsync(
            string templateCode, bool requiresSignature,
            string signatureType, string updatedBy,
            CancellationToken cancellationToken = default)
        {
            var template = await _templateRepository.FindByCodeAsync(templateCode, cancellationToken)
                ?? throw new KeyNotFoundException($"Plantilla '{templateCode}' no encontrada.");

            template.UpdateSignatureConfig(requiresSignature, signatureType, updatedBy);
            await _templateRepository.SaveAsync(template, cancellationToken);

            _logger.LogInformation(
                "DOSIER DocumentEngine: Configuración de firma de plantilla [{Code}] actualizada por [{User}]: RequiresSignature={RequiresSignature}, Type={Type}.",
                templateCode, updatedBy, requiresSignature, signatureType);
        }

        public async Task UpdateFilenamePatternAsync(
            string templateCode, string? filenamePattern, string updatedBy,
            CancellationToken cancellationToken = default)
        {
            var template = await _templateRepository.FindByCodeAsync(templateCode, cancellationToken)
                ?? throw new KeyNotFoundException($"Plantilla '{templateCode}' no encontrada.");

            template.UpdateFilenamePattern(filenamePattern, updatedBy);
            await _templateRepository.SaveAsync(template, cancellationToken);

            _logger.LogInformation(
                "DOSIER DocumentEngine: Patrón de nomenclatura de plantilla [{Code}] actualizado por [{User}]: Pattern={Pattern}.",
                templateCode, updatedBy, filenamePattern);
        }

        public static string ResolveDocumentTitle(
            string? pattern, string templateCode, object? renderData, string? defaultTitle = null)
        {
            var fileName = ResolveFilename(pattern, templateCode, 1, renderData, defaultTitle);
            if (fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
            {
                fileName = fileName[..^4];
            }
            return fileName.Replace("_", " ").Trim();
        }

        public static string ResolveFilename(
            string? pattern, string templateCode, int version, object? renderData, string? defaultTitle = null)
        {
            var templatePattern = !string.IsNullOrWhiteSpace(pattern)
                ? pattern.Trim()
                : "{code}_{carrera}_{asignatura}_{periodo}";

            var dict = ExtractDataDictionary(renderData);

            static string ExtractString(object? val)
            {
                if (val == null) return string.Empty;
                if (val is string s) return s.Trim();
                if (val is JsonElement je)
                {
                    if (je.ValueKind == JsonValueKind.String)
                        return je.GetString()?.Trim() ?? string.Empty;
                    if (je.ValueKind == JsonValueKind.Number)
                        return je.ToString();
                    if (je.ValueKind == JsonValueKind.Object)
                    {
                        foreach (var sub in new[] { "nombre", "Nombre", "name", "Name", "titulo", "Titulo", "descripcion", "Descripcion", "code", "codigo" })
                        {
                            if (je.TryGetProperty(sub, out var sp) && sp.ValueKind == JsonValueKind.String)
                            {
                                var text = sp.GetString()?.Trim();
                                if (!string.IsNullOrWhiteSpace(text)) return text;
                            }
                        }
                    }
                }
                var raw = val.ToString()?.Trim();
                return raw ?? string.Empty;
            }

            string GetVal(params string[] keys)
            {
                if (dict == null) return string.Empty;
                foreach (var k in keys)
                {
                    if (dict.TryGetValue(k, out var val) && val != null)
                    {
                        var str = ExtractString(val);
                        if (!string.IsNullOrWhiteSpace(str) && str != "---" && str != "--" && str != "-")
                        {
                            return str;
                        }
                    }
                }

                // Búsqueda en contenedores anidados del PEA ("peaData", "pea_data", "asignacion", "malla")
                foreach (var parentKey in new[] { "peaData", "pea_data", "asignacion", "malla" })
                {
                    if (dict.TryGetValue(parentKey, out var pVal) && pVal != null)
                    {
                        if (pVal is JsonElement je && je.ValueKind == JsonValueKind.Object)
                        {
                            foreach (var k in keys)
                            {
                                if (je.TryGetProperty(k, out var subProp))
                                {
                                    var str = ExtractString(subProp);
                                    if (!string.IsNullOrWhiteSpace(str) && str != "---" && str != "--" && str != "-")
                                        return str;
                                }
                            }
                        }
                    }
                }

                return string.Empty;
            }

            var codeVal = templateCode.Replace("_OFICIAL", "");
            var carreraVal = GetVal("carrera", "Carrera", "carrera_nombre", "nombre_carrera", "CarreraNombre", "NombreCarrera");
            var asignaturaVal = GetVal("asignatura", "Asignatura", "asignatura_nombre", "nombre_asignatura", "NombreAsignatura", "titulo", "Titulo", "title", "Title");
            if (string.IsNullOrWhiteSpace(asignaturaVal) && !string.IsNullOrWhiteSpace(defaultTitle))
            {
                asignaturaVal = defaultTitle;
            }
            var periodoVal = GetVal("periodo", "Periodo", "periodo_nombre", "periodo_academico", "PeriodoAcademico", "id_periodo", "IdPeriodo");
            var docenteVal = GetVal("docente", "Docente", "docente_nombre", "nombre_docente", "NombreDocente", "DocenteNombre", "profesor", "Profesor");
            var fechaVal = DateTime.Now.ToString("yyyyMMdd");
            var versionVal = $"v{version}";
            var institucionVal = "ISTPET";

            static string SanitizeToken(string raw)
            {
                if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
                var clean = Regex.Replace(raw, @"[\\/:*?""<>|]", "_");
                clean = Regex.Replace(clean, @"\s+", "_");
                clean = Regex.Replace(clean, @"_+", "_");
                return clean.Trim('_');
            }

            var result = templatePattern;
            result = Regex.Replace(result, @"\{code\}|\{codigo\}", SanitizeToken(codeVal), RegexOptions.IgnoreCase);
            result = Regex.Replace(result, @"\{carrera\}", SanitizeToken(carreraVal), RegexOptions.IgnoreCase);
            result = Regex.Replace(result, @"\{asignatura\}|\{materia\}", SanitizeToken(asignaturaVal), RegexOptions.IgnoreCase);
            result = Regex.Replace(result, @"\{periodo\}", SanitizeToken(periodoVal), RegexOptions.IgnoreCase);
            result = Regex.Replace(result, @"\{docente\}|\{profesor\}", SanitizeToken(docenteVal), RegexOptions.IgnoreCase);
            result = Regex.Replace(result, @"\{fecha\}", fechaVal, RegexOptions.IgnoreCase);
            result = Regex.Replace(result, @"\{version\}", versionVal, RegexOptions.IgnoreCase);
            result = Regex.Replace(result, @"\{institucion\}", institucionVal, RegexOptions.IgnoreCase);

            result = Regex.Replace(result, @"\{[^}]+\}", "");
            result = Regex.Replace(result, @"[\\/:*?""<>|]", "_");
            result = Regex.Replace(result, @"_+", "_");
            result = Regex.Replace(result, @"-+", "-");
            result = result.Trim('_', '-', ' ', '.');

            if (string.IsNullOrWhiteSpace(result))
            {
                result = $"DOSIER_{codeVal}_{DateTime.Now:yyyyMMdd}";
            }

            if (!result.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
            {
                result += ".pdf";
            }

            return result;
        }

        private static Dictionary<string, object?>? ExtractDataDictionary(object? renderData)
        {
            if (renderData == null) return null;
            if (renderData is Dictionary<string, object?> directDict) return directDict;

            try
            {
                if (renderData is string strJson)
                {
                    if (string.IsNullOrWhiteSpace(strJson) || strJson == "{}" || strJson == "null") return null;
                    return JsonSerializer.Deserialize<Dictionary<string, object?>>(strJson);
                }

                var rawJson = renderData is JsonElement je
                    ? je.GetRawText()
                    : JsonSerializer.Serialize(renderData);

                return JsonSerializer.Deserialize<Dictionary<string, object?>>(rawJson);
            }
            catch
            {
                return null;
            }
        }

        /// <summary>
        /// Sanitiza y optimiza el HTML antes del renderizado.
        /// - Fuerza a las imágenes a ser responsivas (max-width: 100%).
        /// - Detecta imágenes Base64 excesivamente grandes para alertar.
        /// </summary>
        private string ProcessAndOptimizeHtml(string html)
        {
            if (string.IsNullOrEmpty(html)) return html;

            // 1. Inyectar estilos globales de seguridad para el PDF
            string globalStyles = @"<style>
                img { max-width: 100% !important; height: auto !important; display: block; margin: 10px 0; }
                table { width: 100% !important; border-collapse: collapse; }
                tr { page-break-inside: avoid !important; break-inside: avoid !important; }
                thead { display: table-header-group; }
                tfoot { display: table-footer-group; }
                .header-primary, .header-sub, h1, h2, h3, h4, th, .pea-subhead {
                    page-break-after: avoid !important;
                    break-after: avoid !important;
                }
                .sub-block, .keep-together, .block-together, .pea-subblock {
                    page-break-inside: avoid !important;
                    break-inside: avoid !important;
                }
            </style>";

            // 2. Limitar tamaño de imágenes Base64 (Previene PDFs corruptos)
            // Si una imagen Base64 supera los 1MB (aprox 1.3M chars), lanzamos advertencia en log
            var matches = Regex.Matches(html, @"src=""data:image/[^;]+;base64,([^""]+)""");
            foreach (Match match in matches)
            {
                if (match.Groups[1].Length > 1500000) // ~1.1 MB
                {
                    _logger.LogWarning("DOSIER Builder: Se detectó una imagen pesada (>1MB). El rendimiento del PDF puede verse afectado.");
                }
            }

            return globalStyles + html;
        }

        /// <summary>
        /// Genera un código de trazabilidad legible para el instituto:
        /// Formato: DOSIER-{CATEGORIA}-{AÑO}-{GUID_CORTO}
        /// Ej: DOSIER-PROTO-2026-A1B2C3D4
        /// </summary>
        private static string GenerateTraceabilityCode(DocumentCategory category)
        {
            var categoryPrefix = category switch
            {
                DocumentCategory.Protocolo => "PROTO",
                DocumentCategory.ActaAprobacion => "ACTA",
                DocumentCategory.TerminosDeReferencia => "TDR",
                DocumentCategory.ProtocoloBioetico => "ETICO",
                DocumentCategory.ConsentimientoInformado => "LOPD",
                DocumentCategory.CesionDerechos => "SNDI",
                DocumentCategory.MatrizIndicadoresCaces => "CACES",
                DocumentCategory.ConvenioMarco => "CONV",
                DocumentCategory.ReporteDistributivoCruce => "DISTR",
                DocumentCategory.ReporteAnaliticas => "ANLT",
                DocumentCategory.PeaCurricular => "PEA",
                _ => "DOC"
            };

            var guid = Guid.NewGuid().ToString("N")[..8].ToUpper();
            return $"DOSIER-{categoryPrefix}-{DateTime.Now.Year}-{guid}";
        }

        private static string CalculateHash(byte[] content)
        {
            using var sha256 = SHA256.Create();
            var hash = sha256.ComputeHash(content);
            return Convert.ToHexString(hash).ToLower();
        }

        private (ImageData? Image, bool IsConfigured) ExtractThemeImageData(
            object brandObj,
            string camelKey,
            string snakeKey,
            string templateCode)
        {
            bool isConfigured = false;
            try
            {
                string? rawVal = null;
                if (brandObj is JsonElement brandEl && brandEl.ValueKind == JsonValueKind.Object)
                {
                    if (brandEl.TryGetProperty(camelKey, out var el) || brandEl.TryGetProperty(snakeKey, out el))
                    {
                        isConfigured = true;
                        if (el.ValueKind == JsonValueKind.String) rawVal = el.GetString();
                    }
                }
                else if (brandObj is Dictionary<string, object> brandDict)
                {
                    if (brandDict.TryGetValue(camelKey, out var val) || brandDict.TryGetValue(snakeKey, out val))
                    {
                        isConfigured = true;
                        rawVal = val?.ToString();
                    }
                }

                if (!string.IsNullOrWhiteSpace(rawVal))
                {
                    var base64Data = rawVal.Contains(',') ? rawVal.Split(',')[1] : rawVal;
                    var bytes = Convert.FromBase64String(base64Data);
                    return (ImageDataFactory.Create(bytes), isConfigured);
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error decodificando {Key} del tema para la plantilla [{Code}].", camelKey, templateCode);
            }

            return (null, isConfigured);
        }
    }
}
