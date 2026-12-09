using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using dosier_application.Curriculum.Interfaces;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Dosier.Infrastructure.Common.Documents
{
    public class DocumentVerificationService : IDocumentVerificationService
    {
        private readonly DosierContext _context;
        private readonly IDocumentAuditRepository _auditRepository;
        private readonly IDocumentTemplateRepository _templateRepository;
        private readonly IAutoridadCurricularResolver? _autoridadResolver;
        private readonly ILogger<DocumentVerificationService> _logger;

        public DocumentVerificationService(
            DosierContext context,
            IDocumentAuditRepository auditRepository,
            IDocumentTemplateRepository templateRepository,
            ILogger<DocumentVerificationService> logger,
            IAutoridadCurricularResolver? autoridadResolver = null)
        {
            _context = context;
            _auditRepository = auditRepository;
            _templateRepository = templateRepository;
            _autoridadResolver = autoridadResolver;
            _logger = logger;
        }

        public async Task<DocumentVerificationResultDto?> VerifyDocumentByCodeAsync(string code, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(code)) return null;

            code = code.Trim();

            // 1. Intentar buscar por código de trazabilidad del documento original
            var auditEntry = await _auditRepository.FindByTraceabilityCodeAsync(code, ct);

            // 1.1 Si no está en auditEntry, buscar en instancias de documentos emitidos (Certificados / DocumentInstances)
            DocumentInstance? docInstance = null;
            if (auditEntry == null)
            {
                docInstance = await _context.DocumentInstances.AsNoTracking()
                    .FirstOrDefaultAsync(d => d.TraceabilityCode == code || d.Uuid == code, ct);
            }

            // 2. Si no se encuentra, intentar buscar por un código de firma (DFRM-*)
            DocDocumentoFirma? firmaBusqueda = null;
            if (auditEntry == null && docInstance == null)
            {
                firmaBusqueda = await _context.DocDocumentoFirmas.AsNoTracking()
                    .FirstOrDefaultAsync(f => f.FirmaCode == code, ct);

                if (firmaBusqueda != null && !string.IsNullOrWhiteSpace(firmaBusqueda.DocumentoUuid))
                {
                    auditEntry = await _context.DocumentAuditEntries.AsNoTracking()
                        .FirstOrDefaultAsync(e => e.EntityUuid == firmaBusqueda.DocumentoUuid, ct);
                }
            }

            if (auditEntry == null && docInstance == null && firmaBusqueda == null)
            {
                return null;
            }

            string templateName = "Documento Oficial DOSIER";
            string templateCodeFound = auditEntry?.TemplateCode ?? docInstance?.TemplateCode ?? "DFRM-VERIFY";

            try
            {
                var template = await _templateRepository.FindByCodeAsync(templateCodeFound, ct);
                if (template != null)
                {
                    templateName = template.Name;
                }
                else if (docInstance != null && !string.IsNullOrWhiteSpace(docInstance.Title))
                {
                    templateName = docInstance.Title;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "[DOSIER CORE] No se pudo obtener el nombre de la plantilla {Code}", templateCodeFound);
            }

            // 3. Obtener todas las firmas asociadas a este documento ordenadas por fecha (cascada de firmas)
            var firmasDb = new List<DocDocumentoFirma>();
            string docUuidToSearch = auditEntry?.EntityUuid ?? firmaBusqueda?.DocumentoUuid ?? "";

            if (!string.IsNullOrWhiteSpace(docUuidToSearch))
            {
                firmasDb = await _context.DocDocumentoFirmas.AsNoTracking()
                    .Where(f => f.DocumentoUuid == docUuidToSearch)
                    .OrderBy(f => f.FechaFirma)
                    .ToListAsync(ct);
            }

            if (firmasDb.Count == 0 && firmaBusqueda != null)
            {
                firmasDb.Add(firmaBusqueda);
            }

            var firmasList = firmasDb.Select(MapFirmaToDto).ToList();

            string generatedBy = auditEntry?.GeneratedBy ?? docInstance?.CreatedBy ?? "Sistema DOSIER";
            if (auditEntry == null && docInstance != null && !string.IsNullOrEmpty(docInstance.DataSnapshotJson))
            {
                try
                {
                    using var snap = JsonDocument.Parse(docInstance.DataSnapshotJson);
                    if (snap.RootElement.TryGetProperty("RecipientName", out var rn) && !string.IsNullOrWhiteSpace(rn.GetString()))
                    {
                        generatedBy = rn.GetString()!;
                    }
                }
                catch { }
            }
            else if (auditEntry == null && firmaBusqueda != null && firmasList.Count > 0)
            {
                generatedBy = firmasList[0].FirmanteNombre;
            }

            return new DocumentVerificationResultDto
            {
                TemplateCode = templateCodeFound,
                TemplateName = templateName,
                TemplateVersion = auditEntry != null ? auditEntry.TemplateVersion.ToString() : (docInstance?.TemplateVersion.ToString() ?? "1.0"),
                Category = auditEntry != null ? auditEntry.Category.ToString() : "DocumentVerification",
                GeneratedBy = generatedBy,
                GeneratedAt = auditEntry?.GeneratedAt ?? docInstance?.CreatedAt ?? firmaBusqueda?.FechaFirma ?? DateTime.UtcNow,
                FileHash = auditEntry?.FileHash ?? docInstance?.FileHash ?? firmaBusqueda?.DocHash ?? "N/A",
                FileName = auditEntry?.FileName ?? (docInstance != null ? $"Certificado_{docInstance.TraceabilityCode ?? docInstance.Uuid}.pdf" : $"Firma_{firmaBusqueda?.FirmaCode}.pdf"),
                Signatures = firmasList
            };
        }

        public async Task<List<DocenteSearchItemDto>> BuscarDocentesConAlcanceAsync(
            string? query,
            string? idPeriodo,
            int? idCarrera,
            string solicitanteIdSigafi,
            int? solicitanteIdUsuario,
            IReadOnlyCollection<string> roles,
            CancellationToken ct = default)
        {
            var scope = await ResolverAlcanceAsync(solicitanteIdSigafi, idPeriodo, roles, ct);
            var cleanQuery = query?.Trim();

            var profQuery = _context.Profesores.AsNoTracking()
                .Where(p => p.Activo == 1 || p.Activo == null);

            if (scope.IsDocenteOnly)
            {
                profQuery = profQuery.Where(p => p.IdProfesor == solicitanteIdSigafi);
            }
            else if (!string.IsNullOrWhiteSpace(cleanQuery))
            {
                var qLower = cleanQuery.ToLower();
                profQuery = profQuery.Where(p =>
                    p.IdProfesor.ToLower().Contains(qLower) ||
                    (p.Nombres != null && p.Nombres.ToLower().Contains(qLower)) ||
                    (p.Apellidos != null && p.Apellidos.ToLower().Contains(qLower)) ||
                    (p.Email != null && p.Email.ToLower().Contains(qLower)));
            }

            var profesores = await profQuery
                .OrderBy(p => p.Apellidos)
                .ThenBy(p => p.Nombres)
                .Take(scope.IsCoordCarrera ? 250 : 60)
                .ToListAsync(ct);

            if (profesores.Count == 0) return new List<DocenteSearchItemDto>();

            var profIds = profesores.Select(p => p.IdProfesor).ToList();

            var asigQuery = _context.AsignacionesProfesores.AsNoTracking()
                .Where(a => profIds.Contains(a.IdProfesor) && a.Activo == 1);
            if (!string.IsNullOrWhiteSpace(idPeriodo))
            {
                asigQuery = asigQuery.Where(a => a.IdPeriodo == idPeriodo.Trim());
            }

            var asignaciones = await (
                from a in asigQuery
                join c in _context.Cursos.AsNoTracking() on a.IdNivel equals c.IdNivel
                join car in _context.Carreras.AsNoTracking() on c.IdCarrera equals car.IdCarrera
                where car.EsInstituto == 1
                select new { a.IdProfesor, a.IdAsignacion, car.IdCarrera, NombreCarrera = car.Carrera1 }
            ).ToListAsync(ct);

            var peasQuery = _context.DocPeas.AsNoTracking()
                .Where(p => p.Activo && p.IdDocenteElaborador != null && profIds.Contains(p.IdDocenteElaborador));
            if (!string.IsNullOrWhiteSpace(idPeriodo))
            {
                peasQuery = peasQuery.Where(p => p.IdPeriodo == idPeriodo.Trim());
            }

            var peas = await peasQuery
                .Select(p => new { p.IdDocenteElaborador, p.IdCarrera, p.Uuid })
                .ToListAsync(ct);

            var usersList = await _context.Users.AsNoTracking()
                .Where(u => u.IdSigafi != null && profIds.Contains(u.IdSigafi))
                .Select(u => new { u.IdUsuario, u.IdSigafi, u.EmailInstitucional, u.Nombre })
                .ToListAsync(ct);
            var userBySigafi = usersList
                .Where(u => !string.IsNullOrWhiteSpace(u.IdSigafi))
                .GroupBy(u => u.IdSigafi!)
                .ToDictionary(g => g.Key, g => g.First());

            var docInstanceCreatorKeys = new HashSet<string>(profIds, StringComparer.OrdinalIgnoreCase);
            foreach (var u in usersList)
            {
                docInstanceCreatorKeys.Add(u.IdUsuario.ToString());
                docInstanceCreatorKeys.Add($"USR-{u.IdUsuario}");
                if (!string.IsNullOrWhiteSpace(u.EmailInstitucional)) docInstanceCreatorKeys.Add(u.EmailInstitucional);
                if (!string.IsNullOrWhiteSpace(u.Nombre)) docInstanceCreatorKeys.Add(u.Nombre);
            }

            var instances = await _context.DocumentInstances.AsNoTracking()
                .Where(d => docInstanceCreatorKeys.Contains(d.CreatedBy))
                .Select(d => new { d.Uuid, d.EntityUuid, d.CreatedBy })
                .ToListAsync(ct);

            var carrerasMap = await _context.Carreras.AsNoTracking()
                .Where(c => c.EsInstituto == 1)
                .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1 ?? $"Carrera {c.IdCarrera}", ct);

            var result = new List<DocenteSearchItemDto>();
            foreach (var prof in profesores)
            {
                var asigsProf = asignaciones.Where(a => a.IdProfesor == prof.IdProfesor).ToList();
                var peasProf = peas.Where(p => string.Equals(p.IdDocenteElaborador, prof.IdProfesor, StringComparison.OrdinalIgnoreCase)).ToList();

                var profCarreraIds = asigsProf.Select(a => a.IdCarrera)
                    .Concat(peasProf.Select(p => p.IdCarrera))
                    .Distinct()
                    .ToList();

                if (scope.IsCoordCarrera &&
                    !string.Equals(prof.IdProfesor, solicitanteIdSigafi, StringComparison.OrdinalIgnoreCase))
                {
                    if (!profCarreraIds.Any(cid => scope.CarrerasCoordinadas.Contains(cid)))
                        continue;
                }

                if (idCarrera.HasValue && !profCarreraIds.Contains(idCarrera.Value))
                    continue;

                userBySigafi.TryGetValue(prof.IdProfesor, out var userAcc);
                var peaUuids = peasProf.Select(p => p.Uuid).ToHashSet(StringComparer.OrdinalIgnoreCase);
                var personalKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { prof.IdProfesor };
                if (userAcc != null)
                {
                    personalKeys.Add(userAcc.IdUsuario.ToString());
                    personalKeys.Add($"USR-{userAcc.IdUsuario}");
                    if (!string.IsNullOrWhiteSpace(userAcc.EmailInstitucional)) personalKeys.Add(userAcc.EmailInstitucional);
                    if (!string.IsNullOrWhiteSpace(userAcc.Nombre)) personalKeys.Add(userAcc.Nombre);
                }

                int extraInstances = instances.Count(i =>
                    !peaUuids.Contains(i.EntityUuid) && personalKeys.Contains(i.CreatedBy));

                var carrerasNombres = profCarreraIds
                    .Select(cid => carrerasMap.TryGetValue(cid, out var cn) ? cn : null)
                    .Where(cn => !string.IsNullOrWhiteSpace(cn))
                    .Select(cn => cn!)
                    .Distinct()
                    .ToList();

                string nombreCompleto = $"{prof.Apellidos} {prof.Nombres}".Trim();
                if (string.IsNullOrWhiteSpace(nombreCompleto)) nombreCompleto = prof.IdProfesor;

                result.Add(new DocenteSearchItemDto
                {
                    IdProfesor = prof.IdProfesor,
                    IdUsuario = userAcc?.IdUsuario,
                    NombreCompleto = nombreCompleto,
                    Email = prof.Email ?? userAcc?.EmailInstitucional,
                    Titulo = prof.Titulo,
                    TotalAsignaturas = asigsProf.Count,
                    TotalDocumentos = peasProf.Count + extraInstances,
                    Carreras = carrerasNombres
                });

                if (result.Count >= 40) break;
            }

            return result;
        }

        public async Task<DocenteTrazabilidadResultDto?> ObtenerRecorridoDocenteAsync(
            string targetIdProfesor,
            string? idPeriodo,
            string solicitanteIdSigafi,
            int? solicitanteIdUsuario,
            IReadOnlyCollection<string> roles,
            CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(targetIdProfesor)) return null;
            targetIdProfesor = targetIdProfesor.Trim();

            var scope = await ResolverAlcanceAsync(solicitanteIdSigafi, idPeriodo, roles, ct);

            if (scope.IsDocenteOnly &&
                !string.Equals(targetIdProfesor, solicitanteIdSigafi, StringComparison.OrdinalIgnoreCase))
            {
                throw new UnauthorizedAccessException("Un docente solo puede consultar su propio recorrido documental.");
            }

            var prof = await _context.Profesores.AsNoTracking()
                .FirstOrDefaultAsync(p => p.IdProfesor == targetIdProfesor, ct);
            if (prof == null) return null;

            var userAcc = await _context.Users.AsNoTracking()
                .FirstOrDefaultAsync(u => u.IdSigafi == targetIdProfesor, ct);

            // Asignaturas del docente
            var asigBaseQuery = _context.AsignacionesProfesores.AsNoTracking()
                .Where(a => a.IdProfesor == targetIdProfesor && a.Activo == 1);
            if (!string.IsNullOrWhiteSpace(idPeriodo))
            {
                asigBaseQuery = asigBaseQuery.Where(a => a.IdPeriodo == idPeriodo.Trim());
            }

            var asignaturasRaw = await (
                from a in asigBaseQuery
                join asig in _context.Asignaturas.AsNoTracking() on a.IdAsignatura equals asig.IdAsignatura
                join c in _context.Cursos.AsNoTracking() on a.IdNivel equals c.IdNivel
                join car in _context.Carreras.AsNoTracking() on c.IdCarrera equals car.IdCarrera
                join mod in _context.Modalidades.AsNoTracking() on a.IdModalidad equals mod.IdModalidad into modJoin
                from mod in modJoin.DefaultIfEmpty()
                where car.EsInstituto == 1
                select new
                {
                    a.IdAsignacion,
                    CodigoAsignatura = asig.Codigo ?? string.Empty,
                    NombreAsignatura = asig.Asignatura1 ?? "Asignatura",
                    car.IdCarrera,
                    Carrera = car.Carrera1 ?? string.Empty,
                    a.IdPeriodo,
                    Modalidad = mod != null ? (mod.Modalidad1 ?? "Presencial") : "Presencial",
                    Semestre = c.Nivel ?? string.Empty,
                    a.Paralelo
                }
            ).ToListAsync(ct);

            // PEAs del docente (elaborador o colaborador)
            var peasQuery = _context.DocPeas.AsNoTracking()
                .Include(p => p.Trazabilidades)
                .Where(p => p.Activo &&
                    (p.IdDocenteElaborador == targetIdProfesor || p.IdDocenteColaborador == targetIdProfesor));
            if (!string.IsNullOrWhiteSpace(idPeriodo))
            {
                peasQuery = peasQuery.Where(p => p.IdPeriodo == idPeriodo.Trim());
            }
            var peas = await peasQuery
                .OrderByDescending(p => p.FechaModificacion)
                .ToListAsync(ct);

            // Validación RBAC para Coordinador de Carrera
            if (scope.IsCoordCarrera &&
                !string.Equals(targetIdProfesor, solicitanteIdSigafi, StringComparison.OrdinalIgnoreCase))
            {
                var profCarreras = asignaturasRaw.Select(a => a.IdCarrera)
                    .Concat(peas.Select(p => p.IdCarrera))
                    .Distinct();
                if (!profCarreras.Any(cid => scope.CarrerasCoordinadas.Contains(cid)))
                {
                    throw new UnauthorizedAccessException("No tiene permisos para consultar docentes fuera de su(s) carrera(s) coordinada(s).");
                }
            }

            var carrerasDict = await _context.Carreras.AsNoTracking()
                .Where(c => c.EsInstituto == 1)
                .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1 ?? string.Empty, ct);

            var asigIdsDePea = peas.Select(p => p.IdAsignatura).Distinct().ToList();
            var asignaturasPeaDict = await _context.Asignaturas.AsNoTracking()
                .Where(a => asigIdsDePea.Contains(a.IdAsignatura))
                .ToDictionaryAsync(a => a.IdAsignatura, a => new { a.Codigo, Nombre = a.Asignatura1 }, ct);

            // Identificadores del docente para buscar DocumentInstances y Firmas
            var personalKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { targetIdProfesor };
            if (userAcc != null)
            {
                personalKeys.Add(userAcc.IdUsuario.ToString());
                personalKeys.Add($"USR-{userAcc.IdUsuario}");
                if (!string.IsNullOrWhiteSpace(userAcc.EmailInstitucional)) personalKeys.Add(userAcc.EmailInstitucional);
                if (!string.IsNullOrWhiteSpace(userAcc.Nombre)) personalKeys.Add(userAcc.Nombre);
            }

            var peaUuids = peas.Select(p => p.Uuid).ToList();

            var instances = await _context.DocumentInstances.AsNoTracking()
                .Where(d => peaUuids.Contains(d.EntityUuid) || personalKeys.Contains(d.CreatedBy))
                .OrderByDescending(d => d.UpdatedAt)
                .ToListAsync(ct);

            var allDocUuids = peaUuids
                .Concat(instances.Select(i => i.Uuid))
                .Concat(instances.Select(i => i.EntityUuid))
                .Where(u => !string.IsNullOrWhiteSpace(u))
                .Distinct()
                .ToList();

            var trazUserIds = peas
                .SelectMany(p => p.Trazabilidades)
                .Where(t => t.IdUsuario.HasValue)
                .Select(t => t.IdUsuario!.Value)
                .Distinct()
                .ToList();
            var trazUsersDict = trazUserIds.Count > 0
                ? await _context.Users.AsNoTracking()
                    .Where(u => trazUserIds.Contains(u.IdUsuario))
                    .ToDictionaryAsync(u => u.IdUsuario, u => u.Nombre ?? u.EmailInstitucional ?? $"Usuario #{u.IdUsuario}", ct)
                : new Dictionary<int, string>();

            var firmasDb = allDocUuids.Count > 0
                ? await _context.DocDocumentoFirmas.AsNoTracking()
                    .Where(f => allDocUuids.Contains(f.DocumentoUuid))
                    .OrderBy(f => f.FechaFirma)
                    .ToListAsync(ct)
                : new List<DocDocumentoFirma>();

            var auditEntries = allDocUuids.Count > 0
                ? await _context.DocumentAuditEntries.AsNoTracking()
                    .Where(a => a.EntityUuid != null && allDocUuids.Contains(a.EntityUuid))
                    .OrderByDescending(a => a.GeneratedAt)
                    .ToListAsync(ct)
                : new List<DocumentAuditEntry>();

            var templatesDict = await _context.DocumentTemplates.AsNoTracking()
                .GroupBy(t => t.Code)
                .ToDictionaryAsync(g => g.Key, g => g.First().Name, ct);

            var documentos = new List<DocenteDocumentoResumenDto>();
            var timeline = new List<DocenteTimelineEventoDto>();

            // 1. Consolidar PEAs
            foreach (var pea in peas)
            {
                var asigInfo = asignaturasPeaDict.TryGetValue(pea.IdAsignatura, out var ai) ? ai : null;
                var tituloPea = asigInfo != null
                    ? $"{(string.IsNullOrWhiteSpace(asigInfo.Codigo) ? "" : asigInfo.Codigo + " · ")}{asigInfo.Nombre}"
                    : $"PEA #{pea.IdPea}";
                var carreraNombre = carrerasDict.TryGetValue(pea.IdCarrera, out var cn) ? cn : null;

                var instAsociada = instances.FirstOrDefault(i =>
                    string.Equals(i.EntityUuid, pea.Uuid, StringComparison.OrdinalIgnoreCase));
                var auditAsociado = auditEntries.FirstOrDefault(a =>
                    string.Equals(a.EntityUuid, pea.Uuid, StringComparison.OrdinalIgnoreCase));

                var firmasPea = firmasDb
                    .Where(f => string.Equals(f.DocumentoUuid, pea.Uuid, StringComparison.OrdinalIgnoreCase))
                    .Select(MapFirmaToDto)
                    .ToList();

                documentos.Add(new DocenteDocumentoResumenDto
                {
                    TipoOrigen = "PEA",
                    DocumentoUuid = pea.Uuid,
                    Titulo = tituloPea,
                    CodigoPlantilla = "PEA_OFICIAL",
                    Estado = pea.Estado,
                    Carrera = carreraNombre,
                    Periodo = pea.IdPeriodo,
                    TraceabilityCode = instAsociada?.TraceabilityCode ?? auditAsociado?.TraceabilityCode ?? firmasPea.LastOrDefault()?.FirmaCode,
                    FileHash = instAsociada?.FileHash ?? auditAsociado?.FileHash ?? firmasPea.LastOrDefault()?.DocHash,
                    FechaCreacion = pea.FechaCreacion,
                    FechaActualizacion = pea.FechaModificacion,
                    Firmas = firmasPea
                });

                foreach (var tr in pea.Trazabilidades)
                {
                    string actorTr = tr.IdUsuario.HasValue && trazUsersDict.TryGetValue(tr.IdUsuario.Value, out var un)
                        ? un
                        : (tr.IdUsuario.HasValue ? $"Usuario #{tr.IdUsuario.Value}" : "Sistema DOSIER");

                    timeline.Add(new DocenteTimelineEventoDto
                    {
                        Fecha = tr.FechaTransicion,
                        Tipo = "TRAZABILIDAD_PEA",
                        DocumentoUuid = pea.Uuid,
                        DocumentoTitulo = tituloPea,
                        Accion = $"Cambio de estado: {tr.EstadoAnterior} → {tr.EstadoNuevo}",
                        Actor = actorTr,
                        Detalle = tr.Motivo,
                        EstadoAnterior = tr.EstadoAnterior,
                        EstadoNuevo = tr.EstadoNuevo
                    });
                }
            }

            // 2. Consolidar otras instancias documentales (informes, actas, certificados)
            foreach (var inst in instances)
            {
                if (peaUuids.Contains(inst.EntityUuid, StringComparer.OrdinalIgnoreCase))
                    continue;

                var firmasInst = firmasDb
                    .Where(f => string.Equals(f.DocumentoUuid, inst.Uuid, StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(f.DocumentoUuid, inst.EntityUuid, StringComparison.OrdinalIgnoreCase))
                    .Select(MapFirmaToDto)
                    .ToList();

                var tituloInst = !string.IsNullOrWhiteSpace(inst.Title)
                    ? inst.Title!
                    : (templatesDict.TryGetValue(inst.TemplateCode, out var tn) ? tn : inst.TemplateCode);

                documentos.Add(new DocenteDocumentoResumenDto
                {
                    TipoOrigen = "INSTANCIA",
                    DocumentoUuid = inst.Uuid,
                    Titulo = tituloInst,
                    CodigoPlantilla = inst.TemplateCode,
                    Estado = inst.State.ToString(),
                    TraceabilityCode = inst.TraceabilityCode ?? firmasInst.LastOrDefault()?.FirmaCode,
                    FileHash = inst.FileHash ?? firmasInst.LastOrDefault()?.DocHash,
                    FechaCreacion = inst.CreatedAt,
                    FechaActualizacion = inst.UpdatedAt,
                    Firmas = firmasInst
                });
            }

            // 3. Agregar firmas y auditorías documentales a la línea de tiempo
            var docTitleByUuid = documentos.ToDictionary(d => d.DocumentoUuid, d => d.Titulo, StringComparer.OrdinalIgnoreCase);
            foreach (var inst in instances)
            {
                if (!docTitleByUuid.ContainsKey(inst.EntityUuid) && docTitleByUuid.TryGetValue(inst.Uuid, out var t))
                {
                    docTitleByUuid[inst.EntityUuid] = t;
                }
            }

            foreach (var f in firmasDb)
            {
                var dtoFirma = MapFirmaToDto(f);
                var docTitle = !string.IsNullOrWhiteSpace(f.DocumentoUuid) && docTitleByUuid.TryGetValue(f.DocumentoUuid, out var dt)
                    ? dt
                    : "Documento Institucional";
                timeline.Add(new DocenteTimelineEventoDto
                {
                    Fecha = f.FechaFirma,
                    Tipo = "FIRMA",
                    DocumentoUuid = f.DocumentoUuid ?? string.Empty,
                    DocumentoTitulo = docTitle,
                    Accion = dtoFirma.EsValida ? "Firma Digital Aplicada" : "Firma Revocada",
                    Actor = $"{dtoFirma.FirmanteNombre} ({dtoFirma.FirmanteRol})",
                    Detalle = dtoFirma.EsValida ? $"Código {dtoFirma.FirmaCode}" : dtoFirma.MotivoRevocacion,
                    FirmaCode = dtoFirma.FirmaCode
                });
            }

            foreach (var au in auditEntries)
            {
                var docTitle = !string.IsNullOrWhiteSpace(au.EntityUuid) && docTitleByUuid.TryGetValue(au.EntityUuid, out var dt)
                    ? dt
                    : au.TemplateCode;
                timeline.Add(new DocenteTimelineEventoDto
                {
                    Fecha = au.GeneratedAt,
                    Tipo = "AUDITORIA_DOC",
                    DocumentoUuid = au.EntityUuid ?? string.Empty,
                    DocumentoTitulo = docTitle,
                    Accion = "Emisión / Sellado Documental",
                    Actor = au.GeneratedBy ?? string.Empty,
                    Detalle = $"Trazabilidad {au.TraceabilityCode}",
                    FirmaCode = au.TraceabilityCode
                });
            }

            string nombreCompleto = $"{prof.Apellidos} {prof.Nombres}".Trim();
            if (string.IsNullOrWhiteSpace(nombreCompleto)) nombreCompleto = prof.IdProfesor;

            return new DocenteTrazabilidadResultDto
            {
                Docente = new DocenteSearchItemDto
                {
                    IdProfesor = prof.IdProfesor,
                    IdUsuario = userAcc?.IdUsuario,
                    NombreCompleto = nombreCompleto,
                    Email = prof.Email ?? userAcc?.EmailInstitucional,
                    Titulo = prof.Titulo,
                    TotalAsignaturas = asignaturasRaw.Count,
                    TotalDocumentos = documentos.Count,
                    Carreras = asignaturasRaw.Select(a => a.Carrera).Distinct().ToList()
                },
                PeriodoConsultado = idPeriodo,
                Asignaturas = asignaturasRaw.Select(a => new DocenteAsignaturaResumenDto
                {
                    IdAsignacion = a.IdAsignacion,
                    CodigoAsignatura = a.CodigoAsignatura,
                    NombreAsignatura = a.NombreAsignatura,
                    Carrera = a.Carrera,
                    Periodo = a.IdPeriodo,
                    Modalidad = a.Modalidad,
                    Semestre = a.Semestre,
                    Paralelo = a.Paralelo
                }).ToList(),
                Documentos = documentos.OrderByDescending(d => d.FechaActualizacion).ToList(),
                Recorrido = timeline.OrderByDescending(t => t.Fecha).ToList()
            };
        }

        private async Task<(bool IsGlobal, bool IsCoordCarrera, bool IsDocenteOnly, List<int> CarrerasCoordinadas)> ResolverAlcanceAsync(
            string solicitanteIdSigafi,
            string? idPeriodo,
            IReadOnlyCollection<string> roles,
            CancellationToken ct)
        {
            var norm = roles.Select(r => r.Trim().ToLowerInvariant()).ToHashSet();
            bool isGlobal = norm.Contains("dosier_admin") ||
                            norm.Contains("admin") ||
                            norm.Contains("dosier_coord_acad") ||
                            norm.Contains("dosier_vicerrector");
            if (isGlobal)
                return (true, false, false, new List<int>());

            if (norm.Contains("dosier_coord_carrera"))
            {
                List<int> carreras = new();
                if (_autoridadResolver != null && !string.IsNullOrWhiteSpace(solicitanteIdSigafi))
                {
                    carreras = await _autoridadResolver.GetCarrerasCoordinadasAsync(solicitanteIdSigafi, idPeriodo, ct);
                }
                return (false, true, false, carreras);
            }

            return (false, false, true, new List<int>());
        }

        private static DocumentVerificationSignatureDto MapFirmaToDto(DocDocumentoFirma f)
        {
            string firmanteNombre = f.FirmanteId;
            try
            {
                using var doc = JsonDocument.Parse(f.FirmaMetadata ?? "{}");
                firmanteNombre = doc.RootElement.TryGetProperty("nombre", out var n)
                    ? n.GetString() ?? f.FirmanteId
                    : f.FirmanteId;
            }
            catch { }

            return new DocumentVerificationSignatureDto
            {
                FirmaCode = f.FirmaCode ?? string.Empty,
                FirmanteNombre = firmanteNombre ?? string.Empty,
                FirmanteRol = f.FirmanteRol ?? string.Empty,
                FechaFirma = f.FechaFirma,
                DocHash = f.DocHash ?? string.Empty,
                EsValida = f.EsValida,
                RevocadaEn = f.RevocadaEn,
                MotivoRevocacion = f.MotivoRevocacion
            };
        }
    }
}
