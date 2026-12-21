using System.Collections.Generic;
using System.Threading.Tasks;
using dosier_application.Curriculum.Dtos;

namespace dosier_application.Curriculum.Interfaces
{
    public interface ICurriculumCatalogService
    {
        Task<List<CarreraDocenteDto>> GetCarrerasDocenteAsync(string? idProfesor, string? idPeriodo);
        Task<List<DocenteAsignaturaMallaDto>> GetAsignaturasMallaAsync(int idCarrera, string? idProfesor, string? idPeriodo);
        Task<List<PeriodoAcademicoDto>> GetPeriodosAcademicosAsync();
    }

    public interface INormativaService
    {
        Task<List<NormativaDto>> GetNormativasVigentesAsync(string? organismo = null);
        Task<List<NormativaArticuloDto>> GetChecklistCurricularAsync(string? organismo = null);
        Task<ModeloEducativoDto?> GetModeloEducativoVigenteAsync();
    }

    public interface IPerfilEgresoService
    {
        Task<PerfilEgresoDto?> GetPerfilByCarreraMallaAsync(int idCarrera, int idMalla);
        Task<List<PerfilEgresoResultadoDto>> GetResultadosAprendizajeCarreraAsync(int idCarrera, int idMalla);
    }

    public interface IGestionCarreraService
    {
        Task<List<CarreraGestionableDto>> GetCarrerasGestionablesAsync(int idUsuario, bool esSuperAutoridad, bool incluirInactivas = false);
        Task<List<ModalidadCarreraOpcionDto>> GetCatalogoModalidadesAsync();
        Task<CarreraGestionableDto> CrearCarreraSigafiAsync(CrearCarreraSigafiRequest request, int idUsuario);
        Task<CarreraGestionableDto> CambiarEstadoCarreraSigafiAsync(int idCarrera, bool activa, int idUsuario);
        Task<MallaCarreraDto> CrearMallaSigafiAsync(int idCarrera, CrearMallaSigafiRequest request, int idUsuario);
        Task<MallaCarreraDto> ActualizarMallaSigafiAsync(int idCarrera, int idMalla, ActualizarMallaSigafiRequest request, int idUsuario);
        Task<MallaCarreraDto> ActivarMallaSigafiAsync(int idCarrera, int idMalla, int idUsuario);
        Task<CatalogosMallaCarreraDto> GetCatalogosMallaCarreraAsync(int idCarrera, string? busquedaAsignatura = null);
        Task<AsignaturaMallaCurricularDto> AgregarMateriaMallaSigafiAsync(int idCarrera, int idMalla, AgregarMateriaMallaSigafiRequest request, int idUsuario);
        Task<bool> AnularMateriaMallaSigafiAsync(int idCarrera, int idMalla, int idDetalleMalla, int idUsuario);
        Task<List<CandidatoCoordinadorDto>> BuscarCandidatosCoordinadorAsync(string? q = null, string? idPeriodo = null);
        Task<CoordinadorCarreraActualDto> DesignarCoordinadorCarreraAsync(int idCarrera, DesignarCoordinadorCarreraRequest request, int idUsuario);
        Task<AutoridadesPeriodoResumenDto> GetAutoridadesPorPeriodoAsync(string? idPeriodo = null);
        Task<AutoridadPeriodoItemDto> DesignarAutoridadPeriodoAsync(DesignarAutoridadPeriodoRequest request, int idUsuario);
        Task<ClonarAutoridadesPeriodoResultDto> ClonarAutoridadesPeriodoAsync(ClonarAutoridadesPeriodoRequest request, int idUsuario);
        Task<GobernanzaCarreraResumenDto?> GetGobernanzaCarreraAsync(int idCarrera, int? idMalla, int idUsuario, bool esSuperAutoridad);
        Task<PerfilEgresoDto> GuardarPerfilEgresoAsync(GuardarPerfilEgresoRequest request, int idUsuario, bool esSuperAutoridad);
        Task<PerfilEgresoResultadoDto> GuardarResultadoPerfilAsync(int idCarrera, int idMalla, GuardarResultadoPerfilRequest request, int idUsuario, bool esSuperAutoridad);
        Task<bool> EliminarResultadoPerfilAsync(int idResultadoPerfil, int idUsuario, bool esSuperAutoridad);
        Task<List<PerfilEgresoResultadoDto>> ReordenarResultadosPerfilAsync(int idCarrera, int idMalla, List<int> idsOrdenados, int idUsuario, bool esSuperAutoridad);
        Task<DatosSigafiCarreraDto> ActualizarDatosSigafiCarreraAsync(ActualizarDatosSigafiCarreraRequest request, int idUsuario, bool esSuperAutoridad);
        Task<AsignaturaMallaCurricularDto> ActualizarMateriaMallaSigafiAsync(ActualizarMateriaMallaSigafiRequest request, int idUsuario, bool esSuperAutoridad);
        Task<RdasOficialesPeaResponseDto?> GetRdasOficialesParaPeaAsync(int idCarrera, int? idMalla, int? idAsignatura);
    }

