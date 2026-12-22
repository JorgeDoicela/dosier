using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Http;
using System;
using System.Linq;
using dosier_application.Academico;
using dosier_application.Curriculum.Interfaces;
using dosier_application.Security;
using dosier_application.Security.DTOs;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using dosier_domain.Identity.Entities;
using dosier_domain.Identity.Enums;

namespace dosier_infrastructure.Security;

public class AdminService : IAdminService
{
    private readonly DosierContext _context;
    private readonly IAuditService _auditService;
    private readonly IPeriodoInstitucionalResolver _periodoResolver;
    private readonly IRbacService _rbacService;
    private readonly IAutoridadCurricularResolver? _autoridadResolver;
    private readonly string? _superAdminCedula;
    private readonly string? _masterAdminId;

    public AdminService(
        DosierContext context,
        IAuditService auditService,
        Microsoft.Extensions.Configuration.IConfiguration configuration,
        IPeriodoInstitucionalResolver periodoResolver,
        IRbacService rbacService,
        IAutoridadCurricularResolver? autoridadResolver = null)
    {
        _context = context;
        _auditService = auditService;
        var rawSuperAdmin = configuration["Security:SuperAdminCedula"]?.Trim();
        var rawMasterAdmin = configuration["Security:MasterAdminId"]?.Trim();
        _superAdminCedula = string.IsNullOrEmpty(rawSuperAdmin) || rawSuperAdmin.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) ? null : rawSuperAdmin;
        _masterAdminId = string.IsNullOrEmpty(rawMasterAdmin) || rawMasterAdmin.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) ? null : rawMasterAdmin;
        _periodoResolver = periodoResolver;
        _rbacService = rbacService;
        _autoridadResolver = autoridadResolver;
    }

    public async Task<PagedResult<UserManagementDto>> GetUsersAsync(
        string? searchTerm, 
        string type = "DOCENTE", 
        int page = 1, 
        int pageSize = 10, 
        string? carrera = null, 
        bool soloConHoras = false, 
        bool soloConInvestigacion = false,
        string estadoEstudiante = "ACTIVO",
        string origenEstudiante = "INSTITUTO",
        string? departamento = null,
        bool? soloElegibles = null)
    {
        searchTerm = searchTerm?.ToLower() ?? "";
        if (page < 1) page = 1;
        if (pageSize < 1) pageSize = 10;

        // Obtener periodo académico desde la Fuente Única de Verdad (SSOT)
        var periodId = await _periodoResolver.GetIdPeriodoActivoAsync();

        var docenciaSubcats = await _context.SubcategoriasActividades.AsNoTracking()
            .Where(s => s.Subcategoria == "HORAS CLASES" || s.IdCategoria == 1 || s.EsDocencia == 1)
            .Select(s => s.IdSubcategoria)
            .ToListAsync();
        if (!docenciaSubcats.Any()) docenciaSubcats = new List<int> { 1, 4 };

        var result = new PagedResult<UserManagementDto>
        {
            PageNumber = page,
            PageSize = pageSize
        };

        if (type == "ESTUDIANTE")
        {
            // En DOSIER no se gestionan estudiantes; el sistema es exclusivo para gestión curricular docente y directiva
            result.TotalCount = 0;
            result.Items = new List<UserManagementDto>();
            return result;
        }

        else if (type == "ADMINISTRATIVO")
        {
            // Personal estrictamente administrativo o con funciones no docentes
            var query = _context.Profesores.AsNoTracking().Where(p => p.Activo == 1 &&
                _context.Contratos.Any(c => c.IdProfesor == p.IdProfesor && (c.EsActivo == 1 || c.EsActivo == null) &&
                    (c.DepartamentoNavigation == null || (c.DepartamentoNavigation.NombreDepartamento != "DOCENCIA" && c.DepartamentoNavigation.NombreDepartamento != "ACADEMIA")) &&
                    (c.CargoInstitutoNavigation == null || (c.CargoInstitutoNavigation.Nombre != null && !c.CargoInstitutoNavigation.Nombre.ToLower().Contains("profesor") && !c.CargoInstitutoNavigation.Nombre.ToLower().Contains("docente")))) &&
                !_context.Contratos.Any(c => c.IdProfesor == p.IdProfesor && (c.EsActivo == 1 || c.EsActivo == null) &&
                    ((c.DepartamentoNavigation != null && (c.DepartamentoNavigation.NombreDepartamento == "DOCENCIA" || c.DepartamentoNavigation.NombreDepartamento == "ACADEMIA")) ||
                     (c.CargoInstitutoNavigation != null && c.CargoInstitutoNavigation.Nombre != null && (c.CargoInstitutoNavigation.Nombre.ToLower().Contains("profesor") || c.CargoInstitutoNavigation.Nombre.ToLower().Contains("docente"))))) &&
                !_context.AsignacionesProfesores.Any(ap => ap.IdProfesor == p.IdProfesor && ap.Activo == 1)
            );

            if (!string.IsNullOrEmpty(departamento))
            {
                if (departamento.Equals("Sin departamento asignado", StringComparison.OrdinalIgnoreCase) ||
                    departamento.Equals("SIN_ASIGNAR", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(p => !_context.Contratos.Any(c =>
                        c.IdProfesor == p.IdProfesor &&
                        (c.EsActivo == 1 || c.EsActivo == null) &&
                        c.Iddepartamentos != null &&
                        c.DepartamentoNavigation != null));
                }
                else
                {
                    var deptoLower = departamento.ToLower();
                    query = query.Where(p => _context.Contratos.Any(c =>
                        c.IdProfesor == p.IdProfesor &&
                        (c.EsActivo == 1 || c.EsActivo == null) &&
                        c.DepartamentoNavigation != null &&
                        c.DepartamentoNavigation.NombreDepartamento != null &&
                        c.DepartamentoNavigation.NombreDepartamento.ToLower().Contains(deptoLower)));
                }
            }

            if (!string.IsNullOrEmpty(searchTerm))
            {
                var terms = searchTerm.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                foreach (var term in terms)
                {
                    query = query.Where(p =>
                        (p.IdProfesor != null && p.IdProfesor.Contains(term)) ||
                        (p.PrimerNombre != null && p.PrimerNombre.ToLower().Contains(term)) ||
                        (p.SegundoNombre != null && p.SegundoNombre.ToLower().Contains(term)) ||
                        (p.PrimerApellido != null && p.PrimerApellido.ToLower().Contains(term)) ||
                        (p.SegundoApellido != null && p.SegundoApellido.ToLower().Contains(term)) ||
                        (p.EmailInstitucional != null && p.EmailInstitucional.ToLower().Contains(term)) ||
                        (p.Email != null && p.Email.ToLower().Contains(term))
                    );
                }
            }

            if (soloElegibles.HasValue)
            {
                if (soloElegibles.Value)
                {
                    query = query.Where(p => !_context.DocUsuariosMetadata.Any(m =>
                        !m.Elegible && _context.Users.Any(u => u.IdUsuario == m.IdUsuario && u.IdSigafi == p.IdProfesor)));
                }
                else
                {
                    query = query.Where(p => _context.DocUsuariosMetadata.Any(m =>
                        !m.Elegible && _context.Users.Any(u => u.IdUsuario == m.IdUsuario && u.IdSigafi == p.IdProfesor)));
                }
            }

            result.TotalCount = await query.CountAsync();

            var admins = await query
                .OrderBy(p => p.PrimerApellido)
                .ThenBy(p => p.PrimerNombre)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            var ids = admins.Select(p => p.IdProfesor.Trim()).ToList();

            var contracts = await _context.Contratos.AsNoTracking()
                .Where(c => ids.Contains(c.IdProfesor.Trim()) && (c.EsActivo == 1 || c.EsActivo == null))
                .Select(c => new {
                    IdProfesor = c.IdProfesor.Trim(),
                    IdContrato = c.IdContrato,
                    EsActivo = c.EsActivo,
                    Departamento = c.DepartamentoNavigation != null ? c.DepartamentoNavigation.NombreDepartamento : null,
                    CargoInstituto = c.CargoInstitutoNavigation != null ? c.CargoInstitutoNavigation.Nombre : null,
                    TipoContrato = c.TipoContratoNavigation != null ? c.TipoContratoNavigation.Nombre : null
                })
                .ToListAsync();

            var linkedUsers = await _context.Users.AsNoTracking()
                .Where(u => ids.Contains(u.IdSigafi.Trim()))
                .Select(u => new { u.IdUsuario, IdSigafi = u.IdSigafi.Trim(), u.EmailInstitucional })
                .ToListAsync();

            var userRoles = await _context.UserRoles.AsNoTracking()
                .Where(ur => ur.User != null && ids.Contains(ur.User.IdSigafi) && (ur.EsActivo ?? true) && ur.Role != null && (ur.Role.EsActivo ?? true))
                .Where(ur => ur.Role.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix) || ur.Role.RoleModuleOperations.Any(rmo => (rmo.EsActivo ?? true) && rmo.ModuleOperation != null && (rmo.ModuleOperation.EsActivo ?? true) && rmo.ModuleOperation.Module != null && (rmo.ModuleOperation.Module.EsActivo ?? true) && rmo.ModuleOperation.Module.Sistema != null && rmo.ModuleOperation.Module.Sistema.Codigo.ToLower() == DosierRoles.SystemCode))
                .Select(ur => new {
                    IdUsuario = ur.IdUsuario,
                    IdSigafi = ur.User!.IdSigafi.Trim(),
                    RoleNombre = ur.Role.Nombre,
                    RoleCodigo = ur.Role.CodigoRol.ToLower()
                })
                .Distinct()
                .ToListAsync();

            var userIds = linkedUsers.Select(u => u.IdUsuario)
                .Concat(userRoles.Select(ur => ur.IdUsuario))
                .Distinct()
                .ToList();

            var metadatas = await _context.DocUsuariosMetadata.AsNoTracking()
                .Where(m => userIds.Contains(m.IdUsuario))
                .Select(m => new { m.IdUsuario, m.Uuid, m.AceptoTerminosFirma, m.Elegible })
                .ToListAsync();

            result.Items = admins.Select(p => {
                var pId = p.IdProfesor.Trim();
                var profContracts = contracts
                    .Where(c => c.IdProfesor == pId)
                    .OrderByDescending(c => c.Departamento != "DOCENCIA" && c.Departamento != "ACADEMIA")
                    .ThenByDescending(c => c.EsActivo == 1)
                    .ThenByDescending(c => c.IdContrato)
                    .ToList();
                var contract = profContracts.FirstOrDefault();
                var roleInfo = userRoles.Where(ur => ur.IdSigafi == pId).ToList();
                var linkedUser = linkedUsers.FirstOrDefault(u => u.IdSigafi == pId);
                var firstUserId = linkedUser?.IdUsuario ?? roleInfo.FirstOrDefault()?.IdUsuario;
                var userMeta = firstUserId.HasValue ? metadatas.FirstOrDefault(m => m.IdUsuario == firstUserId.Value) : null;

                return new UserManagementDto
                {
                    IdUsuario = firstUserId,
                    IdProfesor = pId,
                    NombreCompleto = $"{p.PrimerNombre} {p.SegundoNombre} {p.PrimerApellido} {p.SegundoApellido}".Replace("  ", " ").Trim(),
                    Email = ResolveContactEmail(p.EmailInstitucional, p.Email, linkedUser?.EmailInstitucional),
                    UserUuid = userMeta?.Uuid.ToString() ?? "",
                    Type = "ADMINISTRATIVO",
                    Roles = roleInfo.Select(ur => ur.RoleNombre).ToList(),
                    RoleCodes = roleInfo.Select(ur => ur.RoleCodigo).ToList(),
                    FirmaHabilitada = userMeta?.AceptoTerminosFirma ?? false,
                    Elegible = userMeta?.Elegible ?? true,
                    Departamento = contract?.Departamento ?? "Sin departamento asignado",
                    CargoInstituto = contract?.CargoInstituto ?? "Personal Institucional",
                    TipoContrato = contract?.TipoContrato ?? "Sin contrato registrado",
                    Carrera = "Gestión Institucional",
                    Nivel = "N/A"
                };
            }).ToList();
        }
        else // DOCENTE
        {
            // Planta docente: vinculados a Docencia, Academia, Carreras o Actividades Académicas
            var query = _context.Profesores.AsNoTracking().Where(p => p.Activo == 1 &&
                (_context.Contratos.Any(c => c.IdProfesor == p.IdProfesor && (c.EsActivo == 1 || c.EsActivo == null) &&
                    ((c.DepartamentoNavigation != null && (c.DepartamentoNavigation.NombreDepartamento == "DOCENCIA" || c.DepartamentoNavigation.NombreDepartamento == "ACADEMIA")) ||
                     (c.CargoInstitutoNavigation != null && c.CargoInstitutoNavigation.Nombre != null && (c.CargoInstitutoNavigation.Nombre.ToLower().Contains("profesor") || c.CargoInstitutoNavigation.Nombre.ToLower().Contains("docente")))))
                 || _context.AsignacionesProfesores.Any(ap => ap.IdProfesor == p.IdProfesor && ap.Activo == 1)
                 || _context.ProfesoresCarrerasPeriodos.Any(pc => pc.IdProfesor == p.IdProfesor)
                 || _context.ProfesoresActividades.Any(pa => pa.IdProfesor == p.IdProfesor)
                 || _context.DocAutoridadesCurriculares.Any(ac => ac.IdSigafi == p.IdProfesor && ac.EsActivo && (ac.IdPeriodo == periodId || ac.IdPeriodo == null))
                ));

            // Filtrar por docentes con carga docente en el periodo actual
            if (soloConHoras && !string.IsNullOrEmpty(periodId))
            {
                query = query.Where(p =>
                    _context.AsignacionesProfesores.Any(ap => ap.IdProfesor == p.IdProfesor && ap.IdPeriodo == periodId && ap.Activo == 1) ||
                    _context.ProfesoresActividades.Any(pa => pa.IdProfesor == p.IdProfesor && docenciaSubcats.Contains(pa.IdSubcategoria) && pa.IdPeriodo == periodId));
            }

            if (!string.IsNullOrEmpty(carrera))
            {
                var carreraLower = carrera.ToLower();
                var matchingCarreraIds = await _context.Carreras.AsNoTracking()
                    .Where(c => (c.Carrera1 != null && c.Carrera1.ToLower().Contains(carreraLower)) || (c.AliasCarrera != null && c.AliasCarrera.ToLower().Contains(carreraLower)))
                    .Select(c => c.IdCarrera)
                    .ToListAsync();

                query = query.Where(p => _context.ProfesoresCarrerasPeriodos.Any(pc =>
                    pc.IdProfesor == p.IdProfesor &&
                    pc.IdPeriodo == periodId &&
                    pc.EsActivo == 1 &&
                    pc.IdCarrera != null &&
                    matchingCarreraIds.Contains(pc.IdCarrera.Value)));
            }

            if (!string.IsNullOrEmpty(searchTerm))
            {
                var terms = searchTerm.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                foreach (var term in terms)
                {
                    query = query.Where(p =>
                        (p.IdProfesor != null && p.IdProfesor.Contains(term)) ||
                        (p.PrimerNombre != null && p.PrimerNombre.ToLower().Contains(term)) ||
                        (p.SegundoNombre != null && p.SegundoNombre.ToLower().Contains(term)) ||
                        (p.PrimerApellido != null && p.PrimerApellido.ToLower().Contains(term)) ||
                        (p.SegundoApellido != null && p.SegundoApellido.ToLower().Contains(term)) ||
                        (p.EmailInstitucional != null && p.EmailInstitucional.ToLower().Contains(term)) ||
                        (p.Email != null && p.Email.ToLower().Contains(term))
                    );
                }
            }

            if (soloElegibles.HasValue)
            {
                if (soloElegibles.Value)
                {
                    query = query.Where(p => !_context.DocUsuariosMetadata.Any(m =>
                        !m.Elegible && _context.Users.Any(u => u.IdUsuario == m.IdUsuario && u.IdSigafi == p.IdProfesor)));
                }
                else
                {
                    query = query.Where(p => _context.DocUsuariosMetadata.Any(m =>
                        !m.Elegible && _context.Users.Any(u => u.IdUsuario == m.IdUsuario && u.IdSigafi == p.IdProfesor)));
                }
            }

            result.TotalCount = await query.CountAsync();

            var professors = await query
                .OrderBy(p => p.PrimerApellido)
                .ThenBy(p => p.PrimerNombre)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            var ids = professors.Select(p => p.IdProfesor.Trim()).ToList();

            var contracts = await _context.Contratos.AsNoTracking()
                .Where(c => ids.Contains(c.IdProfesor.Trim()) && (c.EsActivo == 1 || c.EsActivo == null))
                .Select(c => new {
                    IdProfesor = c.IdProfesor.Trim(),
                    IdContrato = c.IdContrato,
                    EsActivo = c.EsActivo,
                    Departamento = c.DepartamentoNavigation != null ? c.DepartamentoNavigation.NombreDepartamento : null,
                    CargoInstituto = c.CargoInstitutoNavigation != null ? c.CargoInstitutoNavigation.Nombre : null,
                    TipoContrato = c.TipoContratoNavigation != null ? c.TipoContratoNavigation.Nombre : null
                })
                .ToListAsync();

            var linkedUsers = await _context.Users.AsNoTracking()
                .Where(u => ids.Contains(u.IdSigafi.Trim()))
                .Select(u => new { u.IdUsuario, IdSigafi = u.IdSigafi.Trim(), u.EmailInstitucional })
                .ToListAsync();

            // Obtener horas de docencia y actividades académicas (profesores_actividades)
            var teachingHoursData = await _context.ProfesoresActividades.AsNoTracking()
                .Where(pa => ids.Contains(pa.IdProfesor) && (string.IsNullOrEmpty(periodId) || pa.IdPeriodo == periodId))
                .Select(pa => new { IdProfesor = pa.IdProfesor.Trim(), pa.IdSubcategoria, pa.HorasSemana })
                .ToListAsync();

            // Obtener asignaciones activas a materias en el período (asignaciones_profesores)
            var activeAssignments = await _context.AsignacionesProfesores.AsNoTracking()
                .Where(ap => ids.Contains(ap.IdProfesor.Trim()) && (string.IsNullOrEmpty(periodId) || ap.IdPeriodo == periodId) && ap.Activo == 1)
                .Select(ap => new { IdProfesor = ap.IdProfesor.Trim(), ap.IdAsignacion })
                .ToListAsync();



            // Obtener carreras vinculadas a los docentes en este periodo cargando su navegación
            var profCareers = await _context.ProfesoresCarrerasPeriodos.AsNoTracking()
                .Where(pc => ids.Contains(pc.IdProfesor.Trim()) && (string.IsNullOrEmpty(periodId) || pc.IdPeriodo == periodId) && pc.EsActivo == 1 && pc.IdCarreraNavigation != null)
                .Select(pc => new {
                    IdProfesor = pc.IdProfesor.Trim(),
                    Carrera = pc.IdCarreraNavigation!.Carrera1
                })
                .ToListAsync();

            var userRoles = await _context.UserRoles.AsNoTracking()
                .Where(ur => ur.User != null && ids.Contains(ur.User.IdSigafi) && (ur.EsActivo ?? true) && ur.Role != null && (ur.Role.EsActivo ?? true))
                .Where(ur => ur.Role.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix) || ur.Role.RoleModuleOperations.Any(rmo => (rmo.EsActivo ?? true) && rmo.ModuleOperation != null && (rmo.ModuleOperation.EsActivo ?? true) && rmo.ModuleOperation.Module != null && (rmo.ModuleOperation.Module.EsActivo ?? true) && rmo.ModuleOperation.Module.Sistema != null && rmo.ModuleOperation.Module.Sistema.Codigo.ToLower() == DosierRoles.SystemCode))
                .Select(ur => new {
                    IdUsuario = ur.IdUsuario,
                    IdSigafi = ur.User!.IdSigafi.Trim(),
                    RoleNombre = ur.Role.Nombre,
                    RoleCodigo = ur.Role.CodigoRol.ToLower()
                })
                .Distinct()
                .ToListAsync();

            var userIds = linkedUsers.Select(u => u.IdUsuario)
                .Concat(userRoles.Select(ur => ur.IdUsuario))
                .Distinct()
                .ToList();

            var metadatas = await _context.DocUsuariosMetadata.AsNoTracking()
                .Where(m => userIds.Contains(m.IdUsuario))
                .Select(m => new { m.IdUsuario, m.Uuid, m.AceptoTerminosFirma, m.Elegible })
                .ToListAsync();

            result.Items = professors.Select(p => {
                var pId = p.IdProfesor.Trim();
                var profContracts = contracts
                    .Where(c => c.IdProfesor == pId)
                    .OrderByDescending(c => (c.Departamento == "DOCENCIA" || c.Departamento == "ACADEMIA" || (c.CargoInstituto != null && (c.CargoInstituto.ToLower().Contains("profesor") || c.CargoInstituto.ToLower().Contains("docente")))))
                    .ThenByDescending(c => c.EsActivo == 1)
                    .ThenByDescending(c => c.IdContrato)
                    .ToList();
                var contract = profContracts.FirstOrDefault();

                // Cálculo de horas docentes y materias asignadas
                var profActividades = teachingHoursData.Where(h => h.IdProfesor == pId).ToList();
                var horasClase = profActividades.Where(h => h.IdSubcategoria == 1).Sum(h => h.HorasSemana);
                var horasDocenciaTotal = profActividades.Where(h => docenciaSubcats.Contains(h.IdSubcategoria)).Sum(h => h.HorasSemana);
                if (horasDocenciaTotal == 0 && horasClase > 0) horasDocenciaTotal = horasClase;
                var numMaterias = activeAssignments.Count(a => a.IdProfesor == pId);

                var roleInfo = userRoles.Where(ur => ur.IdSigafi == pId).ToList();
                var roleNames = roleInfo.Select(ur => ur.RoleNombre).ToList();
                var roleCodes = roleInfo.Select(ur => ur.RoleCodigo).ToList();
                if (roleCodes.Count == 0)
                {
                    roleNames.Add(DosierRoles.GetDisplayName(DosierRoles.Docente));
                    roleCodes.Add(DosierRoles.Docente);
                }
                var linkedUser = linkedUsers.FirstOrDefault(u => u.IdSigafi == pId);
                var firstUserId = linkedUser?.IdUsuario ?? roleInfo.FirstOrDefault()?.IdUsuario;
                var userMeta = firstUserId.HasValue ? metadatas.FirstOrDefault(m => m.IdUsuario == firstUserId.Value) : null;

                var linkedCareers = profCareers
                    .Where(pc => pc.IdProfesor == pId && !string.IsNullOrEmpty(pc.Carrera))
                    .Select(pc => pc.Carrera!)
                    .Distinct()
                    .ToList();
                var carreraNom = linkedCareers.Any() ? string.Join(", ", linkedCareers) : "Docente";

                return new UserManagementDto
                {
                    IdUsuario = firstUserId,
                    IdProfesor = pId,
                    NombreCompleto = $"{p.PrimerNombre} {p.SegundoNombre} {p.PrimerApellido} {p.SegundoApellido}".Replace("  ", " ").Trim(),
                    Email = ResolveContactEmail(p.EmailInstitucional, p.Email, linkedUser?.EmailInstitucional),
                    UserUuid = userMeta?.Uuid.ToString() ?? "",
                    Type = "DOCENTE",
                    Roles = roleNames,
                    RoleCodes = roleCodes,
                    FirmaHabilitada = userMeta?.AceptoTerminosFirma ?? false,
                    Elegible = userMeta?.Elegible ?? true,
                    Carrera = carreraNom,
                    Nivel = "N/A",
                    HorasDocente = horasDocenciaTotal > 0 ? horasDocenciaTotal : (horasClase > 0 ? horasClase : (numMaterias > 0 ? (decimal?)numMaterias : null)),
                    HorasClase = horasClase > 0 ? horasClase : (decimal?)null,
                    MateriasAsignadas = numMaterias,
                    CatedrasAsignadas = numMaterias,
                    HorasInvestigacion = null,
                    HorasAsignadas = horasDocenciaTotal > 0 ? horasDocenciaTotal : (horasClase > 0 ? horasClase : null),
                    Departamento = contract?.Departamento,
                    CargoInstituto = contract?.CargoInstituto,
                    TipoContrato = contract?.TipoContrato
                };
            }).ToList();
        }

        return result;
    }

    public async Task<List<RoleDto>> GetAvailableRolesAsync()
    {
        return await _context.Roles.AsNoTracking()
            .Where(r => (r.EsActivo ?? true) && (r.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix) || r.RoleModuleOperations.Any(rmo => (rmo.EsActivo ?? true) && rmo.ModuleOperation != null && (rmo.ModuleOperation.EsActivo ?? true) && rmo.ModuleOperation.Module != null && (rmo.ModuleOperation.Module.EsActivo ?? true) && rmo.ModuleOperation.Module.Sistema != null && rmo.ModuleOperation.Module.Sistema.Codigo.ToLower() == DosierRoles.SystemCode)))
            .Select(r => new RoleDto {
                IdRol = r.IdRol,
                Nombre = r.Nombre,
                CodigoRol = r.CodigoRol.ToLower()
            })
            .Distinct()
            .ToListAsync();
    }

    public async Task<List<string>> GetDepartmentsAsync()
    {
        var list = await _context.Departamentos.AsNoTracking()
            .Where(d => !string.IsNullOrEmpty(d.NombreDepartamento) && d.NombreDepartamento != "DOCENCIA")
            .Select(d => d.NombreDepartamento!.Trim())
            .Distinct()
            .OrderBy(d => d)
            .ToListAsync();

        list.Insert(0, "Sin departamento asignado");
        return list;
    }

    public async Task<UserMetadataDto?> GetUserMetadataAsync(string userUuid)
    {
        var meta = await _context.DocUsuariosMetadata.AsNoTracking()
            .Include(m => m.User)
            .FirstOrDefaultAsync(m => m.Uuid.ToString() == userUuid);

        if (meta == null) return null;

        return new UserMetadataDto {
            Nombre = meta.User?.Nombre,
            Email = meta.User?.EmailInstitucional,
            Elegible = meta.Elegible
        };
    }

    public async Task<bool> UpdateUserMetadataAsync(string userUuid, UserMetadataDto dto)
    {
        var meta = await _context.DocUsuariosMetadata.Include(m => m.User)
            .FirstOrDefaultAsync(m => m.Uuid.ToString() == userUuid);

        if (meta == null) return false;

        if (dto.Elegible.HasValue)
        {
            meta.Elegible = dto.Elegible.Value;
        }

        var beforeState = new
        {
            Nombre = meta.User?.Nombre,
            Email = meta.User?.EmailInstitucional
        };
        string beforeJson = System.Text.Json.JsonSerializer.Serialize(beforeState);

        if (meta.User != null && meta.User.TablaSigafi == "otros")
        {
            if (!string.IsNullOrWhiteSpace(dto.Email))
            {
                var cleanEmail = dto.Email.Trim().ToLower();
                var emailExists = await _context.Users.AnyAsync(u => 
                    u.IdUsuario != meta.IdUsuario 
                    && u.Activo 
                    && u.EmailInstitucional != null 
                    && u.EmailInstitucional.ToLower() == cleanEmail);

                if (emailExists)
                {
                    throw new InvalidOperationException("El correo electrónico ya se encuentra registrado para otro usuario activo.");
                }

                meta.User.EmailInstitucional = dto.Email.Trim();
                if (meta.User.IdSigafi.Contains("@"))
                {
                    meta.User.IdSigafi = dto.Email.Trim();
                }
            }

            if (!string.IsNullOrWhiteSpace(dto.Nombre))
            {
                meta.User.Nombre = dto.Nombre.Trim();
            }
        }

        meta.Version++;
        await _context.SaveChangesAsync();

        var afterState = new
        {
            Nombre = meta.User?.Nombre,
            Email = meta.User?.EmailInstitucional
        };
        string afterJson = System.Text.Json.JsonSerializer.Serialize(afterState);

        await _auditService.LogActionAsync(
            meta.IdUsuario, 
            "ACTUALIZAR_METADATA", 
            $"Actualización de datos de usuario.", 
            "USUARIOS",
            beforeJson,
            afterJson
        );

        return true;
    }

    public async Task<bool> UpdateUserElegibleAsync(int idUsuario, bool elegible)
    {
        var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.IdUsuario == idUsuario);
        if (user == null) return false;

        var meta = await _context.DocUsuariosMetadata.FirstOrDefaultAsync(m => m.IdUsuario == idUsuario);
        if (meta == null)
        {
            meta = new DocUsuarioMetadata
            {
                Uuid = Guid.NewGuid(),
                IdUsuario = idUsuario,
                Elegible = elegible,
                FechaRegistro = DateTime.UtcNow,
                Version = 1
            };
            _context.DocUsuariosMetadata.Add(meta);
        }
        else
        {
            meta.Elegible = elegible;
        }

        await _context.SaveChangesAsync();
        return true;
    }

    private Task<Role?> FindDosierRoleAsync(string roleIdentifier)
    {
        var normalized = roleIdentifier.Trim();
        var normalizedLower = normalized.ToLowerInvariant();
        var dosierRolesQuery = _context.Roles
            .Where(r => (r.EsActivo ?? true) && (
                r.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix) ||
                r.RoleModuleOperations.Any(rmo =>
                    (rmo.EsActivo ?? true)
                    && rmo.ModuleOperation != null
                    && (rmo.ModuleOperation.EsActivo ?? true)
                    && rmo.ModuleOperation.Module != null
                    && (rmo.ModuleOperation.Module.EsActivo ?? true)
                    && rmo.ModuleOperation.Module.Sistema != null
                    && rmo.ModuleOperation.Module.Sistema.Codigo.ToLower() == DosierRoles.SystemCode)));

        return dosierRolesQuery
            .OrderByDescending(r => r.CodigoRol.ToLower() == normalizedLower)
            .FirstOrDefaultAsync(r => r.CodigoRol.ToLower() == normalizedLower || r.Nombre.ToLower() == normalizedLower);
    }

    public async Task<bool> AssignRoleAsync(string idUsuario, string roleCode, string userType = "DOCENTE")
    {
        if (string.IsNullOrWhiteSpace(roleCode)) return false;
        var normalizedCode = roleCode.Trim();

        // Aislamiento estricto al sistema DOSIER: prohibido asignar roles pertenecientes a otros sistemas de SIGAFI
        var role = await FindDosierRoleAsync(normalizedCode);
        if (role == null)
        {
            if (!DosierRoles.IsDosierRoleCode(normalizedCode))
            {
                return false;
            }

            await _rbacService.SeedRbacStructureAsync();
            role = await FindDosierRoleAsync(normalizedCode);
            if (role == null)
            {
                var lowerCode = DosierRoles.Normalize(normalizedCode);
                role = new Role
                {
                    CodigoRol = lowerCode,
                    Nombre = DosierRoles.GetDisplayName(lowerCode),
                    EsActivo = true
                };
                _context.Roles.Add(role);
                await _context.SaveChangesAsync();
                await _rbacService.AssignDefaultPermissionsToRoleAsync(role);
            }
        }

        var user = await _context.Users.FirstOrDefaultAsync(u => u.IdSigafi == idUsuario);
        if (user == null)
        {
            if (userType == "DOSIER_ESTUDIANTE" || userType == "ESTUDIANTE")
            {
                return false; // Los estudiantes no tienen acceso a roles ni gestión en DOSIER
            }

            var p = await _context.Profesores.AsNoTracking().FirstOrDefaultAsync(prof => prof.IdProfesor == idUsuario);
            if (p == null) return false;
            string fullNombre = $"{p.PrimerNombre} {p.SegundoNombre} {p.PrimerApellido} {p.SegundoApellido}".Replace("  ", " ").Trim();
            user = new User {
                IdSigafi = idUsuario,
                Nombre = fullNombre,
                Contrasenia = BCrypt.Net.BCrypt.HashPassword(p.Clave ?? "cambiame", 11),
                Activo = true,
                Administrador = false,
                TablaSigafi = "profesor",
                EmailInstitucional = p.EmailInstitucional ?? p.Email
            };

            _context.Users.Add(user);
            await _context.SaveChangesAsync();

            _context.DocUsuariosMetadata.Add(new DocUsuarioMetadata { IdUsuario = user.IdUsuario, Uuid = Guid.NewGuid(), Version = 1 });
            await _context.SaveChangesAsync();
        }

        var rolesBefore = await _context.UserRoles
            .Where(ur => ur.IdUsuario == user.IdUsuario && (ur.EsActivo ?? true) && ur.Role != null && ur.Role.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix))
            .Include(ur => ur.Role)
            .Select(ur => ur.Role.CodigoRol.ToLower())
            .Distinct()
            .ToListAsync();
        string beforeJson = System.Text.Json.JsonSerializer.Serialize(new { RolesActivos = rolesBefore });

        var existingRows = await _context.UserRoles
            .Where(ur => ur.IdUsuario == user.IdUsuario && ur.IdRol == role.IdRol)
            .ToListAsync();

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (existingRows.Count > 0)
        {
            var primary = existingRows[0];
            primary.EsActivo = true;
            primary.FechaModificacion = today;
            // Desactivar posibles filas duplicadas históricas de SIGAFI para mantener 1 registro activo canónico
            for (int i = 1; i < existingRows.Count; i++)
            {
                if (existingRows[i].EsActivo != false)
                {
                    existingRows[i].EsActivo = false;
                    existingRows[i].FechaModificacion = today;
                }
            }
        }
        else
        {
            _context.UserRoles.Add(new UserRole { IdUsuario = user.IdUsuario, IdRol = role.IdRol, EsActivo = true, FechaCreacion = today });
        }

        await _context.SaveChangesAsync();

        var rolesAfter = await _context.UserRoles
            .Where(ur => ur.IdUsuario == user.IdUsuario && (ur.EsActivo ?? true) && ur.Role != null && ur.Role.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix))
            .Include(ur => ur.Role)
            .Select(ur => ur.Role.CodigoRol.ToLower())
            .Distinct()
            .ToListAsync();
        string afterJson = System.Text.Json.JsonSerializer.Serialize(new { RolesActivos = rolesAfter, RolAsignado = role.CodigoRol });

        await _auditService.LogActionAsync(user.IdUsuario, "ASIGNAR_ROL", $"Asignación del rol {role.Nombre}", "SEGURIDAD", beforeJson, afterJson);

        return true;
    }

    public async Task<bool> RevokeRoleAsync(string idUsuario, string roleCode, string userType = "DOCENTE")
    {
        if (string.IsNullOrWhiteSpace(roleCode)) return false;

        // Aislamiento estricto al sistema DOSIER: prohibido revocar roles pertenecientes a otros sistemas de SIGAFI
        var role = await FindDosierRoleAsync(roleCode);
        if (role == null) return false;

        var existingRows = await _context.UserRoles
            .Include(ur => ur.User)
            .Where(ur => ur.User.IdSigafi == idUsuario && ur.IdRol == role.IdRol && (ur.EsActivo ?? true))
            .ToListAsync();

        if (existingRows.Count > 0)
        {
            var targetUser = existingRows[0].User;
            if (role.CodigoRol.Equals(DosierRoles.Admin, StringComparison.OrdinalIgnoreCase))
            {
                if ((!string.IsNullOrEmpty(_superAdminCedula) && targetUser.IdSigafi == _superAdminCedula) ||
                    (!string.IsNullOrEmpty(_masterAdminId) && targetUser.IdSigafi == _masterAdminId))
                {
                    throw new InvalidOperationException("No se puede revocar el rol de administrador principal del sistema.");
                }
            }

            var rolesBefore = await _context.UserRoles
                .Where(ur => ur.IdUsuario == targetUser.IdUsuario && (ur.EsActivo ?? true) && ur.Role != null && ur.Role.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix))
                .Include(ur => ur.Role)
                .Select(ur => ur.Role.CodigoRol.ToLower())
                .Distinct()
                .ToListAsync();
            string beforeJson = System.Text.Json.JsonSerializer.Serialize(new { RolesActivos = rolesBefore });

            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            foreach (var row in existingRows)
            {
                row.EsActivo = false;
                row.FechaModificacion = today;
            }
            // No se muta targetUser.Administrador para preservar la bandera global de otros sistemas de SIGAFI
            await _context.SaveChangesAsync();

            var rolesAfter = await _context.UserRoles
                .Where(ur => ur.IdUsuario == targetUser.IdUsuario && (ur.EsActivo ?? true) && ur.Role != null && ur.Role.CodigoRol.ToLower().StartsWith(DosierRoles.RolePrefix))
                .Include(ur => ur.Role)
                .Select(ur => ur.Role.CodigoRol.ToLower())
                .Distinct()
                .ToListAsync();
            string afterJson = System.Text.Json.JsonSerializer.Serialize(new { RolesActivos = rolesAfter, RolRevocado = role.CodigoRol });

            await _auditService.LogActionAsync(targetUser.IdUsuario, "REVOCAR_ROL", $"Revocación del rol {role.Nombre}", "SEGURIDAD", beforeJson, afterJson);
        }

        return true;
    }


    public async Task<List<AuditLogDto>> GetRecentAuditLogsAsync()
    {
        return await _context.Set<DocAuditAdmin>().AsNoTracking()
            .Include(a => a.UserAdmin)
            .Include(a => a.UserAfectado)
            .OrderByDescending(a => a.Fecha)
            .Take(50)
            .Select(a => new AuditLogDto {
                IdAudit = a.IdAudit,
                AdminName = a.UserAdmin != null ? a.UserAdmin.Nombre ?? "" : "",
                TargetName = a.UserAfectado != null ? a.UserAfectado.Nombre ?? "" : "",
                Action = a.Accion,
                Details = a.Detalle,
                Date = a.Fecha
            })
            .ToListAsync();
    }

    public async Task<PagedResult<AuditLogDto>> GetAuditLogsPagedAsync(DateTime? from, DateTime? to, string? action, string? modulo, string? searchTerm, int page = 1, int pageSize = 20)
    {
        var query = _context.Set<DocAuditAdmin>().AsNoTracking()
            .Include(a => a.UserAdmin)
            .Include(a => a.UserAfectado)
            .AsQueryable();

        if (from.HasValue) query = query.Where(a => a.Fecha >= from.Value);
        if (to.HasValue) query = query.Where(a => a.Fecha <= to.Value);
        if (!string.IsNullOrEmpty(action)) query = query.Where(a => a.Accion == action);
        if (!string.IsNullOrEmpty(modulo)) query = query.Where(a => a.Modulo == modulo);
        if (!string.IsNullOrEmpty(searchTerm))
        {
            searchTerm = searchTerm.ToLower();
            query = query.Where(a => 
                (a.Detalle != null && a.Detalle.ToLower().Contains(searchTerm)) ||
                (a.UserAdmin != null && a.UserAdmin.Nombre != null && a.UserAdmin.Nombre.ToLower().Contains(searchTerm)) ||
                (a.UserAfectado != null && a.UserAfectado.Nombre != null && a.UserAfectado.Nombre.ToLower().Contains(searchTerm))
            );
        }

        var result = new PagedResult<AuditLogDto> {
            PageNumber = page,
            PageSize = pageSize,
            TotalCount = await query.CountAsync()
        };

        result.Items = await query
            .OrderByDescending(a => a.Fecha)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new AuditLogDto {
                IdAudit = a.IdAudit,
                AdminName = a.UserAdmin != null ? a.UserAdmin.Nombre ?? "" : "",
                TargetName = a.UserAfectado != null ? a.UserAfectado.Nombre ?? "" : "",
                Action = a.Accion,
                Modulo = a.Modulo,
                Details = a.Detalle,
                IpAddress = a.IpOrigen,
                UserAgent = a.UserAgent,
                ValuesBefore = a.ValoresAnteriores,
                ValuesAfter = a.ValoresNuevos,
                Date = a.Fecha
            })
            .ToListAsync();

        return result;
    }

    /// <summary>Primer valor no vacío que parezca correo electrónico.</summary>
    private static string ResolveContactEmail(params string?[] candidates)
    {
        foreach (var raw in candidates)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            var value = raw.Trim();
            if (value.Contains('@', StringComparison.Ordinal))
                return value;
        }
        return string.Empty;
    }

    public async Task<GobernanzaCurricularDto> GetGobernanzaCurricularAsync(string? idPeriodo = null)
    {
        var periodId = idPeriodo;
        if (string.IsNullOrEmpty(periodId))
        {
            periodId = await _periodoResolver.GetIdPeriodoActivoAsync();
        }

        var result = new GobernanzaCurricularDto
        {
            PeriodoActivo = periodId
        };

        // 1. Cargar Autoridades Curriculares Institucionales para el período
        List<dosier_domain.Curriculum.Entities.DocAutoridadCurricular> autoridades;
        if (_autoridadResolver != null)
        {
            autoridades = await _autoridadResolver.GetAutoridadesVigentesAsync(periodId);
        }
        else
        {
            var activas = await _context.DocAutoridadesCurriculares.AsNoTracking()
                .Where(a => a.EsActivo)
                .OrderByDescending(a => a.FechaDesignacion)
                .ThenByDescending(a => a.IdAutoridad)
                .ToListAsync();
            autoridades = AutoridadCurricularResolver.SeleccionarAutoridadesVigentes(activas, periodId, periodId);
        }

        var autoridadSigafiIds = autoridades.Select(a => a.IdSigafi.Trim()).Distinct().ToList();
        var profAutoridades = await _context.Profesores.AsNoTracking()
            .Where(p => autoridadSigafiIds.Contains(p.IdProfesor.Trim()))
            .Select(p => new { IdProfesor = p.IdProfesor.Trim(), p.EmailInstitucional, p.Email })
            .ToListAsync();

        var vicerrectorEntity = autoridades.FirstOrDefault(a => a.CargoCurricular == "VICERRECTOR");
        if (vicerrectorEntity != null)
        {
            var pInfo = profAutoridades.FirstOrDefault(p => p.IdProfesor == vicerrectorEntity.IdSigafi.Trim());
            result.Vicerrector = new AutoridadInstitucionalDto
            {
                IdAutoridad = vicerrectorEntity.IdAutoridad,
                IdSigafi = vicerrectorEntity.IdSigafi,
                NombreCompleto = vicerrectorEntity.NombreCompleto,
                CargoCurricular = vicerrectorEntity.CargoCurricular,
                Email = ResolveContactEmail(pInfo?.EmailInstitucional, pInfo?.Email),
                EsActivo = vicerrectorEntity.EsActivo
            };
        }

        var coordAcadEntity = autoridades.FirstOrDefault(a => a.CargoCurricular == "COORD_ACADEMICO");
        if (coordAcadEntity != null)
        {
            var pInfo = profAutoridades.FirstOrDefault(p => p.IdProfesor == coordAcadEntity.IdSigafi.Trim());
            result.CoordinadorAcademico = new AutoridadInstitucionalDto
            {
                IdAutoridad = coordAcadEntity.IdAutoridad,
                IdSigafi = coordAcadEntity.IdSigafi,
                NombreCompleto = coordAcadEntity.NombreCompleto,
                CargoCurricular = coordAcadEntity.CargoCurricular,
                Email = ResolveContactEmail(pInfo?.EmailInstitucional, pInfo?.Email),
                EsActivo = coordAcadEntity.EsActivo
            };
        }

        // 2. Cargar Carreras del Instituto
        var carreras = await _context.Carreras.AsNoTracking()
            .Where(c => c.EsInstituto == 1 && (c.Activa == true || c.Activa == null))
            .OrderBy(c => c.Carrera1)
            .ToListAsync();

        // 3. Cargar Asignaciones de Profesores a Carreras en el Periodo
        var profCarrerasQuery = _context.ProfesoresCarrerasPeriodos.AsNoTracking()
            .Where(pc => pc.EsActivo == 1 && pc.IdCarrera != null);
        if (!string.IsNullOrEmpty(periodId))
        {
            profCarrerasQuery = profCarrerasQuery.Where(pc => pc.IdPeriodo == periodId);
        }
        var profCarreras = await profCarrerasQuery
            .Select(pc => new { IdProfesor = pc.IdProfesor.Trim(), IdCarrera = pc.IdCarrera!.Value })
            .ToListAsync();

        var profesorIds = profCarreras.Select(pc => pc.IdProfesor).Distinct().ToList();

        // Profesores activos
        var profesores = await _context.Profesores.AsNoTracking()
            .Where(p => profesorIds.Contains(p.IdProfesor.Trim()) && p.Activo == 1)
            .Select(p => new
            {
                IdProfesor = p.IdProfesor.Trim(),
                NombreCompleto = $"{p.PrimerNombre} {p.SegundoNombre} {p.PrimerApellido} {p.SegundoApellido}".Replace("  ", " ").Trim(),
                p.EmailInstitucional,
                p.Email
            })
            .ToListAsync();

        // Horas docentes
        var docenciaSubcats = new[] { 1, 2, 3, 4, 5, 6 };
        var profActsQuery = _context.ProfesoresActividades.AsNoTracking()
            .Where(pa => profesorIds.Contains(pa.IdProfesor.Trim()) && docenciaSubcats.Contains(pa.IdSubcategoria));
        if (!string.IsNullOrEmpty(periodId))
        {
            profActsQuery = profActsQuery.Where(pa => pa.IdPeriodo == periodId);
        }
        var profActs = await profActsQuery
            .Select(pa => new { IdProfesor = pa.IdProfesor.Trim(), pa.HorasSemana })
            .ToListAsync();

        // Materias asignadas
        var profMatsQuery = _context.AsignacionesProfesores.AsNoTracking()
            .Where(ap => profesorIds.Contains(ap.IdProfesor.Trim()) && ap.Activo == 1);
        if (!string.IsNullOrEmpty(periodId))
        {
            profMatsQuery = profMatsQuery.Where(ap => ap.IdPeriodo == periodId);
        }
        var profMats = await profMatsQuery
            .Select(ap => new { IdProfesor = ap.IdProfesor.Trim(), ap.IdAsignatura })
            .ToListAsync();

        // Roles DOSIER de profesores
        var userRoles = await _context.UserRoles.AsNoTracking()
            .Where(ur => ur.User != null && profesorIds.Contains(ur.User.IdSigafi) && (ur.EsActivo ?? true) && ur.Role != null && (ur.Role.EsActivo ?? true))
            .Where(ur => ur.Role.CodigoRol.StartsWith("DOSIER_") || ur.Role.RoleModuleOperations.Any(rmo => (rmo.EsActivo ?? true) && rmo.ModuleOperation != null && (rmo.ModuleOperation.EsActivo ?? true) && rmo.ModuleOperation.Module != null && (rmo.ModuleOperation.Module.EsActivo ?? true) && rmo.ModuleOperation.Module.Sistema != null && rmo.ModuleOperation.Module.Sistema.Codigo == "DOSIER"))
            .Select(ur => new {
                IdSigafi = ur.User!.IdSigafi.Trim(),
                RoleNombre = ur.Role.Nombre,
                RoleCodigo = ur.Role.CodigoRol
            })
            .Distinct()
            .ToListAsync();

        // 4. Armar cada carrera
        foreach (var c in carreras)
        {
            var carreraDto = new CarreraGobernanzaDto
            {
                IdCarrera = c.IdCarrera,
                Carrera = c.Carrera1 ?? "Carrera Sin Nombre",
                AliasCarrera = c.AliasCarrera,
                Resolucion = c.CodigoCases
            };

            // Coordinador de esta carrera
            var coordEntity = autoridades.FirstOrDefault(a => a.CargoCurricular == "COORD_CARRERA" && a.IdCarrera == c.IdCarrera);
            if (coordEntity != null)
            {
                var pInfo = profAutoridades.FirstOrDefault(p => p.IdProfesor == coordEntity.IdSigafi.Trim());
                carreraDto.Coordinador = new AutoridadInstitucionalDto
                {
                    IdAutoridad = coordEntity.IdAutoridad,
                    IdSigafi = coordEntity.IdSigafi,
                    NombreCompleto = coordEntity.NombreCompleto,
                    CargoCurricular = coordEntity.CargoCurricular,
                    IdCarrera = coordEntity.IdCarrera,
                    CarreraNombre = c.Carrera1,
                    Email = ResolveContactEmail(pInfo?.EmailInstitucional, pInfo?.Email),
                    EsActivo = coordEntity.EsActivo
                };
            }

            // Docentes vinculados a esta carrera
            var docentesEnCarreraIds = profCarreras
                .Where(pc => pc.IdCarrera == c.IdCarrera)
                .Select(pc => pc.IdProfesor)
                .Distinct()
                .ToList();

            var docentesList = new List<DocenteCarreraResumenDto>();
            foreach (var pId in docentesEnCarreraIds)
            {
                var p = profesores.FirstOrDefault(prof => prof.IdProfesor == pId);
                if (p == null) continue;

                var horas = (decimal)profActs.Where(h => h.IdProfesor == pId).Sum(h => h.HorasSemana ?? 0);
                var numMaterias = profMats.Count(m => m.IdProfesor == pId);
                var roles = userRoles.Where(ur => ur.IdSigafi == pId).Select(ur => ur.RoleNombre).Distinct().ToList();
                var esCoord = coordEntity != null && coordEntity.IdSigafi.Trim() == pId;

                docentesList.Add(new DocenteCarreraResumenDto
                {
                    IdProfesor = pId,
                    NombreCompleto = p.NombreCompleto,
                    Email = ResolveContactEmail(p.EmailInstitucional, p.Email),
                    HorasDocente = horas,
                    MateriasAsignadas = numMaterias,
                    Roles = roles,
                    EsCoordinador = esCoord
                });
            }

            carreraDto.Docentes = docentesList.OrderByDescending(d => d.EsCoordinador).ThenBy(d => d.NombreCompleto).ToList();
            carreraDto.TotalDocentes = carreraDto.Docentes.Count;
            carreraDto.TotalMaterias = carreraDto.Docentes.Sum(d => d.MateriasAsignadas);

            result.Carreras.Add(carreraDto);
        }

        return result;
    }

}

