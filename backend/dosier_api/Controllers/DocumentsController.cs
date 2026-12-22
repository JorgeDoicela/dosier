using Microsoft.AspNetCore.Mvc;
using System.Threading.Tasks;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using System.Text.Json;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.AspNetCore.Authorization;

namespace dosier_api.Controllers
{
    /// <summary>
    /// NÚCLEO DOSIER BUILDER - CONTROLADOR UNIVERSAL DE DOCUMENTACIÓN
    /// -------------------------------------------------------------------------
    /// ARQUITECTURA PROFESIONAL: Este controlador implementa el patrón "Agnostic Document Engine".
    /// No debe contener lógica de negocio específica de ninguna entidad (Proyectos, Actas, etc).
    /// 
    /// GUÍA PARA FUTUROS DOCUMENTOS:
    /// 1. Crear la plantilla HTML en BD (vía Seed o UI Administrativa).
    /// 2. Definir el DTO de datos en el Frontend.
    /// 3. Invocar este endpoint 'render' pasando el TemplateCode.
    /// 4. El motor Scriban inyectará las propiedades del JSON directamente en el HTML.
    /// </summary>
    [ApiController]
    [Route("api/documents")]
    public class DocumentsController : ControllerBase
    {
        private readonly IDocumentEngine _documentEngine;
        private readonly ILogger<DocumentsController> _logger;

        public DocumentsController(IDocumentEngine documentEngine, ILogger<DocumentsController> logger)
        {
            _documentEngine = documentEngine;
            _logger = logger;
        }

