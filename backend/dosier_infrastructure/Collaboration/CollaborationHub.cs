// ═══════════════════════════════════════════════════════════════════
// DOSIER CoWork — SignalR Hub con Persistencia Yjs
//
// Este Hub hace dos cosas ahora:
//   1. RELAY: Retransmite updates de Yjs entre colaboradores (como antes).
//   2. PERSISTENCIA: Guarda el estado Yjs en BD para que:
//      - Los usuarios que llegan tarde reciban el documento completo.
//      - El contenido no se pierda si el servidor se reinicia.
//      - Quede registro de quién accedió (LOPDP Art. 26).
// ═══════════════════════════════════════════════════════════════════

using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Buffers.Binary;
using System.Security.Claims;
using Dosier.Application.Common.Documents;
using dosier_application.Academico;
using dosier_application.Curriculum.Interfaces;
using dosier_infrastructure.Academico;
using dosier_infrastructure.data.models;
using dosier_infrastructure.data.models.Cowork;
using Microsoft.Extensions.Logging.Abstractions;

namespace dosier_infrastructure.Collaboration
{
    public class CollaborationHub : Hub
    {


        private readonly ILogger<CollaborationHub> _logger;
        private readonly DosierContext _db;
        private readonly IAutoridadCurricularResolver? _autoridadResolver;
        private readonly IDocumentAccessPolicy? _accessPolicy;
        private readonly IPeriodoInstitucionalResolver _periodoResolver;

        public CollaborationHub(
            ILogger<CollaborationHub> logger,
            DosierContext db,
            IAutoridadCurricularResolver? autoridadResolver = null,
            IDocumentAccessPolicy? accessPolicy = null,
            IPeriodoInstitucionalResolver? periodoResolver = null)
        {
            _logger = logger;
            _db = db;
            _autoridadResolver = autoridadResolver;
            _accessPolicy = accessPolicy;
            _periodoResolver = periodoResolver ?? new PeriodoInstitucionalResolver(
                db,
                NullLogger<PeriodoInstitucionalResolver>.Instance);
        }

        private async Task<bool> EsDocumentoPeriodoHistoricoAsync(string instanceUuid, Dosier.Domain.Common.Documents.DocumentInstance? instance = null)
        {
            var inst = instance ?? await _db.DocumentInstances.AsNoTracking()
                .FirstOrDefaultAsync(i => i.Uuid == instanceUuid);

            string? idPeriodo = inst?.IdPeriodo;
            if (string.IsNullOrWhiteSpace(idPeriodo) && inst?.IdExpediente != null)
            {
                idPeriodo = await _db.DocExpedientesCurriculares.AsNoTracking()
                    .Where(e => e.IdExpediente == inst.IdExpediente.Value)
                    .Select(e => e.IdPeriodo)
                    .FirstOrDefaultAsync();
            }

            if (string.IsNullOrWhiteSpace(idPeriodo))
            {
                var peaUuid = inst?.EntityUuid ?? instanceUuid;
                idPeriodo = await _db.DocPeas.AsNoTracking()
                    .Where(p => p.Uuid == peaUuid && p.Activo)
                    .Select(p => p.IdPeriodo)
                    .FirstOrDefaultAsync();
            }

            if (string.IsNullOrWhiteSpace(idPeriodo)) return false;
            var periodoActivo = await _periodoResolver.GetIdPeriodoActivoAsync();
            if (string.IsNullOrWhiteSpace(periodoActivo)) return false;

            return !string.Equals(idPeriodo.Trim(), periodoActivo.Trim(), StringComparison.OrdinalIgnoreCase);
        }

