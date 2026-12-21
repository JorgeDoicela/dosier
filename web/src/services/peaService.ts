import api from '../api/axios_config';
import { parseFilenameFromDisposition } from './documentInstanceService';

// ─────────────────────────────────────────────────────────────
//  Tipos Curriculares Oficiales del PEA (ISTPET - RRA CES Art. 21/24)
// ─────────────────────────────────────────────────────────────

export interface PeaTemaDto {
    idTema?: number;
    uuid?: string;
    idUnidad?: number;
    numeroTema: number;
    tituloTema: string;
    descripcionSubtemas?: string;
    orden: number;
}

export interface PeaUnidadDto {
    idUnidad?: number;
    uuid?: string;
    idPea?: number;
    numeroUnidad: number;
    nombreUnidad: string;
    totalHorasUnidad: number;
    horasDocencia: number;
    horasPracticoExp: number;
    horasAutonomo: number;
    orden: number;
    temas: PeaTemaDto[];
}

export interface PeaResultadoAprendizajeDto {
    idRda?: number;
    uuid?: string;
    idPea?: number;
    idResultadoPerfil?: number;
    tipoRda: string;
    codigoRda?: string;
    descripcion: string;
    nivelDesarrollo: string;
    orden: number;
}

export interface PeaActividadPracticaDto {
    idPractica?: number;
    uuid?: string;
    idPea?: number;
    idUnidad?: number;
    numeroPractica: number;
    nombrePractica: string;
    caracterizacion?: string;
    duracionHoras: number;
    orden: number;
}

export interface PeaBibliografiaDto {
    idBiblio?: number;
    uuid?: string;
    idPea?: number;
    tipoBibliografia: string;
    autor: string;
    anio?: number;
    tituloLibro: string;
    editorialCiudad?: string;
    isbn?: string;
    urlRecurso?: string;
    citaCompletaApa?: string;
    orden: number;
}

export interface PeaObservacionDto {
    idObservacion: number;
    uuid: string;
    id_asignacion?: number;
    idPea: number;
    idUsuarioObservador?: number;
    nombreObservador?: string;
    rolObservador: string;
    seccionAfectada: string;
    textoObservacion: string;
    estado: 'Pendiente' | 'Subsanada' | 'Desestimada';
    respuestaDocente?: string;
    fechaObservacion: string;
    fechaResolucion?: string;
}

export interface PeaTrazabilidadDto {
    idTrazabilidad: number;
    uuid: string;
    id_asignacion?: number;
    idPea: number;
    idUsuario?: number;
    nombreUsuario?: string;
    estadoAnterior?: string;
    estadoNuevo: string;
    motivo?: string;
    hashIntegridadSha256?: string;
    fechaTransicion: string;
}

export interface PeaPrerrequisitoDto {
    idPrerequisito?: number;
    uuid?: string;
    idPea?: number;
    idAsignaturaOrigen?: number;
    codigoAsignatura?: string;
    nombreAsignatura: string;
    observacion?: string;
    orden: number;
}

export interface PeaEvaluacionDto {
    idEvaluacion?: number;
    uuid?: string;
    idPea?: number;
    denominacion: string;
    tipoEvaluacion: string;
    calificacionMaxima: number;
    orden: number;
}

export interface PeaDto {
    idPea: number;
    uuid: string;
    id_asignacion?: number;
    idCarrera: number;
    nombreCarrera?: string;
    idAsignatura: number;
    nombreAsignatura?: string;
    codigoAsignatura?: string;
    idPeriodo: string;
    idAsignacion?: number;
    idMalla?: number;
    idDetalleMalla?: number;
    idNivel?: number;
    idModalidad?: number;
    idSeccion?: number;
    paralelo?: string;
    fuenteMalla?: string;
    idDocenteElaborador?: string;
    nombreDocenteElaborador?: string;
    modalidad: string;
    unidadOrganizacion?: string;
    semestreNivel?: string;
    totalHorasAsignatura: number;
    creditos: number;
    horasContactoDocente: number;
    horasPracticoExperimental: number;
    horasAutonomo: number;
    objetivoAsignatura?: string;
    metodologiaEnsenanza?: string;
    recursosDidacticos?: string;
    evaluacionAprendizaje?: string;
    estado: string;
    version: number;
    activo: boolean;
    idExpediente?: number;

