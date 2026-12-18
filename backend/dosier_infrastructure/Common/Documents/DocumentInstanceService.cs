using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using System.Text.Json;
using Dosier.Infrastructure.Common.Storage;
using dosier_application.Curriculum.Interfaces;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Dosier.Infrastructure.Common.Documents
{
    public class DocumentInstanceService : IDocumentInstanceService
    {
        private readonly DosierContext _context;
        private readonly IFileStorageService _storageService;
        private readonly IServiceProvider _serviceProvider;

        public DocumentInstanceService(DosierContext context, IFileStorageService storageService, IServiceProvider serviceProvider)
        {
            _context = context;
            _storageService = storageService;
            _serviceProvider = serviceProvider;
        }

        public async Task<DocumentInstance> CreateAsync(string templateCode, string entityUuid, string createdBy, string? title = null, string entityType = "Proyecto", CancellationToken ct = default)
        {
            var normalizedCode = templateCode == "PRE_PEA" ? "PEA_OFICIAL" : templateCode;
            var template = await _context.DocumentTemplates
                .FirstOrDefaultAsync(t => (t.Code == normalizedCode || t.Code == templateCode) && t.IsActive, ct);

            if (template == null)
            {
                var seed = DocumentTemplateRegistry.GetByCode(normalizedCode);
                if (seed != null)
                {
                    _context.DocumentTemplates.Add(seed);
                    await _context.SaveChangesAsync(ct);
                    template = seed;
                }
                else
                {
                    throw new KeyNotFoundException($"La plantilla '{templateCode}' no existe o no está activa.");
                }
            }

            string? blocksJson = null;
            if (!string.IsNullOrEmpty(template.HtmlContent))
            {
                var match = System.Text.RegularExpressions.Regex.Match(template.HtmlContent, @"<!-- DOSIER_SECTIONS_JSON: (.*?) -->");
                if (match.Success && match.Groups.Count > 1)
                {
                    try
                    {
                        var base64 = match.Groups[1].Value;
                        var bytes = System.Convert.FromBase64String(base64);
                        blocksJson = System.Text.Encoding.UTF8.GetString(bytes);
                    }
                    catch { }
                }
            }

            var instance = DocumentInstance.Create(
                normalizedCode, 
                template.Version, 
                entityUuid, 
                createdBy, 
                title, 
                entityType, 
                templateConfigSnapshotJson: blocksJson);
            
            _context.DocumentInstances.Add(instance);
            await _context.SaveChangesAsync(ct);
            
            return instance;
        }

        public async Task<DocumentInstance?> GetByUuidAsync(string uuid, CancellationToken ct = default)
        {
            // 1. Buscar primero por UUID exacto de la instancia para respetar la versión requerida
            var instance = await _context.DocumentInstances
                .FirstOrDefaultAsync(i => i.Uuid == uuid, ct);

            // 2. Si no se encontró por UUID de instancia, resolver por EntityUuid (identificador de entidad o proyecto)
            if (instance == null)
            {
                instance = await ResolveEditableInstanceAsync(uuid, ct);
            }

            if (instance != null)
                await SyncFromProjectAsync(instance, ct);

            return instance;
        }

        /// <summary>
        /// Resuelve la instancia editable (Draft o Review) para un UUID dado.
        /// El UUID puede ser el de la instancia directamente, o el del proyecto (entityUuid).
        /// Prioridad: Draft > Review > Signed (fallback). Si solo existe Signed, crea un Draft nuevo.
        /// </summary>
        private async Task<DocumentInstance?> ResolveEditableInstanceAsync(string uuid, CancellationToken ct)
        {
            // 1. Buscar por UUID exacto de instancia
            var instance = await _context.DocumentInstances
                .FirstOrDefaultAsync(i => i.Uuid == uuid, ct);

            // 2. Si se encontró por UUID pero está sellada, intentar redirigir a su Draft más reciente
            if (instance != null && IsImmutable(instance))
            {
                var draft = await FindLatestEditableAsync(instance.EntityUuid, instance.TemplateCode, ct);
                if (draft != null)
                    instance = draft;
                // Si no hay Draft disponible, se retorna la sellada (el caller decide cómo manejarlo)
            }

            // 3. Fallback: el UUID puede corresponder al EntityUuid de la entidad (PEA u otro documento del lienzo)
            if (instance == null)
            {
                instance = await FindLatestEditableAsync(uuid, "PEA_OFICIAL", ct)
                        ?? await _context.DocumentInstances
                               .Where(i => i.EntityUuid == uuid)
                               .OrderByDescending(i => i.CreatedAt)
                               .FirstOrDefaultAsync(ct);
            }

            // 4. Auto-creación resiliente: si el PEA existe pero no tiene instancia, crearla en caliente
            if (instance == null)
            {
                var peaExists = await _context.Set<dosier_domain.Curriculum.Entities.DocPea>().AnyAsync(p => p.Uuid == uuid, ct);
                if (peaExists)
                    instance = await CreateAsync("PEA_OFICIAL", uuid, "sistema", "PEA Institucional Oficial", "PEA", ct);
            }

            return instance;
        }

        /// <summary>Devuelve true si el documento está en un estado que impide modificaciones de contenido.</summary>
        private static bool IsImmutable(DocumentInstance instance) =>
            instance.State == DocumentState.Signed || instance.State == DocumentState.Archived;

        /// <summary>Busca la instancia más reciente en estado editable (Draft o Review) para un EntityUuid y TemplateCode.</summary>
        private async Task<DocumentInstance?> FindLatestEditableAsync(string entityUuid, string templateCode, CancellationToken ct) =>
            await _context.DocumentInstances
                .Where(i => i.EntityUuid == entityUuid
                         && i.TemplateCode == templateCode
                         && (i.State == DocumentState.Draft || i.State == DocumentState.Review))
                .OrderByDescending(i => i.CreatedAt)
                .FirstOrDefaultAsync(ct);


        public async Task<IEnumerable<DocumentInstance>> GetByEntityAsync(string entityUuid, CancellationToken ct = default)
        {
            // 1. Documentos directamente vinculados al proyecto
            var directDocs = await _context.DocumentInstances
                .Where(i => i.EntityUuid == entityUuid)
                .OrderByDescending(i => i.CreatedAt)
                .ToListAsync(ct);

            foreach (var doc in directDocs)
            {
                await ValidateStorageIntegrityAsync(doc, ct);
            }

            return directDocs;
        }

        public async Task<IEnumerable<DocumentInstance>> GetAllAsync(int limit = 20, CancellationToken ct = default)
        {
            return await _context.DocumentInstances
                .OrderByDescending(i => i.CreatedAt)
                .Take(limit)
                .ToListAsync(ct);
        }

        public async Task<DocumentInstance> FinalizeAsync(string uuid, byte[] pdfContent, string fileName, string hash, string traceabilityCode, CancellationToken ct = default)
        {
            var instance = await _context.DocumentInstances
                .FirstOrDefaultAsync(i => i.Uuid == uuid, ct);

            if (instance == null)
                throw new KeyNotFoundException($"La instancia '{uuid}' no existe.");

            // 1. Guardar el archivo físico usando el servicio de almacenamiento
            var relativePath = await _storageService.SaveFileAsync(fileName, pdfContent);

            // 2. Finalizar la instancia en la base de datos
            instance.Finalize(relativePath, hash, traceabilityCode);
            
            await _context.SaveChangesAsync(ct);
            return instance;
        }

        private long GetFileSize(string? relativePath)
        {
            if (string.IsNullOrEmpty(relativePath)) return 0;
            try
            {
                var config = _serviceProvider.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>();
                var basePath = config["Storage:BasePath"] ?? Path.Combine(AppContext.BaseDirectory, "dosier_data");
                var fullPath = Path.Combine(basePath, relativePath);
                if (System.IO.File.Exists(fullPath))
                {
                    return new System.IO.FileInfo(fullPath).Length;
                }
            }
            catch {}
            return 0;
        }

        private string FormatFileSize(long bytes)
        {
            if (bytes <= 0) return "0 Bytes";
            string[] suffixes = { "Bytes", "KB", "MB", "GB" };
            int counter = 0;
            decimal number = bytes;
            while (Math.Round(number / 1024) >= 1)
            {
                number /= 1024;
                counter++;
            }
            return $"{number:n1} {suffixes[counter]}";
        }

        public async Task<IEnumerable<object>> GetObsoleteDocumentDiagnosisAsync(CancellationToken ct = default)
        {
            int retentionDays = 1825; // 5 años por defecto (CACES)
            var configParam = await _context.DocConfigsGenerales
                .FirstOrDefaultAsync(c => c.Clave == "DocumentMaintenance.RetentionDays", ct);

            if (configParam != null && int.TryParse(configParam.Valor, out var dbDays))
            {
                retentionDays = dbDays;
            }
            var retentionLimitDate = DateTime.UtcNow.AddDays(-retentionDays);

            var signedInstances = await _context.DocumentInstances
                .Where(i => i.State == DocumentState.Signed || i.State == DocumentState.Archived)
                .ToListAsync(ct);

            var projectUuids = signedInstances.Select(i => i.EntityUuid).Distinct().ToList();
            var projects = await _context.Set<dosier_domain.Curriculum.Entities.DocPea>()
                .Where(p => projectUuids.Contains(p.Uuid))
                .Select(p => new { p.Uuid, Titulo = $"PEA Asignatura #{p.IdAsignatura}" })
                .ToDictionaryAsync(p => p.Uuid, p => p.Titulo, ct);

            var diagnosis = new List<object>();

            var grouped = signedInstances
                .GroupBy(i => new { i.EntityUuid, i.TemplateCode })
                .Where(g => g.Count() > 1);

            foreach (var group in grouped)
            {
                var sorted = group.OrderByDescending(i => i.UpdatedAt).ToList();
                // El primero (índice 0) es la versión oficial activa.
                // El segundo (índice 1) es el respaldo caliente (política de retención).
                // Las versiones obsoletas candidatas a purga masiva son del índice 2 en adelante.
                // Para el listado de diagnóstico, mostramos todas las que no son la oficial activa (índice 1 en adelante)
                // e indicamos si son candidatas de seguridad o respaldo.
                var obsolete = sorted.Skip(1);

                foreach (var inst in obsolete)
                {
                    bool isPurged = inst.IsFilePurged;
                    long size = isPurged ? 0 : GetFileSize(inst.FinalPdfPath);
                    string projectTitle = projects.TryGetValue(inst.EntityUuid, out var title) ? title : "Proyecto Desconocido";

                    // Determinar si es la versión de respaldo caliente (v1 anterior)
                    var isBackupVersion = sorted.Count > 1 && sorted[1].Uuid == inst.Uuid;

                    // Determinar si está protegido por la política de retención del CACES (fecha reciente dentro de los 5 años)
                    bool isProtectedByRetention = inst.CreatedAt >= retentionLimitDate;

                    diagnosis.Add(new
                    {
                        uuid = inst.Uuid,
                        projectUuid = inst.EntityUuid,
                        projectTitle = projectTitle,
                        documentTitle = inst.Title ?? $"Documento {inst.TemplateCode}",
                        templateCode = inst.TemplateCode,
                        version = inst.TemplateVersion,
                        createdBy = inst.CreatedBy,
                        createdAt = inst.CreatedAt,
                        updatedAt = inst.UpdatedAt,
                        finalPdfPath = isPurged 
                            ? $"[PURGED] Purgado por {inst.PurgedBy} el {inst.PurgedAt:dd/MM/yyyy HH:mm:ss} (UTC)"
                            : inst.FinalPdfPath,
                        fileHash = inst.FileHash,
                        isFilePurged = isPurged,
                        fileSizeBytes = size,
                        fileSizeFormatted = isPurged ? "Liberado" : FormatFileSize(size),
                        traceabilityCode = inst.TraceabilityCode,
                        isBackupVersion = isBackupVersion, // Bandera para la UI
                        isProtectedByRetention = isProtectedByRetention // Indica si no califica para purga automática
                    });
                }
            }

            return diagnosis;
        }

        public async Task<bool> PurgeObsoleteFileByUuidAsync(string uuid, string purgedBy, CancellationToken ct = default)
        {
            var inst = await _context.DocumentInstances.FirstOrDefaultAsync(i => i.Uuid == uuid, ct);
            if (inst == null) return false;

            if (inst.State != DocumentState.Signed && inst.State != DocumentState.Archived)
            {
                throw new InvalidOperationException("Solo se pueden purgar archivos de instancias firmadas o archivadas.");
            }

            if (inst.IsFilePurged)
            {
                return true;
            }

            var siblings = await _context.DocumentInstances
                .Where(i => i.EntityUuid == inst.EntityUuid && i.TemplateCode == inst.TemplateCode)
                .ToListAsync(ct);

            var newest = siblings.OrderByDescending(i => i.UpdatedAt).First();
            if (newest.Uuid == inst.Uuid)
            {
                throw new InvalidOperationException("No se puede purgar la versión firmada oficial más reciente de un proyecto activo.");
            }

            // Eliminar físicamente el archivo del disco primero
            if (!string.IsNullOrEmpty(inst.FinalPdfPath))
            {
                try
                {
                    await _storageService.DeleteFileAsync(inst.FinalPdfPath);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[Garbage Collector] Advertencia al eliminar archivo físico: {ex.Message}");
                }
            }

            // Cambiar de forma estructurada el estado en base de datos
            inst.PurgeFile(purgedBy);
            await _context.SaveChangesAsync(ct);
            return true;
        }

        public async Task<int> PurgeAllObsoleteDocumentFilesAsync(string purgedBy, CancellationToken ct = default)
        {
            int retentionDays = 1825; // 5 años por defecto (CACES)
            var configParam = await _context.DocConfigsGenerales
                .FirstOrDefaultAsync(c => c.Clave == "DocumentMaintenance.RetentionDays", ct);

            if (configParam != null && int.TryParse(configParam.Valor, out var dbDays))
            {
                retentionDays = dbDays;
            }
            var retentionLimitDate = DateTime.UtcNow.AddDays(-retentionDays);

            // Filtrar directamente desde la base de datos solo aquellas instancias obsoletas creadas antes de la fecha límite de retención
            var signedInstances = await _context.DocumentInstances
                .Where(i => (i.State == DocumentState.Signed || i.State == DocumentState.Archived) && i.FinalPdfPath != null && !i.IsFilePurged && i.CreatedAt < retentionLimitDate)
                .ToListAsync(ct);

            var grouped = signedInstances
                .GroupBy(i => new { i.EntityUuid, i.TemplateCode })
                .Where(g => g.Count() > 2); // Exige más de 2 versiones para purgar masivamente (política N-1)

            int purgedCount = 0;

            foreach (var group in grouped)
            {
                var sorted = group.OrderByDescending(i => i.UpdatedAt).ToList();
                // Saltamos 2 versiones: la activa oficial (índice 0) y el respaldo caliente (índice 1).
                var obsoleteInstances = sorted.Skip(2);

                foreach (var inst in obsoleteInstances)
                {
                    if (!string.IsNullOrEmpty(inst.FinalPdfPath) && !inst.IsFilePurged)
                    {
                        try
                        {
                            await _storageService.DeleteFileAsync(inst.FinalPdfPath);
                            inst.PurgeFile(purgedBy);
                            purgedCount++;
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"[Garbage Collector] Error al purgar archivo {inst.FinalPdfPath}: {ex.Message}");
                        }
                    }
                }
            }

            if (purgedCount > 0)
            {
                await _context.SaveChangesAsync(ct);
            }

            return purgedCount;
        }

        private static readonly HashSet<string> VolatileFields = new(StringComparer.OrdinalIgnoreCase)
        {
            // PROTOCOLO_INVESTIGACION
            "Antecedentes", "DescripcionProyecto", "Justificacion", "ObjetivoGeneral", "ObjetivosEspecificos", 
            "MarcoTeorico", "Metodologia", "Evaluacion", "Bibliografia", "Investigadores", 
            "Cronograma", "ResultadosEsperados"
        };

        private static bool IsHtmlEmpty(string? html)
        {
            if (string.IsNullOrWhiteSpace(html)) return true;
            
            // Eliminar etiquetas HTML vacías y sus variantes comunes
            string normalized = html.Replace("<p></p>", "")
                                    .Replace("<p> </p>", "")
                                    .Replace("<p>&nbsp;</p>", "")
                                    .Replace("<br>", "")
                                    .Replace("<br/>", "")
                                    .Replace("<br />", "")
                                    .Trim();
            
            return string.IsNullOrEmpty(normalized);
        }

        public async Task<DocumentInstance> UpdateMetadataAsync(string uuid, string metadataJson, CancellationToken ct = default)
        {
            Console.WriteLine($"[DOSIER] [UpdateMetadataAsync] Iniciando para Uuid: {uuid}");

            // Sanitizar entrada para corregir valores corruptos "[object Object]"
            metadataJson = SanitizeObjectObjectValues(metadataJson);

            // Resolver instancia editable (Draft/Review), con auto-creación si aplica
            var instance = await ResolveEditableInstanceAsync(uuid, ct);

            if (instance == null)
            {
                Console.WriteLine($"[DOSIER] [UpdateMetadataAsync] ERROR: No se encontró instancia ni proyecto para '{uuid}'.");
                throw new KeyNotFoundException($"La instancia o proyecto '{uuid}' no existe.");
            }

            // Bloquear guardado si la instancia pertenece a un período académico anterior (solo lectura)
            var instancePeriodo = instance.IdPeriodo;
            if (string.IsNullOrWhiteSpace(instancePeriodo) && instance.IdExpediente.HasValue)
            {
                instancePeriodo = await _context.DocExpedientesCurriculares.AsNoTracking()
                    .Where(e => e.IdExpediente == instance.IdExpediente.Value)
                    .Select(e => e.IdPeriodo)
                    .FirstOrDefaultAsync(ct);
            }
            if (string.IsNullOrWhiteSpace(instancePeriodo) &&
                string.Equals(instance.TemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrWhiteSpace(instance.EntityUuid))
            {
                instancePeriodo = await _context.DocPeas.AsNoTracking()
                    .Where(p => p.Uuid == instance.EntityUuid && p.Activo)
                    .Select(p => p.IdPeriodo)
                    .FirstOrDefaultAsync(ct);
            }
            if (!string.IsNullOrWhiteSpace(instancePeriodo))
            {
                var periodoResolver = _serviceProvider.GetService<dosier_application.Academico.IPeriodoInstitucionalResolver>()
                    ?? new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
                        _context,
                        Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance);
                var periodoActivo = await periodoResolver.GetIdPeriodoActivoAsync(ct);
                if (!string.IsNullOrWhiteSpace(periodoActivo) &&
                    !string.Equals(instancePeriodo.Trim(), periodoActivo.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    Console.WriteLine($"[DOSIER] [UpdateMetadataAsync] Instancia '{instance.Uuid}' en período histórico '{instancePeriodo}'. Omitiendo guardado en modo solo lectura.");
                    return instance;
                }
            }

            // Para PEA_OFICIAL, validar estado normativo del PEA antes de mutar o clonar instancias
            if (instance.TemplateCode == "PEA_OFICIAL" && !string.IsNullOrWhiteSpace(instance.EntityUuid))
            {
                var peaEstado = await _context.DocPeas
                    .AsNoTracking()
                    .Where(p => p.Uuid == instance.EntityUuid && p.Activo)
                    .Select(p => p.Estado)
                    .FirstOrDefaultAsync(ct);

                if (!string.IsNullOrEmpty(peaEstado) &&
                    !string.Equals(peaEstado, "Borrador", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(peaEstado, "Observado", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(peaEstado, "Corregido", StringComparison.OrdinalIgnoreCase))
                {
                    Console.WriteLine($"[DOSIER] [UpdateMetadataAsync] PEA '{instance.EntityUuid}' en estado '{peaEstado}' (bloqueado). Omitiendo autoguardado tardío.");
                    return instance;
                }

                if (IsImmutable(instance))
                {
                    instance.ReopenForRevision();
                }
            }
            else if (IsImmutable(instance))
            {
                Console.WriteLine($"[DOSIER] [UpdateMetadataAsync] Instancia sellada. Creando nuevo Draft para '{instance.EntityUuid}'.");
                instance = DocumentInstance.Create(
                    instance.TemplateCode, instance.TemplateVersion,
                    instance.EntityUuid, "sistema",
                    instance.Title, instance.EntityType,
                    instance.DataSnapshotJson,
                    instance.TemplateConfigSnapshotJson);
                _context.DocumentInstances.Add(instance);
                await _context.SaveChangesAsync(ct);
                Console.WriteLine($"[DOSIER] [UpdateMetadataAsync] Nuevo Draft creado: {instance.Uuid}");
            }

            // Si la instancia es antigua (legacy) y no tiene snapshot de plantilla,
            // capturar y guardar en caliente el diseño de la plantilla activa actual.
            if (string.IsNullOrEmpty(instance.TemplateConfigSnapshotJson))
            {
                var template = await _context.DocumentTemplates
                    .AsNoTracking()
                    .FirstOrDefaultAsync(t => t.Code == instance.TemplateCode && t.IsActive, ct);

                if (template != null && !string.IsNullOrEmpty(template.HtmlContent))
                {
                    var match = System.Text.RegularExpressions.Regex.Match(template.HtmlContent, @"<!-- DOSIER_SECTIONS_JSON: (.*?) -->");
                    if (match.Success && match.Groups.Count > 1)
                    {
                        try
                        {
                            var base64 = match.Groups[1].Value;
                            var bytes = System.Convert.FromBase64String(base64);
                            instance.UpdateTemplateConfigSnapshot(System.Text.Encoding.UTF8.GetString(bytes));
                        }
                        catch { }
                    }
                }
            }

            // Fusionar metadatos con snapshot existente respetando campos volátiles
            metadataJson = MergeWithExistingSnapshot(instance, metadataJson) ?? metadataJson;

            instance.UpdateDataSnapshot(metadataJson);
            await _context.SaveChangesAsync(ct);
            Console.WriteLine($"[DOSIER] [UpdateMetadataAsync] Guardado exitoso. Instancia: {instance.Uuid}, Tamaño: {metadataJson?.Length ?? 0} bytes");
            return instance;
        }

        private string SanitizeObjectObjectValues(string json)
        {
            if (string.IsNullOrEmpty(json)) return json;
            return System.Text.RegularExpressions.Regex.Replace(
                json,
                @"\""([Ii]mpacto|[Ff]irmasResponsabilidad)\""\s*:\s*\""\[object Object\]\""",
                "\"$1\":null",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        }

        private string? MergeWithExistingSnapshot(DocumentInstance instance, string? incomingJson)
        {
            if (string.IsNullOrEmpty(instance.DataSnapshotJson))
                return incomingJson;

            try
            {
                Console.WriteLine($"[DOSIER] [MergeSnapshot] Fusionando {instance.DataSnapshotJson.Length} bytes existentes con {incomingJson?.Length ?? 0} bytes entrantes.");
                var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
                var cleanedExisting = Engine.HandlebarsTemplateEngine.CleanAndNormalizeJson(SanitizeObjectObjectValues(instance.DataSnapshotJson));
                var existing = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(cleanedExisting, options);
                var cleanedIncoming = !string.IsNullOrEmpty(incomingJson) ? Engine.HandlebarsTemplateEngine.CleanAndNormalizeJson(incomingJson) : incomingJson;
                var incoming = !string.IsNullOrEmpty(cleanedIncoming)
                    ? JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(cleanedIncoming, options)
                    : null;

                if (existing == null || incoming == null)
                    return incomingJson;

                var merged = new Dictionary<string, object>(existing.ToDictionary(k => k.Key, v => (object)v.Value));

                foreach (var (key, incomingVal) in incoming)
                {
                    if (VolatileFields.Contains(key))
                    {
                        bool incomingEmpty = incomingVal.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined
                            || (incomingVal.ValueKind == JsonValueKind.String && IsHtmlEmpty(incomingVal.GetString()))
                            || (incomingVal.ValueKind == JsonValueKind.Array && incomingVal.GetArrayLength() == 0);

                        if (incomingEmpty && existing.TryGetValue(key, out var existingVal))
                        {
                            bool existingEmpty = existingVal.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined
                                || (existingVal.ValueKind == JsonValueKind.String && IsHtmlEmpty(existingVal.GetString()))
                                || (existingVal.ValueKind == JsonValueKind.Array && existingVal.GetArrayLength() == 0);

                            if (!existingEmpty)
                            {
                                Console.WriteLine($"[DOSIER] [MergeSnapshot] Preservando campo volátil '{key}' (entrante vacío, existente con valor).");
                                continue;
                            }
                        }
                    }
                    merged[key] = incomingVal;
                }

                return JsonSerializer.Serialize(merged);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[DOSIER] [MergeSnapshot] Error al fusionar snapshot: {ex.Message}. Usando JSON entrante sin fusionar.");
                return incomingJson;
            }
        }

        public async Task<DocumentInstance> ResolveAsync(string templateCode, string entityUuid, string createdBy, string? title = null, string entityType = "Proyecto", CancellationToken ct = default)
        {
            var normalizedCode = templateCode == "PRE_PEA" ? "PEA_OFICIAL" : templateCode;
            var existing = await _context.DocumentInstances
                .Where(i => i.EntityUuid == entityUuid && (i.TemplateCode == normalizedCode || i.TemplateCode == templateCode))
                .OrderByDescending(i => i.UpdatedAt)
                .ThenByDescending(i => i.Id)
                .FirstOrDefaultAsync(ct);

            if (existing != null)
            {
                await SyncFromProjectAsync(existing, ct);
                await ValidateStorageIntegrityAsync(existing, ct);
                return existing;
            }

            var created = await CreateAsync(normalizedCode, entityUuid, createdBy, title, entityType, ct);
            await SyncFromProjectAsync(created, ct);
            await ValidateStorageIntegrityAsync(created, ct);
            return created;
        }

        public Task ValidateStorageIntegrityAsync(DocumentInstance instance, CancellationToken ct = default)
            => ValidateStorageIntegrityAsync(instance, force: false, ct);

        public async Task ValidateStorageIntegrityAsync(DocumentInstance instance, bool force, CancellationToken ct = default)
        {
            // Para PEA_OFICIAL en fase de elaboración o subsanación, impedir sellado automático y asegurar estado editable
            if (instance.TemplateCode == "PEA_OFICIAL" && !string.IsNullOrWhiteSpace(instance.EntityUuid))
            {
                var peaEstado = await _context.DocPeas
                    .AsNoTracking()
                    .Where(p => p.Uuid == instance.EntityUuid && p.Activo)
                    .Select(p => p.Estado)
                    .FirstOrDefaultAsync(ct);

                if (peaEstado is "Borrador" or "Observado" or "Corregido")
                {
                    if (instance.State == DocumentState.Signed || !string.IsNullOrWhiteSpace(instance.FinalPdfPath))
                    {
                        instance.ReopenForRevision();
                        await _context.SaveChangesAsync(ct);
                    }
                    return;
                }
            }

            // 0. Detectar contaminación cruzada: Si otra instancia de diferente plantilla para la misma entidad tiene exactamente la misma ruta de PDF
            if (!string.IsNullOrWhiteSpace(instance.EntityUuid) && !string.IsNullOrWhiteSpace(instance.FinalPdfPath))
            {
                var contaminatedByOther = await _context.DocumentInstances
                    .AnyAsync(other => other.EntityUuid == instance.EntityUuid
                                    && other.TemplateCode != instance.TemplateCode
                                    && other.FinalPdfPath == instance.FinalPdfPath, ct);

                if (contaminatedByOther)
                {
                    Console.WriteLine($"[DOSIER Autosanación] Contaminación cruzada detectada en instancia '{instance.Uuid}' ({instance.TemplateCode}). Limpiando ruta compartida errónea '{instance.FinalPdfPath}'...");
                    instance.SetFinalPdfPath(null);
                    await _context.SaveChangesAsync(ct);

                    // Si no tiene firmas propias en DocDocumentoFirmas, la limpieza termina aquí
                    var tieneFirmasPropias = await _context.DocDocumentoFirmas
                        .AnyAsync(f => (f.DocumentoUuid == instance.Uuid || f.DocumentoUuid == instance.EntityUuid) && f.EsValida, ct);

                    if (!tieneFirmasPropias)
                    {
                        return;
                    }
                }
            }

            var rawFirmasDb = await _context.DocDocumentoFirmas
                .Where(f => (f.DocumentoUuid == instance.Uuid || f.DocumentoUuid == instance.EntityUuid) && f.EsValida)
                .OrderBy(f => f.FechaFirma)
                .ToListAsync(ct);

            var firmasDb = rawFirmasDb
                .GroupBy(f => (f.FirmanteRol ?? "Docente").Trim(), StringComparer.OrdinalIgnoreCase)
                .Select(g => g.Last())
                .OrderBy(f => f.FechaFirma)
                .ToList();

            var lastFirma = firmasDb.LastOrDefault();
            bool isFileMissing = string.IsNullOrWhiteSpace(instance.FinalPdfPath) || !_storageService.FileExists(instance.FinalPdfPath);
            bool isOutdated = lastFirma != null && (!instance.FinalPdfPath?.Contains(lastFirma.FirmaCode ?? "") ?? true);

            if (force || isFileMissing || isOutdated)
            {
                if (firmasDb.Any())
                {
                    Console.WriteLine($"[DOSIER Autosanación] Firmas activas detectadas para documento '{instance.Uuid}' ({instance.TemplateCode}). Regenerando PDF oficial...");
                    try
                    {
                        var orchestrator = _serviceProvider.GetRequiredService<IDocumentDataOrchestrator>();
                        var documentEngine = _serviceProvider.GetRequiredService<IDocumentEngine>();

                        var docRequest = await orchestrator.PrepareRequestAsync(instance.Uuid, "sistema", forceDraftMode: false, ct: ct);
                        var buildResult = await documentEngine.GenerateAsync(docRequest, ct);
                        var currentBytes = buildResult.PdfBytes;

                        var appUrlService = _serviceProvider.GetRequiredService<dosier_application.Common.IAppUrlService>();
                        var stamper = _serviceProvider.GetRequiredService<dosier_infrastructure.Signatures.SignatureStamper>();

                        foreach (var firma in firmasDb)
                        {
                            string nombreFirmante = firma.FirmanteId ?? "Firmante";
                            string? cargo = firma.FirmanteRol;
                            string? departamento = null;
                            string estiloSello = "completo";
                            string? firmaImagenB64 = null;
                            try
                            {
                                using var doc = JsonDocument.Parse(firma.FirmaMetadata ?? "{}");
                                if (doc.RootElement.TryGetProperty("nombre", out var n) && !string.IsNullOrWhiteSpace(n.GetString()))
                                    nombreFirmante = n.GetString()!;
                                if (doc.RootElement.TryGetProperty("cargo", out var c))
                                    cargo = c.GetString() ?? cargo;
                                if (doc.RootElement.TryGetProperty("departamento", out var d))
                                    departamento = d.GetString() ?? departamento;
                                if (doc.RootElement.TryGetProperty("tipo_sello", out var ts))
                                    estiloSello = ts.GetString() ?? estiloSello;
                            }
                            catch { }

                            int uid = 0;
                            if (firma.FirmanteId?.StartsWith("USR-") == true)
                            {
                                int.TryParse(firma.FirmanteId.Substring(4), out uid);
                            }
                            else if (!string.IsNullOrEmpty(firma.FirmanteId))
                            {
                                int.TryParse(firma.FirmanteId, out uid);
                            }

                            if (uid > 0)
                            {
                                var sigProfileSub = _serviceProvider.GetService<dosier_infrastructure.Signatures.Subservices.ISignatureProfileSubservice>();
                                if (sigProfileSub != null)
                                {
                                    var pDto = await sigProfileSub.GetProfileAsync(uid);
                                    if (pDto != null)
                                    {
                                        firmaImagenB64 = pDto.FirmaImagenB64;
                                        if (string.IsNullOrEmpty(estiloSello) || estiloSello == "completo")
                                        {
                                            estiloSello = pDto.TipoSello ?? estiloSello;
                                        }
                                    }
                                }
                            }

                            var verificationUrl = appUrlService.BuildFrontendUrl($"/verificacion/{firma.FirmaCode}");
                            currentBytes = stamper.StampSignatureBlock(
                                pdfBytes: currentBytes,
                                nombreFirmante: nombreFirmante,
                                cedula: "",
                                cargo: cargo,
                                departamento: departamento,
                                rolEnDocumento: firma.FirmanteRol,
                                firmaCode: firma.FirmaCode ?? "",
                                firmaImagenB64: firmaImagenB64,
                                verificationUrl: verificationUrl,
                                firmadoEn: firma.FechaFirma,
                                estiloSello: estiloSello
                            );
                        }

                        lastFirma = firmasDb.Last();
                        var lastFirmaCode = lastFirma.FirmaCode ?? Guid.NewGuid().ToString("N").Substring(0, 8).ToUpper();
                        var docHash = lastFirma.DocHash ?? "HASH-RESTORED";
                        var fileName = $"{instance.Uuid}_{lastFirmaCode}.pdf";
                        var newPath = await _storageService.SaveFileAsync(fileName, currentBytes, "firmas");

                        instance.Finalize(newPath, docHash, lastFirmaCode);
                        await _context.SaveChangesAsync(ct);
                        Console.WriteLine($"[DOSIER Autosanación] PDF firmado autosanado y re-generado en: '{newPath}'");
                        return;
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"[DOSIER Autosanación] Error al intentar autosanar el PDF firmado: {ex}");
                    }
                }
                else if (!string.IsNullOrWhiteSpace(instance.FinalPdfPath))
                {
                    // Si no había firmas válidas y el archivo no existe, se limpia la ruta huérfana
                    instance.SetFinalPdfPath(null);
                    await _context.SaveChangesAsync(ct);
                    Console.WriteLine($"[DOSIER Autosanación] Referencia huérfana de PDF saneada a NULL en BD.");
                }
            }
        }

        private async Task SyncFromProjectAsync(DocumentInstance instance, CancellationToken ct)
        {
            if (instance.TemplateCode == "PEA_OFICIAL")
            {
                await SyncFromPeaAsync(instance, ct);
            }
        }

        private async Task SyncFromPeaAsync(DocumentInstance instance, CancellationToken ct)
        {
            if (string.IsNullOrEmpty(instance.EntityUuid)) return;

            // Solo pre-poblar si el snapshot está vacío o sin datos de asignatura cargados
            bool needsSync = string.IsNullOrWhiteSpace(instance.DataSnapshotJson) ||
                             instance.DataSnapshotJson == "{}" ||
                             instance.DataSnapshotJson == "null" ||
                             !instance.DataSnapshotJson.Contains("\"NombreAsignatura\":\"") ||
                             instance.DataSnapshotJson.Contains("\"NombreAsignatura\":\"\"");

            if (needsSync)
            {
                var pea = await _context.DocPeas
                    .FirstOrDefaultAsync(p => p.Uuid == instance.EntityUuid && p.Activo, ct);

                if (pea != null)
                {
                    var peaContenido = pea.ObtenerContenidoEstructurado();
                    var carrera = await _context.Carreras.AsNoTracking().FirstOrDefaultAsync(c => c.IdCarrera == pea.IdCarrera, ct);
                    var asignatura = await _context.Asignaturas.AsNoTracking().FirstOrDefaultAsync(a => a.IdAsignatura == pea.IdAsignatura, ct);
                    var docente = !string.IsNullOrEmpty(pea.IdDocenteElaborador)
                        ? await _context.Profesores.AsNoTracking().FirstOrDefaultAsync(p => p.IdProfesor == pea.IdDocenteElaborador, ct)
                        : null;

                    var docenteNombre = docente != null ? $"{docente.Nombres} {docente.Apellidos}".Trim() : "";

                    var periodoResolver = _serviceProvider.GetService<dosier_application.Academico.IPeriodoInstitucionalResolver>()
                        ?? new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
                            _context,
                            Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance);
                    var periodoNombre = await periodoResolver.GetNombrePeriodoAsync(pea.IdPeriodo, ct)
                        ?? (pea.IdPeriodo ?? "");

                    // Resolver autoridades curriculares oficiales para el período del PEA
                    var autResolver = _serviceProvider.GetService<IAutoridadCurricularResolver>();
                    var autoridades = autResolver != null
                        ? await autResolver.GetAutoridadesVigentesAsync(pea.IdPeriodo, ct)
                        : AutoridadCurricularResolver.SeleccionarAutoridadesVigentes(
                            await _context.DocAutoridadesCurriculares.AsNoTracking().Where(a => a.EsActivo).ToListAsync(ct),
                            pea.IdPeriodo,
                            null);

                    var coordCarrera = pea.IdCarrera > 0
                        ? autoridades.FirstOrDefault(a => a.CargoCurricular == "COORD_CARRERA" && a.IdCarrera == pea.IdCarrera)
                        : null;
                    var coordAcad = autoridades.FirstOrDefault(a => a.CargoCurricular == "COORD_ACADEMICO" || a.CargoCurricular == "COORD_ACAD");
                    var vicerrector = autoridades.FirstOrDefault(a => a.CargoCurricular == "VICERRECTOR");

                    var codigoCarrera = dosier_infrastructure.Academico.AcademicContextResolver.ResolverSiglaCarrera(
                        carrera?.AliasCarrera,
                        carrera?.CodigoCases,
                        carrera?.Carrera1,
                        pea.Modalidad);

                    var initialDict = new Dictionary<string, object?>
                    {
                        ["CodigoAsignatura"] = asignatura?.Codigo ?? "",
                        ["NombreAsignatura"] = asignatura?.Asignatura1 ?? "",
                        ["titulo"] = asignatura?.Asignatura1 ?? "Asignatura ISTPET",
                        ["CodigoCarrera"] = codigoCarrera,
                        ["codigo_carrera"] = codigoCarrera,
                        ["Carrera"] = carrera?.Carrera1 ?? "",
                        ["Periodo"] = periodoNombre,
                        ["Modalidad"] = pea.Modalidad,
                        ["Nivel"] = pea.SemestreNivel ?? "",
                        ["UnidadOrganizacion"] = dosier_infrastructure.Academico.AcademicContextResolver.NormalizarUnidadOrganizacion(pea.UnidadOrganizacion),
                        ["TotalHorasAsignatura"] = pea.TotalHorasAsignatura,
                        ["Creditos"] = pea.Creditos,
                        ["HorasContactoDocente"] = pea.HorasContactoDocente,
                        ["HorasPracticoExperimental"] = pea.HorasPracticoExperimental,
                        ["HorasAutonomo"] = pea.HorasAutonomo,
                        ["DocenteElaborador"] = docenteNombre,
                        ["ObjetivoAsignatura"] = pea.ObjetivoAsignatura ?? "",
                        ["MetodologiaEnsenanza"] = pea.MetodologiaEnsenanza ?? "",
                        ["RecursosDidacticos"] = pea.RecursosDidacticos ?? "",
                        ["EvaluacionAprendizaje"] = pea.EvaluacionAprendizaje ?? "",
                        ["Prerrequisitos"] = peaContenido.Prerrequisitos.Select(p => new Dictionary<string, string>
                        {
                            ["NombreAsignatura"] = p.NombreAsignatura ?? "",
                            ["Observacion"] = p.Observacion ?? ""
                        }).ToList(),
                        ["RdaCarrera"] = peaContenido.ResultadosAprendizaje
                            .FirstOrDefault(r => string.Equals(r.TipoRda, "Carrera", StringComparison.OrdinalIgnoreCase) || r.CodigoRda == "RDA-EGRESO")?.Descripcion ?? "",
                        ["ResultadosAprendizaje"] = string.Join("", peaContenido.ResultadosAprendizaje
                            .Where(r => !string.Equals(r.TipoRda, "Carrera", StringComparison.OrdinalIgnoreCase) && r.CodigoRda != "RDA-EGRESO")
                            .OrderBy(r => r.Orden)
                            .Select(r =>
                            {
                                var cleanDesc = System.Text.RegularExpressions.Regex.Replace(
                                    r.Descripcion ?? "",
                                    @"^(?i)\s*(?:<strong\b[^>]*>|<b\b[^>]*>)?\s*rda\s*\d+\s*:?\s*(?:<\/strong>|<\/b>)?\s*",
                                    "").Trim();
                                return $"<p>{cleanDesc}</p>";
                            })),
                        ["Unidades"] = peaContenido.Unidades.OrderBy(u => u.Orden).Select(u => new Dictionary<string, object?>
                        {
                            ["NumeroUnidad"] = u.NumeroUnidad,
                            ["NombreUnidad"] = u.NombreUnidad,
                            ["TotalHorasUnidad"] = u.TotalHorasUnidad,
                            ["HorasDocencia"] = u.HorasDocencia,
                            ["HorasPracticoExp"] = u.HorasPracticoExp,
                            ["HorasAutonomo"] = u.HorasAutonomo,
                            ["Temas"] = u.Temas.OrderBy(t => t.Orden).Select(t => new Dictionary<string, string>
                            {
                                ["NumeroTema"] = t.NumeroTema.ToString(),
                                ["TituloTema"] = t.TituloTema ?? "",
                                ["DescripcionSubtemas"] = t.DescripcionSubtemas ?? ""
                            }).ToList()
                        }).ToList(),
                        ["ActividadesPracticas"] = peaContenido.ActividadesPracticas.OrderBy(p => p.Orden).Select(p => new Dictionary<string, object?>
                        {
                            ["Unidad"] = !string.IsNullOrWhiteSpace(p.UnidadesReferencia) ? p.UnidadesReferencia : $"Unidad {p.NumeroPractica}",
                            ["UnidadesReferencia"] = p.UnidadesReferencia ?? "",
                            ["NumeroPractica"] = p.NumeroPractica,
                            ["NombrePractica"] = p.NombrePractica ?? "",
                            ["Caracterizacion"] = p.Caracterizacion ?? "",
                            ["DuracionHoras"] = p.DuracionHoras
                        }).ToList(),
                        ["Bibliografias"] = peaContenido.Bibliografias.OrderBy(b => b.Orden).Select(b => new Dictionary<string, string>
                        {
                            ["TipoBibliografia"] = b.TipoBibliografia ?? "",
                            ["Autor"] = b.Autor ?? "",
                            ["Anio"] = b.Anio?.ToString() ?? "",
                            ["TituloLibro"] = b.TituloLibro ?? "",
                            ["EditorialCiudad"] = b.EditorialCiudad ?? "",
                            ["CitaCompletaApa"] = b.CitaCompletaApa ?? ""
                        }).ToList(),
                        ["Evaluaciones"] = peaContenido.Evaluaciones.Count > 0
                            ? peaContenido.Evaluaciones.Select(e => new Dictionary<string, string>
                            {
                                ["Denominacion"] = e.Denominacion ?? "",
                                ["TipoEvaluacion"] = e.TipoEvaluacion ?? "",
                                ["CalificacionMaxima"] = e.CalificacionMaxima.ToString()
                            }).ToList()
                            : new List<Dictionary<string, string>>(),
                        ["FirmasResponsabilidad"] = new Dictionary<string, string>
                        {
                            ["DocenteNombre"] = docenteNombre,
                            ["DocenteCargo"] = "Docente Elaborador",
                            ["DocenteFecha"] = (pea.FechaElaborado ?? DateTime.Now).ToString("dd/MM/yyyy"),
                            ["CoordinadorNombre"] = coordCarrera?.NombreCompleto ?? "",
                            ["CoordinadorCargo"] = "Coordinador de Carrera",
                            ["CoordinadorFecha"] = pea.FechaRevisadoCoord?.ToString("dd/MM/yyyy") ?? "",
                            ["CoordinadorAcadNombre"] = coordAcad?.NombreCompleto ?? "",
                            ["CoordinadorAcadCargo"] = "Coordinación Académica",
                            ["CoordinadorAcadFecha"] = pea.FechaRevisadoAcad?.ToString("dd/MM/yyyy") ?? "",
                            ["VicerrectorNombre"] = vicerrector?.NombreCompleto ?? "",
                            ["VicerrectorCargo"] = "Vicerrectorado Académico",
                            ["VicerrectorFecha"] = pea.FechaAprobado?.ToString("dd/MM/yyyy") ?? ""
                        }
                    };

                    instance.UpdateDataSnapshot(System.Text.Json.JsonSerializer.Serialize(initialDict));
                    await _context.SaveChangesAsync(ct);
                }
            }
            else
            {
                await SyncOfficialSigafiHoursToSnapshotAsync(instance, ct);
            }
        }

        private async Task SyncOfficialSigafiHoursToSnapshotAsync(DocumentInstance instance, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(instance.DataSnapshotJson)) return;

            var pea = await _context.DocPeas
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.Uuid == instance.EntityUuid && p.Activo, ct);

            if (pea == null || pea.Estado == "Aprobado" || !pea.IdDetalleMalla.HasValue) return;

            var detalle = await _context.DetalleMallas
                .AsNoTracking()
                .FirstOrDefaultAsync(d => d.IdDetalleMalla == pea.IdDetalleMalla, ct);

            if (detalle == null) return;

            var resolvedSigafi = dosier_infrastructure.Academico.DetalleMallaHoursHelper.ResolvePeriodHours(detalle);
            if (!resolvedSigafi.HasBreakdown || resolvedSigafi.TotalHoras <= 0) return;

            decimal sigafiTotal = resolvedSigafi.TotalHoras;
            decimal sigafiCd = resolvedSigafi.HorasDocente;
            decimal sigafiApe = resolvedSigafi.HorasPracticoExperimental;
            if ((sigafiCd + sigafiApe) > sigafiTotal) return;

            decimal sigafiTa = resolvedSigafi.HorasAutonomas;
            decimal sigafiCred = detalle.Creditos ?? pea.Creditos;

            Dictionary<string, object?>? snapshot;
            try
            {
                snapshot = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object?>>(instance.DataSnapshotJson);
            }
            catch
            {
                return;
            }

            if (snapshot == null) return;

            static decimal ReadDec(Dictionary<string, object?> dict, params string[] keys)
            {
                foreach (var k in keys)
                {
                    if (dict.TryGetValue(k, out var val) && val != null)
                    {
                        if (val is System.Text.Json.JsonElement je)
                        {
                            if (je.ValueKind == System.Text.Json.JsonValueKind.Number && je.TryGetDecimal(out var d)) return d;
                            if (je.ValueKind == System.Text.Json.JsonValueKind.String && decimal.TryParse(je.GetString(), out var ds)) return ds;
                        }
                        else if (decimal.TryParse(val.ToString(), out var dp))
                        {
                            return dp;
                        }
                    }
                }
                return 0m;
            }

            decimal curCd = ReadDec(snapshot, "HorasContactoDocente", "horas_contacto_docente");
            decimal curApe = ReadDec(snapshot, "HorasPracticoExperimental", "horas_practico_experimental");
            decimal curTa = ReadDec(snapshot, "HorasAutonomo", "horas_autonomo");
            decimal curTotal = ReadDec(snapshot, "TotalHorasAsignatura", "total_horas_asignatura");

            bool isZero = curTotal <= 0m || (curCd <= 0m && curApe <= 0m && curTa <= 0m);
            bool isUniformThirds = curCd > 0m && Math.Abs(curCd - curApe) < 0.01m && Math.Abs(curApe - curTa) < 0.01m;
            bool differsFromSigafi = Math.Abs(curCd - sigafiCd) >= 0.01m
                || Math.Abs(curApe - sigafiApe) >= 0.01m
                || Math.Abs(curTa - sigafiTa) >= 0.01m
                || Math.Abs(curTotal - sigafiTotal) >= 0.01m;

            var tipoAsig = detalle.IdTipoAsignatura > 0
                ? await _context.TiposAsignatura.AsNoTracking().FirstOrDefaultAsync(t => t.IdTipoAsignatura == detalle.IdTipoAsignatura, ct)
                : null;
            string sigafiUnidadOrg = dosier_infrastructure.Academico.AcademicContextResolver.NormalizarUnidadOrganizacion(tipoAsig?.TipoAsignatura1, detalle.Tipo);
            string curUnidadOrg = snapshot.TryGetValue("UnidadOrganizacion", out var uoVal) ? (uoVal?.ToString() ?? string.Empty) : string.Empty;
            bool needsUnidadOrgSync = !string.IsNullOrWhiteSpace(sigafiUnidadOrg) && !string.Equals(curUnidadOrg.Trim(), sigafiUnidadOrg, StringComparison.OrdinalIgnoreCase);

            string curModalidad = snapshot.TryGetValue("Modalidad", out var modVal) ? (modVal?.ToString() ?? string.Empty) : string.Empty;
            string normModalidad = dosier_infrastructure.Academico.AcademicContextResolver.NormalizarModalidad(
                string.IsNullOrWhiteSpace(curModalidad) ? pea.Modalidad : curModalidad);
            bool needsModalidadSync = !string.Equals(curModalidad.Trim(), normModalidad, StringComparison.Ordinal);

            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == pea.IdCarrera, ct);
            string sigafiCodigoCarrera = dosier_infrastructure.Academico.AcademicContextResolver.ResolverSiglaCarrera(
                carrera?.AliasCarrera, carrera?.CodigoCases, carrera?.Carrera1, normModalidad);
            string curCodigoCarrera = snapshot.TryGetValue("CodigoCarrera", out var ccVal)
                ? (ccVal?.ToString() ?? string.Empty)
                : (snapshot.TryGetValue("codigo_carrera", out var ccSnake) ? (ccSnake?.ToString() ?? string.Empty) : string.Empty);
            bool needsCodigoCarreraSync = !string.IsNullOrWhiteSpace(sigafiCodigoCarrera)
                && !string.Equals(curCodigoCarrera.Trim(), sigafiCodigoCarrera, StringComparison.OrdinalIgnoreCase);

            bool needsHoursSync = differsFromSigafi && (isZero || isUniformThirds || Math.Abs(curTotal - sigafiTotal) >= 0.01m);

            if (!needsHoursSync && !needsUnidadOrgSync && !needsModalidadSync && !needsCodigoCarreraSync)
            {
                return;
            }

            if (needsHoursSync)
            {
                snapshot["TotalHorasAsignatura"] = sigafiTotal;
                snapshot["Creditos"] = sigafiCred;
                snapshot["HorasContactoDocente"] = sigafiCd;
                snapshot["HorasPracticoExperimental"] = sigafiApe;
                snapshot["HorasAutonomo"] = sigafiTa;
            }

            if (needsUnidadOrgSync)
            {
                snapshot["UnidadOrganizacion"] = sigafiUnidadOrg;
            }

            if (needsModalidadSync)
            {
                snapshot["Modalidad"] = normModalidad;
            }

            if (needsCodigoCarreraSync)
            {
                snapshot["CodigoCarrera"] = sigafiCodigoCarrera;
                snapshot["codigo_carrera"] = sigafiCodigoCarrera;
            }

            instance.UpdateDataSnapshot(System.Text.Json.JsonSerializer.Serialize(snapshot));
            await _context.SaveChangesAsync(ct);
        }

        private static void MergeField(Dictionary<string, object> target, string key, object? newValue)
        {
            if (newValue == null) return;
            if (newValue is string str && string.IsNullOrWhiteSpace(str)) return;

            var existingKey = target.Keys.FirstOrDefault(k => string.Equals(k, key, StringComparison.OrdinalIgnoreCase)) ?? key;
            target[existingKey] = newValue;
        }

        public async Task<DocumentInstance> UpgradeTemplateAsync(string uuid, CancellationToken ct = default)
        {
            var instance = await _context.DocumentInstances
                .FirstOrDefaultAsync(i => i.Uuid == uuid, ct);

            if (instance == null)
                throw new KeyNotFoundException($"La instancia '{uuid}' no existe.");

            if (instance.State == DocumentState.Signed || instance.State == DocumentState.Archived)
                throw new InvalidOperationException("No se puede actualizar la plantilla de un documento firmado o archivado.");

            var template = await _context.DocumentTemplates
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.Code == instance.TemplateCode && t.IsActive, ct);

            if (template == null)
                throw new KeyNotFoundException($"La plantilla activa '{instance.TemplateCode}' no existe.");

            string? blocksJson = null;
            if (!string.IsNullOrEmpty(template.HtmlContent))
            {
                var match = System.Text.RegularExpressions.Regex.Match(template.HtmlContent, @"<!-- DOSIER_SECTIONS_JSON: (.*?) -->");
                if (match.Success && match.Groups.Count > 1)
                {
                    try
                    {
                        var base64 = match.Groups[1].Value;
                        var bytes = System.Convert.FromBase64String(base64);
                        blocksJson = System.Text.Encoding.UTF8.GetString(bytes);
                    }
                    catch { }
                }
            }

            instance.UpgradeTemplate(blocksJson, template.Version);
            await _context.SaveChangesAsync(ct);
            return instance;
        }

        public async Task SetEntityUuidAsync(string instanceUuid, string entityUuid, CancellationToken ct = default)
        {
            var dbInstance = await _context.DocumentInstances.FirstOrDefaultAsync(i => i.Uuid == instanceUuid, ct);
            if (dbInstance != null)
            {
                dbInstance.SetEntityUuid(entityUuid);
                await _context.SaveChangesAsync(ct);
            }
        }
    }
}
