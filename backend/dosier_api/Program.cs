// =============================================================================
// DOSIER API (.NET 8 Clean Architecture) - ISTPET Enterprise Web API
// =============================================================================
using Microsoft.EntityFrameworkCore;
using dosier_infrastructure.Collaboration;
using dosier_infrastructure.Security;
using dosier_application.Calendario;
using dosier_infrastructure.Calendario;
using dosier_application.Common.Interfaces;
using dosier_infrastructure.Common;
using dosier_application.Common;
using dosier_api.Controllers;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using FluentValidation;
using FluentValidation.AspNetCore;
// DOSIER Document Engine
using Dosier.Infrastructure.Common.Documents.Engine;
using Dosier.Infrastructure.Common.Documents.Providers;
using Dosier.Application.Common.Documents;
using Dosier.Infrastructure.Common.Documents;
// DOSIER Firma
using dosier_application.Signatures;
using dosier_infrastructure.Signatures;
using System.Net;
using Microsoft.AspNetCore.Identity;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddHttpContextAccessor();
builder.Services.AddMemoryCache();
builder.Services.AddHealthChecks();

// 1. Configurar CORS dinámico (Para React, SignalR, móvil, red local y producción)
var frontendUrl = builder.Configuration["FrontendUrl"] ?? builder.Configuration["App:FrontendUrl"] ?? builder.Configuration["Email:FrontendUrl"];
var configuredOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("Dosier_policy", policy =>
    {
        policy.SetIsOriginAllowed(origin =>
        {
            if (string.IsNullOrWhiteSpace(origin)) return false;

            if (Uri.TryCreate(origin, UriKind.Absolute, out var uri))
            {
                // 1. Permitir siempre localhost y 127.0.0.1 en cualquier puerto
                if (uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
                    uri.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }

                // 2. Permitir solicitudes si provienen del mismo host u origen configurado en FrontendUrl
                if (!string.IsNullOrWhiteSpace(frontendUrl) &&
                    Uri.TryCreate(frontendUrl, UriKind.Absolute, out var frontUri))
                {
                    if (uri.Host.Equals(frontUri.Host, StringComparison.OrdinalIgnoreCase) ||
                        origin.TrimEnd('/').Equals(frontendUrl.TrimEnd('/'), StringComparison.OrdinalIgnoreCase))
                    {
                        return true;
                    }
                }

                // 3. Permitir dominios Cloudflare Tunnel y dominios de producción institucionales
                if (uri.Host.EndsWith(".trycloudflare.com", StringComparison.OrdinalIgnoreCase) ||
                    uri.Host.Equals("trycloudflare.com", StringComparison.OrdinalIgnoreCase) ||
                    uri.Host.EndsWith("doicela.dev", StringComparison.OrdinalIgnoreCase) ||
                    uri.Host.EndsWith("jorgedoicela.com", StringComparison.OrdinalIgnoreCase) ||
                    uri.Host.EndsWith("istpet.edu.ec", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }

                // 4. Permitir conexiones desde redes locales privadas (Wi-Fi, LAN, teléfonos u otras PCs)
                if (IPAddress.TryParse(uri.Host, out var ip))
                {
                    var bytes = ip.GetAddressBytes();
                    if (bytes.Length == 4)
                    {
                        // 192.168.x.x
                        if (bytes[0] == 192 && bytes[1] == 168) return true;
                        // 10.x.x.x
                        if (bytes[0] == 10) return true;
                        // 172.16.x.x - 172.31.x.x
                        if (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) return true;
                    }
                }
            }

            // 5. Permitir cualquier origen explícito listado en Cors:AllowedOrigins
            if (configuredOrigins.Any(o => o.TrimEnd('/').Equals(origin.TrimEnd('/'), StringComparison.OrdinalIgnoreCase)))
            {
                return true;
            }

            return false;
        })
        .AllowAnyHeader()
        .AllowAnyMethod()
        .WithExposedHeaders("Content-Disposition")
        .AllowCredentials(); // Obligatorio para SignalR
    });
});

