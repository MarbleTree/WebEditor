using System.Text.Json;
using WebEditor.Models;

namespace WebEditor.Services;

/// <summary>Shared JSON settings and helpers for stored document content.</summary>
public static class DocumentJson
{
    public static JsonSerializerOptions Options { get; } = new() { PropertyNameCaseInsensitive = true };

    private static readonly JsonSerializerOptions IndentedOptions = new() { WriteIndented = true };

    /// <exception cref="JsonException">The content is not a valid document.</exception>
    public static DocumentModel? Deserialize(string json) =>
        JsonSerializer.Deserialize<DocumentModel>(json, Options);

    /// <summary>Indents valid JSON; returns the input unchanged when it is not valid JSON.</summary>
    public static string PrettyPrint(string? content)
    {
        if (string.IsNullOrWhiteSpace(content))
        {
            return string.Empty;
        }

        try
        {
            using var document = JsonDocument.Parse(content);
            return JsonSerializer.Serialize(document.RootElement, IndentedOptions);
        }
        catch (JsonException)
        {
            return content;
        }
    }
}
