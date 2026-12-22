using dosier_application.Academico;
using dosier_application.Security;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.data.models;
using dosier_infrastructure.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using Xunit;

namespace dosier_tests.Security;

public class AdminServiceElegibleTests
{
    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"AdminElegibleTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task UpdateUserElegibleAsync_CreaYActualizaMetadataCorrectamente()
    {
        await using var db = CreateContext();
        db.Users.Add(new User
        {
            IdUsuario = 51301,
            IdSigafi = "1700001301",
            Nombre = "Docente Elegible",
            EmailInstitucional = "elegible@ejemplo.edu.ec",
            Activo = true
        });
        await db.SaveChangesAsync();

        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var sut = new AdminService(
            db,
            Mock.Of<IAuditService>(),
            config,
            Mock.Of<IPeriodoInstitucionalResolver>(),
            Mock.Of<IRbacService>());

        // Usuario inexistente -> false
        Assert.False(await sut.UpdateUserElegibleAsync(999999, false));

        // Primera vez crea DocUsuarioMetadata
        Assert.True(await sut.UpdateUserElegibleAsync(51301, false));
        var meta1 = await db.DocUsuariosMetadata.FirstOrDefaultAsync(m => m.IdUsuario == 51301);
        Assert.NotNull(meta1);
        Assert.False(meta1.Elegible);

        // Segunda vez actualiza el registro existente
        Assert.True(await sut.UpdateUserElegibleAsync(51301, true));
        var meta2 = await db.DocUsuariosMetadata.FirstOrDefaultAsync(m => m.IdUsuario == 51301);
        Assert.NotNull(meta2);
        Assert.True(meta2.Elegible);
    }
}
