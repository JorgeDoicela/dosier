using Dosier.Application.Common.Documents;
using Dosier.Domain.Common.Documents;
using Xunit;

namespace dosier_tests.Documents;

public class DocumentDomainModelsTests
{
    [Fact]
    [Trait("Category", "Unit")]
    public void DocumentTemplate_MetodosDeActualizacionYSyncWithSeed_CubreTodasLasRamas()
    {
        var tpl = DocumentTemplate.Create(
            code: "PLAN_ANALITICO",
            name: "Plan Analítico",
            htmlContent: "<div>Base</div>",
            category: DocumentCategory.PeaCurricular,
            description: "Descripción inicial",
            scopeType: "ASIGNATURA",
            cardinality: "SINGLE");

        tpl.UpdateContent("<div>V2</div>", "body{}", "[\"obj\"]", "admin@ejemplo.edu.ec");
        Assert.Equal(2, tpl.Version);
        Assert.Equal("body{}", tpl.CustomCss);

        tpl.UpdateContent("<div>V3</div>", null, "admin2@ejemplo.edu.ec");
        Assert.Equal(3, tpl.Version);

        tpl.UpdateSignatureConfig(true, "HIBRIDO", "admin@ejemplo.edu.ec");
        Assert.True(tpl.RequiresElectronicSignature);
        Assert.Equal("HIBRIDO", tpl.SignatureType);

        tpl.UpdateThemeConfig("{\"primary\":\"#000\"}", "admin@ejemplo.edu.ec");
        Assert.Contains("#000", tpl.ThemeConfigJson);

        tpl.UpdateFilenamePattern("  {code}_{periodo}  ", "admin@ejemplo.edu.ec");
        Assert.Equal("{code}_{periodo}", tpl.FilenamePattern);
        tpl.UpdateFilenamePattern("   ", "admin@ejemplo.edu.ec");
        Assert.Null(tpl.FilenamePattern);

        tpl.UpdateMultiDocumentPolicy("carrera", "multiple", "{\"steps\":[]}", "{\"slots\":[]}", "{\"sourceTemplateCode\":\"PEA\"}", "admin@ejemplo.edu.ec");
        Assert.Equal("CARRERA", tpl.ScopeType);
        Assert.Equal("MULTIPLE", tpl.Cardinality);

        var snapshot = tpl.CreateVersionSnapshot();
        Assert.Equal(tpl.Code, snapshot.TemplateCode);
        Assert.Equal(tpl.Version, snapshot.Version);
        Assert.Equal(tpl.HtmlContent, snapshot.HtmlContent);
        Assert.Equal("admin@ejemplo.edu.ec", snapshot.CreatedBy);

        tpl.UpdateHtmlContentOnly("<div>Sync</div>");
        tpl.UpdateCustomCssOnly(".cls{}");
        Assert.Equal("PHYSICAL_FILE_SYNC", tpl.UpdatedBy);

        var fresh = DocumentTemplate.Create("PLAN_ANALITICO", "Plan", "<div>Init</div>", DocumentCategory.PeaCurricular);
        var seed = DocumentTemplate.Create(
            "PLAN_ANALITICO", "Plan", "<div>SeedHtml</div>", DocumentCategory.PeaCurricular,
            requiresSignature: true, signatureType: "ECUADOR_P12", version: 5,
            themeConfigJson: "{\"font\":\"Geist\"}", scopeType: "ASIGNATURA", cardinality: "SINGLE",
            workflowConfigJson: "{\"steps\":[]}", signaturePolicyJson: "{\"slots\":[]}",
            inheritanceConfigJson: "{\"sourceTemplateCode\":\"PEA_OFICIAL\"}", regulatoryCode: "ISTPET-PA-01");
        seed.UpdateFilenamePattern("{code}.pdf", "seed");

        fresh.SyncWithSeed(seed);
        Assert.Equal("<div>SeedHtml</div>", fresh.HtmlContent);
        Assert.Equal("{code}.pdf", fresh.FilenamePattern);
        Assert.Equal("ISTPET-PA-01", fresh.RegulatoryCode);
        Assert.Equal("SYSTEM_SYNC", fresh.UpdatedBy);

        fresh.Deactivate();
        Assert.False(fresh.IsActive);
        fresh.Activate();
        Assert.True(fresh.IsActive);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public void DocumentInstance_MetodosCicloDeVida_CubreTodasLasRamas()
    {
        var inst = DocumentInstance.Create("PLAN_ANALITICO", 1, "exp-1", "1700000001");
        inst.SetAcademicContext(100, "ASIGNATURA", "2026A", 5, 10, 50, "1700000001", 2);
        Assert.Equal(100, inst.IdExpediente);
        Assert.Equal(2, inst.SequenceNumber);

        inst.SetWorkflowState("  EnRevision  ");
        Assert.Equal("EnRevision", inst.WorkflowState);
        inst.SetWorkflowState("", markApproved: true);
        Assert.Equal("Borrador", inst.WorkflowState);
        Assert.NotNull(inst.ApprovedAt);

        inst.IncrementContentVersion();
        Assert.Equal(2, inst.ContentVersion);

        inst.UpdateMetrics("{\"ok\":true}");
        Assert.Equal("{\"ok\":true}", inst.MetricsJson);

        inst.Finalize("file.pdf", "HASH123", "TRC-123");
        Assert.Equal(DocumentState.Signed, inst.State);

        inst.ReopenForRevision();
        Assert.Equal(DocumentState.Draft, inst.State);
        Assert.Null(inst.FinalPdfPath);

        inst.SetFinalPdfPath("file2.pdf");
        inst.PurgeFile("admin");
        Assert.True(inst.IsFilePurged);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public void DocumentModels_ValidacionesYRecords_CubrePropiedades()
    {
        var ok = DocumentValidationResult.Ok(new Dictionary<string, object?> { ["k"] = 1 });
        Assert.True(ok.IsValid);
        var fail = DocumentValidationResult.Fail("Err 1", "Err 2");
        Assert.False(fail.IsValid);
        Assert.Equal(2, fail.Errors.Count);

        var wf = new WorkflowConfigModel
        {
            AllowCollaboration = false,
            Steps = new List<WorkflowStepDefinition>
            {
                new() { Order = 1, State = "EnRevision", Role = "dosier_docente", Label = "Envío", CanObserve = false, Finalizes = false }
            }
        };
        Assert.False(wf.AllowCollaboration);
        Assert.Single(wf.Steps);

        var sig = new SignaturePolicyModel
        {
            Layout = "matrix_3",
            Slots = new List<SignatureSlotDefinition>
            {
                new() { Order = 1, Key = "ELABORADO", Role = "dosier_docente", Label = "Docente", Required = true }
            }
        };
        Assert.Equal("matrix_3", sig.Layout);

        var inh = new InheritanceConfigModel
        {
            SourceTemplateCode = "PEA_OFICIAL",
            FieldMappings = new Dictionary<string, string> { ["a"] = "b" }
        };
        Assert.Equal("PEA_OFICIAL", inh.SourceTemplateCode);

        var now = DateTime.UtcNow;
        var cat = new TemplateCatalogItemDto("C", "N", "D", "ASIGNATURA", "SINGLE", 1, true, true, "PEA_OFICIAL", true);
        Assert.Equal("C", cat.Code);
        Assert.Equal("N", cat.Name);
        Assert.Equal("D", cat.Description);
        Assert.Equal("ASIGNATURA", cat.ScopeType);
        Assert.Equal("SINGLE", cat.Cardinality);
        Assert.Equal(1, cat.Version);
        Assert.True(cat.RequiresSignature);
        Assert.True(cat.HasInheritance);
        Assert.Equal("PEA_OFICIAL", cat.SourceTemplateCode);
        Assert.True(cat.AllowsCollaboration);

        var sum = new PortfolioDocumentSummaryDto("u", "C", "N", "ASIGNATURA", "SINGLE", 1, "T", "Borrador", 1, 2, 1, 2, false, "PEA", "pu", now, now, 1, 0);
        Assert.Equal("u", sum.Uuid);
        Assert.Equal("C", sum.TemplateCode);
        Assert.Equal("N", sum.TemplateName);
        Assert.Equal("ASIGNATURA", sum.ScopeType);
        Assert.Equal("SINGLE", sum.Cardinality);
        Assert.Equal(1, sum.SequenceNumber);
        Assert.Equal("T", sum.Title);
        Assert.Equal("Borrador", sum.WorkflowState);
        Assert.Equal(1, sum.State);
        Assert.Equal(2, sum.ContentVersion);
        Assert.Equal(1, sum.FirmasCompletadas);
        Assert.Equal(2, sum.FirmasRequeridas);
        Assert.False(sum.HasParentUpdate);
        Assert.Equal("PEA", sum.ParentTemplateCode);
        Assert.Equal("pu", sum.ParentInstanceUuid);
        Assert.Equal(now, sum.UpdatedAt);
        Assert.Equal(now, sum.ApprovedAt);
        Assert.Equal(1, sum.ColaboradoresActivos);
        Assert.Equal(0, sum.ColaboradoresPendientes);

        var expDto = new ExpedientePortfolioDto(1, "eu", 2, "2026A", 3, 4, "Asig", "COD", "Carr", new[] { cat }, new[] { sum }, true);
        Assert.Equal(1, expDto.IdExpediente);
        Assert.Equal("eu", expDto.UuidExpediente);
        Assert.Equal(2, expDto.IdAsignacion);
        Assert.Equal("2026A", expDto.IdPeriodo);
        Assert.Equal(3, expDto.IdCarrera);
        Assert.Equal(4, expDto.IdAsignatura);
        Assert.Equal("Asig", expDto.NombreAsignatura);
        Assert.Equal("COD", expDto.CodigoAsignatura);
        Assert.Equal("Carr", expDto.NombreCarrera);
        Assert.Single(expDto.PlantillasDisponibles);
        Assert.Single(expDto.Documentos);
        Assert.True(expDto.EsPropietario);

        var tray = new PortfolioTrayItemDto("u", "C", "N", "ASIGNATURA", 1, "T", "Borrador", "2026A", 3, "Carr", 4, "Asig", "1700", "Doc", 0, 2, now, now, 1, "eu", "COD", "1ro", "Pres", "A");
        Assert.Equal("u", tray.Uuid);
        Assert.Equal("C", tray.TemplateCode);
        Assert.Equal("N", tray.TemplateName);
        Assert.Equal("ASIGNATURA", tray.ScopeType);
        Assert.Equal(1, tray.SequenceNumber);
        Assert.Equal("T", tray.Title);
        Assert.Equal("Borrador", tray.WorkflowState);
        Assert.Equal("2026A", tray.IdPeriodo);
        Assert.Equal(3, tray.IdCarrera);
        Assert.Equal("Carr", tray.NombreCarrera);
        Assert.Equal(4, tray.IdAsignatura);
        Assert.Equal("Asig", tray.NombreAsignatura);
        Assert.Equal("1700", tray.IdDocentePropietario);
        Assert.Equal("Doc", tray.NombreDocente);
        Assert.Equal(0, tray.FirmasCompletadas);
        Assert.Equal(2, tray.FirmasRequeridas);
        Assert.Equal(now, tray.UpdatedAt);
        Assert.Equal(now, tray.ApprovedAt);
        Assert.Equal(1, tray.IdExpediente);
        Assert.Equal("eu", tray.EntityUuid);
        Assert.Equal("COD", tray.CodigoAsignatura);
        Assert.Equal("1ro", tray.Nivel);
        Assert.Equal("Pres", tray.Modalidad);
        Assert.Equal("A", tray.Paralelo);

        var sup = new SupervisionExpedienteDto(1, "eu", "2026A", 3, "Carr", 4, "Asig", "COD", "1ro", "Pres", "A", "1700", "Doc", 2, 1, 0, 0, 1, 0, now, new[] { tray });
        Assert.Equal(1, sup.IdExpediente);
        Assert.Equal("eu", sup.UuidExpediente);
        Assert.Equal("2026A", sup.IdPeriodo);
        Assert.Equal(3, sup.IdCarrera);
        Assert.Equal("Carr", sup.NombreCarrera);
        Assert.Equal(4, sup.IdAsignatura);
        Assert.Equal("Asig", sup.NombreAsignatura);
        Assert.Equal("COD", sup.CodigoAsignatura);
        Assert.Equal("1ro", sup.Nivel);
        Assert.Equal("Pres", sup.Modalidad);
        Assert.Equal("A", sup.Paralelo);
        Assert.Equal("1700", sup.IdDocenteResponsable);
        Assert.Equal("Doc", sup.NombreDocente);
        Assert.Equal(2, sup.TotalPlantillasRequeridas);
        Assert.Equal(1, sup.TotalDocumentos);
        Assert.Equal(0, sup.PendientesRevision);
        Assert.Equal(0, sup.Observados);
        Assert.Equal(1, sup.Aprobados);
        Assert.Equal(0, sup.Borradores);
        Assert.Equal(now, sup.UltimaActualizacion);
        Assert.Single(sup.Documentos);

        var ana = new PortfolioTemplateAnalyticsDto("C", "N", "ASIGNATURA", 5, 1, 2, 1, 1);
        Assert.Equal("C", ana.TemplateCode);
        Assert.Equal("N", ana.TemplateName);
        Assert.Equal("ASIGNATURA", ana.ScopeType);
        Assert.Equal(5, ana.Total);
        Assert.Equal(1, ana.Borrador);
        Assert.Equal(2, ana.EnRevision);
        Assert.Equal(1, ana.Observado);
        Assert.Equal(1, ana.Aprobado);

        var cap = new DocumentCapabilitiesDto("u", "C", "ASIGNATURA", "Borrador", 1, 2, "dosier_docente", "EnRevision", true, true, false, false, "ELAB", 0, 2, false, "Propietario");
        Assert.Equal("u", cap.InstanceUuid);
        Assert.Equal("C", cap.TemplateCode);
        Assert.Equal("ASIGNATURA", cap.ScopeType);
        Assert.Equal("Borrador", cap.WorkflowState);
        Assert.Equal(1, cap.EtapaActual);
        Assert.Equal(2, cap.TotalEtapas);
        Assert.Equal("dosier_docente", cap.RolRequeridoActual);
        Assert.Equal("EnRevision", cap.SiguienteEstado);
        Assert.True(cap.PuedeEditar);
        Assert.True(cap.PuedeEnviarRevision);
        Assert.False(cap.PuedeObservar);
        Assert.False(cap.PuedeFirmar);
        Assert.Equal("ELAB", cap.RolFirmaActual);
        Assert.Equal(0, cap.FirmasCompletadas);
        Assert.Equal(2, cap.FirmasRequeridas);
        Assert.False(cap.EsAprobado);
        Assert.Equal("Propietario", cap.RolAcceso);

        var obs = new DocumentObservacionDto(1, "ou", "u", "Sec", "Desc", "Pendiente", 1, "Aut", "rol", "Resp", now, now);
        Assert.Equal(1, obs.IdObservacion);
        Assert.Equal("ou", obs.Uuid);
        Assert.Equal("u", obs.InstanceUuid);
        Assert.Equal("Sec", obs.Seccion);
        Assert.Equal("Desc", obs.Descripcion);
        Assert.Equal("Pendiente", obs.Estado);
        Assert.Equal(1, obs.IdUsuarioAutor);
        Assert.Equal("Aut", obs.NombreAutor);
        Assert.Equal("rol", obs.RolAutor);
        Assert.Equal("Resp", obs.RespuestaDocente);
        Assert.Equal(now, obs.FechaCreacion);
        Assert.Equal(now, obs.FechaSubsanacion);

        var trz = new DocumentTrazabilidadDto(1, "u", "Borrador", "EnRevision", "E1", "M", 1, "U", "R", "H", now);
        Assert.Equal(1, trz.IdTrazabilidad);
        Assert.Equal("u", trz.InstanceUuid);
        Assert.Equal("Borrador", trz.EstadoAnterior);
        Assert.Equal("EnRevision", trz.EstadoNuevo);
        Assert.Equal("E1", trz.EtapaWorkflow);
        Assert.Equal("M", trz.Motivo);
        Assert.Equal(1, trz.IdUsuario);
        Assert.Equal("U", trz.NombreUsuario);
        Assert.Equal("R", trz.RolUsuario);
        Assert.Equal("H", trz.HashIntegridadSha256);
        Assert.Equal(now, trz.FechaTransicion);

        var col = new DocumentColaboradorDto(1, "u", "1700", "Doc", "COAUTOR", "Pendiente", now, now);
        Assert.Equal(1, col.IdColaborador);
        Assert.Equal("u", col.InstanceUuid);
        Assert.Equal("1700", col.IdSigafiDocente);
        Assert.Equal("Doc", col.NombreDocente);
        Assert.Equal("COAUTOR", col.RolColaboracion);
        Assert.Equal("Pendiente", col.EstadoInvitacion);
        Assert.Equal(now, col.FechaInvitacion);
        Assert.Equal(now, col.FechaRespuesta);

        var inv = new DocumentColaboracionInvitacionDto(1, "u", "C", "N", "T", 1, "Asig", "Carr", "2026A", "Prop", "COAUTOR", "Pendiente", now, "Borrador");
        Assert.Equal(1, inv.IdColaborador);
        Assert.Equal("u", inv.InstanceUuid);
        Assert.Equal("C", inv.TemplateCode);
        Assert.Equal("N", inv.TemplateName);
        Assert.Equal("T", inv.Title);
        Assert.Equal(1, inv.IdExpediente);
        Assert.Equal("Asig", inv.NombreAsignatura);
        Assert.Equal("Carr", inv.NombreCarrera);
        Assert.Equal("2026A", inv.IdPeriodo);
        Assert.Equal("Prop", inv.NombrePropietario);
        Assert.Equal("COAUTOR", inv.RolColaboracion);
        Assert.Equal("Pendiente", inv.EstadoInvitacion);
        Assert.Equal(now, inv.FechaInvitacion);
        Assert.Equal("Borrador", inv.WorkflowState);

        var dir = new DocenteDirectorioItemDto("1700", "Doc", "doc@ejemplo.edu.ec");
        Assert.Equal("1700", dir.IdSigafi);
        Assert.Equal("Doc", dir.NombreCompleto);
        Assert.Equal("doc@ejemplo.edu.ec", dir.Correo);
    }
}
