using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using dosier_application.Common.Notifications;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Common.Notifications
{
    public class EmailTemplateService : IEmailTemplateService
    {
        private readonly DosierContext _context;

        public EmailTemplateService(DosierContext context)
        {
            _context = context;
        }

        public async Task<IEnumerable<EmailTemplateDto>> GetTemplatesAsync(string? categoria = null, int? idCarrera = null)
        {
            var query = _context.DocEmailTemplates.AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(categoria))
            {
                var catNorm = categoria.Trim();
                query = query.Where(t => string.Equals(t.Categoria ?? "GENERAL", catNorm, StringComparison.OrdinalIgnoreCase));
            }

            if (idCarrera.HasValue && idCarrera.Value > 0)
            {
                query = query.Where(t => t.IdCarrera == idCarrera.Value);
            }

            var list = await query
                .OrderByDescending(t => t.FechaCreado)
                .ToListAsync();

            var carreraIds = list.Where(t => t.IdCarrera.HasValue).Select(t => t.IdCarrera!.Value).Distinct().ToList();
            var carrerasMap = carreraIds.Count > 0
                ? await _context.Carreras.AsNoTracking()
                    .Where(c => carreraIds.Contains(c.IdCarrera))
                    .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1 ?? $"Carrera #{c.IdCarrera}")
                : new Dictionary<int, string>();

            return list.Select(t => MapToTemplateDto(t, carrerasMap));
        }

        public async Task<EmailTemplateDto?> GetTemplateByIdAsync(int id)
        {
            var template = await _context.DocEmailTemplates.FindAsync(id);
            return template != null ? MapToTemplateDto(template) : null;
        }

        public async Task<EmailTemplateDto?> GetTemplateByCodigoAsync(string codigo)
        {
            var template = await _context.DocEmailTemplates
                .FirstOrDefaultAsync(t => t.Codigo == codigo);
            return template != null ? MapToTemplateDto(template) : null;
        }

        public async Task<EmailTemplateDto> CreateTemplateAsync(EmailTemplateDto dto)
        {
            var entity = new DocEmailTemplate
            {
                Uuid = string.IsNullOrEmpty(dto.Uuid) ? Guid.NewGuid().ToString() : dto.Uuid,
                Codigo = dto.Codigo,
                Nombre = dto.Nombre,
                Categoria = string.IsNullOrWhiteSpace(dto.Categoria) ? "GENERAL" : dto.Categoria.Trim().ToUpperInvariant(),
                IdCarrera = dto.IdCarrera.HasValue && dto.IdCarrera.Value > 0 ? dto.IdCarrera : null,
                Descripcion = dto.Descripcion,
                Asunto = dto.Asunto,
                CuerpoHtml = dto.CuerpoHtml,
                Activo = dto.Activo,
                FechaCreado = DateTime.UtcNow,
                FechaActualizado = DateTime.UtcNow
            };

            _context.DocEmailTemplates.Add(entity);
            await _context.SaveChangesAsync();
            
            return MapToTemplateDto(entity);
        }

        public async Task<EmailTemplateDto> UpdateTemplateAsync(EmailTemplateDto dto)
        {
            var entity = await _context.DocEmailTemplates.FindAsync(dto.IdEmailTemplate);
            if (entity == null) throw new KeyNotFoundException("Plantilla no encontrada");

            entity.Codigo = dto.Codigo;
            entity.Nombre = dto.Nombre;
            entity.Categoria = string.IsNullOrWhiteSpace(dto.Categoria) ? "GENERAL" : dto.Categoria.Trim().ToUpperInvariant();
            entity.IdCarrera = dto.IdCarrera.HasValue && dto.IdCarrera.Value > 0 ? dto.IdCarrera : null;
            entity.Descripcion = dto.Descripcion;
            entity.Asunto = dto.Asunto;
            entity.CuerpoHtml = dto.CuerpoHtml;
            entity.Activo = dto.Activo;
            entity.FechaActualizado = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return MapToTemplateDto(entity);
        }

        public async Task DeleteTemplateAsync(int id)
        {
            var template = await _context.DocEmailTemplates.FindAsync(id);
            if (template != null)
            {
                _context.DocEmailTemplates.Remove(template);
                await _context.SaveChangesAsync();
            }
        }

        public async Task<IEnumerable<EmailGrupoDto>> GetGroupsAsync(IReadOnlyCollection<int>? allowedCarreraIds = null, int? idCarrera = null)
        {
            var query = _context.DocEmailGrupos
                .AsNoTracking()
                .Where(g => g.Activo);

            if (allowedCarreraIds != null)
            {
                if (allowedCarreraIds.Count == 0)
                    return Enumerable.Empty<EmailGrupoDto>();
                query = query.Where(g => g.IdCarrera.HasValue && allowedCarreraIds.Contains(g.IdCarrera.Value));
            }

            if (idCarrera.HasValue && idCarrera.Value > 0)
            {
                query = query.Where(g => g.IdCarrera == idCarrera.Value);
            }

            var groups = await query.OrderBy(g => g.Nombre).ToListAsync();
            if (groups.Count == 0)
                return Enumerable.Empty<EmailGrupoDto>();

            var groupMemberIdsMap = groups.ToDictionary(g => g.IdGrupo, g => g.ObtenerMiembrosUserIds());
            var allUserIds = groupMemberIdsMap.Values.SelectMany(ids => ids).Distinct().ToList();
            var usersMap = allUserIds.Count > 0
                ? await _context.Users.AsNoTracking()
                    .Where(u => allUserIds.Contains(u.IdUsuario))
                    .ToDictionaryAsync(u => u.IdUsuario)
                : new Dictionary<int, dosier_domain.Identity.Entities.User>();

            var metaElegibleMap = allUserIds.Count > 0
                ? await _context.DocUsuariosMetadata.AsNoTracking()
                    .Where(m => allUserIds.Contains(m.IdUsuario))
                    .ToDictionaryAsync(m => m.IdUsuario, m => m.Elegible)
                : new Dictionary<int, bool>();

            var carreraIds = groups.Where(g => g.IdCarrera.HasValue).Select(g => g.IdCarrera!.Value).Distinct().ToList();
            var carrerasMap = carreraIds.Count > 0
                ? await _context.Carreras.AsNoTracking()
                    .Where(c => carreraIds.Contains(c.IdCarrera))
                    .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1 ?? $"Carrera #{c.IdCarrera}")
                : new Dictionary<int, string>();

            return groups.Select(g =>
            {
                var memberIds = groupMemberIdsMap[g.IdGrupo];
                var miembrosDto = memberIds
                    .Select(uid =>
                    {
                        usersMap.TryGetValue(uid, out var u);
                        bool elegible = !metaElegibleMap.TryGetValue(uid, out var el) || el;
                        return new EmailGrupoMiembroDto
                        {
                            IdUsuario = uid,
                            NombreCompleto = u?.Nombre ?? $"Usuario #{uid}",
                            Email = u?.EmailInstitucional ?? string.Empty,
                            Elegible = elegible
                        };
                    })
                    .OrderBy(m => m.NombreCompleto)
                    .ToList();

                return new EmailGrupoDto
                {
                    IdGrupo = g.IdGrupo,
                    Uuid = g.Uuid,
                    Nombre = g.Nombre,
                    Descripcion = g.Descripcion,
                    IdCarrera = g.IdCarrera,
                    NombreCarrera = g.IdCarrera.HasValue && carrerasMap.TryGetValue(g.IdCarrera.Value, out var nc) ? nc : null,
                    SoloElegibles = g.SoloElegibles,
                    Activo = g.Activo,
                    TotalMiembros = miembrosDto.Count,
                    MiembrosUserIds = miembrosDto.Select(m => m.IdUsuario).ToList(),
                    Miembros = miembrosDto,
                    FechaCreado = g.FechaCreado
                };
            }).ToList();
        }

        public async Task<EmailGrupoDto> CreateGroupAsync(
            SaveEmailGrupoRequest request,
            int? creadoPor,
            IReadOnlyCollection<int>? allowedCarreraIds = null)
        {
            if (string.IsNullOrWhiteSpace(request.Nombre))
                throw new ArgumentException("El nombre del grupo es obligatorio.");

            if (allowedCarreraIds != null)
            {
                if (!request.IdCarrera.HasValue || !allowedCarreraIds.Contains(request.IdCarrera.Value))
                    throw new UnauthorizedAccessException("Solo puede crear grupos dentro de sus carreras coordinadas.");

                await ValidarMiembrosEnAlcanceCarrerasAsync(request.MiembrosUserIds, allowedCarreraIds);
            }

            var entity = new DocEmailGrupo
            {
                Uuid = Guid.NewGuid().ToString(),
                Nombre = request.Nombre.Trim(),
                Descripcion = string.IsNullOrWhiteSpace(request.Descripcion) ? null : request.Descripcion.Trim(),
                IdCarrera = request.IdCarrera.HasValue && request.IdCarrera.Value > 0 ? request.IdCarrera : null,
                SoloElegibles = request.SoloElegibles,
                Activo = request.Activo,
                CreadoPor = creadoPor,
                FechaCreado = DateTime.UtcNow,
                FechaActualizado = DateTime.UtcNow
            };
            entity.EstablecerMiembrosUserIds(request.MiembrosUserIds);

            _context.DocEmailGrupos.Add(entity);
            await _context.SaveChangesAsync();

            var loaded = await GetGroupsAsync(allowedCarreraIds, entity.IdCarrera);
            return loaded.FirstOrDefault(g => g.IdGrupo == entity.IdGrupo)
                ?? new EmailGrupoDto
                {
                    IdGrupo = entity.IdGrupo,
                    Uuid = entity.Uuid,
                    Nombre = entity.Nombre,
                    Descripcion = entity.Descripcion,
                    IdCarrera = entity.IdCarrera,
                    SoloElegibles = entity.SoloElegibles,
                    Activo = entity.Activo,
                    MiembrosUserIds = entity.ObtenerMiembrosUserIds(),
                    TotalMiembros = entity.ObtenerMiembrosUserIds().Count,
                    FechaCreado = entity.FechaCreado
                };
        }

        public async Task<EmailGrupoDto> UpdateGroupAsync(
            int idGrupo,
            SaveEmailGrupoRequest request,
            IReadOnlyCollection<int>? allowedCarreraIds = null)
        {
            if (string.IsNullOrWhiteSpace(request.Nombre))
                throw new ArgumentException("El nombre del grupo es obligatorio.");

            var entity = await _context.DocEmailGrupos
                .FirstOrDefaultAsync(g => g.IdGrupo == idGrupo)
                ?? throw new KeyNotFoundException("Grupo no encontrado.");

            if (allowedCarreraIds != null)
            {
                if (!entity.IdCarrera.HasValue || !allowedCarreraIds.Contains(entity.IdCarrera.Value))
                    throw new UnauthorizedAccessException("No tiene permiso para modificar este grupo.");
                if (!request.IdCarrera.HasValue || request.IdCarrera.Value <= 0 || !allowedCarreraIds.Contains(request.IdCarrera.Value))
                    throw new UnauthorizedAccessException("Debe mantener el grupo asignado a una carrera bajo su coordinación.");

                await ValidarMiembrosEnAlcanceCarrerasAsync(request.MiembrosUserIds, allowedCarreraIds);
            }

            entity.Nombre = request.Nombre.Trim();
            entity.Descripcion = string.IsNullOrWhiteSpace(request.Descripcion) ? null : request.Descripcion.Trim();
            entity.IdCarrera = request.IdCarrera.HasValue && request.IdCarrera.Value > 0 ? request.IdCarrera : null;
            entity.SoloElegibles = request.SoloElegibles;
            entity.Activo = request.Activo;
            entity.EstablecerMiembrosUserIds(request.MiembrosUserIds);
            entity.FechaActualizado = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            var loaded = await GetGroupsAsync(allowedCarreraIds, entity.IdCarrera);
            return loaded.FirstOrDefault(g => g.IdGrupo == entity.IdGrupo)
                ?? new EmailGrupoDto { IdGrupo = entity.IdGrupo, Uuid = entity.Uuid, Nombre = entity.Nombre, Activo = entity.Activo };
        }

        public async Task DeleteGroupAsync(int idGrupo, IReadOnlyCollection<int>? allowedCarreraIds = null)
        {
            var entity = await _context.DocEmailGrupos.FirstOrDefaultAsync(g => g.IdGrupo == idGrupo);
            if (entity == null) return;

            if (allowedCarreraIds != null && (!entity.IdCarrera.HasValue || !allowedCarreraIds.Contains(entity.IdCarrera.Value)))
                throw new UnauthorizedAccessException("No tiene permiso para eliminar este grupo.");

            _context.DocEmailGrupos.Remove(entity);
            await _context.SaveChangesAsync();
        }

        public async Task<IEnumerable<EmailHistorialDto>> GetEmailHistoryAsync(int limit = 100, int? filterBySenderUserId = null)
        {
            var query = _context.DocEmailHistorials
                .AsNoTracking()
                .Include(h => h.IdUsuarioDestinatarioNavigation)
                .AsQueryable();

            if (filterBySenderUserId.HasValue)
            {
                if (filterBySenderUserId.Value <= 0)
                    return Enumerable.Empty<EmailHistorialDto>();

                var uid = filterBySenderUserId.Value;
                var markerComma = $"\"senderUserId\":{uid},";
                var markerBrace = $"\"senderUserId\":{uid}}}";
                query = query.Where(h => h.MetadataJson != null &&
                    (h.MetadataJson.Contains(markerComma) || h.MetadataJson.Contains(markerBrace)));
            }

            var list = await query
                .OrderByDescending(h => h.FechaEnvio)
                .Take(limit)
                .ToListAsync();

            return list.Select(MapToHistorialDto);
        }

        private async Task ValidarMiembrosEnAlcanceCarrerasAsync(
            IEnumerable<int>? miembrosUserIds,
            IReadOnlyCollection<int> allowedCarreraIds)
        {
            var ids = (miembrosUserIds ?? Enumerable.Empty<int>())
                .Where(id => id > 0)
                .Distinct()
                .ToList();

            if (ids.Count == 0) return;

            var allowedSet = allowedCarreraIds.ToHashSet();

            var users = await _context.Users.AsNoTracking()
                .Where(u => ids.Contains(u.IdUsuario))
                .Select(u => new { u.IdUsuario, IdSigafi = u.IdSigafi })
                .ToListAsync();

            var sigafiIds = users
                .Where(u => !string.IsNullOrWhiteSpace(u.IdSigafi))
                .Select(u => u.IdSigafi!.Trim())
                .Distinct()
                .ToList();

            var validSigafiFromPcp = sigafiIds.Count > 0
                ? await _context.ProfesoresCarrerasPeriodos.AsNoTracking()
                    .Where(pc => pc.IdCarrera.HasValue && allowedSet.Contains(pc.IdCarrera.Value) && sigafiIds.Contains(pc.IdProfesor))
                    .Select(pc => pc.IdProfesor)
                    .Distinct()
                    .ToListAsync()
                : new List<string>();

            var validSigafiFromAutoridades = sigafiIds.Count > 0
                ? await _context.DocAutoridadesCurriculares.AsNoTracking()
                    .Where(ac => ac.IdCarrera.HasValue && allowedSet.Contains(ac.IdCarrera.Value) && sigafiIds.Contains(ac.IdSigafi))
                    .Select(ac => ac.IdSigafi)
                    .Distinct()
                    .ToListAsync()
                : new List<string>();

            var allowedSigafi = validSigafiFromPcp
                .Concat(validSigafiFromAutoridades)
                .Select(s => s.Trim())
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var allowedUserIds = users
                .Where(u => !string.IsNullOrWhiteSpace(u.IdSigafi) && allowedSigafi.Contains(u.IdSigafi!.Trim()))
                .Select(u => u.IdUsuario)
                .ToHashSet();

            var unauthorizedIds = ids.Where(id => !allowedUserIds.Contains(id)).ToList();
            if (unauthorizedIds.Count > 0)
            {
                throw new UnauthorizedAccessException(
                    "Uno o más miembros seleccionados no pertenecen a las carreras bajo su coordinación.");
            }
        }

        private static EmailTemplateDto MapToTemplateDto(DocEmailTemplate entity, Dictionary<int, string>? carrerasMap = null)
        {
            string? nombreCarrera = null;
            if (entity.IdCarrera.HasValue && carrerasMap != null && carrerasMap.TryGetValue(entity.IdCarrera.Value, out var nc))
            {
                nombreCarrera = nc;
            }

            return new EmailTemplateDto
            {
                IdEmailTemplate = entity.IdEmailTemplate,
                Uuid = entity.Uuid,
                Codigo = entity.Codigo,
                Nombre = entity.Nombre,
                Categoria = string.IsNullOrWhiteSpace(entity.Categoria) ? "GENERAL" : entity.Categoria,
                IdCarrera = entity.IdCarrera,
                NombreCarrera = nombreCarrera,
                Descripcion = entity.Descripcion,
                Asunto = entity.Asunto,
                CuerpoHtml = entity.CuerpoHtml,
                Activo = entity.Activo,
                FechaCreado = entity.FechaCreado,
                FechaActualizado = entity.FechaActualizado
            };
        }

        private EmailHistorialDto MapToHistorialDto(DocEmailHistorial entity)
        {
            return new EmailHistorialDto
            {
                IdEmailHistorial = entity.IdEmailHistorial,
                Uuid = entity.Uuid,
                Destinatario = entity.Destinatario,
                IdUsuarioDestinatario = entity.IdUsuarioDestinatario,
                NombreDestinatario = entity.IdUsuarioDestinatarioNavigation?.Nombre,
                Asunto = entity.Asunto,
                Cuerpo = entity.Cuerpo,
                Estado = entity.Estado,
                ErrorMensaje = entity.ErrorMensaje,
                FechaEnvio = entity.FechaEnvio,
                AdjuntosJson = entity.AdjuntosJson,
                MetadataJson = entity.MetadataJson
            };
        }
    }
}
