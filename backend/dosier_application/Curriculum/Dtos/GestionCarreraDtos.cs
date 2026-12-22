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
        public int? CreditosMinimo { get; set; }
        public int? CreditosMaximo { get; set; }
        public int? IdModalidad { get; set; }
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
        public bool Activa { get; set; } = true;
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
        public decimal HorasDocente { get; set; }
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

        [MaxLength(200, ErrorMessage = "El nombre de la asignatura no puede exceder 200 caracteres.")]
        public string? NombreAsignatura { get; set; }

        [MaxLength(30, ErrorMessage = "El código de la asignatura no puede exceder 30 caracteres en SIGAFI.")]
        public string? CodigoAsignatura { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Debe seleccionar un nivel o semestre válido.")]
        public int? IdNivel { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Debe seleccionar una unidad de organización curricular válida.")]
        public int IdTipoAsignatura { get; set; }

        [Range(0, 50, ErrorMessage = "Los créditos deben estar entre 0 y 50.")]
        public int? Creditos { get; set; }

        [Range(1, 1000, ErrorMessage = "El total de horas de la asignatura debe estar entre 1 y 1000.")]
        public int? Horas { get; set; }

        [Range(0, 1000)]
        public decimal HorasDocente { get; set; }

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
        public string NombreCarrera { get; set; } = string.Empty;
        public bool Activa { get; set; } = true;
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

        [MaxLength(100, ErrorMessage = "El nombre de la carrera no puede exceder 100 caracteres.")]
        public string? NombreCarrera { get; set; }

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
        public CoordinadorCarreraActualDto? CoordinadorActual { get; set; }
        public DatosSigafiCarreraDto DatosSigafi { get; set; } = new DatosSigafiCarreraDto();
        public PerfilEgresoDto? PerfilEgreso { get; set; }
        public List<AsignaturaMallaCurricularDto> Asignaturas { get; set; } = new List<AsignaturaMallaCurricularDto>();
        public List<TipoAsignaturaOpcionDto> TiposAsignaturaCatalogo { get; set; } = new List<TipoAsignaturaOpcionDto>();
        public List<NivelCarreraOpcionDto> NivelesCatalogo { get; set; } = new List<NivelCarreraOpcionDto>();
    }

    public class RdaOficialPeaItemDto
    {
        public int IdResultadoPerfil { get; set; }
        public string Codigo { get; set; } = string.Empty;
        public string Descripcion { get; set; } = string.Empty;
        public int Orden { get; set; }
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

    public class CrearCarreraSigafiRequest
    {
        [Required(ErrorMessage = "El nombre de la carrera es obligatorio.")]
        [MaxLength(100, ErrorMessage = "El nombre de la carrera no puede exceder 100 caracteres.")]
        public string NombreCarrera { get; set; } = string.Empty;

        [Required(ErrorMessage = "La sigla o alias de la carrera es obligatoria.")]
        [MaxLength(5, ErrorMessage = "La sigla/alias no puede exceder 5 caracteres en SIGAFI.")]
        public string AliasCarrera { get; set; } = string.Empty;

        [MaxLength(20, ErrorMessage = "El código CACES no puede exceder 20 caracteres en SIGAFI.")]
        public string? CodigoCases { get; set; }

        [Range(0, 500, ErrorMessage = "El número de créditos debe estar entre 0 y 500.")]
        public int? NumeroCreditos { get; set; }

        [MaxLength(100, ErrorMessage = "El nombre del director no puede exceder 100 caracteres.")]
        public string? DirectorCarrera { get; set; }

        [MinLength(1, ErrorMessage = "Debe seleccionar al menos una modalidad para la carrera.")]
        public List<int> ModalidadesIds { get; set; } = new List<int>();

        [Range(1, 10, ErrorMessage = "La duración en niveles debe estar entre 1 y 10 semestres.")]
        public int NumeroNiveles { get; set; } = 4;

        public bool CrearMallaInicial { get; set; } = true;

        [MaxLength(100, ErrorMessage = "La descripción de la malla inicial no puede exceder 100 caracteres.")]
        public string? DescripcionMallaInicial { get; set; }

        [Range(1, 20, ErrorMessage = "La vigencia de la malla debe estar entre 1 y 20.")]
        public int? VigenciaMallaInicial { get; set; }
    }

    public class CambiarEstadoCarreraRequest
    {
        public bool Activa { get; set; }
    }

    public class CrearMallaSigafiRequest
    {
        [Required(ErrorMessage = "La descripción de la malla curricular es obligatoria.")]
        [MaxLength(100, ErrorMessage = "La descripción de la malla no puede exceder 100 caracteres.")]
        public string Descripcion { get; set; } = string.Empty;

        [Range(1, 20, ErrorMessage = "La vigencia de la malla debe estar entre 1 y 20.")]
        public int? Vigencia { get; set; }

        [Range(0, 500, ErrorMessage = "Los créditos mínimos deben estar entre 0 y 500.")]
        public int? CreditosMinimo { get; set; }

        [Range(0, 500, ErrorMessage = "Los créditos máximos deben estar entre 0 y 500.")]
        public int? CreditosMaximo { get; set; }

        public int? IdModalidad { get; set; }

        public bool ActivarComoVigente { get; set; } = true;

        public int? IdMallaOrigenClonar { get; set; }
    }

    public class ActualizarMallaSigafiRequest
    {
        [Required(ErrorMessage = "La descripción de la malla curricular es obligatoria.")]
        [MaxLength(100, ErrorMessage = "La descripción de la malla no puede exceder 100 caracteres.")]
        public string Descripcion { get; set; } = string.Empty;

        [Range(1, 20, ErrorMessage = "La vigencia de la malla debe estar entre 1 y 20.")]
        public int? Vigencia { get; set; }

        [Range(0, 500, ErrorMessage = "Los créditos mínimos deben estar entre 0 y 500.")]
        public int? CreditosMinimo { get; set; }

        [Range(0, 500, ErrorMessage = "Los créditos máximos deben estar entre 0 y 500.")]
        public int? CreditosMaximo { get; set; }

        public int? IdModalidad { get; set; }
    }

    public class NivelCarreraOpcionDto
    {
        public int IdNivel { get; set; }
        public string Nombre { get; set; } = string.Empty;
        public string? AliasCurso { get; set; }
        public int Orden { get; set; }
    }

    public class AsignaturaCatalogoItemDto
    {
        public int IdAsignatura { get; set; }
        public string? Codigo { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
    }

    public class CatalogosMallaCarreraDto
    {
        public List<NivelCarreraOpcionDto> Niveles { get; set; } = new List<NivelCarreraOpcionDto>();
        public List<TipoAsignaturaOpcionDto> TiposAsignatura { get; set; } = new List<TipoAsignaturaOpcionDto>();
        public List<AsignaturaCatalogoItemDto> AsignaturasCatalogo { get; set; } = new List<AsignaturaCatalogoItemDto>();
    }

    public class AgregarMateriaMallaSigafiRequest
    {
        public int? IdAsignaturaExistente { get; set; }

        [MaxLength(200, ErrorMessage = "El nombre de la asignatura no puede exceder 200 caracteres.")]
        public string? NombreAsignatura { get; set; }

        [MaxLength(30, ErrorMessage = "El código de la asignatura no puede exceder 30 caracteres en SIGAFI.")]
        public string? CodigoAsignatura { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Debe seleccionar un nivel o semestre válido.")]
        public int IdNivel { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Debe seleccionar una unidad de organización curricular válida.")]
        public int IdTipoAsignatura { get; set; }

        [Range(0, 50, ErrorMessage = "Los créditos deben estar entre 0 y 50.")]
        public int Creditos { get; set; }

        [Range(1, 1000, ErrorMessage = "El total de horas de la asignatura debe estar entre 1 y 1000.")]
        public int Horas { get; set; }

        [Range(0, 1000)]
        public decimal HorasDocente { get; set; }

        [Range(0, 1000)]
        public decimal HorasPracticoExperimental { get; set; }

        public List<int> PrerrequisitosIds { get; set; } = new List<int>();
    }

    public class CandidatoCoordinadorDto
    {
        public string IdSigafi { get; set; } = string.Empty;
        public string NombreCompleto { get; set; } = string.Empty;
        public string? EmailInstitucional { get; set; }
        public List<string> CarrerasActuales { get; set; } = new List<string>();
        public List<string> CargosActuales { get; set; } = new List<string>();
    }

    public class CoordinadorCarreraActualDto
    {
        public int IdAutoridad { get; set; }
        public string IdSigafi { get; set; } = string.Empty;
        public string NombreCompleto { get; set; } = string.Empty;
        public string FechaDesignacion { get; set; } = string.Empty;
    }

    public class DesignarCoordinadorCarreraRequest
    {
        [Required(ErrorMessage = "La cédula o identificador SIGAFI del coordinador es obligatorio.")]
        [MaxLength(20, ErrorMessage = "El identificador SIGAFI no puede exceder 20 caracteres.")]
        public string IdSigafi { get; set; } = string.Empty;

        [MaxLength(255, ErrorMessage = "El nombre completo no puede exceder 255 caracteres.")]
        public string? NombreCompleto { get; set; }

        [MaxLength(7, ErrorMessage = "El identificador del período no puede exceder 7 caracteres.")]
        public string? IdPeriodo { get; set; }
    }

    public class AutoridadPeriodoItemDto
    {
        public int IdAutoridad { get; set; }
        public string IdSigafi { get; set; } = string.Empty;
        public string NombreCompleto { get; set; } = string.Empty;
        public string CargoCurricular { get; set; } = string.Empty;
        public int? IdCarrera { get; set; }
        public string? IdPeriodo { get; set; }
        public string FechaDesignacion { get; set; } = string.Empty;
        public bool EsHeredada { get; set; }
    }

    public class CoordinadorCarreraPeriodoItemDto
    {
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public string? AliasCarrera { get; set; }
        public string? CodigoCarrera { get; set; }
        public AutoridadPeriodoItemDto? Autoridad { get; set; }
    }

    public class AutoridadesPeriodoResumenDto
    {
        public string IdPeriodo { get; set; } = string.Empty;
        public string DetallePeriodo { get; set; } = string.Empty;
        public bool EsPeriodoActivo { get; set; }
        public bool TieneConfiguracionPropia { get; set; }
        public int TotalConfiguradasPeriodo { get; set; }
        public AutoridadPeriodoItemDto? Rector { get; set; }
        public AutoridadPeriodoItemDto? Vicerrector { get; set; }
        public AutoridadPeriodoItemDto? CoordinadorAcademico { get; set; }
        public List<CoordinadorCarreraPeriodoItemDto> CoordinadoresCarrera { get; set; } = new List<CoordinadorCarreraPeriodoItemDto>();
    }

    public class DesignarAutoridadPeriodoRequest
    {
        [MaxLength(7, ErrorMessage = "El identificador del período no puede exceder 7 caracteres.")]
        public string? IdPeriodo { get; set; }

        [Required(ErrorMessage = "El cargo curricular es obligatorio.")]
        [MaxLength(50)]
        public string CargoCurricular { get; set; } = string.Empty; // RECTOR | VICERRECTOR | COORD_ACADEMICO | COORD_CARRERA

        public int? IdCarrera { get; set; }

        [Required(ErrorMessage = "La cédula o identificador SIGAFI es obligatorio.")]
        [MaxLength(20, ErrorMessage = "El identificador SIGAFI no puede exceder 20 caracteres.")]
        public string IdSigafi { get; set; } = string.Empty;

        [MaxLength(255, ErrorMessage = "El nombre completo no puede exceder 255 caracteres.")]
        public string? NombreCompleto { get; set; }

        public bool ConfirmarReemplazoPropio { get; set; } = false;
    }

    public class ClonarAutoridadesPeriodoRequest
    {
        [Required(ErrorMessage = "Debe seleccionar el período origen.")]
        [MaxLength(7)]
        public string IdPeriodoOrigen { get; set; } = string.Empty;

        [Required(ErrorMessage = "Debe seleccionar el período destino.")]
        [MaxLength(7)]
        public string IdPeriodoDestino { get; set; } = string.Empty;

        public bool SobrescribirExistentes { get; set; } = false;

        public bool ConfirmarReemplazoPropio { get; set; } = false;
    }

    public class ClonarAutoridadesPeriodoResultDto
    {
        public string IdPeriodoOrigen { get; set; } = string.Empty;
        public string IdPeriodoDestino { get; set; } = string.Empty;
        public int TotalCopiadas { get; set; }
        public int TotalOmitidas { get; set; }
        public bool SincronizoRbac { get; set; }
    }
}
