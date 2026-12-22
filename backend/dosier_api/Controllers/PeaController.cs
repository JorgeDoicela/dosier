using System;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using dosier_application.Curriculum.Dtos;
using dosier_application.Curriculum.Interfaces;

using Microsoft.Extensions.Logging;

namespace dosier_api.Controllers
{
    [ApiController]
    [Route("api/pea")]
    [Authorize]
    public class PeaController : ControllerBase
    {
        private readonly IPeaService _peaService;
        private readonly IPeaAiAssistantService _peaAiService;
        private readonly IPeaDocumentExtractorService _peaExtractorService;
        private readonly IDossierExportService? _dossierExportService;
        private readonly ILogger<PeaController> _logger;

        public PeaController(
            IPeaService peaService,
            IPeaAiAssistantService peaAiService,
            IPeaDocumentExtractorService peaExtractorService,
            ILogger<PeaController> logger,
            IDossierExportService? dossierExportService = null)
        {
            _peaService = peaService;
            _peaAiService = peaAiService;
            _peaExtractorService = peaExtractorService;
            _logger = logger;
            _dossierExportService = dossierExportService;
        }

        private int? ObtenerIdUsuarioAutenticado()
        {
            var raw = User.FindFirstValue("id_usuario") 
                   ?? User.FindFirstValue(ClaimTypes.NameIdentifier) 
                   ?? User.FindFirstValue("sub");
            if (int.TryParse(raw, out int id)) return id;
            return null;
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetById(int id)
        {
            try
            {
                var idUsuario = ObtenerIdUsuarioAutenticado();
                var pea = await _peaService.GetByIdAsync(id, idUsuario);
                if (pea == null) return NotFound($"No se encontró el PEA con id {id}");
                return Ok(pea);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
        }

        [HttpGet("uuid/{uuid}")]
        [HttpGet("{uuid:guid}")]
        public async Task<IActionResult> GetByUuid(string uuid)
        {
            try
            {
                var idUsuario = ObtenerIdUsuarioAutenticado();
                var pea = await _peaService.GetByUuidAsync(uuid, idUsuario);
                if (pea == null) return NotFound($"No se encontró el PEA con UUID {uuid}");
                return Ok(pea);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
        }

        [HttpGet("buscar")]
        public async Task<IActionResult> GetByAsignaturaPeriodo([FromQuery] int idAsignatura, [FromQuery] string idPeriodo)
        {
            var pea = await _peaService.GetByAsignaturaPeriodoAsync(idAsignatura, idPeriodo);
            if (pea == null) return NotFound("No existe un PEA registrado para esta asignatura y período.");
            return Ok(pea);
        }

        [HttpGet("bandeja")]
        public async Task<IActionResult> GetBandeja(
            [FromQuery] string? idPeriodo = null,
            [FromQuery] int? idCarrera = null,
            [FromQuery] string? estado = null,
            [FromQuery] bool alcanceInstitucional = false,
            CancellationToken cancellationToken = default)
        {
            var userIdStr = User.FindFirstValue("id_usuario");
            int idUsuario = 0;
            if (!string.IsNullOrEmpty(userIdStr) && int.TryParse(userIdStr, out int parsedId))
            {
                idUsuario = parsedId;
            }

            var identifier = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");

            var lista = await _peaService.ListarBandejaAsync(idPeriodo, idCarrera, estado, idUsuario, identifier, alcanceInstitucional, cancellationToken);
            return Ok(lista);
        }

        /// <summary>
        /// Lista los PEAs formulados por otros docentes en el período seleccionado.
        /// Permite apoyo intercurricular y co-diseño colegiado entre profesores.
        /// La firma de elaboración se mantiene estricta y exclusiva del docente titular asignado.
        /// </summary>
        [HttpGet("otros-docentes")]
        public async Task<IActionResult> GetPeasOtrosDocentes(
            [FromQuery] string? idPeriodo = null,
            [FromQuery] int? idCarrera = null,
            CancellationToken cancellationToken = default)
        {
            var identifier = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (string.IsNullOrEmpty(identifier))
                return Unauthorized(new { message = "No se pudo identificar la sesión del usuario." });

            var lista = await _peaService.ListarPeasOtrosDocentesAsync(idPeriodo, idCarrera, identifier, cancellationToken);
            return Ok(lista);
        }

        [HttpPost("colaboraciones/solicitar")]
        public async Task<IActionResult> SolicitarColaboracion(
            [FromBody] SolicitarColaboracionDto dto,
            CancellationToken cancellationToken = default)
        {
            var identifier = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (string.IsNullOrEmpty(identifier))
                return Unauthorized(new { message = "No se pudo identificar la sesión del usuario." });

            try
            {
                var result = await _peaService.SolicitarColaboracionAsync(dto, identifier, cancellationToken);
                return Ok(result);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.Message });
            }
        }

        [HttpPost("colaboraciones/{uuid}/responder")]
        public async Task<IActionResult> ResponderColaboracion(
            string uuid,
            [FromBody] ResponderColaboracionDto req,
            CancellationToken cancellationToken = default)
        {
            var identifier = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (string.IsNullOrEmpty(identifier))
                return Unauthorized(new { message = "No se pudo identificar la sesión del usuario." });

            try
            {
                var ok = await _peaService.ResponderColaboracionAsync(uuid, req.Aceptar, identifier, req.Motivo, cancellationToken);
                return Ok(new { success = ok });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.Message });
            }
        }

