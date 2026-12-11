using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using dosier_domain.Identity.Entities;
using dosier_domain.Identity.Enums;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using dosier_application.Curriculum.Interfaces;
using dosier_application.Security;

namespace dosier_infrastructure.Security;

public class RbacService : IRbacService
{
    private readonly DosierContext _context;
    private readonly IAutoridadCurricularResolver? _autoridadResolver;
    private readonly string _superAdminCedula;
    private readonly string _masterAdminId;
    private static bool _rbacSeeded = false;

    public RbacService(
        DosierContext context,
        IConfiguration configuration,
        IAutoridadCurricularResolver? autoridadResolver = null)
    {
        _context = context;
        _autoridadResolver = autoridadResolver;
        _superAdminCedula = SanitizeBootstrapId(configuration["Security:SuperAdminCedula"]);
        _masterAdminId = SanitizeBootstrapId(configuration["Security:MasterAdminId"]);
    }

    private static string SanitizeBootstrapId(string? value)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase))
        {
            return string.Empty;
        }
        return trimmed;
    }

    public async Task SeedRbacStructureAsync()
    {
        if (_rbacSeeded) return;

        // 1. Asegurar Sistema (convención SIGAFI en minúsculas: 'dosier')
        var system = await _context.Systems.FirstOrDefaultAsync(s => s.Codigo.ToLower() == DosierRoles.SystemCode);
        if (system == null)
        {
            system = new SystemEntity
            {
                Codigo = DosierRoles.SystemCode,
                Detalle = "Gestión Curricular y Acreditación ISTPET"
            };
            _context.Systems.Add(system);
            await _context.SaveChangesAsync();
        }

        // 2. Extraer todos los Módulos y Operaciones definidos en el Enum de Permisos
        var permissions = typeof(dosier_domain.Identity.Enums.Permissions)
            .GetFields(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.FlattenHierarchy)
            .Where(f => f.IsLiteral && !f.IsInitOnly)
            .Select(f => f.GetValue(null)?.ToString() ?? "")
            .Where(p => p.Contains(":"))
            .Select(p => {
                var parts = p.Split(':');
                return new { Modulo = parts[0], Operacion = parts[1] };
            })
            .Distinct()
            .ToList();

        if (!permissions.Any())
        {
            _rbacSeeded = true;
            return;
        }

        // 3. Traer todos los módulos, operaciones y relaciones de DOSIER a memoria en una sola tanda
        var existingModulesList = await _context.Modules
            .Where(m => m.IdSistema == system.IdSistema)
            .ToListAsync();
        var existingModules = existingModulesList
            .GroupBy(m => m.Nombre, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var existingOperationsList = await _context.Operations
            .ToListAsync();
        var existingOperations = existingOperationsList
            .GroupBy(o => o.NombreOperacion, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var existingRelations = await _context.ModuleOperations
            .Where(mo => mo.Module.IdSistema == system.IdSistema)
            .Select(mo => new { mo.IdModulos, mo.IdOperaciones })
            .ToListAsync();

        var relationSet = new HashSet<(int, int)>(
            existingRelations.Select(r => (r.IdModulos, r.IdOperaciones))
        );

        bool changesMade = false;

        foreach (var p in permissions)
        {
            // Asegurar Módulo en memoria / DB
            if (!existingModules.TryGetValue(p.Modulo, out var module))
            {
                module = new IdentityModule { Nombre = p.Modulo, IdSistema = system.IdSistema, EsActivo = true };
                _context.Modules.Add(module);
                changesMade = true;
                // Guardamos cambios temporalmente para obtener el ID generado por la base de datos
                await _context.SaveChangesAsync();
                existingModules[p.Modulo] = module;
            }

            // Asegurar Operación en memoria / DB
            if (!existingOperations.TryGetValue(p.Operacion, out var operation))
            {
                operation = new IdentityOperation { NombreOperacion = p.Operacion };
                _context.Operations.Add(operation);
                changesMade = true;
                await _context.SaveChangesAsync();
                existingOperations[p.Operacion] = operation;
            }

            // Asegurar Relación Módulo-Operación
            var relKey = (module.IdModulos, operation.IdOperaciones);
            if (!relationSet.Contains(relKey))
            {
                _context.ModuleOperations.Add(new ModuleOperation
                {
                    IdModulos = module.IdModulos,
                    IdOperaciones = operation.IdOperaciones,
                    EsActivo = true,
                    FechaCreacion = DateOnly.FromDateTime(DateTime.Now)
                });
                changesMade = true;
                relationSet.Add(relKey);
            }
        }

        if (changesMade)
        {
            await _context.SaveChangesAsync();
        }

        // 4. Asegurar que los roles oficiales de DOSIER existan formalmente en rbac_rol (en minúsculas como el resto de SIGAFI)
        var officialRoles = new[]
        {
            (DosierRoles.Admin, DosierRoles.GetDisplayName(DosierRoles.Admin)),
            (DosierRoles.Docente, DosierRoles.GetDisplayName(DosierRoles.Docente)),
            (DosierRoles.CoordCarrera, DosierRoles.GetDisplayName(DosierRoles.CoordCarrera)),
            (DosierRoles.CoordAcad, DosierRoles.GetDisplayName(DosierRoles.CoordAcad)),
            (DosierRoles.Vicerrector, DosierRoles.GetDisplayName(DosierRoles.Vicerrector))
        };

        foreach (var (code, name) in officialRoles)
        {
            var role = await _context.Roles.FirstOrDefaultAsync(r => r.CodigoRol.ToLower() == code);
            if (role == null)
            {
                role = new Role
                {
                    CodigoRol = code,
                    Nombre = name,
                    EsActivo = true
                };
                _context.Roles.Add(role);
                await _context.SaveChangesAsync();
                await AssignDefaultPermissionsToRoleAsync(role);
            }
            else
            {
                var hasAnyDosierPermission = await _context.RoleModuleOperations
                    .AnyAsync(rmo => rmo.IdRol == role.IdRol
                        && (rmo.EsActivo ?? true)
                        && rmo.ModuleOperation.Module.IdSistema == system.IdSistema);

                if (!hasAnyDosierPermission)
                {
                    await AssignDefaultPermissionsToRoleAsync(role);
                }
            }
        }

        // 5. Semilla base de autoridades si doc_autoridades_curriculares está vacía
        try
        {
            if (!await _context.DocAutoridadesCurriculares.AnyAsync())
            {
                _context.DocAutoridadesCurriculares.AddRange(new[]
                {
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1802707511",
                        NombreCompleto = "FREDDY PATRICIO BAÑO NARANJO",
                        CargoCurricular = "VICERRECTOR",
                        IdCarrera = null,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1003987763",
                        NombreCompleto = "ELVA DAYANA TAPIA VELASQUEZ",
                        CargoCurricular = "COORD_ACADEMICO",
                        IdCarrera = null,
                        EsActivo = false,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1720004793",
                        NombreCompleto = "CHRISTIAN GIOVANNY CASTRO HERRERA",
                        CargoCurricular = "COORD_ACADEMICO",
                        IdCarrera = null,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1720000004",
                        NombreCompleto = "DAVID ALEJANDRO GUAMAN PEREZ",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 1,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1721465431",
                        NombreCompleto = "WILMER PATRICIO TOAPANTA TOCTAGUANO",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 7,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1709890626",
                        NombreCompleto = "WILFRIDO AMILCAR TRUJILLO QUINTO",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 9,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1717774861",
                        NombreCompleto = "RAMIRO ALEXANDER CAMACHO CEVALLOS",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 10,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1726546763",
                        NombreCompleto = "DANIELA ESTEFANIA GUILLEN ARAUZ",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 12,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1716750268",
                        NombreCompleto = "ANDREA FABIOLA ACOSTA BELTRAN",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 13,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1720114600",
                        NombreCompleto = "JULIO ESTEBAN ROBALINO COLCHA",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 14,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1719322149",
                        NombreCompleto = "DIANA MAGALY SALDAÑA OBANDO",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 15,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "0503640997",
                        NombreCompleto = "CARMEN NASHALI GALARZA VASQUEZ",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 16,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1722380969",
                        NombreCompleto = "CHRISTIAN ALEXANDER FLORES ALVEAR",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 17,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1717591307",
                        NombreCompleto = "OLGA MERIDA ALVEAR PRADO",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 18,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "1723151781",
                        NombreCompleto = "DANIEL ISMAEL DURAN CALDERON",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 19,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "0802362574",
                        NombreCompleto = "CRISTHIAN ALEX VALENCIA ASTUDILLO",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 20,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    },
                    new dosier_domain.Curriculum.Entities.DocAutoridadCurricular
                    {
                        IdSigafi = "0604114280",
                        NombreCompleto = "EDISON ALBERTO AGREDA CUENCA",
                        CargoCurricular = "COORD_CARRERA",
                        IdCarrera = 21,
                        EsActivo = true,
                        FechaDesignacion = new DateOnly(2024, 1, 1)
                    }
                });
                await _context.SaveChangesAsync();
            }
        }        catch
        {
            // Ignorar de forma resiliente si la tabla aún no ha sido provisionada por los scripts iniciales
        }

        _rbacSeeded = true;
    }

    public async Task SynchronizeUserRolesAsync(User user)
    {
        // Cargar TODAS las asignaciones del usuario (activas e inactivas) para reactivar sin crear duplicados
        var allUserRoles = await _context.UserRoles
            .Include(ur => ur.Role)
            .Where(ur => ur.IdUsuario == user.IdUsuario)
            .ToListAsync();

        var requiredRoleCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // Reglas de negocio para roles automáticos de DOSIER (RBAC aislado por sistema; nunca se muta usuarios.administrador de SIGAFI)
        var isDesignatedAdmin = (!string.IsNullOrEmpty(_superAdminCedula) && user.IdSigafi == _superAdminCedula) ||
                                (!string.IsNullOrEmpty(_masterAdminId) && user.IdSigafi == _masterAdminId);

        if (isDesignatedAdmin)
        {
            requiredRoleCodes.Add(DosierRoles.Admin);
        }

        if (user.TablaSigafi == "profesor")
        {
            requiredRoleCodes.Add(DosierRoles.Docente);
        }

        // Designaciones Curriculares Institucionales (doc_autoridades_curriculares) para el período activo
        var deactivatedAuthorityRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrEmpty(user.IdSigafi))
        {
            static string? MapCargoToRoleCode(string cargo) => cargo switch
            {
                "VICERRECTOR" => DosierRoles.Vicerrector,
                "COORD_ACADEMICO" or "COORD_ACAD" => DosierRoles.CoordAcad,
                "COORD_CARRERA" => DosierRoles.CoordCarrera,
                _ => null
            };

            try
            {
                var sigafiTrim = user.IdSigafi.Trim();
                var vigentesPeriodoActivo = _autoridadResolver != null
                    ? await _autoridadResolver.GetAutoridadesVigentesAsync()
                    : AutoridadCurricularResolver.SeleccionarAutoridadesVigentes(
                        await _context.DocAutoridadesCurriculares.AsNoTracking()
                            .Where(a => a.EsActivo)
                            .OrderByDescending(a => a.FechaDesignacion)
                            .ThenByDescending(a => a.IdAutoridad)
                            .ToListAsync(),
                        null,
                        null);

                foreach (var aut in vigentesPeriodoActivo.Where(a => string.Equals(a.IdSigafi?.Trim(), sigafiTrim, StringComparison.OrdinalIgnoreCase)))
                {
                    var roleCode = MapCargoToRoleCode(aut.CargoCurricular);
                    if (roleCode != null)
                    {
                        requiredRoleCodes.Add(roleCode);
                    }
                }

                // Cualquier cargo de autoridad registrado históricamente (inactivo o de otro período)
                // que ya NO esté vigente en el período activo debe revocarse del RBAC actual.
                var cargosRegistradosUsuario = await _context.DocAutoridadesCurriculares
                    .AsNoTracking()
                    .Where(a => a.IdSigafi == user.IdSigafi || a.IdSigafi == sigafiTrim)
                    .Select(a => a.CargoCurricular)
                    .Distinct()
                    .ToListAsync();

                foreach (var cargo in cargosRegistradosUsuario)
                {
                    var roleCode = MapCargoToRoleCode(cargo);
                    if (roleCode != null && !requiredRoleCodes.Contains(roleCode))
                    {
                        deactivatedAuthorityRoles.Add(roleCode);
                    }
                }
            }
            catch
            {
                // Tolerante ante tablas no migradas en tests aislados
            }
        }

        var today = DateOnly.FromDateTime(DateTime.Now);
        bool hasChanges = false;

        // Desactivar roles de autoridad curricular cuya designación fue dada de baja en doc_autoridades_curriculares
        foreach (var inactiveRoleCode in deactivatedAuthorityRoles)
        {
            var activeMatches = allUserRoles
                .Where(ur => ur.Role != null
                    && ur.Role.CodigoRol.Equals(inactiveRoleCode, StringComparison.OrdinalIgnoreCase)
                    && (ur.EsActivo ?? true))
                .ToList();

            foreach (var match in activeMatches)
            {
                match.EsActivo = false;
                match.FechaModificacion = today;
                hasChanges = true;
            }
        }

        // Asegurar roles requeridos reactivando filas existentes o insertando solo si no existe ninguna
        foreach (var requiredRoleCode in requiredRoleCodes)
        {
            var matchingAssignments = allUserRoles
                .Where(ur => ur.Role != null && ur.Role.CodigoRol.Equals(requiredRoleCode, StringComparison.OrdinalIgnoreCase))
                .ToList();

            if (matchingAssignments.Any(ur => ur.EsActivo ?? true))
            {
                continue;
            }

            if (matchingAssignments.Count > 0)
            {
                var toReactivate = matchingAssignments.First();
                toReactivate.EsActivo = true;
                toReactivate.FechaModificacion = today;
                hasChanges = true;
                continue;
            }

            var normalizedRequired = DosierRoles.Normalize(requiredRoleCode);
            var role = await _context.Roles.FirstOrDefaultAsync(r => r.CodigoRol.ToLower() == normalizedRequired);
            if (role == null)
            {
                role = new Role
                {
                    CodigoRol = normalizedRequired,
                    Nombre = DosierRoles.GetDisplayName(normalizedRequired),
                    EsActivo = true
                };
                _context.Roles.Add(role);
                await _context.SaveChangesAsync();

                // Asignar permisos por defecto al nuevo rol (aislamiento de sistema DOSIER)
                await AssignDefaultPermissionsToRoleAsync(role);
            }

            var newUserRole = new UserRole
            {
                IdUsuario = user.IdUsuario,
                IdRol = role.IdRol,
                EsActivo = true,
                FechaCreacion = today
            };
            _context.UserRoles.Add(newUserRole);
            allUserRoles.Add(newUserRole);
            hasChanges = true;
        }

        if (hasChanges)
        {
            await _context.SaveChangesAsync();
        }
    }

    public async Task AssignDefaultPermissionsToRoleAsync(Role role)
    {
        var dosierSistemaId = await _context.Systems
            .Where(s => s.Codigo.ToLower() == DosierRoles.SystemCode)
            .Select(s => s.IdSistema)
            .FirstOrDefaultAsync();

        if (dosierSistemaId <= 0) return;

        var dosierOps = await _context.ModuleOperations
            .Include(mo => mo.Module)
            .Include(mo => mo.Operation)
            .Where(mo => mo.Module.IdSistema == dosierSistemaId && (mo.EsActivo ?? true) && (mo.Module.EsActivo ?? true))
            .ToListAsync();

        var existingRoleOpIds = (await _context.RoleModuleOperations
            .Where(rmo => rmo.IdRol == role.IdRol)
            .Select(rmo => rmo.IdModulosOperaciones)
            .ToListAsync())
            .ToHashSet();

        bool addedAny = false;
        var today = DateOnly.FromDateTime(DateTime.Now);
        var normalizedRoleCode = DosierRoles.Normalize(role.CodigoRol);

        foreach (var op in dosierOps)
        {
            if (existingRoleOpIds.Contains(op.IdModulosOperaciones)) continue;

            bool shouldAssign = false;
            var perm = $"{op.Module.Nombre}:{op.Operation.NombreOperacion}".ToLowerInvariant();

            if (normalizedRoleCode == DosierRoles.Admin)
            {
                shouldAssign = true;
            }
            else if (normalizedRoleCode == DosierRoles.Docente)
            {
                if (perm == Permissions.PeaVer || perm == Permissions.PeaCrear || perm == Permissions.PeaEditar || perm == Permissions.PeaCowork || perm == Permissions.PeaSubsanar || perm == Permissions.PeaExportarPdf) shouldAssign = true;
                if (perm == Permissions.GobernanzaVer) shouldAssign = true;
                if (perm == Permissions.ConfiguracionVer) shouldAssign = true;
            }
            else if (normalizedRoleCode == DosierRoles.CoordCarrera)
            {
                if (perm == Permissions.PeaVer || perm == Permissions.PeaObservar || perm == Permissions.PeaAvalCarrera || perm == Permissions.PeaExportarPdf) shouldAssign = true;
                if (perm == Permissions.GobernanzaVer || perm == Permissions.GobernanzaGestionar) shouldAssign = true;
                if (perm == Permissions.AuditoriaReportes) shouldAssign = true;
                if (perm == Permissions.ConfiguracionVer) shouldAssign = true;
            }
            else if (normalizedRoleCode == DosierRoles.CoordAcad)
            {
                if (perm == Permissions.PeaVer || perm == Permissions.PeaObservar || perm == Permissions.PeaAvalAcademico || perm == Permissions.PeaExportarPdf) shouldAssign = true;
                if (perm == Permissions.GobernanzaVer || perm == Permissions.GobernanzaGestionar) shouldAssign = true;
                if (perm == Permissions.AuditoriaVer || perm == Permissions.AuditoriaReportes) shouldAssign = true;
                if (perm == Permissions.ConfiguracionVer) shouldAssign = true;
            }
            else if (normalizedRoleCode == DosierRoles.Vicerrector)
            {
                if (perm == Permissions.PeaVer || perm == Permissions.PeaObservar || perm == Permissions.PeaAprobar || perm == Permissions.PeaExportarPdf) shouldAssign = true;
                if (perm == Permissions.GobernanzaVer || perm == Permissions.GobernanzaGestionar) shouldAssign = true;
                if (perm == Permissions.AuditoriaVer || perm == Permissions.AuditoriaReportes) shouldAssign = true;
                if (perm == Permissions.ConfiguracionVer || perm == Permissions.ConfiguracionEditar) shouldAssign = true;
            }

            if (shouldAssign)
            {
                _context.RoleModuleOperations.Add(new RoleModuleOperation
                {
                    IdRol = role.IdRol,
                    IdModulosOperaciones = op.IdModulosOperaciones,
                    EsActivo = true,
                    FechaAsignacion = today
                });
                existingRoleOpIds.Add(op.IdModulosOperaciones);
                addedAny = true;
            }
        }

        if (addedAny)
        {
            await _context.SaveChangesAsync();
        }
    }
}
