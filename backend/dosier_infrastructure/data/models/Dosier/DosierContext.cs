using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using dosier_domain.Common.MultiSystem;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.Interceptors;
using dosier_infrastructure.data.models.Cowork;

namespace dosier_infrastructure.data.models;

/// <summary>
/// Contexto principal del sistema DOSIER (Gestión Curricular y PEA del ISTPET).
/// 
/// TABLAS PROPIAS (doc_):      Tablas creadas para DOSIER
/// TABLAS DE SIGAFI (lecturas): Frontera académica institucional (solo lectura)
/// </summary>
public partial class DosierContext : DbContext
{
    public DosierContext() { }

    public DosierContext(DbContextOptions<DosierContext> options) : base(options) { }

    // ============================================================
    // TABLAS PROPIAS DOSIER (doc_) - Core Schema Curricular
    // ============================================================
    public virtual DbSet<DocDocumentoSeccionMetadata> DocDocumentosSeccionesMetadata { get; set; }
    public virtual DbSet<DocCollaborationComment> DocCollaborationComments { get; set; }

    // --- Sistema y Seguridad ---
    public virtual DbSet<DocNotificacion>       DocNotificaciones      { get; set; }
    public virtual DbSet<DocEmailTemplate>     DocEmailTemplates      { get; set; }
    public virtual DbSet<DocEmailGrupo>        DocEmailGrupos         { get; set; }
    public virtual DbSet<DocEmailHistorial>    DocEmailHistorials     { get; set; }
    public virtual DbSet<DocUsuarioMetadata>    DocUsuariosMetadata    { get; set; }
    public virtual DbSet<DocLopdpAuditoriaDatos> DocLopdpAuditoriaDatos  { get; set; }
    public virtual DbSet<DocAuditAdmin>       DocAuditAdmin          { get; set; }
    public virtual DbSet<DocPasswordRecoveryToken> DocPasswordRecoveryTokens { get; set; }
    public virtual DbSet<DocConfigGeneral>    DocConfigsGenerales    { get; set; }
    public virtual DbSet<DocFeedbackReporte>  DocFeedbackReportes    { get; set; }

    // --- Módulo Calendario ---
    public virtual DbSet<DocCalendarioEventoNormativo>  DocCalendarioEventosNormativos  { get; set; }
    public virtual DbSet<DocCalendarioAlertaEnviada>    DocCalendarioAlertasEnviadas    { get; set; }

    // --- DOSIER Document Engine (Persistence & Audit) ---
    public virtual DbSet<Dosier.Domain.Common.Documents.DocumentTemplate> DocumentTemplates { get; set; }
    public virtual DbSet<Dosier.Domain.Common.Documents.DocDocumentTemplateVersion> DocDocumentTemplateVersions { get; set; }
    public virtual DbSet<Dosier.Domain.Common.Documents.DocumentInstance> DocumentInstances { get; set; }
    public virtual DbSet<Dosier.Domain.Common.Documents.DocDocumentoObservacion> DocDocumentoObservaciones { get; set; }
    public virtual DbSet<Dosier.Domain.Common.Documents.DocDocumentoTrazabilidad> DocDocumentoTrazabilidades { get; set; }
    public virtual DbSet<Dosier.Domain.Common.Documents.DocDocumentoRelacion> DocDocumentoRelaciones { get; set; }
    public virtual DbSet<Dosier.Domain.Common.Documents.DocDocumentoColaborador> DocDocumentoColaboradores { get; set; }
    public virtual DbSet<Dosier.Domain.Common.Documents.DocumentAuditEntry> DocumentAuditEntries { get; set; }

    // --- DOSIER Firma (Módulo de Firma Digital Institucional) ---
    public virtual DbSet<DocDocumentoFirma>       DocDocumentoFirmas       { get; set; }
    public virtual DbSet<DocUserSignaturePerfil>  DocUserSignaturePerfiles { get; set; }
    public virtual DbSet<CargoInstituto>          CargosInstituto          { get; set; }

    // --- DOSIER CoWork (Persistencia Colaborativa) ---
    public virtual DbSet<DocCoworkDocumento> DocCoworkDocumentos { get; set; }
    public virtual DbSet<DocCoworkUpdate>    DocCoworkUpdates    { get; set; }
    public virtual DbSet<DocCoworkSesion>    DocCoworkSesiones   { get; set; }

