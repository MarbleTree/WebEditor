using System.Net;
using System.Text;
using System.Text.Json;
using WebEditor.Models;

namespace WebEditor.Services;

/// <summary>The sanitized HTML and the CSS custom properties for a rendered document.</summary>
public readonly record struct DocumentPreview(string Html, string Style);

/// <summary>
/// Renders stored <see cref="DocumentModel"/> JSON to HTML for read-only preview.
/// All user-controlled values are encoded or sanitized through <see cref="HtmlSafety"/>.
/// </summary>
public static class DocumentHtmlRenderer
{
    private const string DefaultContentWidthStyle = "--we-document-content-width:100%;";

    public static DocumentPreview Render(string? content)
    {
        if (string.IsNullOrWhiteSpace(content))
        {
            return default;
        }

        try
        {
            var model = DocumentJson.Deserialize(content);
            var previewStyle = BuildDocumentPreviewStyle(model?.Meta);

            if (model?.Blocks is null || model.Blocks.Count == 0)
            {
                return new DocumentPreview("<p>No content.</p>", previewStyle);
            }

            var builder = new StringBuilder();

            foreach (var block in model.Blocks)
            {
                builder.Append(RenderBlock(block));
            }

            return new DocumentPreview(builder.ToString(), previewStyle);
        }
        catch (JsonException)
        {
            return new DocumentPreview($"<pre>{WebUtility.HtmlEncode(content)}</pre>", string.Empty);
        }
    }

    private static string BuildDocumentPreviewStyle(DocumentMeta? meta)
    {
        if (meta?.DocumentWidthPx is > 0)
        {
            return $"--we-document-content-width:{meta.DocumentWidthPx.Value}px;";
        }

        if (meta?.DocumentWidthPercent is > 0 and <= 100)
        {
            return $"--we-document-content-width:{meta.DocumentWidthPercent.Value}%;";
        }

        return DefaultContentWidthStyle;
    }

    private static string RenderBlock(DocumentBlock block)
    {
        var blockType = block.Type?.ToLowerInvariant();

        return blockType switch
        {
            "heading" => RenderHeading(block),
            "blockquote" => RenderBlockquote(block),
            "code" => RenderCodeBlock(block),
            "list" => RenderList(block),
            "table" => RenderTable(block),
            "attachment" => RenderAttachment(block),
            _ => RenderParagraph(block)
        };
    }

    private static string RenderParagraph(DocumentBlock block) =>
        $"<p{StyleAttribute(AlignmentStyles(block.Align), BlockBoxStyles(block))}>{RenderRuns(block.Content)}</p>";

    private static string RenderHeading(DocumentBlock block)
    {
        var level = block.Level is >= 1 and <= 6 ? block.Level.Value : 1;
        return $"<h{level}{StyleAttribute(AlignmentStyles(block.Align), BlockBoxStyles(block))}>{RenderRuns(block.Content)}</h{level}>";
    }

    private static string RenderBlockquote(DocumentBlock block)
    {
        var style = StyleAttribute(AlignmentStyles(block.Align), BlockBoxStyles(block), QuoteStyles(block));
        var citation = block.QuoteCitation?.Trim();

        if (!string.IsNullOrWhiteSpace(citation))
        {
            var encodedCitation = WebUtility.HtmlEncode(citation);
            return $"<blockquote{style}>{RenderRuns(block.Content)}<footer style=\"margin-top:8px;font-size:0.9em;color:#6b7280;\">— {encodedCitation}</footer></blockquote>";
        }

        return $"<blockquote{style}>{RenderRuns(block.Content)}</blockquote>";
    }

    private static string RenderList(DocumentBlock block)
    {
        var tag = block.Ordered == true ? "ol" : "ul";
        var builder = new StringBuilder($"<{tag}{StyleAttribute(AlignmentStyles(block.Align))}>");

        foreach (var item in block.Items ?? [])
        {
            builder.Append($"<li>{RenderRuns(item)}</li>");
        }

        builder.Append($"</{tag}>");

        return builder.ToString();
    }

