using System.Text.Json;
using System.Text.Json.Serialization;

namespace WebEditor.Models;

/// <summary>
/// An inline mark on a <see cref="DocumentRun"/>. Simple marks (bold, italic, underline) serialize as a bare
/// JSON string; a link serializes as <c>{ "type": "link", "href": "..." }</c>.
/// </summary>
[JsonConverter(typeof(DocumentMarkJsonConverter))]
public sealed record DocumentMark(string Type, string? Href = null)
{
    public const string Bold = "bold";
    public const string Italic = "italic";
    public const string Underline = "underline";
    public const string Link = "link";

    public bool IsLink => string.Equals(Type, Link, StringComparison.OrdinalIgnoreCase);

    public static DocumentMark CreateLink(string href) => new(Link, href);
}

public sealed class DocumentMarkJsonConverter : JsonConverter<DocumentMark>
{
    public override DocumentMark Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        switch (reader.TokenType)
        {
            case JsonTokenType.String:
                return new DocumentMark(reader.GetString() ?? string.Empty);

            case JsonTokenType.StartObject:
                return ReadObject(ref reader);

            default:
                // Unknown shapes (number, array, bool) are tolerated and rendered as a no-op mark.
                reader.Skip();
                return new DocumentMark(string.Empty);
        }
    }

    public override void Write(Utf8JsonWriter writer, DocumentMark value, JsonSerializerOptions options)
    {
        if (!value.IsLink)
        {
            writer.WriteStringValue(value.Type);
            return;
        }

        writer.WriteStartObject();
        writer.WriteString("type", value.Type);

        if (value.Href is not null)
        {
            writer.WriteString("href", value.Href);
        }

        writer.WriteEndObject();
    }

    private static DocumentMark ReadObject(ref Utf8JsonReader reader)
    {
        var type = string.Empty;
        string? href = null;

        while (reader.Read() && reader.TokenType != JsonTokenType.EndObject)
        {
            var propertyName = reader.GetString();
            reader.Read();

            if (reader.TokenType == JsonTokenType.String && string.Equals(propertyName, "type", StringComparison.OrdinalIgnoreCase))
            {
                type = reader.GetString() ?? string.Empty;
            }
            else if (reader.TokenType == JsonTokenType.String && string.Equals(propertyName, "href", StringComparison.OrdinalIgnoreCase))
            {
                href = reader.GetString();
            }
            else
            {
                reader.Skip();
            }
        }

        return new DocumentMark(type, href);
    }
}
