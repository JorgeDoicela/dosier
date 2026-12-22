using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Xunit;
using Moq;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using dosier_application.Academico;
using dosier_application.Security;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.Security;
using dosier_infrastructure.data.models;

namespace dosier_tests.Security;

public class SigafiRbacIsolationTests
{
    private static DosierContext CreateInMemoryContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new DosierContext(options);
    }

    private static IConfiguration CreateConfig(string superAdmin = "1725555377", string masterAdmin = "0302144159") =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Security:SuperAdminCedula"] = superAdmin,
                ["Security:MasterAdminId"] = masterAdmin
            })
            .Build();

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "SigafiRBAC")]
    public async Task SynchronizeUserRoles_NoDebeAlterarFlagGlobalAdministradorDeOtrosSistemasSigafi()
    {
        using var context = CreateInMemoryContext(nameof(SynchronizeUserRoles_NoDebeAlterarFlagGlobalAdministradorDeOtrosSistemasSigafi));

        var grecuhRole = new Role { IdRol = 1, Nombre = "Administrador GRECUH", CodigoRol = "grecuh_admin", EsActivo = true };
        var dosierDocRole = new Role { IdRol = 45, Nombre = "Docente", CodigoRol = "dosier_docente", EsActivo = true };
        context.Roles.AddRange(grecuhRole, dosierDocRole);

        var user = new User
        {
            IdUsuario = 1,
            IdSigafi = "1716750268",
            TablaSigafi = "profesor",
            Nombre = "Admin GRECUH y Docente DOSIER",
            Contrasenia = "hash",
            Activo = true,
            Administrador = true // Flag global usado por GRECUH en SIGAFI
        };
        context.Users.Add(user);
        context.UserRoles.Add(new UserRole { IdUsuario = 1, IdRol = 1, EsActivo = true });
        await context.SaveChangesAsync();

        var sut = new RbacService(context, CreateConfig());
        await sut.SynchronizeUserRolesAsync(user);

        var refreshed = await context.Users.FindAsync(1);
        Assert.NotNull(refreshed);
        // Debe preservar usuarios.administrador = true para no romper GRECUH
        Assert.True(refreshed!.Administrador);

        var activeRoleCodes = await context.UserRoles
            .Include(ur => ur.Role)
            .Where(ur => ur.IdUsuario == 1 && (ur.EsActivo ?? true))
            .Select(ur => ur.Role.CodigoRol)
            .ToListAsync();

        Assert.Contains("grecuh_admin", activeRoleCodes);
        Assert.Contains("dosier_docente", activeRoleCodes);
        Assert.DoesNotContain("dosier_admin", activeRoleCodes);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "SigafiRBAC")]
    public async Task SynchronizeUserRoles_DebeReactivarFilaInactivaSinCrearDuplicados()
    {
        using var context = CreateInMemoryContext(nameof(SynchronizeUserRoles_DebeReactivarFilaInactivaSinCrearDuplicados));

        var dosierDocRole = new Role { IdRol = 45, Nombre = "Docente", CodigoRol = "dosier_docente", EsActivo = true };
        context.Roles.Add(dosierDocRole);

        var user = new User
        {
            IdUsuario = 20,
            IdSigafi = "1719134759",
            TablaSigafi = "profesor",
            Nombre = "Docente Prueba",
            Contrasenia = "hash",
            Activo = true
        };
        context.Users.Add(user);
        context.UserRoles.Add(new UserRole
        {
            IdUsuario = 20,
            IdRol = 45,
            EsActivo = false,
            FechaCreacion = new DateOnly(2025, 1, 1)
        });
        await context.SaveChangesAsync();

        var sut = new RbacService(context, CreateConfig());
        await sut.SynchronizeUserRolesAsync(user);

        var rows = await context.UserRoles.Where(ur => ur.IdUsuario == 20 && ur.IdRol == 45).ToListAsync();
        Assert.Single(rows);
        Assert.True(rows[0].EsActivo);
        Assert.NotNull(rows[0].FechaModificacion);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "SigafiRBAC")]
    public async Task SynchronizeUserRoles_DebeDesactivarRolAutoridadCuandoDesignacionEstaInactiva()
    {
        using var context = CreateInMemoryContext(nameof(SynchronizeUserRoles_DebeDesactivarRolAutoridadCuandoDesignacionEstaInactiva));

        var coordAcadRole = new Role { IdRol = 47, Nombre = "Coordinación Académica DOSIER", CodigoRol = "dosier_coord_acad", EsActivo = true };
        var docRole = new Role { IdRol = 45, Nombre = "Docente", CodigoRol = "dosier_docente", EsActivo = true };
        context.Roles.AddRange(coordAcadRole, docRole);

        var user = new User
        {
            IdUsuario = 21,
            IdSigafi = "1003987763",
            TablaSigafi = "profesor",
            Nombre = "Ex Autoridad",
            Contrasenia = "hash",
            Activo = true
        };
        context.Users.Add(user);
        context.UserRoles.Add(new UserRole { IdUsuario = 21, IdRol = 47, EsActivo = true });
        context.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
        {
            IdSigafi = "1003987763",
            NombreCompleto = "Ex Autoridad",
            CargoCurricular = "COORD_ACADEMICO",
            EsActivo = false
        });
        await context.SaveChangesAsync();

        var sut = new RbacService(context, CreateConfig());
        await sut.SynchronizeUserRolesAsync(user);

        var coordAssignment = await context.UserRoles.FirstAsync(ur => ur.IdUsuario == 21 && ur.IdRol == 47);
        Assert.False(coordAssignment.EsActivo);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "SigafiRBAC")]
    public async Task AdminService_AssignYRevoke_AisladosADosierYSinColisionConNombreDocenteDeGacad()
    {
        using var context = CreateInMemoryContext(nameof(AdminService_AssignYRevoke_AisladosADosierYSinColisionConNombreDocenteDeGacad));

        var gacadDocente = new Role { IdRol = 25, Nombre = "Docente", CodigoRol = "docente", EsActivo = true };
        var grecuhAdmin = new Role { IdRol = 1, Nombre = "Administrador GRECUH", CodigoRol = "grecuh_admin", EsActivo = true };
        var dosierDocente = new Role { IdRol = 45, Nombre = "Docente", CodigoRol = "dosier_docente", EsActivo = true };
        var dosierAdmin = new Role { IdRol = 44, Nombre = "Administrador DOSIER", CodigoRol = "dosier_admin", EsActivo = true };
        context.Roles.AddRange(gacadDocente, grecuhAdmin, dosierDocente, dosierAdmin);

        var user = new User
        {
            IdUsuario = 50,
            IdSigafi = "1700000050",
            TablaSigafi = "profesor",
            Nombre = "Usuario Compartido",
            Contrasenia = "hash",
            Activo = true,
            Administrador = true
        };
        context.Users.Add(user);
        // Dos filas duplicadas históricas para dosier_admin
        context.UserRoles.AddRange(
            new UserRole { IdUsuario = 50, IdRol = 44, EsActivo = true },
            new UserRole { IdUsuario = 50, IdRol = 44, EsActivo = true },
            new UserRole { IdUsuario = 50, IdRol = 1, EsActivo = true }
        );
        await context.SaveChangesAsync();

        var auditMock = new Mock<IAuditService>();
        var periodoMock = new Mock<IPeriodoInstitucionalResolver>();
        var rbacMock = new Mock<IRbacService>();

        var sut = new AdminService(context, auditMock.Object, CreateConfig(), periodoMock.Object, rbacMock.Object);

        // 1. Prohibido asignar o revocar roles ajenos a DOSIER
        Assert.False(await sut.AssignRoleAsync("1700000050", "grecuh_admin"));
        Assert.False(await sut.RevokeRoleAsync("1700000050", "grecuh_admin"));

        // 2. Asignar "Docente" por nombre debe resolver dosier_docente (45), nunca docente de GACAD (25)
        Assert.True(await sut.AssignRoleAsync("1700000050", "Docente"));
        Assert.True(await context.UserRoles.AnyAsync(ur => ur.IdUsuario == 50 && ur.IdRol == 45 && ur.EsActivo == true));
        Assert.False(await context.UserRoles.AnyAsync(ur => ur.IdUsuario == 50 && ur.IdRol == 25));

        // 3. Revocar dosier_admin debe desactivar TODAS las filas duplicadas y NO mutar user.Administrador
        Assert.True(await sut.RevokeRoleAsync("1700000050", "dosier_admin"));
        Assert.False(await context.UserRoles.AnyAsync(ur => ur.IdUsuario == 50 && ur.IdRol == 44 && (ur.EsActivo ?? true)));
        var refreshedUser = await context.Users.FindAsync(50);
        Assert.True(refreshedUser!.Administrador);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "SigafiRBAC")]
    public async Task PermissionHandler_EvaluaSoloSistemaDosierYUsaNameIdentifier()
    {
        using var context = CreateInMemoryContext(nameof(PermissionHandler_EvaluaSoloSistemaDosierYUsaNameIdentifier));

        var sysDosier = new SystemEntity { IdSistema = 6, Codigo = "dosier", Detalle = "DOSIER" };
        var sysDiitra = new SystemEntity { IdSistema = 9, Codigo = "DIITRA", Detalle = "DIITRA" };
        context.Systems.AddRange(sysDosier, sysDiitra);

        var modDosier = new IdentityModule { IdModulos = 52, IdSistema = 6, Nombre = "configuracion", EsActivo = true };
        var modDiitra = new IdentityModule { IdModulos = 55, IdSistema = 9, Nombre = "CONFIGURACION", EsActivo = true };
        context.Modules.AddRange(modDosier, modDiitra);

        var opVer = new IdentityOperation { IdOperaciones = 1, NombreOperacion = "ver" };
        context.Operations.Add(opVer);

        var moDosier = new ModuleOperation { IdModulosOperaciones = 100, IdModulos = 52, IdOperaciones = 1, EsActivo = true };
        var moDiitra = new ModuleOperation { IdModulosOperaciones = 200, IdModulos = 55, IdOperaciones = 1, EsActivo = true };
        context.ModuleOperations.AddRange(moDosier, moDiitra);

        var roleDiitra = new Role { IdRol = 50, Nombre = "Admin DIITRA", CodigoRol = "DIITRA_ADMIN", EsActivo = true };
        var roleDosier = new Role { IdRol = 45, Nombre = "Docente", CodigoRol = "dosier_docente", EsActivo = true };
        context.Roles.AddRange(roleDiitra, roleDosier);

        context.RoleModuleOperations.AddRange(
            new RoleModuleOperation { IdRol = 50, IdModulosOperaciones = 200, EsActivo = true },
            new RoleModuleOperation { IdRol = 45, IdModulosOperaciones = 100, EsActivo = true }
        );

        var userOnlyDiitra = new User { IdUsuario = 101, IdSigafi = "1700000101", TablaSigafi = "profesor", Nombre = "Solo DIITRA", Contrasenia = "h", Activo = true };
        var userDosier = new User { IdUsuario = 102, IdSigafi = "1700000102", TablaSigafi = "profesor", Nombre = "Usuario DOSIER", Contrasenia = "h", Activo = true };
        context.Users.AddRange(userOnlyDiitra, userDosier);

        context.UserRoles.AddRange(
            new UserRole { IdUsuario = 101, IdRol = 50, EsActivo = true },
            new UserRole { IdUsuario = 102, IdRol = 45, EsActivo = true }
        );
        await context.SaveChangesAsync();

        var handler = new PermissionHandler(context);
        var requirement = new PermissionRequirement("configuracion:ver");

        // Usuario con configuracion:ver solo en DIITRA -> NO debe pasar en DOSIER
        var diitraPrincipal = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.Name, "Solo DIITRA"),
            new Claim(ClaimTypes.NameIdentifier, "1700000101"),
            new Claim("id_usuario", "101")
        }, "TestAuth"));
        var diitraCtx = new AuthorizationHandlerContext(new[] { requirement }, diitraPrincipal, null);
        await handler.HandleAsync(diitraCtx);
        Assert.False(diitraCtx.HasSucceeded);

        // Usuario con configuracion:ver en DOSIER (aunque ClaimTypes.Name sea su nombre completo) -> SÍ debe pasar
        var dosierPrincipal = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.Name, "Usuario DOSIER"),
            new Claim(ClaimTypes.NameIdentifier, "1700000102"),
            new Claim("id_usuario", "102")
        }, "TestAuth"));
        var dosierCtx = new AuthorizationHandlerContext(new[] { requirement }, dosierPrincipal, null);
        await handler.HandleAsync(dosierCtx);
        Assert.True(dosierCtx.HasSucceeded);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "SigafiRBAC")]
    public async Task SeedRbacStructure_UsaConvencionMinusculasDeSigafiYSinCedulasHardcodeadas()
    {
        using var context = CreateInMemoryContext(nameof(SeedRbacStructure_UsaConvencionMinusculasDeSigafiYSinCedulasHardcodeadas));

        // Configuración limpia de producción (sin SuperAdminCedula ni MasterAdminId)
        var prodConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Security:SuperAdminCedula"] = "",
                ["Security:MasterAdminId"] = ""
            })
            .Build();

        // Reiniciar el flag estático para probar el seeding completo de forma aislada
        var seededField = typeof(RbacService).GetField("_rbacSeeded", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic);
        seededField?.SetValue(null, false);

        var sut = new RbacService(context, prodConfig);
        await sut.SeedRbacStructureAsync();

        var system = await context.Systems.FirstOrDefaultAsync();
        Assert.NotNull(system);
        Assert.Equal("dosier", system!.Codigo);

        var roles = await context.Roles.Select(r => r.CodigoRol).ToListAsync();
        Assert.Contains("dosier_admin", roles);
        Assert.Contains("dosier_docente", roles);
        Assert.Contains("dosier_coord_carrera", roles);
        Assert.Contains("dosier_coord_acad", roles);
        Assert.Contains("dosier_vicerrector", roles);
        Assert.All(roles, code => Assert.Equal(code.ToLowerInvariant(), code));

        var modules = await context.Modules.Where(m => m.IdSistema == system.IdSistema).Select(m => m.Nombre).ToListAsync();
        Assert.Contains("pea", modules);
        Assert.Contains("gobernanza_curricular", modules);
        Assert.Contains("auditoria_caces", modules);
        Assert.Contains("configuracion", modules);
        Assert.All(modules, name => Assert.Equal(name.ToLowerInvariant(), name));

        var ops = await context.Operations.Select(o => o.NombreOperacion).ToListAsync();
        Assert.All(ops, op => Assert.Equal(op.ToLowerInvariant(), op));
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "SigafiRBAC")]
    public async Task SynchronizeUserRoles_ProfesorActivoConTablaSigafiAlumno_RecibeDosierDocenteSinMutarTablaSigafi()
    {
        using var context = CreateInMemoryContext(nameof(SynchronizeUserRoles_ProfesorActivoConTablaSigafiAlumno_RecibeDosierDocenteSinMutarTablaSigafi));

        var dosierDocRole = new Role { IdRol = 47, Nombre = "Docente DOSIER", CodigoRol = "dosier_docente", EsActivo = true };
        context.Roles.Add(dosierDocRole);

        // Caso real SIGAFI: docente activo en tabla 'profesores' cuya cuenta histórica en 'usuarios' conserva tablaSigafi = 'alumno'
        var user = new User
        {
            IdUsuario = 310,
            IdSigafi = "1720477031",
            TablaSigafi = "alumno",
            Nombre = "VALENCIA LLERENA, CARLOS ENRIQUE",
            Contrasenia = "hash",
            Activo = true,
            Administrador = false
        };
        context.Users.Add(user);
        context.Profesores.Add(new Profesore
        {
            IdProfesor = "1720477031",
            Nombres = "CARLOS ENRIQUE",
            Apellidos = "VALENCIA LLERENA",
            Activo = 1
        });
        await context.SaveChangesAsync();

        var sut = new RbacService(context, CreateConfig());
        await sut.SynchronizeUserRolesAsync(user);

        var refreshed = await context.Users.FindAsync(310);
        Assert.NotNull(refreshed);
        Assert.Equal("alumno", refreshed!.TablaSigafi);
        Assert.False(refreshed.Administrador);

        var activeRoleCodes = await context.UserRoles
            .Include(ur => ur.Role)
            .Where(ur => ur.IdUsuario == 310 && (ur.EsActivo ?? true))
            .Select(ur => ur.Role.CodigoRol)
            .ToListAsync();

        Assert.Contains("dosier_docente", activeRoleCodes);
        Assert.DoesNotContain("dosier_admin", activeRoleCodes);
    }
}