// 1.1 Configurar Autenticación JWT y Cookies (SSO Stateless Compartido)
var jwtSettings = builder.Configuration.GetSection("JWTSettings");
var secret = jwtSettings["Secret"];
if (string.IsNullOrWhiteSpace(secret))
{
    secret = builder.Configuration["Jwt:Secret"];
}
if (string.IsNullOrWhiteSpace(secret))
{
    throw new InvalidOperationException("La clave JWT no está configurada. Defina JWTSettings:Secret o Jwt:Secret en la configuración del entorno.");
}
var key = Encoding.UTF8.GetBytes(secret);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = false;
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwtSettings["Issuer"] ?? "auth_global_istpet",
        ValidAudience = jwtSettings["Audience"] ?? "all",
        IssuerSigningKey = new SymmetricSecurityKey(key),
        ClockSkew = TimeSpan.Zero
    };

    // Configuración para leer el JWT desde cookie (DOSIER Local), Authorization Header o Query String (SignalR WebSockets)
    options.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
            {
                context.Token = accessToken;
                return Task.CompletedTask;
            }

            context.Token = context.Request.Cookies["dosier_auth"];
            if (string.IsNullOrEmpty(context.Token))
            {
                var authHeader = context.Request.Headers["Authorization"].ToString();
                if (authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                {
                    context.Token = authHeader.Substring("Bearer ".Length).Trim();
                }
            }
            return Task.CompletedTask;
        }
    };
});

// 2. Configurar JSON en snake_case y FluentValidation
// ⚠️ ADVERTENCIA DE NOMENCLATURA (API-Frontend Binding):
// - El backend expone de forma global JSON serializado en `snake_case` (JsonNamingPolicy.SnakeCaseLower).
// - El frontend (React) consume estas propiedades directamente en `snake_case` (ej: `nombre_completo`).
// - NO cambie esta política global a camelCase sin realizar un refactor completo de las claves en el frontend.
// - Nota: Algunas propiedades dinámicas (ej. snapshots, esquemas Scriban) usan fallbacks locales en el
//   frontend (ej. `data_snapshot_json || dataSnapshotJson`) para tolerar discrepancias de serialización.
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower;
        options.JsonSerializerOptions.PropertyNameCaseInsensitive = true;
    })
    .ConfigureApiBehaviorOptions(options =>
    {
        // 🔒 PRODUCTION-LOCK ACTIVADO 🔒
        // Activamos la validación automática para retornar 400 Bad Request en payloads inválidos.
        options.SuppressModelStateInvalidFilter = false;
    });

// Registrar todos los validadores del ensamblado de Application
builder.Services.AddFluentValidationAutoValidation();
builder.Services.AddValidatorsFromAssemblyContaining<dosier_application.Security.Validators.LoginRequestValidator>();

// Registrar MediatR para manejar Commands y Queries en dosier_application y dosier_infrastructure
builder.Services.AddMediatR(cfg => cfg.RegisterServicesFromAssemblies(
    typeof(dosier_application.Security.IAuthService).Assembly,
    typeof(dosier_infrastructure.Calendario.CalendarioService).Assembly
));

// 3. Agregar SignalR con límites ampliados para soportar transporte de imágenes Base64 en CoWork
builder.Services.AddSignalR(options =>
{
    options.EnableDetailedErrors = true;
    options.MaximumReceiveMessageSize = 2 * 1024 * 1024; // 2 Megabytes (Seguridad DoS)
});

// Infrastructure Services
builder.Services.AddSingleton<dosier_application.Common.IAppUrlService, dosier_infrastructure.Common.AppUrlService>();
builder.Services.AddScoped<dosier_infrastructure.Security.IFirmaElectronicaService, dosier_infrastructure.Security.FirmaElectronicaService>();
builder.Services.AddScoped<dosier_application.Academico.IPeriodoInstitucionalResolver, dosier_infrastructure.Academico.PeriodoInstitucionalResolver>();
builder.Services.AddScoped<dosier_infrastructure.Academico.CatalogoAcademicoResolver>();
builder.Services.AddScoped<dosier_application.Academico.ICatalogoAcademicoResolver>(sp => sp.GetRequiredService<dosier_infrastructure.Academico.CatalogoAcademicoResolver>());
builder.Services.AddScoped<dosier_application.Academico.ICarreraInstitucionalResolver>(sp => sp.GetRequiredService<dosier_infrastructure.Academico.CatalogoAcademicoResolver>());
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IAutoridadCurricularResolver, dosier_infrastructure.Curriculum.AutoridadCurricularResolver>();
builder.Services.AddScoped<dosier_application.Academico.IAsignaturasDocenteService, dosier_infrastructure.Academico.AsignaturasDocenteService>();
builder.Services.AddScoped<dosier_application.Academico.IAcademicContextResolver, dosier_infrastructure.Academico.AcademicContextResolver>();

