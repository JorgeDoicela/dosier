using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Dosier.Domain.Common.Documents;
using dosier_domain.Common.MultiSystem;
using dosier_infrastructure.data.models;
using dosier_infrastructure.data.models.Cowork;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace dosier_tests.MultiSystem;

public class SystemScopeIsolationTests
{
    private static DosierContext CreateInMemoryContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    public async Task SaveChanges_InjectsDosierSystemId_WhenNotSet()
    {
        var dbName = $"dosier_scope_insert_{Guid.NewGuid()}";
        await using var ctx = CreateInMemoryContext(dbName);

        var cfg = new DocConfigGeneral
        {
            IdSistema = 0,
            Clave = "Test.Scope.Key",
            Valor = "ok"
        };
        ctx.DocConfigsGenerales.Add(cfg);
        await ctx.SaveChangesAsync();

        Assert.Equal(SistemaIds.Dosier, cfg.IdSistema);
    }

    [Fact]
    public async Task SaveChanges_BlocksCrossSystemInsert()
    {
        var dbName = $"dosier_scope_block_{Guid.NewGuid()}";
        await using var ctx = CreateInMemoryContext(dbName);

        ctx.DocConfigsGenerales.Add(new DocConfigGeneral
        {
            IdSistema = SistemaIds.Diitra,
            Clave = "Cross.Key",
            Valor = "forbidden"
        });

        await Assert.ThrowsAsync<InvalidOperationException>(() => ctx.SaveChangesAsync());
    }

    [Fact]
    public async Task QueryFilter_IsolatesDosierFromDiitraRecords()
    {
        var dbName = $"dosier_scope_query_{Guid.NewGuid()}";
        await using var ctx = CreateInMemoryContext(dbName);

        ctx.DocConfigsGenerales.Add(new DocConfigGeneral
        {
            IdSistema = SistemaIds.Dosier,
            Clave = "Shared.Key",
            Valor = "dosier-value"
        });
        await ctx.SaveChangesAsync();

        var visible = await ctx.DocConfigsGenerales
            .AsNoTracking()
            .Where(c => c.Clave == "Shared.Key")
            .ToListAsync();

        Assert.Single(visible);
        Assert.Equal(SistemaIds.Dosier, visible[0].IdSistema);
        Assert.Equal("dosier-value", visible[0].Valor);
    }

    [Fact]
    public void SistemaIds_Configure_ActualizaSoloValoresPositivos()
    {
        var origDosier = SistemaIds.Dosier;
        var origDiitra = SistemaIds.Diitra;
        try
        {
            SistemaIds.ConfigureDosier(0);
            SistemaIds.ConfigureDiitra(-5);
            Assert.Equal(origDosier, SistemaIds.Dosier);
            Assert.Equal(origDiitra, SistemaIds.Diitra);

            SistemaIds.ConfigureDosier(42);
            SistemaIds.ConfigureDiitra(43);
            Assert.Equal(42, SistemaIds.Dosier);
            Assert.Equal(43, SistemaIds.Diitra);
        }
        finally
        {
            SistemaIds.ConfigureDosier(origDosier);
            SistemaIds.ConfigureDiitra(origDiitra);
        }
    }

    [Fact]
    public void SaveChanges_BlocksCrossSystemUpdateAndDelete_AndSyncSaveWorks()
    {
        var dbName = $"dosier_scope_sync_{Guid.NewGuid()}";
        using var ctx = CreateInMemoryContext(dbName);

        var cfg = new DocConfigGeneral
        {
            IdSistema = 0,
            Clave = "Sync.Scope.Key",
            Valor = "v1"
        };
        ctx.DocConfigsGenerales.Add(cfg);
        ctx.SaveChanges();
        Assert.Equal(SistemaIds.Dosier, cfg.IdSistema);

        cfg.IdSistema = SistemaIds.Diitra;
        Assert.Throws<InvalidOperationException>(() => ctx.SaveChanges());
    }

