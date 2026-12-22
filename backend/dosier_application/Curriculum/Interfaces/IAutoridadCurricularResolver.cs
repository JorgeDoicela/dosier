using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using dosier_domain.Curriculum.Entities;

namespace dosier_application.Curriculum.Interfaces
{
    /// <summary>
    /// Fuente única de verdad (SSOT) para resolver autoridades curriculares vigentes
    /// por período académico con respaldo controlado hacia designaciones base o período activo.
    /// </summary>
    public interface IAutoridadCurricularResolver
    {
        Task<List<DocAutoridadCurricular>> GetAutoridadesVigentesAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default);

        Task<DocAutoridadCurricular?> GetRectorAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default);

        Task<DocAutoridadCurricular?> GetVicerrectorAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default);

        Task<DocAutoridadCurricular?> GetCoordinadorAcademicoAsync(
            string? idPeriodo = null,
            CancellationToken cancellationToken = default);

        Task<DocAutoridadCurricular?> GetCoordinadorCarreraAsync(
            int idCarrera,
            string? idPeriodo = null,
            CancellationToken cancellationToken = default);

        Task<List<int>> GetCarrerasCoordinadasAsync(
            string idSigafi,
            string? idPeriodo = null,
            CancellationToken cancellationToken = default);

        Task<bool> EsAutoridadActivaAsync(
            string idSigafi,
            string? idPeriodo = null,
            params string[] cargos);
    }
}
