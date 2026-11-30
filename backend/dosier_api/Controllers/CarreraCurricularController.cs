using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using dosier_application.Curriculum.Dtos;
using dosier_application.Curriculum.Interfaces;

namespace dosier_api.Controllers
{
    [ApiController]
    [Route("api/carrera-curricular")]
    [Authorize]
    public class CarreraCurricularController : ControllerBase
    {
        private const string RolesGestionCarrera = "DOSIER_ADMIN,DOSIER_COORD_CARRERA,DOSIER_COORD_ACAD,DOSIER_VICERRECTOR";

        private readonly IGestionCarreraService _gestionCarreraService;

        public CarreraCurricularController(IGestionCarreraService gestionCarreraService)
        {
            _gestionCarreraService = gestionCarreraService;
        }

        private int ObtenerIdUsuario()
        {
            var raw = User.FindFirstValue("id_usuario")
                   ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                   ?? User.FindFirstValue("sub");
            return int.TryParse(raw, out var id) ? id : 0;
        }

        private bool EsSuperAutoridad()
        {
            return User.IsInRole("DOSIER_ADMIN")
                || User.IsInRole("DOSIER_COORD_ACAD")
                || User.IsInRole("DOSIER_VICERRECTOR")
                || string.Equals(User.FindFirstValue("administrador"), "true", StringComparison.OrdinalIgnoreCase);
        }

        [HttpGet("mis-carreras")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> GetMisCarreras()
        {
            var idUsuario = ObtenerIdUsuario();
            var list = await _gestionCarreraService.GetCarrerasGestionablesAsync(idUsuario, EsSuperAutoridad());
            return Ok(list);
        }

        [HttpGet("{idCarrera:int}/resumen")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> GetResumenCarrera(int idCarrera, [FromQuery] int? idMalla = null)
        {
            try
            {
                var resumen = await _gestionCarreraService.GetGobernanzaCarreraAsync(
                    idCarrera,
                    idMalla,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());

                if (resumen == null)
                    return NotFound(new { error = "No se encontró la carrera o una malla curricular registrada en SIGAFI." });

                return Ok(resumen);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
        }

        [HttpPut("perfil-egreso")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> GuardarPerfilEgreso([FromBody] GuardarPerfilEgresoRequest request)
        {
            try
            {
                var dto = await _gestionCarreraService.GuardarPerfilEgresoAsync(
                    request,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                return Ok(dto);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        [HttpPost("{idCarrera:int}/mallas/{idMalla:int}/rdas")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> GuardarResultadoPerfil(
            int idCarrera,
            int idMalla,
            [FromBody] GuardarResultadoPerfilRequest request)
        {
            try
            {
                var dto = await _gestionCarreraService.GuardarResultadoPerfilAsync(
                    idCarrera,
                    idMalla,
                    request,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                return Ok(dto);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        [HttpDelete("rdas/{idResultadoPerfil:int}")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> EliminarResultadoPerfil(int idResultadoPerfil)
        {
            try
            {
                var eliminado = await _gestionCarreraService.EliminarResultadoPerfilAsync(
                    idResultadoPerfil,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                if (!eliminado)
                    return NotFound(new { error = "No se encontró el resultado de aprendizaje especificado." });

                return Ok(new { deleted = true, id_resultado_perfil = idResultadoPerfil });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
        }

        [HttpPut("{idCarrera:int}/mallas/{idMalla:int}/rdas/reordenar")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> ReordenarResultados(
            int idCarrera,
            int idMalla,
            [FromBody] ReordenarResultadosPerfilRequest request)
        {
            try
            {
                var lista = await _gestionCarreraService.ReordenarResultadosPerfilAsync(
                    idCarrera,
                    idMalla,
                    request.IdsOrdenados,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                return Ok(lista);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
        }

        [HttpPut("datos-sigafi")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> ActualizarDatosSigafi([FromBody] ActualizarDatosSigafiCarreraRequest request)
        {
            try
            {
                var dto = await _gestionCarreraService.ActualizarDatosSigafiCarreraAsync(
                    request,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                return Ok(dto);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        [HttpPut("materia-sigafi")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> ActualizarMateriaSigafi([FromBody] ActualizarMateriaMallaSigafiRequest request)
        {
            try
            {
                var dto = await _gestionCarreraService.ActualizarMateriaMallaSigafiAsync(
                    request,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                return Ok(dto);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        [HttpPut("tributacion/celda")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> ToggleTributacion([FromBody] ToggleTributacionCellRequest request)
        {
            try
            {
                var dto = await _gestionCarreraService.ToggleTributacionAsync(
                    request,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                return Ok(new { activo = dto != null, relacion = dto });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        [HttpPut("tributacion/asignatura")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> GuardarTributacionAsignatura([FromBody] GuardarTributacionAsignaturaRequest request)
        {
            try
            {
                var lista = await _gestionCarreraService.GuardarTributacionAsignaturaAsync(
                    request,
                    ObtenerIdUsuario(),
                    EsSuperAutoridad());
                return Ok(lista);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { error = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        /// <summary>
        /// Consulta los RDAs oficiales de la carrera y la tributación específica de la asignatura
        /// para el editor colaborativo del PEA (Sección D). Accesible para todos los roles autenticados.
        /// </summary>
        [HttpGet("pea-rdas")]
        public async Task<IActionResult> GetRdasParaPea(
            [FromQuery] int idCarrera,
            [FromQuery] int? idMalla = null,
            [FromQuery] int? idAsignatura = null)
        {
            if (idCarrera <= 0)
                return BadRequest(new { error = "Debe indicar un idCarrera válido." });

            var data = await _gestionCarreraService.GetRdasOficialesParaPeaAsync(idCarrera, idMalla, idAsignatura);
            if (data == null)
                return NotFound(new { error = "No se encontró la carrera especificada." });

            return Ok(data);
        }
    }
}