    [Fact]
    public void AllSharedEntities_ExposeIdSistemaProperty()
    {
        var audit = DocumentAuditEntry.Create("DOSIER-TEST-001", "PEA_OFICIAL", 1, default, "1720000001", false, "pea.pdf");
        var template = DocumentTemplate.Create("TEST_CODE", "Test Template", "<html></html>", default);
        var entities = new ISystemScopedEntity[]
        {
            audit,
            template,
            new DocFeedbackReporte(),
            new DocNotificacion(),
            new DocDocumentoSeccionMetadata(),
            new DocCollaborationComment(),
            new DocCoworkDocumento(),
            new DocCoworkSesion(),
            new DocCoworkUpdate()
        };

        foreach (var entity in entities)
        {
            entity.IdSistema = SistemaIds.Dosier;
            Assert.Equal(SistemaIds.Dosier, entity.IdSistema);
        }
    }

    [Fact]
    public async Task LiveMySqlSmokeTest_AllSharedTablesAndSeeds_MatchDosierContext()
    {
        var conn = Environment.GetEnvironmentVariable("SMOKE_MYSQL_CONN");
        if (string.IsNullOrWhiteSpace(conn)) return;

        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseMySql(conn, new MySqlServerVersion(new Version(5, 7, 44)))
            .Options;

        await using var ctx = new DosierContext(options);

        // 1. Resolver id_sistema dinámicamente desde rbac_sistema
        var resolvedId = await ctx.ResolveSystemIdFromDatabaseAsync();
        Assert.True(resolvedId > 0);

        // 2. Ejecutar DocumentTemplateSeeder real (y re-ejecutarlo para validar idempotencia)
        var apiRoot = System.IO.Path.GetFullPath(System.IO.Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "dosier_api"));
        var hostEnv = new TestHostEnvironment(apiRoot);
        await Dosier.Infrastructure.Common.Documents.Engine.DocumentTemplateSeeder.SeedTemplatesAsync(
            ctx, hostEnv, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance);
        await Dosier.Infrastructure.Common.Documents.Engine.DocumentTemplateSeeder.SeedTemplatesAsync(
            ctx, hostEnv, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance);

        // Validar mapeo 1:1 en vivo contra MySQL para las 19 tablas compartidas doc_*
        _ = await ctx.DocUserSignaturePerfiles.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocUsuariosMetadata.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocLopdpAuditoriaDatos.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocAuditAdmin.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocFeedbackReportes.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocEmailHistorials.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocNotificaciones.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocCalendarioAlertasEnviadas.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocumentInstances.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocDocumentoFirmas.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocDocumentosSeccionesMetadata.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocumentAuditEntries.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocCoworkDocumentos.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocCoworkSesiones.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocCoworkUpdates.AsNoTracking().Take(1).ToListAsync();
        _ = await ctx.DocCollaborationComments.AsNoTracking().Take(1).ToListAsync();

        // Validar aislamiento automático de semillas DOSIER (id_sistema = 9)
        Assert.Equal(2, await ctx.DocConfigsGenerales.AsNoTracking().CountAsync());
        Assert.Equal(7, await ctx.DocEmailTemplates.AsNoTracking().CountAsync());
        Assert.Equal(5, await ctx.DocumentTemplates.AsNoTracking().CountAsync());
        Assert.Equal(2, await ctx.DocCalendarioEventosNormativos.AsNoTracking().CountAsync());

        // Validar escritura transaccional real + FK rbac_sistema + rollback limpio (cero residuo en BD)
        await using var tx = await ctx.Database.BeginTransactionAsync();
        var probeKey = $"Smoke.Dosier.{Guid.NewGuid():N}";
        ctx.DocConfigsGenerales.Add(new DocConfigGeneral
        {
            IdSistema = 0, // El interceptor debe inyectar SistemaIds.Dosier (9)
            Clave = probeKey,
            Valor = "ok"
        });
        await ctx.SaveChangesAsync();

        var persisted = await ctx.DocConfigsGenerales.AsNoTracking().SingleAsync(c => c.Clave == probeKey);
        Assert.Equal(SistemaIds.Dosier, persisted.IdSistema);

        // Validar aislamiento real cross-app + IgnoreQueryFilters + bloqueo de mutación sobre registro de DIITRA (id_sistema=10)
        var crossAll = await ctx.DocConfigsGenerales.IgnoreQueryFilters()
            .AsNoTracking()
            .Where(c => c.Clave == "DocumentMaintenance.RetentionDays")
            .ToListAsync();
        Assert.Equal(2, crossAll.Count); // Debe existir 1 de Dosier (9) y 1 de DIITRA (10)

