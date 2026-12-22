using Microsoft.EntityFrameworkCore;
using Xunit;
using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.data.models;

namespace dosier_tests.Documents;

public class DocumentPortfolioServiceTests
{
    private static readonly int[] Carrera5 = [5];

    private static DosierContext CreateContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentPortfolio")]
    public async Task CreatePortfolioInstance_PlanAnalitico_HeredaDesdePeaYDetectaActualizacionPadre()
    {
        await using var db = CreateContext(nameof(CreatePortfolioInstance_PlanAnalitico_HeredaDesdePeaYDetectaActualizacionPadre));

        db.DocExpedientesCurriculares.Add(new DocExpedienteCurricular
        {
            IdExpediente = 100,
            Uuid = "exp-uuid-100",
            CodigoExpediente = "EXP-2026A-SW-100",
            IdPeriodo = "2026A",
            IdCarrera = 5,
            IdAsignatura = 10,
            IdAsignacion = 50,
            IdDocenteResponsable = "PROF-10"
        });

        db.DocumentTemplates.AddRange(
            DocumentTemplate.Create(
                code: "PEA_OFICIAL",
                name: "PEA Oficial",
                htmlContent: "<html></html>",
                category: DocumentCategory.PeaCurricular,
                scopeType: "ASIGNATURA",
                cardinality: "SINGLE"),
            DocumentTemplate.Create(
                code: "PLAN_ANALITICO",
                name: "Plan Analítico",
                htmlContent: "<html></html>",
                category: DocumentCategory.PeaCurricular,
                scopeType: "ASIGNATURA",
                cardinality: "SINGLE",
                inheritanceConfigJson: "{\"sourceTemplateCode\":\"PEA_OFICIAL\",\"fieldMappings\":{\"objetivo_general\":\"objetivo_asignatura\",\"bibliografia_basica\":\"bibliografia_basica\"}}")
        );

        var peaInst = DocumentInstance.Create(
            templateCode: "PEA_OFICIAL",
            templateVersion: 1,
            entityUuid: "exp-uuid-100",
            createdBy: "10",
            dataSnapshotJson: "{\"objetivo_asignatura\":\"Formar ingenieros de software\",\"bibliografia_basica\":\"Pressman 2024\"}",
            scopeType: "ASIGNATURA",
            idExpediente: 100,
            idPeriodo: "2026A",
            idCarrera: 5,
            idAsignatura: 10,
            idAsignacion: 50,
            idDocentePropietario: "PROF-10"
        );
        peaInst.SetWorkflowState("Aprobado", markApproved: true);
        db.DocumentInstances.Add(peaInst);
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        // 1. Crear Plan Analítico con herencia automática
        var createRes = await sut.CreatePortfolioInstanceAsync(
            new CreatePortfolioInstanceRequest("PLAN_ANALITICO", IdExpediente: 100),
            idUsuario: 10, idSigafi: "PROF-10");

        Assert.True(createRes.Success);
        Assert.True(createRes.InheritedFromParent);
        Assert.Equal(peaInst.Uuid, createRes.ParentInstanceUuid);

        var childInDb = await db.DocumentInstances.FirstAsync(i => i.Uuid == createRes.Document!.Uuid);
        Assert.Contains("Formar ingenieros de software", childInDb.DataSnapshotJson);
        Assert.Contains("Pressman 2024", childInDb.DataSnapshotJson);

        // 2. Intentar duplicar Plan Analítico (SINGLE) -> bloqueado
        var dupRes = await sut.CreatePortfolioInstanceAsync(
            new CreatePortfolioInstanceRequest("PLAN_ANALITICO", IdExpediente: 100),
            idUsuario: 10, idSigafi: "PROF-10");
        Assert.False(dupRes.Success);

        // 3. El PEA padre cambia a v2 -> GetExpedientePortfolio detecta HasParentUpdate = true
        var peaTracked = await db.DocumentInstances.FirstAsync(i => i.Uuid == peaInst.Uuid);
        peaTracked.UpdateDataSnapshot("{\"objetivo_asignatura\":\"Objetivo actualizado v2\",\"bibliografia_basica\":\"Pressman 2026\"}");
        peaTracked.IncrementContentVersion();
        await db.SaveChangesAsync();

        var portfolio = await sut.GetExpedientePortfolioAsync(100);
        Assert.NotNull(portfolio);
        var planSummary = portfolio!.Documentos.Single(d => d.TemplateCode == "PLAN_ANALITICO");
        Assert.True(planSummary.HasParentUpdate);

        // 4. Sincronizar desde padre con overwrite=true -> limpia alerta y actualiza contenido
        var syncRes = await sut.SyncFromParentAsync(childInDb.Uuid, overwriteExisting: true);
        Assert.True(syncRes.Success);
        Assert.Equal(2, syncRes.FieldsSynced);

        var portfolioAfter = await sut.GetExpedientePortfolioAsync(100);
        var planAfter = portfolioAfter!.Documentos.Single(d => d.TemplateCode == "PLAN_ANALITICO");
        Assert.False(planAfter.HasParentUpdate);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentPortfolio")]
    public async Task CreatePortfolioInstance_CardinalityMultiple_CreaInstanciasSecuenciales()
    {
        await using var db = CreateContext(nameof(CreatePortfolioInstance_CardinalityMultiple_CreaInstanciasSecuenciales));

        db.DocExpedientesCurriculares.Add(new DocExpedienteCurricular
        {
            IdExpediente = 200,
            Uuid = "exp-uuid-200",
            CodigoExpediente = "EXP-2026A-SW-200",
            IdPeriodo = "2026A",
            IdCarrera = 5,
            IdAsignatura = 12
        });

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "GUIA_APE",
            name: "Guía de Práctica APE",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular,
            scopeType: "ASIGNATURA",
            cardinality: "MULTIPLE"));
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        var g1 = await sut.CreatePortfolioInstanceAsync(
            new CreatePortfolioInstanceRequest("GUIA_APE", IdExpediente: 200), 10, "PROF-10");
        var g2 = await sut.CreatePortfolioInstanceAsync(
            new CreatePortfolioInstanceRequest("GUIA_APE", IdExpediente: 200), 10, "PROF-10");

