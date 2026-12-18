using System;
using System.Collections.Generic;

namespace dosier_application.Curriculum.Dtos
{
    public class PeaDto
    {
        public int IdPea { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public string? CodigoCarrera { get; set; }
        public int IdAsignatura { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
        public string? CodigoAsignatura { get; set; }
        public string IdPeriodo { get; set; } = string.Empty;
        public string? NombrePeriodo { get; set; }
        public int? IdAsignacion { get; set; }
        public int? IdMalla { get; set; }
        public int? IdDetalleMalla { get; set; }
        public int? IdNivel { get; set; }
        public int? IdModalidad { get; set; }
        public int? IdSeccion { get; set; }
        public string? Paralelo { get; set; }
        public string? FuenteMalla { get; set; }
        public string? IdDocenteElaborador { get; set; }
        public string? NombreDocenteElaborador { get; set; }
        public bool EsColaborativo { get; set; }
        public string? EstadoColaboracion { get; set; }
        public string? IdDocenteColaborador { get; set; }
        public string? NombreDocenteColaborador { get; set; }
        public string Modalidad { get; set; } = "Presencial";
        public string? UnidadOrganizacion { get; set; }
        public string? SemestreNivel { get; set; }
        public decimal TotalHorasAsignatura { get; set; }
        public decimal Creditos { get; set; }
        public decimal HorasContactoDocente { get; set; }
        public decimal HorasPracticoExperimental { get; set; }
        public decimal HorasAutonomo { get; set; }
        public string? ObjetivoAsignatura { get; set; }
        public string? MetodologiaEnsenanza { get; set; }
        public string? RecursosDidacticos { get; set; }
        public string? EvaluacionAprendizaje { get; set; }
        public string Estado { get; set; } = "Borrador";
        public int Version { get; set; } = 1;
        public bool Activo { get; set; } = true;
        public bool EsPeriodoHistorico { get; set; }
        public int? IdExpediente { get; set; }
        public string? FirmaElaboradoDocente { get; set; }
        public DateTime? FechaElaborado { get; set; }
        public string? FirmaRevisadoCoord { get; set; }
        public DateTime? FechaRevisadoCoord { get; set; }
        public string? FirmaRevisadoAcad { get; set; }
        public DateTime? FechaRevisadoAcad { get; set; }
        public string? FirmaAprobadoVicerrector { get; set; }
        public DateTime? FechaAprobado { get; set; }

        public string? NombreCoordinadorCarrera { get; set; }
        public string? NombreCoordinadorAcademico { get; set; }
        public string? NombreVicerrector { get; set; }

        public List<PeaUnidadDto> Unidades { get; set; } = new List<PeaUnidadDto>();
        public List<PeaResultadoAprendizajeDto> ResultadosAprendizaje { get; set; } = new List<PeaResultadoAprendizajeDto>();
        public List<PeaActividadPracticaDto> ActividadesPracticas { get; set; } = new List<PeaActividadPracticaDto>();
        public List<PeaBibliografiaDto> Bibliografias { get; set; } = new List<PeaBibliografiaDto>();
        public List<PeaObservacionDto> Observaciones { get; set; } = new List<PeaObservacionDto>();
        public List<PeaTrazabilidadDto> Trazabilidades { get; set; } = new List<PeaTrazabilidadDto>();
        public List<PeaPrerrequisitoDto> Prerrequisitos { get; set; } = new List<PeaPrerrequisitoDto>();
        public List<PeaEvaluacionDto> Evaluaciones { get; set; } = new List<PeaEvaluacionDto>();
    }

    public class PeaUnidadDto
    {
        public int IdUnidad { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public int NumeroUnidad { get; set; }
        public string NombreUnidad { get; set; } = string.Empty;
        public decimal TotalHorasUnidad { get; set; }
        public decimal HorasDocencia { get; set; }
        public decimal HorasPracticoExp { get; set; }
        public decimal HorasAutonomo { get; set; }
        public int Orden { get; set; }
        public List<PeaTemaDto> Temas { get; set; } = new List<PeaTemaDto>();
    }

    public class PeaTemaDto
    {
        public int IdTema { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdUnidad { get; set; }
        public int NumeroTema { get; set; }
        public string TituloTema { get; set; } = string.Empty;
        public string? DescripcionSubtemas { get; set; }
        public int Orden { get; set; }
    }

    public class PeaResultadoAprendizajeDto
    {
        public int IdRda { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public int? IdResultadoPerfil { get; set; }
        public string TipoRda { get; set; } = "Asignatura";
        public string? CodigoRda { get; set; }
        public string Descripcion { get; set; } = string.Empty;
        public string NivelDesarrollo { get; set; } = "Medio";
        public int Orden { get; set; }
    }

    public class PeaActividadPracticaDto
    {
        public int IdPractica { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public int? IdUnidad { get; set; }
        public string? UnidadesReferencia { get; set; }
        public int NumeroPractica { get; set; }
        public string NombrePractica { get; set; } = string.Empty;
        public string? Caracterizacion { get; set; }
        public decimal DuracionHoras { get; set; } = 2m;
        public int Orden { get; set; }
    }

    public class PeaBibliografiaDto
    {
        public int IdBiblio { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public string TipoBibliografia { get; set; } = "Basica";
        public string? Autor { get; set; }
        public int? Anio { get; set; }
        public string TituloLibro { get; set; } = string.Empty;
        public string? EditorialCiudad { get; set; }
        public string? Isbn { get; set; }
        public string? UrlRecurso { get; set; }
        public string CitaCompletaApa { get; set; } = string.Empty;
        public int Orden { get; set; }
    }

    public class PeaObservacionDto
    {
        public int IdObservacion { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public int? IdUsuarioObservador { get; set; }
        public string? NombreObservador { get; set; }
        public string RolObservador { get; set; } = "CoordinadorCarrera";
        public string SeccionAfectada { get; set; } = string.Empty;
        public string TextoObservacion { get; set; } = string.Empty;
        public string Estado { get; set; } = "Pendiente"; // Pendiente, Subsanada, Desestimada
        public string? RespuestaDocente { get; set; }
        public DateTime FechaObservacion { get; set; }
        public DateTime? FechaResolucion { get; set; }
    }

    public class PeaTrazabilidadDto
    {
        public int IdTrazabilidad { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public int? IdUsuario { get; set; }
        public string? NombreUsuario { get; set; }
        public string EstadoAnterior { get; set; } = string.Empty;
        public string EstadoNuevo { get; set; } = string.Empty;
        public string? Motivo { get; set; }
        public string? HashIntegridadSha256 { get; set; }
        public DateTime FechaTransicion { get; set; }
    }

    public class RegistrarEventoPeaDto
    {
        public string Accion { get; set; } = string.Empty;
        public string? Detalle { get; set; }
    }

    public class PeaPrerrequisitoDto
    {
        public int IdPrerequisito { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public int? IdAsignaturaOrigen { get; set; }
        public string? CodigoAsignatura { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
        public string? Observacion { get; set; }
        public int Orden { get; set; } = 1;
    }

    public class PeaEvaluacionDto
    {
        public int IdEvaluacion { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPea { get; set; }
        public string Denominacion { get; set; } = string.Empty;
        public string TipoEvaluacion { get; set; } = string.Empty;
        public decimal CalificacionMaxima { get; set; } = 10.0m;
        public int Orden { get; set; } = 1;
    }

    public class PeaBandejaItemDto
    {
        public int IdPea { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int? IdAsignacion { get; set; }
        public int? IdExpediente { get; set; }
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public int IdAsignatura { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
        public string? CodigoAsignatura { get; set; }
        public string IdPeriodo { get; set; } = string.Empty;
        public string? IdDocenteElaborador { get; set; }
        public string? NombreDocenteElaborador { get; set; }
        public string Modalidad { get; set; } = "Presencial";
        public string? SemestreNivel { get; set; }
        public string? Paralelo { get; set; }
        public decimal TotalHorasAsignatura { get; set; }
        public decimal Creditos { get; set; }
        public decimal HorasContactoDocente { get; set; }
        public decimal HorasPracticoExperimental { get; set; }
        public decimal HorasAutonomo { get; set; }
        public string Estado { get; set; } = "Borrador";
        public int Version { get; set; } = 1;
        public DateTime? FechaModificacion { get; set; }
        public string? EstadoColaboracion { get; set; } // 'Pendiente', 'Aprobada', 'Rechazada', null
        public string? UuidColaboracion { get; set; }

        // Circuito de 4 Firmas Digitales
        public bool FirmaDocente { get; set; }
        public DateTime? FechaElaborado { get; set; }
        public bool FirmaCoord { get; set; }
        public DateTime? FechaRevisadoCoord { get; set; }
        public bool FirmaAcad { get; set; }
        public DateTime? FechaRevisadoAcad { get; set; }
        public bool FirmaVicerrector { get; set; }
        public DateTime? FechaAprobado { get; set; }
        public int TotalFirmasCompletadas => (FirmaDocente ? 1 : 0) + (FirmaCoord ? 1 : 0) + (FirmaAcad ? 1 : 0) + (FirmaVicerrector ? 1 : 0);

        // Indicadores colegiados
        public int TotalObservacionesPendientes { get; set; }
    }
}

