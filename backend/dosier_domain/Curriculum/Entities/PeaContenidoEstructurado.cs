using System.Collections.Generic;
using System.Text.Json;

namespace dosier_domain.Curriculum.Entities
{
    /// <summary>
    /// Agregado embebido en <see cref="DocPea.ContenidoEstructuradoJson"/> que consolida
    /// los 7 bloques estructurales del PEA (unidades, temas, resultados de aprendizaje,
    /// actividades prácticas, bibliografía, prerrequisitos y evaluaciones) en un único
    /// documento JSON atómico dentro de <c>doc_pea</c>.
    /// </summary>
    public class PeaContenidoEstructurado
    {
        private static readonly JsonSerializerOptions SerializerOptions = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true
        };

        public List<DocPeaUnidad> Unidades { get; set; } = new();
        public List<DocPeaResultadoAprendizaje> ResultadosAprendizaje { get; set; } = new();
        public List<DocPeaActividadPractica> ActividadesPracticas { get; set; } = new();
        public List<DocPeaBibliografia> Bibliografias { get; set; } = new();
        public List<DocPeaPrerequisito> Prerrequisitos { get; set; } = new();
        public List<DocPeaEvaluacion> Evaluaciones { get; set; } = new();

        public static PeaContenidoEstructurado DesdeJson(string? json)
        {
            if (string.IsNullOrWhiteSpace(json))
                return new PeaContenidoEstructurado();

            var parsed = JsonSerializer.Deserialize<PeaContenidoEstructurado>(json, SerializerOptions)
                         ?? new PeaContenidoEstructurado();

            parsed.Unidades ??= new List<DocPeaUnidad>();
            foreach (var unidad in parsed.Unidades)
            {
                unidad.Temas ??= new List<DocPeaTema>();
            }

            parsed.ResultadosAprendizaje ??= new List<DocPeaResultadoAprendizaje>();
            parsed.ActividadesPracticas ??= new List<DocPeaActividadPractica>();
            parsed.Bibliografias ??= new List<DocPeaBibliografia>();
            parsed.Prerrequisitos ??= new List<DocPeaPrerequisito>();
            parsed.Evaluaciones ??= new List<DocPeaEvaluacion>();
            return parsed;
        }

        public void NormalizarIdentificadores(int idPea)
        {
            int nextUnidad = 1;
            int nextTema = 1;
            foreach (var unidad in Unidades)
            {
                if (string.IsNullOrWhiteSpace(unidad.Uuid)) unidad.Uuid = System.Guid.NewGuid().ToString();
                if (idPea > 0) unidad.IdPea = idPea;
                if (unidad.IdUnidad <= 0) unidad.IdUnidad = nextUnidad;
                nextUnidad = System.Math.Max(nextUnidad + 1, unidad.IdUnidad + 1);

                unidad.Temas ??= new List<DocPeaTema>();
                foreach (var tema in unidad.Temas)
                {
                    if (string.IsNullOrWhiteSpace(tema.Uuid)) tema.Uuid = System.Guid.NewGuid().ToString();
                    tema.IdUnidad = unidad.IdUnidad;
                    if (tema.IdTema <= 0) tema.IdTema = nextTema;
                    nextTema = System.Math.Max(nextTema + 1, tema.IdTema + 1);
                }
            }

            int nextRda = 1;
            foreach (var rda in ResultadosAprendizaje)
            {
                if (string.IsNullOrWhiteSpace(rda.Uuid)) rda.Uuid = System.Guid.NewGuid().ToString();
                if (idPea > 0) rda.IdPea = idPea;
                if (rda.IdRda <= 0) rda.IdRda = nextRda;
                nextRda = System.Math.Max(nextRda + 1, rda.IdRda + 1);
            }

            int nextPractica = 1;
            foreach (var practica in ActividadesPracticas)
            {
                if (string.IsNullOrWhiteSpace(practica.Uuid)) practica.Uuid = System.Guid.NewGuid().ToString();
                if (idPea > 0) practica.IdPea = idPea;
                if (practica.IdPractica <= 0) practica.IdPractica = nextPractica;
                nextPractica = System.Math.Max(nextPractica + 1, practica.IdPractica + 1);
            }

            int nextBiblio = 1;
            foreach (var biblio in Bibliografias)
            {
                if (string.IsNullOrWhiteSpace(biblio.Uuid)) biblio.Uuid = System.Guid.NewGuid().ToString();
                if (idPea > 0) biblio.IdPea = idPea;
                if (biblio.IdBiblio <= 0) biblio.IdBiblio = nextBiblio;
                nextBiblio = System.Math.Max(nextBiblio + 1, biblio.IdBiblio + 1);
            }

            int nextPrereq = 1;
            foreach (var prereq in Prerrequisitos)
            {
                if (string.IsNullOrWhiteSpace(prereq.Uuid)) prereq.Uuid = System.Guid.NewGuid().ToString();
                if (idPea > 0) prereq.IdPea = idPea;
                if (prereq.IdPrerequisito <= 0) prereq.IdPrerequisito = nextPrereq;
                nextPrereq = System.Math.Max(nextPrereq + 1, prereq.IdPrerequisito + 1);
            }

            int nextEval = 1;
            foreach (var eval in Evaluaciones)
            {
                if (string.IsNullOrWhiteSpace(eval.Uuid)) eval.Uuid = System.Guid.NewGuid().ToString();
                if (idPea > 0) eval.IdPea = idPea;
                if (eval.IdEvaluacion <= 0) eval.IdEvaluacion = nextEval;
                nextEval = System.Math.Max(nextEval + 1, eval.IdEvaluacion + 1);
            }
        }

        public string AJson()
        {
            return JsonSerializer.Serialize(this, SerializerOptions);
        }
    }
}
