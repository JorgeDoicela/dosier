using System.Text.Json;
using dosier_application.Signatures;
using dosier_domain.Signatures;
using dosier_infrastructure.data.models;
using Dosier.Domain.Common.Documents;
using Dosier.Infrastructure.Common.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace dosier_infrastructure.Signatures.Subservices;

public class DosierInternalSignerSubservice : IDosierInternalSignerSubservice
{
    private readonly DosierContext _context;
    private readonly SignatureHashService _hashService;
    private readonly SignatureStamper _stamper;
    private readonly IConfiguration _config;
    private readonly IFileStorageService _storageService;
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<DosierInternalSignerSubservice> _logger;
    private readonly dosier_application.Common.IAppUrlService _appUrlService;

    public DosierInternalSignerSubservice(
        DosierContext context,
        SignatureHashService hashService,
        SignatureStamper stamper,
        IConfiguration config,
        IFileStorageService storageService,
        IServiceProvider serviceProvider,
        ILogger<DosierInternalSignerSubservice> logger,
        dosier_application.Common.IAppUrlService appUrlService)
    {
        _context = context;
        _hashService = hashService;
        _stamper = stamper;
        _config = config;
        _storageService = storageService;
        _serviceProvider = serviceProvider;
        _logger = logger;
        _appUrlService = appUrlService;
    }

