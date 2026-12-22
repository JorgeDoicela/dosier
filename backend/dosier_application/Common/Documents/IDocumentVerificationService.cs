using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace Dosier.Application.Common.Documents
{
    public class DocumentVerificationSignatureDto
    {
        public string FirmaCode { get; set; } = string.Empty;
        public string FirmanteNombre { get; set; } = string.Empty;
        public string FirmanteRol { get; set; } = string.Empty;
        public DateTime FechaFirma { get; set; }
        public string DocHash { get; set; } = string.Empty;
        public bool EsValida { get; set; }
        public DateTime? RevocadaEn { get; set; }
        public string? MotivoRevocacion { get; set; }
    }

    public class DocumentVerificationResultDto
    {
        public string TemplateCode { get; set; } = string.Empty;
        public string TemplateName { get; set; } = string.Empty;
        public string TemplateVersion { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty;
        public string GeneratedBy { get; set; } = string.Empty;
        public DateTime GeneratedAt { get; set; }
        public string FileHash { get; set; } = string.Empty;
        public string FileName { get; set; } = string.Empty;
        public List<DocumentVerificationSignatureDto> Signatures { get; set; } = new();
    }

    public class DocenteSearchItemDto
    {
        public string IdProfesor { get; set; } = string.Empty;
        public int? IdUsuario { get; set; }
        public string NombreCompleto { get; set; } = string.Empty;
        public string? Email { get; set; }
        public string? Titulo { get; set; }
        public string? RolPrincipal { get; set; }
        public int TotalAsignaturas { get; set; }
        public int TotalDocumentos { get; set; }
        public int TotalFirmas { get; set; }
        public List<string> Carreras { get; set; } = new();
    }

    public class DocenteAsignaturaResumenDto
    {
        public int IdAsignacion { get; set; }
        public string CodigoAsignatura { get; set; } = string.Empty;
        public string NombreAsignatura { get; set; } = string.Empty;
        public string Carrera { get; set; } = string.Empty;
        public string Periodo { get; set; } = string.Empty;
        public string Modalidad { get; set; } = string.Empty;
        public string Semestre { get; set; } = string.Empty;
        public string Paralelo { get; set; } = string.Empty;
    }

    public class DocenteDocumentoResumenDto
    {
        public string TipoOrigen { get; set; } = "PEA";
        public string DocumentoUuid { get; set; } = string.Empty;
        public string? EntityUuid { get; set; }
        public string Titulo { get; set; } = string.Empty;
        public string? Asignatura { get; set; }
        public string CodigoPlantilla { get; set; } = string.Empty;
        public string Estado { get; set; } = string.Empty;
        public string? Carrera { get; set; }
        public string? Periodo { get; set; }
        public string? TraceabilityCode { get; set; }
        public string? FileHash { get; set; }
        public DateTime FechaCreacion { get; set; }
        public DateTime FechaActualizacion { get; set; }
        public List<DocumentVerificationSignatureDto> Firmas { get; set; } = new();
    }

    public class DocenteTimelineEventoDto
    {
        public DateTime Fecha { get; set; }
        public string Tipo { get; set; } = string.Empty;
        public string DocumentoUuid { get; set; } = string.Empty;
        public string DocumentoTitulo { get; set; } = string.Empty;
        public string Accion { get; set; } = string.Empty;
        public string Actor { get; set; } = string.Empty;
        public string? Detalle { get; set; }
        public string? EstadoAnterior { get; set; }
        public string? EstadoNuevo { get; set; }
        public string? FirmaCode { get; set; }
    }

    public class DocenteTrazabilidadResultDto
    {
        public DocenteSearchItemDto Docente { get; set; } = new();
        public string? PeriodoConsultado { get; set; }
        public List<DocenteAsignaturaResumenDto> Asignaturas { get; set; } = new();
        public List<DocenteDocumentoResumenDto> Documentos { get; set; } = new();
        public List<DocenteTimelineEventoDto> Recorrido { get; set; } = new();
    }

    public interface IDocumentVerificationService
    {
        Task<DocumentVerificationResultDto?> VerifyDocumentByCodeAsync(string code, CancellationToken ct = default);

        Task<List<DocenteSearchItemDto>> BuscarDocentesConAlcanceAsync(
            string? query,
            string? idPeriodo,
            int? idCarrera,
            string solicitanteIdSigafi,
            int? solicitanteIdUsuario,
            IReadOnlyCollection<string> roles,
            CancellationToken ct = default);

        Task<DocenteTrazabilidadResultDto?> ObtenerRecorridoDocenteAsync(
            string targetIdProfesor,
            string? idPeriodo,
            string solicitanteIdSigafi,
            int? solicitanteIdUsuario,
            IReadOnlyCollection<string> roles,
            CancellationToken ct = default);
    }
}
