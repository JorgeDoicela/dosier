using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using dosier_application.Common.Dtos;
using dosier_application.Common.Interfaces;

namespace dosier_api.Controllers
{
    [ApiController]
    [Route("api/catalogs")]
    public class CatalogsController : ControllerBase
    {
        private readonly ICatalogsService _catalogsService;

        public CatalogsController(ICatalogsService catalogsService)
        {
            _catalogsService = catalogsService;
        }

        [HttpGet("config-general")]
        public async Task<IActionResult> GetConfigGeneral([FromQuery] string? prefix = null)
        {
            var data = await _catalogsService.GetConfigGeneralAsync(prefix);
            return Ok(data);
        }

        [HttpGet("carreras")]
        public async Task<IActionResult> GetCarreras()
        {
            var data = await _catalogsService.GetCarrerasAsync();
            return Ok(data);
        }

        /// <summary>
        /// Devuelve las carreras vinculadas al usuario autenticado en el periodo académico activo.
        /// </summary>
        [HttpGet("mi-carrera")]
        [Authorize]
        public async Task<IActionResult> GetMiCarrera()
        {
            var idReferencia = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;
            if (string.IsNullOrWhiteSpace(idReferencia))
                return Unauthorized();

            var careers = await _catalogsService.GetMiCarreraAsync(idReferencia);
            return Ok(careers);
        }

        private const string RolesGestionPeriodos = "dosier_admin,DOSIER_ADMIN,dosier_vicerrector,DOSIER_VICERRECTOR";

        // --- CRUD Periodos Académicos ---
        [HttpGet("periodos")]
        public async Task<IActionResult> GetPeriodos([FromQuery] bool todos = false)
        {
            var data = await _catalogsService.GetPeriodosAsync(incluirTodos: todos);
            return Ok(data);
        }

        [HttpGet("periodos/config")]
        [Authorize(Roles = RolesGestionPeriodos)]
        public async Task<IActionResult> GetPeriodosConfig()
        {
            var config = await _catalogsService.GetPeriodosVisibilidadConfigAsync();
            return Ok(config);
        }

        [HttpPut("periodos/config")]
        [Authorize(Roles = RolesGestionPeriodos)]
        public async Task<IActionResult> UpdatePeriodosConfig([FromBody] PeriodosVisibilidadConfigDto model)
        {
            var userIdStr = User.FindFirst("id_usuario")?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;
            int? idActor = int.TryParse(userIdStr, out int parsed) ? parsed : null;

            var result = await _catalogsService.UpdatePeriodosVisibilidadConfigAsync(model, idActor);
            return Ok(result);
        }

        [HttpPost("periodos")]
        [Authorize(Roles = RolesGestionPeriodos)]
        public async Task<IActionResult> CreatePeriodo([FromBody] PeriodoMutationDto model)
        {
            var result = await _catalogsService.CreatePeriodoAsync(model);
            return Created($"/api/catalogs/periodos/{result.IdPeriodo}", result);
        }

        [HttpPut("periodos/{id}")]
        [Authorize(Roles = RolesGestionPeriodos)]
        public async Task<IActionResult> UpdatePeriodo(string id, [FromBody] PeriodoMutationDto model)
        {
            var result = await _catalogsService.UpdatePeriodoAsync(id, model);
            if (result == null) return NotFound();
            return Ok(result);
        }

        [HttpDelete("periodos/{id}")]
        [Authorize(Roles = RolesGestionPeriodos)]
        public async Task<IActionResult> TogglePeriodo(string id)
        {
            var result = await _catalogsService.TogglePeriodoAsync(id);
            if (result == null) return NotFound();
            return Ok(result);
        }

        [HttpGet("workflow/estados")]
        public async Task<IActionResult> GetWorkflowEstados()
        {
            var data = await _catalogsService.GetWorkflowEstadosAsync();
            return Ok(data);
        }
    }
}