        [HttpPost("colaboraciones/{uuid}/cancelar")]
        public async Task<IActionResult> CancelarSolicitudColaboracion(
            string uuid,
            CancellationToken cancellationToken = default)
        {
            var identifier = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (string.IsNullOrEmpty(identifier))
                return Unauthorized(new { message = "No se pudo identificar la sesión del usuario." });

            try
            {
                var ok = await _peaService.CancelarSolicitudColaboracionAsync(uuid, identifier, cancellationToken);
                return Ok(new { success = ok });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.Message });
            }
        }

        [HttpGet("colaboraciones/mis-solicitudes")]
        public async Task<IActionResult> GetMisSolicitudesColaboracion(CancellationToken cancellationToken = default)
        {
            var identifier = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (string.IsNullOrEmpty(identifier))
                return Unauthorized(new { message = "No se pudo identificar la sesión del usuario." });

            var lista = await _peaService.ListarMisSolicitudesColaboracionAsync(identifier, cancellationToken);
            return Ok(lista);
        }

        [HttpGet("colaboraciones/recibidas")]
        public async Task<IActionResult> GetSolicitudesRecibidas(CancellationToken cancellationToken = default)
        {
            var identifier = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (string.IsNullOrEmpty(identifier))
                return Unauthorized(new { message = "No se pudo identificar la sesión del usuario." });

            var lista = await _peaService.ListarSolicitudesRecibidasAsync(identifier, cancellationToken);
            return Ok(lista);
        }


        [HttpPost]
        public async Task<IActionResult> Guardar([FromBody] PeaDto dto)
        {
            if (dto == null) return BadRequest("El cuerpo del PEA no puede ser nulo.");
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            var result = await _peaService.GuardarPeaAsync(dto, userId);
            return Ok(result);
        }

        [HttpPost("desde-asignacion/{idAsignacion:int}")]
        public async Task<IActionResult> CrearDesdeAsignacion(int idAsignacion)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (string.IsNullOrWhiteSpace(userId))
                return Unauthorized(new { message = "No se pudo identificar al docente autenticado." });

            var result = await _peaService.CrearDesdeAsignacionAsync(idAsignacion, userId);
            return CreatedAtAction(nameof(GetById), new { id = result.IdPea }, result);
        }

        [HttpPatch("{id:int}/estado")]
        [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector,dosier_docente")]
        public async Task<IActionResult> CambiarEstado(int id, [FromBody] CambiarEstadoRequest req)
        {
            var userId = User.FindFirstValue("id_usuario") 
                      ?? User.FindFirstValue(ClaimTypes.NameIdentifier) 
                      ?? User.FindFirstValue("sub");
            var ok = await _peaService.CambiarEstadoAsync(id, req.NuevoEstado, req.Firma, userId, req.Motivo);
            if (!ok) return NotFound("No se pudo actualizar el estado del PEA.");
            return Ok(new { success = true });
        }

        [HttpPatch("uuid/{uuid}/estado")]
        [HttpPatch("{uuid:guid}/estado")]
        [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector,dosier_docente")]
        public async Task<IActionResult> CambiarEstadoByUuid(string uuid, [FromBody] CambiarEstadoRequest req)
        {
            var header = await _peaService.GetHeaderByUuidAsync(uuid);
            if (header == null) return NotFound($"No se encontró el PEA con UUID {uuid}");

            var userId = User.FindFirstValue("id_usuario") 
                      ?? User.FindFirstValue(ClaimTypes.NameIdentifier) 
                      ?? User.FindFirstValue("sub");
            var ok = await _peaService.CambiarEstadoAsync(header.Value.IdPea, req.NuevoEstado, req.Firma, userId, req.Motivo);
            if (!ok) return NotFound("No se pudo actualizar el estado del PEA.");
            return Ok(new { success = true });
        }

        /// <summary>
        /// Firma electrónica oficial del PEA (Ley 67 Ecuador).
        /// Conecta con el subsistema criptográfico transversal (HMAC-SHA256 y FirmaEC P12).
        /// Valida roles y pertenencia institucional de forma estricta por etapa.
        /// </summary>
        [HttpPost("{id:int}/firmar")]
        public async Task<IActionResult> Firmar(int id, [FromBody] FirmarPeaDto dto)
        {
            var userIdStr = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier) 
                ?? User.FindFirstValue("sub");

            if (string.IsNullOrEmpty(userIdStr) || !int.TryParse(userIdStr, out int idUsuario))
                return Unauthorized(new { message = "Sesión inválida o identificador de usuario no encontrado." });

            var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1";
            var userAgent = Request.Headers["User-Agent"].ToString();

            var resultado = await _peaService.FirmarPeaAsync(id, idUsuario, dto, ip, userAgent);
            return Ok(resultado);
        }

        [HttpPost("uuid/{uuid}/firmar")]
        [HttpPost("{uuid:guid}/firmar")]
        public async Task<IActionResult> FirmarByUuid(string uuid, [FromBody] FirmarPeaDto dto)
        {
            var header = await _peaService.GetHeaderByUuidAsync(uuid);
            if (header == null) return NotFound($"No se encontró el PEA con UUID {uuid}");

            var userIdStr = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier) 
                ?? User.FindFirstValue("sub");

            if (string.IsNullOrEmpty(userIdStr) || !int.TryParse(userIdStr, out int idUsuario))
                return Unauthorized(new { message = "Sesión inválida o identificador de usuario no encontrado." });

            var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1";
            var userAgent = Request.Headers["User-Agent"].ToString();

            var resultado = await _peaService.FirmarPeaAsync(header.Value.IdPea, idUsuario, dto, ip, userAgent);
            return Ok(resultado);
        }

        [HttpPost("{id}/clonar")]
        [Authorize(Roles = "dosier_admin,dosier_docente,dosier_coord_carrera")]
        public async Task<IActionResult> Clonar(int id, [FromQuery] string nuevoPeriodo)
        {
            if (string.IsNullOrEmpty(nuevoPeriodo)) return BadRequest("Debe especificar el nuevo período académico.");
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            var clonado = await _peaService.ClonarPeaPeriodoAsync(id, nuevoPeriodo, userId);
            return Ok(clonado);
        }

        // =====================================================================
        // ENDPOINTS DE OBSERVACIONES Y WORKFLOW COLEGIADO
        // =====================================================================

        [HttpGet("{id:int}/observaciones")]
        public async Task<IActionResult> GetObservaciones(int id)
        {
            var pea = await _peaService.GetByIdAsync(id);
            if (pea == null) return NotFound($"No se encontró el PEA con id {id}");

            bool isReviewer = User.IsInRole("dosier_admin") 
                           || User.IsInRole("dosier_coord_carrera") 
                           || User.IsInRole("dosier_coord_acad") 
                           || User.IsInRole("dosier_vicerrector")
                           || User.FindFirst("es_admin")?.Value == "true"
                           || User.HasClaim("es_admin", "true");

            if (!isReviewer && pea.Estado != "Observado" && pea.Estado != "Corregido")
            {
                return Ok(new List<dosier_application.Curriculum.Dtos.PeaObservacionDto>());
            }

            var list = await _peaService.GetObservacionesByPeaAsync(id);
            return Ok(list);
        }

        [HttpGet("uuid/{uuid}/observaciones")]
        [HttpGet("{uuid:guid}/observaciones")]
        public async Task<IActionResult> GetObservacionesByUuid(string uuid)
        {
            var header = await _peaService.GetHeaderByUuidAsync(uuid);
            if (header == null) return NotFound($"No se encontró el PEA con UUID {uuid}");

            bool isReviewer = User.IsInRole("dosier_admin") 
                           || User.IsInRole("dosier_coord_carrera") 
                           || User.IsInRole("dosier_coord_acad") 
                           || User.IsInRole("dosier_vicerrector")
                           || User.FindFirst("es_admin")?.Value == "true"
                           || User.HasClaim("es_admin", "true");

            if (!isReviewer && header.Value.Estado != "Observado" && header.Value.Estado != "Corregido")
            {
                return Ok(new List<dosier_application.Curriculum.Dtos.PeaObservacionDto>());
            }

            var list = await _peaService.GetObservacionesByPeaAsync(header.Value.IdPea);
            return Ok(list);
        }

        [HttpPost("{id:int}/observaciones")]
        [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
        public async Task<IActionResult> AgregarObservacion(int id, [FromBody] AgregarObservacionRequest req)
        {
            if (string.IsNullOrWhiteSpace(req.Texto)) return BadRequest("El texto de la observación no puede estar vacío.");
            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int? idUserInt = int.TryParse(userId, out int u) ? u : null;

            var obs = await _peaService.AgregarObservacionAsync(id, req.RolObservador ?? "CoordinadorCarrera", req.SeccionAfectada ?? "General", req.Texto, idUserInt);
            return Ok(obs);
        }

        [HttpPost("uuid/{uuid}/observaciones")]
        [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
        public async Task<IActionResult> AgregarObservacionByUuid(string uuid, [FromBody] AgregarObservacionRequest req)
        {
            if (string.IsNullOrWhiteSpace(req.Texto)) return BadRequest("El texto de la observación no puede estar vacío.");

            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int? idUserInt = int.TryParse(userId, out int u) ? u : null;

            var obs = await _peaService.AgregarObservacionByUuidAsync(uuid, req.RolObservador ?? "CoordinadorCarrera", req.SeccionAfectada ?? "General", req.Texto, idUserInt);
            return Ok(obs);
        }

        [HttpPatch("observaciones/{idObs:int}/subsanar")]
        [Authorize(Roles = "dosier_admin,dosier_docente")]
        public async Task<IActionResult> SubsanarObservacion(int idObs, [FromBody] SubsanarObservacionRequest req)
        {
            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int? idUserInt = int.TryParse(userId, out int u) ? u : null;

            var ok = await _peaService.SubsanarObservacionAsync(idObs, req.RespuestaDocente, idUserInt);
            if (!ok) return NotFound("No se encontró la observación.");
            return Ok(new { success = true });
        }

        [HttpDelete("observaciones/{idObs:int}")]
        [Authorize(Roles = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector")]
        public async Task<IActionResult> EliminarObservacion(int idObs)
        {
            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int? idUserInt = int.TryParse(userId, out int u) ? u : null;

            var ok = await _peaService.EliminarObservacionAsync(idObs, idUserInt);
            if (!ok) return NotFound("No se encontró la observación a eliminar.");
            return Ok(new { success = true });
        }

        [HttpGet("{id:int}/trazabilidad")]
        public async Task<IActionResult> GetTrazabilidad(int id)
        {
            var list = await _peaService.GetTrazabilidadByPeaAsync(id);
            return Ok(list);
        }

        [HttpGet("uuid/{uuid}/trazabilidad")]
        [HttpGet("{uuid:guid}/trazabilidad")]
        public async Task<IActionResult> GetTrazabilidadByUuid(string uuid)
        {
            var header = await _peaService.GetHeaderByUuidAsync(uuid);
            if (header == null) return NotFound($"No se encontró el PEA con UUID {uuid}");
            var list = await _peaService.GetTrazabilidadByPeaAsync(header.Value.IdPea);
            return Ok(list);
        }

        [HttpPost("uuid/{uuid}/trazabilidad")]
        [HttpPost("{uuid:guid}/trazabilidad")]
        public async Task<IActionResult> RegistrarEventoTrazabilidad(string uuid, [FromBody] RegistrarEventoPeaDto dto)
        {
            var header = await _peaService.GetHeaderByUuidAsync(uuid);
            if (header == null) return NotFound($"No se encontró el PEA con UUID {uuid}");

            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int? idUserInt = int.TryParse(userId, out int u) ? u : null;

            await _peaService.RegistrarEventoTrazabilidadAsync(header.Value.IdPea, dto.Accion, dto.Detalle, idUserInt);
            return Ok(new { success = true });
        }

        [HttpGet("ai/config")]
        public async Task<IActionResult> GetAiConfig(CancellationToken ct)
        {
            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int idUserInt = int.TryParse(userId, out int u) ? u : 0;

            var status = await _peaAiService.GetConfigStatusAsync(idUserInt, ct);
            return Ok(status);
        }

        [HttpPost("ai/config")]
        public async Task<IActionResult> SaveAiConfig([FromBody] SavePeaAiConfigRequestDto req, CancellationToken ct)
        {
            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int idUserInt = int.TryParse(userId, out int u) ? u : 0;
            if (idUserInt <= 0)
            {
                return Unauthorized(new { message = "Usuario no identificado." });
            }

            bool isAdmin = User.IsInRole("dosier_admin") || User.HasClaim("es_admin", "true");
            var status = await _peaAiService.SaveConfigAsync(idUserInt, isAdmin, req, ct);
            return Ok(status);
        }

        [HttpPost("uuid/{uuid}/ai/generar")]
        [HttpPost("{uuid}/ai/generar")]
        public async Task<IActionResult> GenerarBorradorAi(
            string uuid,
            [FromBody] GeneratePeaDraftRequestDto req,
            CancellationToken ct)
        {
            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int idUserInt = int.TryParse(userId, out int u) ? u : 0;
            if (idUserInt <= 0)
            {
                return Unauthorized(new { message = "Usuario no identificado." });
            }

            try
            {
                var draft = await _peaAiService.GenerateDraftAsync(uuid, idUserInt, req ?? new GeneratePeaDraftRequestDto(), ct);
                return Ok(draft);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { message = ex.Message });
            }
            catch (TimeoutException ex)
            {
                return StatusCode(504, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("uuid/{uuid}/ai/revisar")]
        [HttpPost("{uuid}/ai/revisar")]
        public async Task<IActionResult> AnalizarRevisionAi(
            string uuid,
            [FromBody] AnalyzePeaReviewRequestDto req,
            CancellationToken ct)
        {
            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int idUserInt = int.TryParse(userId, out int u) ? u : 0;
            if (idUserInt <= 0)
            {
                return Unauthorized(new { message = "Usuario no identificado." });
            }

            try
            {
                var analysis = await _peaAiService.AnalyzeForReviewAsync(uuid, idUserInt, req ?? new AnalyzePeaReviewRequestDto(), ct);
                return Ok(analysis);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { message = ex.Message });
            }
            catch (TimeoutException ex)
            {
                return StatusCode(504, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("uuid/{uuid}/importar-documento")]
        [HttpPost("{uuid}/importar-documento")]
        [HttpPost("uuid/{uuid}/ai/importar-archivo")]
        [HttpPost("{uuid}/ai/importar-archivo")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(20 * 1024 * 1024)]
        public async Task<IActionResult> ImportarDocumentoPea(
            string uuid,
            IFormFile? file,
            [FromForm(Name = "custom_instructions")] string? customInstructions,
            [FromForm(Name = "provider")] string? provider,
            [FromForm(Name = "model")] string? model,
            [FromForm(Name = "base_url_override")] string? baseUrlOverride,
            [FromForm(Name = "api_key_override")] string? apiKeyOverride,
            [FromForm(Name = "current_horas_cd")] decimal? currentHorasCd,
            [FromForm(Name = "current_horas_ape")] decimal? currentHorasApe,
            [FromForm(Name = "current_horas_ta")] decimal? currentHorasTa,
            [FromForm(Name = "current_total_horas")] decimal? currentTotalHoras,
            CancellationToken ct)
        {
            if (file == null || file.Length == 0)
            {
                return BadRequest(new { message = "Debe seleccionar un archivo digital (.pdf o .docx) válido." });
            }

            if (file.Length > 15 * 1024 * 1024)
            {
                return BadRequest(new { message = "El archivo supera el tamaño máximo permitido de 15 MB." });
            }

            var userId = User.FindFirstValue("id_usuario")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub");
            int idUserInt = int.TryParse(userId, out int u) ? u : 0;

            try
            {
                using var ms = new MemoryStream();
                await file.CopyToAsync(ms, ct);

                var importRequest = new ImportPeaDocumentRequestDto
                {
                    FileName = file.FileName,
                    ContentType = file.ContentType ?? string.Empty,
                    FileBytes = ms.ToArray(),
                    CustomInstructions = customInstructions,
                    Provider = provider,
                    Model = model,
                    BaseUrlOverride = baseUrlOverride,
                    ApiKeyOverride = apiKeyOverride,
                    CurrentHorasCD = currentHorasCd,
                    CurrentHorasAPE = currentHorasApe,
                    CurrentHorasTA = currentHorasTa,
                    CurrentTotalHoras = currentTotalHoras
                };

                var draft = await _peaExtractorService.ExtractAndMapDocumentAsync(uuid, idUserInt, importRequest, ct);
                return Ok(draft);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpGet("dossier-pdf")]
        [Authorize(Roles = "dosier_admin,dosier_vicerrector,dosier_coord_acad")]
        public async Task<IActionResult> DescargarDossierInstitucionalPdf(
            [FromQuery] string? idPeriodo = null,
            [FromQuery] int? idCarrera = null,
            System.Threading.CancellationToken ct = default)
        {
            if (_dossierExportService == null)
                return StatusCode(503, new { error = "El servicio de compilación de dossier PDF no está disponible." });

            try
            {
                var usuarioEmisor = User.FindFirstValue("nombre")
                    ?? User.FindFirstValue(ClaimTypes.Name)
                    ?? User.Identity?.Name
                    ?? "Vicerrectorado Académico";

                var resultado = await _dossierExportService.CompilarDossierPeriodoAsync(
                    idPeriodo,
                    idCarrera,
                    usuarioEmisor,
                    ct);

                return File(resultado.PdfBytes, "application/pdf", resultado.FileName);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error al compilar el dossier institucional PDF para el período {Periodo}.", idPeriodo);
                return StatusCode(500, new { error = "No se pudo compilar el dossier institucional PDF." });
            }
        }

        [HttpPost("descarga-lote")]
        [Authorize(Roles = "dosier_admin,dosier_vicerrector,dosier_coord_acad,dosier_coord_carrera")]
        public async Task<IActionResult> DescargarLote(
            [FromBody] DescargaLotePeaRequestDto request,
            System.Threading.CancellationToken ct = default)
        {
            if (_dossierExportService == null)
                return StatusCode(503, new { error = "El servicio de exportación en lote no está disponible." });

            try
            {
                var usuarioEmisor = User.FindFirstValue("nombre")
                    ?? User.FindFirstValue(ClaimTypes.Name)
                    ?? User.Identity?.Name
                    ?? "Autoridad DOSIER";

                IReadOnlyCollection<int>? allowedCarreras = null;
                bool isTransversal = User.IsInRole("dosier_admin")
                    || User.IsInRole("dosier_vicerrector")
                    || User.IsInRole("dosier_coord_acad");

                if (!isTransversal && User.IsInRole("dosier_coord_carrera"))
                {
                    var idSigafi = User.FindFirstValue("id_sigafi")
                        ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                        ?? User.FindFirstValue("sub");

                    var autoridadResolver = HttpContext.RequestServices.GetService<IAutoridadCurricularResolver>();
                    if (autoridadResolver != null && !string.IsNullOrWhiteSpace(idSigafi))
                    {
                        allowedCarreras = await autoridadResolver.GetCarrerasCoordinadasAsync(idSigafi, request.IdPeriodo, ct);
                    }
                    else
                    {
                        allowedCarreras = Array.Empty<int>();
                    }
                }

                var result = await _dossierExportService.ExportarLoteAsync(request, usuarioEmisor, allowedCarreras, ct);
                Response.Headers["X-Batch-Total-Documents"] = result.TotalDocumentos.ToString();
                return File(result.FileBytes, result.ContentType, result.FileName);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { error = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error al exportar documentos en lote.");
                return StatusCode(500, new { error = "No se pudo generar la descarga en lote." });
            }
        }
    }

    public class CambiarEstadoRequest
    {
        private string _nuevoEstado = string.Empty;

        [System.Text.Json.Serialization.JsonPropertyName("nuevoEstado")]
        public string NuevoEstado
        {
            get => !string.IsNullOrWhiteSpace(_nuevoEstado) ? _nuevoEstado : (NuevoEstadoSnake ?? string.Empty);
            set => _nuevoEstado = value;
        }

        [System.Text.Json.Serialization.JsonPropertyName("nuevo_estado")]
        public string? NuevoEstadoSnake { get; set; }

        public string? Firma { get; set; }
        public string? Motivo { get; set; }
    }

    public class AgregarObservacionRequest
    {
        public string? RolObservador { get; set; }
        public string? SeccionAfectada { get; set; }
        public string Texto { get; set; } = string.Empty;
    }

    public class SubsanarObservacionRequest
    {
        public string RespuestaDocente { get; set; } = string.Empty;
    }
}