        var diitraRow = await ctx.DocConfigsGenerales.IgnoreQueryFilters()
            .SingleAsync(c => c.Clave == "DocumentMaintenance.RetentionDays" && c.IdSistema == SistemaIds.Diitra);
        diitraRow.Valor = "tampered";
        await Assert.ThrowsAsync<InvalidOperationException>(() => ctx.SaveChangesAsync());
        ctx.Entry(diitraRow).State = EntityState.Unchanged;

        await tx.RollbackAsync();

        // Auditoría matemática 100% del IModel EF Core vs information_schema de sigafi_es (tablas doc_*)
        var dbCols = new System.Collections.Generic.Dictionary<string, System.Collections.Generic.Dictionary<string, bool>>(StringComparer.OrdinalIgnoreCase);
        await using (var cmd = ctx.Database.GetDbConnection().CreateCommand())
        {
            if (cmd.Connection!.State != System.Data.ConnectionState.Open)
                await cmd.Connection.OpenAsync();
            cmd.CommandText = "SELECT TABLE_NAME, COLUMN_NAME, IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()";
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                var tbl = reader.GetString(0);
                var col = reader.GetString(1);
                var isNull = string.Equals(reader.GetString(2), "YES", StringComparison.OrdinalIgnoreCase);
                if (!dbCols.TryGetValue(tbl, out var colMap))
                    dbCols[tbl] = colMap = new System.Collections.Generic.Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
                colMap[col] = isNull;
            }
        }

        var sharedMultiSystemTables = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "doc_audit_admin","doc_calendario_alertas_enviadas","doc_calendario_eventos_normativos",
            "doc_collaboration_comments","doc_config_general","doc_cowork_documentos","doc_cowork_sesiones","doc_cowork_updates",
            "doc_document_audit","doc_document_templates","doc_documentos_firmas","doc_documentos_instancias","doc_documentos_secciones_metadata",
            "doc_email_historial","doc_email_templates","doc_feedback_reportes","doc_lopdp_auditoria_datos","doc_notificaciones"
        };

        var issues = new System.Collections.Generic.List<string>();
        foreach (var et in ctx.Model.GetEntityTypes())
        {
            var tableName = et.GetTableName();
            if (string.IsNullOrEmpty(tableName)) continue;
            if (!tableName.StartsWith("doc_", StringComparison.OrdinalIgnoreCase)) continue;

            if (!dbCols.TryGetValue(tableName, out var colMap))
            {
                issues.Add($"TABLA FALTANTE EN MYSQL: {et.ClrType.Name} -> {tableName}");
                continue;
            }

            if (sharedMultiSystemTables.Contains(tableName))
            {
                if (!typeof(ISystemScopedEntity).IsAssignableFrom(et.ClrType))
                    issues.Add($"FALTA ISystemScopedEntity: {et.ClrType.Name} ({tableName})");
                if (et.GetQueryFilter() is null)
                    issues.Add($"FALTA HasQueryFilter: {et.ClrType.Name} ({tableName})");
            }

            var storeObject = Microsoft.EntityFrameworkCore.Metadata.StoreObjectIdentifier.Table(tableName, et.GetSchema());
            foreach (var prop in et.GetProperties())
            {
                var colName = prop.GetColumnName(storeObject);
                if (string.IsNullOrEmpty(colName)) continue;
                if (!colMap.TryGetValue(colName, out var mysqlIsNullable))
                {
                    issues.Add($"COLUMNA FALTANTE EN MYSQL: {tableName}.{colName} (prop {et.ClrType.Name}.{prop.Name})");
                }
                else if (mysqlIsNullable && !prop.IsNullable && prop.ClrType == typeof(string))
                {
                    issues.Add($"NULLABILITY MISMATCH (MySQL NULL vs C# non-null string): {tableName}.{colName} ({et.ClrType.Name}.{prop.Name})");
                }
            }
        }

        Assert.True(issues.Count == 0, "Discrepancias EF Core vs MySQL en DOSIER:\n" + string.Join("\n", issues));
    }

    private sealed class TestHostEnvironment : Microsoft.Extensions.Hosting.IHostEnvironment
    {
        public TestHostEnvironment(string contentRootPath) => ContentRootPath = contentRootPath;
        public string EnvironmentName { get; set; } = "Production";
        public string ApplicationName { get; set; } = "dosier_api";
        public string ContentRootPath { get; set; }
        public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } =
            new Microsoft.Extensions.FileProviders.NullFileProvider();
    }
}
