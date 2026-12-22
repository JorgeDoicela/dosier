using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
using dosier_application.Curriculum.Interfaces;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace dosier_tests.Documents;

public class DocumentVerificationServiceTests
{
    private static readonly string[] RoleAdmin = ["dosier_admin"];
    private static readonly string[] RoleCoordCarrera = ["dosier_coord_carrera"];
    private static readonly string[] RoleDocente = ["dosier_docente"];
    private static readonly string[] RoleVicerrector = ["dosier_vicerrector"];
    private static readonly string[] RoleCoordAcad = ["dosier_coord_acad"];

    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"DocVerificationTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    private static DocumentVerificationService CreateSut(
        DosierContext db,
        Mock<IDocumentAuditRepository>? auditRepo = null,
        Mock<IDocumentTemplateRepository>? templateRepo = null,
        Mock<IAutoridadCurricularResolver>? autoridadResolver = null)
    {
        auditRepo ??= new Mock<IDocumentAuditRepository>();
        templateRepo ??= new Mock<IDocumentTemplateRepository>();
        return new DocumentVerificationService(
            db,
            auditRepo.Object,
            templateRepo.Object,
            NullLogger<DocumentVerificationService>.Instance,
            autoridadResolver?.Object);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task VerifyDocumentByCode_CodigoVacioOInexistente_RetornaNull()
    {
        await using var db = CreateContext();
        var sut = CreateSut(db);

        Assert.Null(await sut.VerifyDocumentByCodeAsync(""));
        Assert.Null(await sut.VerifyDocumentByCodeAsync("   "));
        Assert.Null(await sut.VerifyDocumentByCodeAsync("NO-EXISTE-999"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task VerifyDocumentByCode_PorAuditEntry_RetornaDetalleYFirmasDeduplicadas()
    {
        await using var db = CreateContext();
        var entityUuid = Guid.NewGuid().ToString();

        var audit = DocumentAuditEntry.Create(
            traceabilityCode: "DOS-2026-0001",
            templateCode: "PEA_OFICIAL",
            templateVersion: 2,
            category: DocumentCategory.PeaCurricular,
            generatedBy: "Docente Ejemplo",
            wasBlindMode: false,
            fileName: "PEA_Calculo.pdf",
            entityUuid: entityUuid,
            fileHash: "SHA256-AAA111");

        db.DocDocumentoFirmas.AddRange(
            new DocDocumentoFirma
            {
                IdFirma = 50001,
                DocumentoUuid = entityUuid,
                FirmaCode = "DFRM-001",
                FirmanteId = "1700000001",
                FirmanteRol = "DOCENTE",
                DocHash = "HASH-1",
                EsValida = true,
                FechaFirma = DateTime.UtcNow.AddHours(-2),
                FirmaMetadata = "{\"nombre\":\"Docente Ejemplo\"}"
            },
            new DocDocumentoFirma
            {
                IdFirma = 50002,
                DocumentoUuid = entityUuid,
                FirmaCode = "DFRM-001",
                FirmanteId = "1700000001",
                FirmanteRol = "DOCENTE",
                DocHash = "HASH-1",
                EsValida = true,
                FechaFirma = DateTime.UtcNow.AddHours(-1),
                FirmaMetadata = "invalid-json"
            },
            new DocDocumentoFirma
            {
                IdFirma = 50003,
                DocumentoUuid = entityUuid,
                FirmaCode = "DFRM-002",
                FirmanteId = "1700000002",
                FirmanteRol = "COORDINADOR",
                DocHash = "HASH-2",
                EsValida = false,
                RevocadaEn = DateTime.UtcNow,
                MotivoRevocacion = "Corrección de malla",
                FechaFirma = DateTime.UtcNow,
                FirmaMetadata = "{}"
            });
        await db.SaveChangesAsync();

        var auditRepo = new Mock<IDocumentAuditRepository>();
        auditRepo.Setup(r => r.FindByTraceabilityCodeAsync("DOS-2026-0001", It.IsAny<CancellationToken>()))
            .ReturnsAsync(audit);

        var tpl = DocumentTemplate.Create("PEA_OFICIAL", "1. Formato PEA Oficial", "<html/>", DocumentCategory.PeaCurricular);
        var templateRepo = new Mock<IDocumentTemplateRepository>();
        templateRepo.Setup(r => r.FindByCodeAsync("PEA_OFICIAL", It.IsAny<CancellationToken>()))
            .ReturnsAsync(tpl);

        var sut = CreateSut(db, auditRepo, templateRepo);
        var res = await sut.VerifyDocumentByCodeAsync("  DOS-2026-0001  ");

        Assert.NotNull(res);
        Assert.Equal("PEA_OFICIAL", res.TemplateCode);
        Assert.Equal("PEA Oficial", res.TemplateName);
        Assert.Equal("2", res.TemplateVersion);
        Assert.Equal("Docente Ejemplo", res.GeneratedBy);
        Assert.Equal("SHA256-AAA111", res.FileHash);
        Assert.Equal(2, res.Signatures.Count);
        Assert.Equal("Docente Ejemplo", res.Signatures[0].FirmanteNombre);
        Assert.False(res.Signatures[1].EsValida);
        Assert.Equal("Corrección de malla", res.Signatures[1].MotivoRevocacion);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task VerifyDocumentByCode_PorDocumentInstance_ConRecipientNameYFallbackTemplate()
    {
        await using var db = CreateContext();
        var inst = DocumentInstance.Create(
            templateCode: "PLAN_ANALITICO",
            templateVersion: 3,
            entityUuid: "exp-50001",
            createdBy: "USR-50001",
            dataSnapshotJson: "{\"RecipientName\":\"Estudiante Ejemplo\"}",
            title: "PLAN_ANALITICO");
        inst.Finalize("cert_50001.pdf", "HASH-CERT-50001", "CERT-2026-50001");
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var templateRepo = new Mock<IDocumentTemplateRepository>();
        templateRepo.Setup(r => r.FindByCodeAsync("PLAN_ANALITICO", It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Error simulado de repositorio"));

        var sut = CreateSut(db, templateRepo: templateRepo);
        var res = await sut.VerifyDocumentByCodeAsync("CERT-2026-50001");

        Assert.NotNull(res);
        Assert.Equal("PLAN_ANALITICO", res.TemplateCode);
        Assert.Equal("Documento Oficial DOSIER", res.TemplateName);
        Assert.Equal("Estudiante Ejemplo", res.GeneratedBy);
        Assert.Equal("HASH-CERT-50001", res.FileHash);
        Assert.Contains("CERT-2026-50001", res.FileName);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task VerifyDocumentByCode_PorDocumentInstance_SnapshotInvalidoYTituloPropio()
    {
        await using var db = CreateContext();
        var inst = DocumentInstance.Create(
            templateCode: "SEGUIMIENTO_TUTORIAS",
            templateVersion: 1,
            entityUuid: "exp-50002",
            createdBy: "Docente Base",
            dataSnapshotJson: "{invalid-json",
            title: "2. Formato Seguimiento Tutorías —");
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);
        var res = await sut.VerifyDocumentByCodeAsync(inst.Uuid);

        Assert.NotNull(res);
        Assert.Equal("Seguimiento Tutorías", res.TemplateName);
        Assert.Equal("Docente Base", res.GeneratedBy);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task VerifyDocumentByCode_PorCodigoFirma_SinAuditEntry_UsaDatosFirma()
    {
        await using var db = CreateContext();
        db.DocDocumentoFirmas.Add(new DocDocumentoFirma
        {
            IdFirma = 50010,
            DocumentoUuid = "",
            FirmaCode = "DFRM-SOLO-50010",
            FirmanteId = "1700000010",
            FirmanteRol = "VICERRECTOR",
            DocHash = "HASH-FIRMA-50010",
            EsValida = true,
            FechaFirma = DateTime.UtcNow,
            FirmaMetadata = "{\"nombre\":\"Autoridad Ejemplo\"}"
        });
        await db.SaveChangesAsync();

        var sut = CreateSut(db);
        var res = await sut.VerifyDocumentByCodeAsync("DFRM-SOLO-50010");

        Assert.NotNull(res);
        Assert.Equal("DFRM-VERIFY", res.TemplateCode);
        Assert.Equal("Autoridad Ejemplo", res.GeneratedBy);
        Assert.Equal("HASH-FIRMA-50010", res.FileHash);
        Assert.Equal("Firma_DFRM-SOLO-50010.pdf", res.FileName);
        Assert.Single(res.Signatures);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task VerifyDocumentByCode_PorCodigoFirma_ConAuditEntryAsociado()
    {
        await using var db = CreateContext();
        var docUuid = Guid.NewGuid().ToString();

        db.DocumentAuditEntries.Add(DocumentAuditEntry.Create(
            traceabilityCode: "DOS-2026-50011",
            templateCode: "PROTOCOLO_INVESTIGACION",
            templateVersion: 1,
            category: DocumentCategory.PeaCurricular,
            generatedBy: "Investigador Ejemplo",
            wasBlindMode: false,
            fileName: "Protocolo.pdf",
            entityUuid: docUuid,
            fileHash: "HASH-PROT-1"));

        db.DocDocumentoFirmas.Add(new DocDocumentoFirma
        {
            IdFirma = 50011,
            DocumentoUuid = docUuid,
            FirmaCode = "DFRM-AUDIT-50011",
            FirmanteId = "1700000011",
            FirmanteRol = "DOCENTE",
            DocHash = "HASH-PROT-1",
            EsValida = true,
            FechaFirma = DateTime.UtcNow,
            FirmaMetadata = "{\"nombre\":\"Investigador Ejemplo\"}"
        });
        await db.SaveChangesAsync();

        var sut = CreateSut(db);
        var res = await sut.VerifyDocumentByCodeAsync("DFRM-AUDIT-50011");

        Assert.NotNull(res);
        Assert.Equal("PROTOCOLO_INVESTIGACION", res.TemplateCode);
        Assert.Equal("Investigador Ejemplo", res.GeneratedBy);
        Assert.Single(res.Signatures);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task BuscarDocentesConAlcance_AdminCoordYDocente_FiltraCorrectamente()
    {
        await using var db = CreateContext();
        SeedAcademicUniverse(db);
        await db.SaveChangesAsync();

        var autoridadMock = new Mock<IAutoridadCurricularResolver>();
        autoridadMock.Setup(a => a.GetCarrerasCoordinadasAsync("1700000002", It.IsAny<string?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<int> { 50001 });

        var sut = CreateSut(db, autoridadResolver: autoridadMock);

        // 1. Admin global sin filtros: incluye docentes y autoridad sin ficha de profesor, excluye usuario inactivo/sin rol ni actividad
        var globalAll = await sut.BuscarDocentesConAlcanceAsync(null, "2026A", null, "1700000099", 50099, RoleAdmin);
        Assert.Contains(globalAll, x => x.IdProfesor == "1700000001" && x.TotalAsignaturas == 1 && x.TotalDocumentos >= 2 && x.TotalFirmas == 1);
        Assert.Contains(globalAll, x => x.IdProfesor == "USR-50099" && x.RolPrincipal == "Administrador");
        Assert.DoesNotContain(globalAll, x => x.IdProfesor == "USR-50098");

        // 2. Admin global con búsqueda por texto (coincide con profesor y con autoridad sin ficha)
        var byQuery = await sut.BuscarDocentesConAlcanceAsync("ejemplo", null, null, "1700000099", 50099, RoleAdmin);
        Assert.NotEmpty(byQuery);

        // 3. Admin global filtrado por carrera
        var byCarrera = await sut.BuscarDocentesConAlcanceAsync(null, "2026A", 50001, "1700000099", 50099, RoleAdmin);
        Assert.All(byCarrera, d => Assert.Contains("Desarrollo de Software", d.Carreras));

        // 4. Coordinador de carrera: ve docentes de su carrera y a sí mismo, excluye docentes de otra carrera
        var coordRes = await sut.BuscarDocentesConAlcanceAsync(null, "2026A", null, "1700000002", 50002, RoleCoordCarrera);
        Assert.Contains(coordRes, x => x.IdProfesor == "1700000001");
        Assert.DoesNotContain(coordRes, x => x.IdProfesor == "1700000003");

        // 5. Docente solo se ve a sí mismo
        var docenteRes = await sut.BuscarDocentesConAlcanceAsync(null, "2026A", null, "1700000001", 50001, RoleDocente);
        Assert.Single(docenteRes);
        Assert.Equal("1700000001", docenteRes[0].IdProfesor);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ObtenerRecorridoDocente_ReglasAccesoYRecorridoCompleto()
    {
        await using var db = CreateContext();
        SeedAcademicUniverse(db);
        await db.SaveChangesAsync();

        var autoridadMock = new Mock<IAutoridadCurricularResolver>();
        autoridadMock.Setup(a => a.GetCarrerasCoordinadasAsync("1700000002", It.IsAny<string?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<int> { 50001 });

        var sut = CreateSut(db, autoridadResolver: autoridadMock);

        // Target vacío o inexistente
        Assert.Null(await sut.ObtenerRecorridoDocenteAsync("", "2026A", "1700000099", 50099, RoleAdmin));
        Assert.Null(await sut.ObtenerRecorridoDocenteAsync("1799999999", "2026A", "1700000099", 50099, RoleAdmin));

        // Docente intentando consultar a otro docente -> UnauthorizedAccessException
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.ObtenerRecorridoDocenteAsync("1700000003", "2026A", "1700000001", 50001, RoleDocente));

        // Coordinador intentando consultar docente de otra carrera -> UnauthorizedAccessException
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.ObtenerRecorridoDocenteAsync("1700000003", "2026A", "1700000002", 50002, RoleCoordCarrera));

        // Recorrido completo del docente 1700000001
        var recorrido = await sut.ObtenerRecorridoDocenteAsync("1700000001", "2026A", "1700000001", 50001, RoleDocente);
        Assert.NotNull(recorrido);
        Assert.Equal("1700000001", recorrido.Docente.IdProfesor);
        Assert.Equal("Docente", recorrido.Docente.RolPrincipal);
        Assert.Single(recorrido.Asignaturas);
        Assert.Equal(2, recorrido.Documentos.Count); // 1 PEA + 1 Plan Analítico
        Assert.Contains(recorrido.Recorrido, e => e.Tipo == "TRAZABILIDAD_PEA" && e.Accion == "Documento iniciado" && e.Detalle == null);
        Assert.Contains(recorrido.Recorrido, e => e.Tipo == "TRAZABILIDAD_PEA" && e.Accion == "Enviado a revisión");
        Assert.Contains(recorrido.Recorrido, e => e.Tipo == "TRAZABILIDAD_PEA" && e.Accion == "Devuelto con observaciones" && e.Detalle == "Ajustar bibliografía");
        Assert.Contains(recorrido.Recorrido, e => e.Tipo == "TRAZABILIDAD_PEA" && e.Accion == "Documento aprobado");
        Assert.Contains(recorrido.Recorrido, e => e.Tipo == "FIRMA" && e.Accion == "Firma digital aplicada");
        Assert.Contains(recorrido.Recorrido, e => e.Tipo == "AUDITORIA_DOC" && e.Accion == "Emisión documental");

        // Recorrido de autoridad sin ficha en Profesores vía USR-{id}
        var recAdmin = await sut.ObtenerRecorridoDocenteAsync("USR-50099", null, "1700000099", 50099, RoleAdmin);
        Assert.NotNull(recAdmin);
        Assert.Equal("USR-50099", recAdmin.Docente.IdProfesor);
        Assert.Equal("Administrador", recAdmin.Docente.RolPrincipal);
        Assert.Contains(recAdmin.Recorrido, e => e.Tipo == "TRAZABILIDAD_PEA"); // Revisión en PEA de tercero
        Assert.Contains(recAdmin.Recorrido, e => e.Tipo == "FIRMA"); // Firma en PEA externo
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task ObtenerRecorridoDocente_VariosRolesYEstadosDocumentales_NormalizaCorrectamente()
    {
        await using var db = CreateContext();
        var rVice = new Role { IdRol = 50021, Nombre = "dosier_vicerrector", CodigoRol = "dosier_vicerrector", EsActivo = true };
        var rAcad = new Role { IdRol = 50022, Nombre = "dosier_coord_acad", CodigoRol = "dosier_coord_acad", EsActivo = true };
        db.Roles.AddRange(rVice, rAcad);

        db.Users.AddRange(
            new User { IdUsuario = 50021, IdSigafi = string.Empty, Nombre = "Vice Ejemplo", EmailInstitucional = "vice@ejemplo.edu.ec", Activo = true },
            new User { IdUsuario = 50022, IdSigafi = string.Empty, Nombre = "Acad Ejemplo", EmailInstitucional = "acad@ejemplo.edu.ec", Activo = true });
        db.UserRoles.AddRange(
            new UserRole { IdUsuario = 50021, IdRol = 50021, Role = rVice, EsActivo = true },
            new UserRole { IdUsuario = 50022, IdRol = 50022, Role = rAcad, EsActivo = true });

        var instCustom = DocumentInstance.Create("MI_PLANTILLA_CUSTOM", 1, "e-custom", "USR-50021", title: "MI_PLANTILLA_CUSTOM");
        instCustom.SetWorkflowState("Publicado");
        var instArch = DocumentInstance.Create("PLAN_ANALITICO", 1, "e-arch", "USR-50021", title: "PLAN_ANALITICO");
        instArch.SetWorkflowState("Archivado");
        var instFin = DocumentInstance.Create("SEGUIMIENTO_TUTORIAS", 1, "e-fin", "USR-50022", title: "SEGUIMIENTO_TUTORIAS");
        instFin.SetWorkflowState("Finalizado");
        db.DocumentInstances.AddRange(instCustom, instArch, instFin);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);
        var recVice = await sut.ObtenerRecorridoDocenteAsync("USR-50021", null, "1700000099", 50099, RoleVicerrector);
        Assert.NotNull(recVice);
        Assert.Equal("Vicerrector", recVice.Docente.RolPrincipal);
        Assert.Contains(recVice.Documentos, d => d.Estado == "Publicado" && d.Titulo == "MI PLANTILLA CUSTOM");
        Assert.Contains(recVice.Documentos, d => d.Estado == "Archivado" && d.Titulo == "Plan Analítico");

        var recAcad = await sut.ObtenerRecorridoDocenteAsync("USR-50022", null, "1700000099", 50099, RoleCoordAcad);
        Assert.NotNull(recAcad);
        Assert.Equal("Coordinador Académico", recAcad.Docente.RolPrincipal);
        Assert.Contains(recAcad.Documentos, d => d.Estado == "Finalizado" && d.Titulo == "Seguimiento de Tutorías Académicas");
    }

    private static void SeedAcademicUniverse(DosierContext db)
    {
        db.Carreras.AddRange(
            new Carrera { IdCarrera = 50001, Carrera1 = "Desarrollo de Software", EsInstituto = 1 },
            new Carrera { IdCarrera = 50002, Carrera1 = "Redes y Telecomunicaciones", EsInstituto = 1 });

        db.Cursos.AddRange(
            new Curso { IdNivel = 50001, IdCarrera = 50001, Nivel = "Primero" },
            new Curso { IdNivel = 50002, IdCarrera = 50002, Nivel = "Segundo" });

        db.Asignaturas.AddRange(
            new Asignatura { IdAsignatura = 50001, Codigo = "SW-101", Asignatura1 = "Programación I" },
            new Asignatura { IdAsignatura = 50002, Codigo = "RD-201", Asignatura1 = "Fundamentos de Redes" });

        db.Profesores.AddRange(
            new Profesore { IdProfesor = "1700000001", Nombres = "Docente", Apellidos = "Ejemplo Uno", Email = "docente1@ejemplo.edu.ec", Titulo = "Ing.", Activo = 1 },
            new Profesore { IdProfesor = "1700000002", Nombres = "Coord", Apellidos = "Carrera Uno", Email = "coord1@ejemplo.edu.ec", Activo = 1 },
            new Profesore { IdProfesor = "1700000003", Nombres = "Docente", Apellidos = "Otra Carrera", Email = "docente3@ejemplo.edu.ec", Activo = 1 });

        db.AsignacionesProfesores.AddRange(
            new AsignacionesProfesore { IdAsignacion = 50001, IdProfesor = "1700000001", IdAsignatura = 50001, IdNivel = 50001, IdPeriodo = "2026A", IdModalidad = 50001, Paralelo = "A", Activo = 1 },
            new AsignacionesProfesore { IdAsignacion = 50002, IdProfesor = "1700000003", IdAsignatura = 50002, IdNivel = 50002, IdPeriodo = "2026A", IdModalidad = 50001, Paralelo = "A", Activo = 1 });

        var roleDocente = new Role { IdRol = 50001, Nombre = "dosier_docente", CodigoRol = "dosier_docente", EsActivo = true };
        var roleAdmin = new Role { IdRol = 50002, Nombre = "dosier_admin", CodigoRol = "dosier_admin", EsActivo = true };
        var roleCoord = new Role { IdRol = 50003, Nombre = "dosier_coord_carrera", CodigoRol = "dosier_coord_carrera", EsActivo = true };
        db.Roles.AddRange(roleDocente, roleAdmin, roleCoord);

        var uDoc = new User { IdUsuario = 50001, IdSigafi = "1700000001", Nombre = "Docente Ejemplo Uno", EmailInstitucional = "docente1@ejemplo.edu.ec", Activo = true };
        var uCoord = new User { IdUsuario = 50002, IdSigafi = "1700000002", Nombre = "Coord Carrera Uno", EmailInstitucional = "coord1@ejemplo.edu.ec", Activo = true };
        var uAdmin = new User { IdUsuario = 50099, IdSigafi = string.Empty, Nombre = "Admin Ejemplo", EmailInstitucional = "admin@ejemplo.edu.ec", Activo = true, Administrador = true };
        var uSinRol = new User { IdUsuario = 50098, IdSigafi = string.Empty, Nombre = "Sin Actividad", EmailInstitucional = "nada@ejemplo.edu.ec", Activo = true };
        db.Users.AddRange(uDoc, uCoord, uAdmin, uSinRol);

        db.UserRoles.AddRange(
            new UserRole { IdUsuario = 50001, IdRol = 50001, Role = roleDocente, EsActivo = true },
            new UserRole { IdUsuario = 50002, IdRol = 50003, Role = roleCoord, EsActivo = true },
            new UserRole { IdUsuario = 50099, IdRol = 50002, Role = roleAdmin, EsActivo = true });

        var peaUuid = "pea-uuid-50001";
        var pea = new DocPea
        {
            IdPea = 50001,
            Uuid = peaUuid,
            IdAsignacion = 50001,
            IdAsignatura = 50001,
            IdCarrera = 50001,
            IdPeriodo = "2026A",
            IdDocenteElaborador = "1700000001",
            Estado = "Aprobado",
            Activo = true,
            FechaCreacion = DateTime.UtcNow.AddDays(-5),
            FechaModificacion = DateTime.UtcNow.AddDays(-1)
        };
        db.DocPeas.Add(pea);

        db.DocPeaTrazabilidades.AddRange(
            new DocPeaTrazabilidad { IdTrazabilidad = 50001, IdPea = 50001, EstadoAnterior = "Nuevo", EstadoNuevo = "Borrador", Motivo = "Creación inicial del PEA", IdUsuario = 50001, FechaTransicion = DateTime.UtcNow.AddDays(-5) },
            new DocPeaTrazabilidad { IdTrazabilidad = 50002, IdPea = 50001, EstadoAnterior = "Borrador", EstadoNuevo = "EnRevision", Motivo = "Envío", IdUsuario = 50001, FechaTransicion = DateTime.UtcNow.AddDays(-4) },
            new DocPeaTrazabilidad { IdTrazabilidad = 50003, IdPea = 50001, EstadoAnterior = "EnRevision", EstadoNuevo = "Observado", Motivo = "Ajustar bibliografía", IdUsuario = 50002, FechaTransicion = DateTime.UtcNow.AddDays(-3) },
            new DocPeaTrazabilidad { IdTrazabilidad = 50004, IdPea = 50001, EstadoAnterior = "RevisadoAcad", EstadoNuevo = "Aprobado", Motivo = "Aprobado por autoridad", IdUsuario = 50099, FechaTransicion = DateTime.UtcNow.AddDays(-1) });

        var planInst = DocumentInstance.Create(
            templateCode: "PLAN_ANALITICO",
            templateVersion: 1,
            entityUuid: "exp-uuid-50001",
            createdBy: "1700000001",
            title: "PLAN_ANALITICO",
            scopeType: "ASIGNATURA",
            idPeriodo: "2026A",
            idCarrera: 50001,
            idAsignatura: 50001,
            idDocentePropietario: "1700000001");
        planInst.SetWorkflowState("EnRevision");
        db.DocumentInstances.Add(planInst);

        db.DocumentTemplates.Add(DocumentTemplate.Create("PLAN_ANALITICO", "Plan Analítico", "<html/>", DocumentCategory.PeaCurricular));

        db.DocDocumentoFirmas.AddRange(
            new DocDocumentoFirma
            {
                IdFirma = 50050,
                DocumentoUuid = peaUuid,
                FirmaCode = "DFRM-50050",
                FirmanteId = "1700000001",
                FirmanteRol = "DOCENTE",
                DocHash = "HASH-PEA-50050",
                EsValida = true,
                FechaFirma = DateTime.UtcNow.AddDays(-1),
                FirmaMetadata = "{\"nombre\":\"Docente Ejemplo Uno\"}"
            },
            new DocDocumentoFirma
            {
                IdFirma = 50051,
                DocumentoUuid = peaUuid,
                FirmaCode = "DFRM-50051",
                FirmanteId = "USR-50099",
                FirmanteRol = "ADMINISTRADOR",
                DocHash = "HASH-PEA-50050",
                EsValida = true,
                FechaFirma = DateTime.UtcNow,
                FirmaMetadata = "{\"nombre\":\"Admin Ejemplo\"}"
            });

        db.DocumentAuditEntries.Add(DocumentAuditEntry.Create(
            traceabilityCode: "DOS-PEA-50001",
            templateCode: "PEA_OFICIAL",
            templateVersion: 1,
            category: DocumentCategory.PeaCurricular,
            generatedBy: "Docente Ejemplo Uno",
            wasBlindMode: false,
            fileName: "PEA_Programacion.pdf",
            entityUuid: peaUuid,
            fileHash: "HASH-PEA-50050"));
    }
}