    private static string RenderTable(DocumentBlock block)
    {
        var rows = block.Rows ?? [];

        if (rows.Count == 0)
        {
            return string.Empty;
        }

        var tableStyles = new List<string>(AlignmentStyles(block.Align));

        if (block.TableWidth is > 0)
        {
            tableStyles.Add($"width:{block.TableWidth.Value}px");
        }

        var builder = new StringBuilder($"<table class=\"table table-bordered\"{StyleAttribute(tableStyles)}><tbody>");

        for (var rowIndex = 0; rowIndex < rows.Count; rowIndex += 1)
        {
            var row = rows[rowIndex];
            builder.Append("<tr>");

            for (var columnIndex = 0; columnIndex < row.Count; columnIndex += 1)
            {
                var cellMeta = ItemAt(block.CellMeta, rowIndex, columnIndex);
                var colSpan = cellMeta?.ColSpan is > 1 ? $" colspan=\"{cellMeta.ColSpan.Value}\"" : string.Empty;
                var rowSpan = cellMeta?.RowSpan is > 1 ? $" rowspan=\"{cellMeta.RowSpan.Value}\"" : string.Empty;
                var cellTag = cellMeta?.IsHeader == true ? "th" : "td";
                var cellStyle = StyleAttribute(CellStyles(block, rowIndex, columnIndex));

                builder.Append($"<{cellTag}{colSpan}{rowSpan}{cellStyle}>{RenderRuns(row[columnIndex])}</{cellTag}>");
            }

            builder.Append("</tr>");
        }

        builder.Append("</tbody></table>");

        return builder.ToString();
    }

    private static List<string> CellStyles(DocumentBlock block, int rowIndex, int columnIndex)
    {
        var styles = new List<string>();

        if (block.ColumnWidths is not null
            && columnIndex < block.ColumnWidths.Count
            && block.ColumnWidths[columnIndex] > 0)
        {
            styles.Add($"width:{block.ColumnWidths[columnIndex]}px");
        }

        if (block.RowHeights is not null
            && rowIndex < block.RowHeights.Count
            && block.RowHeights[rowIndex] > 0)
        {
            styles.Add($"height:{block.RowHeights[rowIndex]}px");
        }

        if (block.CellPadding is > 0)
        {
            styles.Add($"padding:{block.CellPadding.Value}px");
        }

        if (block.CellBorderWidth is > 0)
        {
            styles.Add($"border-width:{block.CellBorderWidth.Value}px");
        }

        if (HtmlSafety.SanitizeCssColor(block.CellBorderColor) is { } borderColor)
        {
            styles.Add($"border-color:{borderColor}");
        }

        var cellStyle = ItemAt(block.CellStyles, rowIndex, columnIndex);

        if (HtmlSafety.SanitizeCssColor(cellStyle?.BackgroundColor) is { } backgroundColor)
        {
            styles.Add($"background-color:{backgroundColor}");
        }

        var verticalAlign = cellStyle?.VerticalAlign?.Trim().ToLowerInvariant();

        if (verticalAlign is "top" or "middle" or "bottom")
        {
            styles.Add($"vertical-align:{verticalAlign}");
        }

        return styles;
    }

    private static T? ItemAt<T>(List<List<T?>>? grid, int rowIndex, int columnIndex)
        where T : class
    {
        if (grid is null || rowIndex >= grid.Count || grid[rowIndex] is not { } row || columnIndex >= row.Count)
        {
            return null;
        }

        return row[columnIndex];
    }

    private static string RenderAttachment(DocumentBlock block)
    {
        var imageSource = Guid.TryParse(block.AttachmentId, out var attachmentId) && attachmentId != Guid.Empty
            ? $"storage/images/{attachmentId:D}"
            : HtmlSafety.SanitizeImageUrl(block.Src);

        if (string.IsNullOrWhiteSpace(imageSource))
        {
            return string.Empty;
        }

        var src = WebUtility.HtmlEncode(imageSource);
        var alt = WebUtility.HtmlEncode(block.Alt ?? string.Empty);
        var styles = new List<string>
        {
            "max-width:100%",
            "height:auto"
        };

        if (block.ImageWidthPercent is > 0 and <= 100)
        {
            styles.Add($"width:{block.ImageWidthPercent.Value}%");
        }

        if (string.Equals(block.ImageDisplay?.Trim(), "inline", StringComparison.OrdinalIgnoreCase))
        {
            styles.Add("display:inline");
        }
        else
        {
            styles.Add("display:block");

            // Images default to centered; only explicit left/right alignment changes that.
            var align = block.Align?.Trim().ToLowerInvariant();
            styles.AddRange(BoxAlignmentStyles(align is "left" or "right" ? align : "center"));
        }

        return $"<img{StyleAttribute(styles)} src=\"{src}\" alt=\"{alt}\" />";
    }

