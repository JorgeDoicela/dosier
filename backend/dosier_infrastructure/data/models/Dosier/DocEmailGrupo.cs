using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using dosier_domain.Common.MultiSystem;

namespace dosier_infrastructure.data.models
{
    public partial class DocEmailGrupo : ISystemScopedEntity
    {
        public int IdGrupo { get; set; }
        public int IdSistema { get; set; } = SistemaIds.Dosier;
        public string Uuid { get; set; } = Guid.NewGuid().ToString();
        public string Nombre { get; set; } = string.Empty;
        public string? Descripcion { get; set; }
        public int? IdCarrera { get; set; }
        public bool SoloElegibles { get; set; } = false;
        public string? MiembrosJson { get; set; } = "[]";
        public bool Activo { get; set; } = true;
        public int? CreadoPor { get; set; }
        public DateTime FechaCreado { get; set; } = DateTime.UtcNow;
        public DateTime FechaActualizado { get; set; } = DateTime.UtcNow;

        public List<int> ObtenerMiembrosUserIds()
        {
            if (string.IsNullOrWhiteSpace(MiembrosJson))
                return new List<int>();

            try
            {
                var parsed = JsonSerializer.Deserialize<List<int>>(MiembrosJson);
                return parsed?
                    .Where(id => id > 0)
                    .Distinct()
                    .ToList() ?? new List<int>();
            }
            catch
            {
                return new List<int>();
            }
        }

        public void EstablecerMiembrosUserIds(IEnumerable<int>? userIds)
        {
            var clean = (userIds ?? Enumerable.Empty<int>())
                .Where(id => id > 0)
                .Distinct()
                .ToList();
            MiembrosJson = JsonSerializer.Serialize(clean);
        }
    }
}
