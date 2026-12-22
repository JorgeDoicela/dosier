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
        private const string RolesGestionCarrera = "dosier_admin,dosier_coord_carrera,dosier_coord_acad,dosier_vicerrector";
        private const string RolesAutoridadEstructural = "dosier_admin,dosier_vicerrector";
        private const string RolesGestionAutoridades = "dosier_admin,dosier_vicerrector,dosier_coord_acad";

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
            return User.IsInRole("dosier_admin")
                || User.IsInRole("dosier_coord_acad")
                || User.IsInRole("dosier_vicerrector")
                || string.Equals(User.FindFirstValue("administrador"), "true", StringComparison.OrdinalIgnoreCase);
        }

        private bool EsAutoridadEstructural()
        {
            return User.IsInRole("dosier_admin")
                || User.IsInRole("dosier_vicerrector")
                || string.Equals(User.FindFirstValue("administrador"), "true", StringComparison.OrdinalIgnoreCase);
        }

        [HttpGet("mis-carreras")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> GetMisCarreras([FromQuery] bool incluirInactivas = false)
        {
            var idUsuario = ObtenerIdUsuario();
            var puedeVerInactivas = incluirInactivas && EsAutoridadEstructural();
            var list = await _gestionCarreraService.GetCarrerasGestionablesAsync(idUsuario, EsSuperAutoridad(), puedeVerInactivas);
            return Ok(list);
        }

        [HttpGet("modalidades")]
        [Authorize(Roles = RolesGestionCarrera)]
        public async Task<IActionResult> GetCatalogoModalidades()
        {
            var modalidades = await _gestionCarreraService.GetCatalogoModalidadesAsync();
            return Ok(modalidades);
        }

        [HttpPost("carreras")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> CrearCarrera([FromBody] CrearCarreraSigafiRequest request)
        {
            try
            {
                var creada = await _gestionCarreraService.CrearCarreraSigafiAsync(request, ObtenerIdUsuario());
                return CreatedAtAction(
                    nameof(GetResumenCarrera),
                    new { idCarrera = creada.IdCarrera },
                    creada);
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        [HttpPatch("{idCarrera:int}/estado")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> CambiarEstadoCarrera(int idCarrera, [FromBody] CambiarEstadoCarreraRequest request)
        {
            try
            {
                var actualizada = await _gestionCarreraService.CambiarEstadoCarreraSigafiAsync(
                    idCarrera,
                    request.Activa,
                    ObtenerIdUsuario());
                return Ok(actualizada);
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

        [HttpPost("{idCarrera:int}/mallas")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> CrearMalla(int idCarrera, [FromBody] CrearMallaSigafiRequest request)
        {
            try
            {
                var creada = await _gestionCarreraService.CrearMallaSigafiAsync(idCarrera, request, ObtenerIdUsuario());
                return CreatedAtAction(
                    nameof(GetResumenCarrera),
                    new { idCarrera, idMalla = creada.IdMalla },
                    creada);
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

        [HttpPut("{idCarrera:int}/mallas/{idMalla:int}")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> ActualizarMalla(
            int idCarrera,
            int idMalla,
            [FromBody] ActualizarMallaSigafiRequest request)
        {
            try
            {
                var actualizada = await _gestionCarreraService.ActualizarMallaSigafiAsync(
                    idCarrera,
                    idMalla,
                    request,
                    ObtenerIdUsuario());
                return Ok(actualizada);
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

        [HttpPatch("{idCarrera:int}/mallas/{idMalla:int}/activar")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> ActivarMalla(int idCarrera, int idMalla)
        {
            try
            {
                var activada = await _gestionCarreraService.ActivarMallaSigafiAsync(idCarrera, idMalla, ObtenerIdUsuario());
                return Ok(activada);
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

        [HttpGet("{idCarrera:int}/catalogos-malla")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> GetCatalogosMalla(int idCarrera, [FromQuery] string? q = null)
        {
            try
            {
                var catalogos = await _gestionCarreraService.GetCatalogosMallaCarreraAsync(idCarrera, q);
                return Ok(catalogos);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { error = ex.Message });
            }
        }

        [HttpPost("{idCarrera:int}/mallas/{idMalla:int}/materias")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> AgregarMateriaMalla(
            int idCarrera,
            int idMalla,
            [FromBody] AgregarMateriaMallaSigafiRequest request)
        {
            try
            {
                var creada = await _gestionCarreraService.AgregarMateriaMallaSigafiAsync(
                    idCarrera,
                    idMalla,
                    request,
                    ObtenerIdUsuario());
                return Ok(creada);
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

        [HttpDelete("{idCarrera:int}/mallas/{idMalla:int}/materias/{idDetalleMalla:int}")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> AnularMateriaMalla(int idCarrera, int idMalla, int idDetalleMalla)
        {
            try
            {
                var anulada = await _gestionCarreraService.AnularMateriaMallaSigafiAsync(
                    idCarrera,
                    idMalla,
                    idDetalleMalla,
                    ObtenerIdUsuario());
                if (!anulada)
                    return NotFound(new { error = "No se encontró la asignatura activa en la malla especificada." });

                return Ok(new { deleted = true, id_detalle_malla = idDetalleMalla });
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

        [HttpGet("candidatos-coordinador")]
        [Authorize(Roles = RolesGestionAutoridades)]
        public async Task<IActionResult> BuscarCandidatosCoordinador(
            [FromQuery] string? q = null,
            [FromQuery] string? idPeriodo = null)
        {
            var candidatos = await _gestionCarreraService.BuscarCandidatosCoordinadorAsync(q, idPeriodo);
            return Ok(candidatos);
        }

        [HttpPut("{idCarrera:int}/coordinador")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> DesignarCoordinadorCarrera(
            int idCarrera,
            [FromBody] DesignarCoordinadorCarreraRequest request)
        {
            try
            {
                var designado = await _gestionCarreraService.DesignarCoordinadorCarreraAsync(
                    idCarrera,
                    request,
                    ObtenerIdUsuario());
                return Ok(designado);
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

        [HttpGet("autoridades-periodo")]
        [Authorize(Roles = RolesGestionAutoridades)]
        public async Task<IActionResult> GetAutoridadesPorPeriodo([FromQuery] string? idPeriodo = null)
        {
            try
            {
                var resumen = await _gestionCarreraService.GetAutoridadesPorPeriodoAsync(idPeriodo);
                return Ok(resumen);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { error = ex.Message });
            }
        }

        [HttpPut("autoridades-periodo")]
        [Authorize(Roles = RolesGestionAutoridades)]
        public async Task<IActionResult> DesignarAutoridadPeriodo([FromBody] DesignarAutoridadPeriodoRequest request)
        {
            try
            {
                var designado = await _gestionCarreraService.DesignarAutoridadPeriodoAsync(
                    request,
                    ObtenerIdUsuario());
                return Ok(designado);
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
        }

        [HttpPost("autoridades-periodo/clonar")]
        [Authorize(Roles = RolesAutoridadEstructural)]
        public async Task<IActionResult> ClonarAutoridadesPeriodo([FromBody] ClonarAutoridadesPeriodoRequest request)
        {
            try
            {
                var resultado = await _gestionCarreraService.ClonarAutoridadesPeriodoAsync(
                    request,
                    ObtenerIdUsuario());
                return Ok(resultado);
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

        /// <summary>
        /// Consulta los resultados de aprendizaje oficiales de la carrera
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