    // Firmas Digitales Oficiales (Ley 67)
    firmaElaboradoDocente?: string;
    fechaElaborado?: string;
    firmaRevisadoCoord?: string;
    fechaRevisadoCoord?: string;
    firmaRevisadoAcad?: string;
    fechaRevisadoAcad?: string;
    firmaAprobadoVicerrector?: string;
    fechaAprobado?: string;

    unidades: PeaUnidadDto[];
    resultadosAprendizaje: PeaResultadoAprendizajeDto[];
    actividadesPracticas: PeaActividadPracticaDto[];
    bibliografias: PeaBibliografiaDto[];
    observaciones: PeaObservacionDto[];
    trazabilidades: PeaTrazabilidadDto[];
    prerrequisitos?: PeaPrerrequisitoDto[];
    evaluaciones?: PeaEvaluacionDto[];
}

// ─────────────────────────────────────────────────────────────
//  DTOs de Firma Digital Oficial (Ley 67)
// ─────────────────────────────────────────────────────────────

export interface FirmarPeaDto {
    password?: string;
    rolFirmante: 'Docente' | 'Coordinador' | 'CoordinadorAcademico' | 'Vicerrector';
    tipoFirma: 'DOSIER' | 'FirmaEC';
    certificadoP12Base64?: string;
    contraseniaP12?: string;
    motivo?: string;
}

export interface PeaFirmaResultadoDto {
    exito: boolean;
    mensaje: string;
    firmaCode: string;
    docHash: string;
    estadoNuevo: string;
    fechaFirma: string;
    verificationUrl: string;
}

// ─────────────────────────────────────────────────────────────
//  Funciones de Cliente API (Axios con soporte snake_case)
// ─────────────────────────────────────────────────────────────

export const getPeaById = (id: number): Promise<PeaDto> =>
    api.get(`/pea/${id}`).then(r => r.data);

export const getPeaByUuid = (uuid: string): Promise<PeaDto> =>
    api.get(`/pea/uuid/${uuid}`).then(r => r.data);

export const getPeaByAsignaturaPeriodo = (idAsignatura: number, idPeriodo: string): Promise<PeaDto> =>
    api.get('/pea/buscar', { params: { idAsignatura, idPeriodo } }).then(r => r.data);

export const crearPeaDesdeAsignacion = (idAsignacion: number): Promise<PeaDto> =>
    api.post(`/pea/desde-asignacion/${idAsignacion}`).then(r => r.data);

export const guardarPea = (dto: Partial<PeaDto>): Promise<PeaDto> =>
    api.post('/pea', dto).then(r => r.data);

export const cambiarEstadoPea = (idOrUuid: number | string, nuevoEstado: string, firma?: string, motivo?: string): Promise<{ success: boolean }> => {
    const url = typeof idOrUuid === 'string' && idOrUuid.includes('-')
        ? `/pea/uuid/${idOrUuid}/estado`
        : `/pea/${idOrUuid}/estado`;
    return api.patch(url, {
        nuevo_estado: nuevoEstado,
        firma,
        motivo
    }).then(r => r.data);
};

export const firmarPea = (idOrUuid: number | string, dto: FirmarPeaDto): Promise<PeaFirmaResultadoDto> => {
    const url = typeof idOrUuid === 'string' && idOrUuid.includes('-')
        ? `/pea/uuid/${idOrUuid}/firmar`
        : `/pea/${idOrUuid}/firmar`;
    return api.post(url, {
        password: dto.password,
        rol_firmante: dto.rolFirmante,
        tipo_firma: dto.tipoFirma,
        certificado_p12_base64: dto.certificadoP12Base64,
        contrasenia_p12: dto.contraseniaP12,
        motivo: dto.motivo
    }).then(r => r.data);
};

