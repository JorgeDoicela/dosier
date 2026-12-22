using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using dosier_application.Curriculum.Interfaces;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Dosier.Infrastructure.Common.Documents
{
    public partial class DocumentVerificationService : IDocumentVerificationService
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
            var docUuidsToSearch = new[]
                {
                    auditEntry?.EntityUuid,
                    docInstance?.Uuid,
                    docInstance?.EntityUuid,
                    firmaBusqueda?.DocumentoUuid
                }
                .Where(u => !string.IsNullOrWhiteSpace(u))
                .Select(u => u!.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            if (docUuidsToSearch.Count > 0)
            {
                firmasDb = await _context.DocDocumentoFirmas.AsNoTracking()
                    .Where(f => f.DocumentoUuid != null && docUuidsToSearch.Contains(f.DocumentoUuid))
                    .OrderBy(f => f.FechaFirma)
                    .ToListAsync(ct);
            }

            if (firmasDb.Count == 0 && firmaBusqueda != null)
            {
                firmasDb.Add(firmaBusqueda);
            }

            var firmasList = firmasDb
                .GroupBy(f => f.FirmaCode ?? f.IdFirma.ToString(), StringComparer.OrdinalIgnoreCase)
                .Select(g => MapFirmaToDto(g.First()))
                .ToList();

            var emptyTemplates = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            templateName = NormalizeDocumentTitle(templateName, templateCodeFound, emptyTemplates);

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
            var cleanPeriodo = string.IsNullOrWhiteSpace(idPeriodo) ? null : idPeriodo.Trim();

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
            else if (cleanPeriodo != null || idCarrera.HasValue || scope.IsCoordCarrera)
            {
                // Evitar truncado alfabético: obtener primero el universo real de profesores con actividad en el período/carrera
                var activeAsigQuery = _context.AsignacionesProfesores.AsNoTracking()
                    .Where(a => a.Activo == 1);
                if (cleanPeriodo != null)
                    activeAsigQuery = activeAsigQuery.Where(a => a.IdPeriodo == cleanPeriodo);

                var activeAsigProfIds = await (
                    from a in activeAsigQuery
                    join c in _context.Cursos.AsNoTracking() on a.IdNivel equals c.IdNivel
                    join car in _context.Carreras.AsNoTracking() on c.IdCarrera equals car.IdCarrera
                    where car.EsInstituto == 1
                        && (!idCarrera.HasValue || car.IdCarrera == idCarrera.Value)
                        && (!scope.IsCoordCarrera || scope.CarrerasCoordinadas.Contains(car.IdCarrera))
                    select a.IdProfesor
                ).Distinct().ToListAsync(ct);

                var activePeasQuery = _context.DocPeas.AsNoTracking().Where(p => p.Activo);
                if (cleanPeriodo != null)
                    activePeasQuery = activePeasQuery.Where(p => p.IdPeriodo == cleanPeriodo);
                if (idCarrera.HasValue)
                    activePeasQuery = activePeasQuery.Where(p => p.IdCarrera == idCarrera.Value);
                if (scope.IsCoordCarrera)
                    activePeasQuery = activePeasQuery.Where(p => scope.CarrerasCoordinadas.Contains(p.IdCarrera));

                var activePeaProfIds = await activePeasQuery
                    .Select(p => new { p.IdDocenteElaborador, p.IdDocenteColaborador })
                    .ToListAsync(ct);

                var candidateIds = new HashSet<string>(activeAsigProfIds, StringComparer.OrdinalIgnoreCase);
                foreach (var p in activePeaProfIds)
                {
                    if (!string.IsNullOrWhiteSpace(p.IdDocenteElaborador)) candidateIds.Add(p.IdDocenteElaborador);
                    if (!string.IsNullOrWhiteSpace(p.IdDocenteColaborador)) candidateIds.Add(p.IdDocenteColaborador);
                }
                if (scope.IsCoordCarrera && !string.IsNullOrWhiteSpace(solicitanteIdSigafi))
                {
                    candidateIds.Add(solicitanteIdSigafi);
                }

                if (candidateIds.Count > 0)
                {
                    var candidateList = candidateIds.ToList();
                    profQuery = profQuery.Where(p => candidateList.Contains(p.IdProfesor));
                }
            }

            var profesores = await profQuery
                .OrderBy(p => p.Apellidos)
                .ThenBy(p => p.Nombres)
                .Take(250)
                .ToListAsync(ct);

            var profIds = profesores.Select(p => p.IdProfesor).ToList();

            var asigQuery = _context.AsignacionesProfesores.AsNoTracking()
                .Where(a => profIds.Contains(a.IdProfesor) && a.Activo == 1);
            if (cleanPeriodo != null)
            {
                asigQuery = asigQuery.Where(a => a.IdPeriodo == cleanPeriodo);
            }

            var asignaciones = profIds.Count > 0
                ? await (
                    from a in asigQuery
                    join c in _context.Cursos.AsNoTracking() on a.IdNivel equals c.IdNivel
                    join car in _context.Carreras.AsNoTracking() on c.IdCarrera equals car.IdCarrera
                    where car.EsInstituto == 1
                    select new { a.IdProfesor, a.IdAsignacion, car.IdCarrera, NombreCarrera = car.Carrera1 }
                ).ToListAsync(ct)
                : new();

            var peasQuery = _context.DocPeas.AsNoTracking()
                .Where(p => p.Activo &&
                    ((p.IdDocenteElaborador != null && profIds.Contains(p.IdDocenteElaborador)) ||
                     (p.IdDocenteColaborador != null && profIds.Contains(p.IdDocenteColaborador))));
            if (cleanPeriodo != null)
            {
                peasQuery = peasQuery.Where(p => p.IdPeriodo == cleanPeriodo);
            }

            var peas = profIds.Count > 0
                ? await peasQuery
                    .Select(p => new { p.IdDocenteElaborador, p.IdDocenteColaborador, p.IdCarrera, p.Uuid })
                    .ToListAsync(ct)
                : new();

            var usersList = await _context.Users.AsNoTracking()
                .Include(u => u.UserRoles)
                    .ThenInclude(ur => ur.Role)
                .Where(u => u.Activo)
                .ToListAsync(ct);

            var userBySigafi = usersList
                .Where(u => !string.IsNullOrWhiteSpace(u.IdSigafi))
                .GroupBy(u => u.IdSigafi!, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

            var docInstanceCreatorKeys = new HashSet<string>(profIds, StringComparer.OrdinalIgnoreCase);
            foreach (var u in usersList)
            {
                docInstanceCreatorKeys.Add(u.IdUsuario.ToString());
                docInstanceCreatorKeys.Add($"USR-{u.IdUsuario}");
                if (!string.IsNullOrWhiteSpace(u.IdSigafi)) docInstanceCreatorKeys.Add(u.IdSigafi);
                if (!string.IsNullOrWhiteSpace(u.EmailInstitucional)) docInstanceCreatorKeys.Add(u.EmailInstitucional);
                if (!string.IsNullOrWhiteSpace(u.Nombre)) docInstanceCreatorKeys.Add(u.Nombre);
            }

            var instancesQuery = _context.DocumentInstances.AsNoTracking()
                .Where(d =>
                    (d.IdDocentePropietario != null && profIds.Contains(d.IdDocentePropietario)) ||
                    docInstanceCreatorKeys.Contains(d.CreatedBy));
            if (cleanPeriodo != null)
            {
                instancesQuery = instancesQuery.Where(d => d.IdPeriodo == cleanPeriodo || d.IdPeriodo == null);
            }

            var instances = await instancesQuery
                .Select(d => new { d.Uuid, d.EntityUuid, d.CreatedBy, d.IdDocentePropietario, d.IdCarrera, d.IdPeriodo })
                .ToListAsync(ct);

            var firmasCountRaw = await _context.DocDocumentoFirmas.AsNoTracking()
                .Where(f => f.EsValida && docInstanceCreatorKeys.Contains(f.FirmanteId))
                .Select(f => f.FirmanteId)
                .ToListAsync(ct);

            var carrerasMap = await _context.Carreras.AsNoTracking()
                .Where(c => c.EsInstituto == 1)
                .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1 ?? $"Carrera {c.IdCarrera}", ct);

            var result = new List<DocenteSearchItemDto>();
            var addedPersonIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (var prof in profesores)
            {
                var asigsProf = asignaciones.Where(a => a.IdProfesor == prof.IdProfesor).ToList();
                var peasProf = peas.Where(p =>
                    string.Equals(p.IdDocenteElaborador, prof.IdProfesor, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(p.IdDocenteColaborador, prof.IdProfesor, StringComparison.OrdinalIgnoreCase)).ToList();

                userBySigafi.TryGetValue(prof.IdProfesor, out var userAcc);
                var personalKeys = BuildPersonalKeys(prof.IdProfesor, userAcc);

                var peaUuids = peasProf.Select(p => p.Uuid).ToHashSet(StringComparer.OrdinalIgnoreCase);
                var instsProf = instances.Where(i =>
                    !peaUuids.Contains(i.EntityUuid) &&
                    (string.Equals(i.IdDocentePropietario, prof.IdProfesor, StringComparison.OrdinalIgnoreCase) ||
                     personalKeys.Contains(i.CreatedBy)) &&
                    (cleanPeriodo == null || string.Equals(i.IdPeriodo, cleanPeriodo, StringComparison.OrdinalIgnoreCase))).ToList();

                var profCarreraIds = asigsProf.Select(a => a.IdCarrera)
                    .Concat(peasProf.Select(p => p.IdCarrera))
                    .Concat(instsProf.Where(i => i.IdCarrera.HasValue).Select(i => i.IdCarrera!.Value))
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

                int totalFirmas = firmasCountRaw.Count(fid => personalKeys.Contains(fid));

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
                    RolPrincipal = ResolveUserRoleDisplay(userAcc, hasProfesorRecord: true),
                    TotalAsignaturas = asigsProf.Count,
                    TotalDocumentos = peasProf.Count + instsProf.Count,
                    TotalFirmas = totalFirmas,
                    Carreras = carrerasNombres
                });
                addedPersonIds.Add(prof.IdProfesor);
            }

            // Incluir también usuarios institucionales (autoridades / administradores) sin registro en Profesores
            if (scope.IsGlobal && !idCarrera.HasValue)
            {
                foreach (var u in usersList)
                {
                    var keyId = !string.IsNullOrWhiteSpace(u.IdSigafi) ? u.IdSigafi.Trim() : $"USR-{u.IdUsuario}";
                    if (addedPersonIds.Contains(keyId)) continue;

                    if (!string.IsNullOrWhiteSpace(cleanQuery))
                    {
                        bool matches =
                            keyId.Contains(cleanQuery, StringComparison.OrdinalIgnoreCase) ||
                            (!string.IsNullOrWhiteSpace(u.Nombre) && u.Nombre.Contains(cleanQuery, StringComparison.OrdinalIgnoreCase)) ||
                            (!string.IsNullOrWhiteSpace(u.EmailInstitucional) && u.EmailInstitucional.Contains(cleanQuery, StringComparison.OrdinalIgnoreCase));
                        if (!matches) continue;
                    }

                    var personalKeys = BuildPersonalKeys(keyId, u);
                    int instCount = instances.Count(i =>
                        personalKeys.Contains(i.CreatedBy) &&
                        (cleanPeriodo == null || string.Equals(i.IdPeriodo, cleanPeriodo, StringComparison.OrdinalIgnoreCase)));
                    int totalFirmas = firmasCountRaw.Count(fid => personalKeys.Contains(fid));

                    // Si no hay búsqueda explícita, incluir autoridades/admins o usuarios con documentos/firmas
                    string rolDisplay = ResolveUserRoleDisplay(u, hasProfesorRecord: false);
                    bool esAutoridad = rolDisplay != "Usuario";
                    if (string.IsNullOrWhiteSpace(cleanQuery) && !esAutoridad && instCount == 0 && totalFirmas == 0)
                        continue;

                    result.Add(new DocenteSearchItemDto
                    {
                        IdProfesor = keyId,
                        IdUsuario = u.IdUsuario,
                        NombreCompleto = !string.IsNullOrWhiteSpace(u.Nombre) ? u.Nombre.Trim() : (u.EmailInstitucional ?? keyId),
                        Email = u.EmailInstitucional,
                        RolPrincipal = rolDisplay,
                        TotalAsignaturas = 0,
                        TotalDocumentos = instCount,
                        TotalFirmas = totalFirmas,
                        Carreras = new List<string>()
                    });
                    addedPersonIds.Add(keyId);
                }
            }

            return result
                .OrderByDescending(r => r.TotalDocumentos + r.TotalFirmas)
                .ThenBy(r => r.NombreCompleto)
                .Take(100)
                .ToList();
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
            var cleanPeriodo = string.IsNullOrWhiteSpace(idPeriodo) ? null : idPeriodo.Trim();

            var scope = await ResolverAlcanceAsync(solicitanteIdSigafi, cleanPeriodo, roles, ct);

            // Soportar tanto ID de SIGAFI como USR-{idUsuario} para autoridades/administradores sin registro en Profesores
            int? parsedUserId = null;
            if (targetIdProfesor.StartsWith("USR-", StringComparison.OrdinalIgnoreCase) &&
                int.TryParse(targetIdProfesor.AsSpan(4), out int uidParsed))
            {
                parsedUserId = uidParsed;
            }

            if (scope.IsDocenteOnly)
            {
                bool isSelf = string.Equals(targetIdProfesor, solicitanteIdSigafi, StringComparison.OrdinalIgnoreCase) ||
                    (parsedUserId.HasValue && solicitanteIdUsuario.HasValue && parsedUserId.Value == solicitanteIdUsuario.Value);
                if (!isSelf)
                {
                    throw new UnauthorizedAccessException("Un docente solo puede consultar su propio recorrido documental.");
                }
            }

            var prof = !parsedUserId.HasValue
                ? await _context.Profesores.AsNoTracking()
                    .FirstOrDefaultAsync(p => p.IdProfesor == targetIdProfesor, ct)
                : null;

            User? userAcc = null;
            if (parsedUserId.HasValue)
            {
                userAcc = await _context.Users.AsNoTracking()
                    .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
                    .FirstOrDefaultAsync(u => u.IdUsuario == parsedUserId.Value, ct);
                if (userAcc != null && !string.IsNullOrWhiteSpace(userAcc.IdSigafi))
                {
                    prof = await _context.Profesores.AsNoTracking()
                        .FirstOrDefaultAsync(p => p.IdProfesor == userAcc.IdSigafi, ct);
                }
            }
            else
            {
                userAcc = await _context.Users.AsNoTracking()
                    .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
                    .FirstOrDefaultAsync(u => u.IdSigafi == targetIdProfesor, ct);
            }

            if (prof == null && userAcc == null) return null;

            string effectiveProfId = prof?.IdProfesor ?? (!string.IsNullOrWhiteSpace(userAcc?.IdSigafi) ? userAcc!.IdSigafi.Trim() : $"USR-{userAcc!.IdUsuario}");

            // Asignaturas del docente (si tiene ficha en SIGAFI)
            var asignaturasRaw = new List<DocenteAsignaturaResumenDto>();
            var asigCarreraIds = new List<int>();
            if (prof != null)
            {
                var asigBaseQuery = _context.AsignacionesProfesores.AsNoTracking()
                    .Where(a => a.IdProfesor == prof.IdProfesor && a.Activo == 1);
                if (cleanPeriodo != null)
                {
                    asigBaseQuery = asigBaseQuery.Where(a => a.IdPeriodo == cleanPeriodo);
                }

                var asigList = await (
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

                asigCarreraIds = asigList.Select(a => a.IdCarrera).Distinct().ToList();
                asignaturasRaw = asigList.Select(a => new DocenteAsignaturaResumenDto
                {
                    IdAsignacion = a.IdAsignacion,
                    CodigoAsignatura = a.CodigoAsignatura,
                    NombreAsignatura = a.NombreAsignatura,
                    Carrera = a.Carrera,
                    Periodo = a.IdPeriodo,
                    Modalidad = a.Modalidad,
                    Semestre = a.Semestre,
                    Paralelo = a.Paralelo
                }).ToList();
            }

            // PEAs del docente (elaborador o colaborador)
            var peasQuery = _context.DocPeas.AsNoTracking()
                .Include(p => p.Trazabilidades)
                .Where(p => p.Activo &&
                    (p.IdDocenteElaborador == effectiveProfId || p.IdDocenteColaborador == effectiveProfId));
            if (cleanPeriodo != null)
            {
                peasQuery = peasQuery.Where(p => p.IdPeriodo == cleanPeriodo);
            }
            var peas = await peasQuery
                .OrderByDescending(p => p.FechaModificacion)
                .ToListAsync(ct);

            // Validación RBAC para Coordinador de Carrera
            if (scope.IsCoordCarrera &&
                !string.Equals(effectiveProfId, solicitanteIdSigafi, StringComparison.OrdinalIgnoreCase))
            {
                var profCarreras = asigCarreraIds
                    .Concat(peas.Select(p => p.IdCarrera))
                    .Distinct();
                if (!profCarreras.Any(cid => scope.CarrerasCoordinadas.Contains(cid)))
                {
                    throw new UnauthorizedAccessException("No tiene permisos para consultar personas fuera de su(s) carrera(s) coordinada(s).");
                }
            }

            var carrerasDict = await _context.Carreras.AsNoTracking()
                .Where(c => c.EsInstituto == 1)
                .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1 ?? string.Empty, ct);

            // Identificadores de la persona para buscar DocumentInstances, Revisiones y Firmas
            var personalKeys = BuildPersonalKeys(effectiveProfId, userAcc);
            var peaUuids = peas.Select(p => p.Uuid).ToList();

            var instancesQuery = _context.DocumentInstances.AsNoTracking()
                .Where(d =>
                    peaUuids.Contains(d.EntityUuid) ||
                    d.IdDocentePropietario == effectiveProfId ||
                    personalKeys.Contains(d.CreatedBy));
            if (cleanPeriodo != null)
            {
                instancesQuery = instancesQuery.Where(d =>
                    d.IdPeriodo == cleanPeriodo ||
                    peaUuids.Contains(d.EntityUuid));
            }
            var instances = await instancesQuery
                .OrderByDescending(d => d.UpdatedAt)
                .ToListAsync(ct);

            // Recolectar nombres de asignaturas tanto de PEAs como de DocumentInstances
            var allAsigIds = peas.Select(p => p.IdAsignatura)
                .Concat(instances.Where(i => i.IdAsignatura.HasValue).Select(i => i.IdAsignatura!.Value))
                .Distinct()
                .ToList();

            var asignaturasDict = allAsigIds.Count > 0
                ? await _context.Asignaturas.AsNoTracking()
                    .Where(a => allAsigIds.Contains(a.IdAsignatura))
                    .ToDictionaryAsync(a => a.IdAsignatura, a => new { a.Codigo, Nombre = a.Asignatura1 }, ct)
                : new();

            // También consultar acciones de revisión/aprobación ejecutadas por esta persona en PEAs de otros docentes
            var revisionesEjecutadas = new List<(dosier_domain.Curriculum.Entities.DocPeaTrazabilidad Traz, string PeaUuid, string PeaTitulo)>();
            if (userAcc != null)
            {
                var peaIdsPropios = peas.Select(p => p.IdPea).ToHashSet();
                var revQuery = _context.DocPeaTrazabilidades.AsNoTracking()
                    .Include(t => t.Pea)
                    .Where(t => t.IdUsuario == userAcc.IdUsuario && t.Pea != null && t.Pea.Activo && !peaIdsPropios.Contains(t.IdPea));
                if (cleanPeriodo != null)
                {
                    revQuery = revQuery.Where(t => t.Pea!.IdPeriodo == cleanPeriodo);
                }

                var revList = await revQuery
                    .OrderByDescending(t => t.FechaTransicion)
                    .Take(100)
                    .ToListAsync(ct);

                var revAsigIds = revList
                    .Where(t => t.Pea != null)
                    .Select(t => t.Pea!.IdAsignatura)
                    .Where(id => !asignaturasDict.ContainsKey(id))
                    .Distinct()
                    .ToList();
                if (revAsigIds.Count > 0)
                {
                    var extraAsigs = await _context.Asignaturas.AsNoTracking()
                        .Where(a => revAsigIds.Contains(a.IdAsignatura))
                        .ToDictionaryAsync(a => a.IdAsignatura, a => new { a.Codigo, Nombre = a.Asignatura1 }, ct);
                    foreach (var kv in extraAsigs) asignaturasDict[kv.Key] = kv.Value;
                }

                foreach (var t in revList)
                {
                    if (t.Pea == null) continue;
                    var aNombre = asignaturasDict.TryGetValue(t.Pea.IdAsignatura, out var ai) && !string.IsNullOrWhiteSpace(ai.Nombre)
                        ? ai.Nombre.Trim()
                        : "Programa de Estudio de la Asignatura";
                    revisionesEjecutadas.Add((t, t.Pea.Uuid, aNombre));
                }
            }

            var allDocUuids = peaUuids
                .Concat(instances.Select(i => i.Uuid))
                .Concat(instances.Select(i => i.EntityUuid))
                .Where(u => !string.IsNullOrWhiteSpace(u))
                .Distinct(StringComparer.OrdinalIgnoreCase)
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

            // Firmas sobre sus documentos propios Y firmas aplicadas por esta persona en cualquier documento
            var firmasDb = await _context.DocDocumentoFirmas.AsNoTracking()
                .Where(f =>
                    (allDocUuids.Count > 0 && f.DocumentoUuid != null && allDocUuids.Contains(f.DocumentoUuid)) ||
                    personalKeys.Contains(f.FirmanteId))
                .OrderBy(f => f.FechaFirma)
                .ToListAsync(ct);

            var auditEntries = allDocUuids.Count > 0
                ? await _context.DocumentAuditEntries.AsNoTracking()
                    .Where(a => a.EntityUuid != null && allDocUuids.Contains(a.EntityUuid))
                    .OrderByDescending(a => a.GeneratedAt)
                    .ToListAsync(ct)
                : new List<DocumentAuditEntry>();

            var templatesRaw = await _context.DocumentTemplates.AsNoTracking()
                .Select(t => new { t.Code, t.Name })
                .ToListAsync(ct);
            var templatesDict = templatesRaw
                .GroupBy(t => t.Code, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First().Name, StringComparer.OrdinalIgnoreCase);

            var documentos = new List<DocenteDocumentoResumenDto>();
            var timeline = new List<DocenteTimelineEventoDto>();

            // 1. Consolidar PEAs
            foreach (var pea in peas)
            {
                var asigInfo = asignaturasDict.TryGetValue(pea.IdAsignatura, out var ai) ? ai : null;
                var tituloPea = asigInfo != null
                    ? (string.IsNullOrWhiteSpace(asigInfo.Nombre) ? "Programa de Estudio de la Asignatura" : asigInfo.Nombre.Trim())
                    : "Programa de Estudio de la Asignatura";
                var carreraNombre = carrerasDict.TryGetValue(pea.IdCarrera, out var cn) ? cn : null;

                var instAsociada = instances.FirstOrDefault(i =>
                    string.Equals(i.EntityUuid, pea.Uuid, StringComparison.OrdinalIgnoreCase));
                var auditAsociado = auditEntries.FirstOrDefault(a =>
                    string.Equals(a.EntityUuid, pea.Uuid, StringComparison.OrdinalIgnoreCase));

                var firmasPea = firmasDb
                    .Where(f => string.Equals(f.DocumentoUuid, pea.Uuid, StringComparison.OrdinalIgnoreCase))
                    .GroupBy(f => f.FirmaCode ?? f.IdFirma.ToString(), StringComparer.OrdinalIgnoreCase)
                    .Select(g => MapFirmaToDto(g.First()))
                    .ToList();

                documentos.Add(new DocenteDocumentoResumenDto
                {
                    TipoOrigen = "PEA",
                    DocumentoUuid = pea.Uuid,
                    EntityUuid = pea.Uuid,
                    Titulo = tituloPea,
                    Asignatura = tituloPea,
                    CodigoPlantilla = "PEA_OFICIAL",
                    Estado = NormalizeDocumentState(pea.Estado),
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
                        : string.Empty;

                    string accionLegible = FormatTransitionAction(tr.EstadoAnterior, tr.EstadoNuevo);
                    string? detalleLimpio = NormalizeTransitionDetail(tr.Motivo);

                    timeline.Add(new DocenteTimelineEventoDto
                    {
                        Fecha = tr.FechaTransicion,
                        Tipo = "TRAZABILIDAD_PEA",
                        DocumentoUuid = pea.Uuid,
                        DocumentoTitulo = tituloPea,
                        Accion = accionLegible,
                        Actor = actorTr,
                        Detalle = detalleLimpio,
                        EstadoAnterior = tr.EstadoAnterior,
                        EstadoNuevo = tr.EstadoNuevo
                    });
                }
            }

            // 2. Consolidar otras instancias documentales (Plan Analítico, Tutorías, Informes de Carrera, etc.)
            foreach (var inst in instances)
            {
                if (peaUuids.Contains(inst.EntityUuid, StringComparer.OrdinalIgnoreCase))
                    continue;

                var firmasInst = firmasDb
                    .Where(f => string.Equals(f.DocumentoUuid, inst.Uuid, StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(f.DocumentoUuid, inst.EntityUuid, StringComparison.OrdinalIgnoreCase))
                    .GroupBy(f => f.FirmaCode ?? f.IdFirma.ToString(), StringComparer.OrdinalIgnoreCase)
                    .Select(g => MapFirmaToDto(g.First()))
                    .ToList();

                var tituloInst = NormalizeDocumentTitle(inst.Title, inst.TemplateCode, templatesDict);
                var carreraInst = inst.IdCarrera.HasValue && carrerasDict.TryGetValue(inst.IdCarrera.Value, out var ci) ? ci : null;
                var asigInst = inst.IdAsignatura.HasValue && asignaturasDict.TryGetValue(inst.IdAsignatura.Value, out var asi)
                    ? asi.Nombre?.Trim()
                    : null;
                var estadoInst = !string.IsNullOrWhiteSpace(inst.WorkflowState)
                    ? NormalizeDocumentState(inst.WorkflowState)
                    : NormalizeDocumentState(inst.State.ToString());

                documentos.Add(new DocenteDocumentoResumenDto
                {
                    TipoOrigen = "INSTANCIA",
                    DocumentoUuid = inst.Uuid,
                    EntityUuid = inst.EntityUuid,
                    Titulo = tituloInst,
                    Asignatura = asigInst,
                    CodigoPlantilla = inst.TemplateCode,
                    Estado = estadoInst,
                    Carrera = carreraInst,
                    Periodo = inst.IdPeriodo,
                    TraceabilityCode = inst.TraceabilityCode ?? firmasInst.LastOrDefault()?.FirmaCode,
                    FileHash = inst.FileHash ?? firmasInst.LastOrDefault()?.DocHash,
                    FechaCreacion = inst.CreatedAt,
                    FechaActualizacion = inst.UpdatedAt,
                    Firmas = firmasInst
                });
            }

            // 3. Agregar revisiones/aprobaciones ejecutadas por esta persona en documentos de terceros
            string nombreActorPropio = prof != null
                ? $"{prof.Apellidos} {prof.Nombres}".Trim()
                : (userAcc?.Nombre?.Trim() ?? effectiveProfId);
            if (string.IsNullOrWhiteSpace(nombreActorPropio)) nombreActorPropio = effectiveProfId;

            foreach (var (tr, pUuid, pTitulo) in revisionesEjecutadas)
            {
                timeline.Add(new DocenteTimelineEventoDto
                {
                    Fecha = tr.FechaTransicion,
                    Tipo = "TRAZABILIDAD_PEA",
                    DocumentoUuid = pUuid,
                    DocumentoTitulo = pTitulo,
                    Accion = FormatTransitionAction(tr.EstadoAnterior, tr.EstadoNuevo),
                    Actor = nombreActorPropio,
                    Detalle = NormalizeTransitionDetail(tr.Motivo),
                    EstadoAnterior = tr.EstadoAnterior,
                    EstadoNuevo = tr.EstadoNuevo
                });
            }

            // 4. Agregar firmas y auditorías documentales a la línea de tiempo
            var docTitleByUuid = documentos
                .GroupBy(d => d.DocumentoUuid, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First().Titulo, StringComparer.OrdinalIgnoreCase);
            foreach (var inst in instances)
            {
                if (!string.IsNullOrWhiteSpace(inst.EntityUuid) &&
                    !docTitleByUuid.ContainsKey(inst.EntityUuid) &&
                    docTitleByUuid.TryGetValue(inst.Uuid, out var t))
                {
                    docTitleByUuid[inst.EntityUuid] = t;
                }
            }

            // Resolver títulos de PEAs firmados por esta persona que no eran propios
            var externalFirmaUuids = firmasDb
                .Where(f => !string.IsNullOrWhiteSpace(f.DocumentoUuid) && !docTitleByUuid.ContainsKey(f.DocumentoUuid))
                .Select(f => f.DocumentoUuid!)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            if (externalFirmaUuids.Count > 0)
            {
                var extPeas = await (
                    from p in _context.DocPeas.AsNoTracking()
                    join a in _context.Asignaturas.AsNoTracking() on p.IdAsignatura equals a.IdAsignatura
                    where externalFirmaUuids.Contains(p.Uuid)
                    select new { p.Uuid, Nombre = a.Asignatura1 }
                ).ToListAsync(ct);
                foreach (var ep in extPeas)
                {
                    if (!string.IsNullOrWhiteSpace(ep.Nombre))
                        docTitleByUuid[ep.Uuid] = ep.Nombre.Trim();
                }
            }

            var seenFirmaCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var f in firmasDb)
            {
                var fKey = !string.IsNullOrWhiteSpace(f.FirmaCode) ? f.FirmaCode : f.IdFirma.ToString();
                if (!seenFirmaCodes.Add(fKey)) continue;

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
                    Accion = dtoFirma.EsValida ? "Firma digital aplicada" : "Firma revocada",
                    Actor = string.IsNullOrWhiteSpace(dtoFirma.FirmanteRol)
                        ? dtoFirma.FirmanteNombre
                        : $"{dtoFirma.FirmanteNombre} · {dtoFirma.FirmanteRol}",
                    Detalle = dtoFirma.EsValida ? null : dtoFirma.MotivoRevocacion,
                    FirmaCode = dtoFirma.FirmaCode
                });
            }

            foreach (var au in auditEntries)
            {
                var docTitle = !string.IsNullOrWhiteSpace(au.EntityUuid) && docTitleByUuid.TryGetValue(au.EntityUuid, out var dt)
                    ? dt
                    : NormalizeDocumentTitle(au.TemplateCode, au.TemplateCode, templatesDict);
                timeline.Add(new DocenteTimelineEventoDto
                {
                    Fecha = au.GeneratedAt,
                    Tipo = "AUDITORIA_DOC",
                    DocumentoUuid = au.EntityUuid ?? string.Empty,
                    DocumentoTitulo = docTitle,
                    Accion = "Emisión documental",
                    Actor = au.GeneratedBy ?? string.Empty,
                    Detalle = null,
                    FirmaCode = au.TraceabilityCode
                });
            }

            var carrerasPersona = asignaturasRaw.Select(a => a.Carrera)
                .Concat(documentos.Where(d => !string.IsNullOrWhiteSpace(d.Carrera)).Select(d => d.Carrera!))
                .Where(c => !string.IsNullOrWhiteSpace(c))
                .Distinct()
                .ToList();

            int totalFirmasValidas = firmasDb.Count(f => f.EsValida && personalKeys.Contains(f.FirmanteId));

            return new DocenteTrazabilidadResultDto
            {
                Docente = new DocenteSearchItemDto
                {
                    IdProfesor = effectiveProfId,
                    IdUsuario = userAcc?.IdUsuario,
                    NombreCompleto = nombreActorPropio,
                    Email = prof?.Email ?? userAcc?.EmailInstitucional,
                    Titulo = prof?.Titulo,
                    RolPrincipal = ResolveUserRoleDisplay(userAcc, hasProfesorRecord: prof != null),
                    TotalAsignaturas = asignaturasRaw.Count,
                    TotalDocumentos = documentos.Count,
                    TotalFirmas = totalFirmasValidas,
                    Carreras = carrerasPersona
                },
                PeriodoConsultado = cleanPeriodo,
                Asignaturas = asignaturasRaw,
                Documentos = documentos.OrderByDescending(d => d.FechaActualizacion).ToList(),
                Recorrido = timeline.OrderByDescending(t => t.Fecha).ToList()
            };
        }

        private static HashSet<string> BuildPersonalKeys(string primaryId, User? userAcc)
        {
            var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (!string.IsNullOrWhiteSpace(primaryId)) keys.Add(primaryId.Trim());
            if (userAcc != null)
            {
                keys.Add(userAcc.IdUsuario.ToString());
                keys.Add($"USR-{userAcc.IdUsuario}");
                if (!string.IsNullOrWhiteSpace(userAcc.IdSigafi)) keys.Add(userAcc.IdSigafi.Trim());
                if (!string.IsNullOrWhiteSpace(userAcc.EmailInstitucional)) keys.Add(userAcc.EmailInstitucional.Trim());
                if (!string.IsNullOrWhiteSpace(userAcc.Nombre)) keys.Add(userAcc.Nombre.Trim());
            }
            return keys;
        }

        private static string ResolveUserRoleDisplay(User? userAcc, bool hasProfesorRecord)
        {
            if (userAcc != null)
            {
                var roleNames = userAcc.UserRoles?
                    .Select(ur => ur.Role?.Nombre?.Trim().ToLowerInvariant() ?? string.Empty)
                    .Where(r => !string.IsNullOrWhiteSpace(r))
                    .ToHashSet() ?? new HashSet<string>();

                if (userAcc.Administrador || roleNames.Contains("dosier_admin")) return "Administrador";
                if (roleNames.Contains("dosier_vicerrector")) return "Vicerrector";
                if (roleNames.Contains("dosier_coord_acad")) return "Coordinador Académico";
                if (roleNames.Contains("dosier_coord_carrera")) return "Coordinador de Carrera";
                if (roleNames.Contains("dosier_docente")) return "Docente";
            }
            return hasProfesorRecord ? "Docente" : "Usuario";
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

        private static string NormalizeDocumentTitle(
            string? rawTitle,
            string templateCode,
            Dictionary<string, string> templatesDict)
        {
            string cleaned = (rawTitle ?? string.Empty).Trim().TrimEnd('—', '-', '·').Trim();

            bool isRawCode = string.IsNullOrWhiteSpace(cleaned) ||
                string.Equals(cleaned, templateCode, StringComparison.OrdinalIgnoreCase) ||
                RawTemplateCodeRegex().IsMatch(cleaned);

            if (isRawCode)
            {
                if (templatesDict.TryGetValue(templateCode, out var tplName) && !string.IsNullOrWhiteSpace(tplName))
                {
                    cleaned = tplName.Trim();
                }
                else
                {
                    cleaned = templateCode.ToUpperInvariant() switch
                    {
                        "PEA_OFICIAL" => "Programa de Estudio de la Asignatura (PEA)",
                        "PLAN_ANALITICO" => "Plan Analítico",
                        "SEGUIMIENTO_TUTORIAS" => "Seguimiento de Tutorías Académicas",
                        "PROTOCOLO_INVESTIGACION" => "Proyecto Documental y Portafolio",
                        _ => cleaned.Replace('_', ' ')
                    };
                }
            }

            cleaned = LeadingNumberFormatPrefixRegex().Replace(cleaned, string.Empty).Trim();

            return string.IsNullOrWhiteSpace(cleaned) ? "Documento Institucional" : cleaned;
        }

        [GeneratedRegex(@"^[A-Z0-9]+_[A-Z0-9_]+$", RegexOptions.None, matchTimeoutMilliseconds: 2000)]
        private static partial Regex RawTemplateCodeRegex();

        [GeneratedRegex(@"^\d+\.\s*(Formato\s+)?", RegexOptions.IgnoreCase, matchTimeoutMilliseconds: 2000)]
        private static partial Regex LeadingNumberFormatPrefixRegex();

        private static string NormalizeDocumentState(string? rawState)
        {
            var s = (rawState ?? string.Empty).Trim().ToLowerInvariant();
            return s switch
            {
                "draft" or "borrador" => "Borrador",
                "inreview" or "enrevision" or "en_revision" => "En revisión",
                "revisadocoord" or "revisado_coord" => "Revisado por Coordinación",
                "revisadoacad" or "revisado_acad" => "Revisado por Coord. Académica",
                "observed" or "observado" => "Observado",
                "approved" or "aprobado" => "Aprobado",
                "signed" or "firmado" => "Firmado",
                "finalized" or "finalizado" => "Finalizado",
                "published" or "publicado" => "Publicado",
                "archived" or "archivado" => "Archivado",
                _ => string.IsNullOrWhiteSpace(rawState) ? "Borrador" : rawState.Trim()
            };
        }

        private static string FormatTransitionAction(string? estadoAnterior, string? estadoNuevo)
        {
            var nuevo = (estadoNuevo ?? string.Empty).Trim().ToLowerInvariant();
            var anterior = (estadoAnterior ?? string.Empty).Trim().ToLowerInvariant();

            if (anterior == "nuevo" && (nuevo == "borrador" || nuevo == "draft"))
                return "Documento iniciado";

            return nuevo switch
            {
                "borrador" or "draft" => "Devuelto a borrador",
                "enrevision" or "en_revision" or "inreview" => "Enviado a revisión",
                "revisadocoord" or "revisado_coord" => "Revisado por Coordinación de Carrera",
                "revisadoacad" or "revisado_acad" => "Revisado por Coordinación Académica",
                "observado" or "observed" => "Devuelto con observaciones",
                "aprobado" or "approved" => "Documento aprobado",
                "firmado" or "signed" => "Documento firmado",
                _ => $"Actualizado a {NormalizeDocumentState(estadoNuevo)}"
            };
        }

        private static string? NormalizeTransitionDetail(string? motivo)
        {
            if (string.IsNullOrWhiteSpace(motivo)) return null;
            var m = motivo.Trim();
            if (m.Contains("asignación de SIGAFI", StringComparison.OrdinalIgnoreCase) ||
                m.Contains("Creación inicial del PEA", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }
            return m;
        }
    }
}