        public async Task<HandshakeResponse> JoinDocument(string documentId, string userName, string userUuid, string userRole)
        {
            documentId = documentId.ToLower().Trim();
            _logger.LogInformation("[HUB] User {User} joining: {Room}", userName, documentId);

            // 1. Extraer UUID de la instancia (formato: {instanceUuid}_{section})
            var instanceUuid = documentId.Split('_')[0];

            // 1.1 SEGURIDAD: Control de Acceso por Defensa en Profundidad
            var username = Context.User?.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
                           ?? Context.User?.FindFirst("id_sigafi")?.Value
                           ?? Context.User?.Identity?.Name;
            if (string.IsNullOrEmpty(username))
            {
                username = userUuid; // Fallback para entornos de desarrollo locales
            }

            if (string.IsNullOrEmpty(username))
            {
                throw new HubException("No autenticado o credenciales inválidas.");
            }

            var user = await _db.Users
                .Include(u => u.UserRoles)
                    .ThenInclude(ur => ur.Role)
                .FirstOrDefaultAsync(u => u.IdSigafi.Trim() == username.Trim() || u.IdUsuario.ToString() == username.Trim());

            if (user == null)
            {
                throw new HubException("Usuario no registrado en el sistema.");
            }

            // Extraer roles activos de DOSIER asignados
            var userRoleCodes = user.UserRoles
                .Where(ur => (ur.EsActivo ?? true) && ur.Role != null && (ur.Role.EsActivo ?? true))
                .Select(ur => (ur.Role!.CodigoRol ?? "").ToLowerInvariant())
                .Where(c => c.StartsWith("dosier_"))
                .Distinct()
                .ToList();

            var isHubAdmin = userRoleCodes.Contains("dosier_admin") ||
                             Context.User?.FindFirst("es_admin")?.Value == "true" ||
                             Context.User?.IsInRole("dosier_admin") == true;

            var isCurricularAuthority = isHubAdmin ||
                                        userRoleCodes.Contains("dosier_coord_carrera") ||
                                        userRoleCodes.Contains("dosier_coord_acad") ||
                                        userRoleCodes.Contains("dosier_vicerrector") ||
                                        Context.User?.IsInRole("dosier_coord_carrera") == true ||
                                        Context.User?.IsInRole("dosier_coord_acad") == true ||
                                        Context.User?.IsInRole("dosier_vicerrector") == true;

            if (!isCurricularAuthority)
            {
                // Verificar designación activa en el período vigente (doc_autoridades_curriculares)
                var tieneDesignacion = _autoridadResolver != null
                    ? await _autoridadResolver.EsAutoridadActivaAsync(user.IdSigafi)
                    : await _db.DocAutoridadesCurriculares.AsNoTracking().AnyAsync(a => a.IdSigafi == user.IdSigafi && a.EsActivo);
                if (tieneDesignacion)
                {
                    isCurricularAuthority = true;
                }
            }

            // Tolerancia para roles de revisión/supervisión declarados por el cliente autenticado
            if (!isCurricularAuthority && !string.IsNullOrEmpty(userRole))
            {
                var normRole = userRole.ToUpperInvariant();
                if (normRole.Contains("ADMIN") || normRole.Contains("COORD") || normRole.Contains("VICER") || normRole.Contains("REVISOR") || normRole.Contains("SUPERVIS"))
                {
                    isCurricularAuthority = true;
                }
            }

            // Validación de acceso a Salas Curriculares de Carrera en tiempo real
            bool isCareerRoom = documentId.StartsWith("carrera_") || documentId.StartsWith("sala_carrera_");
            if (isCareerRoom)
            {
                var parts = documentId.Split('_');
                if (parts.Length >= 2 && int.TryParse(parts[1], out int idCarrera))
                {
                    var mallasCarrera = await _db.Mallas
                        .AsNoTracking()
                        .Where(m => m.IdCarrera == idCarrera)
                        .Select(m => m.IdMalla)
                        .ToListAsync();

                    var asigIdsCarrera = await _db.DetalleMallas
                        .AsNoTracking()
                        .Where(dm => mallasCarrera.Contains(dm.IdMalla))
                        .Select(dm => dm.IdAsignatura)
                        .Distinct()
                        .ToListAsync();

                    bool isAssignedDocente = await _db.AsignacionesProfesores
                        .AsNoTracking()
                        .AnyAsync(ap => ap.IdProfesor == user.IdSigafi && asigIdsCarrera.Contains(ap.IdAsignatura));

                    if (!isCurricularAuthority && !isAssignedDocente)
                    {
                        _logger.LogWarning("[HUB] Access Denied: User {User} no tiene asignación docente ni rol en Carrera {IdCarrera}", username, idCarrera);
                        throw new HubException("No tienes permisos para unirte a la sala curricular de esta carrera.");
                    }
                }
            }

            var instanceToCheck = await _db.DocumentInstances
                .AsNoTracking()
                .FirstOrDefaultAsync(i => i.Uuid == instanceUuid);

            DocumentAccessRole? resolvedAccessRole = null;
            if (instanceToCheck != null && _accessPolicy != null)
            {
                var claimRoles = Context.User?.FindAll(ClaimTypes.Role).Select(c => c.Value)
                    .Union(Context.User?.FindAll("roles").Select(c => c.Value) ?? Enumerable.Empty<string>())
                    .Distinct()
                    .ToList() ?? new List<string>();

                resolvedAccessRole = await _accessPolicy.ResolveAccessRoleAsync(
                    instanceToCheck.Uuid,
                    user.IdUsuario,
                    user.IdSigafi,
                    claimRoles);

                if (resolvedAccessRole == DocumentAccessRole.SinAcceso)
                {
                    _logger.LogWarning("[HUB] Access Denied: User {User} no tiene autorización para la instancia {InstanceUuid} ({Template})",
                        username, instanceToCheck.Uuid, instanceToCheck.TemplateCode);
                    throw new HubException("No tienes permisos autorizados para ingresar a la sesión colaborativa de este documento.");
                }
            }

            string? peaUuid = instanceToCheck?.EntityUuid ?? instanceUuid;

            var pea = resolvedAccessRole == null
                ? await _db.Set<dosier_domain.Curriculum.Entities.DocPea>()
                    .AsNoTracking()
                    .FirstOrDefaultAsync(p => p.Uuid == peaUuid)
                : null;

            if (pea != null)
            {
                bool isElaborador = pea.IdDocenteElaborador == user.IdSigafi;
                bool isAuthorizedColaborador = false;

                if (!isElaborador && !isCurricularAuthority)
                {
                    // Validar si el docente tiene una colaboración formalmente aprobada por el titular para este PEA en doc_pea
                    if (pea.EstadoColaboracion == "Aprobada" && pea.IdDocenteColaborador == user.IdSigafi)
                    {
                        isAuthorizedColaborador = true;
                    }
                    else if (!string.IsNullOrWhiteSpace(pea.ColaboradoresJson))
                    {
                        try
                        {
                            var list = System.Text.Json.JsonSerializer.Deserialize<List<Dictionary<string, object>>>(pea.ColaboradoresJson);
                            isAuthorizedColaborador = list?.Any(c => c.TryGetValue("id_docente", out var id) && id?.ToString() == user.IdSigafi && c.TryGetValue("estado", out var st) && st?.ToString() == "Aprobada") == true;
                        }
                        catch { }
                    }
                }

                if (!isElaborador && !isCurricularAuthority && !isAuthorizedColaborador)
                {
                    _logger.LogWarning("[HUB] Access Denied: User {User} no tiene autorización aprobada por el docente titular para el PEA {PeaUuid}", username, peaUuid);
                    throw new HubException("Se requiere que el docente titular acepte previamente su solicitud de colaboración para ingresar a este PEA.");
                }
            }

            // 2. Seguridad: Verificar si el documento ya está finalizado/firmado, es de período histórico o es Doble Ciego
            var instance = instanceToCheck;
            bool esPeriodoHistorico = await EsDocumentoPeriodoHistoricoAsync(instanceUuid, instance);

            bool isBlindMode = false;
            bool isReadOnly = (instance != null && (int)instance.State >= 3)
                              || esPeriodoHistorico
                              || resolvedAccessRole == DocumentAccessRole.Lector;
            bool isOversightObserver = false;

            if (resolvedAccessRole == DocumentAccessRole.Lector || esPeriodoHistorico)
            {
                isOversightObserver = true;
                userName = $"{userName} (Consulta)";
                userRole = "Consulta Histórica";
            }
            else if (resolvedAccessRole == DocumentAccessRole.Revisor ||
                (isCurricularAuthority && pea != null && pea.IdDocenteElaborador != user.IdSigafi))
            {
                isOversightObserver = true;
                userName = $"{userName} (Revisión)";
                userRole = "Revisor";
            }
            else if (resolvedAccessRole == DocumentAccessRole.Colaborador ||
                     (pea != null && pea.IdDocenteElaborador != user.IdSigafi))
            {
                userName = $"{userName} (Colaborador)";
                userRole = "Docente Colaborador";
            }

            // 3. Registrar auditoría de acceso (LOPDP)
            var sesion = new DocCoworkSesion
            {
                DocumentoUuid = documentId,
                UsuarioUuid = userUuid,
                NombreUsuario = userName,
                RolUsuario = userRole,
                SignalrConId = Context.ConnectionId,
                ConectadoEn = DateTime.UtcNow
            };
            _db.DocCoworkSesiones.Add(sesion);
            await _db.SaveChangesAsync();

            await Groups.AddToGroupAsync(Context.ConnectionId, documentId);
            await Groups.AddToGroupAsync(Context.ConnectionId, instanceUuid); // Grupo de Coordinación (Team Pulse)
            if (!isOversightObserver)
            {
                await Clients.OthersInGroup(documentId).SendAsync("UserJoined", userName, userRole);
            }

            // 4. ESTRATEGIA: Enviar Snapshot (Estado Base) + Deltas
            var updatesToSend = new List<byte[]>();

            var docSnapshot = await _db.DocCoworkDocumentos
                .AsNoTracking()
                .FirstOrDefaultAsync(d => d.Uuid == documentId);

            if (docSnapshot?.YjsState != null)
            {
                byte[] decompressedSnapshot = GZipHelper.Decompress(docSnapshot.YjsState);
                updatesToSend.Add(decompressedSnapshot);
            }

            var deltas = await _db.DocCoworkUpdates
                .AsNoTracking()
                .Where(u => u.DocumentoUuid == documentId)
                .OrderBy(u => u.IdUpdate)
                .Select(u => u.UpdateData)
                .ToListAsync();

            foreach (var deltaBytes in deltas)
            {
                byte[] decompressedDelta = GZipHelper.Decompress(deltaBytes);
                updatesToSend.Add(decompressedDelta);
            }

            _logger.LogInformation("[HUB] Sending {Count} history updates to {User}", updatesToSend.Count, userName);
            await Clients.Caller.SendAsync("ReceiveUpdateHistory", updatesToSend);

            return new HandshakeResponse(
                IsBlindMode: isBlindMode,
                ReadOnly: isReadOnly,
                IsOversightObserver: isOversightObserver,
                ServerTimestamp: DateTime.UtcNow.ToString("O"),
                DeltaCount: deltas.Count
            );
        }

