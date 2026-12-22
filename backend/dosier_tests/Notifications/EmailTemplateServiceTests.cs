using dosier_application.Common.Notifications;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.Common.Notifications;
using dosier_infrastructure.data.models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace dosier_tests.Notifications;

public class EmailTemplateServiceTests
{
    private static readonly int[] Carrera50710 = [50710];
    private static readonly int[] Carrera50711 = [50711];

    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"EmailTplSvcTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task TemplatesCrudYFiltros_FuncionaCorrectamente()
    {
        await using var db = CreateContext();
        db.Carreras.Add(new Carrera { IdCarrera = 50701, Carrera1 = "Desarrollo de Software", EsInstituto = 1 });
        await db.SaveChangesAsync();

        var sut = new EmailTemplateService(db);

        var created = await sut.CreateTemplateAsync(new EmailTemplateDto
        {
            Codigo = "REC_PEA_SW",
            Nombre = "Recordatorio PEA",
            Categoria = "academico",
            IdCarrera = 50701,
            Descripcion = "Aviso de entrega",
            Asunto = "Entrega PEA",
            CuerpoHtml = "<p>Estimado docente</p>",
            Activo = true
        });

        Assert.True(created.IdEmailTemplate > 0);
        Assert.Equal("ACADEMICO", created.Categoria);

        var filtered = (await sut.GetTemplatesAsync("academico", 50701)).ToList();
        Assert.Single(filtered);
        Assert.Equal("Desarrollo de Software", filtered[0].NombreCarrera);

        var byId = await sut.GetTemplateByIdAsync(created.IdEmailTemplate);
        Assert.NotNull(byId);
        Assert.Null(await sut.GetTemplateByIdAsync(999999));

        var byCode = await sut.GetTemplateByCodigoAsync("REC_PEA_SW");
        Assert.NotNull(byCode);

        created.Nombre = "Recordatorio PEA Actualizado";
        created.Categoria = "";
        created.IdCarrera = 0;
        var updated = await sut.UpdateTemplateAsync(created);
        Assert.Equal("Recordatorio PEA Actualizado", updated.Nombre);
        Assert.Equal("GENERAL", updated.Categoria);
        Assert.Null(updated.IdCarrera);

        await Assert.ThrowsAsync<KeyNotFoundException>(() =>
            sut.UpdateTemplateAsync(new EmailTemplateDto { IdEmailTemplate = 999999, Codigo = "X", Nombre = "X" }));

        await sut.DeleteTemplateAsync(created.IdEmailTemplate);
        Assert.Null(await sut.GetTemplateByIdAsync(created.IdEmailTemplate));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GroupsCrudYValidacionAlcanceCarreras_FuncionaCorrectamente()
    {
        await using var db = CreateContext();
        db.Carreras.AddRange(
            new Carrera { IdCarrera = 50710, Carrera1 = "Software", EsInstituto = 1 },
            new Carrera { IdCarrera = 50711, Carrera1 = "Redes", EsInstituto = 1 });

        db.Users.AddRange(
            new User { IdUsuario = 50710, IdSigafi = "1700000710", Nombre = "Docente Software", EmailInstitucional = "sw@ejemplo.edu.ec", Activo = true },
            new User { IdUsuario = 50711, IdSigafi = "1700000711", Nombre = "Docente Redes", EmailInstitucional = "rd@ejemplo.edu.ec", Activo = true });

        db.ProfesoresCarrerasPeriodos.Add(new ProfesoresCarrerasPeriodo
        {
            IdProfesor = "1700000710",
            IdCarrera = 50710,
            IdPeriodo = "2026A"
        });
        db.DocUsuariosMetadata.Add(new DocUsuarioMetadata
        {
            IdUsuario = 50710,
            Elegible = false
        });
        await db.SaveChangesAsync();

        var sut = new EmailTemplateService(db);

        // Nombre vacío -> ArgumentException
        await Assert.ThrowsAsync<ArgumentException>(() =>
            sut.CreateGroupAsync(new SaveEmailGrupoRequest { Nombre = "  " }, 1));

        // Fuera de carreras coordinadas -> UnauthorizedAccessException
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.CreateGroupAsync(new SaveEmailGrupoRequest { Nombre = "G1", IdCarrera = 50711 }, 1, Carrera50710));

        // Miembro fuera de carrera coordinada -> UnauthorizedAccessException
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.CreateGroupAsync(new SaveEmailGrupoRequest
            {
                Nombre = "G1",
                IdCarrera = 50710,
                MiembrosUserIds = new List<int> { 50711 }
            }, 1, Carrera50710));

