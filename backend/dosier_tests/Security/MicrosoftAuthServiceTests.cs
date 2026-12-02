using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Threading.Tasks;
using Xunit;
using Moq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using dosier_application.Security;
using dosier_application.Security.DTOs;
using dosier_domain.Identity.Entities;
using dosier_infrastructure.Security;
using dosier_infrastructure.data.models;

namespace dosier_tests.Security;

public class MicrosoftAuthServiceTests
{
    private static DosierContext CreateInMemoryContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<DosierContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new DosierContext(options);
    }

    private static IServiceProvider CreateServiceProvider(IAuthService authService)
    {
        var services = new ServiceCollection();
        services.AddScoped(_ => authService);
        return services.BuildServiceProvider();
    }

    private static IHostEnvironment CreateEnvironment(string environmentName)
    {
        var env = new Mock<IHostEnvironment>();
        env.SetupGet(e => e.EnvironmentName).Returns(environmentName);
        return env.Object;
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MicrosoftSSO")]
    public async Task LoginWithMicrosoft_MockEmailEnProduccion_DebeRechazarYAuditar()
    {
        using var context = CreateInMemoryContext(nameof(LoginWithMicrosoft_MockEmailEnProduccion_DebeRechazarYAuditar));
        context.Users.Add(new User
        {
            IdUsuario = 1,
            IdSigafi = "1712345678",
            Nombre = "Docente Real",
            EmailInstitucional = "docente@istpet.edu.ec",
            TablaSigafi = "profesor",
            Activo = true
        });
        await context.SaveChangesAsync();

        var auditMock = new Mock<IAuditService>();
        var authMock = new Mock<IAuthService>();
        var config = new ConfigurationBuilder().Build();

        var sut = new MicrosoftAuthService(
            context,
            config,
            auditMock.Object,
            CreateServiceProvider(authMock.Object),
            CreateEnvironment(Environments.Production));

        var result = await sut.LoginWithMicrosoftAsync(new MicrosoftLoginRequest
        {
            IdToken = "mock-email:docente@istpet.edu.ec:Docente Real"
        });

        Assert.Null(result);
        auditMock.Verify(
            a => a.LogActionAsync(0, "LOGIN_DENIED", It.Is<string>(s => s.Contains("mock-email")), "SEGURIDAD", It.IsAny<string?>(), It.IsAny<string?>()),
            Times.Once);
        authMock.Verify(a => a.GetAuthResponseForUserByIdAsync(It.IsAny<int>()), Times.Never);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MicrosoftSSO")]
    public async Task LoginWithMicrosoft_MockEmailEnDesarrolloConMayusculas_DebeAutenticarUsuario()
    {
        using var context = CreateInMemoryContext(nameof(LoginWithMicrosoft_MockEmailEnDesarrolloConMayusculas_DebeAutenticarUsuario));
        context.Users.Add(new User
        {
            IdUsuario = 7,
            IdSigafi = "1712345678",
            Nombre = "Docente Desarrollo",
            EmailInstitucional = "docente.dev@istpet.edu.ec",
            TablaSigafi = "profesor",
            Activo = true
        });
        await context.SaveChangesAsync();

        var auditMock = new Mock<IAuditService>();
        var authMock = new Mock<IAuthService>();
        authMock.Setup(a => a.GetAuthResponseForUserByIdAsync(7))
            .ReturnsAsync(new AuthResponse
            {
                IdUsuario = 7,
                IdReferencia = "1712345678",
                NombreCompleto = "Docente Desarrollo",
                Role = "DOSIER_DOCENTE",
                Token = "jwt-ok"
            });

        var sut = new MicrosoftAuthService(
            context,
            new ConfigurationBuilder().Build(),
            auditMock.Object,
            CreateServiceProvider(authMock.Object),
            CreateEnvironment(Environments.Development));

        var result = await sut.LoginWithMicrosoftAsync(new MicrosoftLoginRequest
        {
            IdToken = "mock-email:DOCENTE.DEV@ISTPET.EDU.EC:Docente Desarrollo"
        });

        Assert.NotNull(result);
        Assert.Equal(7, result!.IdUsuario);
        Assert.Equal("jwt-ok", result.Token);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MicrosoftSSO")]
    public async Task LoginWithMicrosoft_UsuarioAlumno_DebeBloquearAcceso()
    {
        using var context = CreateInMemoryContext(nameof(LoginWithMicrosoft_UsuarioAlumno_DebeBloquearAcceso));
        context.Users.Add(new User
        {
            IdUsuario = 9,
            IdSigafi = "1799999999",
            Nombre = "Estudiante",
            EmailInstitucional = "estudiante@istpet.edu.ec",
            TablaSigafi = "alumno",
            Activo = true
        });
        await context.SaveChangesAsync();

        var auditMock = new Mock<IAuditService>();
        var authMock = new Mock<IAuthService>();

        var sut = new MicrosoftAuthService(
            context,
            new ConfigurationBuilder().Build(),
            auditMock.Object,
            CreateServiceProvider(authMock.Object),
            CreateEnvironment(Environments.Development));

        var result = await sut.LoginWithMicrosoftAsync(new MicrosoftLoginRequest
        {
            IdToken = "mock-email:estudiante@istpet.edu.ec:Estudiante"
        });

        Assert.Null(result);
        auditMock.Verify(
            a => a.LogActionAsync(9, "LOGIN_DENIED", It.IsAny<string>(), "SEGURIDAD", It.IsAny<string?>(), It.IsAny<string?>()),
            Times.Once);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MicrosoftSSO")]
    public async Task LoginWithMicrosoft_TokenRealSinClientIdConfigurado_DebeFallarYAuditar()
    {
        using var context = CreateInMemoryContext(nameof(LoginWithMicrosoft_TokenRealSinClientIdConfigurado_DebeFallarYAuditar));
        var auditMock = new Mock<IAuditService>();
        var authMock = new Mock<IAuthService>();

        var sut = new MicrosoftAuthService(
            context,
            new ConfigurationBuilder().Build(),
            auditMock.Object,
            CreateServiceProvider(authMock.Object),
            CreateEnvironment(Environments.Production));

        var result = await sut.LoginWithMicrosoftAsync(new MicrosoftLoginRequest
        {
            IdToken = "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.sig"
        });

        Assert.Null(result);
        auditMock.Verify(
            a => a.LogActionAsync(0, "LOGIN_FAILED", It.Is<string>(s => s.Contains("ClientId")), "SEGURIDAD", It.IsAny<string?>(), It.IsAny<string?>()),
            Times.Once);
    }

    [Fact]
    [Trait("Category", "Unit")]
    [Trait("Feature", "MicrosoftSSO")]
    public void MicrosoftLoginRequest_DeserializaSnakeCaseYCamelCaseBajoPoliticaGlobal()
    {
        var options = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
            PropertyNameCaseInsensitive = true
        };

        var fromSnake = JsonSerializer.Deserialize<MicrosoftLoginRequest>("{\"id_token\":\"token-snake\"}", options);
        var fromCamel = JsonSerializer.Deserialize<MicrosoftLoginRequest>("{\"idToken\":\"token-camel\"}", options);

        Assert.NotNull(fromSnake);
        Assert.Equal("token-snake", fromSnake!.IdToken);
        Assert.NotNull(fromCamel);
        Assert.Equal("token-camel", fromCamel!.IdToken);
    }
}