        /// <summary>
        /// Recibe una actualización incremental (Delta) de Yjs.
        /// Estrategia: Append-only en la tabla de updates para evitar colisiones.
        /// </summary>
        public async Task SendYjsUpdate(string documentId, byte[] updateData)
        {
            documentId = documentId.ToLower().Trim();

            var instanceUuid = documentId.Split('_')[0];
            var instance = await _db.DocumentInstances
                .AsNoTracking()
                .FirstOrDefaultAsync(i => i.Uuid == instanceUuid);

            if (instance != null && (int)instance.State >= 3) return;
            if (await EsDocumentoPeriodoHistoricoAsync(instanceUuid, instance)) return;

            // 1. Difusión inmediata a otros colaboradores (envío binario directo)
            await Clients.OthersInGroup(documentId).SendAsync("ReceiveYjsUpdate", updateData);

            // 2. Persistencia Append-Only con compresión GZip transparente
            byte[] compressedBytes = GZipHelper.Compress(updateData);

            var newUpdate = new DocCoworkUpdate
            {
                DocumentoUuid = documentId,
                UpdateData = compressedBytes
            };

            _db.DocCoworkUpdates.Add(newUpdate);
            await _db.SaveChangesAsync();

            // 3. Compactación reactiva automática asistida por el cliente
            var deltaCount = await _db.DocCoworkUpdates.CountAsync(u => u.DocumentoUuid == documentId);
            if (deltaCount > 150)
            {
                // Notificar a todo el grupo (todos los clientes de esta sala) en lugar de solo al caller.
                // Esto garantiza que si el caller se desconecta o tiene un bug, algún otro cliente activo enviará la compactación.
                await Clients.Group(documentId).SendAsync("TriggerCompaction");
            }
        }

