using System.Text.Json;
using WebEditor.Models;
using WebEditor.Services;

namespace WebEditor.Tests;

public class DocumentMarkTests
{
    [Fact]
    public void Deserializes_string_marks_as_simple_marks()
    {
        var run = JsonSerializer.Deserialize<DocumentRun>("""{"text":"a","marks":["bold","Italic"]}""", DocumentJson.Options)!;

        Assert.Equal(["bold", "Italic"], run.Marks!.Select(mark => mark.Type));
        Assert.All(run.Marks!, mark => Assert.False(mark.IsLink));
    }

    [Fact]
    public void Deserializes_link_object_with_href()
    {
        var run = JsonSerializer.Deserialize<DocumentRun>("""{"text":"a","marks":[{"type":"link","href":"https://example.com"}]}""", DocumentJson.Options)!;

        var mark = Assert.Single(run.Marks!);
        Assert.True(mark.IsLink);
        Assert.Equal("https://example.com", mark.Href);
    }

    [Fact]
    public void Deserializes_object_properties_case_insensitively_and_ignores_extras()
    {
        var run = JsonSerializer.Deserialize<DocumentRun>("""{"text":"a","marks":[{"Type":"LINK","extra":{"a":[1,2]},"HREF":"https://example.com"}]}""", DocumentJson.Options)!;

        var mark = Assert.Single(run.Marks!);
        Assert.True(mark.IsLink);
        Assert.Equal("https://example.com", mark.Href);
    }

    [Fact]
    public void Tolerates_unknown_mark_shapes()
    {
        var run = JsonSerializer.Deserialize<DocumentRun>("""{"text":"a","marks":[1,[2,3],true,{"type":5},{}]}""", DocumentJson.Options)!;

        Assert.Equal(5, run.Marks!.Count);
        Assert.All(run.Marks!, mark => Assert.False(mark.IsLink));
    }

    [Fact]
    public void Serializes_simple_marks_as_strings_and_links_as_objects()
    {
        var run = new DocumentRun
        {
            Text = "a",
            Marks = [new DocumentMark(DocumentMark.Bold), DocumentMark.CreateLink("https://example.com")]
        };

        var json = JsonSerializer.Serialize(run, DocumentJson.Options);

        Assert.Contains("\"marks\":[\"bold\",{\"type\":\"link\",\"href\":\"https://example.com\"}]", json.Replace(" ", string.Empty), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Round_trips_the_documented_contract()
    {
        const string source = """{"text":"Hello","marks":["bold","italic",{"type":"link","href":"https://example.com"}]}""";

        var run = JsonSerializer.Deserialize<DocumentRun>(source, DocumentJson.Options)!;
        var roundTripped = JsonSerializer.Deserialize<DocumentRun>(JsonSerializer.Serialize(run, DocumentJson.Options), DocumentJson.Options)!;

        Assert.Equal(run.Marks, roundTripped.Marks);
    }
}