    public async Task<SignatureResultDto> SignDocumentAsync(
        int idUsuario,
        string ipAddress,
        string userAgent,
        SignDocumentDto dto)
    {
        // 1. Verificar contraseña DOSIER (re-autenticación para no repudio)
        var user = await _context.Users.FirstOrDefaultAsync(u => u.IdUsuario == idUsuario)
            ?? throw new UnauthorizedAccessException("Usuario no encontrado.");

        var skipAuth = _config.GetValue<bool>("Firma:SkipCertificateValidation");

        if (skipAuth)
        {
            var env = _config["ASPNETCORE_ENVIRONMENT"] ?? _config["Environment"] ?? "Production";
            if (!env.Equals("Development", StringComparison.OrdinalIgnoreCase))
            {
                _logger.LogError("[DOSIER Firma] CRÍTICO: Firma:SkipCertificateValidation=true en entorno '{Env}'. La re-autenticación está desactivada.", env);
                throw new InvalidOperationException("Configuración de seguridad inválida en producción. Contacte al administrador del sistema.");
            }
            _logger.LogWarning("[DOSIER Firma] ADVERTENCIA: Firma:SkipCertificateValidation=true — modo de desarrollo, sin verificación de contraseña.");
        }

        // Si se suministra contraseña se valida formalmente; si se omite, se autoriza por sesión activa.
        if (!skipAuth && !string.IsNullOrWhiteSpace(dto.Password))
        {
            if (string.IsNullOrWhiteSpace(user.Contrasenia))
                throw new UnauthorizedAccessException("El usuario no tiene contraseña configurada.");

            bool isPasswordCorrect = false;
            try
            {
                if (BCrypt.Net.BCrypt.Verify(dto.Password, user.Contrasenia))
                {
                    isPasswordCorrect = true;
                }
            }
            catch
            {
                if (user.Contrasenia == dto.Password)
                {
                    isPasswordCorrect = true;
                    try
                    {
                        user.Contrasenia = BCrypt.Net.BCrypt.HashPassword(dto.Password, 11);
                    }
                    catch { /* ignorar fallos de hash en caliente */ }
                }
            }

            if (!isPasswordCorrect)
            {
                _logger.LogWarning("[DOSIER Firma] Intento de firma fallido — contraseña incorrecta. Usuario {Id}", idUsuario);

                var failAudit = new DocAuditAdmin
                {
                    IdUsuarioAdmin = idUsuario,
                    IdUsuarioAfectado = idUsuario,
                    Accion = SignatureAuditEvent.SignatureFailed.ToString(),
                    Modulo = "Signatures",
                    Detalle = $"Intento de firma fallido para el documento {dto.DocumentoUuid}: contraseña incorrecta.",
                    IpOrigen = ipAddress,
                    UserAgent = userAgent,
                    Fecha = DateTime.UtcNow
                };
                _context.DocAuditAdmin.Add(failAudit);
                await _context.SaveChangesAsync();

                throw new UnauthorizedAccessException("Contraseña incorrecta. La firma requiere verificación de identidad.");
            }
        }

        var nombreUsuario = user.Nombre ?? user.IdSigafi ?? "Usuario DOSIER";
        var cedulaUsuario = user.IdSigafi;

        // 2. Verificar que el documento existe y es accesible (buscando por Uuid de Instancia o Uuid de Entidad)
        var instancia = await _context.DocumentInstances
            .FirstOrDefaultAsync(d => d.Uuid == dto.DocumentoUuid)
            ?? await _context.DocumentInstances
            .OrderByDescending(d => d.CreatedAt)
            .FirstOrDefaultAsync(d => d.EntityUuid == dto.DocumentoUuid)
            ?? throw new KeyNotFoundException($"Documento '{dto.DocumentoUuid}' no encontrado.");

        // 3. Verificar que el perfil de firma está configurado o auto-crear perfil base institucional
        var perfilCheck = await _context.DocUserSignaturePerfiles
            .FirstOrDefaultAsync(p => p.IdUsuario == idUsuario);

        if (perfilCheck is null || !perfilCheck.EsConfigurado)
        {
            var parts = (user.Nombre ?? "Docente").Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var initialInitials = parts.Length > 0 ? string.Concat(parts.Take(2).Select(p => char.ToUpper(p[0]))) : "IST";

            if (perfilCheck is null)
            {
                perfilCheck = new DocUserSignaturePerfil
                {
                    IdUsuario = idUsuario,
                    EsConfigurado = true,
                    Cargo = "Docente Titular",
                    Departamento = "ISTPET",
                    Iniciales = initialInitials,
                    CreadoEn = DateTime.UtcNow,
                    ActualizadoEn = DateTime.UtcNow
                };
                _context.DocUserSignaturePerfiles.Add(perfilCheck);
            }
            else
            {
                perfilCheck.EsConfigurado = true;
                perfilCheck.Cargo = string.IsNullOrWhiteSpace(perfilCheck.Cargo) ? "Docente Titular" : perfilCheck.Cargo;
                perfilCheck.Departamento = string.IsNullOrWhiteSpace(perfilCheck.Departamento) ? "ISTPET" : perfilCheck.Departamento;
                perfilCheck.Iniciales = string.IsNullOrWhiteSpace(perfilCheck.Iniciales) ? initialInitials : perfilCheck.Iniciales;
                perfilCheck.ActualizadoEn = DateTime.UtcNow;
            }

            await _context.SaveChangesAsync();
        }

        // 4. Verificar firma existente o permitir re-firma si el proyecto fue devuelto a corrección
        var existingFirmas = await _context.DocDocumentoFirmas
            .Where(f => (f.DocumentoUuid == instancia.Uuid || f.DocumentoUuid == instancia.EntityUuid)
                     && (f.FirmanteId == idUsuario.ToString() || f.FirmanteId == $"USR-{idUsuario}")
                     && f.TipoFirma == "DOSIER"
                     && f.EsValida)
            .ToListAsync();

        if (existingFirmas.Any())
        {
            var pea = await _context.DocPeas.FirstOrDefaultAsync(p => p.Uuid == instancia.EntityUuid);
            var stateLower = (pea?.Estado ?? instancia.State.ToString()).ToLower().Trim();
            var isFinalLockedState = stateLower == "aprobado" || stateLower == "revisadoacad" || stateLower == "finalizado" || stateLower == "signed";
            var isCorrectionMode = !isFinalLockedState || stateLower.Contains("observ") || stateLower == "borrador";

            if (isCorrectionMode)
            {
                foreach (var f in existingFirmas)
                {
                    f.EsValida = false;
                }
                await _context.SaveChangesAsync();
            }
            else
            {
                var failAudit = new DocAuditAdmin
                {
                    IdUsuarioAdmin = idUsuario,
                    IdUsuarioAfectado = idUsuario,
                    Accion = SignatureAuditEvent.SignatureFailed.ToString(),
                    Modulo = "Signatures",
                    Detalle = $"Intento de firma fallido para el documento {dto.DocumentoUuid}: ya existe una firma activa de este usuario.",
                    IpOrigen = ipAddress,
                    UserAgent = userAgent,
                    Fecha = DateTime.UtcNow
                };
                _context.DocAuditAdmin.Add(failAudit);
                await _context.SaveChangesAsync();

                throw new InvalidOperationException("Ya existe una firma DOSIER válida de este usuario en el documento.");
            }
        }

        // 5. Obtener el PDF actual del documento
        var pdfBytes = await GetPdfBytesFromInstanceAsync(instancia);

        // 6. Calcular el hash del PDF
        var docHash = SignatureHashService.ComputeSha256(pdfBytes);
        var firmaCode = SignatureHashService.GenerateFirmaCode();
        var firmadoEn = DateTime.UtcNow;

        // 7. Calcular el HMAC
        var firmanteIdStr = $"USR-{idUsuario}";
        var hmacHash = _hashService.GenerateHmac(
            docHash, firmanteIdStr, firmadoEn, firmaCode);

        // 8. Obtener perfil para estampar la imagen de firma
        var perfil = await _context.DocUserSignaturePerfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.IdUsuario == idUsuario);

