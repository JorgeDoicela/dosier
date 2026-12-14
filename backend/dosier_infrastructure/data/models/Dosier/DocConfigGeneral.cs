using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using dosier_domain.Common.MultiSystem;

namespace dosier_infrastructure.data.models
{
    [Table("doc_config_general")]
    public class DocConfigGeneral : ISystemScopedEntity
    {
        [Column("id_sistema")]
        public int IdSistema { get; set; } = SistemaIds.Dosier;

        [MaxLength(100)]
        public string Clave { get; set; } = null!;

        [Required]
        public string Valor { get; set; } = null!;

        [MaxLength(255)]
        public string? Descripcion { get; set; }
    }
}