        /// <summary>
        /// ESTRATEGIA DE COMPACTACIÓN:
        /// El cliente envía el estado completo ya fusionado. El servidor reemplaza el snapshot
        /// y limpia el historial de deltas para mantener la base de datos esbelta y rápida.
        /// </summary>
        public async Task SubmitFullSnapshot(string documentId, byte[] snapshotBytes)
        {
            var instanceUuidCheck = documentId.ToLower().Trim().Split('_')[0];
            if (await EsDocumentoPeriodoHistoricoAsync(instanceUuidCheck)) return;

            var compressedSnapshot = GZipHelper.Compress(snapshotBytes);

            // 1. Actualizar el estado canónico en el documento principal
            var doc = await _db.DocCoworkDocumentos.FirstOrDefaultAsync(d => d.Uuid == documentId);
            if (doc == null)
            {
                // documentId can be plain UUID (main doc) or UUID_FieldName (per-field rich-text)
                var separatorIdx = documentId.LastIndexOf('_');
                var entityUuid = separatorIdx >= 36 ? documentId.Substring(0, separatorIdx) : documentId;
                var campoNombre = separatorIdx >= 36 ? documentId.Substring(separatorIdx + 1) : "contenido";

                doc = new DocCoworkDocumento {
                    Uuid = documentId,
                    EntidadUuid = entityUuid,
                    CampoNombre = campoNombre
                };
                _db.DocCoworkDocumentos.Add(doc);
            }
            doc.YjsState = compressedSnapshot;
            doc.ActualizadoEn = DateTime.UtcNow;

            // 2. COMPACTACIÓN: Eliminar todos los deltas previos ya que están incluidos en el snapshot
            var oldUpdates = _db.DocCoworkUpdates.Where(u => u.DocumentoUuid == documentId);
            _db.DocCoworkUpdates.RemoveRange(oldUpdates);

            await _db.SaveChangesAsync();
            _logger.LogInformation("[DOSIER CoWork] Compactación exitosa para {DocumentId}. Historial de deltas reiniciado.", documentId);
        }

