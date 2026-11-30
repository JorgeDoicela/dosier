using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using dosier_application.Curriculum.Dtos;
using dosier_application.Curriculum.Interfaces;
using dosier_domain.Curriculum.Entities;
using dosier_infrastructure.data.models;

namespace dosier_infrastructure.Curriculum
{
    public class GestionCarreraService : IGestionCarreraService
    {
        private const string CacheKeyCarreras = "dosier_catalogo_carreras_instituto_v1";

        private readonly DosierContext _context;
        private readonly IMemoryCache? _cache;

        private static readonly Dictionary<string, string> NivelesAporteValidos =
            new(StringComparer.OrdinalIgnoreCase)
            {
                ["Introductorio"] = "Introductorio",
                ["Medio"] = "Medio",
                ["Avanzado"] = "Avanzado"
            };

        public GestionCarreraService(DosierContext context, IMemoryCache? cache = null)
        {
            _context = context;
            _cache = cache;
        }

        public async Task<List<CarreraGestionableDto>> GetCarrerasGestionablesAsync(int idUsuario, bool esSuperAutoridad)
        {
            IQueryable<Carrera> queryCarreras = _context.Carreras
                .AsNoTracking()
                .Where(c => c.EsInstituto == 1 && (c.Activa == true || c.Activa == null));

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

            var coordinadores = await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.CargoCurricular == "COORD_CARRERA" && a.EsActivo && a.IdCarrera.HasValue && idsCarreras.Contains(a.IdCarrera.Value))
                .ToListAsync();

            var resultado = new List<CarreraGestionableDto>();

            foreach (var c in carreras)
            {
                var mallasCarrera = mallas
                    .Where(m => m.IdCarrera == c.IdCarrera)
                    .Select(m =>
                    {
                        var perfilMalla = perfiles
                            .Where(p => p.IdCarrera == c.IdCarrera && p.IdMalla == m.IdMalla)
                            .OrderByDescending(p => p.Version)
                            .FirstOrDefault();

                        return new MallaCarreraDto
                        {
                            IdMalla = m.IdMalla,
                            IdCarrera = m.IdCarrera,
                            Descripcion = !string.IsNullOrWhiteSpace(m.Descripcion)
                                ? m.Descripcion
                                : $"Malla #{m.IdMalla}" + (m.Vigencia.HasValue ? $" ({m.Vigencia})" : string.Empty),
                            Vigencia = m.Vigencia,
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
                    CoordinadorNombre = coord?.NombreCompleto,
                    Mallas = mallasCarrera
                });
            }

            return resultado;
        }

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

            if (malla == null)
                return null;

            var perfil = await _context.DocPerfilesEgreso
                .AsNoTracking()
                .Include(p => p.Resultados.OrderBy(r => r.Orden))
                .Where(p => p.IdCarrera == idCarrera && p.IdMalla == malla.IdMalla && p.Activo)
                .OrderByDescending(p => p.Version)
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
                    dm.IdAsignatura,
                    dm.IdDetalleMalla,
                    a.Codigo,
                    Nombre = a.Asignatura1,
                    dm.IdNivel,
                    NivelNombre = cur != null ? cur.Nivel : null,
                    NivelOrden = cur != null ? (cur.Orden ?? cur.Jerarquia ?? dm.IdNivel) : dm.IdNivel,
                    Creditos = dm.Creditos ?? 0,
                    Horas = dm.Horas ?? 0,
                    HorasDocente = dm.HorasDocente ?? 0,
                    HorasPracticoExperimental = dm.HorasPracticoExperimental ?? 0m,
                    IdTipoAsignatura = dm.IdTipoAsignatura,
                    TipoNombre = ta != null ? ta.TipoAsignatura1 : dm.Tipo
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