    public interface IExpedienteCurricularService
    {
        Task<ExpedienteCurricularDto?> GetByIdAsync(int idExpediente);
        Task<ExpedienteCurricularDetalleDto?> GetDetalleByIdAsync(int idExpediente);
        Task<ExpedienteCurricularDto?> GetByAsignacionAsync(int idAsignacion);
        Task<ExpedienteCurricularDto?> GetByAsignaturaPeriodoAsync(int idAsignatura, string idPeriodo);
        Task<ExpedienteCurricularDto> ObtenerOCrearExpedienteAsync(int idAsignacion, string? idProfesor);
        Task<List<ExpedienteCurricularDto>> ListarExpedientesPeriodoAsync(string idPeriodo, int? idCarrera = null);

        // Salas Curriculares de Carrera en Tiempo Real
        Task<SalaCarreraEstadoDto> GetEstadoSalaCarreraAsync(int idCarrera, string idPeriodo, string? idUsuario);
        Task<bool> ConmutarEstadoSalaCarreraAsync(int idCarrera, string idPeriodo, bool activar, string? tema, string idUsuario);
        Task<PizarraSalaCarreraDto> GetPizarraSalaCarreraAsync(int idCarrera, string idPeriodo);
        Task<PizarraSalaCarreraDto> GuardarPizarraSalaCarreraAsync(int idCarrera, string idPeriodo, GuardarPizarraSalaCarreraRequest request, string idUsuario);
    }

    public interface IPeaService
    {
        Task<PeaDto?> GetByIdAsync(int idPea, int? idUsuario = null);
        Task<PeaDto?> GetByUuidAsync(string uuid, int? idUsuario = null);
        Task<bool> CanUserAccessPeaAsync(int idPea, int idUsuario);
        Task<(int IdPea, string Estado)?> GetHeaderByUuidAsync(string uuid);
        Task<PeaDto?> GetByAsignaturaPeriodoAsync(int idAsignatura, string idPeriodo);
        Task<PeaDto> CrearDesdeAsignacionAsync(int idAsignacion, string idProfesor);
        Task<PeaDto> GuardarPeaAsync(PeaDto dto, string? idUsuarioModificador);
        Task<bool> CambiarEstadoAsync(int idPea, string nuevoEstado, string? firmaDocente, string? idUsuario, string? motivo = null);
        Task<PeaDto> ClonarPeaPeriodoAsync(int idPeaOrigen, string nuevoPeriodo, string? idUsuario);