        Assert.True(g1.Success);
        Assert.True(g2.Success);
        Assert.Equal(1, g1.Document!.SequenceNumber);
        Assert.Equal(2, g2.Document!.SequenceNumber);
        Assert.Equal("Guía de Práctica APE #2", g2.Document.Title);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentPortfolio")]
    public async Task GetPortfolioTrayYAnalytics_ConAllowedCarreraIds_AislaEstrictamentePorCarrera()
    {
        await using var db = CreateContext(nameof(GetPortfolioTrayYAnalytics_ConAllowedCarreraIds_AislaEstrictamentePorCarrera));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            code: "PLAN_ANALITICO",
            name: "Plan Analítico",
            htmlContent: "<html></html>",
            category: DocumentCategory.PeaCurricular,
            scopeType: "ASIGNATURA",
            cardinality: "SINGLE"));

        db.DocumentInstances.AddRange(
            DocumentInstance.Create("PLAN_ANALITICO", 1, "e-5", "10", idCarrera: 5, idPeriodo: "2026A"),
            DocumentInstance.Create("PLAN_ANALITICO", 1, "e-9", "11", idCarrera: 9, idPeriodo: "2026A")
        );
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        var trayCoord5 = await sut.GetPortfolioTrayAsync(allowedCarreraIds: Carrera5);
        Assert.Single(trayCoord5);
        Assert.Equal(5, trayCoord5[0].IdCarrera);

        var analyticsCoord5 = await sut.GetPortfolioAnalyticsAsync(allowedCarreraIds: Carrera5);
        var row = Assert.Single(analyticsCoord5);
        Assert.Equal(1, row.Total);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentPortfolio")]
    public async Task GetSupervisionExpedientes_AgrupaDocumentosPorExpedienteYAislaPorCarrera()
    {
        await using var db = CreateContext(nameof(GetSupervisionExpedientes_AgrupaDocumentosPorExpedienteYAislaPorCarrera));

        db.DocumentTemplates.AddRange(
            DocumentTemplate.Create("PEA_OFICIAL", "PEA Oficial", "<html></html>", DocumentCategory.PeaCurricular, scopeType: "ASIGNATURA", cardinality: "SINGLE"),
            DocumentTemplate.Create("PLAN_ANALITICO", "Plan Analítico", "<html></html>", DocumentCategory.PeaCurricular, scopeType: "ASIGNATURA", cardinality: "SINGLE"));

        db.DocExpedientesCurriculares.AddRange(
            new dosier_domain.Curriculum.Entities.DocExpedienteCurricular
            {
                IdExpediente = 301,
                Uuid = "exp-301",
                IdPeriodo = "2026A",
                IdCarrera = 5,
                IdAsignatura = 10,
                IdDocenteResponsable = "PROF-1",
                Activo = true
            },
            new dosier_domain.Curriculum.Entities.DocExpedienteCurricular
            {
                IdExpediente = 302,
                Uuid = "exp-302",
                IdPeriodo = "2026A",
                IdCarrera = 9,
                IdAsignatura = 11,
                IdDocenteResponsable = "PROF-2",
                Activo = true
            });

        var instPea = DocumentInstance.Create("PEA_OFICIAL", 1, "e-301", "1", idExpediente: 301, idCarrera: 5, idAsignatura: 10, idPeriodo: "2026A");
        instPea.SetWorkflowState("EnRevision");
        var instPlan = DocumentInstance.Create("PLAN_ANALITICO", 1, "e-301", "1", idExpediente: 301, idCarrera: 5, idAsignatura: 10, idPeriodo: "2026A");
        instPlan.SetWorkflowState("Aprobado", markApproved: true);
        var instOtraCarrera = DocumentInstance.Create("PEA_OFICIAL", 1, "e-302", "2", idExpediente: 302, idCarrera: 9, idAsignatura: 11, idPeriodo: "2026A");
        instOtraCarrera.SetWorkflowState("EnRevision");

        db.DocumentInstances.AddRange(instPea, instPlan, instOtraCarrera);
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        var res = await sut.GetSupervisionExpedientesAsync(idPeriodo: "2026A", allowedCarreraIds: Carrera5);
        var exp = Assert.Single(res);
        Assert.Equal(301, exp.IdExpediente);
        Assert.Equal(2, exp.TotalDocumentos);
        Assert.Equal(1, exp.PendientesRevision);
        Assert.Equal(1, exp.Aprobados);
        Assert.Equal(2, exp.Documentos.Count);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MultiDocumentPortfolio")]
    public async Task GetScopeDocuments_AcotaResultadosPorCarrerasPermitidas()
    {
        await using var db = CreateContext(nameof(GetScopeDocuments_AcotaResultadosPorCarrerasPermitidas));

        db.DocumentTemplates.Add(DocumentTemplate.Create(
            "INFORME_CARRERA",
            "Informe de Carrera",
            "<html></html>",
            DocumentCategory.PeaCurricular,
            scopeType: "CARRERA",
            cardinality: "SINGLE"));

        db.DocumentInstances.AddRange(
            DocumentInstance.Create("INFORME_CARRERA", 1, "e-c5", "10", scopeType: "CARRERA", idCarrera: 5, idPeriodo: "2026A"),
            DocumentInstance.Create("INFORME_CARRERA", 1, "e-c9", "11", scopeType: "CARRERA", idCarrera: 9, idPeriodo: "2026A")
        );
        await db.SaveChangesAsync();

        var sut = new DocumentPortfolioService(db);

        var soloCarrera5 = await sut.GetScopeDocumentsAsync("CARRERA", idPeriodo: "2026A", allowedCarreraIds: Carrera5);
        var item = Assert.Single(soloCarrera5);
        Assert.Equal("INFORME_CARRERA", item.TemplateCode);

        var carreraNoPermitida = await sut.GetScopeDocumentsAsync("CARRERA", idPeriodo: "2026A", idCarrera: 9, allowedCarreraIds: Carrera5);
        Assert.Empty(carreraNoPermitida);
    }
}