export const clonarPeaPeriodo = (id: number, nuevoPeriodo: string): Promise<PeaDto> =>
    api.post(`/pea/${id}/clonar`, null, { params: { nuevoPeriodo } }).then(r => r.data);

export const getObservacionesPea = (idOrUuid: number | string): Promise<PeaObservacionDto[]> => {
    const url = typeof idOrUuid === 'string' && idOrUuid.includes('-')
        ? `/pea/uuid/${idOrUuid}/observaciones`
        : `/pea/${idOrUuid}/observaciones`;
    return api.get(url).then(r => r.data);
};

export const agregarObservacionPea = (
    idOrUuid: number | string,
    req: { rolObservador?: string; seccionAfectada?: string; texto: string }
): Promise<PeaObservacionDto> => {
    const url = typeof idOrUuid === 'string' && idOrUuid.includes('-')
        ? `/pea/uuid/${idOrUuid}/observaciones`
        : `/pea/${idOrUuid}/observaciones`;
    return api.post(url, {
        rol_observador: req.rolObservador,
        seccion_afectada: req.seccionAfectada,
        texto: req.texto
    }).then(r => r.data);
};

export const subsanarObservacionPea = (idObs: number, respuestaDocente: string): Promise<{ success: boolean }> =>
    api.patch(`/pea/observaciones/${idObs}/subsanar`, {
        respuesta_docente: respuestaDocente
    }).then(r => r.data);

export const eliminarObservacionPea = (idObs: number): Promise<{ success: boolean }> =>
    api.delete(`/pea/observaciones/${idObs}`).then(r => r.data);

export const getTrazabilidadPea = (idOrUuid: number | string): Promise<PeaTrazabilidadDto[]> => {
    const url = typeof idOrUuid === 'string' && idOrUuid.includes('-')
        ? `/pea/uuid/${idOrUuid}/trazabilidad`
        : `/pea/${idOrUuid}/trazabilidad`;
    return api.get(url).then(r => r.data);
};

export interface PeaBandejaItemDto {
    id_pea: number;
    uuid: string;
    id_asignacion?: number;
    id_expediente?: number | null;
    id_carrera: number;
    nombre_carrera: string;
    id_asignatura: number;
    nombre_asignatura: string;
    codigo_asignatura?: string;
    id_periodo: string;
    id_docente_elaborador?: string;
    nombre_docente_elaborador?: string;
    modalidad: string;
    semestre_nivel?: string;
    paralelo?: string;
    total_horas_asignatura: number;
    creditos: number;
    estado: string;
    version: number;
    fecha_modificacion?: string;

    // Circuito de 4 Firmas
    firma_docente: boolean;
    fecha_elaborado?: string;
    firma_coord: boolean;
    fecha_revisado_coord?: string;
    firma_acad: boolean;
    fecha_revisado_acad?: string;
    firma_vicerrector: boolean;
    fecha_aprobado?: string;
    total_firmas_completadas: number;

        total_observaciones_pendientes: number;
    estado_colaboracion?: 'Pendiente' | 'Aprobada' | 'Rechazada' | string;
    uuid_colaboracion?: string;
}

export interface SolicitarColaboracionDto {
    idAsignacion: number;
    idPea?: number;
    uuidPea?: string;
    motivo?: string;
}

export interface ResponderColaboracionDto {
    aceptar: boolean;
    motivo?: string;
}

export interface PeaColaboracionItemDto {
    id_colaboracion: number;
    uuid: string;
    id_pea?: number;
    uuid_pea?: string;
    id_asignacion: number;
    id_docente_titular: string;
    id_docente_colaborador: string;
    nombre_docente_colaborador?: string;
    nombre_asignatura?: string;
    estado: 'Pendiente' | 'Aprobada' | 'Rechazada' | string;
    fecha_solicitud: string;
    fecha_respuesta?: string;
}

