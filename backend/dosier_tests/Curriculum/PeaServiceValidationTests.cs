using System.Text.Json;
using dosier_application.Academico;
using dosier_application.Common;
using dosier_application.Curriculum.Dtos;
using dosier_application.Curriculum.Interfaces;
using dosier_application.Security;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_domain.Signatures;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.data.models;
using dosier_infrastructure.Security;
using dosier_infrastructure.Signatures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using Xunit;

namespace dosier_tests.Curriculum;

public class PeaServiceValidationTests
{
    private static DosierContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase($"PeaValTests_{Guid.NewGuid()}")
            .Options;
        return new DosierContext(options);
    }

    private static PeaService CreateSut(DosierContext db, string periodoActivo = "2026A", Mock<IAutoridadCurricularResolver>? autMock = null)
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["DosierFirma:SigningSecret"] = "ClaveSecretaTestDOSIER2026SuperSegura!",
            ["App:FrontendUrl"] = "https://dosier.ejemplo.edu.ec"
        }).Build();

        var periodoMock = new Mock<IPeriodoInstitucionalResolver>();
        periodoMock.Setup(p => p.GetIdPeriodoActivoAsync(It.IsAny<CancellationToken>())).ReturnsAsync(periodoActivo);

        return new PeaService(
            db,
            Mock.Of<IAcademicContextResolver>(),
            Mock.Of<IExpedienteCurricularService>(),
            new SignatureHashService(config),
            Mock.Of<IAppUrlService>(),
            Mock.Of<IFirmaElectronicaService>(),
            autoridadResolver: autMock?.Object,
            periodoResolver: periodoMock.Object);
    }

    [Fact]
    [Trait("Category", "Unit")]
    public async Task CambiarEstadoAsync_ValidaConsistenciaUnidadesPeaYCoordCarreraYPeriodoHistorico()
    {
        await using var db = CreateContext();
        var roleDoc = new Role { IdRol = 51501, Nombre = "dosier_docente", CodigoRol = "dosier_docente", EsActivo = true };
        var roleCoord = new Role { IdRol = 51502, Nombre = "dosier_coord_carrera", CodigoRol = "dosier_coord_carrera", EsActivo = true };
        db.Roles.AddRange(roleDoc, roleCoord);

        var uDoc = new User { IdUsuario = 51501, IdSigafi = "1700001501", Nombre = "Docente Val", Activo = true };
        var uCoord = new User { IdUsuario = 51502, IdSigafi = "1700001502", Nombre = "Coord Val", Activo = true };
        var uCoordSinSigafi = new User { IdUsuario = 51503, IdSigafi = string.Empty, Nombre = "Coord Sin Sigafi", Activo = true };
        db.Users.AddRange(uDoc, uCoord, uCoordSinSigafi);
        db.UserRoles.AddRange(
            new UserRole { IdUsuario = 51501, IdRol = 51501, Role = roleDoc, EsActivo = true },
            new UserRole { IdUsuario = 51502, IdRol = 51502, Role = roleCoord, EsActivo = true },
            new UserRole { IdUsuario = 51503, IdRol = 51502, Role = roleCoord, EsActivo = true });

        var pea = new DocPea
        {
            IdPea = 51501,
            Uuid = "pea-51501",
            IdCarrera = 51501,
            IdAsignatura = 51501,
            IdPeriodo = "2026A",
            IdDocenteElaborador = "1700001501",
            Estado = "Borrador",
            HorasContactoDocente = 32,
            HorasPracticoExperimental = 16,
            HorasAutonomo = 32,
            TotalHorasAsignatura = 80,
            Activo = true
        };
        var peaHist = new DocPea
        {
            IdPea = 51502,
            Uuid = "pea-51502-hist",
            IdCarrera = 51501,
            IdAsignatura = 51501,
            IdPeriodo = "2025B",
            IdDocenteElaborador = "1700001501",
            Estado = "Borrador",
            Activo = true
        };
        db.DocPeas.AddRange(pea, peaHist);
        await db.SaveChangesAsync();

        var autMock = new Mock<IAutoridadCurricularResolver>();
        autMock.Setup(a => a.GetCarrerasCoordinadasAsync("1700001502", It.IsAny<string?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<int> { 51599 }); // Otra carrera

        var sut = CreateSut(db, "2026A", autMock);

        // 1. Período histórico -> InvalidOperationException
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            sut.CambiarEstadoAsync(51502, "EnRevision", null, "51501", "Envío"));

        // 2. Sin unidades -> InvalidOperationException
        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado { Unidades = new List<DocPeaUnidad>() });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        // 3. Unidad sin título -> InvalidOperationException
        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad> { new() { NombreUnidad = "" } }
        });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        // 4. Unidad sin temas -> InvalidOperationException
        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad> { new() { NombreUnidad = "U1", Temas = new List<DocPeaTema>() } }
        });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        // 5. Unidad con horas negativas -> InvalidOperationException
        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad>
            {
                new() { NombreUnidad = "U1", HorasDocencia = -1, Temas = new List<DocPeaTema> { new() { TituloTema = "T1" } } }
            }
        });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        // 6. Desfase CD, luego APE, luego TA
        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad>
            {
                new() { NombreUnidad = "U1", HorasDocencia = 10, HorasPracticoExp = 16, HorasAutonomo = 32, Temas = new List<DocPeaTema> { new() { TituloTema = "T1" } } }
            }
        });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad>
            {
                new() { NombreUnidad = "U1", HorasDocencia = 32, HorasPracticoExp = 10, HorasAutonomo = 32, Temas = new List<DocPeaTema> { new() { TituloTema = "T1" } } }
            }
        });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad>
            {
                new() { NombreUnidad = "U1", HorasDocencia = 32, HorasPracticoExp = 16, HorasAutonomo = 10, Temas = new List<DocPeaTema> { new() { TituloTema = "T1" } } }
            }
        });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        // 7. Unidades cuadradas -> avanza a EnRevision
        pea.ContenidoEstructuradoJson = JsonSerializer.Serialize(new PeaContenidoEstructurado
        {
            Unidades = new List<DocPeaUnidad>
            {
                new() { NombreUnidad = "U1", HorasDocencia = 32, HorasPracticoExp = 16, HorasAutonomo = 32, Temas = new List<DocPeaTema> { new() { TituloTema = "T1" } } }
            }
        });
        await db.SaveChangesAsync();
        Assert.True(await sut.CambiarEstadoAsync(51501, "EnRevision", null, "51501", "Envío"));

        // 8. Coordinador de otra carrera y coordinador sin IdSigafi -> UnauthorizedAccessException
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => sut.CambiarEstadoAsync(51501, "RevisadoCoord", null, "51502", "Ok"));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => sut.CambiarEstadoAsync(51501, "RevisadoCoord", null, "51503", "Ok"));
    }
}
