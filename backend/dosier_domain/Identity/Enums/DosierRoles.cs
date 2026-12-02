namespace dosier_domain.Identity.Enums;

/// <summary>
/// Catálogo canónico de identificadores del subsistema RBAC de DOSIER en SIGAFI (sigafi_es).
/// Sigue la convención institucional en minúsculas snake_case adoptada por los sistemas
/// oficiales del ISTPET (grecuh, bien, gacad, gadmi, bita).
/// </summary>
public static class DosierRoles
{
    public const string SystemCode = "dosier";
    public const string RolePrefix = "dosier_";

    public const string Admin = "dosier_admin";
    public const string Docente = "dosier_docente";
    public const string CoordCarrera = "dosier_coord_carrera";
    public const string CoordAcad = "dosier_coord_acad";
    public const string Vicerrector = "dosier_vicerrector";

    // Combinaciones reutilizables para atributos [Authorize(Roles = ...)]
    public const string AllRoles = $"{Admin},{Docente},{CoordCarrera},{CoordAcad},{Vicerrector}";
    public const string AdminAndAcademicAuthorities = $"{Admin},{CoordAcad},{Vicerrector}";
    public const string AdminAndAllAuthorities = $"{Admin},{CoordCarrera},{CoordAcad},{Vicerrector}";
    public const string Reviewers = $"{CoordCarrera},{CoordAcad},{Vicerrector}";

    public static string Normalize(string? roleCode)
        => string.IsNullOrWhiteSpace(roleCode) ? string.Empty : roleCode.Trim().ToLowerInvariant();

    public static bool IsDosierRoleCode(string? roleCode)
        => !string.IsNullOrWhiteSpace(roleCode)
           && roleCode.Trim().StartsWith(RolePrefix, StringComparison.OrdinalIgnoreCase);

    public static string GetDisplayName(string roleCode) => Normalize(roleCode) switch
    {
        Admin => "Administrador DOSIER",
        Docente => "Docente DOSIER",
        CoordCarrera => "Coordinador de Carrera DOSIER",
        CoordAcad => "Coordinación Académica DOSIER",
        Vicerrector => "Vicerrectorado Académico DOSIER",
        _ => roleCode
    };

    public static int GetHierarchyOrder(string? roleCode) => Normalize(roleCode) switch
    {
        Admin => 1,
        Vicerrector => 2,
        CoordAcad => 3,
        CoordCarrera => 4,
        Docente => 5,
        _ => 99
    };
}