        /// <summary>
        /// Recibe el contenido final (HTML/JSON) renderizado por el cliente.
        /// Esto es vital para que el Motor de Documentos (Builder) pueda generar
        /// el PDF oficial sin necesidad de un parser Yjs en el servidor.
        /// </summary>
        public async Task SubmitFinalContent(string documentId, string html, string json)
        {
            var instanceUuidCheck = documentId.ToLower().Trim().Split('_')[0];
            if (await EsDocumentoPeriodoHistoricoAsync(instanceUuidCheck)) return;

            var doc = await _db.DocCoworkDocumentos
                .FirstOrDefaultAsync(d => d.Uuid == documentId);

            if (doc == null)
            {
                // documentId can be plain UUID (main doc) or UUID_FieldName (per-field rich-text)
                var separatorIdx = documentId.LastIndexOf('_');
                var entityUuid = separatorIdx >= 36 ? documentId.Substring(0, separatorIdx) : documentId;
                var campoNombre = separatorIdx >= 36 ? documentId.Substring(separatorIdx + 1) : "contenido";

                doc = new DocCoworkDocumento
                {
                    Uuid = documentId,
                    EntidadUuid = entityUuid,
                    CampoNombre = campoNombre,
                    EntidadTipo = "PROYECTO",
                    Version = 1,
                    CreadoEn = DateTime.UtcNow
                };
                _db.DocCoworkDocumentos.Add(doc);
            }

            doc.ContentHtml = html;
            doc.ContentJson = json;
            doc.ActualizadoEn = DateTime.UtcNow;
            await _db.SaveChangesAsync();

            _logger.LogInformation(
                "[DOSIER CoWork] Snapshot de contenido guardado para {DocumentId} ({Bytes} chars)",
                documentId, html?.Length ?? 0);
        }