// DOSIER Firma
builder.Services.AddSingleton<SignatureHashService>();
builder.Services.AddSingleton<SignatureStamper>();
builder.Services.AddScoped<dosier_infrastructure.Signatures.Subservices.ISignatureProfileSubservice, dosier_infrastructure.Signatures.Subservices.SignatureProfileSubservice>();
builder.Services.AddScoped<dosier_infrastructure.Signatures.Subservices.IDosierInternalSignerSubservice, dosier_infrastructure.Signatures.Subservices.DosierInternalSignerSubservice>();
builder.Services.AddScoped<dosier_infrastructure.Signatures.Subservices.IP12SignatureSubservice, dosier_infrastructure.Signatures.Subservices.P12SignatureSubservice>();
builder.Services.AddScoped<dosier_infrastructure.Signatures.Subservices.ISignatureVerificationSubservice, dosier_infrastructure.Signatures.Subservices.SignatureVerificationSubservice>();
builder.Services.AddScoped<dosier_infrastructure.Signatures.Subservices.ISignatureRevocationSubservice, dosier_infrastructure.Signatures.Subservices.SignatureRevocationSubservice>();
builder.Services.AddScoped<IDosierSignatureService, DosierSignatureService>();
builder.Services.AddSingleton<IPasswordHasher<object>, PasswordHasher<object>>();

// Authorization Logic (PBAC)
builder.Services.AddScoped<Microsoft.AspNetCore.Authorization.IAuthorizationHandler, PermissionHandler>();

builder.Services.AddAuthorization(options =>
{
    // Registrar automáticamente todas las constantes de Permissions como políticas
    var permissionFields = typeof(dosier_domain.Identity.Enums.Permissions)
        .GetFields(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.FlattenHierarchy)
        .Where(f => f.IsLiteral && !f.IsInitOnly);

    foreach (var field in permissionFields)
    {
        var permissionValue = field.GetValue(null)?.ToString();
        if (permissionValue != null)
        {
            options.AddPolicy(permissionValue, policy =>
                policy.Requirements.Add(new PermissionRequirement(permissionValue)));
        }
    }
});

// ── DOSIER Document Engine ──────────────────────────────────────
// Motor principal: genera, combina y audita todos los documentos institucionales
builder.Services.AddScoped<IDocumentEngine, DocumentEngine>();

// Proveedores de Bloques Dinámicos (Arquitectura de Plugins - Escaneo Automático)
var providerInterfaceType = typeof(IDocumentBlockProvider);
var providerTypes = typeof(Program).Assembly.GetTypes()
    .Where(t => providerInterfaceType.IsAssignableFrom(t) && !t.IsInterface && !t.IsAbstract);

foreach (var type in providerTypes)
{
    builder.Services.AddTransient(typeof(IDocumentBlockProvider), type);
}

builder.Services.AddScoped<IDocumentTemplateRepository, DocumentTemplateRepository>();
builder.Services.AddScoped<IDocumentAuditRepository, DocumentAuditRepository>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentInstanceService, Dosier.Infrastructure.Common.Documents.DocumentInstanceService>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentAccessPolicy, Dosier.Infrastructure.Common.Documents.DocumentAccessPolicy>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentWorkflowService, Dosier.Infrastructure.Common.Documents.DocumentWorkflowService>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentPortfolioService, Dosier.Infrastructure.Common.Documents.DocumentPortfolioService>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentValidator, Dosier.Infrastructure.Common.Documents.Validators.PeaCacesValidator>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentValidator, Dosier.Infrastructure.Common.Documents.Validators.PlanAnaliticoValidator>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentVerificationService, Dosier.Infrastructure.Common.Documents.DocumentVerificationService>();
builder.Services.AddScoped<Dosier.Application.Common.Documents.IDocumentTemplateAdminService, Dosier.Infrastructure.Common.Documents.DocumentTemplateAdminService>();
builder.Services.AddScoped<IDocumentDataOrchestrator, DocumentDataOrchestrator>();
builder.Services.AddScoped<IDocumentDataProvider, Dosier.Infrastructure.Common.Documents.Providers.PeaDocumentDataProvider>();
builder.Services.AddScoped<IDocumentDataProvider, Dosier.Infrastructure.Common.Documents.Providers.ExpedienteDocumentDataProvider>();
builder.Services.AddSingleton<Dosier.Infrastructure.Common.Storage.IFileStorageService, Dosier.Infrastructure.Common.Storage.LocalFileStorageService>();
// ─────────────────────────────────────────────────────────────────────────────

