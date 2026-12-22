using Microsoft.EntityFrameworkCore;
using Xunit;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
using Dosier.Infrastructure.Common.Documents.Validators;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.models;

namespace dosier_tests.Documents;

public class DocumentWorkflowServiceTests
{
    private static readonly string[] RoleDocente = ["dosier_docente"];
    private static readonly string[] RoleCoordCarrera = ["dosier_coord_carrera"];
    private static readonly string[] RoleAdmin = ["dosier_admin"];

    private static DosierContext CreateContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new DosierContext(options);
    }

    private static DocumentWorkflowService CreateSut(DosierContext db)
    {
        var policy = new DocumentAccessPolicy(db);
        var validators = new IDocumentValidator[] { new PeaCacesValidator(db) };
        return new DocumentWorkflowService(db, policy, validators);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentWorkflow")]
    public async Task SeguimientoTutorias_FlujoDosEtapas_ApruebaEnSegundaEtapaYRegistraTrazabilidad()
    {
        await using var db = CreateContext(nameof(SeguimientoTutorias_FlujoDosEtapas_ApruebaEnSegundaEtapaYRegistraTrazabilidad));

        var tpl = DocumentTemplate.Create(
            code: "SEGUIMIENTO_TUTORIAS",
            name: "Seguimiento de Tutorías",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular,
            requiresSignature: true,
            scopeType: "DOCENTE",
            cardinality: "SINGLE",
            workflowConfigJson: "{\"steps\":[{\"order\":1,\"state\":\"EnRevision\",\"role\":\"dosier_docente\",\"label\":\"Registro Docente\"},{\"order\":2,\"state\":\"Aprobado\",\"role\":\"dosier_coord_carrera\",\"label\":\"Validación Carrera\",\"canObserve\":true,\"finalizes\":true}]}",
            signaturePolicyJson: "{\"layout\":\"matrix_2\",\"slots\":[{\"order\":1,\"key\":\"ELABORADO\",\"role\":\"dosier_docente\",\"label\":\"Docente\",\"required\":true},{\"order\":2,\"key\":\"APROBADO\",\"role\":\"dosier_coord_carrera\",\"label\":\"Coord\",\"required\":true}]}"
        );
        db.DocumentTemplates.Add(tpl);

        var inst = DocumentInstance.Create(
            templateCode: "SEGUIMIENTO_TUTORIAS",
            templateVersion: 1,
            entityUuid: "docente-1-2026A",
            createdBy: "10",
            title: "Tutorías 2026-A",
            entityType: "DOCENTE",
            scopeType: "DOCENTE",
            idPeriodo: "2026A",
            idCarrera: 5,
            idDocentePropietario: "PROF-10"
        );
        db.DocumentInstances.Add(inst);
        db.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
        {
            IdSigafi = "COORD-20",
            CargoCurricular = "COORD_CARRERA",
            IdCarrera = 5,
            EsActivo = true
        });
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        // 1. Docente envía a revisión
        var step1 = await sut.TransitionStateAsync(
            inst.Uuid,
            new TransitionWorkflowRequest("EnRevision", "Tutorías completas"),
            idUsuario: 10, idSigafi: "PROF-10", roles: RoleDocente);
        Assert.True(step1.Success);
        Assert.Equal("EnRevision", step1.EstadoNuevo);
        Assert.False(step1.EsAprobado);

        // 2. Coordinador de Carrera aprueba en segunda etapa (flujo de 2 etapas, sin pasar por Coord. Académica ni Vicerrector)
        var step2 = await sut.TransitionStateAsync(
            inst.Uuid,
            new TransitionWorkflowRequest("Aprobado", "Validado"),
            idUsuario: 20, idSigafi: "COORD-20", roles: RoleCoordCarrera);
        Assert.True(step2.Success);
        Assert.Equal("Aprobado", step2.EstadoNuevo);
        Assert.True(step2.EsAprobado);

        var traz = await sut.GetTrazabilidadAsync(inst.Uuid);
        Assert.Equal(2, traz.Count);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentWorkflow")]
    public async Task PeaOficial_ConDesfaseHorario_RechazaTransicionPorPeaCacesValidator()
    {
        await using var db = CreateContext(nameof(PeaOficial_ConDesfaseHorario_RechazaTransicionPorPeaCacesValidator));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "PEA_OFICIAL",
            name: "PEA Oficial",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular,
            workflowConfigJson: "{\"steps\":[{\"order\":1,\"state\":\"EnRevision\",\"role\":\"dosier_docente\",\"label\":\"Elaboración\"}]}"
        ));

        var inst = DocumentInstance.Create(
            templateCode: "PEA_OFICIAL",
            templateVersion: 1,
            entityUuid: "pea-uuid-1",
            createdBy: "10",
            dataSnapshotJson: "{\"HorasContactoDocente\":30,\"HorasPracticoExperimental\":20,\"HorasAutonomo\":10,\"TotalHorasAsignatura\":144}",
            idDocentePropietario: "PROF-10"
        );
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);
        var res = await sut.TransitionStateAsync(
            inst.Uuid,
            new TransitionWorkflowRequest("EnRevision"),
            idUsuario: 10, idSigafi: "PROF-10", roles: RoleDocente);

        Assert.False(res.Success);
        Assert.NotNull(res.ValidationErrors);
        Assert.Contains(res.ValidationErrors!, e => e.Contains("RRA Art. 21"));
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentWorkflow")]
    public async Task DocumentAccessPolicy_PermiteColaboradorAceptadoYBloqueaDocenteAjeno()
    {
        await using var db = CreateContext(nameof(DocumentAccessPolicy_PermiteColaboradorAceptadoYBloqueaDocenteAjeno));

        var inst = DocumentInstance.Create(
            templateCode: "PLAN_ANALITICO",
            templateVersion: 1,
            entityUuid: "exp-1",
            createdBy: "10",
            idCarrera: 3,
            idDocentePropietario: "PROF-10"
        );
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);
        var policy = new DocumentAccessPolicy(db);

        // Docente ajeno sin invitación -> SinAcceso
        var ajeno = await policy.ResolveAccessRoleAsync(inst.Uuid, 99, "PROF-99", RoleDocente);
        Assert.Equal(DocumentAccessRole.SinAcceso, ajeno);

        // Propietario invita a PROF-99 y PROF-99 acepta
        var inv = await sut.InviteColaboradorAsync(
            inst.Uuid, new InviteColaboradorRequest("PROF-99"), 10, "PROF-10", RoleDocente);
        Assert.NotNull(inv);

        var accepted = await sut.RespondColaboracionAsync(inst.Uuid, new RespondColaboracionRequest(true), "PROF-99");
        Assert.True(accepted);

        var colabRole = await policy.ResolveAccessRoleAsync(inst.Uuid, 99, "PROF-99", RoleDocente);
        Assert.Equal(DocumentAccessRole.Colaborador, colabRole);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentWorkflow")]
    public async Task HasCompletedAllRequiredSignatures_SoloRetornaTrueCuandoEstanTodosLosSlots()
    {
        await using var db = CreateContext(nameof(HasCompletedAllRequiredSignatures_SoloRetornaTrueCuandoEstanTodosLosSlots));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "SEGUIMIENTO_TUTORIAS",
            name: "Tutorías",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular,
            requiresSignature: true,
            signaturePolicyJson: "{\"layout\":\"matrix_2\",\"slots\":[{\"order\":1,\"key\":\"ELABORADO\",\"role\":\"dosier_docente\",\"label\":\"Docente\",\"required\":true},{\"order\":2,\"key\":\"APROBADO\",\"role\":\"dosier_coord_carrera\",\"label\":\"Coord\",\"required\":true}]}"
        ));

        var inst = DocumentInstance.Create("SEGUIMIENTO_TUTORIAS", 1, "doc-1", "10");
        db.DocumentInstances.Add(inst);
        db.DocDocumentoFirmas.Add(new DocDocumentoFirma
        {
            Uuid = Guid.NewGuid().ToString(),
            DocumentoUuid = inst.Uuid,
            FirmanteId = "USR-10",
            FirmanteRol = "ELABORADO",
            EsValida = true
        });
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        // Con 1 de 2 firmas -> false
        Assert.False(await sut.HasCompletedAllRequiredSignaturesAsync(inst.Uuid));

        // Al agregar la 2da firma requerida -> true
        db.DocDocumentoFirmas.Add(new DocDocumentoFirma
        {
            Uuid = Guid.NewGuid().ToString(),
            DocumentoUuid = inst.Uuid,
            FirmanteId = "USR-20",
            FirmanteRol = "APROBADO",
            EsValida = true
        });
        await db.SaveChangesAsync();

        Assert.True(await sut.HasCompletedAllRequiredSignaturesAsync(inst.Uuid));
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentWorkflow")]
    public async Task ColaboradoresMultiDocumento_ListaInvitacionesYPermiteRetirarSoloAlPropietario()
    {
        await using var db = CreateContext(nameof(ColaboradoresMultiDocumento_ListaInvitacionesYPermiteRetirarSoloAlPropietario));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "PLAN_ANALITICO",
            name: "Plan Analítico 2026",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular
        ));

        var inst = DocumentInstance.Create(
            templateCode: "PLAN_ANALITICO",
            templateVersion: 1,
            entityUuid: "exp-55",
            createdBy: "10",
            title: "Plan Analítico Matemáticas",
            idCarrera: 3,
            idDocentePropietario: "PROF-10",
            idExpediente: 55
        );
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        var invited = await sut.InviteColaboradorAsync(
            inst.Uuid,
            new InviteColaboradorRequest("PROF-77", "COAUTOR"),
            idUsuario: 10,
            idSigafi: "PROF-10",
            roles: RoleDocente);
        Assert.NotNull(invited);

        var pendientes = await sut.GetMisInvitacionesColaboracionAsync("PROF-77");
        Assert.Single(pendientes);
        Assert.Equal("PLAN_ANALITICO", pendientes[0].TemplateCode);
        Assert.Equal(55, pendientes[0].IdExpediente);

        // Un tercero no puede retirar al colaborador
        var removedByThird = await sut.RemoveColaboradorAsync(
            inst.Uuid, invited!.IdColaborador, idUsuario: 88, idSigafi: "PROF-88", roles: RoleDocente);
        Assert.False(removedByThird);

        // El propietario sí puede retirarlo
        var removedByOwner = await sut.RemoveColaboradorAsync(
            inst.Uuid, invited.IdColaborador, idUsuario: 10, idSigafi: "PROF-10", roles: RoleDocente);
        Assert.True(removedByOwner);

        var pendientesDespues = await sut.GetMisInvitacionesColaboracionAsync("PROF-77");
        Assert.Empty(pendientesDespues);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentWorkflow")]
    public async Task ColaboradoresMultiDocumento_AceptarPasaAColaboracionesActivasYRespetaAllowCollaboration()
    {
        await using var db = CreateContext(nameof(ColaboradoresMultiDocumento_AceptarPasaAColaboracionesActivasYRespetaAllowCollaboration));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "PLAN_ANALITICO",
            name: "Plan Analítico 2026",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular
        ));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "INFORME_INDIVIDUAL",
            name: "Informe Individual",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular,
            workflowConfigJson: "{\"allowCollaboration\":false,\"steps\":[]}"
        ));

        var instColab = DocumentInstance.Create(
            templateCode: "PLAN_ANALITICO",
            templateVersion: 1,
            entityUuid: "exp-60",
            createdBy: "10",
            title: "Plan Analítico",
            idCarrera: 3,
            idDocentePropietario: "PROF-10",
            idExpediente: 60
        );
        var instIndividual = DocumentInstance.Create(
            templateCode: "INFORME_INDIVIDUAL",
            templateVersion: 1,
            entityUuid: "exp-60",
            createdBy: "10",
            title: "Informe Individual",
            idCarrera: 3,
            idDocentePropietario: "PROF-10",
            idExpediente: 60
        );
        db.DocumentInstances.AddRange(instColab, instIndividual);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        // Plantilla con allowCollaboration: false rechaza invitaciones
        var blocked = await sut.InviteColaboradorAsync(
            instIndividual.Uuid,
            new InviteColaboradorRequest("PROF-77", "COAUTOR"),
            idUsuario: 10,
            idSigafi: "PROF-10",
            roles: RoleDocente);
        Assert.Null(blocked);

        // Plantilla colaborativa permite invitar y aceptar -> pasa a colaboraciones activas
        var invited = await sut.InviteColaboradorAsync(
            instColab.Uuid,
            new InviteColaboradorRequest("PROF-77", "COAUTOR"),
            idUsuario: 10,
            idSigafi: "PROF-10",
            roles: RoleDocente);
        Assert.NotNull(invited);

        var accepted = await sut.RespondColaboracionAsync(
            instColab.Uuid,
            new RespondColaboracionRequest(true),
            idSigafi: "PROF-77");
        Assert.True(accepted);

        Assert.Empty(await sut.GetMisInvitacionesColaboracionAsync("PROF-77"));

        var activas = await sut.GetMisColaboracionesActivasAsync("PROF-77");
        Assert.Single(activas);
        Assert.Equal(instColab.Uuid, activas[0].InstanceUuid);
        Assert.Equal("Aceptado", activas[0].EstadoInvitacion);
        Assert.Equal("Borrador", activas[0].WorkflowState);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentWorkflow")]
    public async Task ObservacionesMultiDocumento_PermiteCrearYEliminarYValidaInstancia()
    {
        await using var db = CreateContext(nameof(ObservacionesMultiDocumento_PermiteCrearYEliminarYValidaInstancia));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "PLAN_ANALITICO",
            name: "Plan Analítico 2026",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular));

        var inst = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-88", "10", idCarrera: 5, idExpediente: 88);
        inst.SetWorkflowState("EnRevision");
        db.DocumentInstances.Add(inst);
        await db.SaveChangesAsync();

        var sut = CreateSut(db);

        var created = await sut.AddObservacionAsync(
            inst.Uuid,
            new CreateObservacionRequest("matriz_unidades", "Ajustar horas de la unidad 1"),
            idUsuario: 99,
            idSigafi: "COORD-1",
            roles: RoleAdmin);
        Assert.NotNull(created);

        var listBefore = await sut.GetObservacionesAsync(inst.Uuid);
        Assert.Single(listBefore);

        var deleted = await sut.DeleteObservacionAsync(
            inst.Uuid,
            created!.IdObservacion,
            idUsuario: 99,
            idSigafi: "COORD-1",
            roles: RoleAdmin);
        Assert.True(deleted);

        var listAfter = await sut.GetObservacionesAsync(inst.Uuid);
        Assert.Empty(listAfter);

        var validation = await sut.ValidateInstanceAsync(inst.Uuid);
        Assert.NotNull(validation);
        Assert.True(validation!.IsValid);
    }
}