        /// <summary>
        /// Retransmite el estado de presencia (cursores, nombres, colores).
        /// No se persiste — la presencia es efímera por diseño.
        /// </summary>
        public async Task SendAwarenessUpdate(string documentId, byte[] updateData)
        {
            documentId = documentId.ToLower().Trim();
            await Clients.OthersInGroup(documentId)
                         .SendAsync("ReceiveAwarenessUpdate", updateData);
        }

        // ── COORDINACIÓN DE EQUIPO (Team Pulse) ──────────────────────────────

        /// <summary>
        /// Notifica actividad en una sección específica (ej: "Usuario X está escribiendo en Resumen").
        /// Se difunde a todos los miembros de la instancia del documento (no solo de la sección).
        /// </summary>
        public async Task NotifySectionActivity(string instanceUuid, string sectionName, string action, string userName)
        {
            // 1. Broadcast en tiempo real
            await Clients.Group(instanceUuid).SendAsync("SectionActivity", new {
                instanceUuid,
                sectionName,
                action,
                userName,
                timestamp = DateTime.UtcNow
            });

            // 2. PERSISTENCIA: guardar visita a sección para que sobreviva recargas.
            try
            {
                var ahora = DateTime.UtcNow;

                // Cerrar visitas anteriores abiertas del mismo usuario en esta sección / documento
                var anteriores = await _db.DocCoworkSesiones
                    .Where(s => s.DocumentoUuid == instanceUuid &&
                                s.NombreUsuario == userName &&
                                s.SeccionNombre != null &&
                                !s.DesconectadoEn.HasValue)
                    .ToListAsync();
                foreach (var ant in anteriores)
                    ant.DesconectadoEn = ahora;

                // Recuperar la sesión base de esta conexión para heredar el Rol y UUID de usuario real
                var baseSesion = await _db.DocCoworkSesiones
                    .AsNoTracking()
                    .FirstOrDefaultAsync(s => s.SignalrConId == Context.ConnectionId && s.SeccionNombre == null);

                var userUuid = baseSesion?.UsuarioUuid ?? Context.UserIdentifier ?? "anon";
                var rol = baseSesion?.RolUsuario ?? "Investigador";

                // Registrar nueva visita
                _db.DocCoworkSesiones.Add(new DocCoworkSesion
                {
                    DocumentoUuid = instanceUuid,
                    UsuarioUuid   = userUuid,
                    NombreUsuario = userName,
                    RolUsuario    = rol,
                    SignalrConId  = Context.ConnectionId,
                    SeccionNombre = sectionName.ToUpper(),
                    Accion        = action,
                    ConectadoEn   = ahora
                });

                await _db.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                _logger.LogWarning("[DOSIER CoWork] No se pudo persistir SectionActivity: {Msg}", ex.Message);
                // Best-effort: el broadcast ya se realizó
            }
        }

        /// <summary>
        /// Actualiza el estado de una sección y lo notifica en tiempo real.
        /// Persiste tanto el UUID como el nombre del usuario para trazabilidad sin joins adicionales.
        /// DocumentoUuid = instanceUuid (no incluye el nombre de sección) para que GetPulse
        /// y GetProjectActivity lo encuentren correctamente con una sola clave.
        /// </summary>
        public async Task UpdateSectionStatus(string instanceUuid, string sectionName, string status, string userUuid, string userName = "")
        {
            // CORRECCIÓN: Usar instanceUuid puro como DocumentoUuid.
            // La unicidad del registro se garantiza por (DocumentoUuid, SeccionNombre).
            var meta = await _db.DocDocumentosSeccionesMetadata
                .FirstOrDefaultAsync(m => m.DocumentoUuid == instanceUuid && m.SeccionNombre == sectionName);

            if (meta == null)
            {
                meta = new DocDocumentoSeccionMetadata
                {
                    DocumentoUuid = instanceUuid,
                    SeccionNombre = sectionName
                };
                _db.DocDocumentosSeccionesMetadata.Add(meta);
            }

            meta.Estado = status;
            meta.UltimoUsuarioUuid = userUuid;
            meta.UltimoNombreUsuario = string.IsNullOrEmpty(userName) ? null : userName;
            meta.ActualizadoEn = DateTime.UtcNow;

            await _db.SaveChangesAsync();

            // Notificar a todo el equipo incluyendo el nombre para evitar re-consultas en el cliente
            await Clients.Group(instanceUuid).SendAsync("SectionStatusUpdated", new {
                instanceUuid,
                sectionName,
                status,
                updatedBy = userUuid,
                updatedByName = userName,
                updatedAt = meta.ActualizadoEn
            });
        }

