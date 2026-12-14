using System;
using System.Collections.Generic;

namespace dosier_domain.Curriculum.Entities
{
    public class DocPea
    {
        public int IdPea { get; set; }
        public string Uuid { get; set; } = Guid.NewGuid().ToString();
        public int? IdExpediente { get; set; }
        public int IdCarrera { get; set; }
        public int IdAsignatura { get; set; }
        public string IdPeriodo { get; set; } = string.Empty;
        public int? IdAsignacion { get; set; }
        public int? IdMalla { get; set; }
        public int? IdDetalleMalla { get; set; }
        public int? IdNivel { get; set; }
        public int? IdModalidad { get; set; }
        public int? IdSeccion { get; set; }
        public string? Paralelo { get; set; }
        public string? FuenteMalla { get; set; }
        public string? SnapshotCurricularJson { get; set; }
        public string? ContenidoEstructuradoJson { get; set; }
        public string? IdDocenteElaborador { get; set; }

        // Colaboración Colegiada (Workflow entre Docentes)
        public string? IdDocenteColaborador { get; set; }
        public string? NombreDocenteColaborador { get; set; }
        public string? EstadoColaboracion { get; set; } // 'Pendiente', 'Aprobada', 'Rechazada'
        public DateTime? FechaSolicitudColaboracion { get; set; }
        public DateTime? FechaRespuestaColaboracion { get; set; }
        public string? MotivoColaboracion { get; set; }
        public string? ColaboradoresJson { get; set; }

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
        public DateTime FechaCreacion { get; set; } = DateTime.UtcNow;
        public DateTime FechaModificacion { get; set; } = DateTime.UtcNow;

        // Firmas
        public string? FirmaElaboradoDocente { get; set; }
        public DateTime? FechaElaborado { get; set; }
        public string? FirmaRevisadoCoord { get; set; }
        public DateTime? FechaRevisadoCoord { get; set; }
        public string? FirmaRevisadoAcad { get; set; }
        public DateTime? FechaRevisadoAcad { get; set; }
        public string? FirmaAprobadoVicerrector { get; set; }
        public DateTime? FechaAprobado { get; set; }

        // Navegación
        public virtual DocExpedienteCurricular? Expediente { get; set; }
        public virtual ICollection<DocPeaObservacion> Observaciones { get; set; } = new List<DocPeaObservacion>();
        public virtual ICollection<DocPeaTrazabilidad> Trazabilidades { get; set; } = new List<DocPeaTrazabilidad>();

        public PeaContenidoEstructurado ObtenerContenidoEstructurado()
        {
            var contenido = PeaContenidoEstructurado.DesdeJson(ContenidoEstructuradoJson);
            contenido.NormalizarIdentificadores(IdPea);
            return contenido;
        }

        public void EstablecerContenidoEstructurado(PeaContenidoEstructurado contenido)
        {
            var target = contenido ?? new PeaContenidoEstructurado();
            target.NormalizarIdentificadores(IdPea);
            ContenidoEstructuradoJson = target.AJson();
        }
    }
}