            var asignaturas = asignaturasRaw
                .GroupBy(x => x.IdAsignatura)
                .Select(g =>
                {
                    var x = g.First();
                    var hTotal = x.Horas;
                    var hAutonomo = Math.Max(0m, hTotal - x.HorasDocente - x.HorasPracticoExperimental);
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
                            Horas = hTotal,
                            HorasDocente = x.HorasDocente,
                            HorasPracticoExperimental = x.HorasPracticoExperimental,
                            HorasAutonomas = hAutonomo,
                            IdTipoAsignatura = x.IdTipoAsignatura,
                            UnidadOrganizacion = NormalizarUnidadOrganizacion(x.TipoNombre),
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

            var tiposAsignaturaCatalogo = await _context.TiposAsignatura
                .AsNoTracking()
                .Where(t => (t.Activo == 1 || t.Activo == null) && (t.NoDefinida == 0 || t.NoDefinida == null))
                .OrderBy(t => t.IdTipoAsignatura)
                .Select(t => new TipoAsignaturaOpcionDto
                {
                    IdTipoAsignatura = t.IdTipoAsignatura,
                    Nombre = NormalizarUnidadOrganizacion(t.TipoAsignatura1) ?? (t.TipoAsignatura1 ?? $"Tipo #{t.IdTipoAsignatura}")
                })
                .ToListAsync();

            var idsResultados = perfil?.Resultados.Select(r => r.IdResultadoPerfil).ToList() ?? new List<int>();
            var asignaturasMap = asignaturas.ToDictionary(a => a.IdAsignatura, a => a.NombreAsignatura);

            var tributaciones = new List<AsignaturaResultadoPerfilDto>();
            if (idsResultados.Any())
            {
                var tribsDb = await _context.DocAsignaturasResultadosPerfil
                    .AsNoTracking()
                    .Include(t => t.ResultadoPerfil)
                    .Where(t => t.IdMalla == malla.IdMalla && idsResultados.Contains(t.IdResultadoPerfil))
                    .ToListAsync();

                tributaciones = tribsDb.Select(t => new AsignaturaResultadoPerfilDto
                {
                    IdRelacion = t.IdRelacion,
                    IdAsignatura = t.IdAsignatura,
                    NombreAsignatura = asignaturasMap.TryGetValue(t.IdAsignatura, out var nom) ? nom : $"Asignatura #{t.IdAsignatura}",
                    IdMalla = t.IdMalla,
                    IdResultadoPerfil = t.IdResultadoPerfil,
                    CodigoRdaPerfil = t.ResultadoPerfil?.Codigo ?? string.Empty,
                    DescripcionRdaPerfil = t.ResultadoPerfil?.Descripcion ?? string.Empty,
                    NivelAporte = t.NivelAporte
                }).ToList();
            }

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
                DatosSigafi = datosSigafi,
                PerfilEgreso = perfil == null ? null : MapPerfilDto(perfil, carrera.Carrera1),
                Asignaturas = asignaturas,
                TiposAsignaturaCatalogo = tiposAsignaturaCatalogo,
                Tributaciones = tributaciones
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
                .OrderByDescending(p => p.Version)
                .FirstOrDefaultAsync();

            if (perfil == null)
            {
                perfil = new DocPerfilEgreso
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdCarrera = request.IdCarrera,
                    IdMalla = request.IdMalla,
                    Version = request.Version.Trim(),
                    DescripcionGeneral = request.DescripcionGeneral.Trim(),
                    Activo = request.Activo,
                    FechaRegistro = DateTime.UtcNow
                };
                _context.DocPerfilesEgreso.Add(perfil);
            }
            else
            {
                perfil.Version = request.Version.Trim();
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
                .OrderByDescending(p => p.Version)
                .FirstOrDefaultAsync();

            if (perfil == null)
            {
                perfil = new DocPerfilEgreso
                {
                    Uuid = Guid.NewGuid().ToString(),
                    IdCarrera = idCarrera,
                    IdMalla = idMalla,
                    Version = "1.0",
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

            // Eliminar tributaciones asociadas explícitamente (para compatibilidad también con InMemory en tests)
            var tributaciones = await _context.DocAsignaturasResultadosPerfil
                .Where(t => t.IdResultadoPerfil == idResultadoPerfil)
                .ToListAsync();
            if (tributaciones.Any())
            {
                _context.DocAsignaturasResultadosPerfil.RemoveRange(tributaciones);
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
                .OrderByDescending(p => p.Version)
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

            var modalidadesPrevias = await _context.ModalidadesCarreras
                .Where(mc => mc.IdCarrera == request.IdCarrera)
                .ToListAsync();

            var snapshotAnterior = JsonSerializer.Serialize(new
            {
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

            carrera.CodigoCases = string.IsNullOrWhiteSpace(request.CodigoCases)
                ? null
                : request.CodigoCases.Trim().ToUpperInvariant();
            carrera.AliasCarrera = string.IsNullOrWhiteSpace(request.AliasCarrera)
                ? null
                : request.AliasCarrera.Trim().ToUpperInvariant();
            carrera.NumeroCreditos = request.NumeroCreditos;
            carrera.DirectorCarrera = string.IsNullOrWhiteSpace(request.DirectorCarrera)
                ? null
                : request.DirectorCarrera.Trim();

            var idsSolicitados = (request.ModalidadesIds ?? new List<int>())
                .Where(id => id > 0)
                .Distinct()
                .ToHashSet();

            var idsValidosCatalogo = await _context.Modalidades
                .AsNoTracking()
                .Where(m => idsSolicitados.Contains(m.IdModalidad))
                .Select(m => m.IdModalidad)
                .ToListAsync();

            var idsValidosSet = idsValidosCatalogo.ToHashSet();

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

            _cache?.Remove(CacheKeyCarreras);

            return await ConstruirDatosSigafiAsync(carrera);
        }

        private async Task<DatosSigafiCarreraDto> ConstruirDatosSigafiAsync(Carrera carrera)
        {
            var catalogoModalidades = await _context.Modalidades
                .AsNoTracking()
                .OrderBy(m => m.IdModalidad)
                .ToListAsync();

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
                    Nombre = (!string.IsNullOrWhiteSpace(m.ModalidadImpresion)
                        ? m.ModalidadImpresion
                        : (m.Modalidad1 ?? $"Modalidad #{m.IdModalidad}")).Trim(),
                    Sufijo = m.Sufijo,
                    Activa = activasSet.Contains(m.IdModalidad)
                })
                .ToList();

            return new DatosSigafiCarreraDto
            {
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

            var totalHoras = detalle.Horas ?? 0;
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
                codigo_asignatura = asignatura.Codigo,
                id_tipo_asignatura = detalle.IdTipoAsignatura,
                horas_docente = detalle.HorasDocente,
                horas_practico_experimental = detalle.HorasPracticoExperimental,
                prerrequisitos_ids = prereqsPrevios
                    .Where(p => p.Activa == 1 || p.Activa == null)
                    .Select(p => p.IdAsignatura)
                    .OrderBy(id => id)
                    .ToList()
            });

            asignatura.Codigo = string.IsNullOrWhiteSpace(request.CodigoAsignatura)
                ? null
                : request.CodigoAsignatura.Trim().ToUpperInvariant();

            detalle.IdTipoAsignatura = request.IdTipoAsignatura;
            detalle.HorasDocente = request.HorasDocente;
            detalle.HorasPracticoExperimental = request.HorasPracticoExperimental;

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
                codigo_asignatura = asignatura.Codigo,
                id_tipo_asignatura = detalle.IdTipoAsignatura,
                horas_docente = detalle.HorasDocente,
                horas_practico_experimental = detalle.HorasPracticoExperimental,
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

            var horasAutonomas = Math.Max(0m, totalHoras - request.HorasDocente - request.HorasPracticoExperimental);

            return new AsignaturaMallaCurricularDto
            {
                IdAsignatura = asignatura.IdAsignatura,
                IdDetalleMalla = detalle.IdDetalleMalla,
                Codigo = asignatura.Codigo,
                NombreAsignatura = asignatura.Asignatura1 ?? "Asignatura",
                IdNivel = detalle.IdNivel,
                Semestre = FormatearNivel(detalle.IdNivel, curso?.Nivel),
                Creditos = detalle.Creditos ?? 0,
                Horas = totalHoras,
                HorasDocente = request.HorasDocente,
                HorasPracticoExperimental = request.HorasPracticoExperimental,
                HorasAutonomas = horasAutonomas,
                IdTipoAsignatura = detalle.IdTipoAsignatura,
                UnidadOrganizacion = NormalizarUnidadOrganizacion(tipoAsignatura.TipoAsignatura1),
                Prerrequisitos = prereqsActualizados
            };
        }

        public async Task<AsignaturaResultadoPerfilDto?> ToggleTributacionAsync(
            ToggleTributacionCellRequest request,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(request.IdCarrera, idUsuario, esSuperAutoridad);
            await ValidarMallaPerteneceACarreraAsync(request.IdCarrera, request.IdMalla);

            var resultadoPerfil = await _context.DocPerfilEgresoResultados
                .AsNoTracking()
                .Include(r => r.PerfilEgreso)
                .FirstOrDefaultAsync(r => r.IdResultadoPerfil == request.IdResultadoPerfil);

            if (resultadoPerfil == null || resultadoPerfil.PerfilEgreso == null || resultadoPerfil.PerfilEgreso.IdCarrera != request.IdCarrera)
                throw new ArgumentException("El resultado de aprendizaje especificado no pertenece a la carrera.");

            var existente = await _context.DocAsignaturasResultadosPerfil
                .FirstOrDefaultAsync(t =>
                    t.IdAsignatura == request.IdAsignatura &&
                    t.IdMalla == request.IdMalla &&
                    t.IdResultadoPerfil == request.IdResultadoPerfil);

            if (string.IsNullOrWhiteSpace(request.NivelAporte))
            {
                if (existente != null)
                {
                    _context.DocAsignaturasResultadosPerfil.Remove(existente);
                    await _context.SaveChangesAsync();
                }
                return null;
            }

            if (!NivelesAporteValidos.TryGetValue(request.NivelAporte.Trim(), out var nivelNormalizado))
                throw new ArgumentException("Nivel de aporte inválido. Valores permitidos: Introductorio, Medio, Avanzado.");

            if (existente == null)
            {
                existente = new DocAsignaturaResultadoPerfil
                {
                    IdAsignatura = request.IdAsignatura,
                    IdMalla = request.IdMalla,
                    IdResultadoPerfil = request.IdResultadoPerfil,
                    NivelAporte = nivelNormalizado
                };
                _context.DocAsignaturasResultadosPerfil.Add(existente);
            }
            else
            {
                existente.NivelAporte = nivelNormalizado;
            }

            await _context.SaveChangesAsync();

            var asignatura = await _context.Asignaturas.AsNoTracking().FirstOrDefaultAsync(a => a.IdAsignatura == request.IdAsignatura);

            return new AsignaturaResultadoPerfilDto
            {
                IdRelacion = existente.IdRelacion,
                IdAsignatura = existente.IdAsignatura,
                NombreAsignatura = asignatura?.Asignatura1 ?? $"Asignatura #{existente.IdAsignatura}",
                IdMalla = existente.IdMalla,
                IdResultadoPerfil = existente.IdResultadoPerfil,
                CodigoRdaPerfil = resultadoPerfil.Codigo,
                DescripcionRdaPerfil = resultadoPerfil.Descripcion,
                NivelAporte = existente.NivelAporte
            };
        }

        public async Task<List<AsignaturaResultadoPerfilDto>> GuardarTributacionAsignaturaAsync(
            GuardarTributacionAsignaturaRequest request,
            int idUsuario,
            bool esSuperAutoridad)
        {
            await ValidarPermisoCarreraAsync(request.IdCarrera, idUsuario, esSuperAutoridad);
            await ValidarMallaPerteneceACarreraAsync(request.IdCarrera, request.IdMalla);

            var existentes = await _context.DocAsignaturasResultadosPerfil
                .Where(t => t.IdAsignatura == request.IdAsignatura && t.IdMalla == request.IdMalla)
                .ToListAsync();

            _context.DocAsignaturasResultadosPerfil.RemoveRange(existentes);

            var idsSolicitados = request.Items.Select(i => i.IdResultadoPerfil).Distinct().ToList();
            var resultadosValidos = await _context.DocPerfilEgresoResultados
                .AsNoTracking()
                .Include(r => r.PerfilEgreso)
                .Where(r => idsSolicitados.Contains(r.IdResultadoPerfil) && r.PerfilEgreso != null && r.PerfilEgreso.IdCarrera == request.IdCarrera)
                .ToDictionaryAsync(r => r.IdResultadoPerfil);

            var nuevasEntidades = new List<DocAsignaturaResultadoPerfil>();
            foreach (var item in request.Items.GroupBy(i => i.IdResultadoPerfil).Select(g => g.First()))
            {
                if (!resultadosValidos.ContainsKey(item.IdResultadoPerfil))
                    continue;

                if (!NivelesAporteValidos.TryGetValue(item.NivelAporte.Trim(), out var nivelNormalizado))
                    throw new ArgumentException($"Nivel de aporte inválido: '{item.NivelAporte}'.");

                var entidad = new DocAsignaturaResultadoPerfil
                {
                    IdAsignatura = request.IdAsignatura,
                    IdMalla = request.IdMalla,
                    IdResultadoPerfil = item.IdResultadoPerfil,
                    NivelAporte = nivelNormalizado
                };
                nuevasEntidades.Add(entidad);
                _context.DocAsignaturasResultadosPerfil.Add(entidad);
            }

            await _context.SaveChangesAsync();

            var asignatura = await _context.Asignaturas.AsNoTracking().FirstOrDefaultAsync(a => a.IdAsignatura == request.IdAsignatura);

            return nuevasEntidades.Select(e =>
            {
                var rda = resultadosValidos[e.IdResultadoPerfil];
                return new AsignaturaResultadoPerfilDto
                {
                    IdRelacion = e.IdRelacion,
                    IdAsignatura = e.IdAsignatura,
                    NombreAsignatura = asignatura?.Asignatura1 ?? $"Asignatura #{e.IdAsignatura}",
                    IdMalla = e.IdMalla,
                    IdResultadoPerfil = e.IdResultadoPerfil,
                    CodigoRdaPerfil = rda.Codigo,
                    DescripcionRdaPerfil = rda.Descripcion,
                    NivelAporte = e.NivelAporte
                };
            }).ToList();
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
                    .OrderByDescending(p => p.Version)
                    .FirstOrDefaultAsync();
            }

            if (perfil == null)
            {
                perfil = await _context.DocPerfilesEgreso
                    .AsNoTracking()
                    .Include(p => p.Resultados.OrderBy(r => r.Orden))
                    .Where(p => p.IdCarrera == idCarrera && p.Activo)
                    .OrderByDescending(p => p.Version)
                    .FirstOrDefaultAsync();
            }

            var mallaEfectiva = perfil?.IdMalla ?? idMalla ?? 0;

            var tributacionesMap = new Dictionary<int, string>();
            if (idAsignatura.HasValue && idAsignatura.Value > 0 && mallaEfectiva > 0)
            {
                var tribs = await _context.DocAsignaturasResultadosPerfil
                    .AsNoTracking()
                    .Where(t => t.IdAsignatura == idAsignatura.Value && t.IdMalla == mallaEfectiva)
                    .ToListAsync();

                foreach (var t in tribs)
                {
                    tributacionesMap[t.IdResultadoPerfil] = t.NivelAporte;
                }
            }

            var resultados = (perfil?.Resultados ?? Enumerable.Empty<DocPerfilEgresoResultado>())
                .OrderBy(r => r.Orden)
                .Select(r => new RdaOficialPeaItemDto
                {
                    IdResultadoPerfil = r.IdResultadoPerfil,
                    Codigo = r.Codigo,
                    Descripcion = r.Descripcion,
                    Orden = r.Orden,
                    TributaAsignatura = tributacionesMap.ContainsKey(r.IdResultadoPerfil),
                    NivelAporte = tributacionesMap.TryGetValue(r.IdResultadoPerfil, out var niv) ? niv : null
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

            return await _context.DocAutoridadesCurriculares
                .AsNoTracking()
                .Where(a => a.IdSigafi == idSigafi
                    && a.CargoCurricular == "COORD_CARRERA"
                    && a.EsActivo
                    && a.IdCarrera.HasValue)
                .Select(a => a.IdCarrera!.Value)
                .Distinct()
                .ToListAsync();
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
            Version = perfil.Version,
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
