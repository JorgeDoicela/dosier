namespace dosier_domain.Identity.Enums;

public static class Permissions
{
    // Módulo de Elaboración y Gestión del PEA
    public const string PeaVer = "pea:ver";
    public const string PeaCrear = "pea:crear";
    public const string PeaEditar = "pea:editar";
    public const string PeaCowork = "pea:cowork";
    public const string PeaObservar = "pea:observar";
    public const string PeaSubsanar = "pea:subsanar";
    public const string PeaAvalCarrera = "pea:avalar_carrera";
    public const string PeaAvalAcademico = "pea:avalar_academico";
    public const string PeaAprobar = "pea:aprobar";
    public const string PeaExportarPdf = "pea:exportar_pdf";

    // Módulo de Gobernanza y Antecedentes Curriculares
    public const string GobernanzaVer = "gobernanza_curricular:ver";
    public const string GobernanzaGestionar = "gobernanza_curricular:gestionar";

    // Módulo de Auditoría y Acreditación CACES
    public const string AuditoriaVer = "auditoria_caces:ver-auditoria";
    public const string AuditoriaReportes = "auditoria_caces:reportes";

    // Módulo de Configuración del Sistema
    public const string ConfiguracionVer = "configuracion:ver";
    public const string ConfiguracionEditar = "configuracion:editar";
}