        /// <summary>
        /// RENDERIZADO UNIVERSAL (Punto de entrada único para digitalización masiva)
        /// -------------------------------------------------------------------------
        /// Recibe cualquier objeto JSON y lo plasma en el PDF oficial del ISTPET.
        /// Soporta: Modo Borrador (Marca de agua) y Modo Doble Ciego (Anonimización).
        /// </summary>
        [HttpPost("render")]
        public async Task<IActionResult> Render([FromBody] JsonElement rawData, [FromQuery] string templateCode, [FromQuery] bool isDraft = true, [FromQuery] bool isBlind = false)
        {
            try 
            {
                _logger.LogInformation("[DOSIER CORE] Solicitud de renderizado universal para plantilla: {Code}", templateCode);

                // IMPORTANTE: Scriban procesa mejor objetos anónimos o Dictionaries. 
                // JsonSerializer deserializa el rawText a una estructura dinámica compatible.
                var data = JsonSerializer.Deserialize<object>(rawData.GetRawText()) ?? new { };

                var request = new DocumentRequest
                {
                    TemplateCode = templateCode,
                    Data = data,
                    IsDraftMode = isDraft,
                    IsBlindMode = isBlind,
                    RequestedBy = User.Identity?.Name ?? "Sistema DOSIER (Universal Render)"
                };

                var result = await _documentEngine.GenerateAsync(request);
                var currentBytes = result.PdfBytes;

                if (!isDraft)
                {
                    string? docUuid = null;
                    if (rawData.TryGetProperty("uuid", out var u) || rawData.TryGetProperty("Uuid", out u))
                        docUuid = u.GetString();
                    if (string.IsNullOrEmpty(docUuid) && (rawData.TryGetProperty("entityUuid", out var eu) || rawData.TryGetProperty("EntityUuid", out eu) || rawData.TryGetProperty("entity_uuid", out eu)))
                        docUuid = eu.GetString();

                    if (string.IsNullOrEmpty(docUuid) && (rawData.TryGetProperty("id_pea", out var ip) || rawData.TryGetProperty("IdPea", out ip)))
                    {
                        if (ip.TryGetInt32(out int idPea) && idPea > 0)
                        {
                            var dbCtx = HttpContext.RequestServices.GetService<dosier_infrastructure.data.models.DosierContext>();
                            var p = dbCtx?.DocPeas.AsNoTracking().FirstOrDefault(x => x.IdPea == idPea);
                            if (p != null) docUuid = p.Uuid;
                        }
                    }

                    if (!string.IsNullOrEmpty(docUuid))
                    {
                        var signatureService = HttpContext.RequestServices.GetService<dosier_application.Signatures.IDosierSignatureService>();
                        var stamper = HttpContext.RequestServices.GetService<dosier_infrastructure.Signatures.SignatureStamper>();
                        var appUrlService = HttpContext.RequestServices.GetService<dosier_application.Common.IAppUrlService>();

                        if (signatureService != null && stamper != null && appUrlService != null)
                        {
                            var firmas = await signatureService.GetByDocumentAsync(docUuid);
                            var firmasValidas = firmas.Where(f => f.Estado == dosier_domain.Signatures.SignatureState.Valid).OrderBy(f => f.FechaFirma).ToList();

                            var sigProfileSub = HttpContext.RequestServices.GetService<dosier_infrastructure.Signatures.Subservices.ISignatureProfileSubservice>();
                            var dbCtx = HttpContext.RequestServices.GetService<dosier_infrastructure.data.models.DosierContext>();

                            foreach (var firma in firmasValidas)
                            {
                                string estiloSello = "completo";
                                bool hasTipoSelloInMetadata = false;
                                string? firmaImagenB64 = null;
                                string? cargoFirmante = null;
                                string? deptoFirmante = null;

                                var dbFirma = dbCtx?.DocDocumentoFirmas.AsNoTracking().FirstOrDefault(df => df.FirmaCode == firma.FirmaCode);
                                if (dbFirma != null && !string.IsNullOrEmpty(dbFirma.FirmaMetadata))
                                {
                                    try
                                    {
                                        using var mDoc = System.Text.Json.JsonDocument.Parse(dbFirma.FirmaMetadata);
                                        if (mDoc.RootElement.TryGetProperty("tipo_sello", out var ts) && !string.IsNullOrWhiteSpace(ts.GetString()))
                                        {
                                            estiloSello = ts.GetString()!;
                                            hasTipoSelloInMetadata = true;
                                        }
                                        if (mDoc.RootElement.TryGetProperty("cargo", out var cg))
                                            cargoFirmante = cg.GetString();
                                        if (mDoc.RootElement.TryGetProperty("departamento", out var dp))
                                            deptoFirmante = dp.GetString();
                                    }
                                    catch { }
                                }

                                int uid = 0;
                                if (dbFirma?.FirmanteId?.StartsWith("USR-") == true)
                                {
                                    int.TryParse(dbFirma.FirmanteId.Substring(4), out uid);
                                }
                                else if (!string.IsNullOrEmpty(dbFirma?.FirmanteId))
                                {
                                    int.TryParse(dbFirma.FirmanteId, out uid);
                                }

                                if (uid > 0 && sigProfileSub != null)
                                {
                                    var pDto = await sigProfileSub.GetProfileAsync(uid);
                                    if (pDto != null)
                                    {
                                        firmaImagenB64 = pDto.FirmaImagenB64;
                                        if (!hasTipoSelloInMetadata || string.IsNullOrWhiteSpace(estiloSello))
                                        {
                                            estiloSello = pDto.TipoSello ?? estiloSello;
                                        }
                                        cargoFirmante ??= pDto.Cargo;
                                        deptoFirmante ??= pDto.Departamento;
                                    }
                                }

                                cargoFirmante ??= firma.FirmanteRol;

                                var verificationUrl = appUrlService.BuildFrontendUrl($"/verificacion/{firma.FirmaCode}");
                                currentBytes = stamper.StampSignatureBlock(
                                    pdfBytes: currentBytes,
                                    nombreFirmante: firma.FirmanteNombre,
                                    cedula: null,
                                    cargo: cargoFirmante,
                                    departamento: deptoFirmante,
                                    rolEnDocumento: firma.FirmanteRol,
                                    firmaCode: firma.FirmaCode,
                                    firmaImagenB64: firmaImagenB64,
                                    verificationUrl: verificationUrl,
                                    firmadoEn: firma.FechaFirma,
                                    estiloSello: estiloSello
                                );
                            }
                        }
                    }
                }

                return File(currentBytes, "application/pdf", result.FileName);
            }
            catch (System.Exception ex)
            {
                _logger.LogError(ex, "[DOSIER CORE] Error crítico en renderizado universal");
                return BadRequest(new { error = ex.Message });
            }
        }

        /// <summary>
        /// Obtiene la lista de plantillas disponibles en el catálogo institucional.
        /// </summary>
        [HttpGet("templates")]
        public async Task<IActionResult> GetTemplates()
        {
            var templates = await _documentEngine.GetAvailableTemplatesAsync();
            bool isAdmin = User.IsInRole("dosier_admin") ||
                           User.IsInRole("ADMIN") ||
                           User.FindFirst("es_admin")?.Value == "true" ||
                           User.FindFirst("administrador")?.Value == "true";

            if (!isAdmin)
            {
                templates = templates.Where(t => !string.Equals(t.Code, "PROTOCOLO_INVESTIGACION", StringComparison.OrdinalIgnoreCase));
            }

            return Ok(templates);
        }