// Application Services (Modular Monolith)
builder.Services.AddScoped<dosier_application.Security.ITokenService, dosier_infrastructure.Security.TokenService>();
builder.Services.AddScoped<dosier_application.Security.IPasswordService, dosier_infrastructure.Security.PasswordService>();
builder.Services.AddScoped<dosier_application.Security.IRbacService, dosier_infrastructure.Security.RbacService>();
builder.Services.AddScoped<dosier_application.Security.IMicrosoftAuthService, dosier_infrastructure.Security.MicrosoftAuthService>();
builder.Services.AddScoped<dosier_application.Security.IPasswordRecoveryService, dosier_infrastructure.Security.PasswordRecoveryService>();
builder.Services.AddScoped<dosier_application.Security.IAuthService, dosier_infrastructure.Security.AuthService>();
builder.Services.AddScoped<dosier_application.Security.IAdminService, dosier_infrastructure.Security.AdminService>();
builder.Services.AddScoped<dosier_application.Common.Notifications.INotificationService, dosier_infrastructure.Common.Notifications.NotificationService>();
builder.Services.AddScoped<dosier_infrastructure.Common.Notifications.EmailMasterLayoutRenderer>();
builder.Services.AddScoped<dosier_infrastructure.Common.Notifications.IEmailTemplateService, dosier_infrastructure.Common.Notifications.EmailTemplateService>();
builder.Services.AddScoped<dosier_application.Feedback.IFeedbackService, dosier_infrastructure.Feedback.FeedbackService>();
builder.Services.AddScoped<dosier_application.Help.IHelpVideosService, dosier_infrastructure.Help.HelpVideosService>();
builder.Services.AddScoped<dosier_infrastructure.Common.Notifications.IEmailSenderSubservice, dosier_infrastructure.Common.Notifications.EmailSenderSubservice>();
builder.Services.AddScoped<dosier_application.Common.Notifications.IEmailEngineService, dosier_infrastructure.Common.Notifications.EmailEngineService>();
// Notificación Drivers
builder.Services.AddScoped<dosier_application.Common.Notifications.INotificationDriver, dosier_infrastructure.Common.Notifications.SignalRDriver>();
builder.Services.AddScoped<dosier_application.Common.Notifications.INotificationDriver, dosier_infrastructure.Common.Notifications.EmailDriver>();

builder.Services.AddScoped<dosier_application.Calendario.ICalendarioService, dosier_infrastructure.Calendario.CalendarioService>();
builder.Services.AddScoped<IAIAssistantService, AIAssistantService>();
builder.Services.AddScoped<dosier_application.Security.IAuditService, dosier_infrastructure.Security.AuditService>();
builder.Services.AddScoped<dosier_application.Security.ILopdpService, dosier_infrastructure.Security.LopdpService>();
builder.Services.AddScoped<dosier_application.Common.Interfaces.ICatalogsService, dosier_infrastructure.Common.CatalogsService>();
builder.Services.AddScoped<dosier_application.Collaboration.Interfaces.ICollaborationService, dosier_infrastructure.Collaboration.CollaborationService>();
builder.Services.AddScoped<dosier_application.Common.Interfaces.IReportsService, dosier_infrastructure.Common.ReportsService>();

// Gobernanza Curricular y Antecedentes Institucionales (CES / CACES / ISTPET)
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.INormativaService, dosier_infrastructure.Curriculum.NormativaService>();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IPerfilEgresoService, dosier_infrastructure.Curriculum.PerfilEgresoService>();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IGestionCarreraService, dosier_infrastructure.Curriculum.GestionCarreraService>();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IExpedienteCurricularService, dosier_infrastructure.Curriculum.ExpedienteCurricularService>();

// Servicios Curriculares Oficiales ISTPET (Programa de Estudio de la Asignatura - PEA)
builder.Services.AddDataProtection();
builder.Services.AddHttpClient();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.ICurriculumCatalogService, dosier_infrastructure.Curriculum.CurriculumCatalogService>();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IPeaService, dosier_infrastructure.Curriculum.PeaService>();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IDossierExportService, dosier_infrastructure.Curriculum.DossierExportService>();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IPeaAiAssistantService, dosier_infrastructure.Curriculum.PeaAiAssistantService>();
builder.Services.AddScoped<dosier_application.Curriculum.Interfaces.IPeaDocumentExtractorService, dosier_infrastructure.Curriculum.PeaDocumentExtractorService>();

builder.Services.AddSingleton<dosier_api.Services.CalendarioAlertasJob>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<dosier_api.Services.CalendarioAlertasJob>());
builder.Services.AddSingleton<dosier_api.Services.DocumentGarbageCollectorBackgroundService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<dosier_api.Services.DocumentGarbageCollectorBackgroundService>());
builder.Services.AddSingleton<dosier_api.Services.EmailBackgroundProcessorService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<dosier_api.Services.EmailBackgroundProcessorService>());
builder.Services.AddSingleton<dosier_api.Services.EmailBounceListenerService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<dosier_api.Services.EmailBounceListenerService>());

