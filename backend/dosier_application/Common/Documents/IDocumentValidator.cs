using Dosier.Domain.Common.Documents;

namespace Dosier.Application.Common.Documents;

/// <summary>
/// Estrategia de validación normativa por tipo de documento (TemplateCode).
/// Permite registrar validadores específicos (ej. PeaCacesValidator, SilaboValidator, GuiaApeValidator)
/// sin acoplar el motor de workflow a ninguna plantilla concreta.
/// </summary>
public interface IDocumentValidator
{
    string TemplateCode { get; }
    Task<DocumentValidationResult> ValidateAsync(DocumentInstance instance, CancellationToken cancellationToken = default);
}