        /// <summary>
        /// VALIDADOR PÚBLICO DE TRAZABILIDAD E INTEGRIDAD DE DOCUMENTOS (CACES Compliance)
        /// -------------------------------------------------------------------------
        /// Permite a cualquier persona u organismo externo (CACES) verificar la validez 
        /// y autenticidad de un documento mediante su código de trazabilidad único.
        /// </summary>
        [HttpGet("verify/{code}")]
        [AllowAnonymous]
        public async Task<IActionResult> Verify(
            string code, 
            [FromServices] IDocumentVerificationService verificationService,
            System.Threading.CancellationToken ct)
        {
            _logger.LogInformation("[DOSIER CORE] Solicitud de verificación pública de trazabilidad para código: {Code}", code);

            if (string.IsNullOrWhiteSpace(code))
            {
                return BadRequest(new { error = "El código de verificación es requerido." });
            }

            var result = await verificationService.VerifyDocumentByCodeAsync(code, ct);
            if (result == null)
            {
                return NotFound(new { error = "El código de trazabilidad o firma no es válido, o el documento no ha sido emitido oficialmente." });
            }

            return Ok(result);
        }

        /// <summary>
        /// Busca docentes con documentos/asignaturas según el alcance RBAC del usuario autenticado.
        /// </summary>
        [HttpGet("docentes/buscar")]
        [Authorize]
        public async Task<IActionResult> BuscarDocentes(
            [FromQuery] string? q,
            [FromQuery] string? idPeriodo,
            [FromQuery] int? idCarrera,
            [FromServices] IDocumentVerificationService verificationService,
            System.Threading.CancellationToken ct)
        {
            var (idSigafi, idUsuario, roles) = ExtractCallerIdentity();
            if (string.IsNullOrWhiteSpace(idSigafi) && !idUsuario.HasValue)
            {
                return Unauthorized(new { error = "No se pudo identificar al usuario autenticado." });
            }

            var effectiveIdentity = !string.IsNullOrWhiteSpace(idSigafi) ? idSigafi : $"USR-{idUsuario}";
            var items = await verificationService.BuscarDocentesConAlcanceAsync(
                q, idPeriodo, idCarrera, effectiveIdentity, idUsuario, roles, ct);
            return Ok(items);
        }

        /// <summary>
        /// Obtiene el recorrido completo, asignaturas, documentos y firmas de un docente, validado por RBAC.
        /// </summary>
        [HttpGet("docentes/{idProfesor}/recorrido")]
        [Authorize]
        public async Task<IActionResult> ObtenerRecorridoDocente(
            string idProfesor,
            [FromQuery] string? idPeriodo,
            [FromServices] IDocumentVerificationService verificationService,
            System.Threading.CancellationToken ct)
        {
            var (idSigafi, idUsuario, roles) = ExtractCallerIdentity();
            if (string.IsNullOrWhiteSpace(idSigafi) && !idUsuario.HasValue)
            {
                return Unauthorized(new { error = "No se pudo identificar al usuario autenticado." });
            }

            var effectiveIdentity = !string.IsNullOrWhiteSpace(idSigafi) ? idSigafi : $"USR-{idUsuario}";
            try
            {
                var result = await verificationService.ObtenerRecorridoDocenteAsync(
                    idProfesor, idPeriodo, effectiveIdentity, idUsuario, roles, ct);
                if (result == null)
                {
                    return NotFound(new { error = "No se encontró el expediente solicitado." });
                }
                return Ok(result);
            }
            catch (System.UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
        }

        private (string idSigafi, int? idUsuario, System.Collections.Generic.List<string> roles) ExtractCallerIdentity()
        {
            var idSigafi = User.FindFirst("id_sigafi")?.Value
                ?? User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value
                ?? string.Empty;

            int? idUsuario = null;
            var rawUid = User.FindFirst("id_usuario")?.Value;
            if (int.TryParse(rawUid, out int uid)) idUsuario = uid;

            var roles = User.FindAll(System.Security.Claims.ClaimTypes.Role).Select(c => c.Value)
                .Concat(User.FindAll("role").Select(c => c.Value))
                .Concat(User.FindAll("roles").Select(c => c.Value))
                .Where(r => !string.IsNullOrWhiteSpace(r))
                .Distinct(System.StringComparer.OrdinalIgnoreCase)
                .ToList();

            if (User.HasClaim("es_admin", "true") && !roles.Contains("dosier_admin", System.StringComparer.OrdinalIgnoreCase))
            {
                roles.Add("dosier_admin");
            }

            return (idSigafi, idUsuario, roles);
        }
    }
}
