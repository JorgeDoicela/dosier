using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Dosier.Application.Common.Documents;
using Dosier.Infrastructure.Common.Storage;
using dosier_application.Academico;
using dosier_application.Curriculum.Interfaces;
using dosier_infrastructure.data.models;
using iText.Html2pdf;
using iText.Kernel.Pdf;
using iText.Kernel.Utils;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace dosier_infrastructure.Curriculum
{
    public class DossierExportService : IDossierExportService
    {
        private readonly DosierContext _context;
        private readonly IDocumentInstanceService _instanceService;
        private readonly IDocumentDataOrchestrator _orchestrator;
        private readonly IDocumentEngine _documentEngine;
        private readonly IFileStorageService _storage;
        private readonly IPeriodoInstitucionalResolver? _periodoResolver;
        private readonly ILogger<DossierExportService> _logger;

        public DossierExportService(
            DosierContext context,
            IDocumentInstanceService instanceService,
            IDocumentDataOrchestrator orchestrator,
            IDocumentEngine documentEngine,
            IFileStorageService storage,
            ILogger<DossierExportService> logger,
            IPeriodoInstitucionalResolver? periodoResolver = null)
        {
            _context = context;
            _instanceService = instanceService;
            _orchestrator = orchestrator;
            _documentEngine = documentEngine;
            _storage = storage;
            _logger = logger;
            _periodoResolver = periodoResolver;
        }

        public async Task<DossierPdfResult> CompilarDossierPeriodoAsync(
            string? idPeriodo,
            int? idCarrera,
            string usuarioEmisor,
            CancellationToken cancellationToken = default)
        {
            var targetPeriodo = idPeriodo?.Trim();
            if (string.IsNullOrWhiteSpace(targetPeriodo))
            {
                targetPeriodo = _periodoResolver != null
                    ? await _periodoResolver.GetIdPeriodoActivoAsync(cancellationToken)
                    : await _context.Periodos
                        .AsNoTracking()
                        .Where(p => p.EsConduccion == 0 || p.EsConduccion == null)
                        .OrderByDescending(p => p.Periodoactivoinstituto == 1)
                        .ThenByDescending(p => p.FechaInicial)
                        .Select(p => p.IdPeriodo)
                        .FirstOrDefaultAsync(cancellationToken) ?? string.Empty;
            }

            if (string.IsNullOrWhiteSpace(targetPeriodo))
                throw new ArgumentException("Debe especificar un período académico válido para compilar el dossier.");

            var periodoDb = await _context.Periodos
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.IdPeriodo == targetPeriodo, cancellationToken);

            var nombrePeriodo = !string.IsNullOrWhiteSpace(periodoDb?.Detalle)
                ? periodoDb.Detalle.Trim()
                : targetPeriodo;

            var queryPeas = _context.DocPeas
                .AsNoTracking()
                .Where(p => p.Activo &&
                            p.IdPeriodo == targetPeriodo &&
                            (p.Estado == "Aprobado" || p.Estado == "Publicado"));

            if (idCarrera.HasValue && idCarrera.Value > 0)
            {
                queryPeas = queryPeas.Where(p => p.IdCarrera == idCarrera.Value);
            }

            var peasAprobados = await queryPeas
                .OrderBy(p => p.IdCarrera)
                .ThenBy(p => p.IdAsignatura)
                .ThenBy(p => p.IdPea)
                .ToListAsync(cancellationToken);

            if (!peasAprobados.Any())
            {
                throw new KeyNotFoundException(
                    $"No existen PEAs aprobados o legalizados en el período {nombrePeriodo} para compilar el dossier institucional.");
            }

            var idsCarreras = peasAprobados.Select(p => p.IdCarrera).Distinct().ToList();
            var idsAsignaturas = peasAprobados.Select(p => p.IdAsignatura).Distinct().ToList();
            var idsDocentes = peasAprobados
                .Select(p => p.IdDocenteElaborador?.Trim())
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            var carrerasMap = await _context.Carreras
                .AsNoTracking()
                .Where(c => idsCarreras.Contains(c.IdCarrera))
                .ToDictionaryAsync(c => c.IdCarrera, c => c.Carrera1 ?? $"Carrera #{c.IdCarrera}", cancellationToken);

            var asignaturasMap = await _context.Asignaturas
                .AsNoTracking()
                .Where(a => idsAsignaturas.Contains(a.IdAsignatura))
                .ToDictionaryAsync(
                    a => a.IdAsignatura,
                    a => (Nombre: a.Asignatura1 ?? $"Asignatura #{a.IdAsignatura}", Codigo: a.Codigo ?? "—"),
                    cancellationToken);

            var profesoresRaw = idsDocentes.Any()
                ? await _context.Profesores
                    .AsNoTracking()
                    .Where(pr => idsDocentes.Contains(pr.IdProfesor))
                    .Select(pr => new
                    {
                        pr.IdProfesor,
                        pr.PrimerNombre,
                        pr.SegundoNombre,
                        pr.PrimerApellido,
                        pr.SegundoApellido,
                        pr.Nombres,
                        pr.Apellidos
                    })
                    .ToListAsync(cancellationToken)
                : new();

            var docentesMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var pr in profesoresRaw)
            {
                var partes = string.Join(" ", new[] { pr.PrimerNombre, pr.SegundoNombre, pr.PrimerApellido, pr.SegundoApellido }
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s!.Trim()));
                var nombre = !string.IsNullOrWhiteSpace(partes)
                    ? partes
                    : $"{pr.Nombres?.Trim()} {pr.Apellidos?.Trim()}".Trim();
                if (!string.IsNullOrWhiteSpace(nombre))
                    docentesMap[pr.IdProfesor.Trim()] = nombre;
            }

            var filasIndice = new List<DossierIndexRow>();
            var pdfsAnexos = new List<byte[]>();

            foreach (var pea in peasAprobados)
            {
                var carreraNombre = carrerasMap.TryGetValue(pea.IdCarrera, out var cn) ? cn : $"Carrera #{pea.IdCarrera}";
                var asigInfo = asignaturasMap.TryGetValue(pea.IdAsignatura, out var ai)
                    ? ai
                    : (Nombre: $"Asignatura #{pea.IdAsignatura}", Codigo: "—");
                var docenteNombre = !string.IsNullOrWhiteSpace(pea.IdDocenteElaborador) &&
                                    docentesMap.TryGetValue(pea.IdDocenteElaborador.Trim(), out var dn)
                    ? dn
                    : (pea.IdDocenteElaborador ?? "No registrado");

                var pdfBytes = await ResolverPdfPeaAsync(pea.Uuid, usuarioEmisor, cancellationToken);
                if (pdfBytes != null && pdfBytes.Length > 0)
                {
                    pdfsAnexos.Add(pdfBytes);
                }

                filasIndice.Add(new DossierIndexRow(
                    Carrera: carreraNombre,
                    Codigo: asigInfo.Codigo,
                    Asignatura: asigInfo.Nombre,
                    Docente: docenteNombre,
                    Estado: pea.Estado,
                    FechaAprobacion: pea.FechaAprobado.HasValue
                        ? pea.FechaAprobado.Value.AddHours(-5).ToString("yyyy-MM-dd HH:mm")
                        : pea.FechaModificacion.AddHours(-5).ToString("yyyy-MM-dd HH:mm"),
                    IncluidoPdf: pdfBytes != null && pdfBytes.Length > 0));
            }

            var carreraFiltroNombre = idCarrera.HasValue && carrerasMap.TryGetValue(idCarrera.Value, out var cf)
                ? cf
                : null;

            var portadaHtml = ConstruirPortadaIndiceHtml(
                targetPeriodo,
                nombrePeriodo,
                carreraFiltroNombre,
                usuarioEmisor,
                filasIndice);

            byte[] portadaPdfBytes;
            using (var coverStream = new MemoryStream())
            {
                HtmlConverter.ConvertToPdf(portadaHtml, coverStream);
                portadaPdfBytes = coverStream.ToArray();
            }

            byte[] finalBytes;
            using (var outputStream = new MemoryStream())
            {
                using (var writer = new PdfWriter(outputStream))
                using (var mergedDoc = new PdfDocument(writer))
                {
                    var merger = new PdfMerger(mergedDoc);

                    MergePdfBytes(merger, portadaPdfBytes);

                    foreach (var pdf in pdfsAnexos)
                    {
                        try
                        {
                            MergePdfBytes(merger, pdf);
                        }
                        catch (Exception ex)
                        {
                            _logger.LogWarning(ex, "Se omitió un PDF anexo corrupto o ilegible al compilar el dossier del período {Periodo}.", targetPeriodo);
                        }
                    }
                }

                finalBytes = outputStream.ToArray();
            }

            var safePeriodo = SanitizarSegmentoArchivo(targetPeriodo);
            var fileName = !string.IsNullOrWhiteSpace(carreraFiltroNombre)
                ? $"DOSSIER_PEA_{safePeriodo}_{SanitizarSegmentoArchivo(carreraFiltroNombre)}.pdf"
                : $"DOSSIER_INSTITUCIONAL_PEA_{safePeriodo}.pdf";

            return new DossierPdfResult(
                PdfBytes: finalBytes,
                FileName: fileName,
                TotalDocumentos: peasAprobados.Count,
                IdPeriodo: targetPeriodo,
                NombrePeriodo: nombrePeriodo);
        }

        private async Task<byte[]?> ResolverPdfPeaAsync(
            string peaUuid,
            string usuarioEmisor,
            CancellationToken cancellationToken)
        {
            try
            {
                var instancias = await _instanceService.GetByEntityAsync(peaUuid, cancellationToken);
                var instancia = instancias
                    .OrderByDescending(i => string.Equals(i.TemplateCode, "PEA_OFICIAL", StringComparison.OrdinalIgnoreCase))
                    .ThenByDescending(i => i.UpdatedAt)
                    .FirstOrDefault();

                if (instancia == null)
                    return null;

                if (!string.IsNullOrWhiteSpace(instancia.FinalPdfPath) && _storage.FileExists(instancia.FinalPdfPath))
                {
                    return await _storage.GetFileAsync(instancia.FinalPdfPath);
                }

                var req = await _orchestrator.PrepareRequestAsync(
                    instancia.Uuid,
                    usuarioEmisor,
                    forceDraftMode: false,
                    ct: cancellationToken);
                var generated = await _documentEngine.GenerateAsync(req, cancellationToken);
                return generated.PdfBytes;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo adjuntar el PDF del PEA {PeaUuid} al dossier institucional.", peaUuid);
                return null;
            }
        }

        private static void MergePdfBytes(PdfMerger merger, byte[] pdfBytes)
        {
            using var sourceStream = new MemoryStream(pdfBytes);
            using var reader = new PdfReader(sourceStream);
            using var sourceDoc = new PdfDocument(reader);
            merger.Merge(sourceDoc, 1, sourceDoc.GetNumberOfPages());
        }

        private static string SanitizarSegmentoArchivo(string value)
        {
            var clean = Regex.Replace(value.Trim().ToUpperInvariant(), @"[^A-Z0-9_\-]+", "_");
            clean = Regex.Replace(clean, @"_+", "_").Trim('_');
            return string.IsNullOrWhiteSpace(clean) ? "PERIODO" : clean.Substring(0, Math.Min(clean.Length, 40));
        }

        private static string ConstruirPortadaIndiceHtml(
            string idPeriodo,
            string nombrePeriodo,
            string? carreraFiltro,
            string usuarioEmisor,
            List<DossierIndexRow> filas)
        {
            var fechaEcuador = DateTime.UtcNow.AddHours(-5).ToString("yyyy-MM-dd HH:mm") + " (UTC-5)";
            var sb = new StringBuilder();
            sb.AppendLine("<!DOCTYPE html><html lang='es'><head><meta charset='UTF-8'/><style>");
            sb.AppendLine("@page { size: A4; margin: 22mm 16mm; }");
            sb.AppendLine("body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; font-size: 10px; line-height: 1.45; }");
            sb.AppendLine(".header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; }");
            sb.AppendLine(".inst { font-size: 11px; font-weight: bold; letter-spacing: 0.5px; text-transform: uppercase; color: #334155; }");
            sb.AppendLine(".title { font-size: 16px; font-weight: bold; margin: 6px 0 4px 0; color: #0f172a; }");
            sb.AppendLine(".subtitle { font-size: 10px; color: #475569; }");
            sb.AppendLine(".meta { width: 100%; border-collapse: collapse; margin: 12px 0 18px 0; }");
            sb.AppendLine(".meta td { padding: 5px 8px; border: 1px solid #cbd5e1; font-size: 9.5px; }");
            sb.AppendLine(".meta td.lbl { background: #f8fafc; font-weight: bold; width: 22%; color: #334155; }");
            sb.AppendLine("h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; margin: 16px 0 8px 0; color: #0f172a; }");
            sb.AppendLine("table.idx { width: 100%; border-collapse: collapse; }");
            sb.AppendLine("table.idx th { background: #0f172a; color: #ffffff; text-align: left; padding: 6px; font-size: 8.5px; text-transform: uppercase; }");
            sb.AppendLine("table.idx td { border: 1px solid #cbd5e1; padding: 5px 6px; font-size: 8.5px; vertical-align: top; }");
            sb.AppendLine("table.idx tr:nth-child(even) td { background: #f8fafc; }");
            sb.AppendLine(".num { text-align: center; width: 26px; font-weight: bold; }");
            sb.AppendLine(".footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 8.5px; color: #64748b; }");
            sb.AppendLine("</style></head><body>");

            sb.AppendLine("<div class='header'>");
            sb.AppendLine("<div class='inst'>Instituto Superior Tecnologico Pedro Traversari — ISTPET</div>");
            sb.AppendLine("<div class='title'>Dossier Institucional de Programas de Estudio de Asignatura (PEA)</div>");
            sb.AppendLine("<div class='subtitle'>Compilado oficial de instrumentos microcurriculares legalizados por Vicerrectorado Academico</div>");
            sb.AppendLine("</div>");

            sb.AppendLine("<table class='meta'>");
            sb.AppendLine($"<tr><td class='lbl'>Periodo Academico</td><td>{WebUtility.HtmlEncode(nombrePeriodo)} ({WebUtility.HtmlEncode(idPeriodo)})</td><td class='lbl'>Total PEAs Legalizados</td><td>{filas.Count}</td></tr>");
            sb.AppendLine($"<tr><td class='lbl'>Alcance</td><td>{WebUtility.HtmlEncode(carreraFiltro ?? "Todas las carreras institucionales")}</td><td class='lbl'>Fecha de Emision</td><td>{WebUtility.HtmlEncode(fechaEcuador)}</td></tr>");
            sb.AppendLine($"<tr><td class='lbl'>Emitido por</td><td colspan='3'>{WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(usuarioEmisor) ? "Vicerrectorado Academico" : usuarioEmisor)}</td></tr>");
            sb.AppendLine("</table>");

            sb.AppendLine("<h2>Indice de Instrumentos Curriculares</h2>");
            sb.AppendLine("<table class='idx'><thead><tr>");
            sb.AppendLine("<th class='num'>#</th><th>Carrera</th><th>Codigo</th><th>Asignatura</th><th>Docente Elaborador</th><th>Estado</th><th>Fecha Aprobacion</th>");
            sb.AppendLine("</tr></thead><tbody>");

            for (int i = 0; i < filas.Count; i++)
            {
                var f = filas[i];
                sb.AppendLine("<tr>");
                sb.AppendLine($"<td class='num'>{i + 1}</td>");
                sb.AppendLine($"<td>{WebUtility.HtmlEncode(f.Carrera)}</td>");
                sb.AppendLine($"<td>{WebUtility.HtmlEncode(f.Codigo)}</td>");
                sb.AppendLine($"<td>{WebUtility.HtmlEncode(f.Asignatura)}</td>");
                sb.AppendLine($"<td>{WebUtility.HtmlEncode(f.Docente)}</td>");
                sb.AppendLine($"<td>{WebUtility.HtmlEncode(f.Estado)}</td>");
                sb.AppendLine($"<td>{WebUtility.HtmlEncode(f.FechaAprobacion)}</td>");
                sb.AppendLine("</tr>");
            }

            sb.AppendLine("</tbody></table>");
            sb.AppendLine("<div class='footer'>Documento generado automaticamente por el sistema DOSIER (ISTPET). A continuacion se anexan los instrumentos PEA aprobados en el orden listado.</div>");
            sb.AppendLine("</body></html>");
            return sb.ToString();
        }

        private sealed record DossierIndexRow(
            string Carrera,
            string Codigo,
            string Asignatura,
            string Docente,
            string Estado,
            string FechaAprobacion,
            bool IncluidoPdf);
    }
}