        var firmaImagenB64 = await GetFirmaBase64Async(perfil?.FirmaImagenB64);

        var estiloSello = SignatureStamper.ResolveEffectiveStampStyle(
            perfil?.TipoSello,
            dto.RolFirmante,
            !string.IsNullOrWhiteSpace(firmaImagenB64));

        // 9. Estampar el bloque visual en el PDF
        var verificationUrl = _appUrlService.BuildFrontendUrl($"/verificacion/{firmaCode}");

        var pdfFirmado = _stamper.StampSignatureBlock(
            pdfBytes: pdfBytes,
            nombreFirmante: nombreUsuario,
            cedula: cedulaUsuario,
            cargo: perfil?.Cargo ?? dto.RolFirmante,
            departamento: perfil?.Departamento,
            rolEnDocumento: dto.RolFirmante,
            firmaCode: firmaCode,
            firmaImagenB64: firmaImagenB64,
            verificationUrl: verificationUrl,
            firmadoEn: firmadoEn,
            estiloSello: estiloSello);

        // 10. Iniciar transacción explícita de EF Core
        using var transaction = await _context.Database.BeginTransactionAsync();
        string? pdfPath = null;

        try
        {
            // 11. Guardar el PDF firmado físicamente
            pdfPath = await SaveSignedPdfAsync(pdfFirmado, dto.DocumentoUuid, firmaCode);

            // 12. Persistir el registro de firma antes de evaluar completitud de firmas requeridas
            var snapshotJson = JsonSerializer.Serialize(new
            {
                nombre = nombreUsuario,
                cedula = cedulaUsuario,
                cargo = perfil?.Cargo,
                departamento = perfil?.Departamento,
                rol = dto.RolFirmante,
                metodo = "DOSIER_BASIC_V1",
                tipo_sello = estiloSello
            });

            var registroFirma = new DocDocumentoFirma
            {
                Uuid = Guid.NewGuid().ToString(),
                DocumentoUuid = instancia.Uuid,
                FirmanteId = firmanteIdStr,
                FirmanteRol = dto.RolFirmante ?? "Firmante",
                FechaFirma = firmadoEn,
                TipoFirma = "DOSIER",
                FirmaCode = firmaCode,
                HmacHash = hmacHash,
                DocHash = docHash,
                IpAddress = ipAddress,
                UserAgent = userAgent,
                FirmaMetadata = snapshotJson,
                ArchivoPdfFirmado = pdfPath,
                EsValida = true,
            };

            _context.DocDocumentoFirmas.Add(registroFirma);

            // Auditoría LOPDP
            var successAudit = new DocLopdpAuditoriaDatos
            {
                Uuid = Guid.NewGuid(),
                IdUsuarioActor = idUsuario,
                IdUsuarioAfectado = idUsuario,
                TablaAfectada = "doc_documentos_firmas",
                ColumnaAfectada = "firma_code",
                Operacion = "ESCRITURA",
                Motivo = $"Firma de documento exitosa. Código: {firmaCode}.",
                IpDireccion = ipAddress,
                UserAgent = userAgent,
                FechaAcceso = DateTime.UtcNow
            };
            _context.DocLopdpAuditoriaDatos.Add(successAudit);

            // Persistir registro de firma antes de evaluar si se completaron todas las firmas obligatorias de la plantilla
            await _context.SaveChangesAsync();

            var workflowSvc = _serviceProvider.GetService<Dosier.Application.Common.Documents.IDocumentWorkflowService>();
            bool allSignaturesCompleted = workflowSvc == null
                || await workflowSvc.HasCompletedAllRequiredSignaturesAsync(instancia.Uuid);

            if (allSignaturesCompleted)
            {
                instancia.Finalize(pdfPath: pdfPath, hash: docHash, traceabilityCode: firmaCode);
            }
            else
            {
                instancia.SetFinalPdfPath(pdfPath);
                if (instancia.State == DocumentState.Draft)
                    instancia.TransitionTo(DocumentState.Review);
            }

            await _context.SaveChangesAsync();


            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        catch (Exception ex)
        {
            await transaction.RollbackAsync();
            if (!string.IsNullOrEmpty(pdfPath))
            {
                try
                {
                    await _storageService.DeleteFileAsync(pdfPath);
                }
                catch (Exception deleteEx)
                {
                    _logger.LogError(deleteEx, "[DOSIER Firma] No se pudo limpiar el PDF huérfano en {Path} tras error en transacción", pdfPath);
                }
            }
            _logger.LogError(ex, "[DOSIER Firma] Error durante el proceso de firma del documento {DocUuid}", dto.DocumentoUuid);
            throw;
        }

        _logger.LogInformation(
            "[DOSIER Firma] Documento {DocUuid} firmado. Código: {Code} | Usuario: {UserId} | Hash: {Hash}",
            dto.DocumentoUuid, firmaCode, idUsuario, docHash[..16] + "…");

        return new SignatureResultDto
        {
            FirmaCode = firmaCode,
            HmacHash = hmacHash,
            DocHash = docHash,
            FirmadoEn = firmadoEn,
            VerificationUrl = verificationUrl,
        };
    }

