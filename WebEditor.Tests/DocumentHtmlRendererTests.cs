using WebEditor.Services;

namespace WebEditor.Tests;

public class DocumentHtmlRendererTests
{
    private static string Html(string blocksJson) =>
        DocumentHtmlRenderer.Render($$"""{"version":1,"blocks":[{{blocksJson}}]}""").Html;

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Blank_content_renders_nothing(string? content)
    {
        Assert.Equal(default, DocumentHtmlRenderer.Render(content));
    }

    [Fact]
    public void Invalid_json_is_shown_encoded_in_a_pre_block()
    {
        var preview = DocumentHtmlRenderer.Render("<script>not json");

        Assert.Equal("<pre>&lt;script&gt;not json</pre>", preview.Html);
        Assert.Equal(string.Empty, preview.Style);
    }

    [Fact]
    public void Empty_document_renders_placeholder_with_default_width()
    {
        var preview = DocumentHtmlRenderer.Render("""{"blocks":[]}""");

        Assert.Equal("<p>No content.</p>", preview.Html);
        Assert.Equal("--we-document-content-width:100%;", preview.Style);
    }

    [Theory]
    [InlineData("""{"meta":{"documentWidthPx":640},"blocks":[]}""", "--we-document-content-width:640px;")]
    [InlineData("""{"meta":{"documentWidthPercent":60},"blocks":[]}""", "--we-document-content-width:60%;")]
    [InlineData("""{"meta":{"documentWidthPercent":160},"blocks":[]}""", "--we-document-content-width:100%;")]
    public void Document_width_is_reflected_in_style(string json, string expected)
    {
        Assert.Equal(expected, DocumentHtmlRenderer.Render(json).Style);
    }

    [Fact]
    public void Paragraph_combines_alignment_and_block_box_styles()
    {
        var html = Html("""{"type":"paragraph","align":"center","blockWidth":300,"blockAlign":"right","content":[{"text":"Hi"}]}""");

        Assert.Equal("<p style=\"text-align:center;width:300px;margin-left:auto;margin-right:0;\">Hi</p>", html);
    }

    [Theory]
    [InlineData(2, "h2")]
    [InlineData(9, "h1")]
    [InlineData(null, "h1")]
    public void Heading_level_is_clamped(int? level, string tag)
    {
        var levelJson = level is null ? string.Empty : $"\"level\":{level},";

        Assert.Equal($"<{tag}>T</{tag}>", Html($$"""{"type":"heading",{{levelJson}}"content":[{"text":"T"}]}"""));
    }

    [Fact]
    public void Unknown_block_type_falls_back_to_paragraph()
    {
        Assert.Equal("<p>x</p>", Html("""{"type":"mystery","content":[{"text":"x"}]}"""));
    }

    [Fact]
    public void Blockquote_renders_style_and_encoded_citation()
    {
        var html = Html("""{"type":"blockquote","quoteStyle":"soft","quoteCitation":"<b>Ann</b>","content":[{"text":"q"}]}""");

        Assert.Contains("<blockquote style=\"background-color:#f8fafc;border-left-color:#cbd5e1;\">q", html);
        Assert.Contains("— &lt;b&gt;Ann&lt;/b&gt;</footer>", html);
    }

    [Fact]
    public void Runs_apply_marks_encode_text_and_convert_newlines()
    {
        var html = Html("""{"type":"paragraph","content":[{"text":"a<b>\nc","marks":["bold","italic","underline","unknown"]}]}""");

        Assert.Equal("<p><u><em><strong>a&lt;b&gt;<br />c</strong></em></u></p>", html);
    }

    [Fact]
    public void Link_marks_are_sanitized()
    {
        var safe = Html("""{"type":"paragraph","content":[{"text":"x","marks":[{"type":"link","href":"https://example.com"}]}]}""");
        var unsafeLink = Html("""{"type":"paragraph","content":[{"text":"x","marks":[{"type":"link","href":"javascript:alert(1)"}]}]}""");

        Assert.Contains("<a href=\"https://example.com\" target=\"_blank\" rel=\"noopener noreferrer\">x</a>", safe);
        Assert.Equal("<p>x</p>", unsafeLink);
    }