    // --- DOSIER Gobernanza Curricular y Antecedentes Institucionales ---
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocNormativa> DocNormativas { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocNormativaArticulo> DocNormativaArticulos { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocModeloEducativo> DocModelosEducativos { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocPerfilEgreso> DocPerfilesEgreso { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocPerfilEgresoResultado> DocPerfilEgresoResultados { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocExpedienteCurricular> DocExpedientesCurriculares { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocAutoridadCurricular> DocAutoridadesCurriculares { get; set; }

    // --- DOSIER Curricular (Los 4 Documentos Oficiales ISTPET) ---
    // 1. PEA (Programa de Estudio de la Asignatura; contenido estructurado consolidado en doc_pea.contenidoEstructuradoJson)
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocPea>                  DocPeas                   { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocPeaObservacion>       DocPeaObservaciones       { get; set; }
    public virtual DbSet<dosier_domain.Curriculum.Entities.DocPeaTrazabilidad>      DocPeaTrazabilidades      { get; set; }

    // ============================================================
    // TABLAS DE SIGAFI (solo lectura recomendada)
    // Los investigadores, alumnos, periodos, horarios y carreras 
    // ya existen en SIGAFI. Aquí solo los consultamos, NO los creamos.
    // ============================================================

    // --- Actores ---
    public virtual DbSet<Profesore>    Profesores  { get; set; }   // profesores
    public virtual DbSet<Alumno>       Alumnos     { get; set; }   // alumnos

    // Core de Identidad Centralizado (SIGAFI Centralization)
    public virtual DbSet<User>                Users                 { get; set; }   // usuarios
    public virtual DbSet<Role>                Roles                 { get; set; }   // rol
    public virtual DbSet<UserRole>            UserRoles             { get; set; }   // usuario_rol
    public virtual DbSet<SystemEntity>        Systems               { get; set; }   // sistema
    public virtual DbSet<IdentityModule>      Modules               { get; set; }   // modulos
    public virtual DbSet<IdentityOperation>   Operations            { get; set; }   // operaciones
    public virtual DbSet<ModuleOperation>     ModuleOperations      { get; set; }   // modulos_operaciones
    public virtual DbSet<RoleModuleOperation> RoleModuleOperations  { get; set; }   // rol_modulo_operacion

    // --- Académico ---
    public virtual DbSet<Periodo>              Periodos           { get; set; }  // periodos
    public virtual DbSet<Carrera>              Carreras           { get; set; }  // carreras
    public virtual DbSet<ProfesoresCarrerasPeriodo> ProfesoresCarrerasPeriodos { get; set; } // profesores_carreras_periodos
    public virtual DbSet<AlumnosCarrera>            AlumnosCarreras           { get; set; } // alumnos_carreras
    public virtual DbSet<Departamento>         Departamentos      { get; set; }  // departamentos
    public virtual DbSet<Espacio>              Espacios           { get; set; }  // espacios (labs/aulas)
    public virtual DbSet<AsignacionesProfesore>AsignacionesProfesores { get; set; } // asignaciones_profesores (carga horaria)
    public virtual DbSet<HorarioDetalle>       HorariosDetalle    { get; set; }  // horario_detalle (día/hora física)
    public virtual DbSet<FechasHorario>        FechasHorarios     { get; set; }  // fechas_horario (fechas de calendario para horarios)
    public virtual DbSet<HorasClase>           HorasClase         { get; set; }  // horas_clases (franjas horarias)
    public virtual DbSet<Matricula>            Matriculas         { get; set; }  // matriculas
    public virtual DbSet<Curso>                Cursos             { get; set; }  // cursos
    public virtual DbSet<Asignatura>           Asignaturas        { get; set; }  // asignaturas
    public virtual DbSet<Malla>                Mallas             { get; set; }  // mallas
    public virtual DbSet<MallaPeriodo>         MallasPeriodos     { get; set; }  // mallas_periodos
    public virtual DbSet<DetalleMalla>         DetalleMallas      { get; set; }  // detallemallas
    public virtual DbSet<Prerequisito>         Prerequisitos      { get; set; }  // prerequisitos
    public virtual DbSet<TipoAsignatura>       TiposAsignatura    { get; set; }  // tipos_asignatura
    public virtual DbSet<Modalidad>            Modalidades        { get; set; }  // modalidades
    public virtual DbSet<ModalidadCarrera>     ModalidadesCarreras{ get; set; }  // modalidades_carreras
    public virtual DbSet<Seccion>              Secciones          { get; set; }  // secciones
    public virtual DbSet<Parcial>              Parciales          { get; set; }  // parciales
    public virtual DbSet<ParcialModalidadFecha>ParcialesModalidadesFechas { get; set; } // parciales_modalidades_fechas

    // --- Títulos y nivel académico (para reportes CACES) ---
    public virtual DbSet<TitulosProfesore>     TitulosProfesores  { get; set; }  // titulos_profesores
    public virtual DbSet<GradosAcademico>      GradosAcademicos   { get; set; }  // grados_academicos
    public virtual DbSet<NivelesAcademico>     NivelesAcademicos  { get; set; }  // niveles_academicos
    public virtual DbSet<Universidade>         Universidades       { get; set; } // universidades
    public virtual DbSet<Etnia>                Etnias             { get; set; }  // etnias (caces)
    public virtual DbSet<Discapacidade>        Discapacidades     { get; set; }  // discapacidades (caces)

    // --- Actividades y distributivo del docente ---
    public virtual DbSet<ProfesoresActividade>     ProfesoresActividades    { get; set; } // profesores_actividades
    public virtual DbSet<SubcategoriasActividade>  SubcategoriasActividades { get; set; } // subcategorias_actividades
    public virtual DbSet<Contrato>                 Contratos                { get; set; } // contratos
    public virtual DbSet<TiposContrato>            TiposContratos           { get; set; } // tipos_contratos
    public virtual DbSet<HorasAcademica>           HorasAcademicas          { get; set; } // horas_academicas (los límites permitidos)

    // --- Clasificación UNESCO (obligatorio SENESCYT) ---
    public virtual DbSet<CampoDetalladoUnesco>  CamposDetalladoUnesco { get; set; } // campo_detallado_unesco
    public virtual DbSet<CampoEspecificoUnesco> CamposEspecificoUnesco { get; set; }// campo_especifico_unesco
    public virtual DbSet<CampoAmplioUnesco>     CamposAmplioUnesco    { get; set; } // campo_amplio_unesco

    // --- Datos institucionales (para actas y certificados) ---
    public virtual DbSet<InstitucionesInstituto>InstitucionesInstitutos{ get; set; } // instituciones_instituto (RUC, dirección)
    public virtual DbSet<Parametro>             Parametros            { get; set; } // parametros (rector, firma, sello)
    // --- Protección de Datos Institucional SIGAFI (LOPDP) ---
    public virtual DbSet<PdCategoriaTerminoCondicion> PdCategoriasTerminosCondiciones { get; set; }
    public virtual DbSet<PdTerminoCondicion>          PdTerminosCondiciones          { get; set; }
    public virtual DbSet<PdAceptacionUsuario>         PdAceptacionesUsuarios         { get; set; }

    private static readonly SystemScopeSaveChangesInterceptor _systemScopeInterceptor =
        new(() => SistemaIds.Dosier);

    private static int CurrentSistemaId => SistemaIds.Dosier;

    public async Task<int> ResolveSystemIdFromDatabaseAsync(CancellationToken cancellationToken = default)
    {
        var conn = Database.GetDbConnection();
        var shouldClose = conn.State != System.Data.ConnectionState.Open;
        if (shouldClose) await conn.OpenAsync(cancellationToken);
        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT idSistema FROM rbac_sistema WHERE LOWER(codigo) = 'dosier' LIMIT 1";
            var scalar = await cmd.ExecuteScalarAsync(cancellationToken);
            if (scalar is not null && scalar != DBNull.Value)
            {
                var resolvedId = Convert.ToInt32(scalar);
                SistemaIds.ConfigureDosier(resolvedId);
            }
        }
        finally
        {
            if (shouldClose && conn.State == System.Data.ConnectionState.Open)
                await conn.CloseAsync();
        }
        return SistemaIds.Dosier;
    }

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        // La conexión se inyecta desde Program.cs vía AddDbContext<DosierContext>
        // No se configura aquí para evitar credenciales en el código fuente
        optionsBuilder.AddInterceptors(_systemScopeInterceptor);
        optionsBuilder.ConfigureWarnings(warnings => 
            warnings.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.CoreEventId.PossibleIncorrectRequiredNavigationWithQueryFilterInteractionWarning));
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<dosier_domain.Curriculum.Entities.DocPea>().HasQueryFilter(p => p.Activo);

        // Modularización de Fluent API mediante clases parciales
        OnModelCreatingSigafi(modelBuilder);
        OnModelCreatingIdentity(modelBuilder);
        OnModelCreatingDosier(modelBuilder);

        OnModelCreatingPartial(modelBuilder);

        // Filtro global automático por id_sistema (parametrizado dinámicamente) para entidades compartidas (doc_*)
        ApplySystemScopeQueryFilters(modelBuilder);
    }

    private static void ApplySystemScopeQueryFilters(ModelBuilder modelBuilder)
    {
        var currentSistemaProp = typeof(DosierContext).GetProperty(
            nameof(CurrentSistemaId),
            System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!;
        var currentSistemaExpr = Expression.Property(null, currentSistemaProp);
        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            if (entityType.BaseType is null && typeof(ISystemScopedEntity).IsAssignableFrom(entityType.ClrType))
            {
                var parameter = Expression.Parameter(entityType.ClrType, "e");
                var property = Expression.Property(parameter, nameof(ISystemScopedEntity.IdSistema));
                var body = Expression.Equal(property, currentSistemaExpr);
                var lambda = Expression.Lambda(body, parameter);
                modelBuilder.Entity(entityType.ClrType).HasQueryFilter(lambda);
            }
        }
    }

    partial void OnModelCreatingSigafi(ModelBuilder modelBuilder);
    partial void OnModelCreatingIdentity(ModelBuilder modelBuilder);
    partial void OnModelCreatingDosier(ModelBuilder modelBuilder);
    partial void OnModelCreatingPartial(ModelBuilder modelBuilder);
}

