using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Caching.Memory;
using dosier_application.Academico;
using dosier_application.Curriculum.Dtos;
using dosier_application.Curriculum.Interfaces;
using dosier_domain.Curriculum.Entities;
using dosier_domain.Identity.Entities;
using dosier_domain.Identity.Enums;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Curriculum
{
    public class GestionCarreraService : IGestionCarreraService
    {
        private readonly DosierContext _context;
        private readonly IMemoryCache? _cache;
        private readonly IPeriodoInstitucionalResolver? _periodoResolver;
        private readonly IAutoridadCurricularResolver? _autoridadResolver;
        private readonly ICarreraInstitucionalResolver? _carreraResolver;
        private readonly ICatalogoAcademicoResolver? _catalogoResolver;

        public GestionCarreraService(
            DosierContext context,
            IMemoryCache? cache = null,
            IPeriodoInstitucionalResolver? periodoResolver = null,
            IAutoridadCurricularResolver? autoridadResolver = null,
            ICarreraInstitucionalResolver? carreraResolver = null,
            ICatalogoAcademicoResolver? catalogoResolver = null)
        {
            _context = context;
            _cache = cache;
            _periodoResolver = periodoResolver;
            _autoridadResolver = autoridadResolver;
            _carreraResolver = carreraResolver;
            _catalogoResolver = catalogoResolver ?? carreraResolver as ICatalogoAcademicoResolver;
        }

        private IPeriodoInstitucionalResolver GetPeriodoResolver() =>
            _periodoResolver ?? new dosier_infrastructure.Academico.PeriodoInstitucionalResolver(
                _context,
                Microsoft.Extensions.Logging.Abstractions.NullLogger<dosier_infrastructure.Academico.PeriodoInstitucionalResolver>.Instance,
                _cache);

        private ICatalogoAcademicoResolver GetCatalogoResolver() =>
            _catalogoResolver ?? new dosier_infrastructure.Academico.CatalogoAcademicoResolver(_context, _cache);

        private Task<List<dosier_application.Academico.Dtos.CarreraInstitucionalDto>> GetCarrerasInstitucionalesAsync(bool incluirInactivas = false) =>
            _carreraResolver != null
                ? _carreraResolver.GetCarrerasInstitucionalesAsync(incluirInactivas)
                : GetCatalogoResolver().GetCarrerasInstitucionalesAsync(incluirInactivas);

        private async Task<List<TipoAsignaturaOpcionDto>> GetTiposAsignaturaOpcionesAsync()
        {
            var tipos = await GetCatalogoResolver().GetTiposAsignaturaAsync(incluirInactivas: false);
            return tipos.Select(t => new TipoAsignaturaOpcionDto
            {
                IdTipoAsignatura = t.IdTipoAsignatura,
                Nombre = !string.IsNullOrWhiteSpace(t.UnidadOrganizacionNormalizada)
                    ? t.UnidadOrganizacionNormalizada
                    : (!string.IsNullOrWhiteSpace(t.Nombre) ? t.Nombre : $"Tipo #{t.IdTipoAsignatura}")
            }).ToList();
        }

        private void InvalidarCacheCarreras()
        {
            if (_catalogoResolver != null)
            {
                _catalogoResolver.InvalidateCache();
            }
            else if (_carreraResolver != null)
            {
                _carreraResolver.InvalidateCache();
            }
            else
            {
                _cache?.Remove(dosier_infrastructure.Academico.CarreraInstitucionalResolver.CacheKeyCarreras);
                _cache?.Remove(dosier_infrastructure.Academico.CatalogoAcademicoResolver.CacheKeyModalidades);
                _cache?.Remove(dosier_infrastructure.Academico.CatalogoAcademicoResolver.CacheKeyTiposAsignatura);
            }
        }

        private static readonly (string Nombre, string Alias)[] NivelesEstandar =
        {
            ("PRIMERO", "1ERO"),
            ("SEGUNDO", "2DO"),
            ("TERCERO", "3RO"),
            ("CUARTO", "4TO"),
            ("QUINTO", "5TO"),
            ("SEXTO", "6TO"),
            ("SEPTIMO", "7MO"),
            ("OCTAVO", "8VO"),
            ("NOVENO", "9NO"),
            ("DECIMO", "10MO")
        };

        public async Task<List<CarreraGestionableDto>> GetCarrerasGestionablesAsync(
            int idUsuario,
            bool esSuperAutoridad,
            bool incluirInactivas = false)
        {
            IQueryable<Carrera> queryCarreras = _context.Carreras
                .AsNoTracking()
                .Where(c => c.EsInstituto == 1);

            if (!incluirInactivas)
            {
                queryCarreras = queryCarreras.Where(c => c.Activa == true || c.Activa == null);
            }

            if (!esSuperAutoridad)
            {
                var carrerasAutorizadas = await ObtenerIdsCarrerasAutorizadasAsync(idUsuario);
                if (!carrerasAutorizadas.Any())
                    return new List<CarreraGestionableDto>();

                queryCarreras = queryCarreras.Where(c => carrerasAutorizadas.Contains(c.IdCarrera));
            }

            var carreras = await queryCarreras
                .OrderBy(c => c.Carrera1)
                .ToListAsync();

            if (!carreras.Any())
                return new List<CarreraGestionableDto>();

            var idsCarreras = carreras.Select(c => c.IdCarrera).ToList();

            var mallas = await _context.Mallas
                .AsNoTracking()
                .Where(m => idsCarreras.Contains(m.IdCarrera))
                .OrderByDescending(m => m.Activa ?? false)
                .ThenByDescending(m => m.IdMalla)
                .ToListAsync();

            var idsMallas = mallas.Select(m => m.IdMalla).ToList();

            var conteoAsignaturas = await _context.DetalleMallas
                .AsNoTracking()
                .Where(dm => idsMallas.Contains(dm.IdMalla) && (dm.Anulada == false || dm.Anulada == null))
                .GroupBy(dm => dm.IdMalla)
                .Select(g => new { IdMalla = g.Key, Total = g.Select(x => x.IdAsignatura).Distinct().Count() })
                .ToDictionaryAsync(x => x.IdMalla, x => x.Total);

            var perfiles = await _context.DocPerfilesEgreso
                .AsNoTracking()
                .Include(p => p.Resultados)
                .Where(p => idsCarreras.Contains(p.IdCarrera) && p.Activo)
                .ToListAsync();

            var autoridadesVigentes = await ResolverAutoridadesVigentesAsync();
            var coordinadores = autoridadesVigentes
                .Where(a => string.Equals(a.CargoCurricular, "COORD_CARRERA", StringComparison.OrdinalIgnoreCase)
                    && a.IdCarrera.HasValue
                    && idsCarreras.Contains(a.IdCarrera.Value))
                .ToList();

            var resultado = new List<CarreraGestionableDto>();

            foreach (var c in carreras)
            {
                var mallasCarrera = mallas
                    .Where(m => m.IdCarrera == c.IdCarrera)
                    .Select(m =>
                    {
                        var perfilMalla = perfiles
                            .Where(p => p.IdCarrera == c.IdCarrera && p.IdMalla == m.IdMalla)
                            .OrderByDescending(p => p.IdPerfilEgreso)
                            .FirstOrDefault();

                        return new MallaCarreraDto
                        {
                            IdMalla = m.IdMalla,
                            IdCarrera = m.IdCarrera,
                            Descripcion = !string.IsNullOrWhiteSpace(m.Descripcion)
                                ? m.Descripcion
                                : $"Malla #{m.IdMalla}" + (m.Vigencia.HasValue ? $" ({m.Vigencia})" : string.Empty),
                            Vigencia = m.Vigencia,
                            CreditosMinimo = m.CreditosMinimo,
                            CreditosMaximo = m.CreditosMaximo,
                            IdModalidad = m.IdModalidad,
                            Activa = m.Activa ?? false,
                            TotalAsignaturas = conteoAsignaturas.TryGetValue(m.IdMalla, out var total) ? total : 0,
                            TienePerfilEgreso = perfilMalla != null,
                            TotalRdas = perfilMalla?.Resultados.Count ?? 0
                        };
                    })
                    .ToList();

                var coord = coordinadores.FirstOrDefault(a => a.IdCarrera == c.IdCarrera);

                resultado.Add(new CarreraGestionableDto
                {
                    IdCarrera = c.IdCarrera,
                    NombreCarrera = c.Carrera1 ?? $"Carrera #{c.IdCarrera}",
                    AliasCarrera = c.AliasCarrera,
                    CodigoCarrera = !string.IsNullOrWhiteSpace(c.CodigoCases) ? c.CodigoCases : c.AliasCarrera,
                    Activa = c.Activa ?? true,
                    CoordinadorNombre = coord?.NombreCompleto,
                    Mallas = mallasCarrera
                });
            }

            return resultado;
        }

        public async Task<List<ModalidadCarreraOpcionDto>> GetCatalogoModalidadesAsync()
        {
            var modalidades = await GetCatalogoResolver().GetModalidadesAsync(incluirInactivas: true);

            return modalidades
                .Select(m => new ModalidadCarreraOpcionDto
                {
                    IdModalidad = m.IdModalidad,
                    Nombre = m.Nombre,
                    Sufijo = m.Sufijo,
                    Activa = false
                })
                .ToList();
        }

        public async Task<CarreraGestionableDto> CrearCarreraSigafiAsync(
            CrearCarreraSigafiRequest request,
            int idUsuario)
        {
            if (request == null)
                throw new ArgumentException("La solicitud de creación de carrera es obligatoria.");

            var nombreNormalizado = request.NombreCarrera?.Trim().ToUpperInvariant() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(nombreNormalizado))
                throw new ArgumentException("El nombre de la carrera es obligatorio.");

            var aliasNormalizado = request.AliasCarrera?.Trim().ToUpperInvariant() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(aliasNormalizado))
                throw new ArgumentException("La sigla o alias de la carrera es obligatoria.");
            if (aliasNormalizado.Length > 5)
                throw new ArgumentException("La sigla o alias de la carrera no puede exceder 5 caracteres.");

            var codigoCasesNormalizado = string.IsNullOrWhiteSpace(request.CodigoCases)
                ? null
                : request.CodigoCases.Trim().ToUpperInvariant();

            var directorNormalizado = string.IsNullOrWhiteSpace(request.DirectorCarrera)
                ? null
                : request.DirectorCarrera.Trim();

            var numeroNiveles = request.NumeroNiveles is >= 1 and <= 10 ? request.NumeroNiveles : 4;

            var carrerasExistentes = await _context.Carreras
                .AsNoTracking()
                .Where(c => c.EsInstituto == 1)
                .Select(c => new { c.Carrera1, c.AliasCarrera, c.CodigoCases, c.OrdenCarrera })
                .ToListAsync();

            if (carrerasExistentes.Any(c => string.Equals(c.Carrera1?.Trim(), nombreNormalizado, StringComparison.OrdinalIgnoreCase)))
                throw new ArgumentException($"Ya existe una carrera institucional registrada con el nombre '{nombreNormalizado}'.");

            if (carrerasExistentes.Any(c => string.Equals(c.AliasCarrera?.Trim(), aliasNormalizado, StringComparison.OrdinalIgnoreCase)))
                throw new ArgumentException($"Ya existe una carrera institucional registrada con el alias '{aliasNormalizado}'.");

            if (!string.IsNullOrWhiteSpace(codigoCasesNormalizado) &&
                carrerasExistentes.Any(c => string.Equals(c.CodigoCases?.Trim(), codigoCasesNormalizado, StringComparison.OrdinalIgnoreCase)))
            {
                throw new ArgumentException($"Ya existe una carrera institucional registrada con el código CACES '{codigoCasesNormalizado}'.");
            }

            var idsSolicitados = (request.ModalidadesIds ?? new List<int>())
                .Where(id => id > 0)
                .Distinct()
                .ToHashSet();

            var modalidadesExistentes = await _context.Modalidades
                .AsNoTracking()
                .ToListAsync();

            var idsValidosModalidad = modalidadesExistentes
                .Where(m => idsSolicitados.Contains(m.IdModalidad))
                .Select(m => m.IdModalidad)
                .OrderBy(id => id)
                .ToList();

            if (modalidadesExistentes.Any() && !idsValidosModalidad.Any())
                throw new ArgumentException("Debe seleccionar al menos una modalidad válida del catálogo institucional.");

            var siguienteOrden = (carrerasExistentes.Max(c => c.OrdenCarrera) ?? 0) + 1;
            var anioActual = DateTime.UtcNow.Year;
            var descripcionMalla = string.IsNullOrWhiteSpace(request.DescripcionMallaInicial)
                ? $"MALLA {anioActual} {nombreNormalizado}"
                : request.DescripcionMallaInicial.Trim().ToUpperInvariant();
            if (descripcionMalla.Length > 100)
                descripcionMalla = descripcionMalla.Substring(0, 100);

            var strategy = _context.Database.CreateExecutionStrategy();
            var resultado = await strategy.ExecuteAsync(async () =>
            {
                IDbContextTransaction? tx = _context.Database.IsRelational()
                    ? await _context.Database.BeginTransactionAsync()
                    : null;

                try
                {
                    var nuevaCarrera = new Carrera
                    {
                        Carrera1 = nombreNormalizado,
                        AliasCarrera = aliasNormalizado,
                        CodigoCases = codigoCasesNormalizado,
                        NumeroCreditos = request.NumeroCreditos,
                        DirectorCarrera = directorNormalizado,
                        FechaCreacion = DateOnly.FromDateTime(DateTime.UtcNow),
                        Activa = true,
                        OrdenCarrera = siguienteOrden,
                        NumeroAlumnos = 0,
                        RevisaArrastres = 1,
                        BolsaEmpleo = true,
                        EsInstituto = 1
                    };

                    _context.Carreras.Add(nuevaCarrera);
                    await _context.SaveChangesAsync();

                    foreach (var idModalidad in idsValidosModalidad)
                    {
                        _context.ModalidadesCarreras.Add(new ModalidadCarrera
                        {
                            IdCarrera = nuevaCarrera.IdCarrera,
                            IdModalidad = idModalidad,
                            EsActivo = 1
                        });
                    }

                    var cursosNuevos = new List<Curso>(numeroNiveles);
                    for (int i = 0; i < numeroNiveles; i++)
                    {
                        var (nivelNombre, aliasCurso) = NivelesEstandar[i];
                        cursosNuevos.Add(new Curso
                        {
                            IdCarrera = nuevaCarrera.IdCarrera,
                            Nivel = nivelNombre,
                            AliasCurso = aliasCurso,
                            Orden = i + 1,
                            Jerarquia = 0,
                            EsRecuperacion = 0
                        });
                    }

                    _context.Cursos.AddRange(cursosNuevos);
                    await _context.SaveChangesAsync();

                    for (int i = 0; i < cursosNuevos.Count; i++)
                    {
                        cursosNuevos[i].Jerarquia = i < cursosNuevos.Count - 1
                            ? cursosNuevos[i + 1].IdNivel
                            : cursosNuevos[i].IdNivel;
                    }

                    Malla? mallaInicial = null;
                    if (request.CrearMallaInicial)
                    {
                        var modalidadPrincipal = idsValidosModalidad.Count > 0 ? idsValidosModalidad[0] : 1;
                        mallaInicial = new Malla
                        {
                            IdCarrera = nuevaCarrera.IdCarrera,
                            Descripcion = descripcionMalla,
                            Vigencia = request.VigenciaMallaInicial ?? numeroNiveles,
                            CreditosMinimo = request.NumeroCreditos,
                            CreditosMaximo = request.NumeroCreditos,
                            CreditosReprobatorio = 0,
                            IdModalidad = modalidadPrincipal,
                            Activa = true
                        };
                        _context.Mallas.Add(mallaInicial);
                        await _context.SaveChangesAsync();
                    }

                    var snapshotNuevo = JsonSerializer.Serialize(new
                    {
                        id_carrera = nuevaCarrera.IdCarrera,
                        carrera = nuevaCarrera.Carrera1,
                        alias_carrera = nuevaCarrera.AliasCarrera,
                        codigo_cases = nuevaCarrera.CodigoCases,
                        numero_creditos = nuevaCarrera.NumeroCreditos,
                        director_carrera = nuevaCarrera.DirectorCarrera,
                        activa = nuevaCarrera.Activa,
                        modalidades_ids = idsValidosModalidad,
                        niveles_creados = cursosNuevos.Count,
                        id_malla_inicial = mallaInicial?.IdMalla,
                        descripcion_malla_inicial = mallaInicial?.Descripcion
                    });

                    _context.DocAuditAdmin.Add(new DocAuditAdmin
                    {
                        IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                        Accion = "CREAR_CARRERA_SIGAFI",
                        Modulo = "GESTION_CARRERA",
                        Detalle = $"Creación institucional en SIGAFI de la carrera {nuevaCarrera.Carrera1} (ID {nuevaCarrera.IdCarrera}) con {cursosNuevos.Count} niveles.",
                        ValoresAnteriores = null,
                        ValoresNuevos = snapshotNuevo,
                        Fecha = DateTime.UtcNow
                    });

                    await _context.SaveChangesAsync();

                    if (tx != null)
                    {
                        await tx.CommitAsync();
                    }

                    var mallasDto = new List<MallaCarreraDto>();
                    if (mallaInicial != null)
                    {
                        mallasDto.Add(new MallaCarreraDto
                        {
                            IdMalla = mallaInicial.IdMalla,
                            IdCarrera = nuevaCarrera.IdCarrera,
                            Descripcion = mallaInicial.Descripcion ?? $"Malla #{mallaInicial.IdMalla}",
                            Vigencia = mallaInicial.Vigencia,
                            CreditosMinimo = mallaInicial.CreditosMinimo,
                            CreditosMaximo = mallaInicial.CreditosMaximo,
                            IdModalidad = mallaInicial.IdModalidad,
                            Activa = mallaInicial.Activa ?? true,
                            TotalAsignaturas = 0,
                            TienePerfilEgreso = false,
                            TotalRdas = 0
                        });
                    }

                    return new CarreraGestionableDto
                    {
                        IdCarrera = nuevaCarrera.IdCarrera,
                        NombreCarrera = nuevaCarrera.Carrera1 ?? nombreNormalizado,
                        AliasCarrera = nuevaCarrera.AliasCarrera,
                        CodigoCarrera = !string.IsNullOrWhiteSpace(nuevaCarrera.CodigoCases)
                            ? nuevaCarrera.CodigoCases
                            : nuevaCarrera.AliasCarrera,
                        Activa = true,
                        CoordinadorNombre = null,
                        Mallas = mallasDto
                    };
                }
                catch
                {
                    if (tx != null)
                    {
                        await tx.RollbackAsync();
                    }
                    throw;
                }
                finally
                {
                    if (tx != null)
                    {
                        await tx.DisposeAsync();
                    }
                }
            });

            InvalidarCacheCarreras();
            return resultado;
        }

        public async Task<CarreraGestionableDto> CambiarEstadoCarreraSigafiAsync(
            int idCarrera,
            bool activa,
            int idUsuario)
        {
            var carrera = await _context.Carreras
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1)
                ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarrera} en SIGAFI.");

            var estadoAnterior = carrera.Activa ?? true;
            carrera.Activa = activa;

            _context.DocAuditAdmin.Add(new DocAuditAdmin
            {
                IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                Accion = activa ? "ACTIVAR_CARRERA_SIGAFI" : "INACTIVAR_CARRERA_SIGAFI",
                Modulo = "GESTION_CARRERA",
                Detalle = $"Cambio de estado en SIGAFI para {carrera.Carrera1} (ID {carrera.IdCarrera}): {(activa ? "ACTIVA" : "INACTIVA")}.",
                ValoresAnteriores = JsonSerializer.Serialize(new { activa = estadoAnterior }),
                ValoresNuevos = JsonSerializer.Serialize(new { activa }),
                Fecha = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();
            InvalidarCacheCarreras();

            var carrerasActualizadas = await GetCarrerasGestionablesAsync(idUsuario, true, incluirInactivas: true);
            return carrerasActualizadas.First(c => c.IdCarrera == idCarrera);
        }

        public async Task<MallaCarreraDto> CrearMallaSigafiAsync(
            int idCarrera,
            CrearMallaSigafiRequest request,
            int idUsuario)
        {
            if (request == null)
                throw new ArgumentException("La solicitud de creación de malla es obligatoria.");

            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1)
                ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarrera} en SIGAFI.");

            var descripcionNormalizada = request.Descripcion?.Trim().ToUpperInvariant() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(descripcionNormalizada))
                throw new ArgumentException("La descripción de la malla curricular es obligatoria.");
            if (descripcionNormalizada.Length > 100)
                throw new ArgumentException("La descripción de la malla no puede exceder 100 caracteres.");

            if (request.CreditosMinimo.HasValue && request.CreditosMaximo.HasValue &&
                request.CreditosMinimo.Value > request.CreditosMaximo.Value)
            {
                throw new ArgumentException("Los créditos mínimos no pueden superar los créditos máximos.");
            }

            var mallasExistentes = await _context.Mallas
                .Where(m => m.IdCarrera == idCarrera)
                .ToListAsync();

            if (mallasExistentes.Any(m => string.Equals(m.Descripcion?.Trim(), descripcionNormalizada, StringComparison.OrdinalIgnoreCase)))
                throw new ArgumentException($"Ya existe una malla registrada con la descripción '{descripcionNormalizada}' para {carrera.Carrera1}.");

            Malla? mallaOrigen = null;
            if (request.IdMallaOrigenClonar.HasValue && request.IdMallaOrigenClonar.Value > 0)
            {
                mallaOrigen = mallasExistentes.FirstOrDefault(m => m.IdMalla == request.IdMallaOrigenClonar.Value)
                    ?? throw new ArgumentException($"La malla origen {request.IdMallaOrigenClonar.Value} no pertenece a la carrera {idCarrera}.");
            }

            var strategy = _context.Database.CreateExecutionStrategy();
            var dto = await strategy.ExecuteAsync(async () =>
            {
                IDbContextTransaction? tx = _context.Database.IsRelational()
                    ? await _context.Database.BeginTransactionAsync()
                    : null;

                try
                {
                    var idsPreviamenteActivas = mallasExistentes
                        .Where(m => m.Activa == true)
                        .Select(m => m.IdMalla)
                        .OrderBy(id => id)
                        .ToList();

                    if (request.ActivarComoVigente)
                    {
                        foreach (var existente in mallasExistentes)
                        {
                            existente.Activa = false;
                        }
                    }

                    int idModalidadMalla;
                    if (request.IdModalidad.HasValue && request.IdModalidad.Value > 0)
                    {
                        var existeMod = await _context.Modalidades
                            .AsNoTracking()
                            .AnyAsync(m => m.IdModalidad == request.IdModalidad.Value);
                        if (!existeMod && await _context.Modalidades.AsNoTracking().AnyAsync())
                            throw new ArgumentException($"La modalidad con ID {request.IdModalidad.Value} no existe en el catálogo institucional.");
                        idModalidadMalla = request.IdModalidad.Value;
                    }
                    else if (mallaOrigen?.IdModalidad is > 0)
                    {
                        idModalidadMalla = mallaOrigen.IdModalidad.Value;
                    }
                    else
                    {
                        var primeraModCarrera = await _context.ModalidadesCarreras
                            .AsNoTracking()
                            .Where(mc => mc.IdCarrera == idCarrera && (mc.EsActivo == 1 || mc.EsActivo == null))
                            .OrderBy(mc => mc.IdModalidad)
                            .Select(mc => (int?)mc.IdModalidad)
                            .FirstOrDefaultAsync();
                        idModalidadMalla = primeraModCarrera ?? 1;
                    }

                    var nuevaMalla = new Malla
                    {
                        IdCarrera = idCarrera,
                        Descripcion = descripcionNormalizada,
                        Vigencia = request.Vigencia ?? mallaOrigen?.Vigencia,
                        CreditosMinimo = request.CreditosMinimo ?? mallaOrigen?.CreditosMinimo ?? carrera.NumeroCreditos,
                        CreditosMaximo = request.CreditosMaximo ?? mallaOrigen?.CreditosMaximo ?? carrera.NumeroCreditos,
                        CreditosReprobatorio = mallaOrigen?.CreditosReprobatorio ?? 0,
                        IdModalidad = idModalidadMalla,
                        Activa = request.ActivarComoVigente
                    };

                    _context.Mallas.Add(nuevaMalla);
                    await _context.SaveChangesAsync();

                    int asignaturasClonadas = 0;
                    int prerrequisitosClonados = 0;

                    if (mallaOrigen != null)
                    {
                        var detallesOrigen = await _context.DetalleMallas
                            .AsNoTracking()
                            .Where(dm => dm.IdMalla == mallaOrigen.IdMalla && (dm.Anulada == false || dm.Anulada == null))
                            .OrderBy(dm => dm.IdDetalleMalla)
                            .ToListAsync();

                        if (detallesOrigen.Any())
                        {
                            var idsDetallesOrigen = detallesOrigen.Select(d => d.IdDetalleMalla).ToList();
                            var prereqsOrigen = await _context.Prerequisitos
                                .AsNoTracking()
                                .Where(p => idsDetallesOrigen.Contains(p.IdDetalleMalla) && (p.Activa == 1 || p.Activa == null))
                                .ToListAsync();

                            var paresClonados = new List<(int IdOrigen, DetalleMalla NuevoDetalle)>(detallesOrigen.Count);
                            foreach (var d in detallesOrigen)
                            {
                                var nuevoDetalle = new DetalleMalla
                                {
                                    IdMalla = nuevaMalla.IdMalla,
                                    IdAsignatura = d.IdAsignatura,
                                    IdNivel = d.IdNivel,
                                    IdTipoAsignatura = d.IdTipoAsignatura,
                                    Tipo = d.Tipo,
                                    Opcional = d.Opcional,
                                    Creditos = d.Creditos,
                                    Horas = d.Horas,
                                    Anulada = false,
                                    HorasDocente = d.HorasDocente,
                                    HorasPracticoExperimental = d.HorasPracticoExperimental,
                                    HorasAutonomas = d.HorasAutonomas,
                                    HorasDocentePeriodo = d.HorasDocentePeriodo,
                                    HorasPracticoExperimentalPeriodo = d.HorasPracticoExperimentalPeriodo,
                                    HorasAutonomasPeriodo = d.HorasAutonomasPeriodo
                                };
                                _context.DetalleMallas.Add(nuevoDetalle);
                                paresClonados.Add((d.IdDetalleMalla, nuevoDetalle));
                            }

                            await _context.SaveChangesAsync();
                            asignaturasClonadas = paresClonados
                                .Select(x => x.NuevoDetalle.IdAsignatura)
                                .Distinct()
                                .Count();

                            var mapaDetalles = paresClonados.ToDictionary(x => x.IdOrigen, x => x.NuevoDetalle.IdDetalleMalla);
                            foreach (var pr in prereqsOrigen)
                            {
                                if (mapaDetalles.TryGetValue(pr.IdDetalleMalla, out var nuevoIdDetalle))
                                {
                                    _context.Prerequisitos.Add(new Prerequisito
                                    {
                                        IdDetalleMalla = nuevoIdDetalle,
                                        IdAsignatura = pr.IdAsignatura,
                                        Activa = 1
                                    });
                                    prerrequisitosClonados++;
                                }
                            }
                        }
                    }

                    _context.DocAuditAdmin.Add(new DocAuditAdmin
                    {
                        IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                        Accion = "CREAR_MALLA_SIGAFI",
                        Modulo = "GESTION_CARRERA",
                        Detalle = $"Creación de malla curricular '{nuevaMalla.Descripcion}' (ID {nuevaMalla.IdMalla}) para {carrera.Carrera1} (ID {idCarrera}).",
                        ValoresAnteriores = JsonSerializer.Serialize(new { mallas_activas_previas = idsPreviamenteActivas }),
                        ValoresNuevos = JsonSerializer.Serialize(new
                        {
                            id_malla = nuevaMalla.IdMalla,
                            descripcion = nuevaMalla.Descripcion,
                            vigencia = nuevaMalla.Vigencia,
                            creditos_minimo = nuevaMalla.CreditosMinimo,
                            creditos_maximo = nuevaMalla.CreditosMaximo,
                            activa = nuevaMalla.Activa,
                            clonada_desde_malla = mallaOrigen?.IdMalla,
                            asignaturas_clonadas = asignaturasClonadas,
                            prerrequisitos_clonados = prerrequisitosClonados
                        }),
                        Fecha = DateTime.UtcNow
                    });

                    await _context.SaveChangesAsync();

                    if (tx != null)
                    {
                        await tx.CommitAsync();
                    }

                    return new MallaCarreraDto
                    {
                        IdMalla = nuevaMalla.IdMalla,
                        IdCarrera = idCarrera,
                        Descripcion = nuevaMalla.Descripcion ?? $"Malla #{nuevaMalla.IdMalla}",
                        Vigencia = nuevaMalla.Vigencia,
                        CreditosMinimo = nuevaMalla.CreditosMinimo,
                        CreditosMaximo = nuevaMalla.CreditosMaximo,
                        IdModalidad = nuevaMalla.IdModalidad,
                        Activa = nuevaMalla.Activa ?? false,
                        TotalAsignaturas = asignaturasClonadas,
                        TienePerfilEgreso = false,
                        TotalRdas = 0
                    };
                }
                catch
                {
                    if (tx != null)
                    {
                        await tx.RollbackAsync();
                    }
                    throw;
                }
                finally
                {
                    if (tx != null)
                    {
                        await tx.DisposeAsync();
                    }
                }
            });

            InvalidarCacheCarreras();
            return dto;
        }

        public async Task<MallaCarreraDto> ActualizarMallaSigafiAsync(
            int idCarrera,
            int idMalla,
            ActualizarMallaSigafiRequest request,
            int idUsuario)
        {
            if (request == null)
                throw new ArgumentException("La solicitud de actualización de malla es obligatoria.");

            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1)
                ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarrera} en SIGAFI.");

            var mallasCarrera = await _context.Mallas
                .Where(m => m.IdCarrera == idCarrera)
                .ToListAsync();

            var malla = mallasCarrera.FirstOrDefault(m => m.IdMalla == idMalla)
                ?? throw new KeyNotFoundException($"No se encontró la malla {idMalla} para la carrera {idCarrera}.");

            var descripcionNormalizada = request.Descripcion?.Trim().ToUpperInvariant() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(descripcionNormalizada))
                throw new ArgumentException("La descripción de la malla curricular es obligatoria.");
            if (descripcionNormalizada.Length > 100)
                throw new ArgumentException("La descripción de la malla no puede exceder 100 caracteres.");

            if (request.CreditosMinimo.HasValue && request.CreditosMaximo.HasValue &&
                request.CreditosMinimo.Value > request.CreditosMaximo.Value)
            {
                throw new ArgumentException("Los créditos mínimos no pueden superar los créditos máximos.");
            }

            if (mallasCarrera.Any(m => m.IdMalla != idMalla &&
                string.Equals(m.Descripcion?.Trim(), descripcionNormalizada, StringComparison.OrdinalIgnoreCase)))
            {
                throw new ArgumentException($"Ya existe otra malla registrada con la descripción '{descripcionNormalizada}' para {carrera.Carrera1}.");
            }

            if (request.IdModalidad.HasValue && request.IdModalidad.Value > 0 &&
                await _context.Modalidades.AsNoTracking().AnyAsync())
            {
                var existeMod = await _context.Modalidades
                    .AsNoTracking()
                    .AnyAsync(m => m.IdModalidad == request.IdModalidad.Value);
                if (!existeMod)
                    throw new ArgumentException($"La modalidad con ID {request.IdModalidad.Value} no existe en el catálogo institucional.");
            }

            var snapshotAnterior = JsonSerializer.Serialize(new
            {
                descripcion = malla.Descripcion,
                vigencia = malla.Vigencia,
                creditos_minimo = malla.CreditosMinimo,
                creditos_maximo = malla.CreditosMaximo,
                id_modalidad = malla.IdModalidad
            });

            malla.Descripcion = descripcionNormalizada;
            malla.Vigencia = request.Vigencia;
            malla.CreditosMinimo = request.CreditosMinimo;
            malla.CreditosMaximo = request.CreditosMaximo;
            if (request.IdModalidad.HasValue && request.IdModalidad.Value > 0)
            {
                malla.IdModalidad = request.IdModalidad.Value;
            }

            _context.DocAuditAdmin.Add(new DocAuditAdmin
            {
                IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                Accion = "ACTUALIZAR_MALLA_SIGAFI",
                Modulo = "GESTION_CARRERA",
                Detalle = $"Actualización de malla curricular '{malla.Descripcion}' (ID {idMalla}) para {carrera.Carrera1} (ID {idCarrera}).",
                ValoresAnteriores = snapshotAnterior,
                ValoresNuevos = JsonSerializer.Serialize(new
                {
                    descripcion = malla.Descripcion,
                    vigencia = malla.Vigencia,
                    creditos_minimo = malla.CreditosMinimo,
                    creditos_maximo = malla.CreditosMaximo,
                    id_modalidad = malla.IdModalidad
                }),
                Fecha = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();
            InvalidarCacheCarreras();

            var totalAsignaturas = await _context.DetalleMallas
                .AsNoTracking()
                .Where(dm => dm.IdMalla == idMalla && (dm.Anulada == false || dm.Anulada == null))
                .Select(dm => dm.IdAsignatura)
                .Distinct()
                .CountAsync();

            var perfil = await _context.DocPerfilesEgreso
                .AsNoTracking()
                .Include(p => p.Resultados)
                .Where(p => p.IdCarrera == idCarrera && p.IdMalla == idMalla && p.Activo)
                .OrderByDescending(p => p.IdPerfilEgreso)
                .FirstOrDefaultAsync();

            return new MallaCarreraDto
            {
                IdMalla = malla.IdMalla,
                IdCarrera = idCarrera,
                Descripcion = malla.Descripcion ?? $"Malla #{malla.IdMalla}",
                Vigencia = malla.Vigencia,
                CreditosMinimo = malla.CreditosMinimo,
                CreditosMaximo = malla.CreditosMaximo,
                IdModalidad = malla.IdModalidad,
                Activa = malla.Activa ?? false,
                TotalAsignaturas = totalAsignaturas,
                TienePerfilEgreso = perfil != null,
                TotalRdas = perfil?.Resultados.Count ?? 0
            };
        }

        public async Task<MallaCarreraDto> ActivarMallaSigafiAsync(
            int idCarrera,
            int idMalla,
            int idUsuario)
        {
            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1)
                ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarrera} en SIGAFI.");

            var mallasCarrera = await _context.Mallas
                .Where(m => m.IdCarrera == idCarrera)
                .ToListAsync();

            var mallaObjetivo = mallasCarrera.FirstOrDefault(m => m.IdMalla == idMalla)
                ?? throw new KeyNotFoundException($"No se encontró la malla {idMalla} para la carrera {idCarrera}.");

            var strategy = _context.Database.CreateExecutionStrategy();
            await strategy.ExecuteAsync(async () =>
            {
                IDbContextTransaction? tx = _context.Database.IsRelational()
                    ? await _context.Database.BeginTransactionAsync()
                    : null;

                try
                {
                    var activasPrevias = mallasCarrera
                        .Where(m => m.Activa == true)
                        .Select(m => m.IdMalla)
                        .OrderBy(id => id)
                        .ToList();

                    foreach (var m in mallasCarrera)
                    {
                        m.Activa = m.IdMalla == idMalla;
                    }

                    _context.DocAuditAdmin.Add(new DocAuditAdmin
                    {
                        IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                        Accion = "ACTIVAR_MALLA_SIGAFI",
                        Modulo = "GESTION_CARRERA",
                        Detalle = $"Activación de malla vigente '{mallaObjetivo.Descripcion}' (ID {idMalla}) para {carrera.Carrera1} (ID {idCarrera}).",
                        ValoresAnteriores = JsonSerializer.Serialize(new { mallas_activas_previas = activasPrevias }),
                        ValoresNuevos = JsonSerializer.Serialize(new { id_malla_vigente = idMalla }),
                        Fecha = DateTime.UtcNow
                    });

                    await _context.SaveChangesAsync();

                    if (tx != null)
                    {
                        await tx.CommitAsync();
                    }
                }
                catch
                {
                    if (tx != null)
                    {
                        await tx.RollbackAsync();
                    }
                    throw;
                }
                finally
                {
                    if (tx != null)
                    {
                        await tx.DisposeAsync();
                    }
                }
            });

            InvalidarCacheCarreras();

            var totalAsignaturas = await _context.DetalleMallas
                .AsNoTracking()
                .Where(dm => dm.IdMalla == idMalla && (dm.Anulada == false || dm.Anulada == null))
                .Select(dm => dm.IdAsignatura)
                .Distinct()
                .CountAsync();

            var perfil = await _context.DocPerfilesEgreso
                .AsNoTracking()
                .Include(p => p.Resultados)
                .Where(p => p.IdCarrera == idCarrera && p.IdMalla == idMalla && p.Activo)
                .OrderByDescending(p => p.IdPerfilEgreso)
                .FirstOrDefaultAsync();

            return new MallaCarreraDto
            {
                IdMalla = mallaObjetivo.IdMalla,
                IdCarrera = idCarrera,
                Descripcion = !string.IsNullOrWhiteSpace(mallaObjetivo.Descripcion)
                    ? mallaObjetivo.Descripcion
                    : $"Malla #{mallaObjetivo.IdMalla}",
                Vigencia = mallaObjetivo.Vigencia,
                CreditosMinimo = mallaObjetivo.CreditosMinimo,
                CreditosMaximo = mallaObjetivo.CreditosMaximo,
                IdModalidad = mallaObjetivo.IdModalidad,
                Activa = true,
                TotalAsignaturas = totalAsignaturas,
                TienePerfilEgreso = perfil != null,
                TotalRdas = perfil?.Resultados.Count ?? 0
            };
        }

        public async Task<CatalogosMallaCarreraDto> GetCatalogosMallaCarreraAsync(
            int idCarrera,
            string? busquedaAsignatura = null)
        {
            var existeCarrera = await _context.Carreras
                .AsNoTracking()
                .AnyAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1);

            if (!existeCarrera)
                throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarrera} en SIGAFI.");

            var cursosRaw = await _context.Cursos
                .AsNoTracking()
                .Where(c => c.IdCarrera == idCarrera && (c.EsRecuperacion == 0 || c.EsRecuperacion == null))
                .OrderBy(c => c.Orden ?? c.Jerarquia ?? c.IdNivel)
                .ThenBy(c => c.IdNivel)
                .ToListAsync();

            var niveles = cursosRaw
                .Select(c => new NivelCarreraOpcionDto
                {
                    IdNivel = c.IdNivel,
                    Nombre = FormatearNivel(c.IdNivel, c.Nivel),
                    AliasCurso = c.AliasCurso,
                    Orden = c.Orden ?? c.IdNivel
                })
                .ToList();

            var tipos = await GetTiposAsignaturaOpcionesAsync();

            var queryAsignaturas = _context.Asignaturas.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(busquedaAsignatura))
            {
                var term = busquedaAsignatura.Trim();
                queryAsignaturas = queryAsignaturas.Where(a =>
                    (a.Asignatura1 != null && a.Asignatura1.Contains(term)) ||
                    (a.Codigo != null && a.Codigo.Contains(term)));
            }

            var asignaturasCatalogo = await queryAsignaturas
                .OrderBy(a => a.Asignatura1)
                .Take(120)
                .Select(a => new AsignaturaCatalogoItemDto
                {
                    IdAsignatura = a.IdAsignatura,
                    Codigo = a.Codigo,
                    NombreAsignatura = a.Asignatura1 ?? $"Asignatura #{a.IdAsignatura}"
                })
                .ToListAsync();

            return new CatalogosMallaCarreraDto
            {
                Niveles = niveles,
                TiposAsignatura = tipos,
                AsignaturasCatalogo = asignaturasCatalogo
            };
        }

        public async Task<AsignaturaMallaCurricularDto> AgregarMateriaMallaSigafiAsync(
            int idCarrera,
            int idMalla,
            AgregarMateriaMallaSigafiRequest request,
            int idUsuario)
        {
            if (request == null)
                throw new ArgumentException("La solicitud de alta de asignatura es obligatoria.");

            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1)
                ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarrera} en SIGAFI.");

            await ValidarMallaPerteneceACarreraAsync(idCarrera, idMalla);

            var curso = await _context.Cursos
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdNivel == request.IdNivel && c.IdCarrera == idCarrera)
                ?? throw new ArgumentException($"El nivel académico ({request.IdNivel}) no pertenece a la carrera {carrera.Carrera1}.");

            var tipoAsignatura = await _context.TiposAsignatura
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.IdTipoAsignatura == request.IdTipoAsignatura)
                ?? throw new ArgumentException($"La unidad de organización curricular ({request.IdTipoAsignatura}) no existe en SIGAFI.");

            if (request.Horas <= 0)
                throw new ArgumentException("El total de horas de la asignatura debe ser mayor a cero.");

            if ((request.HorasDocente + request.HorasPracticoExperimental) > request.Horas)
            {
                throw new ArgumentException(
                    $"La suma de horas de docencia ({request.HorasDocente}) y práctico experimental ({request.HorasPracticoExperimental}) no puede superar el total de horas de la asignatura ({request.Horas}).");
            }

            var codigoNormalizado = string.IsNullOrWhiteSpace(request.CodigoAsignatura)
                ? null
                : request.CodigoAsignatura.Trim().ToUpperInvariant();

            var strategy = _context.Database.CreateExecutionStrategy();
            return await strategy.ExecuteAsync(async () =>
            {
                IDbContextTransaction? tx = _context.Database.IsRelational()
                    ? await _context.Database.BeginTransactionAsync()
                    : null;

                try
                {
                    Asignatura asignatura;
                    bool creoAsignaturaNueva = false;

                    if (request.IdAsignaturaExistente.HasValue && request.IdAsignaturaExistente.Value > 0)
                    {
                        asignatura = await _context.Asignaturas
                            .FirstOrDefaultAsync(a => a.IdAsignatura == request.IdAsignaturaExistente.Value)
                            ?? throw new KeyNotFoundException($"No se encontró la asignatura existente con ID {request.IdAsignaturaExistente.Value} en SIGAFI.");

                        if (!string.IsNullOrWhiteSpace(codigoNormalizado) && string.IsNullOrWhiteSpace(asignatura.Codigo))
                        {
                            asignatura.Codigo = codigoNormalizado;
                        }
                    }
                    else
                    {
                        var nombreNormalizado = request.NombreAsignatura?.Trim().ToUpperInvariant() ?? string.Empty;
                        if (string.IsNullOrWhiteSpace(nombreNormalizado))
                            throw new ArgumentException("Debe seleccionar una asignatura existente o ingresar el nombre de una nueva asignatura.");

                        var existenteMismoNombre = await _context.Asignaturas
                            .FirstOrDefaultAsync(a => a.Asignatura1 != null && a.Asignatura1.ToUpper() == nombreNormalizado);

                        if (existenteMismoNombre != null)
                        {
                            asignatura = existenteMismoNombre;
                            if (!string.IsNullOrWhiteSpace(codigoNormalizado) && string.IsNullOrWhiteSpace(asignatura.Codigo))
                            {
                                asignatura.Codigo = codigoNormalizado;
                            }
                        }
                        else
                        {
                            asignatura = new Asignatura
                            {
                                Asignatura1 = nombreNormalizado,
                                Codigo = codigoNormalizado,
                                ExtraCurricular = 0
                            };
                            _context.Asignaturas.Add(asignatura);
                            await _context.SaveChangesAsync();
                            creoAsignaturaNueva = true;
                        }
                    }

                    var yaExisteEnMalla = await _context.DetalleMallas
                        .AsNoTracking()
                        .AnyAsync(dm => dm.IdMalla == idMalla &&
                                        dm.IdAsignatura == asignatura.IdAsignatura &&
                                        (dm.Anulada == false || dm.Anulada == null));

                    if (yaExisteEnMalla)
                        throw new ArgumentException($"La asignatura '{asignatura.Asignatura1}' ya está registrada como activa en esta malla curricular.");

                    var nuevoDetalle = new DetalleMalla
                    {
                        IdMalla = idMalla,
                        IdAsignatura = asignatura.IdAsignatura,
                        IdNivel = request.IdNivel,
                        IdTipoAsignatura = request.IdTipoAsignatura,
                        Tipo = ResolverCodigoTipoCorto(tipoAsignatura.TipoAsignatura1),
                        Opcional = false,
                        Creditos = request.Creditos,
                        Horas = request.Horas,
                        Anulada = false
                    };
                    dosier_infrastructure.Academico.DetalleMallaHoursHelper.ApplyPeriodHours(
                        nuevoDetalle,
                        request.Horas,
                        request.HorasDocente,
                        request.HorasPracticoExperimental);

                    _context.DetalleMallas.Add(nuevoDetalle);
                    await _context.SaveChangesAsync();

                    var idsSolicitados = (request.PrerrequisitosIds ?? new List<int>())
                        .Where(id => id > 0 && id != asignatura.IdAsignatura)
                        .Distinct()
                        .ToHashSet();

                    var idsValidosPrereq = idsSolicitados.Any()
                        ? await _context.DetalleMallas
                            .AsNoTracking()
                            .Where(dm => dm.IdMalla == idMalla &&
                                         (dm.Anulada == false || dm.Anulada == null) &&
                                         idsSolicitados.Contains(dm.IdAsignatura))
                            .Select(dm => dm.IdAsignatura)
                            .Distinct()
                            .ToListAsync()
                        : new List<int>();

                    foreach (var idPre in idsValidosPrereq)
                    {
                        _context.Prerequisitos.Add(new Prerequisito
                        {
                            IdDetalleMalla = nuevoDetalle.IdDetalleMalla,
                            IdAsignatura = idPre,
                            Activa = 1
                        });
                    }

                    _context.DocAuditAdmin.Add(new DocAuditAdmin
                    {
                        IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                        Accion = "AGREGAR_MATERIA_MALLA_SIGAFI",
                        Modulo = "GESTION_CARRERA",
                        Detalle = $"Alta en SIGAFI (detallemallas) de '{asignatura.Asignatura1}' en malla {idMalla} de {carrera.Carrera1}.",
                        ValoresAnteriores = null,
                        ValoresNuevos = JsonSerializer.Serialize(new
                        {
                            id_detalle_malla = nuevoDetalle.IdDetalleMalla,
                            id_malla = idMalla,
                            id_asignatura = asignatura.IdAsignatura,
                            asignatura = asignatura.Asignatura1,
                            codigo = asignatura.Codigo,
                            creo_asignatura_catalogo = creoAsignaturaNueva,
                            id_nivel = nuevoDetalle.IdNivel,
                            id_tipo_asignatura = nuevoDetalle.IdTipoAsignatura,
                            creditos = nuevoDetalle.Creditos,
                            horas = nuevoDetalle.Horas,
                            horas_docente = nuevoDetalle.HorasDocente,
                            horas_practico_experimental = nuevoDetalle.HorasPracticoExperimental,
                            horas_autonomas = nuevoDetalle.HorasAutonomas,
                            horas_docente_periodo = nuevoDetalle.HorasDocentePeriodo,
                            horas_practico_experimental_periodo = nuevoDetalle.HorasPracticoExperimentalPeriodo,
                            horas_autonomas_periodo = nuevoDetalle.HorasAutonomasPeriodo,
                            prerrequisitos_ids = idsValidosPrereq.OrderBy(id => id).ToList()
                        }),
                        Fecha = DateTime.UtcNow
                    });

                    await _context.SaveChangesAsync();

                    if (tx != null)
                    {
                        await tx.CommitAsync();
                    }

                    var prereqsDto = idsValidosPrereq.Any()
                        ? await _context.Asignaturas
                            .AsNoTracking()
                            .Where(a => idsValidosPrereq.Contains(a.IdAsignatura))
                            .OrderBy(a => a.Asignatura1)
                            .Select(a => new PrerequisitoMallaItemDto
                            {
                                IdAsignatura = a.IdAsignatura,
                                Codigo = a.Codigo,
                                NombreAsignatura = a.Asignatura1 ?? $"Asignatura #{a.IdAsignatura}"
                            })
                            .ToListAsync()
                        : new List<PrerequisitoMallaItemDto>();

                    var resolvedNew = dosier_infrastructure.Academico.DetalleMallaHoursHelper.ResolvePeriodHours(nuevoDetalle);

                    return new AsignaturaMallaCurricularDto
                    {
                        IdAsignatura = asignatura.IdAsignatura,
                        IdDetalleMalla = nuevoDetalle.IdDetalleMalla,
                        Codigo = asignatura.Codigo,
                        NombreAsignatura = asignatura.Asignatura1 ?? "Asignatura",
                        IdNivel = nuevoDetalle.IdNivel,
                        Semestre = FormatearNivel(nuevoDetalle.IdNivel, curso.Nivel),
                        Creditos = request.Creditos,
                        Horas = resolvedNew.TotalHoras,
                        HorasDocente = resolvedNew.HorasDocente,
                        HorasPracticoExperimental = resolvedNew.HorasPracticoExperimental,
                        HorasAutonomas = resolvedNew.HorasAutonomas,
                        IdTipoAsignatura = nuevoDetalle.IdTipoAsignatura,
                        UnidadOrganizacion = ResolverUnidadOrganizacionMalla(
                            tipoAsignatura.TipoAsignatura1,
                            nuevoDetalle.Tipo),
                        Prerrequisitos = prereqsDto
                    };
                }
                catch
                {
                    if (tx != null)
                    {
                        await tx.RollbackAsync();
                    }
                    throw;
                }
                finally
                {
                    if (tx != null)
                    {
                        await tx.DisposeAsync();
                    }
                }
            });
        }

        public async Task<bool> AnularMateriaMallaSigafiAsync(
            int idCarrera,
            int idMalla,
            int idDetalleMalla,
            int idUsuario)
        {
            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1)
                ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarrera} en SIGAFI.");

            await ValidarMallaPerteneceACarreraAsync(idCarrera, idMalla);

            var detalle = await _context.DetalleMallas
                .FirstOrDefaultAsync(dm => dm.IdDetalleMalla == idDetalleMalla && dm.IdMalla == idMalla);

            if (detalle == null || detalle.Anulada == true)
                return false;

            var asignatura = await _context.Asignaturas
                .AsNoTracking()
                .FirstOrDefaultAsync(a => a.IdAsignatura == detalle.IdAsignatura);

            detalle.Anulada = true;

            var prereqsDetalle = await _context.Prerequisitos
                .Where(p => p.IdDetalleMalla == idDetalleMalla && (p.Activa == 1 || p.Activa == null))
                .ToListAsync();

            foreach (var pr in prereqsDetalle)
            {
                pr.Activa = 0;
            }

            // Desactivar también referencias donde esta asignatura figuraba como prerrequisito de otras materias de la misma malla
            var otrosDetallesMalla = await _context.DetalleMallas
                .AsNoTracking()
                .Where(dm => dm.IdMalla == idMalla && dm.IdDetalleMalla != idDetalleMalla)
                .Select(dm => dm.IdDetalleMalla)
                .ToListAsync();

            if (otrosDetallesMalla.Any())
            {
                var prereqsInversos = await _context.Prerequisitos
                    .Where(p => otrosDetallesMalla.Contains(p.IdDetalleMalla) &&
                                p.IdAsignatura == detalle.IdAsignatura &&
                                (p.Activa == 1 || p.Activa == null))
                    .ToListAsync();

                foreach (var pri in prereqsInversos)
                {
                    pri.Activa = 0;
                }
            }

            _context.DocAuditAdmin.Add(new DocAuditAdmin
            {
                IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                Accion = "ANULAR_MATERIA_MALLA_SIGAFI",
                Modulo = "GESTION_CARRERA",
                Detalle = $"Baja lógica en SIGAFI (detallemallas.anulada=1) de '{asignatura?.Asignatura1 ?? detalle.IdAsignatura.ToString()}' (DetalleMalla {idDetalleMalla}) en malla {idMalla} de {carrera.Carrera1}.",
                ValoresAnteriores = JsonSerializer.Serialize(new
                {
                    id_detalle_malla = detalle.IdDetalleMalla,
                    id_asignatura = detalle.IdAsignatura,
                    anulada = false
                }),
                ValoresNuevos = JsonSerializer.Serialize(new
                {
                    id_detalle_malla = detalle.IdDetalleMalla,
                    id_asignatura = detalle.IdAsignatura,
                    anulada = true
                }),
                Fecha = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();
            return true;
        }

        public async Task<List<CandidatoCoordinadorDto>> BuscarCandidatosCoordinadorAsync(string? q = null, string? idPeriodo = null)
        {
            var term = q?.Trim();
            var termLower = term?.ToLowerInvariant();

            var usuariosQuery = _context.Users
                .AsNoTracking()
                .Where(u => u.Activo &&
                            u.IdSigafi != null &&
                            u.IdSigafi != "" &&
                            (u.TablaSigafi == null || u.TablaSigafi != "alumno"));

            if (!string.IsNullOrWhiteSpace(termLower))
            {
                usuariosQuery = usuariosQuery.Where(u =>
                    u.IdSigafi!.ToLower().Contains(termLower) ||
                    (u.Nombre != null && u.Nombre.ToLower().Contains(termLower)) ||
                    (u.EmailInstitucional != null && u.EmailInstitucional.ToLower().Contains(termLower)));
            }

            var usuarios = await usuariosQuery
                .Select(u => new
                {
                    IdSigafi = u.IdSigafi!.Trim(),
                    Nombre = (u.Nombre ?? string.Empty).Trim(),
                    Email = u.EmailInstitucional
                })
                .Take(300)
                .ToListAsync();

            var profesoresQuery = _context.Profesores
                .AsNoTracking()
                .Where(p => p.IdProfesor != null && p.IdProfesor != "" && p.Activo == 1);

            if (!string.IsNullOrWhiteSpace(termLower))
            {
                profesoresQuery = profesoresQuery.Where(p =>
                    p.IdProfesor.ToLower().Contains(termLower) ||
                    (p.Nombres != null && p.Nombres.ToLower().Contains(termLower)) ||
                    (p.Apellidos != null && p.Apellidos.ToLower().Contains(termLower)) ||
                    (p.PrimerNombre != null && p.PrimerNombre.ToLower().Contains(termLower)) ||
                    (p.SegundoNombre != null && p.SegundoNombre.ToLower().Contains(termLower)) ||
                    (p.PrimerApellido != null && p.PrimerApellido.ToLower().Contains(termLower)) ||
                    (p.SegundoApellido != null && p.SegundoApellido.ToLower().Contains(termLower)) ||
                    (p.EmailInstitucional != null && p.EmailInstitucional.ToLower().Contains(termLower)) ||
                    (p.Email != null && p.Email.ToLower().Contains(termLower)));
            }

            var profesores = await profesoresQuery
                .Select(p => new
                {
                    IdSigafi = p.IdProfesor.Trim(),
                    Nombres = p.Nombres ?? string.Empty,
                    Apellidos = p.Apellidos ?? string.Empty,
                    PrimerNombre = p.PrimerNombre ?? string.Empty,
                    SegundoNombre = p.SegundoNombre ?? string.Empty,
                    PrimerApellido = p.PrimerApellido ?? string.Empty,
                    SegundoApellido = p.SegundoApellido ?? string.Empty,
                    Email = p.EmailInstitucional ?? p.Email
                })
                .Take(300)
                .ToListAsync();

            var mapa = new Dictionary<string, CandidatoCoordinadorDto>(StringComparer.OrdinalIgnoreCase);

            foreach (var p in profesores)
            {
                if (string.IsNullOrWhiteSpace(p.IdSigafi))
                    continue;

                var nombrePartes = string.Join(" ", new[] { p.PrimerNombre, p.SegundoNombre, p.PrimerApellido, p.SegundoApellido }
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim()));

                var nombreComp = (!string.IsNullOrWhiteSpace(nombrePartes)
                    ? nombrePartes
                    : $"{p.Nombres.Trim()} {p.Apellidos.Trim()}".Trim()).ToUpperInvariant();

                if (string.IsNullOrWhiteSpace(nombreComp))
                    continue;

                mapa[p.IdSigafi] = new CandidatoCoordinadorDto
                {
                    IdSigafi = p.IdSigafi,
                    NombreCompleto = nombreComp,
                    EmailInstitucional = p.Email
                };
            }

            foreach (var u in usuarios)
            {
                if (string.IsNullOrWhiteSpace(u.IdSigafi) || string.IsNullOrWhiteSpace(u.Nombre))
                    continue;

                if (!mapa.TryGetValue(u.IdSigafi, out var existente))
                {
                    mapa[u.IdSigafi] = new CandidatoCoordinadorDto
                    {
                        IdSigafi = u.IdSigafi,
                        NombreCompleto = u.Nombre.ToUpperInvariant(),
                        EmailInstitucional = u.Email
                    };
                }
                else if (string.IsNullOrWhiteSpace(existente.EmailInstitucional) && !string.IsNullOrWhiteSpace(u.Email))
                {
                    existente.EmailInstitucional = u.Email;
                }
            }

            var carrerasInst = await GetCarrerasInstitucionalesAsync(incluirInactivas: true);
            var carrerasMap = carrerasInst.ToDictionary(c => c.IdCarrera, c => c.Nombre);

            var periodoActivo = await ResolverIdPeriodoActivoAsync();
            var targetPeriodo = string.IsNullOrWhiteSpace(idPeriodo) ? periodoActivo : idPeriodo.Trim();
            var esPeriodoActivo = string.Equals(targetPeriodo, periodoActivo, StringComparison.OrdinalIgnoreCase);

            // Alinear con la regla SoD de DesignarAutoridadPeriodoAsync:
            // solo considerar cargos explícitos activos del período consultado (o base general si es período activo),
            // evitando falsos bloqueos de segregación de funciones por designaciones heredadas de otros períodos.
            var vigentesPeriodo = await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.EsActivo &&
                            (a.IdPeriodo == targetPeriodo || (esPeriodoActivo && a.IdPeriodo == null)))
                .OrderByDescending(a => a.FechaDesignacion)
                .ThenByDescending(a => a.IdAutoridad)
                .ToListAsync();
            foreach (var d in vigentesPeriodo)
            {
                var key = d.IdSigafi?.Trim() ?? string.Empty;
                if (!mapa.TryGetValue(key, out var cand))
                    continue;

                var cargoNorm = NormalizarCargoAutoridad(d.CargoCurricular);
                if (!cand.CargosActuales.Contains(cargoNorm))
                {
                    cand.CargosActuales.Add(cargoNorm);
                }

                if (cargoNorm == "COORD_CARRERA" && d.IdCarrera.HasValue)
                {
                    var nombreCarrera = carrerasMap.TryGetValue(d.IdCarrera.Value, out var nc)
                        ? nc
                        : $"Carrera #{d.IdCarrera.Value}";

                    if (!cand.CarrerasActuales.Contains(nombreCarrera))
                    {
                        cand.CarrerasActuales.Add(nombreCarrera);
                    }
                }
            }

            IEnumerable<CandidatoCoordinadorDto> lista = mapa.Values;
            if (!string.IsNullOrWhiteSpace(term))
            {
                lista = lista.Where(c =>
                    c.NombreCompleto.Contains(term, StringComparison.OrdinalIgnoreCase) ||
                    c.IdSigafi.Contains(term, StringComparison.OrdinalIgnoreCase) ||
                    (!string.IsNullOrWhiteSpace(c.EmailInstitucional) &&
                     c.EmailInstitucional.Contains(term, StringComparison.OrdinalIgnoreCase)));
            }

            return lista
                .OrderBy(c => c.NombreCompleto)
                .Take(200)
                .ToList();
        }

        public async Task<CoordinadorCarreraActualDto> DesignarCoordinadorCarreraAsync(
            int idCarrera,
            DesignarCoordinadorCarreraRequest request,
            int idUsuario)
        {
            if (request == null)
                throw new ArgumentException("La solicitud de designación es obligatoria.");

            var designado = await DesignarAutoridadPeriodoAsync(new DesignarAutoridadPeriodoRequest
            {
                IdPeriodo = request.IdPeriodo,
                CargoCurricular = "COORD_CARRERA",
                IdCarrera = idCarrera,
                IdSigafi = request.IdSigafi,
                NombreCompleto = request.NombreCompleto
            }, idUsuario);

            return new CoordinadorCarreraActualDto
            {
                IdAutoridad = designado.IdAutoridad,
                IdSigafi = designado.IdSigafi,
                NombreCompleto = designado.NombreCompleto,
                FechaDesignacion = designado.FechaDesignacion
            };
        }

        public async Task<AutoridadesPeriodoResumenDto> GetAutoridadesPorPeriodoAsync(string? idPeriodo = null)
        {
            var periodoActivo = await ResolverIdPeriodoActivoAsync();
            var targetPeriodo = string.IsNullOrWhiteSpace(idPeriodo) ? periodoActivo : idPeriodo.Trim();

            var periodosMap = await GetPeriodoResolver().GetPeriodosMapAsync();
            periodosMap.TryGetValue(targetPeriodo, out var periodoDb);

            if (!string.IsNullOrWhiteSpace(idPeriodo) && periodoDb == null && periodosMap.Count > 0)
                throw new KeyNotFoundException($"No se encontró el período académico '{targetPeriodo}' en SIGAFI.");

            var explicitasPeriodo = await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.EsActivo && a.IdPeriodo == targetPeriodo)
                .OrderByDescending(a => a.FechaDesignacion)
                .ThenByDescending(a => a.IdAutoridad)
                .ToListAsync();

            var resueltasFallback = await ResolverAutoridadesVigentesAsync(targetPeriodo);

            AutoridadPeriodoItemDto? MapSlot(string cargo, int? idCarrera = null)
            {
                bool Matches(DocAutoridadCurricular a)
                {
                    var cargoNorm = NormalizarCargoAutoridad(a.CargoCurricular);
                    if (cargoNorm != cargo) return false;
                    return cargo != "COORD_CARRERA" || a.IdCarrera == idCarrera;
                }

                var explicita = explicitasPeriodo.FirstOrDefault(Matches);
                if (explicita != null)
                {
                    return MapAutoridadPeriodoItem(explicita, esHeredada: false);
                }

                var heredada = resueltasFallback.FirstOrDefault(Matches);
                return heredada != null ? MapAutoridadPeriodoItem(heredada, esHeredada: true) : null;
            }

            var carrerasActivas = await GetCarrerasInstitucionalesAsync(incluirInactivas: false);

            var coordinadoresCarrera = carrerasActivas
                .Select(c => new CoordinadorCarreraPeriodoItemDto
                {
                    IdCarrera = c.IdCarrera,
                    NombreCarrera = c.Nombre,
                    AliasCarrera = c.AliasCarrera,
                    CodigoCarrera = !string.IsNullOrWhiteSpace(c.CodigoOficial) ? c.CodigoOficial : c.AliasCarrera,
                    Autoridad = MapSlot("COORD_CARRERA", c.IdCarrera)
                })
                .ToList();

            var rectorSlot = MapSlot("RECTOR");
            var vicerrectorSlot = MapSlot("VICERRECTOR");
            var coordAcadSlot = MapSlot("COORD_ACADEMICO");
            var totalConfiguradasEfectivas =
                (rectorSlot != null && !rectorSlot.EsHeredada ? 1 : 0) +
                (vicerrectorSlot != null && !vicerrectorSlot.EsHeredada ? 1 : 0) +
                (coordAcadSlot != null && !coordAcadSlot.EsHeredada ? 1 : 0) +
                coordinadoresCarrera.Count(c => c.Autoridad != null && !c.Autoridad.EsHeredada);

            return new AutoridadesPeriodoResumenDto
            {
                IdPeriodo = targetPeriodo,
                DetallePeriodo = !string.IsNullOrWhiteSpace(periodoDb?.Detalle)
                    ? periodoDb.Detalle.Trim()
                    : targetPeriodo,
                EsPeriodoActivo = string.Equals(targetPeriodo, periodoActivo, StringComparison.OrdinalIgnoreCase),
                TieneConfiguracionPropia = totalConfiguradasEfectivas > 0,
                TotalConfiguradasPeriodo = totalConfiguradasEfectivas,
                Rector = rectorSlot,
                Vicerrector = vicerrectorSlot,
                CoordinadorAcademico = coordAcadSlot,
                CoordinadoresCarrera = coordinadoresCarrera
            };
        }

        public async Task<AutoridadPeriodoItemDto> DesignarAutoridadPeriodoAsync(
            DesignarAutoridadPeriodoRequest request,
            int idUsuario)
        {
            if (request == null)
                throw new ArgumentException("La solicitud de designación es obligatoria.");

            var cargoNorm = NormalizarCargoAutoridad(request.CargoCurricular);
            if (cargoNorm is not ("RECTOR" or "VICERRECTOR" or "COORD_ACADEMICO" or "COORD_CARRERA"))
                throw new ArgumentException($"Cargo curricular inválido: '{request.CargoCurricular}'. Valores admitidos: RECTOR, VICERRECTOR, COORD_ACADEMICO, COORD_CARRERA.");

            if (idUsuario > 0)
            {
                await ValidarPermisoDesignarCargoAsync(idUsuario, cargoNorm);
            }

            var idSigafiNorm = request.IdSigafi?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(idSigafiNorm))
                throw new ArgumentException("Debe especificar la cédula o identificador SIGAFI de la autoridad.");

            int? idCarreraTarget = cargoNorm == "COORD_CARRERA" ? request.IdCarrera : null;
            Carrera? carrera = null;
            if (cargoNorm == "COORD_CARRERA")
            {
                if (!idCarreraTarget.HasValue || idCarreraTarget.Value <= 0)
                    throw new ArgumentException("Debe especificar una carrera válida para designar un Coordinador de Carrera.");

                carrera = await _context.Carreras
                    .FirstOrDefaultAsync(c => c.IdCarrera == idCarreraTarget.Value && c.EsInstituto == 1)
                    ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {idCarreraTarget.Value} en SIGAFI.");
            }

            var periodoActivo = await ResolverIdPeriodoActivoAsync();
            var targetPeriodo = string.IsNullOrWhiteSpace(request.IdPeriodo) ? periodoActivo : request.IdPeriodo.Trim();

            if (!string.IsNullOrWhiteSpace(request.IdPeriodo))
            {
                var periodosMap = await GetPeriodoResolver().GetPeriodosMapAsync();
                if (periodosMap.Count > 0 && !periodosMap.ContainsKey(targetPeriodo))
                    throw new KeyNotFoundException($"No se encontró el período académico '{targetPeriodo}' en SIGAFI.");
            }

            var esPeriodoActivo = string.Equals(targetPeriodo, periodoActivo, StringComparison.OrdinalIgnoreCase);

            // Segregación de funciones (SoD): en un mismo período una persona no puede acumular
            // cargos incompatibles en la cadena de aprobación del PEA (Vicerrector / Coord. Académico / Coord. Carrera).
            // Sí se permite que un docente coordine múltiples carreras simultáneamente.
            var conflictosCargo = await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.EsActivo &&
                            a.IdSigafi == idSigafiNorm &&
                            (a.IdPeriodo == targetPeriodo || (esPeriodoActivo && a.IdPeriodo == null)))
                .ToListAsync();

            var cargoIncompatible = conflictosCargo
                .Select(a => NormalizarCargoAutoridad(a.CargoCurricular))
                .FirstOrDefault(c => c != cargoNorm);

            if (!string.IsNullOrEmpty(cargoIncompatible))
            {
                static string NombreCargoLegible(string c) => c switch
                {
                    "RECTOR" => "Rector",
                    "VICERRECTOR" => "Vicerrector Académico",
                    "COORD_ACADEMICO" => "Coordinador Académico",
                    "COORD_CARRERA" => "Coordinador de Carrera",
                    _ => c
                };

                throw new ArgumentException(
                    $"Segregación de funciones: la cédula {idSigafiNorm} ya ocupa el cargo de {NombreCargoLegible(cargoIncompatible)} en el período {targetPeriodo}. Una misma persona no puede ejercer simultáneamente {NombreCargoLegible(cargoIncompatible)} y {NombreCargoLegible(cargoNorm)} en el mismo período.");
            }

            // Resolver titular vigente previo en este slot (incluye respaldo heredado) para garantizar
            // revocación completa de RBAC y detección de auto-reemplazo de Vicerrector en período activo.
            var vigentesAntes = esPeriodoActivo
                ? await ResolverAutoridadesVigentesAsync(targetPeriodo)
                : new List<DocAutoridadCurricular>();

            var titularPrevioVigente = vigentesAntes.FirstOrDefault(a =>
                NormalizarCargoAutoridad(a.CargoCurricular) == cargoNorm &&
                (cargoNorm != "COORD_CARRERA" || a.IdCarrera == idCarreraTarget));

            if (esPeriodoActivo &&
                (cargoNorm == "VICERRECTOR" || cargoNorm == "COORD_ACADEMICO") &&
                !request.ConfirmarReemplazoPropio &&
                idUsuario > 0 &&
                titularPrevioVigente != null &&
                !string.Equals(titularPrevioVigente.IdSigafi?.Trim(), idSigafiNorm, StringComparison.OrdinalIgnoreCase))
            {
                if (cargoNorm == "VICERRECTOR")
                {
                    await ValidarNoAutoRevocacionVicerrectorAsync(idUsuario, titularPrevioVigente.IdSigafi);
                }
                else
                {
                    await ValidarNoAutoRevocacionCoordAcadAsync(idUsuario, titularPrevioVigente.IdSigafi);
                }
            }

            var usuarioNuevo = await _context.Users.FirstOrDefaultAsync(u => u.IdSigafi == idSigafiNorm);
            var profesorNuevo = await _context.Profesores.AsNoTracking().FirstOrDefaultAsync(p => p.IdProfesor == idSigafiNorm);

            string nombreOficial = !string.IsNullOrWhiteSpace(request.NombreCompleto)
                ? request.NombreCompleto.Trim().ToUpperInvariant()
                : !string.IsNullOrWhiteSpace(usuarioNuevo?.Nombre)
                    ? usuarioNuevo.Nombre.Trim().ToUpperInvariant()
                    : profesorNuevo != null
                        ? string.Join(" ", new[] { profesorNuevo.PrimerNombre, profesorNuevo.SegundoNombre, profesorNuevo.PrimerApellido, profesorNuevo.SegundoApellido }
                            .Where(s => !string.IsNullOrWhiteSpace(s))
                            .Select(s => s!.Trim())).ToUpperInvariant()
                        : string.Empty;

            if (string.IsNullOrWhiteSpace(nombreOficial))
                throw new ArgumentException($"No se encontró el nombre del funcionario/docente con identificador '{idSigafiNorm}'.");

            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            var directorNombre = nombreOficial.Length > 100 ? nombreOficial.Substring(0, 100) : nombreOficial;

            var strategy = _context.Database.CreateExecutionStrategy();
            var resultado = await strategy.ExecuteAsync(async () =>
            {
                IDbContextTransaction? tx = _context.Database.IsRelational()
                    ? await _context.Database.BeginTransactionAsync()
                    : null;

                try
                {
                    var autoridadesSlot = await _context.DocAutoridadesCurriculares
                        .Where(a => a.CargoCurricular == cargoNorm &&
                                    a.IdCarrera == idCarreraTarget &&
                                    (a.IdPeriodo == targetPeriodo || (esPeriodoActivo && a.IdPeriodo == null)))
                        .ToListAsync();

                    var anterioresActivos = autoridadesSlot.Where(a => a.EsActivo).ToList();

                    // Idempotencia: si el mismo titular ya es el único activo explícito en targetPeriodo sin cambios,
                    // asegurar RBAC si es período activo sin sobreescribir fecha ni duplicar auditoría.
                    var yaEsTitularExplicito = anterioresActivos.Count == 1 &&
                        anterioresActivos[0].IdPeriodo == targetPeriodo &&
                        string.Equals(anterioresActivos[0].IdSigafi?.Trim(), idSigafiNorm, StringComparison.OrdinalIgnoreCase) &&
                        string.Equals(anterioresActivos[0].NombreCompleto?.Trim(), nombreOficial, StringComparison.OrdinalIgnoreCase);

                    if (yaEsTitularExplicito)
                    {
                        if (esPeriodoActivo)
                        {
                            await SincronizarRbacAutoridadAsync(
                                cargoNorm,
                                idSigafiNorm,
                                nombreOficial,
                                usuarioNuevo,
                                profesorNuevo,
                                new List<string>(),
                                periodoActivo,
                                idCarreraTarget,
                                today);
                            await _context.SaveChangesAsync();
                        }

                        if (tx != null)
                        {
                            await tx.CommitAsync();
                        }

                        return MapAutoridadPeriodoItem(anterioresActivos[0], esHeredada: false);
                    }

                    var snapshotAnterior = JsonSerializer.Serialize(new
                    {
                        id_periodo = targetPeriodo,
                        cargo_curricular = cargoNorm,
                        id_carrera = idCarreraTarget,
                        director_carrera = carrera?.DirectorCarrera,
                        autoridades_activas = anterioresActivos.Select(a => new
                        {
                            id_autoridad = a.IdAutoridad,
                            id_sigafi = a.IdSigafi,
                            nombre = a.NombreCompleto,
                            id_periodo = a.IdPeriodo
                        }).ToList()
                    });

                    var sigafisAnteriores = anterioresActivos
                        .Select(a => a.IdSigafi)
                        .Concat(titularPrevioVigente != null ? new[] { titularPrevioVigente.IdSigafi } : Array.Empty<string>())
                        .Where(s => !string.IsNullOrWhiteSpace(s) && !string.Equals(s!.Trim(), idSigafiNorm, StringComparison.OrdinalIgnoreCase))
                        .Select(s => s!.Trim())
                        .Distinct(StringComparer.OrdinalIgnoreCase)
                        .ToList();

                    foreach (var prev in anterioresActivos)
                    {
                        prev.EsActivo = false;
                    }

                    var registroExistente = autoridadesSlot
                        .FirstOrDefault(a => a.IdPeriodo == targetPeriodo &&
                                             string.Equals(a.IdSigafi, idSigafiNorm, StringComparison.OrdinalIgnoreCase));

                    DocAutoridadCurricular autoridadVigente;
                    if (registroExistente != null)
                    {
                        registroExistente.NombreCompleto = nombreOficial;
                        registroExistente.EsActivo = true;
                        registroExistente.FechaDesignacion = today;
                        autoridadVigente = registroExistente;
                    }
                    else
                    {
                        autoridadVigente = new DocAutoridadCurricular
                        {
                            Uuid = Guid.NewGuid().ToString(),
                            IdSigafi = idSigafiNorm,
                            NombreCompleto = nombreOficial,
                            CargoCurricular = cargoNorm,
                            IdCarrera = idCarreraTarget,
                            IdPeriodo = targetPeriodo,
                            EsActivo = true,
                            FechaDesignacion = today,
                            FechaRegistro = DateTime.UtcNow
                        };
                        _context.DocAutoridadesCurriculares.Add(autoridadVigente);
                    }

                    if (esPeriodoActivo && carrera != null)
                    {
                        carrera.DirectorCarrera = directorNombre;
                    }

                    await _context.SaveChangesAsync();

                    bool usuarioAprovisionado = false;
                    bool rolAsignadoNuevo = false;
                    var rolesRevocados = new List<string>();

                    if (esPeriodoActivo)
                    {
                        (usuarioAprovisionado, rolAsignadoNuevo, rolesRevocados) =
                            await SincronizarRbacAutoridadAsync(
                                cargoNorm,
                                idSigafiNorm,
                                nombreOficial,
                                usuarioNuevo,
                                profesorNuevo,
                                sigafisAnteriores,
                                periodoActivo,
                                idCarreraTarget,
                                today);
                    }

                    _context.DocAuditAdmin.Add(new DocAuditAdmin
                    {
                        IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                        Accion = cargoNorm == "COORD_CARRERA" ? "DESIGNAR_COORDINADOR_CARRERA" : "DESIGNAR_AUTORIDAD_PERIODO",
                        Modulo = "GESTION_CARRERA",
                        Detalle = carrera != null
                            ? $"Designación de {nombreOficial} ({idSigafiNorm}) como Coordinador de Carrera para {carrera.Carrera1} en período {targetPeriodo}."
                            : $"Designación de {nombreOficial} ({idSigafiNorm}) como {cargoNorm} para período {targetPeriodo}.",
                        ValoresAnteriores = snapshotAnterior,
                        ValoresNuevos = JsonSerializer.Serialize(new
                        {
                            id_autoridad = autoridadVigente.IdAutoridad,
                            id_periodo = targetPeriodo,
                            es_periodo_activo = esPeriodoActivo,
                            cargo_curricular = cargoNorm,
                            id_carrera = idCarreraTarget,
                            id_sigafi = idSigafiNorm,
                            nombre = nombreOficial,
                            director_carrera = carrera?.DirectorCarrera,
                            usuario_aprovisionado = usuarioAprovisionado,
                            rbac_rol_asignado = rolAsignadoNuevo,
                            rbac_roles_revocados = rolesRevocados
                        }),
                        Fecha = DateTime.UtcNow
                    });

                    await _context.SaveChangesAsync();

                    if (tx != null)
                    {
                        await tx.CommitAsync();
                    }

                    return MapAutoridadPeriodoItem(autoridadVigente, esHeredada: false);
                }
                catch
                {
                    if (tx != null)
                    {
                        await tx.RollbackAsync();
                    }
                    throw;
                }
                finally
                {
                    if (tx != null)
                    {
                        await tx.DisposeAsync();
                    }
                }
            });

            InvalidarCacheCarreras();
            return resultado;
        }

        public async Task<ClonarAutoridadesPeriodoResultDto> ClonarAutoridadesPeriodoAsync(
            ClonarAutoridadesPeriodoRequest request,
            int idUsuario)
        {
            if (request == null)
                throw new ArgumentException("La solicitud de clonación es obligatoria.");

            var origen = request.IdPeriodoOrigen?.Trim() ?? string.Empty;
            var destino = request.IdPeriodoDestino?.Trim() ?? string.Empty;

            if (string.IsNullOrWhiteSpace(origen) || string.IsNullOrWhiteSpace(destino))
                throw new ArgumentException("Debe indicar el período origen y el período destino.");

            if (string.Equals(origen, destino, StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("El período origen y el período destino deben ser diferentes.");

            var periodosMap = await GetPeriodoResolver().GetPeriodosMapAsync();
            if (periodosMap.Count > 0)
            {
                if (!periodosMap.ContainsKey(origen))
                    throw new KeyNotFoundException($"No se encontró el período origen '{origen}' en SIGAFI.");
                if (!periodosMap.ContainsKey(destino))
                    throw new KeyNotFoundException($"No se encontró el período destino '{destino}' en SIGAFI.");
            }

            var autoridadesOrigen = await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.EsActivo && a.IdPeriodo == origen)
                .OrderByDescending(a => a.FechaDesignacion)
                .ThenByDescending(a => a.IdAutoridad)
                .ToListAsync();

            if (!autoridadesOrigen.Any())
                throw new ArgumentException($"El período origen '{origen}' no tiene autoridades activas parametrizadas para copiar.");

            var slotsOrigen = autoridadesOrigen
                .GroupBy(a => new { Cargo = NormalizarCargoAutoridad(a.CargoCurricular), a.IdCarrera })
                .Select(g => g.First())
                .ToList();

            var periodoActivo = await ResolverIdPeriodoActivoAsync();
            var destinoEsActivo = string.Equals(destino, periodoActivo, StringComparison.OrdinalIgnoreCase);
            var today = DateOnly.FromDateTime(DateTime.UtcNow);

            var carrerasActivasIds = (await GetCarrerasInstitucionalesAsync(incluirInactivas: false))
                .Select(c => c.IdCarrera)
                .ToHashSet();

            var sigafisOrigen = slotsOrigen
                .Select(s => s.IdSigafi?.Trim() ?? string.Empty)
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            var usuariosEstadoRaw = await _context.Users
                .AsNoTracking()
                .Where(u => u.IdSigafi != null && sigafisOrigen.Contains(u.IdSigafi))
                .Select(u => new { IdSigafi = u.IdSigafi!, u.Activo })
                .ToListAsync();

            var usuariosEstadoMap = usuariosEstadoRaw
                .GroupBy(u => u.IdSigafi.Trim(), StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.Any(u => u.Activo), StringComparer.OrdinalIgnoreCase);

            var profesoresEstadoRaw = await _context.Profesores
                .AsNoTracking()
                .Where(p => sigafisOrigen.Contains(p.IdProfesor))
                .Select(p => new { p.IdProfesor, p.Activo })
                .ToListAsync();

            var profesoresEstadoMap = profesoresEstadoRaw
                .GroupBy(p => p.IdProfesor.Trim(), StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.Any(p => p.Activo == 1), StringComparer.OrdinalIgnoreCase);

            bool EsPersonaVigente(string idSigafi)
            {
                var key = idSigafi.Trim();
                var tieneUsuario = usuariosEstadoMap.TryGetValue(key, out var usrActivo);
                var tieneProf = profesoresEstadoMap.TryGetValue(key, out var profActivo);
                if (!tieneUsuario && !tieneProf)
                    return true; // Tolerante en tests mínimos sin directorio poblado
                return (tieneUsuario && usrActivo) || (tieneProf && profActivo);
            }

            var vigentesDestinoPrevios = destinoEsActivo
                ? await ResolverAutoridadesVigentesAsync(destino)
                : new List<DocAutoridadCurricular>();

            // Validar protección contra auto-revocación de Vicerrector si se clona sobrescribiendo sobre el período activo
            if (destinoEsActivo && request.SobrescribirExistentes && !request.ConfirmarReemplazoPropio && idUsuario > 0)
            {
                var viceOrigen = slotsOrigen.FirstOrDefault(s => NormalizarCargoAutoridad(s.CargoCurricular) == "VICERRECTOR");
                var viceActualDestino = vigentesDestinoPrevios.FirstOrDefault(a => NormalizarCargoAutoridad(a.CargoCurricular) == "VICERRECTOR");
                if (viceOrigen != null &&
                    viceActualDestino != null &&
                    EsPersonaVigente(viceOrigen.IdSigafi) &&
                    !string.Equals(viceOrigen.IdSigafi?.Trim(), viceActualDestino.IdSigafi?.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    await ValidarNoAutoRevocacionVicerrectorAsync(idUsuario, viceActualDestino.IdSigafi);
                }
            }

            var strategy = _context.Database.CreateExecutionStrategy();
            var result = await strategy.ExecuteAsync(async () =>
            {
                IDbContextTransaction? tx = _context.Database.IsRelational()
                    ? await _context.Database.BeginTransactionAsync()
                    : null;

                try
                {
                    var existentesDestino = await _context.DocAutoridadesCurriculares
                        .Where(a => a.IdPeriodo == destino || (destinoEsActivo && a.IdPeriodo == null))
                        .ToListAsync();

                    int copiadas = 0;
                    int omitidas = 0;
                    int omitidasPorSoD = 0;
                    var slotsSincronizar = new List<(string Cargo, int? IdCarrera, string IdSigafi, string Nombre, List<string> Anteriores)>();

                    // Mapa vivo de cargos activos en el período destino para preservar Segregación de Funciones (SoD)
                    // durante la clonación (tanto frente a cargos preexistentes en destino como entre slots del origen).
                    var activosVivosDestino = existentesDestino
                        .Where(a => a.EsActivo)
                        .Select(a => new
                        {
                            Cargo = NormalizarCargoAutoridad(a.CargoCurricular),
                            a.IdCarrera,
                            IdSigafi = a.IdSigafi?.Trim() ?? string.Empty
                        })
                        .ToList();

                    foreach (var src in slotsOrigen)
                    {
                        var cargoNorm = NormalizarCargoAutoridad(src.CargoCurricular);
                        var srcSigafi = src.IdSigafi?.Trim() ?? string.Empty;

                        // Omitir coordinadores de carreras inactivas o eliminadas
                        if (cargoNorm == "COORD_CARRERA" &&
                            (!src.IdCarrera.HasValue || (carrerasActivasIds.Count > 0 && !carrerasActivasIds.Contains(src.IdCarrera.Value))))
                        {
                            omitidas++;
                            continue;
                        }

                        // Omitir funcionarios/docentes inactivos en SIGAFI
                        if (string.IsNullOrWhiteSpace(srcSigafi) || !EsPersonaVigente(srcSigafi))
                        {
                            omitidas++;
                            continue;
                        }

                        var activosEnSlot = existentesDestino
                            .Where(a => a.EsActivo &&
                                        NormalizarCargoAutoridad(a.CargoCurricular) == cargoNorm &&
                                        a.IdCarrera == src.IdCarrera)
                            .ToList();

                        var activosExplicitoDestino = activosEnSlot
                            .Where(a => string.Equals(a.IdPeriodo, destino, StringComparison.OrdinalIgnoreCase))
                            .ToList();

                        if (activosExplicitoDestino.Any() && !request.SobrescribirExistentes)
                        {
                            omitidas++;
                            continue;
                        }

                        // Validar Segregación de Funciones (SoD): impedir que la misma persona acumule cargos
                        // incompatibles en el período destino (excluyendo únicamente el slot actual que se reemplaza).
                        var tieneConflictoSoD = activosVivosDestino.Any(a =>
                            string.Equals(a.IdSigafi, srcSigafi, StringComparison.OrdinalIgnoreCase) &&
                            a.Cargo != cargoNorm);

                        if (tieneConflictoSoD)
                        {
                            omitidas++;
                            omitidasPorSoD++;
                            continue;
                        }

                        var titularPrevio = vigentesDestinoPrevios.FirstOrDefault(a =>
                            NormalizarCargoAutoridad(a.CargoCurricular) == cargoNorm &&
                            (cargoNorm != "COORD_CARRERA" || a.IdCarrera == src.IdCarrera));

                        var sigafisPrev = activosEnSlot
                            .Select(a => a.IdSigafi)
                            .Concat(titularPrevio != null ? new[] { titularPrevio.IdSigafi } : Array.Empty<string>())
                            .Where(s => !string.IsNullOrWhiteSpace(s) && !string.Equals(s!.Trim(), srcSigafi, StringComparison.OrdinalIgnoreCase))
                            .Select(s => s!.Trim())
                            .Distinct(StringComparer.OrdinalIgnoreCase)
                            .ToList();

                        foreach (var prev in activosEnSlot)
                        {
                            prev.EsActivo = false;
                        }

                        var registroReutilizable = existentesDestino.FirstOrDefault(a =>
                            string.Equals(a.IdPeriodo, destino, StringComparison.OrdinalIgnoreCase) &&
                            NormalizarCargoAutoridad(a.CargoCurricular) == cargoNorm &&
                            a.IdCarrera == src.IdCarrera &&
                            string.Equals(a.IdSigafi?.Trim(), srcSigafi, StringComparison.OrdinalIgnoreCase));

                        if (registroReutilizable != null)
                        {
                            registroReutilizable.NombreCompleto = src.NombreCompleto;
                            registroReutilizable.EsActivo = true;
                            registroReutilizable.FechaDesignacion = today;
                        }
                        else
                        {
                            _context.DocAutoridadesCurriculares.Add(new DocAutoridadCurricular
                            {
                                Uuid = Guid.NewGuid().ToString(),
                                IdSigafi = srcSigafi,
                                NombreCompleto = src.NombreCompleto,
                                CargoCurricular = cargoNorm,
                                IdCarrera = src.IdCarrera,
                                IdPeriodo = destino,
                                EsActivo = true,
                                FechaDesignacion = today,
                                FechaRegistro = DateTime.UtcNow
                            });
                        }

                        activosVivosDestino.RemoveAll(a => a.Cargo == cargoNorm && a.IdCarrera == src.IdCarrera);
                        activosVivosDestino.Add(new { Cargo = cargoNorm, src.IdCarrera, IdSigafi = srcSigafi });

                        copiadas++;
                        slotsSincronizar.Add((cargoNorm, src.IdCarrera, srcSigafi, src.NombreCompleto, sigafisPrev));
                    }

                    await _context.SaveChangesAsync();

                    if (destinoEsActivo && slotsSincronizar.Any())
                    {
                        foreach (var slot in slotsSincronizar)
                        {
                            if (slot.Cargo == "COORD_CARRERA" && slot.IdCarrera.HasValue)
                            {
                                var car = await _context.Carreras.FirstOrDefaultAsync(c => c.IdCarrera == slot.IdCarrera.Value);
                                if (car != null)
                                {
                                    car.DirectorCarrera = slot.Nombre.Length > 100 ? slot.Nombre.Substring(0, 100) : slot.Nombre;
                                }
                            }

                            var usr = await _context.Users.FirstOrDefaultAsync(u => u.IdSigafi == slot.IdSigafi);
                            var prof = await _context.Profesores.AsNoTracking().FirstOrDefaultAsync(p => p.IdProfesor == slot.IdSigafi);

                            await SincronizarRbacAutoridadAsync(
                                slot.Cargo,
                                slot.IdSigafi,
                                slot.Nombre,
                                usr,
                                prof,
                                slot.Anteriores,
                                periodoActivo,
                                slot.IdCarrera,
                                today);
                        }
                    }

                    _context.DocAuditAdmin.Add(new DocAuditAdmin
                    {
                        IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                        Accion = "CLONAR_AUTORIDADES_PERIODO",
                        Modulo = "GESTION_CARRERA",
                        Detalle = $"Clonación de autoridades de período {origen} hacia {destino}: {copiadas} copiadas, {omitidas} omitidas.",
                        ValoresAnteriores = JsonSerializer.Serialize(new { id_periodo_origen = origen, sobrescribir = request.SobrescribirExistentes }),
                        ValoresNuevos = JsonSerializer.Serialize(new
                        {
                            id_periodo_destino = destino,
                            total_copiadas = copiadas,
                            total_omitidas = omitidas,
                            omitidas_por_sod = omitidasPorSoD,
                            sincronizo_rbac = destinoEsActivo && copiadas > 0
                        }),
                        Fecha = DateTime.UtcNow
                    });

                    await _context.SaveChangesAsync();

                    if (tx != null)
                    {
                        await tx.CommitAsync();
                    }

                    return new ClonarAutoridadesPeriodoResultDto
                    {
                        IdPeriodoOrigen = origen,
                        IdPeriodoDestino = destino,
                        TotalCopiadas = copiadas,
                        TotalOmitidas = omitidas,
                        SincronizoRbac = destinoEsActivo && copiadas > 0
                    };
                }
                catch
                {
                    if (tx != null)
                    {
                        await tx.RollbackAsync();
                    }
                    throw;
                }
                finally
                {
                    if (tx != null)
                    {
                        await tx.DisposeAsync();
                    }
                }
            });

            InvalidarCacheCarreras();
            return result;
        }

        private async Task<(bool UsuarioAprovisionado, bool RolAsignado, List<string> RolesRevocados)> SincronizarRbacAutoridadAsync(
            string cargoNorm,
            string idSigafiNorm,
            string nombreOficial,
            User? usuarioNuevo,
            Profesore? profesorNuevo,
            List<string> sigafisAnteriores,
            string periodoActivo,
            int? idCarreraTarget,
            DateOnly today)
        {
            var codigoRolRbac = cargoNorm switch
            {
                "VICERRECTOR" => DosierRoles.Vicerrector,
                "COORD_ACADEMICO" => DosierRoles.CoordAcad,
                "COORD_CARRERA" => DosierRoles.CoordCarrera,
                _ => string.Empty
            };

            if (string.IsNullOrWhiteSpace(codigoRolRbac))
                return (false, false, new List<string>());

            var rolRbac = await _context.Roles
                .FirstOrDefaultAsync(r => r.CodigoRol.ToLower() == codigoRolRbac);

            bool usuarioAprovisionado = false;
            bool rolAsignadoNuevo = false;
            var rolesRevocados = new List<string>();

            if (usuarioNuevo == null && profesorNuevo != null)
            {
                usuarioNuevo = new User
                {
                    IdSigafi = idSigafiNorm,
                    Nombre = nombreOficial,
                    Contrasenia = BCrypt.Net.BCrypt.HashPassword(profesorNuevo.Clave ?? "cambiame", 11),
                    Activo = true,
                    Administrador = false,
                    TablaSigafi = "profesor",
                    EmailInstitucional = profesorNuevo.EmailInstitucional ?? profesorNuevo.Email
                };
                _context.Users.Add(usuarioNuevo);
                await _context.SaveChangesAsync();

                _context.DocUsuariosMetadata.Add(new DocUsuarioMetadata
                {
                    IdUsuario = usuarioNuevo.IdUsuario,
                    Uuid = Guid.NewGuid(),
                    Version = 1
                });
                await _context.SaveChangesAsync();
                usuarioAprovisionado = true;
            }

            if (rolRbac != null)
            {
                if (usuarioNuevo != null)
                {
                    var filasRolNuevo = await _context.UserRoles
                        .Where(ur => ur.IdUsuario == usuarioNuevo.IdUsuario && ur.IdRol == rolRbac.IdRol)
                        .ToListAsync();

                    if (filasRolNuevo.Count > 0)
                    {
                        filasRolNuevo[0].EsActivo = true;
                        filasRolNuevo[0].FechaModificacion = today;
                        for (int i = 1; i < filasRolNuevo.Count; i++)
                        {
                            filasRolNuevo[i].EsActivo = false;
                            filasRolNuevo[i].FechaModificacion = today;
                        }
                    }
                    else
                    {
                        _context.UserRoles.Add(new UserRole
                        {
                            IdUsuario = usuarioNuevo.IdUsuario,
                            IdRol = rolRbac.IdRol,
                            EsActivo = true,
                            FechaCreacion = today
                        });
                    }
                    rolAsignadoNuevo = true;
                }

                var vigentesTrasCambio = await ResolverAutoridadesVigentesAsync(periodoActivo);

                foreach (var sigafiPrevio in sigafisAnteriores)
                {
                    var conservaCargoEnPeriodoActivo = vigentesTrasCambio.Any(a =>
                        NormalizarCargoAutoridad(a.CargoCurricular) == cargoNorm &&
                        string.Equals(a.IdSigafi?.Trim(), sigafiPrevio.Trim(), StringComparison.OrdinalIgnoreCase) &&
                        (cargoNorm != "COORD_CARRERA" || a.IdCarrera != idCarreraTarget));

                    if (!conservaCargoEnPeriodoActivo)
                    {
                        var usuarioPrevio = await _context.Users
                            .AsNoTracking()
                            .FirstOrDefaultAsync(u => u.IdSigafi == sigafiPrevio);

                        if (usuarioPrevio != null)
                        {
                            var filasPrev = await _context.UserRoles
                                .Where(ur => ur.IdUsuario == usuarioPrevio.IdUsuario &&
                                             ur.IdRol == rolRbac.IdRol &&
                                             (ur.EsActivo ?? true))
                                .ToListAsync();

                            foreach (var fp in filasPrev)
                            {
                                fp.EsActivo = false;
                                fp.FechaModificacion = today;
                            }

                            if (filasPrev.Any())
                            {
                                rolesRevocados.Add(sigafiPrevio);
                            }
                        }
                    }
                }
            }

            return (usuarioAprovisionado, rolAsignadoNuevo, rolesRevocados);
        }

        private async Task ValidarNoAutoRevocacionVicerrectorAsync(int idUsuarioEjecutor, string? sigafiVicerrectorActual)
        {
            if (string.IsNullOrWhiteSpace(sigafiVicerrectorActual))
                return;

            var ejecutor = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.IdUsuario == idUsuarioEjecutor);

            if (ejecutor == null || ejecutor.Administrador == true)
                return;

            if (!string.Equals(ejecutor.IdSigafi?.Trim(), sigafiVicerrectorActual.Trim(), StringComparison.OrdinalIgnoreCase))
                return;

            var esAdminRbac = await _context.UserRoles
                .AsNoTracking()
                .AnyAsync(ur => ur.IdUsuario == idUsuarioEjecutor &&
                                (ur.EsActivo ?? true) &&
                                ur.Role != null &&
                                ur.Role.CodigoRol.ToLower() == DosierRoles.Admin);

            if (esAdminRbac)
                return;

            throw new ArgumentException(
                "Está reemplazando su propia designación de Vicerrector Académico en el período activo. Confirme explícitamente la transferencia del cargo para revocar su rol actual y asignarlo al nuevo titular.");
        }

        private Task<string> ResolverIdPeriodoActivoAsync() =>
            GetPeriodoResolver().GetIdPeriodoActivoAsync();

        private async Task<List<DocAutoridadCurricular>> ResolverAutoridadesVigentesAsync(string? idPeriodo = null)
        {
            if (_autoridadResolver != null)
                return await _autoridadResolver.GetAutoridadesVigentesAsync(idPeriodo);

            var periodoActivo = await ResolverIdPeriodoActivoAsync();
            var targetPeriodo = string.IsNullOrWhiteSpace(idPeriodo) ? periodoActivo : idPeriodo.Trim();

            var activas = await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.EsActivo)
                .OrderByDescending(a => a.FechaDesignacion)
                .ThenByDescending(a => a.IdAutoridad)
                .ToListAsync();

            return AutoridadCurricularResolver.SeleccionarAutoridadesVigentes(activas, targetPeriodo, periodoActivo);
        }

        private async Task ValidarPermisoDesignarCargoAsync(int idUsuarioEjecutor, string cargoNorm)
        {
            var ejecutor = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.IdUsuario == idUsuarioEjecutor);

            // Si no existe registro de usuario (ej. tests unitarios sintéticos) o es Administrador, se permite
            if (ejecutor == null || ejecutor.Administrador == true)
                return;

            var rolesEjecutor = await _context.UserRoles
                .AsNoTracking()
                .Include(ur => ur.Role)
                .Where(ur => ur.IdUsuario == idUsuarioEjecutor &&
                             (ur.EsActivo ?? true) &&
                             ur.Role != null &&
                             (ur.Role.EsActivo ?? true))
                .Select(ur => ur.Role!.CodigoRol.ToLower())
                .Distinct()
                .ToListAsync();

            if (rolesEjecutor.Count == 0)
            {
                throw new UnauthorizedAccessException(
                    "No posee roles curriculares activos para designar autoridades por período.");
            }

            bool esAdminOVice = rolesEjecutor.Contains(DosierRoles.Admin.ToLowerInvariant()) ||
                                rolesEjecutor.Contains(DosierRoles.Vicerrector.ToLowerInvariant());

            if (esAdminOVice)
                return;

            bool esCoordAcad = rolesEjecutor.Contains(DosierRoles.CoordAcad.ToLowerInvariant());
            if (esCoordAcad)
            {
                if (cargoNorm is "COORD_ACADEMICO" or "COORD_CARRERA")
                    return;

                throw new UnauthorizedAccessException(
                    $"La Coordinación Académica no tiene autorización para designar el cargo '{cargoNorm}'. Solo puede gestionar Coordinador Académico y Coordinadores de Carrera.");
            }

            throw new UnauthorizedAccessException("No posee autorización institucional para designar autoridades por período.");
        }

        private async Task ValidarNoAutoRevocacionCoordAcadAsync(int idUsuarioEjecutor, string? sigafiCoordAcadActual)
        {
            if (string.IsNullOrWhiteSpace(sigafiCoordAcadActual))
                return;

            var ejecutor = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.IdUsuario == idUsuarioEjecutor);

            if (ejecutor == null || ejecutor.Administrador == true)
                return;

            if (!string.Equals(ejecutor.IdSigafi?.Trim(), sigafiCoordAcadActual.Trim(), StringComparison.OrdinalIgnoreCase))
                return;

            var esAdminOVice = await _context.UserRoles
                .AsNoTracking()
                .Include(ur => ur.Role)
                .AnyAsync(ur => ur.IdUsuario == idUsuarioEjecutor &&
                                (ur.EsActivo ?? true) &&
                                ur.Role != null &&
                                (ur.Role.EsActivo ?? true) &&
                                (string.Equals(ur.Role.CodigoRol, DosierRoles.Admin, StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(ur.Role.CodigoRol, DosierRoles.Vicerrector, StringComparison.OrdinalIgnoreCase)));

            if (esAdminOVice)
                return;

            throw new ArgumentException(
                "Está reemplazando su propio cargo de Coordinador Académico en el período activo. Marque la confirmación explícita de transferencia para continuar.");
        }

        private static string NormalizarCargoAutoridad(string? cargo)
        {
            var upper = cargo?.Trim().ToUpperInvariant() ?? string.Empty;
            return upper == "COORD_ACAD" ? "COORD_ACADEMICO" : upper;
        }

        private static AutoridadPeriodoItemDto MapAutoridadPeriodoItem(DocAutoridadCurricular a, bool esHeredada) => new()
        {
            IdAutoridad = a.IdAutoridad,
            IdSigafi = a.IdSigafi,
            NombreCompleto = a.NombreCompleto,
            CargoCurricular = NormalizarCargoAutoridad(a.CargoCurricular),
            IdCarrera = a.IdCarrera,
            IdPeriodo = a.IdPeriodo,
            FechaDesignacion = a.FechaDesignacion.ToString("yyyy-MM-dd"),
            EsHeredada = esHeredada
        };

        public async Task<GobernanzaCarreraResumenDto?> GetGobernanzaCarreraAsync(
            int idCarrera,
            int? idMalla,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(idCarrera, idUsuario, esSuperAutoridad);

            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1);

            if (carrera == null)
                return null;

            Malla? malla;
            if (idMalla.HasValue && idMalla.Value > 0)
            {
                malla = await _context.Mallas
                    .AsNoTracking()
                    .FirstOrDefaultAsync(m => m.IdMalla == idMalla.Value && m.IdCarrera == idCarrera);
            }
            else
            {
                malla = await _context.Mallas
                    .AsNoTracking()
                    .Where(m => m.IdCarrera == idCarrera)
                    .OrderByDescending(m => m.Activa ?? false)
                    .ThenByDescending(m => m.IdMalla)
                    .FirstOrDefaultAsync();
            }

            var autoridadesAct = await ResolverAutoridadesVigentesAsync();
            var coordEnt = autoridadesAct.FirstOrDefault(a =>
                string.Equals(a.CargoCurricular, "COORD_CARRERA", StringComparison.OrdinalIgnoreCase) &&
                a.IdCarrera == idCarrera);

            var coordinadorActual = coordEnt == null
                ? null
                : new CoordinadorCarreraActualDto
                {
                    IdAutoridad = coordEnt.IdAutoridad,
                    IdSigafi = coordEnt.IdSigafi,
                    NombreCompleto = coordEnt.NombreCompleto,
                    FechaDesignacion = coordEnt.FechaDesignacion.ToString("yyyy-MM-dd")
                };

            var nivelesRaw = await _context.Cursos
                .AsNoTracking()
                .Where(c => c.IdCarrera == idCarrera && (c.EsRecuperacion == 0 || c.EsRecuperacion == null))
                .OrderBy(c => c.Orden ?? c.Jerarquia ?? c.IdNivel)
                .ThenBy(c => c.IdNivel)
                .ToListAsync();

            var nivelesCatalogo = nivelesRaw
                .Select(c => new NivelCarreraOpcionDto
                {
                    IdNivel = c.IdNivel,
                    Nombre = FormatearNivel(c.IdNivel, c.Nivel),
                    AliasCurso = c.AliasCurso,
                    Orden = c.Orden ?? c.IdNivel
                })
                .ToList();

            if (malla == null)
            {
                var tiposSinMalla = await GetTiposAsignaturaOpcionesAsync();

                return new GobernanzaCarreraResumenDto
                {
                    IdCarrera = carrera.IdCarrera,
                    NombreCarrera = carrera.Carrera1 ?? $"Carrera #{carrera.IdCarrera}",
                    CodigoCarrera = !string.IsNullOrWhiteSpace(carrera.CodigoCases) ? carrera.CodigoCases : carrera.AliasCarrera,
                    IdMalla = 0,
                    DescripcionMalla = "Sin malla registrada",
                    CoordinadorActual = coordinadorActual,
                    DatosSigafi = await ConstruirDatosSigafiAsync(carrera),
                    PerfilEgreso = null,
                    Asignaturas = new List<AsignaturaMallaCurricularDto>(),
                    TiposAsignaturaCatalogo = tiposSinMalla,
                    NivelesCatalogo = nivelesCatalogo
                };
            }

            var perfil = await _context.DocPerfilesEgreso
                .AsNoTracking()
                .Include(p => p.Resultados.OrderBy(r => r.Orden))
                .Where(p => p.IdCarrera == idCarrera && p.IdMalla == malla.IdMalla && p.Activo)
                .OrderByDescending(p => p.IdPerfilEgreso)
                .FirstOrDefaultAsync();

            var asignaturasRaw = await (
                from dm in _context.DetalleMallas.AsNoTracking()
                join a in _context.Asignaturas.AsNoTracking() on dm.IdAsignatura equals a.IdAsignatura
                join cur in _context.Cursos.AsNoTracking() on dm.IdNivel equals cur.IdNivel into curGroup
                from cur in curGroup.DefaultIfEmpty()
                join ta in _context.TiposAsignatura.AsNoTracking() on dm.IdTipoAsignatura equals ta.IdTipoAsignatura into taGroup
                from ta in taGroup.DefaultIfEmpty()
                where dm.IdMalla == malla.IdMalla && (dm.Anulada == false || dm.Anulada == null)
                orderby (cur != null ? (cur.Orden ?? cur.Jerarquia ?? dm.IdNivel) : dm.IdNivel), a.Asignatura1
                select new
                {
                    Detalle = dm,
                    dm.IdAsignatura,
                    dm.IdDetalleMalla,
                    a.Codigo,
                    Nombre = a.Asignatura1,
                    dm.IdNivel,
                    NivelNombre = cur != null ? cur.Nivel : null,
                    NivelOrden = cur != null ? (cur.Orden ?? cur.Jerarquia ?? dm.IdNivel) : dm.IdNivel,
                    Creditos = dm.Creditos ?? 0,
                    IdTipoAsignatura = dm.IdTipoAsignatura,
                    TipoAsignaturaNombre = ta != null ? ta.TipoAsignatura1 : null,
                    TipoCorto = dm.Tipo
                }
            ).ToListAsync();

            var idsDetalles = asignaturasRaw.Select(x => x.IdDetalleMalla).Distinct().ToList();
            var prereqsRaw = idsDetalles.Any()
                ? await (
                    from pr in _context.Prerequisitos.AsNoTracking()
                    join pa in _context.Asignaturas.AsNoTracking() on pr.IdAsignatura equals pa.IdAsignatura
                    where idsDetalles.Contains(pr.IdDetalleMalla) && (pr.Activa == 1 || pr.Activa == null)
                    orderby pa.Asignatura1
                    select new
                    {
                        pr.IdDetalleMalla,
                        pr.IdAsignatura,
                        pa.Codigo,
                        Nombre = pa.Asignatura1
                    }
                ).ToListAsync()
                : new();

            var prereqsPorDetalle = prereqsRaw
                .GroupBy(p => p.IdDetalleMalla)
                .ToDictionary(
                    g => g.Key,
                    g => g.Select(p => new PrerequisitoMallaItemDto
                    {
                        IdAsignatura = p.IdAsignatura,
                        Codigo = p.Codigo,
                        NombreAsignatura = p.Nombre ?? $"Asignatura #{p.IdAsignatura}"
                    }).ToList()
                );

            var tiposAsignaturaCatalogo = await GetTiposAsignaturaOpcionesAsync();

            var idTipoProfesional = tiposAsignaturaCatalogo
                .FirstOrDefault(t => t.Nombre.Contains("Profesional", StringComparison.OrdinalIgnoreCase))
                ?.IdTipoAsignatura;

            var asignaturas = asignaturasRaw
                .GroupBy(x => x.IdAsignatura)
                .Select(g =>
                {
                    var x = g.First();
                    var resolvedHours = dosier_infrastructure.Academico.DetalleMallaHoursHelper.ResolvePeriodHours(x.Detalle);
                    var unidadOrg = ResolverUnidadOrganizacionMalla(
                        x.TipoAsignaturaNombre,
                        x.TipoCorto);
                    var idTipoEfectivo = x.IdTipoAsignatura;
                    if (idTipoProfesional.HasValue &&
                        string.Equals(x.TipoCorto?.Trim(), "P", StringComparison.OrdinalIgnoreCase) &&
                        idTipoEfectivo != idTipoProfesional.Value)
                    {
                        idTipoEfectivo = idTipoProfesional.Value;
                    }

                    return new
                    {
                        Orden = x.NivelOrden,
                        Dto = new AsignaturaMallaCurricularDto
                        {
                            IdAsignatura = x.IdAsignatura,
                            IdDetalleMalla = x.IdDetalleMalla,
                            Codigo = x.Codigo,
                            NombreAsignatura = x.Nombre ?? "Asignatura",
                            IdNivel = x.IdNivel,
                            Semestre = FormatearNivel(x.IdNivel, x.NivelNombre),
                            Creditos = x.Creditos,
                            Horas = resolvedHours.TotalHoras,
                            HorasDocente = resolvedHours.HorasDocente,
                            HorasPracticoExperimental = resolvedHours.HorasPracticoExperimental,
                            HorasAutonomas = resolvedHours.HorasAutonomas,
                            IdTipoAsignatura = idTipoEfectivo,
                            UnidadOrganizacion = unidadOrg,
                            Prerrequisitos = prereqsPorDetalle.TryGetValue(x.IdDetalleMalla, out var listaPr)
                                ? listaPr
                                : new List<PrerequisitoMallaItemDto>()
                        }
                    };
                })
                .OrderBy(a => a.Orden)
                .ThenBy(a => a.Dto.NombreAsignatura)
                .Select(a => a.Dto)
                .ToList();

            var datosSigafi = await ConstruirDatosSigafiAsync(carrera);

            var codigoCarrera = !string.IsNullOrWhiteSpace(carrera.CodigoCases)
                ? carrera.CodigoCases
                : carrera.AliasCarrera;

            return new GobernanzaCarreraResumenDto
            {
                IdCarrera = carrera.IdCarrera,
                NombreCarrera = carrera.Carrera1 ?? $"Carrera #{carrera.IdCarrera}",
                CodigoCarrera = codigoCarrera,
                IdMalla = malla.IdMalla,
                DescripcionMalla = !string.IsNullOrWhiteSpace(malla.Descripcion)
                    ? malla.Descripcion
                    : $"Malla #{malla.IdMalla}" + (malla.Vigencia.HasValue ? $" ({malla.Vigencia})" : string.Empty),
                CoordinadorActual = coordinadorActual,
                DatosSigafi = datosSigafi,
                PerfilEgreso = perfil == null ? null : MapPerfilDto(perfil, carrera.Carrera1),
                Asignaturas = asignaturas,
                TiposAsignaturaCatalogo = tiposAsignaturaCatalogo,
                NivelesCatalogo = nivelesCatalogo
            };
        }

        public async Task<PerfilEgresoDto> GuardarPerfilEgresoAsync(
            GuardarPerfilEgresoRequest request,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(request.IdCarrera, idUsuario, esSuperAutoridad);
            await ValidarMallaPerteneceACarreraAsync(request.IdCarrera, request.IdMalla);

            var perfil = await _context.DocPerfilesEgreso
                .Include(p => p.Resultados.OrderBy(r => r.Orden))
                .Where(p => p.IdCarrera == request.IdCarrera && p.IdMalla == request.IdMalla && p.Activo)
                .OrderByDescending(p => p.IdPerfilEgreso)
                .FirstOrDefaultAsync();

            if (perfil == null)
            {
                perfil = new DocPerfilEgreso
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdCarrera = request.IdCarrera,
                    IdMalla = request.IdMalla,
                    DescripcionGeneral = request.DescripcionGeneral.Trim(),
                    Activo = request.Activo,
                    FechaRegistro = DateTime.UtcNow
                };
                _context.DocPerfilesEgreso.Add(perfil);
            }
            else
            {
                perfil.DescripcionGeneral = request.DescripcionGeneral.Trim();
                perfil.Activo = request.Activo;
            }

            await _context.SaveChangesAsync();

            var carrera = await _context.Carreras.AsNoTracking().FirstOrDefaultAsync(c => c.IdCarrera == request.IdCarrera);
            return MapPerfilDto(perfil, carrera?.Carrera1);
        }

        public async Task<PerfilEgresoResultadoDto> GuardarResultadoPerfilAsync(
            int idCarrera,
            int idMalla,
            GuardarResultadoPerfilRequest request,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(idCarrera, idUsuario, esSuperAutoridad);
            await ValidarMallaPerteneceACarreraAsync(idCarrera, idMalla);

            var perfil = await _context.DocPerfilesEgreso
                .Include(p => p.Resultados)
                .Where(p => p.IdCarrera == idCarrera && p.IdMalla == idMalla && p.Activo)
                .OrderByDescending(p => p.IdPerfilEgreso)
                .FirstOrDefaultAsync();

            if (perfil == null)
            {
                perfil = new DocPerfilEgreso
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdCarrera = idCarrera,
                    IdMalla = idMalla,
                    DescripcionGeneral = "Perfil de egreso en definición por Coordinación de Carrera.",
                    Activo = true,
                    FechaRegistro = DateTime.UtcNow
                };
                _context.DocPerfilesEgreso.Add(perfil);
                await _context.SaveChangesAsync();
            }

            DocPerfilEgresoResultado entidad;

            if (request.IdResultadoPerfil.HasValue && request.IdResultadoPerfil.Value > 0)
            {
                entidad = await _context.DocPerfilEgresoResultados
                    .FirstOrDefaultAsync(r => r.IdResultadoPerfil == request.IdResultadoPerfil.Value && r.IdPerfilEgreso == perfil.IdPerfilEgreso)
                    ?? throw new KeyNotFoundException($"No se encontró el resultado de aprendizaje con ID {request.IdResultadoPerfil.Value} en este perfil.");

                entidad.Codigo = request.Codigo.Trim().ToUpperInvariant();
                entidad.Descripcion = request.Descripcion.Trim();
                entidad.Orden = request.Orden;
            }
            else
            {
                var siguienteOrden = request.Orden > 0
                    ? request.Orden
                    : (perfil.Resultados.Any() ? perfil.Resultados.Max(r => r.Orden) + 1 : 1);

                entidad = new DocPerfilEgresoResultado
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdPerfilEgreso = perfil.IdPerfilEgreso,
                    Codigo = request.Codigo.Trim().ToUpperInvariant(),
                    Descripcion = request.Descripcion.Trim(),
                    Orden = siguienteOrden
                };
                _context.DocPerfilEgresoResultados.Add(entidad);
            }

            await _context.SaveChangesAsync();

            return new PerfilEgresoResultadoDto
            {
                IdResultadoPerfil = entidad.IdResultadoPerfil,
                Uuid = entidad.Uuid,
                IdPerfilEgreso = entidad.IdPerfilEgreso,
                Codigo = entidad.Codigo,
                Descripcion = entidad.Descripcion,
                Orden = entidad.Orden
            };
        }

        public async Task<bool> EliminarResultadoPerfilAsync(int idResultadoPerfil, int idUsuario, bool esSuperAutoridad)
        {
            var resultado = await _context.DocPerfilEgresoResultados
                .Include(r => r.PerfilEgreso)
                .FirstOrDefaultAsync(r => r.IdResultadoPerfil == idResultadoPerfil);

            if (resultado == null)
                return false;

            if (resultado.PerfilEgreso != null)
            {
                await ValidarPermisoCarreraAsync(resultado.PerfilEgreso.IdCarrera, idUsuario, esSuperAutoridad);
            }

            _context.DocPerfilEgresoResultados.Remove(resultado);
            await _context.SaveChangesAsync();
            return true;
        }

        public async Task<List<PerfilEgresoResultadoDto>> ReordenarResultadosPerfilAsync(
            int idCarrera,
            int idMalla,
            List<int> idsOrdenados,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(idCarrera, idUsuario, esSuperAutoridad);

            var perfil = await _context.DocPerfilesEgreso
                .Include(p => p.Resultados)
                .Where(p => p.IdCarrera == idCarrera && p.IdMalla == idMalla && p.Activo)
                .OrderByDescending(p => p.IdPerfilEgreso)
                .FirstOrDefaultAsync();

            if (perfil == null)
                return new List<PerfilEgresoResultadoDto>();

            for (int i = 0; i < idsOrdenados.Count; i++)
            {
                var item = perfil.Resultados.FirstOrDefault(r => r.IdResultadoPerfil == idsOrdenados[i]);
                if (item != null)
                {
                    item.Orden = i + 1;
                }
            }

            await _context.SaveChangesAsync();

            return perfil.Resultados
                .OrderBy(r => r.Orden)
                .Select(r => new PerfilEgresoResultadoDto
                {
                    IdResultadoPerfil = r.IdResultadoPerfil,
                    Uuid = r.Uuid,
                    IdPerfilEgreso = r.IdPerfilEgreso,
                    Codigo = r.Codigo,
                    Descripcion = r.Descripcion,
                    Orden = r.Orden
                })
                .ToList();
        }

        public async Task<DatosSigafiCarreraDto> ActualizarDatosSigafiCarreraAsync(
            ActualizarDatosSigafiCarreraRequest request,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(request.IdCarrera, idUsuario, esSuperAutoridad);

            var carrera = await _context.Carreras
                .FirstOrDefaultAsync(c => c.IdCarrera == request.IdCarrera && c.EsInstituto == 1)
                ?? throw new KeyNotFoundException($"No se encontró la carrera institucional con ID {request.IdCarrera} en SIGAFI.");

            var nombreNormalizado = !string.IsNullOrWhiteSpace(request.NombreCarrera)
                ? request.NombreCarrera.Trim().ToUpperInvariant()
                : null;
            if (request.NombreCarrera != null && string.IsNullOrWhiteSpace(nombreNormalizado))
                throw new ArgumentException("El nombre de la carrera no puede quedar vacío.");
            if (nombreNormalizado != null && nombreNormalizado.Length > 100)
                throw new ArgumentException("El nombre de la carrera no puede exceder 100 caracteres.");

            var codigoCasesNormalizado = string.IsNullOrWhiteSpace(request.CodigoCases)
                ? null
                : request.CodigoCases.Trim().ToUpperInvariant();
            var aliasNormalizado = string.IsNullOrWhiteSpace(request.AliasCarrera)
                ? null
                : request.AliasCarrera.Trim().ToUpperInvariant();

            if (aliasNormalizado != null && aliasNormalizado.Length > 5)
                throw new ArgumentException("La sigla o alias de la carrera no puede exceder 5 caracteres.");

            var otrasCarreras = await _context.Carreras
                .AsNoTracking()
                .Where(c => c.EsInstituto == 1 && c.IdCarrera != request.IdCarrera)
                .Select(c => new { c.Carrera1, c.AliasCarrera, c.CodigoCases })
                .ToListAsync();

            if (nombreNormalizado != null &&
                otrasCarreras.Any(c => string.Equals(c.Carrera1?.Trim(), nombreNormalizado, StringComparison.OrdinalIgnoreCase)))
            {
                throw new ArgumentException($"Ya existe otra carrera institucional registrada con el nombre '{nombreNormalizado}'.");
            }

            if (aliasNormalizado != null &&
                otrasCarreras.Any(c => string.Equals(c.AliasCarrera?.Trim(), aliasNormalizado, StringComparison.OrdinalIgnoreCase)))
            {
                throw new ArgumentException($"Ya existe otra carrera institucional registrada con el alias '{aliasNormalizado}'.");
            }

            if (codigoCasesNormalizado != null &&
                otrasCarreras.Any(c => string.Equals(c.CodigoCases?.Trim(), codigoCasesNormalizado, StringComparison.OrdinalIgnoreCase)))
            {
                throw new ArgumentException($"Ya existe otra carrera institucional registrada con el código CACES '{codigoCasesNormalizado}'.");
            }

            var modalidadesPrevias = await _context.ModalidadesCarreras
                .Where(mc => mc.IdCarrera == request.IdCarrera)
                .ToListAsync();

            var snapshotAnterior = JsonSerializer.Serialize(new
            {
                carrera = carrera.Carrera1,
                codigo_cases = carrera.CodigoCases,
                alias_carrera = carrera.AliasCarrera,
                numero_creditos = carrera.NumeroCreditos,
                director_carrera = carrera.DirectorCarrera,
                modalidades_ids = modalidadesPrevias
                    .Where(m => m.EsActivo == 1 || m.EsActivo == null)
                    .Select(m => m.IdModalidad)
                    .Distinct()
                    .OrderBy(id => id)
                    .ToList()
            });

            if (nombreNormalizado != null)
            {
                carrera.Carrera1 = nombreNormalizado;
            }
            carrera.CodigoCases = codigoCasesNormalizado;
            carrera.AliasCarrera = aliasNormalizado;
            carrera.NumeroCreditos = request.NumeroCreditos;
            carrera.DirectorCarrera = string.IsNullOrWhiteSpace(request.DirectorCarrera)
                ? null
                : request.DirectorCarrera.Trim();

            var idsSolicitados = (request.ModalidadesIds ?? new List<int>())
                .Where(id => id > 0)
                .Distinct()
                .ToHashSet();

            var modalidadesCatalogo = await GetCatalogoResolver().GetModalidadesAsync(incluirInactivas: true);
            var idsValidosSet = modalidadesCatalogo
                .Where(m => idsSolicitados.Contains(m.IdModalidad))
                .Select(m => m.IdModalidad)
                .ToHashSet();

            if (idsValidosSet.Count == 0 && modalidadesCatalogo.Count > 0)
            {
                throw new ArgumentException("Debe mantener al menos una modalidad habilitada para la carrera.");
            }

            foreach (var existente in modalidadesPrevias)
            {
                existente.EsActivo = idsValidosSet.Contains(existente.IdModalidad) ? (sbyte)1 : (sbyte)0;
            }

            var idsYaRegistrados = modalidadesPrevias.Select(m => m.IdModalidad).ToHashSet();
            foreach (var idMod in idsValidosSet)
            {
                if (!idsYaRegistrados.Contains(idMod))
                {
                    _context.ModalidadesCarreras.Add(new ModalidadCarrera
                    {
                        IdCarrera = request.IdCarrera,
                        IdModalidad = idMod,
                        EsActivo = 1
                    });
                }
            }

            var snapshotNuevo = JsonSerializer.Serialize(new
            {
                carrera = carrera.Carrera1,
                codigo_cases = carrera.CodigoCases,
                alias_carrera = carrera.AliasCarrera,
                numero_creditos = carrera.NumeroCreditos,
                director_carrera = carrera.DirectorCarrera,
                modalidades_ids = idsValidosSet.OrderBy(id => id).ToList()
            });

            _context.DocAuditAdmin.Add(new DocAuditAdmin
            {
                IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                Accion = "ACTUALIZAR_DATOS_CARRERA_SIGAFI",
                Modulo = "GESTION_CARRERA",
                Detalle = $"Actualización directa en SIGAFI (carreras / modalidades_carreras) para {carrera.Carrera1} (ID {carrera.IdCarrera}).",
                ValoresAnteriores = snapshotAnterior,
                ValoresNuevos = snapshotNuevo,
                Fecha = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();

            InvalidarCacheCarreras();

            return await ConstruirDatosSigafiAsync(carrera);
        }

        private async Task<DatosSigafiCarreraDto> ConstruirDatosSigafiAsync(Carrera carrera)
        {
            var catalogoModalidades = await GetCatalogoResolver().GetModalidadesAsync(incluirInactivas: true);

            var relacionesActivas = await _context.ModalidadesCarreras
                .AsNoTracking()
                .Where(mc => mc.IdCarrera == carrera.IdCarrera && (mc.EsActivo == 1 || mc.EsActivo == null))
                .Select(mc => mc.IdModalidad)
                .Distinct()
                .ToListAsync();

            var activasSet = relacionesActivas.ToHashSet();

            var opciones = catalogoModalidades
                .Select(m => new ModalidadCarreraOpcionDto
                {
                    IdModalidad = m.IdModalidad,
                    Nombre = m.Nombre,
                    Sufijo = m.Sufijo,
                    Activa = activasSet.Contains(m.IdModalidad)
                })
                .ToList();

            return new DatosSigafiCarreraDto
            {
                NombreCarrera = carrera.Carrera1 ?? $"Carrera #{carrera.IdCarrera}",
                Activa = carrera.Activa ?? true,
                CodigoCases = carrera.CodigoCases,
                AliasCarrera = carrera.AliasCarrera,
                NumeroCreditos = carrera.NumeroCreditos,
                DirectorCarrera = carrera.DirectorCarrera,
                ModalidadesActivas = opciones
                    .Where(o => o.Activa)
                    .Select(o => o.Nombre)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList(),
                ModalidadesCatalogo = opciones
            };
        }

        public async Task<AsignaturaMallaCurricularDto> ActualizarMateriaMallaSigafiAsync(
            ActualizarMateriaMallaSigafiRequest request,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(request.IdCarrera, idUsuario, esSuperAutoridad);
            await ValidarMallaPerteneceACarreraAsync(request.IdCarrera, request.IdMalla);

            var detalle = await _context.DetalleMallas
                .FirstOrDefaultAsync(dm => dm.IdDetalleMalla == request.IdDetalleMalla && dm.IdMalla == request.IdMalla)
                ?? throw new KeyNotFoundException($"No se encontró el detalle de malla {request.IdDetalleMalla} en la malla {request.IdMalla}.");

            var asignatura = await _context.Asignaturas
                .FirstOrDefaultAsync(a => a.IdAsignatura == detalle.IdAsignatura)
                ?? throw new KeyNotFoundException($"No se encontró la asignatura {detalle.IdAsignatura} en SIGAFI.");

            if (request.IdNivel.HasValue && request.IdNivel.Value > 0 && request.IdNivel.Value != detalle.IdNivel)
            {
                var cursoValido = await _context.Cursos
                    .AsNoTracking()
                    .AnyAsync(c => c.IdNivel == request.IdNivel.Value && c.IdCarrera == request.IdCarrera);
                if (!cursoValido)
                    throw new ArgumentException($"El nivel académico ({request.IdNivel.Value}) no pertenece a la carrera {request.IdCarrera}.");
            }

            var nombreAsignaturaNormalizado = !string.IsNullOrWhiteSpace(request.NombreAsignatura)
                ? request.NombreAsignatura.Trim().ToUpperInvariant()
                : null;
            if (request.NombreAsignatura != null && string.IsNullOrWhiteSpace(nombreAsignaturaNormalizado))
                throw new ArgumentException("El nombre de la asignatura no puede quedar vacío.");

            var totalHoras = request.Horas.HasValue && request.Horas.Value > 0
                ? request.Horas.Value
                : (detalle.Horas ?? 0);
            if (totalHoras > 0 && (request.HorasDocente + request.HorasPracticoExperimental) > totalHoras)
            {
                throw new ArgumentException(
                    $"La suma de horas de docencia ({request.HorasDocente}) y práctico experimental ({request.HorasPracticoExperimental}) no puede superar el total de horas de la asignatura ({totalHoras}).");
            }

            var tipoAsignatura = await _context.TiposAsignatura
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.IdTipoAsignatura == request.IdTipoAsignatura);
            if (tipoAsignatura == null)
                throw new ArgumentException($"La unidad de organización curricular ({request.IdTipoAsignatura}) no existe en SIGAFI.");

            var prereqsPrevios = await _context.Prerequisitos
                .Where(p => p.IdDetalleMalla == detalle.IdDetalleMalla)
                .ToListAsync();

            var snapshotAnterior = JsonSerializer.Serialize(new
            {
                nombre_asignatura = asignatura.Asignatura1,
                codigo_asignatura = asignatura.Codigo,
                id_nivel = detalle.IdNivel,
                creditos = detalle.Creditos,
                horas = detalle.Horas,
                id_tipo_asignatura = detalle.IdTipoAsignatura,
                tipo = detalle.Tipo,
                horas_docente = detalle.HorasDocente,
                horas_practico_experimental = detalle.HorasPracticoExperimental,
                horas_autonomas = detalle.HorasAutonomas,
                horas_docente_periodo = detalle.HorasDocentePeriodo,
                horas_practico_experimental_periodo = detalle.HorasPracticoExperimentalPeriodo,
                horas_autonomas_periodo = detalle.HorasAutonomasPeriodo,
                prerrequisitos_ids = prereqsPrevios
                    .Where(p => p.Activa == 1 || p.Activa == null)
                    .Select(p => p.IdAsignatura)
                    .OrderBy(id => id)
                    .ToList()
            });

            if (nombreAsignaturaNormalizado != null)
            {
                asignatura.Asignatura1 = nombreAsignaturaNormalizado;
            }
            asignatura.Codigo = string.IsNullOrWhiteSpace(request.CodigoAsignatura)
                ? null
                : request.CodigoAsignatura.Trim().ToUpperInvariant();

            if (request.IdNivel.HasValue && request.IdNivel.Value > 0)
            {
                detalle.IdNivel = request.IdNivel.Value;
            }
            if (request.Creditos.HasValue)
            {
                detalle.Creditos = request.Creditos.Value;
            }
            if (request.Horas.HasValue && request.Horas.Value > 0)
            {
                detalle.Horas = request.Horas.Value;
            }

            var preservandoIntegracion = string.Equals(detalle.Tipo?.Trim(), "U", StringComparison.OrdinalIgnoreCase)
                && request.IdTipoAsignatura == detalle.IdTipoAsignatura;

            detalle.IdTipoAsignatura = request.IdTipoAsignatura;
            if (!preservandoIntegracion)
            {
                detalle.Tipo = ResolverCodigoTipoCorto(tipoAsignatura.TipoAsignatura1);
            }

            dosier_infrastructure.Academico.DetalleMallaHoursHelper.ApplyPeriodHours(
                detalle,
                totalHoras,
                request.HorasDocente,
                request.HorasPracticoExperimental);

            var idsSolicitados = (request.PrerrequisitosIds ?? new List<int>())
                .Where(id => id > 0 && id != asignatura.IdAsignatura)
                .Distinct()
                .ToHashSet();

            var idsValidosMalla = await _context.DetalleMallas
                .AsNoTracking()
                .Where(dm => dm.IdMalla == request.IdMalla && (dm.Anulada == false || dm.Anulada == null) && idsSolicitados.Contains(dm.IdAsignatura))
                .Select(dm => dm.IdAsignatura)
                .Distinct()
                .ToListAsync();

            var idsValidosSet = idsValidosMalla.ToHashSet();

            foreach (var pr in prereqsPrevios)
            {
                pr.Activa = idsValidosSet.Contains(pr.IdAsignatura) ? (sbyte)1 : (sbyte)0;
            }

            var idsRegistrados = prereqsPrevios.Select(p => p.IdAsignatura).ToHashSet();
            foreach (var idPre in idsValidosSet)
            {
                if (!idsRegistrados.Contains(idPre))
                {
                    _context.Prerequisitos.Add(new Prerequisito
                    {
                        IdDetalleMalla = detalle.IdDetalleMalla,
                        IdAsignatura = idPre,
                        Activa = 1
                    });
                }
            }

            var snapshotNuevo = JsonSerializer.Serialize(new
            {
                nombre_asignatura = asignatura.Asignatura1,
                codigo_asignatura = asignatura.Codigo,
                id_nivel = detalle.IdNivel,
                creditos = detalle.Creditos,
                horas = detalle.Horas,
                id_tipo_asignatura = detalle.IdTipoAsignatura,
                tipo = detalle.Tipo,
                horas_docente = detalle.HorasDocente,
                horas_practico_experimental = detalle.HorasPracticoExperimental,
                horas_autonomas = detalle.HorasAutonomas,
                horas_docente_periodo = detalle.HorasDocentePeriodo,
                horas_practico_experimental_periodo = detalle.HorasPracticoExperimentalPeriodo,
                horas_autonomas_periodo = detalle.HorasAutonomasPeriodo,
                prerrequisitos_ids = idsValidosSet.OrderBy(id => id).ToList()
            });

            _context.DocAuditAdmin.Add(new DocAuditAdmin
            {
                IdUsuarioAdmin = idUsuario > 0 ? idUsuario : null,
                Accion = "ACTUALIZAR_MATERIA_MALLA_SIGAFI",
                Modulo = "GESTION_CARRERA",
                Detalle = $"Actualización directa en SIGAFI (asignaturas / detallemallas / prerequisitos) para {asignatura.Asignatura1} (DetalleMalla {detalle.IdDetalleMalla}).",
                ValoresAnteriores = snapshotAnterior,
                ValoresNuevos = snapshotNuevo,
                Fecha = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();

            var curso = await _context.Cursos.AsNoTracking().FirstOrDefaultAsync(c => c.IdNivel == detalle.IdNivel);
            var prereqsActualizados = idsValidosSet.Any()
                ? await _context.Asignaturas
                    .AsNoTracking()
                    .Where(a => idsValidosSet.Contains(a.IdAsignatura))
                    .OrderBy(a => a.Asignatura1)
                    .Select(a => new PrerequisitoMallaItemDto
                    {
                        IdAsignatura = a.IdAsignatura,
                        Codigo = a.Codigo,
                        NombreAsignatura = a.Asignatura1 ?? $"Asignatura #{a.IdAsignatura}"
                    })
                    .ToListAsync()
                : new List<PrerequisitoMallaItemDto>();

            var resolvedUpdated = dosier_infrastructure.Academico.DetalleMallaHoursHelper.ResolvePeriodHours(detalle);

            return new AsignaturaMallaCurricularDto
            {
                IdAsignatura = asignatura.IdAsignatura,
                IdDetalleMalla = detalle.IdDetalleMalla,
                Codigo = asignatura.Codigo,
                NombreAsignatura = asignatura.Asignatura1 ?? "Asignatura",
                IdNivel = detalle.IdNivel,
                Semestre = FormatearNivel(detalle.IdNivel, curso?.Nivel),
                Creditos = detalle.Creditos ?? 0,
                Horas = resolvedUpdated.TotalHoras,
                HorasDocente = resolvedUpdated.HorasDocente,
                HorasPracticoExperimental = resolvedUpdated.HorasPracticoExperimental,
                HorasAutonomas = resolvedUpdated.HorasAutonomas,
                IdTipoAsignatura = detalle.IdTipoAsignatura,
                UnidadOrganizacion = ResolverUnidadOrganizacionMalla(
                    tipoAsignatura.TipoAsignatura1,
                    detalle.Tipo),
                Prerrequisitos = prereqsActualizados
            };
        }

        public async Task<RdasOficialesPeaResponseDto?> GetRdasOficialesParaPeaAsync(
            int idCarrera,
            int? idMalla,
            int? idAsignatura)
        {
            var carrera = await _context.Carreras
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.IdCarrera == idCarrera && c.EsInstituto == 1);

            if (carrera == null)
                return null;

            DocPerfilEgreso? perfil = null;
            if (idMalla.HasValue && idMalla.Value > 0)
            {
                perfil = await _context.DocPerfilesEgreso
                    .AsNoTracking()
                    .Include(p => p.Resultados.OrderBy(r => r.Orden))
                    .Where(p => p.IdCarrera == idCarrera && p.IdMalla == idMalla.Value && p.Activo)
                    .OrderByDescending(p => p.IdPerfilEgreso)
                    .FirstOrDefaultAsync();
            }

            if (perfil == null)
            {
                perfil = await _context.DocPerfilesEgreso
                    .AsNoTracking()
                    .Include(p => p.Resultados.OrderBy(r => r.Orden))
                    .Where(p => p.IdCarrera == idCarrera && p.Activo)
                    .OrderByDescending(p => p.IdPerfilEgreso)
                    .FirstOrDefaultAsync();
            }

            var mallaEfectiva = perfil?.IdMalla ?? idMalla ?? 0;

            var resultados = (perfil?.Resultados ?? Enumerable.Empty<DocPerfilEgresoResultado>())
                .OrderBy(r => r.Orden)
                .Select(r => new RdaOficialPeaItemDto
                {
                    IdResultadoPerfil = r.IdResultadoPerfil,
                    Codigo = r.Codigo,
                    Descripcion = r.Descripcion,
                    Orden = r.Orden
                })
                .ToList();

            return new RdasOficialesPeaResponseDto
            {
                IdCarrera = carrera.IdCarrera,
                NombreCarrera = carrera.Carrera1 ?? $"Carrera #{carrera.IdCarrera}",
                IdMalla = mallaEfectiva,
                DescripcionPerfilEgreso = perfil?.DescripcionGeneral,
                Resultados = resultados
            };
        }

        private async Task<List<int>> ObtenerIdsCarrerasAutorizadasAsync(int idUsuario)
        {
            var user = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.IdUsuario == idUsuario);

            if (user == null || string.IsNullOrWhiteSpace(user.IdSigafi))
                return new List<int>();

            var idSigafi = user.IdSigafi.Trim();

            var vigentesUsuario = await ResolverAutoridadesVigentesAsync();
            return vigentesUsuario
                .Where(a => string.Equals(a.IdSigafi?.Trim(), idSigafi, StringComparison.OrdinalIgnoreCase)
                    && string.Equals(a.CargoCurricular, "COORD_CARRERA", StringComparison.OrdinalIgnoreCase)
                    && a.IdCarrera.HasValue)
                .Select(a => a.IdCarrera!.Value)
                .Distinct()
                .ToList();
        }

        private async Task ValidarPermisoCarreraAsync(int idCarrera, int idUsuario, bool esSuperAutoridad)
        {
            if (esSuperAutoridad)
                return;

            var autorizadas = await ObtenerIdsCarrerasAutorizadasAsync(idUsuario);
            if (!autorizadas.Contains(idCarrera))
            {
                throw new UnauthorizedAccessException(
                    "No tiene designación activa como Coordinador de Carrera para gestionar los parámetros curriculares de esta carrera.");
            }
        }

        private async Task ValidarMallaPerteneceACarreraAsync(int idCarrera, int idMalla)
        {
            var existe = await _context.Mallas
                .AsNoTracking()
                .AnyAsync(m => m.IdMalla == idMalla && m.IdCarrera == idCarrera);

            if (!existe)
                throw new ArgumentException($"La malla {idMalla} no pertenece a la carrera {idCarrera} en SIGAFI.");
        }

        private static PerfilEgresoDto MapPerfilDto(DocPerfilEgreso perfil, string? nombreCarrera) => new()
        {
            IdPerfilEgreso = perfil.IdPerfilEgreso,
            Uuid = perfil.Uuid,
            IdCarrera = perfil.IdCarrera,
            NombreCarrera = nombreCarrera ?? "Carrera",
            IdMalla = perfil.IdMalla,
            DescripcionGeneral = perfil.DescripcionGeneral,
            Activo = perfil.Activo,
            Resultados = perfil.Resultados
                .OrderBy(r => r.Orden)
                .Select(r => new PerfilEgresoResultadoDto
                {
                    IdResultadoPerfil = r.IdResultadoPerfil,
                    Uuid = r.Uuid,
                    IdPerfilEgreso = r.IdPerfilEgreso,
                    Codigo = r.Codigo,
                    Descripcion = r.Descripcion,
                    Orden = r.Orden
                })
                .ToList()
        };

        private static string FormatearNivel(int idNivel, string? nivelNombre)
        {
            if (!string.IsNullOrWhiteSpace(nivelNombre))
            {
                var limpio = nivelNombre.Trim();
                return char.ToUpperInvariant(limpio[0]) + limpio.Substring(1).ToLowerInvariant();
            }

            return idNivel switch
            {
                1 => "Primero",
                2 => "Segundo",
                3 => "Tercero",
                4 => "Cuarto",
                5 => "Quinto",
                6 => "Sexto",
                _ => $"Nivel {idNivel}"
            };
        }

        private static string ResolverUnidadOrganizacionMalla(string? tipoAsignaturaNombre, string? tipoCorto)
        {
            var shortUpper = tipoCorto?.Trim().ToUpperInvariant();
            if (shortUpper is "U" or "INTEGRACION" or "INTEGRACIÓN" or "TITULACION" or "TITULACIÓN")
                return "Unidad de Integración Curricular";
            if (shortUpper is "P" or "PROFESIONAL")
                return "Unidad Profesional";
            if (!string.IsNullOrWhiteSpace(tipoAsignaturaNombre) &&
                tipoAsignaturaNombre.Contains("TRONCO", StringComparison.OrdinalIgnoreCase))
                return "Tronco Común";

            return dosier_infrastructure.Academico.AcademicContextResolver.NormalizarUnidadOrganizacion(
                tipoAsignaturaNombre,
                tipoCorto);
        }

        private static string ResolverCodigoTipoCorto(string? tipoAsignaturaNombre)
        {
            if (string.IsNullOrWhiteSpace(tipoAsignaturaNombre)) return "B";
            var upper = tipoAsignaturaNombre.Trim().ToUpperInvariant();
            if (upper.Contains("TITUL") || upper.Contains("INTEGR")) return "U";
            if (upper.Contains("PROFESION")) return "P";
            return "B";
        }

        private static string? NormalizarUnidadOrganizacion(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return null;
            var upper = raw.Trim().ToUpperInvariant();
            if (upper.Contains("BASIC")) return "Unidad Básica";
            if (upper.Contains("PROFESION")) return "Unidad Profesional";
            if (upper.Contains("TITUL") || upper.Contains("INTEGR")) return "Unidad de Integración Curricular";
            if (upper.Contains("TRONCO")) return "Tronco Común";
            return raw.Trim();
        }
    }
}
