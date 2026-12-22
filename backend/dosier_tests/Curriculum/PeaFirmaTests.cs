using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Xunit;
using Moq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using dosier_infrastructure.data.models;
using dosier_domain.Identity.Entities;
using dosier_domain.Curriculum.Entities;
using dosier_application.Curriculum.Dtos;
using dosier_infrastructure.Curriculum;
using dosier_infrastructure.Signatures;
using dosier_infrastructure.Signatures.Subservices;
using dosier_infrastructure.Security;
using dosier_application.Common;
using dosier_application.Academico;
using dosier_application.Curriculum.Interfaces;

namespace dosier_tests.Curriculum
{
    public class PeaFirmaTests
    {
        private static DosierContext CreateInMemoryContext(string dbName)
        {
            var options = new DbContextOptionsBuilder<DosierContext>()
                .UseInMemoryDatabase(databaseName: dbName)
                .Options;
            return new DosierContext(options);
        }

        private static IConfiguration CreateMockConfiguration()
        {
            var myConfiguration = new Dictionary<string, string?>
            {
                {"DosierFirma:SigningSecret", "ClaveSecretaInstitucionalDOSIER2026SuperSegura!"},
                {"Firma:SkipCertificateValidation", "false"},
                {"App:FrontendUrl", "https://dosier.istpet.edu.ec"}
            };

            return new ConfigurationBuilder()
                .AddInMemoryCollection(myConfiguration)
                .Build();
        }

        private static PeaService CreatePeaService(DosierContext context, IConfiguration config)
        {
            var mockResolver = new Mock<IAcademicContextResolver>();
            var mockExpedienteService = new Mock<IExpedienteCurricularService>();
            var mockFirmaElectronicaService = new Mock<IFirmaElectronicaService>();
            
            var hashService = new SignatureHashService(config);

            var mockUrlService = new Mock<IAppUrlService>();
            mockUrlService.Setup(u => u.BuildFrontendUrl(It.IsAny<string>()))
                .Returns<string>(path => $"https://dosier.istpet.edu.ec{path}");

            return new PeaService(
                context,
                mockResolver.Object,
                mockExpedienteService.Object,
                hashService,
                mockUrlService.Object,
                mockFirmaElectronicaService.Object
            );
        }