    [Fact]
    public void List_renders_ordered_and_unordered_items()
    {
        Assert.Equal("<ol><li>a</li><li>b</li></ol>", Html("""{"type":"list","ordered":true,"items":[[{"text":"a"}],[{"text":"b"}]]}"""));
        Assert.Equal("<ul></ul>", Html("""{"type":"list"}"""));
    }

    [Fact]
    public void Table_renders_widths_header_cells_spans_and_sanitized_colors()
    {
        var html = Html("""
            {"type":"table","tableWidth":400,"columnWidths":[100,0],"rowHeights":[30],"cellPadding":4,"cellBorderWidth":2,
             "cellBorderColor":"#00ff00",
             "cellStyles":[[{"backgroundColor":"#ff0000","verticalAlign":"top"},{"backgroundColor":"url(x)"}]],
             "cellMeta":[[{"isHeader":true,"colSpan":2},null]],
             "rows":[[[{"text":"A"}],[{"text":"B"}]]]}
            """);

        Assert.Contains("<table class=\"table table-bordered\" style=\"width:400px;\">", html);
        Assert.Contains("<th colspan=\"2\" style=\"width:100px;height:30px;padding:4px;border-width:2px;border-color:#00ff00;background-color:#ff0000;vertical-align:top;\">A</th>", html);
        Assert.Contains("<td style=\"height:30px;padding:4px;border-width:2px;border-color:#00ff00;\">B</td>", html);
    }

    [Fact]
    public void Table_without_rows_renders_nothing()
    {
        Assert.Equal(string.Empty, Html("""{"type":"table","rows":[]}"""));
    }

    [Fact]
    public void Attachment_uses_storage_proxy_for_attachment_ids()
    {
        var id = Guid.NewGuid();
        var html = Html($$"""{"type":"attachment","attachmentId":"{{id}}","alt":"a\"b","imageWidthPercent":50}""");

        Assert.Equal(
            $"<img style=\"max-width:100%;height:auto;width:50%;display:block;margin-left:auto;margin-right:auto;\" src=\"storage/images/{id:D}\" alt=\"a&quot;b\" />",
            html);
    }

    [Theory]
    [InlineData("""{"type":"attachment","src":"javascript:alert(1)"}""")]
    [InlineData("""{"type":"attachment"}""")]
    public void Attachment_without_a_safe_source_renders_nothing(string block)
    {
        Assert.Equal(string.Empty, Html(block));
    }

    [Fact]
    public void Inline_attachment_is_not_block_aligned()
    {
        var html = Html("""{"type":"attachment","src":"https://example.com/a.png","imageDisplay":"inline","align":"left"}""");

        Assert.Contains("display:inline;", html);
        Assert.DoesNotContain("margin-left", html);
    }

    [Fact]
    public void Code_block_encodes_code_and_adds_line_numbers()
    {
        var html = Html("""{"type":"code","showLineNumbers":true,"codeWidth":500,"content":[{"text":"<a>\n"},{"text":"b"}]}""");

        Assert.Equal(
            "<pre class=\"we-code-block\" style=\"width:500px;\" data-line-numbers=\"true\" data-line-number-text=\"1\n2\"><code>&lt;a&gt;\nb</code></pre>",
            html);
    }

    [Theory]
    [InlineData("a", "1")]
    [InlineData("a\n", "1")]
    [InlineData("a\r\nb\r\nc", "1\n2\n3")]
    [InlineData("", "1")]
    public void Line_number_text_counts_lines(string code, string expected)
    {
        Assert.Equal(expected, DocumentHtmlRenderer.BuildLineNumberText(code));
    }
}
