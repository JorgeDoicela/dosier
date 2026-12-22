using Dosier.Infrastructure.Common.Documents.Engine;
using iText.Kernel.Pdf;
using Xunit;

namespace dosier_tests.Documents;

public class ITextHtmlPdfRendererTests
{
    [Fact]
    public async Task RenderWithMetadataAsync_SoportaMarcadoresLandscapeGenericos_PortraitLandscapePortrait()
    {
        var renderer = new ITextHtmlPdfRenderer();
        var html = @"
<div class=""doc-container"">
    <div><h2>1. DATOS INFORMATIVOS</h2><p>Sección vertical inicial</p></div>
    <!-- DOSIER_LANDSCAPE_START -->
    <div><h2>4. METODOLOGÍA, CONTENIDOS, RESULTADOS DE APRENDIZAJE</h2><p>Matriz horizontal 19 semanas</p></div>
    <!-- DOSIER_LANDSCAPE_END -->
    <div><h2>5. RECURSOS DIDÁCTICOS</h2><p>Sección vertical final</p></div>
</div>";

        var metadata = new DocumentRenderingMetadata
        {
            TemplateCode = "PLAN_ANALITICO",
            DocumentTitle = "Plan Analítico 2026",
            TraceabilityCode = "TEST-LANDSCAPE",
            IsDraft = true
        };

        var pdfBytes = await renderer.RenderWithMetadataAsync(html, metadata);
        Assert.NotNull(pdfBytes);
        Assert.True(pdfBytes.Length > 0);

        using var ms = new MemoryStream(pdfBytes);
        using var reader = new PdfReader(ms);
        using var pdf = new PdfDocument(reader);

        Assert.Equal(3, pdf.GetNumberOfPages());

        var p1 = pdf.GetPage(1).GetPageSizeWithRotation();
        var p2 = pdf.GetPage(2).GetPageSizeWithRotation();
        var p3 = pdf.GetPage(3).GetPageSizeWithRotation();

        Assert.True(p1.GetWidth() < p1.GetHeight(), $"Página 1 debe ser Portrait (W={p1.GetWidth()}, H={p1.GetHeight()})");
        Assert.True(p2.GetWidth() > p2.GetHeight(), $"Página 2 debe ser Landscape (W={p2.GetWidth()}, H={p2.GetHeight()})");
        Assert.True(p3.GetWidth() < p3.GetHeight(), $"Página 3 debe ser Portrait (W={p3.GetWidth()}, H={p3.GetHeight()})");
    }

    [Fact]
    public async Task RenderWithMetadataAsync_SoportaImagenFondoHorizontalIndependiente()
    {
        // PNG mínimo válido 1x1 píxel transparente
        const string tinyPngBase64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

        var renderer = new ITextHtmlPdfRenderer();
        var html = @"
<div class=""doc-container"">
    <div><p>Página vertical</p></div>
    <!-- DOSIER_LANDSCAPE_START -->
    <div><p>Página horizontal con fondo horizontal dedicado</p></div>
    <!-- DOSIER_LANDSCAPE_END -->
    <div><p>Página vertical de cierre</p></div>
</div>";

        var metadata = new DocumentRenderingMetadata
        {
            TemplateCode = "PLAN_ANALITICO",
            DocumentTitle = "Plan Analítico 2026",
            TraceabilityCode = "TEST-LANDSCAPE-BG",
            IsDraft = false,
            StationaryImageBase64 = tinyPngBase64,
            StationaryLandscapeImageBase64 = tinyPngBase64
        };

        var pdfBytes = await renderer.RenderWithMetadataAsync(html, metadata);
        Assert.NotNull(pdfBytes);
        Assert.True(pdfBytes.Length > 0);

        using var ms = new MemoryStream(pdfBytes);
        using var reader = new PdfReader(ms);
        using var pdf = new PdfDocument(reader);

        Assert.Equal(3, pdf.GetNumberOfPages());
        Assert.True(pdf.GetPage(1).GetPageSizeWithRotation().GetWidth() < pdf.GetPage(1).GetPageSizeWithRotation().GetHeight());
        Assert.True(pdf.GetPage(2).GetPageSizeWithRotation().GetWidth() > pdf.GetPage(2).GetPageSizeWithRotation().GetHeight());
        Assert.True(pdf.GetPage(3).GetPageSizeWithRotation().GetWidth() < pdf.GetPage(3).GetPageSizeWithRotation().GetHeight());
    }
}