    private static string RenderCodeBlock(DocumentBlock block)
    {
        var codeBuilder = new StringBuilder();

        foreach (var run in block.Content ?? [])
        {
            codeBuilder.Append(run.Text);
        }

        var codeText = codeBuilder.ToString();
        var showLineNumbers = block.ShowLineNumbers == true;
        var lineNumberText = showLineNumbers ? BuildLineNumberText(codeText) : string.Empty;

        var styles = new List<string>(AlignmentStyles(block.Align));
        styles.AddRange(BoxAlignmentStyles(block.BlockAlign));

        if (block.CodeWidth is > 0)
        {
            styles.Add($"width:{block.CodeWidth.Value}px");
        }

        if (block.CodeHeight is > 0)
        {
            styles.Add($"min-height:{block.CodeHeight.Value}px");
        }

        var lineNumbersAttribute = showLineNumbers ? " data-line-numbers=\"true\"" : " data-line-numbers=\"false\"";
        var lineNumberTextAttribute = lineNumberText.Length > 0
            ? $" data-line-number-text=\"{WebUtility.HtmlEncode(lineNumberText)}\""
            : string.Empty;

        return $"<pre class=\"we-code-block\"{StyleAttribute(styles)}{lineNumbersAttribute}{lineNumberTextAttribute}><code>{WebUtility.HtmlEncode(codeText)}</code></pre>";
    }

    public static string BuildLineNumberText(string codeText)
    {
        var normalized = codeText.Replace("\r\n", "\n", StringComparison.Ordinal)
            .Replace("\r", "\n", StringComparison.Ordinal);

        if (normalized.EndsWith('\n'))
        {
            normalized = normalized[..^1];
        }

        var lineCount = Math.Max(1, normalized.Split('\n').Length);
        var builder = new StringBuilder();

        for (var line = 1; line <= lineCount; line += 1)
        {
            if (line > 1)
            {
                builder.Append('\n');
            }

            builder.Append(line);
        }

        return builder.ToString();
    }

    private static string RenderRuns(List<DocumentRun>? runs)
    {
        if (runs is null || runs.Count == 0)
        {
            return string.Empty;
        }

        var builder = new StringBuilder();

        foreach (var run in runs)
        {
            var rendered = WebUtility.HtmlEncode(run.Text).Replace("\n", "<br />", StringComparison.Ordinal);

            foreach (var mark in run.Marks ?? [])
            {
                rendered = ApplyMark(rendered, mark);
            }

            builder.Append(rendered);
        }

        return builder.ToString();
    }

    private static string ApplyMark(string content, DocumentMark? mark)
    {
        if (mark is null)
        {
            return content;
        }

        if (mark.IsLink)
        {
            return HtmlSafety.SanitizeLinkUrl(mark.Href) is { } safeHref
                ? $"<a href=\"{WebUtility.HtmlEncode(safeHref)}\" target=\"_blank\" rel=\"noopener noreferrer\">{content}</a>"
                : content;
        }

        return mark.Type.ToLowerInvariant() switch
        {
            DocumentMark.Bold => $"<strong>{content}</strong>",
            DocumentMark.Italic => $"<em>{content}</em>",
            DocumentMark.Underline => $"<u>{content}</u>",
            _ => content
        };
    }

    private static List<string> AlignmentStyles(string? align)
    {
        var normalized = align?.Trim().ToLowerInvariant();

        return normalized is "left" or "center" or "right" or "justify"
            ? [$"text-align:{normalized}"]
            : [];
    }

    private static List<string> BlockBoxStyles(DocumentBlock block)
    {
        var styles = new List<string>();

        if (block.BlockWidth is > 0)
        {
            styles.Add($"width:{block.BlockWidth.Value}px");
        }

        styles.AddRange(BoxAlignmentStyles(block.BlockAlign));

        return styles;
    }

    private static List<string> BoxAlignmentStyles(string? blockAlign) =>
        blockAlign?.Trim().ToLowerInvariant() switch
        {
            "center" => ["margin-left:auto", "margin-right:auto"],
            "right" => ["margin-left:auto", "margin-right:0"],
            "left" => ["margin-left:0", "margin-right:auto"],
            _ => []
        };

    private static List<string> QuoteStyles(DocumentBlock block) =>
        block.QuoteStyle?.Trim().ToLowerInvariant() switch
        {
            "soft" => ["background-color:#f8fafc", "border-left-color:#cbd5e1"],
            "accent" => ["background-color:#eff6ff", "border-left-color:#60a5fa", "color:#1e3a8a"],
            _ => []
        };

    /// <summary>Joins style declarations into a single <c>style</c> attribute, or an empty string when there are none.</summary>
    private static string StyleAttribute(params IEnumerable<string>[] groups)
    {
        var declarations = groups.SelectMany(group => group).ToList();

        return declarations.Count > 0
            ? $" style=\"{string.Join(';', declarations)};\""
            : string.Empty;
    }
}
