using System;
using System.Collections.Generic;

namespace dosier_application.Curriculum.Dtos
{
    // =========================================================================
    // DTOs DE PERFILES DE EGRESO Y TRIBUTACIÓN
    // =========================================================================

    public class PerfilEgresoDto
    {
        public int IdPerfilEgreso { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdCarrera { get; set; }
        public string? NombreCarrera { get; set; }
        public int IdMalla { get; set; }
        public string DescripcionGeneral { get; set; } = string.Empty;
        public bool Activo { get; set; } = true;
        public List<PerfilEgresoResultadoDto> Resultados { get; set; } = new List<PerfilEgresoResultadoDto>();
    }

    public class PerfilEgresoResultadoDto
    {
        public int IdResultadoPerfil { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public int IdPerfilEgreso { get; set; }
        public string Codigo { get; set; } = string.Empty;
        public string Descripcion { get; set; } = string.Empty;
        public int Orden { get; set; }
    }

    // =========================================================================
    // DTOs DEL EXPEDIENTE CURRICULAR INSTITUCIONAL
    // =========================================================================

    public class ExpedienteCurricularDto
    {
        public int IdExpediente { get; set; }
        public string Uuid { get; set; } = string.Empty;
        public string? CodigoExpediente { get; set; }
        public int? IdAsignacion { get; set; }
        public string IdPeriodo { get; set; } = string.Empty;
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public int? IdMalla { get; set; }
        public int? IdDetalleMalla { get; set; }
        public int IdAsignatura { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
        public string? CodigoAsignatura { get; set; }
        public int? IdNivel { get; set; }
        public int? IdModalidad { get; set; }
        public int? IdSeccion { get; set; }
        public string? Paralelo { get; set; }
        public string? IdDocenteResponsable { get; set; }
        public string? NombreDocenteResponsable { get; set; }
        public int? IdPerfilEgreso { get; set; }
        public string EstadoGeneral { get; set; } = "Abierto"; // Abierto, EnRevision, Aprobado, Cerrado
        public bool SalaColaborativaActiva { get; set; } = false;
        public string? SalaSesionMetadataJson { get; set; }
        public DateTime FechaApertura { get; set; }
        public DateTime? FechaCierre { get; set; }
        public bool Activo { get; set; } = true;

        // Vínculo con el PEA
        public int? IdPea { get; set; }
        public string? EstadoPea { get; set; }
        public int? VersionPea { get; set; }
    }

    public class ExpedienteCurricularDetalleDto : ExpedienteCurricularDto
    {
        public PerfilEgresoDto? PerfilEgreso { get; set; }
        public PeaDto? Pea { get; set; }
    }

    // =========================================================================
    // DTOs DE SALA CURRICULAR COLEGIADA POR CARRERA
    // =========================================================================

    public class SalaCarreraEstadoDto
    {
        public int IdCarrera { get; set; }
        public string NombreCarrera { get; set; } = string.Empty;
        public string IdPeriodo { get; set; } = string.Empty;
        public bool Activa { get; set; }
        public string? ModeradorId { get; set; }
        public string? ModeradorNombre { get; set; }
        public DateTime? FechaApertura { get; set; }
        public string? TemaPrincipal { get; set; }
        public int TotalAsignaturas { get; set; }
        public List<SalaAsignaturaItemDto> Asignaturas { get; set; } = new List<SalaAsignaturaItemDto>();
    }

    public class SalaAsignaturaItemDto
    {
        public int IdExpediente { get; set; }
        public string ExpedienteUuid { get; set; } = string.Empty;
        public int IdAsignatura { get; set; }
        public string NombreAsignatura { get; set; } = string.Empty;
        public string? CodigoAsignatura { get; set; }
        public string? IdDocenteResponsable { get; set; }
        public string? NombreDocenteResponsable { get; set; }
        public int? IdNivel { get; set; }
        public string? NombreNivel { get; set; }
        public int? IdModalidad { get; set; }
        public string? NombreModalidad { get; set; }
        public string? Paralelo { get; set; }
        public int? IdMalla { get; set; }
        public int? IdPea { get; set; }
        public string? PeaUuid { get; set; }
        public string? EstadoPea { get; set; }
    }

    public class ConmutarSalaCarreraRequest
    {
        public bool Activar { get; set; }
        public string? TemaPrincipal { get; set; }
    }

    public class PizarraSalaCarreraDto
    {
        public int IdCarrera { get; set; }
        public string IdPeriodo { get; set; } = string.Empty;
        public string EntidadUuid { get; set; } = string.Empty;
        public string ElementsJson { get; set; } = "[]";
        public string? YjsStateBase64 { get; set; }
        public int Version { get; set; }
        public DateTime? ActualizadoEn { get; set; }
    }

    public class GuardarPizarraSalaCarreraRequest
    {
        public string ElementsJson { get; set; } = "[]";
        public string? YjsStateBase64 { get; set; }
    }
}