// 3. DATABASE CONNECTION
var connectionString = builder.Configuration.GetConnectionString("default_connection");


if (!string.IsNullOrEmpty(connectionString))
{
    // Usamos una versión fija para evitar que AutoDetect falle si la red parpadea y habilitamos resiliencia transitoria
    var serverVersion = new MySqlServerVersion(new Version(8, 0, 31));
    builder.Services.AddDbContext<dosier_infrastructure.data.models.DosierContext>(options =>
        options.UseMySql(connectionString, serverVersion, mysqlOptions =>
        {
            mysqlOptions.EnableRetryOnFailure(
                maxRetryCount: 5,
                maxRetryDelay: TimeSpan.FromSeconds(5),
                errorNumbersToAdd: null
            );
            mysqlOptions.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery);
        }));
}

// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    var xmlFile = $"{System.Reflection.Assembly.GetExecutingAssembly().GetName().Name}.xml";
    var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFile);
    if (File.Exists(xmlPath))
    {
        c.IncludeXmlComments(xmlPath);
    }

    // Configurar soporte para JWT Bearer Token en la UI de Swagger
    c.AddSecurityDefinition("Bearer", new Microsoft.OpenApi.Models.OpenApiSecurityScheme
    {
        Description = "JWT Authorization header usando el esquema Bearer. Ejemplo: \"Bearer {token}\"",
        Name = "Authorization",
        In = Microsoft.OpenApi.Models.ParameterLocation.Header,
        Type = Microsoft.OpenApi.Models.SecuritySchemeType.ApiKey,
        Scheme = "Bearer"
    });

    c.AddSecurityRequirement(new Microsoft.OpenApi.Models.OpenApiSecurityRequirement
    {
        {
            new Microsoft.OpenApi.Models.OpenApiSecurityScheme
            {
                Reference = new Microsoft.OpenApi.Models.OpenApiReference
                {
                    Type = Microsoft.OpenApi.Models.ReferenceType.SecurityScheme,
                    Id = "Bearer"
                },
                Scheme = "oauth2",
                Name = "Bearer",
                In = Microsoft.OpenApi.Models.ParameterLocation.Header,
            },
            new List<string>()
        }
    });
});

var app = builder.Build();

// Auto-Seeder de Plantillas de Documentos y Vistas del Sistema con Resiliencia de Conexión a MySQL
using (var scope = app.Services.CreateScope())
{
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    var dbContext = scope.ServiceProvider.GetRequiredService<dosier_infrastructure.data.models.DosierContext>();
    var env = scope.ServiceProvider.GetRequiredService<IHostEnvironment>();

    int retries = 0;
    const int maxRetries = 10;
    while (retries < maxRetries)
    {
        try
        {
            if (await dbContext.Database.CanConnectAsync())
            {
                var resolvedId = await dbContext.ResolveSystemIdFromDatabaseAsync();
                logger.LogInformation("DOSIER MultiSystem: id_sistema resuelto desde rbac_sistema = {IdSistema}", resolvedId);
                await DocumentTemplateSeeder.SeedTemplatesAsync(dbContext, env, logger);
                break;
            }
        }
        catch (Exception ex)
        {
            retries++;
            logger.LogWarning("DOSIER Seeder: Esperando conexion a MySQL (Intento {Retries}/{MaxRetries})... Detalle: {Error}", retries, maxRetries, ex.Message);
            await Task.Delay(2000);
        }
    }
}

    // Use Global Exception Middleware
    app.UseMiddleware<dosier_api.Middleware.ExceptionMiddleware>();

    // 1. CORS debe ser lo primero, antes de cualquier redirección o autenticación
    app.UseCors("Dosier_policy");

    // Configure the HTTP request pipeline.
    if (app.Environment.IsDevelopment() || true) // Habilitar Swagger siempre por ahora
    {
        app.UseSwagger();
        app.UseSwaggerUI();
    }

    app.UseAuthentication();
    app.UseAuthorization();
    app.MapControllers();

    // SignalR Hubs (Unificado)
    app.MapHub<CollaborationHub>("/hubs/collaboration");
    app.MapHub<dosier_infrastructure.Common.Notifications.Hubs.NotificationHub>("/hubs/notifications");

    app.MapHealthChecks("/health/live").AllowAnonymous();
    app.MapGet("/api/ping", () => Results.Ok(new { status = "healthy", timestamp = DateTime.UtcNow }));

app.Run();