        private static void AssignRole(DosierContext context, int idUsuario, string codigoRol)
        {
            var role = context.Roles.FirstOrDefault(r => r.CodigoRol == codigoRol);
            if (role == null)
            {
                role = new Role
                {
                    CodigoRol = codigoRol,
                    Nombre = codigoRol,
                    EsActivo = true
                };
                context.Roles.Add(role);
                context.SaveChanges();
            }

            context.UserRoles.Add(new UserRole
            {
                IdUsuario = idUsuario,
                IdRol = role.IdRol,
                Role = role,
                EsActivo = true
            });
            context.SaveChanges();
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task PeaFirma_DocenteFirmaExitosamente_PasaAEnRevisionYGeneraFirmaCode()
        {
            var dbName = nameof(PeaFirma_DocenteFirmaExitosamente_PasaAEnRevisionYGeneraFirmaCode);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            // 1. Arrange: Usuario docente
            string rawPassword = "DocentePassword2026!";
            string hashedPassword = BCrypt.Net.BCrypt.HashPassword(rawPassword, 11);
            var docente = new User
            {
                IdUsuario = 101,
                Nombre = "Ing. Juan Pérez",
                IdSigafi = "1712345678",
                Contrasenia = hashedPassword,
                Activo = true
            };
            context.Users.Add(docente);
            AssignRole(context, 101, "dosier_docente");

            // 2. Arrange: PEA en Borrador
            var pea = new DocPea
            {
                IdPea = 1,
                Uuid = Guid.NewGuid().ToString(),
                IdCarrera = 5,
                IdAsignatura = 12,
                IdPeriodo = "2026-1",
                IdDocenteElaborador = "1712345678",
                TotalHorasAsignatura = 160,
                Creditos = 3.5m,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                ObjetivoAsignatura = "Desarrollar competencias de programación orientada a objetos.",
                MetodologiaEnsenanza = "Aprendizaje Basado en Proyectos y Talleres Prácticos.",
                EvaluacionAprendizaje = "Evaluación continua y proyecto integrador.",
                Estado = "Borrador",
                Version = 1,
                Activo = true
            };
            context.DocPeas.Add(pea);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            // 3. Act: Firma del docente
            var dto = new FirmarPeaDto
            {
                Password = rawPassword,
                RolFirmante = "Docente",
                TipoFirma = "DOSIER",
                Motivo = "Envío oficial a revisión curricular de carrera"
            };

            var resultado = await service.FirmarPeaAsync(pea.IdPea, docente.IdUsuario, dto, "192.168.1.50", "Mozilla/5.0 TestAgent");

            // 4. Assert
            Assert.True(resultado.Exito);
            Assert.Equal("EnRevision", resultado.EstadoNuevo);
            Assert.StartsWith("DFRM-", resultado.FirmaCode);
            Assert.Equal(64, resultado.DocHash.Length); // SHA-256 hex string
            Assert.Contains(resultado.FirmaCode, resultado.VerificationUrl);

            // Verificar persistencia en base de datos
            var peaActualizado = await context.DocPeas.FindAsync(1);
            Assert.NotNull(peaActualizado);
            Assert.Equal("EnRevision", peaActualizado!.Estado);
            Assert.Equal(resultado.FirmaCode, peaActualizado.FirmaElaboradoDocente);
            Assert.NotNull(peaActualizado.FechaElaborado);

            // Verificar registro transversal en doc_documentos_firmas
            var firmaRegistro = await context.DocDocumentoFirmas.FirstOrDefaultAsync(f => f.FirmaCode == resultado.FirmaCode);
            Assert.NotNull(firmaRegistro);
            Assert.Equal("USR-101", firmaRegistro!.FirmanteId);
            Assert.Equal("Docente", firmaRegistro.FirmanteRol);
            Assert.Equal("DOSIER", firmaRegistro.TipoFirma);
            Assert.True(firmaRegistro.EsValida);
            Assert.Equal(resultado.DocHash, firmaRegistro.DocHash);

            // Verificar trazabilidad forense
            var traza = await context.DocPeaTrazabilidades.FirstOrDefaultAsync(t => t.IdPea == 1 && t.EstadoNuevo == "EnRevision");
            Assert.NotNull(traza);
            Assert.Equal(resultado.DocHash, traza!.HashIntegridadSha256);
            Assert.Equal("Borrador", traza.EstadoAnterior);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task PeaFirma_PasswordIncorrecto_LanzaUnauthorizedAccessException()
        {
            var dbName = nameof(PeaFirma_PasswordIncorrecto_LanzaUnauthorizedAccessException);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            var docente = new User
            {
                IdUsuario = 102,
                Nombre = "Dra. María López",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("ContraseniaVerdadera123!", 11),
                Activo = true
            };
            context.Users.Add(docente);

            var pea = new DocPea
            {
                IdPea = 2,
                Uuid = Guid.NewGuid().ToString(),
                Estado = "Borrador",
                Activo = true
            };
            context.DocPeas.Add(pea);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            var dto = new FirmarPeaDto
            {
                Password = "PasswordEquivocado!",
                RolFirmante = "Docente",
                TipoFirma = "DOSIER"
            };

            // Act & Assert
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.FirmarPeaAsync(pea.IdPea, docente.IdUsuario, dto, "127.0.0.1", "TestAgent")
            );

            // Verificar que el estado no cambió
            var peaNoModificado = await context.DocPeas.FindAsync(2);
            Assert.Equal("Borrador", peaNoModificado!.Estado);
            Assert.Null(peaNoModificado.FirmaElaboradoDocente);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task PeaFirma_CoordinadorYVicerrector_FlujoCompletoDeAprobacion()
        {
            var dbName = nameof(PeaFirma_CoordinadorYVicerrector_FlujoCompletoDeAprobacion);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            var coord = new User
            {
                IdUsuario = 201,
                Nombre = "Coordinador de Carrera",
                IdSigafi = "1700000201",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("Coord123!", 11),
                Activo = true
            };
            var coordAcad = new User
            {
                IdUsuario = 202,
                Nombre = "Coordinador Académico",
                IdSigafi = "1700000202",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("Acad123!", 11),
                Activo = true
            };
            var vicerrector = new User
            {
                IdUsuario = 301,
                Nombre = "Vicerrector Académico",
                IdSigafi = "1700000301",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("Vice123!", 11),
                Activo = true
            };
            context.Users.AddRange(coord, coordAcad, vicerrector);
            AssignRole(context, 201, "dosier_coord_carrera");
            AssignRole(context, 202, "dosier_coord_acad");
            AssignRole(context, 301, "dosier_vicerrector");
            context.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = 10,
                IdSigafi = "1700000201",
                NombreCompleto = "Coordinador de Carrera",
                EsActivo = true
            });

            var pea = new DocPea
            {
                IdPea = 3,
                Uuid = Guid.NewGuid().ToString(),
                IdCarrera = 10,
                IdDocenteElaborador = "1712345678",
                TotalHorasAsignatura = 160,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                Estado = "EnRevision", // Ya enviado por el docente
                FirmaElaboradoDocente = "DFRM-2026-DOC001",
                Activo = true
            };
            context.DocPeas.Add(pea);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            // 1. Coordinador de carrera revisa y firma
            var dtoCoord = new FirmarPeaDto
            {
                Password = "Coord123!",
                RolFirmante = "Coordinador",
                TipoFirma = "DOSIER"
            };
            var resCoord = await service.FirmarPeaAsync(pea.IdPea, coord.IdUsuario, dtoCoord, "127.0.0.1", "TestAgent");

            Assert.True(resCoord.Exito);
            Assert.Equal("RevisadoCoord", resCoord.EstadoNuevo);
            Assert.StartsWith("DFRM-", resCoord.FirmaCode);

            // 2. Coordinación académica revisa y emite aval
            var dtoAcad = new FirmarPeaDto
            {
                Password = "Acad123!",
                RolFirmante = "CoordinadorAcademico",
                TipoFirma = "DOSIER"
            };
            var resAcad = await service.FirmarPeaAsync(pea.IdPea, coordAcad.IdUsuario, dtoAcad, "127.0.0.1", "TestAgent");

            Assert.True(resAcad.Exito);
            Assert.Equal("RevisadoAcad", resAcad.EstadoNuevo);
            Assert.StartsWith("DFRM-", resAcad.FirmaCode);

            // 3. Vicerrector aprueba y firma
            var dtoVice = new FirmarPeaDto
            {
                Password = "Vice123!",
                RolFirmante = "Vicerrector",
                TipoFirma = "DOSIER"
            };
            var resVice = await service.FirmarPeaAsync(pea.IdPea, vicerrector.IdUsuario, dtoVice, "127.0.0.1", "TestAgent");

            Assert.True(resVice.Exito);
            Assert.Equal("Aprobado", resVice.EstadoNuevo);
            Assert.StartsWith("DFRM-", resVice.FirmaCode);

            // Verificar estado final
            var peaAprobado = await context.DocPeas.FindAsync(3);
            Assert.Equal("Aprobado", peaAprobado!.Estado);
            Assert.Equal(resCoord.FirmaCode, peaAprobado.FirmaRevisadoCoord);
            Assert.Equal(resAcad.FirmaCode, peaAprobado.FirmaRevisadoAcad);
            Assert.Equal(resVice.FirmaCode, peaAprobado.FirmaAprobadoVicerrector);
            Assert.NotNull(peaAprobado.FechaAprobado);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task PeaFirma_VerificacionPublica_ValidaFirmaCorrectamente()
        {
            var dbName = nameof(PeaFirma_VerificacionPublica_ValidaFirmaCorrectamente);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            var user = new User
            {
                IdUsuario = 501,
                Nombre = "Dr. Carlos Revisor",
                IdSigafi = "0987654321",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("Pass501!", 11),
                Activo = true
            };
            context.Users.Add(user);
            AssignRole(context, 501, "dosier_docente");

            var pea = new DocPea
            {
                IdPea = 4,
                Uuid = Guid.NewGuid().ToString(),
                IdDocenteElaborador = "0987654321",
                TotalHorasAsignatura = 160,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                Estado = "Borrador",
                Activo = true
            };
            context.DocPeas.Add(pea);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            // Firmar
            var res = await service.FirmarPeaAsync(4, 501, new FirmarPeaDto
            {
                Password = "Pass501!",
                RolFirmante = "Docente",
                TipoFirma = "DOSIER"
            }, "127.0.0.1", "TestAgent");

            // Verificar públicamente a través de SignatureVerificationSubservice
            var loggerMock = new Mock<ILogger<SignatureVerificationSubservice>>();
            var hashService = new SignatureHashService(config);
            var verifier = new SignatureVerificationSubservice(context, hashService, loggerMock.Object);

            var verification = await verifier.VerifyAsync(res.FirmaCode);

            Assert.True(verification.EsValida);
            Assert.Equal(res.FirmaCode, verification.FirmaCode);
            Assert.Equal(res.DocHash, verification.DocHash);
            Assert.Contains("Carlos Revisor", verification.FirmanteNombre);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task PeaFirma_CambioEnContenidoPedagogico_GeneraHashDiferente()
        {
            var dbName = nameof(PeaFirma_CambioEnContenidoPedagogico_GeneraHashDiferente);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            var user = new User
            {
                IdUsuario = 601,
                IdSigafi = "1799999999",
                Nombre = "Profesor Prueba",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("Pass601!"),
                Activo = true
            };
            context.Users.Add(user);
            AssignRole(context, 601, "dosier_docente");

            var pea1 = new DocPea
            {
                IdPea = 10,
                Uuid = Guid.NewGuid().ToString(),
                IdDocenteElaborador = "1799999999",
                TotalHorasAsignatura = 160,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                Estado = "Borrador",
                Activo = true
            };
            pea1.EstablecerContenidoEstructurado(new PeaContenidoEstructurado
            {
                Unidades = new List<DocPeaUnidad>
                {
                    new DocPeaUnidad
                    {
                        IdUnidad = 1,
                        NombreUnidad = "Unidad 1 Original",
                        HorasDocencia = 64,
                        HorasPracticoExp = 32,
                        HorasAutonomo = 64,
                        TotalHorasUnidad = 160,
                        Orden = 1,
                        Temas = new List<DocPeaTema>
                        {
                            new DocPeaTema { IdTema = 1, TituloTema = "Tema A", Orden = 1 }
                        }
                    }
                }
            });
            context.DocPeas.Add(pea1);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            var res1 = await service.FirmarPeaAsync(10, 601, new FirmarPeaDto
            {
                Password = "Pass601!",
                RolFirmante = "Docente",
                TipoFirma = "DOSIER"
            }, "127.0.0.1", "TestAgent");

            // Crear un segundo PEA con exactamente el mismo número de unidades pero título modificado
            var pea2 = new DocPea
            {
                IdPea = 11,
                Uuid = Guid.NewGuid().ToString(),
                IdDocenteElaborador = "1799999999",
                TotalHorasAsignatura = 160,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                Estado = "Borrador",
                Activo = true
            };
            pea2.EstablecerContenidoEstructurado(new PeaContenidoEstructurado
            {
                Unidades = new List<DocPeaUnidad>
                {
                    new DocPeaUnidad
                    {
                        IdUnidad = 2,
                        NombreUnidad = "Unidad 1 Modificada",
                        HorasDocencia = 64,
                        HorasPracticoExp = 32,
                        HorasAutonomo = 64,
                        TotalHorasUnidad = 160,
                        Orden = 1,
                        Temas = new List<DocPeaTema>
                        {
                            new DocPeaTema { IdTema = 2, TituloTema = "Tema A Modificado", Orden = 1 }
                        }
                    }
                }
            });
            context.DocPeas.Add(pea2);
            await context.SaveChangesAsync();

            var res2 = await service.FirmarPeaAsync(11, 601, new FirmarPeaDto
            {
                Password = "Pass601!",
                RolFirmante = "Docente",
                TipoFirma = "DOSIER"
            }, "127.0.0.1", "TestAgent");

            Assert.NotEqual(res1.DocHash, res2.DocHash);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FormatoOficialISTPET")]
        public async Task Pea_PrerrequisitosYEvaluaciones_PersistenYFormanParteDelHash()
        {
            var dbName = nameof(Pea_PrerrequisitosYEvaluaciones_PersistenYFormanParteDelHash);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            var user = new User
            {
                IdUsuario = 701,
                IdSigafi = "1788888888",
                Nombre = "Docente Titular",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("Pass701!"),
                Activo = true
            };
            context.Users.Add(user);
            AssignRole(context, 701, "dosier_docente");

            var pea = new DocPea
            {
                IdPea = 20,
                Uuid = Guid.NewGuid().ToString(),
                IdDocenteElaborador = "1788888888",
                TotalHorasAsignatura = 160,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                Estado = "Borrador",
                Activo = true
            };
            pea.EstablecerContenidoEstructurado(new PeaContenidoEstructurado
            {
                Unidades = new List<DocPeaUnidad>
                {
                    new DocPeaUnidad
                    {
                        IdUnidad = 1,
                        NombreUnidad = "Unidad 1",
                        HorasDocencia = 64,
                        HorasPracticoExp = 32,
                        HorasAutonomo = 64,
                        TotalHorasUnidad = 160,
                        Orden = 1,
                        Temas = new List<DocPeaTema>
                        {
                            new DocPeaTema { IdTema = 1, TituloTema = "Tema 1", Orden = 1 }
                        }
                    }
                },
                Prerrequisitos = new List<DocPeaPrerequisito>
                {
                    new DocPeaPrerequisito
                    {
                        CodigoAsignatura = "PROG-101",
                        NombreAsignatura = "Fundamentos de Programación",
                        Observacion = "Aprobada con nota mínima 7.0",
                        Orden = 1
                    }
                },
                Evaluaciones = new List<DocPeaEvaluacion>
                {
                    new DocPeaEvaluacion
                    {
                        Denominacion = "Nota parcial 1",
                        TipoEvaluacion = "Actividades autónomas y práctico-experimentales",
                        CalificacionMaxima = 10.0m,
                        Orden = 1
                    }
                }
            });
            context.DocPeas.Add(pea);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            var res = await service.FirmarPeaAsync(20, 701, new FirmarPeaDto
            {
                Password = "Pass701!",
                RolFirmante = "Docente",
                TipoFirma = "DOSIER"
            }, "127.0.0.1", "TestAgent");

            Assert.True(res.Exito);
            Assert.NotEmpty(res.DocHash);

            var dto = await service.GetByIdAsync(20);
            Assert.NotNull(dto);
            Assert.Single(dto.Prerrequisitos);
            Assert.Equal("PROG-101", dto.Prerrequisitos[0].CodigoAsignatura);
            Assert.Single(dto.Evaluaciones);
            Assert.Equal("Nota parcial 1", dto.Evaluaciones[0].Denominacion);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "InmutabilidadCurricular")]
        public async Task Pea_ModificarPeaAprobado_LanzaInvalidOperationException()
        {
            var dbName = nameof(Pea_ModificarPeaAprobado_LanzaInvalidOperationException);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            var peaAprobado = new DocPea
            {
                IdPea = 30,
                Uuid = Guid.NewGuid().ToString(),
                Estado = "Aprobado",
                Activo = true,
                ObjetivoAsignatura = "Objetivo Original"
            };
            context.DocPeas.Add(peaAprobado);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            var dtoModificado = new PeaDto
            {
                IdPea = 30,
                ObjetivoAsignatura = "Intento de modificación no autorizada"
            };

            var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
                service.GuardarPeaAsync(dtoModificado, "1712345678"));

            Assert.Contains("está legalmente cerrado", ex.Message);
        }

        [Fact]
        public async Task PeaFirma_EstiloSello_GuardaPerfilYRegistraEnMetadata()
        {
            var dbName = nameof(PeaFirma_EstiloSello_GuardaPerfilYRegistraEnMetadata);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            // 1. Crear usuario con perfil en modo 'solo_firma'
            string rawPassword = "TestPass123!";
            var usuario = new User
            {
                IdUsuario = 101,
                Nombre = "ING. CARLOS ENRIQUE VALENCIA",
                IdSigafi = "1720477031",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword(rawPassword, 11),
                Activo = true
            };
            context.Users.Add(usuario);
            AssignRole(context, 101, "dosier_docente");

            var perfil = new DocUserSignaturePerfil
            {
                IdUsuario = 101,
                Cargo = "DOCENTE TITULAR",
                Departamento = "SOFTWARE",
                TipoSello = "solo_firma",
                EsConfigurado = true
            };
            context.DocUserSignaturePerfiles.Add(perfil);

            var pea = new DocPea
            {
                IdPea = 101,
                Uuid = Guid.NewGuid().ToString(),
                IdCarrera = 5,
                IdAsignatura = 12,
                IdPeriodo = "2026-1",
                IdDocenteElaborador = "1720477031",
                TotalHorasAsignatura = 160,
                Creditos = 3.5m,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                ObjetivoAsignatura = "Objetivo Asignatura",
                MetodologiaEnsenanza = "Metodología",
                EvaluacionAprendizaje = "Evaluación",
                Estado = "Borrador",
                Version = 1,
                Activo = true
            };
            context.DocPeas.Add(pea);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            var firmarDto = new FirmarPeaDto
            {
                Password = rawPassword,
                RolFirmante = "Docente",
                TipoFirma = "DOSIER",
                Motivo = "Firma con preferencia de solo trazo manuscrito"
            };

            var resultado = await service.FirmarPeaAsync(pea.IdPea, usuario.IdUsuario, firmarDto, "127.0.0.1", "TestRunner");

            Assert.NotNull(resultado);
            Assert.True(resultado.Exito);
            Assert.NotEmpty(resultado.FirmaCode);

            // Verificar que se guardó tipo_sello en la metadata
            var firmaDb = await context.DocDocumentoFirmas.FirstOrDefaultAsync(f => f.FirmaCode == resultado.FirmaCode);
            Assert.NotNull(firmaDb);
            Assert.Contains("solo_firma", firmaDb.FirmaMetadata);
        }

        [Fact]
        public void SignatureStamper_SoportaAmbosEstilos_CompletoYSoloFirma()
        {
            var stamper = new SignatureStamper();

            // Generar PDF base en memoria
            byte[] basePdfBytes;
            using (var ms = new System.IO.MemoryStream())
            {
                using (var writer = new iText.Kernel.Pdf.PdfWriter(ms))
                using (var pdf = new iText.Kernel.Pdf.PdfDocument(writer))
                {
                    var doc = new iText.Layout.Document(pdf, iText.Kernel.Geom.PageSize.A4);
                    doc.Add(new iText.Layout.Element.Paragraph("Documento de Prueba Curricular ISTPET"));
                    doc.Close();
                }
                basePdfBytes = ms.ToArray();
            }

            // 1. Estampar en estilo completo
            var pdfCompleto = stamper.StampSignatureBlock(
                pdfBytes: basePdfBytes,
                nombreFirmante: "Carlos Valencia",
                cedula: "1720477031",
                cargo: "Profesor",
                departamento: "Academia",
                rolEnDocumento: "Elaborador",
                firmaCode: "DFRM-TEST-COMPLETO",
                firmaImagenB64: null,
                verificationUrl: "https://dosier.istpet.edu.ec/verificacion/DFRM-TEST-COMPLETO",
                firmadoEn: DateTime.UtcNow,
                estiloSello: "completo"
            );
            Assert.NotNull(pdfCompleto);
            Assert.True(pdfCompleto.Length > basePdfBytes.Length);

            // 2. Estampar en estilo solo_firma
            var pdfSoloFirma = stamper.StampSignatureBlock(
                pdfBytes: basePdfBytes,
                nombreFirmante: "Carlos Valencia",
                cedula: "1720477031",
                cargo: "Profesor",
                departamento: "Academia",
                rolEnDocumento: "Elaborador",
                firmaCode: "DFRM-TEST-SOLO-FIRMA",
                firmaImagenB64: null,
                verificationUrl: "https://dosier.istpet.edu.ec/verificacion/DFRM-TEST-SOLO-FIRMA",
                firmadoEn: DateTime.UtcNow,
                estiloSello: "solo_firma"
            );
            Assert.NotNull(pdfSoloFirma);
            Assert.True(pdfSoloFirma.Length > basePdfBytes.Length);

            // 3. Estampar sello circular/cuadrado (aspect ratio ~ 1:1, ej: sello de caucho)
            string png1x1B64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
            var pdfSelloCircular = stamper.StampSignatureBlock(
                pdfBytes: basePdfBytes,
                nombreFirmante: "Carlos Valencia",
                cedula: "1720477031",
                cargo: "Profesor",
                departamento: "Academia",
                rolEnDocumento: "Elaborador",
                firmaCode: "DFRM-TEST-SELLO-CIRCULAR",
                firmaImagenB64: png1x1B64,
                verificationUrl: "https://dosier.istpet.edu.ec/verificacion/DFRM-TEST-SELLO-CIRCULAR",
                firmadoEn: DateTime.UtcNow,
                estiloSello: "solo_firma"
            );
            Assert.NotNull(pdfSelloCircular);
            Assert.True(pdfSelloCircular.Length > basePdfBytes.Length);

            // 4. Estampar sello institucional oficial vectorial con rúbrica
            var pdfSelloInstitucional = stamper.StampSignatureBlock(
                pdfBytes: basePdfBytes,
                nombreFirmante: "Msc. Christian Castro",
                cedula: "1720004793",
                cargo: "Coordinador Academico",
                departamento: "Academia",
                rolEnDocumento: "Revisado Academico",
                firmaCode: "DFRM-TEST-SELLO-INST",
                firmaImagenB64: png1x1B64,
                verificationUrl: "https://dosier.istpet.edu.ec/verificacion/DFRM-TEST-SELLO-INST",
                firmadoEn: DateTime.UtcNow,
                estiloSello: "sello_institucional"
            );
            Assert.NotNull(pdfSelloInstitucional);
            Assert.True(pdfSelloInstitucional.Length > basePdfBytes.Length);

            // 5. Estampar solo el sello oficial sin firma personal (solo_sello)
            var pdfSoloSello = stamper.StampSignatureBlock(
                pdfBytes: basePdfBytes,
                nombreFirmante: "Msc. Wilfrido Trujillo",
                cedula: "1709890626",
                cargo: "Coordinador de Carrera",
                departamento: "Desarrollo de Software",
                rolEnDocumento: "RevisadoCoord",
                firmaCode: "DFRM-TEST-SOLO-SELLO",
                firmaImagenB64: null,
                verificationUrl: "https://dosier.istpet.edu.ec/verificacion/DFRM-TEST-SOLO-SELLO",
                firmadoEn: DateTime.UtcNow,
                estiloSello: "solo_sello"
            );
            Assert.NotNull(pdfSoloSello);
            Assert.True(pdfSoloSello.Length > basePdfBytes.Length);

            // 6. Estampar firma y sello juntos (sello_y_firma)
            var pdfSelloYFirma = stamper.StampSignatureBlock(
                pdfBytes: basePdfBytes,
                nombreFirmante: "Msc. Freddy Baño",
                cedula: "1802707511",
                cargo: "Vicerrector Académico",
                departamento: "Vicerrectorado",
                rolEnDocumento: "Aprobado",
                firmaCode: "DFRM-TEST-SELLO-Y-FIRMA",
                firmaImagenB64: png1x1B64,
                verificationUrl: "https://dosier.istpet.edu.ec/verificacion/DFRM-TEST-SELLO-Y-FIRMA",
                firmadoEn: DateTime.UtcNow,
                estiloSello: "sello_y_firma"
            );
            Assert.NotNull(pdfSelloYFirma);
            Assert.True(pdfSelloYFirma.Length > basePdfBytes.Length);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public void InstitutionalStampGenerator_ResolveDepartmentLabels_AsignaTextosOficialesCorrectos()
        {
            // Vicerrectorado (con doble r o una r)
            var (vic1, subVic1) = dosier_infrastructure.Signatures.InstitutionalStampGenerator.ResolveDepartmentLabels("Aprobado", "Vicerrector Académico", "Vicerrectorado");
            Assert.Equal("VICERRECTORADO", vic1);
            Assert.Null(subVic1);

            var (vic2, subVic2) = dosier_infrastructure.Signatures.InstitutionalStampGenerator.ResolveDepartmentLabels("Aprobador", "Vicerector", "Vicerectorado");
            Assert.Equal("VICERRECTORADO", vic2);
            Assert.Null(subVic2);

            // Coordinación Académica
            var (acad, subAcad) = dosier_infrastructure.Signatures.InstitutionalStampGenerator.ResolveDepartmentLabels("Revisado", "Coordinador Academico", "Academia");
            Assert.Equal("COORDINACIÓN ACADÉMICA", acad);
            Assert.Equal("CARRERAS PRESENCIALES", subAcad);

            // Carreras Oficiales
            var (soft, subSoft) = dosier_infrastructure.Signatures.InstitutionalStampGenerator.ResolveDepartmentLabels("Revisado", "Coordinador de Carrera", "Desarrollo de Software");
            Assert.Equal("DESARROLLO DE SOFTWARE", soft);
            Assert.Null(subSoft);

            var (redes, subRedes) = dosier_infrastructure.Signatures.InstitutionalStampGenerator.ResolveDepartmentLabels("Revisado", "Coordinador", "Redes y Telecomunicaciones");
            Assert.Equal("REDES Y", redes);
            Assert.Equal("TELECOMUNICACIONES", subRedes);

            var (gastro, subGastro) = dosier_infrastructure.Signatures.InstitutionalStampGenerator.ResolveDepartmentLabels("Docente", "Docente Titular", "Gastronomía");
            Assert.Equal("GASTRONOMÍA", gastro);
            Assert.Null(subGastro);

            // Docencia General por Defecto
            var (doc, subDoc) = dosier_infrastructure.Signatures.InstitutionalStampGenerator.ResolveDepartmentLabels("Elaborado", "Docente Titular", "ISTPET");
            Assert.Equal("DOCENCIA SUPERIOR", doc);
            Assert.Null(subDoc);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public void SignatureStamper_ResolvePeaColumnIndex_MapeaColumnasCorrectasPorRol()
        {
            var stamperType = typeof(dosier_infrastructure.Signatures.SignatureStamper);
            var method = stamperType.GetMethod("ResolvePeaColumnIndex", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static);
            Assert.NotNull(method);

            // Columna 1: Elaborado (Docente)
            Assert.Equal(1, (int)method!.Invoke(null, new object?[] { "Docente", "Docente Titular", null })!);
            Assert.Equal(1, (int)method!.Invoke(null, new object?[] { "Elaborado por", "Profesor", null })!);

            // Columna 2: Revisado por Coordinador de Carrera
            Assert.Equal(2, (int)method!.Invoke(null, new object?[] { "RevisadoCoord", "Coordinador de Carrera", null })!);
            Assert.Equal(2, (int)method!.Invoke(null, new object?[] { "Revisado Carrera", "Coordinador", null })!);

            // Columna 3: Revisado por Coordinación Académica
            Assert.Equal(3, (int)method!.Invoke(null, new object?[] { "RevisadoAcad", "Coordinador Académico", null })!);
            Assert.Equal(3, (int)method!.Invoke(null, new object?[] { "Revisado 2", "Academia", null })!);

            // Columna 4: Aprobado por Vicerrectorado
            Assert.Equal(4, (int)method!.Invoke(null, new object?[] { "Aprobado", "Vicerrector", null })!);
            Assert.Equal(4, (int)method!.Invoke(null, new object?[] { "Aprobador", "Vicerector", null })!);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task PeaFirma_CoordinadorConCargaDocente_FirmaSuPropioPeaEnBorradorComoDocente()
        {
            var dbName = nameof(PeaFirma_CoordinadorConCargaDocente_FirmaSuPropioPeaEnBorradorComoDocente);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            // Usuario que es Coordinador de Carrera pero también docente titular de la cátedra
            var coordDocente = new User
            {
                IdUsuario = 888,
                Nombre = "Msc. Wilfrido Trujillo",
                IdSigafi = "DOC-COORD-01",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("ClaveSegura123!", 11),
                Activo = true
            };
            context.Users.Add(coordDocente);
            // Solo tiene asignado el rol dosier_coord_carrera en su perfil directivo
            AssignRole(context, 888, "dosier_coord_carrera");

            var peaPropio = new DocPea
            {
                IdPea = 88,
                Uuid = Guid.NewGuid().ToString(),
                IdDocenteElaborador = "DOC-COORD-01", // Es el docente titular asignado
                TotalHorasAsignatura = 160,
                HorasContactoDocente = 64,
                HorasPracticoExperimental = 32,
                HorasAutonomo = 64,
                Estado = "Borrador", // Está elaborando su propia materia
                Activo = true
            };
            context.DocPeas.Add(peaPropio);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            // Incluso si el frontend o cliente enviase RolFirmante = "Coordinador" (por su rol directivo),
            // el sistema auto-resuelve que en estado Borrador está firmando la elaboración como Docente Titular
            var dto = new FirmarPeaDto
            {
                Password = "ClaveSegura123!",
                RolFirmante = "Coordinador",
                TipoFirma = "DOSIER"
            };

            var resultado = await service.FirmarPeaAsync(peaPropio.IdPea, coordDocente.IdUsuario, dto, "127.0.0.1", "TestAgent");

            Assert.True(resultado.Exito);
            Assert.Equal("EnRevision", resultado.EstadoNuevo);
            Assert.StartsWith("DFRM-", resultado.FirmaCode);

            var peaActualizado = await context.DocPeas.FindAsync(88);
            Assert.Equal("EnRevision", peaActualizado!.Estado);
            Assert.Equal(resultado.FirmaCode, peaActualizado.FirmaElaboradoDocente);
            Assert.NotNull(peaActualizado.FechaElaborado);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public void InstitutionalStampGenerator_CreateInstitutionalStamp_GeneraObjetoValido()
        {
            using var ms = new MemoryStream();
            using var writer = new iText.Kernel.Pdf.PdfWriter(ms);
            using var pdfDoc = new iText.Kernel.Pdf.PdfDocument(writer);
            var page = pdfDoc.AddNewPage();

            var stampImage = dosier_infrastructure.Signatures.InstitutionalStampGenerator.CreateInstitutionalStamp(
                pdfDocument: pdfDoc,
                textoSuperior: "TECNOLÓGICO TRAVERSARI",
                textoCentral: "COORDINACIÓN ACADÉMICA",
                textoCentralSub: "CARRERAS PRESENCIALES",
                textoInferior: "ISTPET",
                firmaPersonalData: null,
                fontBold: null,
                diameter: 84.0f
            );

            Assert.NotNull(stampImage);
            Assert.True(stampImage.GetXObject() is iText.Kernel.Pdf.Xobject.PdfFormXObject);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public void SignatureStamper_ResolveEffectiveStampStyle_BloqueaSelloOficialEnRolDocente()
        {
            // Coordinador con sello_y_firma firmando su propio PEA como Docente -> se degrada a solo_firma si tiene imagen
            Assert.Equal("solo_firma", SignatureStamper.ResolveEffectiveStampStyle("sello_y_firma", "Docente", true));
            Assert.Equal("solo_firma", SignatureStamper.ResolveEffectiveStampStyle("solo_sello", "Docente Elaborador", true));
            // Si no tiene imagen de firma, se degrada a bloque QR completo
            Assert.Equal("completo", SignatureStamper.ResolveEffectiveStampStyle("solo_sello", "dosier_docente", false));

            // Cuando ese mismo coordinador firma como autoridad/coordinador, mantiene su sello oficial
            Assert.Equal("sello_y_firma", SignatureStamper.ResolveEffectiveStampStyle("sello_y_firma", "CoordinadorCarrera", true));
            Assert.Equal("solo_sello", SignatureStamper.ResolveEffectiveStampStyle("solo_sello", "CoordinadorAcademico", false));
            Assert.Equal("sello_y_firma", SignatureStamper.ResolveEffectiveStampStyle("sello_y_firma", "Vicerrector", true));
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task SignatureProfileSubservice_RechazaSelloOficialParaDocentePuro_YPermiteParaCoordinadorConDocencia()
        {
            var dbName = nameof(SignatureProfileSubservice_RechazaSelloOficialParaDocentePuro_YPermiteParaCoordinadorConDocencia);
            await using var context = CreateInMemoryContext(dbName);

            var docentePuro = new User
            {
                IdUsuario = 501,
                Nombre = "Docente Puro",
                IdSigafi = "1700000501",
                TablaSigafi = "profesor",
                Activo = true
            };
            var coordDocente = new User
            {
                IdUsuario = 502,
                Nombre = "Coord Docente",
                IdSigafi = "1700000502",
                TablaSigafi = "profesor",
                Activo = true
            };
            context.Users.AddRange(docentePuro, coordDocente);
            AssignRole(context, 501, "dosier_docente");
            AssignRole(context, 502, "dosier_docente");
            AssignRole(context, 502, "dosier_coord_carrera");
            await context.SaveChangesAsync();

            var mockStorage = new Mock<Dosier.Infrastructure.Common.Storage.IFileStorageService>();
            mockStorage.Setup(s => s.SaveFileAsync(It.IsAny<string>(), It.IsAny<byte[]>(), It.IsAny<string>()))
                       .ReturnsAsync("signatures/firma_test.png");
            var mockLogger = new Mock<Microsoft.Extensions.Logging.ILogger<dosier_infrastructure.Signatures.Subservices.SignatureProfileSubservice>>();

            var subservice = new dosier_infrastructure.Signatures.Subservices.SignatureProfileSubservice(
                context, mockStorage.Object, mockLogger.Object);

            string png1x1B64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

            // 1. Docente puro intentando guardar sello_y_firma -> debe fallar
            await Assert.ThrowsAsync<ArgumentException>(() => subservice.UpsertProfileAsync(501, new dosier_application.Signatures.UpdateSignatureProfileDto
            {
                Cargo = "Docente Titular",
                Departamento = "Desarrollo de Software",
                TipoSello = "sello_y_firma",
                FirmaImagenB64 = png1x1B64
            }));

            // 2. Docente puro guardando solo_firma -> debe funcionar
            var okDocente = await subservice.UpsertProfileAsync(501, new dosier_application.Signatures.UpdateSignatureProfileDto
            {
                Cargo = "Docente Titular",
                Departamento = "Desarrollo de Software",
                TipoSello = "solo_firma",
                FirmaImagenB64 = png1x1B64
            });
            Assert.Equal("solo_firma", okDocente.TipoSello);

            // 3. Coordinador que también es docente intentando guardar solo_sello SIN firma personal -> debe fallar
            await Assert.ThrowsAsync<ArgumentException>(() => subservice.UpsertProfileAsync(502, new dosier_application.Signatures.UpdateSignatureProfileDto
            {
                Cargo = "Coordinador de Carrera",
                Departamento = "Desarrollo de Software",
                TipoSello = "solo_sello",
                FirmaImagenB64 = null
            }));

            // 4. Coordinador que también es docente guardando sello_y_firma CON firma personal -> debe funcionar
            var okCoord = await subservice.UpsertProfileAsync(502, new dosier_application.Signatures.UpdateSignatureProfileDto
            {
                Cargo = "Coordinador de Carrera",
                Departamento = "Desarrollo de Software",
                TipoSello = "sello_y_firma",
                FirmaImagenB64 = png1x1B64
            });
            Assert.Equal("sello_y_firma", okCoord.TipoSello);
        }

        [Fact]
        [Trait("Category", "Unit")]
        [Trait("Feature", "FirmaCurricular")]
        public async Task CoordinadorCarrera_NoPuedeFirmarCambiarEstadoNiObservarPeaDeOtraCarrera()
        {
            var dbName = nameof(CoordinadorCarrera_NoPuedeFirmarCambiarEstadoNiObservarPeaDeOtraCarrera);
            await using var context = CreateInMemoryContext(dbName);
            var config = CreateMockConfiguration();

            var coordCarrera5 = new User
            {
                IdUsuario = 601,
                Nombre = "Coord Carrera 5",
                IdSigafi = "1700000601",
                Contrasenia = BCrypt.Net.BCrypt.HashPassword("Coord601!", 11),
                Activo = true
            };
            context.Users.Add(coordCarrera5);
            AssignRole(context, 601, "dosier_coord_carrera");

            context.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
            {
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = 5,
                IdSigafi = "1700000601",
                NombreCompleto = "Coord Carrera 5",
                EsActivo = true
            });

            var peaCarrera9 = new DocPea
            {
                IdPea = 609,
                Uuid = Guid.NewGuid().ToString(),
                IdCarrera = 9,
                IdDocenteElaborador = "1712345678",
                TotalHorasAsignatura = 144,
                HorasContactoDocente = 48,
                HorasPracticoExperimental = 48,
                HorasAutonomo = 48,
                Estado = "EnRevision",
                FirmaElaboradoDocente = "DFRM-2026-DOC609",
                Activo = true
            };
            context.DocPeas.Add(peaCarrera9);

            var obsAjena = new DocPeaObservacion
            {
                IdObservacion = 701,
                Uuid = Guid.NewGuid().ToString(),
                IdPea = 609,
                IdUsuarioObservador = 999,
                RolObservador = "CoordinadorCarrera",
                SeccionAfectada = "General",
                TextoObservacion = "Observación previa",
                Estado = "Pendiente",
                FechaObservacion = DateTime.UtcNow
            };
            context.DocPeaObservaciones.Add(obsAjena);
            await context.SaveChangesAsync();

            var service = CreatePeaService(context, config);

            // 1. No puede firmar aval de carrera en otra carrera
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.FirmarPeaAsync(609, 601, new FirmarPeaDto
                {
                    Password = "Coord601!",
                    RolFirmante = "CoordinadorCarrera",
                    TipoFirma = "DOSIER"
                }, "127.0.0.1", "TestAgent"));

            // 2. No puede cambiar estado a RevisadoCoord ni Observado en otra carrera
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.CambiarEstadoAsync(609, "RevisadoCoord", null, "601", null));
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.CambiarEstadoAsync(609, "Observado", null, "601", "Motivo ajeno"));

            // 3. No puede agregar ni eliminar observaciones en otra carrera
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.AgregarObservacionAsync(609, "CoordinadorCarrera", "General", "Texto no autorizado", 601));
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                service.EliminarObservacionAsync(701, 601));
        }
    }
}