export const solicitarColaboracion = (dto: SolicitarColaboracionDto): Promise<PeaColaboracionItemDto> =>
    api.post('/pea/colaboraciones/solicitar', {
        id_asignacion: dto.idAsignacion,
        id_pea: dto.idPea,
        uuid_pea: dto.uuidPea,
        motivo: dto.motivo
    }).then(r => r.data);

export const responderColaboracion = (uuid: string, aceptar: boolean, motivo?: string): Promise<{ success: boolean; mensaje?: string }> =>
    api.post('/pea/colaboraciones/' + uuid + '/responder', {
        aceptar,
        motivo
    }).then(r => r.data);

export const cancelarSolicitudColaboracion = (uuid: string): Promise<{ success: boolean }> =>
    api.post('/pea/colaboraciones/' + uuid + '/cancelar').then(r => r.data);

export const getMisSolicitudesColaboracion = (): Promise<PeaColaboracionItemDto[]> =>
    api.get('/pea/colaboraciones/mis-solicitudes').then(r => r.data);

export const getSolicitudesColaboracionRecibidas = (): Promise<PeaColaboracionItemDto[]> =>
    api.get('/pea/colaboraciones/recibidas').then(r => r.data);


export const getBandejaPeas = (params?: {
    idPeriodo?: string;
    idCarrera?: number;
    estado?: string;
}): Promise<PeaBandejaItemDto[]> =>
    api.get('/pea/bandeja', {
        params: {
            idPeriodo: params?.idPeriodo,
            idCarrera: params?.idCarrera,
            estado: params?.estado
        }
    }).then(r => r.data);



export const getPeasOtrosDocentes = (params?: {
    idPeriodo?: string;
    idCarrera?: number;
}): Promise<PeaBandejaItemDto[]> =>
    api.get('/pea/otros-docentes', {
        params: {
            idPeriodo: params?.idPeriodo,
            idCarrera: params?.idCarrera
        }
    }).then(r => r.data);

export const descargarDossierInstitucionalPdf = async (params?: {
    idPeriodo?: string;
    idCarrera?: number;
}): Promise<{ blob: Blob; filename: string }> => {
    const response = await api.get('/pea/dossier-pdf', {
        params: {
            idPeriodo: params?.idPeriodo,
            idCarrera: params?.idCarrera
        },
        responseType: 'blob'
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const fallback = `DOSSIER_INSTITUCIONAL_PEA_${params?.idPeriodo || 'PERIODO'}.pdf`;
    const filename = parseFilenameFromDisposition(response.headers?.['content-disposition'], fallback);
    return { blob, filename };
};

export type BatchExportFormat = 'zip' | 'pdf_consolidado';

export interface DescargaLotePeaPayload {
    formato: BatchExportFormat;
    all_matching_filter: boolean;
    uuids: string[];
    id_periodo?: string | null;
    id_carrera?: number | null;
    estado?: string | null;
    modalidad?: string | null;
    id_docente?: string | null;
    search?: string | null;
    template_code?: string | null;
}

export const descargarLotePeas = async (
    payload: DescargaLotePeaPayload
): Promise<{ fileName: string; totalDocumentos: number }> => {
    const response = await api.post('/pea/descarga-lote', payload, {
        responseType: 'blob'
    });
    const isPdf = payload.formato === 'pdf_consolidado';
    const contentType = isPdf ? 'application/pdf' : 'application/zip';
    const fallback = `DOSIER_LOTE_${payload.id_periodo || 'FILTRO'}.${isPdf ? 'pdf' : 'zip'}`;
    const fileName = parseFilenameFromDisposition(response.headers?.['content-disposition'], fallback);
    const totalDocumentos = Number(response.headers?.['x-batch-total-documents'] ?? 0);

    const blob = new Blob([response.data], { type: contentType });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    return { fileName, totalDocumentos };
};