    private async Task<byte[]> GetPdfBytesFromInstanceAsync(Dosier.Domain.Common.Documents.DocumentInstance instancia)
    {
        var dataOrchestrator = _serviceProvider.GetRequiredService<Dosier.Application.Common.Documents.IDocumentDataOrchestrator>();
        var documentEngine = _serviceProvider.GetRequiredService<Dosier.Application.Common.Documents.IDocumentEngine>();

        var docRequest = await dataOrchestrator.PrepareRequestAsync(instancia.Uuid, "sistema", forceDraftMode: false);
        var buildResult = await documentEngine.GenerateAsync(docRequest);

        return buildResult.PdfBytes;
    }

    private async Task<string> SaveSignedPdfAsync(byte[] pdfBytes, string documentoUuid, string firmaCode)
    {
        var fileName = $"{documentoUuid}_{firmaCode}.pdf";
        return await _storageService.SaveFileAsync(fileName, pdfBytes, "firmas");
    }

    private async Task<string?> GetFirmaBase64Async(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return null;
        try
        {
            if (path.StartsWith("data:image/") || path.Length > 512)
            {
                return path;
            }

            var bytes = await _storageService.GetFileAsync(path);
            return $"data:image/png;base64,{Convert.ToBase64String(bytes)}";
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "[DOSIER Firma] No se pudo leer el archivo de firma desde {Path}", path);
            return null;
        }
    }
}