        // Workflow Colegiado y Firma Digital (Ley 67 Ecuador)
        Task<PeaFirmaResultadoDto> FirmarPeaAsync(int idPea, int idUsuario, FirmarPeaDto dto, string ipAddress, string userAgent);
        Task<PeaObservacionDto> AgregarObservacionAsync(int idPea, string rolObservador, string seccion, string texto, int? idUsuario);
        Task<PeaObservacionDto> AgregarObservacionByUuidAsync(string uuid, string rolObservador, string seccion, string texto, int? idUsuario);
        Task<bool> SubsanarObservacionAsync(int idObservacion, string respuestaDocente, int? idUsuario);
        Task<bool> EliminarObservacionAsync(int idObservacion, int? idUsuario);
        Task<List<PeaObservacionDto>> GetObservacionesByPeaAsync(int idPea);
        Task<List<PeaTrazabilidadDto>> GetTrazabilidadByPeaAsync(int idPea);
        Task<bool> RegistrarEventoTrazabilidadAsync(int idPea, string accion, string? detalle, int? idUsuario);

        // Sincronización con Document Instances (CoWork Yjs)
        Task<bool> SincronizarMetadataAsync(string peaUuid, string snapshotJson);

        // Bandeja de Supervisión Curricular (Coordinadores, Vicerrector y Docentes)
        Task<List<PeaBandejaItemDto>> ListarBandejaAsync(string? idPeriodo, int? idCarrera, string? estado, int idUsuario, string? identifier = null, bool alcanceInstitucional = false, System.Threading.CancellationToken cancellationToken = default);

        // Exploración de PEAs de otros docentes para apoyo intercurricular y co-diseño colegiado
        Task<List<PeaBandejaItemDto>> ListarPeasOtrosDocentesAsync(string? idPeriodo, int? idCarrera, string? identifier = null, System.Threading.CancellationToken cancellationToken = default);

        // Solicitudes y gobernanza de colaboración entre docentes
        Task<PeaColaboracionItemDto> SolicitarColaboracionAsync(SolicitarColaboracionDto dto, string idDocenteSolicitante, System.Threading.CancellationToken cancellationToken = default);
        Task<bool> ResponderColaboracionAsync(string uuidColaboracion, bool aceptar, string idDocenteTitular, string? motivo = null, System.Threading.CancellationToken cancellationToken = default);
        Task<bool> CancelarSolicitudColaboracionAsync(string uuidColaboracion, string idDocenteSolicitante, System.Threading.CancellationToken cancellationToken = default);
        Task<List<PeaColaboracionItemDto>> ListarMisSolicitudesColaboracionAsync(string idDocente, System.Threading.CancellationToken cancellationToken = default);
        Task<List<PeaColaboracionItemDto>> ListarSolicitudesRecibidasAsync(string idDocenteTitular, System.Threading.CancellationToken cancellationToken = default);
        Task<Dictionary<int, string>> ObtenerEstadosColaboracionPorAsignacionesAsync(List<int> idAsignaciones, string idDocenteSolicitante, System.Threading.CancellationToken cancellationToken = default);
    }

    public record DossierPdfResult(
        byte[] PdfBytes,
        string FileName,
        int TotalDocumentos,
        string IdPeriodo,
        string NombrePeriodo);

    public class DescargaLotePeaRequestDto
    {
        public string Formato { get; set; } = "zip"; // "zip" | "pdf_consolidado"
        public bool AllMatchingFilter { get; set; } = false;
        public List<string> Uuids { get; set; } = new();
        public string? IdPeriodo { get; set; }
        public int? IdCarrera { get; set; }
        public string? Estado { get; set; }
        public string? Modalidad { get; set; }
        public string? IdDocente { get; set; }
        public string? Search { get; set; }
        public string? TemplateCode { get; set; }
    }

    public record BatchExportResult(
        byte[] FileBytes,
        string ContentType,
        string FileName,
        int TotalDocumentos);

    public interface IDossierExportService
    {
        Task<DossierPdfResult> CompilarDossierPeriodoAsync(
            string? idPeriodo,
            int? idCarrera,
            string usuarioEmisor,
            System.Threading.CancellationToken cancellationToken = default);

        Task<BatchExportResult> ExportarLoteAsync(
            DescargaLotePeaRequestDto request,
            string usuarioEmisor,
            IReadOnlyCollection<int>? allowedCarreraIds = null,
            System.Threading.CancellationToken cancellationToken = default);
    }
}
