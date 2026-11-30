using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace dosier_application.Curriculum.Dtos
{
    // =========================================================================
    // DTOs DE LECTURA — PANEL DE GOBERNANZA CURRICULAR DE CARRERA
    // =========================================================================

    public class MallaCarreraDto
    {
        public int IdMalla { get; set; }
        public int IdCarrera { get; set; }
        public string Descripcion { get; set; } = string.Empty;
        public int? Vigencia { get; set; }
        public bool Activa { get; set; }
        public int TotalAsignaturas { get; set; }
        public bool TienePerfilEgreso { get; set; }
        public int TotalRdas { get; set; }
    }

    public class CarreraGestionableDto
    {
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public string? AliasCarrera { get; set; }
        public string? CodigoCarrera { get; set; }
        public string? CoordinadorNombre { get; set; }
        public List<MallaCarreraDto> Mallas { get; set; } = new List<MallaCarreraDto>();
    }

    public class TipoAsignaturaOpcionDto
    {
        public int IdTipoAsignatura { get; set; }
        public string Nombre { get; set; } = string.Empty;
    }

    public class PrerequisitoMallaItemDto
    {
        public int IdAsignatura { get; set; }
        public string? Codigo { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
    }

    public class AsignaturaMallaCurricularDto
    {
        public int IdAsignatura { get; set; }
        public int IdDetalleMalla { get; set; }
        public string? Codigo { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
        public int IdNivel { get; set; }
        public string Semestre { get; set; } = string.Empty;
        public int Creditos { get; set; }
        public int Horas { get; set; }
        public int HorasDocente { get; set; }
        public decimal HorasPracticoExperimental { get; set; }
        public decimal HorasAutonomas { get; set; }
        public int IdTipoAsignatura { get; set; }
        public string? UnidadOrganizacion { get; set; }
        public List<PrerequisitoMallaItemDto> Prerrequisitos { get; set; } = new List<PrerequisitoMallaItemDto>();
    }

    public class ActualizarMateriaMallaSigafiRequest
    {
        [Range(1, int.MaxValue)]
        public int IdCarrera { get; set; }

        [Range(1, int.MaxValue)]
        public int IdMalla { get; set; }

        [Range(1, int.MaxValue)]
        public int IdDetalleMalla { get; set; }

        [MaxLength(45, ErrorMessage = "El código de la asignatura no puede exceder 45 caracteres.")]
        public string? CodigoAsignatura { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Debe seleccionar una unidad de organización curricular válida.")]
        public int IdTipoAsignatura { get; set; }

        [Range(0, 1000)]
        public int HorasDocente { get; set; }

        [Range(0, 1000)]
        public decimal HorasPracticoExperimental { get; set; }

        public List<int> PrerrequisitosIds { get; set; } = new List<int>();
    }

    public class ModalidadCarreraOpcionDto
    {
        public int IdModalidad { get; set; }
        public string Nombre { get; set; } = string.Empty;
        public string? Sufijo { get; set; }
        public bool Activa { get; set; }
    }

    public class DatosSigafiCarreraDto
    {
        public string? CodigoCases { get; set; }
        public string? AliasCarrera { get; set; }
        public int? NumeroCreditos { get; set; }
        public string? DirectorCarrera { get; set; }
        public List<string> ModalidadesActivas { get; set; } = new List<string>();
        public List<ModalidadCarreraOpcionDto> ModalidadesCatalogo { get; set; } = new List<ModalidadCarreraOpcionDto>();
    }

    public class ActualizarDatosSigafiCarreraRequest
    {
        [Range(1, int.MaxValue, ErrorMessage = "Debe especificar una carrera válida.")]
        public int IdCarrera { get; set; }

        [MaxLength(20, ErrorMessage = "El código CACES no puede exceder 20 caracteres en SIGAFI.")]
        public string? CodigoCases { get; set; }

        [MaxLength(5, ErrorMessage = "La sigla/alias no puede exceder 5 caracteres en SIGAFI.")]
        public string? AliasCarrera { get; set; }

        [Range(0, 500, ErrorMessage = "El número de créditos debe estar entre 0 y 500.")]
        public int? NumeroCreditos { get; set; }

        [MaxLength(100, ErrorMessage = "El nombre del director no puede exceder 100 caracteres.")]
        public string? DirectorCarrera { get; set; }

        public List<int> ModalidadesIds { get; set; } = new List<int>();
    }

    public class GobernanzaCarreraResumenDto
    {
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public string? CodigoCarrera { get; set; }
        public int IdMalla { get; set; }
        public string DescripcionMalla { get; set; } = string.Empty;
        public DatosSigafiCarreraDto DatosSigafi { get; set; } = new DatosSigafiCarreraDto();
        public PerfilEgresoDto? PerfilEgreso { get; set; }
        public List<AsignaturaMallaCurricularDto> Asignaturas { get; set; } = new List<AsignaturaMallaCurricularDto>();
        public List<TipoAsignaturaOpcionDto> TiposAsignaturaCatalogo { get; set; } = new List<TipoAsignaturaOpcionDto>();
        public List<AsignaturaResultadoPerfilDto> Tributaciones { get; set; } = new List<AsignaturaResultadoPerfilDto>();
    }

    public class RdaOficialPeaItemDto
    {
        public int IdResultadoPerfil { get; set; }
        public string Codigo { get; set; } = string.Empty;
        public string Descripcion { get; set; } = string.Empty;
        public int Orden { get; set; }
        public bool TributaAsignatura { get; set; }
        public string? NivelAporte { get; set; }
    }

    public class RdasOficialesPeaResponseDto
    {
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public int IdMalla { get; set; }
        public string? DescripcionPerfilEgreso { get; set; }
        public List<RdaOficialPeaItemDto> Resultados { get; set; } = new List<RdaOficialPeaItemDto>();
    }

    // =========================================================================
    // DTOs DE ESCRITURA (REQUESTS VALIDADOS)
    // =========================================================================

    public class GuardarPerfilEgresoRequest
    {
        [Range(1, int.MaxValue, ErrorMessage = "Debe especificar una carrera válida.")]
        public int IdCarrera { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Debe especificar una malla válida.")]
        public int IdMalla { get; set; }

        [Required(ErrorMessage = "La versión es obligatoria.")]
        [MaxLength(20)]
        public string Version { get; set; } = "1.0";

        [Required(ErrorMessage = "La descripción general del perfil de egreso es obligatoria.")]
        public string DescripcionGeneral { get; set; } = string.Empty;

        public bool Activo { get; set; } = true;
    }

    public class GuardarResultadoPerfilRequest
    {
        public int? IdResultadoPerfil { get; set; }

        [Required(ErrorMessage = "El código del resultado de aprendizaje es obligatorio.")]
        [MaxLength(50)]
        public string Codigo { get; set; } = string.Empty;

        [Required(ErrorMessage = "La descripción del resultado de aprendizaje es obligatoria.")]
        public string Descripcion { get; set; } = string.Empty;

        [Range(1, 999)]
        public int Orden { get; set; } = 1;
    }

    public class ReordenarResultadosPerfilRequest
    {
        [Required]
        public List<int> IdsOrdenados { get; set; } = new List<int>();
    }

    public class ToggleTributacionCellRequest
    {
        [Range(1, int.MaxValue)]
        public int IdCarrera { get; set; }

        [Range(1, int.MaxValue)]
        public int IdMalla { get; set; }

        [Range(1, int.MaxValue)]
        public int IdAsignatura { get; set; }

        [Range(1, int.MaxValue)]
        public int IdResultadoPerfil { get; set; }

        /// <summary>
        /// Valores permitidos: "Introductorio", "Medio", "Avanzado".
        /// Si es null o vacío, elimina la relación de tributación.
        /// </summary>
        [MaxLength(20)]
        public string? NivelAporte { get; set; }
    }

    public class TributacionItemRequest
    {
        [Range(1, int.MaxValue)]
        public int IdResultadoPerfil { get; set; }

        [Required]
        [MaxLength(20)]
        public string NivelAporte { get; set; } = "Medio";
    }

    public class GuardarTributacionAsignaturaRequest
    {
        [Range(1, int.MaxValue)]
        public int IdCarrera { get; set; }

        [Range(1, int.MaxValue)]
        public int IdMalla { get; set; }

        [Range(1, int.MaxValue)]
        public int IdAsignatura { get; set; }

        [Required]
        public List<TributacionItemRequest> Items { get; set; } = new List<TributacionItemRequest>();
    }
}