        // Creación válida dentro del alcance
        var created = await sut.CreateGroupAsync(new SaveEmailGrupoRequest
        {
            Nombre = "Comisión Software",
            Descripcion = "Docentes clave",
            IdCarrera = 50710,
            SoloElegibles = true,
            Activo = true,
            MiembrosUserIds = new List<int> { 50710 }
        }, 1, Carrera50710);

        Assert.Equal("Comisión Software", created.Nombre);
        Assert.Equal("Software", created.NombreCarrera);
        Assert.Single(created.Miembros);
        Assert.False(created.Miembros[0].Elegible);

        // Lista vacía de carreras permitidas retorna vacío
        Assert.Empty(await sut.GetGroupsAsync(Array.Empty<int>()));

        // Update con nombre vacío / no encontrado / fuera de alcance
        await Assert.ThrowsAsync<ArgumentException>(() =>
            sut.UpdateGroupAsync(created.IdGrupo, new SaveEmailGrupoRequest { Nombre = "" }));
        await Assert.ThrowsAsync<KeyNotFoundException>(() =>
            sut.UpdateGroupAsync(999999, new SaveEmailGrupoRequest { Nombre = "X" }));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.UpdateGroupAsync(created.IdGrupo, new SaveEmailGrupoRequest { Nombre = "X", IdCarrera = 50711 }, Carrera50710));

        // Update válido
        var updated = await sut.UpdateGroupAsync(created.IdGrupo, new SaveEmailGrupoRequest
        {
            Nombre = "Comisión Software V2",
            IdCarrera = 50710,
            Activo = true,
            MiembrosUserIds = new List<int> { 50710 }
        }, Carrera50710);
        Assert.Equal("Comisión Software V2", updated.Nombre);

        // Delete fuera de alcance -> UnauthorizedAccessException
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            sut.DeleteGroupAsync(created.IdGrupo, Carrera50711));

        // Delete válido y delete inexistente (no lanza)
        await sut.DeleteGroupAsync(created.IdGrupo, Carrera50710);
        await sut.DeleteGroupAsync(created.IdGrupo, Carrera50710);
        Assert.Empty(await sut.GetGroupsAsync(Carrera50710));
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task GetEmailHistoryAsync_FiltraPorSenderUserIdYLimite()
    {
        await using var db = CreateContext();
        db.DocEmailHistorials.AddRange(
            new DocEmailHistorial
            {
                IdEmailHistorial = 50720,
                Uuid = Guid.NewGuid().ToString(),
                Destinatario = "a@ejemplo.edu.ec",
                Asunto = "A",
                Cuerpo = "A",
                Estado = "ENVIADO",
                FechaEnvio = DateTime.UtcNow.AddMinutes(-5),
                MetadataJson = "{\"senderUserId\":50701,\"scope\":\"global\"}"
            },
            new DocEmailHistorial
            {
                IdEmailHistorial = 50721,
                Uuid = Guid.NewGuid().ToString(),
                Destinatario = "b@ejemplo.edu.ec",
                Asunto = "B",
                Cuerpo = "B",
                Estado = "ENVIADO",
                FechaEnvio = DateTime.UtcNow,
                MetadataJson = "{\"senderUserId\":50702}"
            });
        await db.SaveChangesAsync();

        var sut = new EmailTemplateService(db);

        Assert.Empty(await sut.GetEmailHistoryAsync(10, filterBySenderUserId: 0));
        Assert.Equal(2, (await sut.GetEmailHistoryAsync(10)).Count());

        var only50701 = (await sut.GetEmailHistoryAsync(10, filterBySenderUserId: 50701)).ToList();
        Assert.Single(only50701);
        Assert.Equal("a@ejemplo.edu.ec", only50701[0].Destinatario);
    }
}