        /// <summary>
        /// Publica un comentario y lo retransmite a todo el equipo.
        /// </summary>
        public async Task PostComment(string instanceUuid, string userUuid, string userName, string content, int? parentId = null)
        {
            var comment = new DocCollaborationComment
            {
                DocumentoUuid = instanceUuid,
                UsuarioUuid = userUuid,
                NombreUsuario = userName,
                Contenido = content,
                IdPadre = parentId
            };

            _db.DocCollaborationComments.Add(comment);
            await _db.SaveChangesAsync();

            await Clients.Group(instanceUuid).SendAsync("NewCommentReceived", new {
                idComentario = comment.IdComentario,
                usuarioUuid = comment.UsuarioUuid,
                nombreUsuario = comment.NombreUsuario,
                contenido = comment.Contenido,
                idPadre = comment.IdPadre,
                creadoEn = comment.CreadoEn
            });
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            // Cerrar TODAS las sesiones abiertas para esta conexión (sesión base + sesiones de sección)
            var sesiones = await _db.DocCoworkSesiones
                .Where(s => s.SignalrConId == Context.ConnectionId && s.DesconectadoEn == null)
                .ToListAsync();

            if (sesiones.Any())
            {
                var ahora = DateTime.UtcNow;
                string? baseUuid = null;

                foreach (var sesion in sesiones)
                {
                    var duracion = (ahora - sesion.ConectadoEn).TotalSeconds;
                    var esSesionTecnica = string.IsNullOrWhiteSpace(sesion.SeccionNombre)
                                          && string.IsNullOrWhiteSpace(sesion.Accion);

                    if (esSesionTecnica && duracion < 5)
                    {
                        // Ruido técnico de React Strict Mode (~1-2s) → eliminar
                        _db.DocCoworkSesiones.Remove(sesion);
                        _logger.LogDebug(
                            "[DOSIER CoWork] Sesión efímera ({Sec:F0}s) de {User} eliminada (ruido React).",
                            duracion, sesion.NombreUsuario);
                    }
                    else
                    {
                        // Sesión real → cerrar con timestamp
                        sesion.DesconectadoEn = ahora;
                        baseUuid ??= sesion.DocumentoUuid.Split('_')[0];
                        _logger.LogInformation(
                            "[DOSIER CoWork] {User} se desconectó de {Doc} ({Sec:F0}s).",
                            sesion.NombreUsuario, sesion.DocumentoUuid, duracion);
                    }
                }

                await _db.SaveChangesAsync();

                // Auto-poda: mantener solo los últimos 100 registros por documento
                if (baseUuid != null)
                {
                    var pattern = baseUuid + "%";
                    var totalSesiones = await _db.DocCoworkSesiones
                        .CountAsync(s => EF.Functions.Like(s.DocumentoUuid, pattern));

                    if (totalSesiones > 100)
                    {
                        var exceso = await _db.DocCoworkSesiones
                            .Where(s => EF.Functions.Like(s.DocumentoUuid, pattern)
                                     && s.DesconectadoEn.HasValue)
                            .OrderBy(s => s.ConectadoEn)
                            .Take(totalSesiones - 100)
                            .ToListAsync();
                        _db.DocCoworkSesiones.RemoveRange(exceso);
                        await _db.SaveChangesAsync();
                    }
                }
            }

            await base.OnDisconnectedAsync(exception);
        }


    }

    public record HandshakeResponse(
        bool IsBlindMode,
        bool ReadOnly,
        bool IsOversightObserver,
        string ServerTimestamp,
        int DeltaCount
    );
}
