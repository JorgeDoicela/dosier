using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace dosier_tests.Documents;

public class DocumentPortfolioServiceExtendedTests
{
    private static readonly int[] Carrera51120 = [51120];

    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"DocPortExtTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GetTemplateCatalogYCreatePortfolioScopes_CubreRamasYErrores()
    {
        await using var db = CreateContext();
        db.DocumentTemplates.AddRange(
            DocumentTemplate.Create("DOC_CARRERA", "Informe Carrera", "<html/>", DocumentCategory.PeaCurricular, scopeType: "CARRERA", cardinality: "SINGLE", workflowConfigJson: "{\"allowCollaboration\":false}"),
            DocumentTemplate.Create("DOC_DOCENTE", "Tutorías", "<html/>", DocumentCategory.PeaCurricular, scopeType: "DOCENTE", cardinality: "SINGLE"),
            DocumentTemplate.Create("DOC_INST", "Informe Institucional", "<html/>", DocumentCategory.PeaCurricular, scopeType: "INSTITUCIONAL", cardinality: "SINGLE"),
            DocumentTemplate.Create("DOC_ASIG", "Plan Analítico", "<html/>", DocumentCategory.PeaCurricular, scopeType: "ASIGNATURA", cardinality: "SINGLE", inheritanceConfigJson: "{\"sourceTemplateCode\":\"PEA_OFICIAL\",\"fieldMappings\":{\"a\":\"b\"}}"));
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        var all = await sut.GetTemplateCatalogAsync();
        Assert.Equal(4, all.Count);
        var carrTpl = all.Single(t => t.Code == "DOC_CARRERA");
        Assert.False(carrTpl.AllowsCollaboration);

        var onlyAsig = await sut.GetTemplateCatalogAsync("ASIGNATURA");
        Assert.Single(onlyAsig);
        Assert.True(onlyAsig[0].HasInheritance);

        // Plantilla inexistente
        var badTpl = await sut.CreatePortfolioInstanceAsync(new CreatePortfolioInstanceRequest("NO_EXISTE"), 1, "1700001101");
        Assert.False(badTpl.Success);

        // ASIGNATURA sin IdExpediente crea instancia con UUID generado
        var noExp = await sut.CreatePortfolioInstanceAsync(new CreatePortfolioInstanceRequest("DOC_ASIG"), 1, "1700001101");
        Assert.True(noExp.Success);

        // CARRERA: crea ok
        var c1 = await sut.CreatePortfolioInstanceAsync(new CreatePortfolioInstanceRequest("DOC_CARRERA", EntityUuid: "carr-51101", IdPeriodo: "2026A", IdCarrera: 51101), 1, "1700001101");
        Assert.True(c1.Success);
        Assert.NotNull(c1.Document);

        // DOCENTE e INSTITUCIONAL
        var d1 = await sut.CreatePortfolioInstanceAsync(new CreatePortfolioInstanceRequest("DOC_DOCENTE", IdPeriodo: "2026A", IdCarrera: 51101), 1, "1700001101");
        Assert.True(d1.Success);
        var i1 = await sut.CreatePortfolioInstanceAsync(new CreatePortfolioInstanceRequest("DOC_INST", IdPeriodo: "2026A"), 1, "1700001101");
        Assert.True(i1.Success);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task SyncFromParent_CasosBordeYNoSobrescribirExistentes()
    {
        await using var db = CreateContext();
        db.DocumentTemplates.Add(DocumentTemplate.Create(
            "PLAN_ANALITICO", "Plan Analítico", "<html/>", DocumentCategory.PeaCurricular,
            inheritanceConfigJson: "{\"sourceTemplateCode\":\"PEA_OFICIAL\",\"fieldMappings\":{\"obj\":\"obj_pea\",\"extra\":\"extra_pea\"}}"));

        var parent = DocumentInstance.Create("PEA_OFICIAL", 1, "exp-51110", "1", dataSnapshotJson: "{\"obj_pea\":\"Nuevo Obj\",\"extra_pea\":\"Extra Val\"}");
        parent.IncrementContentVersion();

        var child = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-51110", "1", dataSnapshotJson: "{\"obj\":\"Existente\"}");
        var signed = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-51111", "1");
        signed.Finalize("f.pdf", "H", "T");

        var orphan = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-51112", "1");

        db.DocumentInstances.AddRange(parent, child, signed, orphan);
        db.DocDocumentoRelaciones.Add(new DocDocumentoRelacion
        {
            IdRelacion = 51110,
            SourceInstanceUuid = parent.Uuid,
            TargetInstanceUuid = child.Uuid,
            RelationType = "DERIVED_FROM",
            SourceContentVersion = 1
        });
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        Assert.False((await sut.SyncFromParentAsync("no-existe")).Success);
        Assert.False((await sut.SyncFromParentAsync(signed.Uuid)).Success);
        Assert.False((await sut.SyncFromParentAsync(orphan.Uuid)).Success);

        // overwriteExisting: false -> solo llena "extra" y respeta "obj" existente
        var sync = await sut.SyncFromParentAsync(child.Uuid, overwriteExisting: false);
        Assert.True(sync.Success);
        Assert.Equal(1, sync.FieldsSynced);
        var updated = await db.DocumentInstances.FirstAsync(i => i.Uuid == child.Uuid);
        Assert.Contains("Existente", updated.DataSnapshotJson);
        Assert.Contains("Extra Val", updated.DataSnapshotJson);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task TraySupervisionYExpedientePortfolio_ConMetadatosCompletosYConciliacionPeaClasico()
    {
        await using var db = CreateContext();
        db.Carreras.Add(new Carrera { IdCarrera = 51120, Carrera1 = "Software", EsInstituto = 1 });
        db.Asignaturas.Add(new Asignatura { IdAsignatura = 51120, Codigo = "SW-501", Asignatura1 = "Arquitectura" });
        db.Cursos.Add(new Curso { IdNivel = 51120, IdCarrera = 51120, Nivel = "Quinto" });
        db.Profesores.Add(new Profesore { IdProfesor = "1700001120", Nombres = "Docente", Apellidos = "Arquitectura", Activo = 1 });

        db.DocumentTemplates.AddRange(
            DocumentTemplate.Create("PEA_OFICIAL", "PEA Oficial", "<html/>", DocumentCategory.PeaCurricular, scopeType: "ASIGNATURA", signaturePolicyJson: "{\"slots\":[{\"key\":\"ELAB\",\"required\":true}]}"),
            DocumentTemplate.Create("PLAN_ANALITICO", "Plan Analítico", "<html/>", DocumentCategory.PeaCurricular, scopeType: "ASIGNATURA"));

        db.DocExpedientesCurriculares.Add(new DocExpedienteCurricular
        {
            IdExpediente = 51120,
            Uuid = "exp-51120",
            IdPeriodo = "2026A",
            IdCarrera = 51120,
            IdAsignatura = 51120,
            IdNivel = 51120,
            Paralelo = "A",
            IdDocenteResponsable = "1700001120",
            Activo = true
        });

        // PEA clásico sin IdExpediente para probar conciliación en GetSupervisionExpedientesAsync
        db.DocPeas.Add(new DocPea
        {
            IdPea = 51120,
            Uuid = "pea-clasico-51120",
            IdCarrera = 51120,
            IdAsignatura = 51120,
            IdPeriodo = "2026A",
            IdDocenteElaborador = "1700001120",
            Estado = "Observado",
            Activo = true
        });

        var instPlan = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-51120", "1700001120", idExpediente: 51120, idCarrera: 51120, idAsignatura: 51120, idPeriodo: "2026A", idDocentePropietario: "1700001120");
        instPlan.SetWorkflowState("EnRevision");
        db.DocumentInstances.Add(instPlan);

        db.DocDocumentoColaboradores.AddRange(
            new DocDocumentoColaborador { IdColaborador = 51120, InstanceUuid = instPlan.Uuid, IdSigafiDocente = "1700001121", EstadoInvitacion = "Aceptado" },
            new DocDocumentoColaborador { IdColaborador = 51121, InstanceUuid = instPlan.Uuid, IdSigafiDocente = "1700001122", EstadoInvitacion = "Pendiente" });

        db.DocDocumentoFirmas.Add(new DocDocumentoFirma
        {
            IdFirma = 51120,
            DocumentoUuid = instPlan.Uuid,
            FirmanteId = "1700001120",
            EsValida = true
        });
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        Assert.Null(await sut.GetExpedientePortfolioAsync(999999));

        var port = await sut.GetExpedientePortfolioAsync(51120, "1700009999", isAdmin: false);
        Assert.NotNull(port);
        Assert.False(port.EsPropietario);
        Assert.Equal(2, port.Documentos.Count);
        var planDoc = port.Documentos.Single(d => d.TemplateCode == "PLAN_ANALITICO");
        Assert.Equal(1, planDoc.ColaboradoresActivos);
        Assert.Equal(1, planDoc.ColaboradoresPendientes);

        Assert.Empty(await sut.GetPortfolioTrayAsync(allowedCarreraIds: Array.Empty<int>()));
        var tray = await sut.GetPortfolioTrayAsync("PLAN_ANALITICO", "2026A", 51120, "EnRevision", Carrera51120);
        Assert.Single(tray);
        Assert.Equal("Quinto", tray[0].Nivel);
        Assert.Equal("Docente Arquitectura", tray[0].NombreDocente);

        Assert.Empty(await sut.GetSupervisionExpedientesAsync(allowedCarreraIds: Array.Empty<int>()));
        var sup = await sut.GetSupervisionExpedientesAsync("2026A", 51120, null, Carrera51120);
        var expSup = Assert.Single(sup);
        Assert.Equal(2, expSup.TotalDocumentos); // Plan Analítico + PEA clásico conciliado
        Assert.Equal(1, expSup.Observados);
        Assert.Equal(1, expSup.PendientesRevision);
    }
}
