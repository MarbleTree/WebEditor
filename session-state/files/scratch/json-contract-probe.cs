// WE-M0 evidence probe: v1 JSON stack behaviour vs r0.4 section 15.4 requirements.
using System.Text.Json;
using System.Text.Json.Serialization;

const string dup = """
{ "schema": "we-content", "version": "1", "brandNew": "yes", "id": "b1", "id": "b2" }
""";

const string badUnicode = """
{ "schema": "we-content", "text": "unpaired surrogate: \ud800 end" }
""";

const string unknown = """
{ "schema": "we-content", "version": "1", "brandNew": { "nested": [1, 2, 3] }, "blocks": [] }
""";

try
{
    using var doc = JsonDocument.Parse(dup);
    Console.WriteLine($"dup-keys: ACCEPTED -> {doc.RootElement.ToString()}");
}
catch (JsonException e)
{
    Console.WriteLine($"dup-keys: REJECTED -> {e.GetType().Name}: {e.Message}");
}

try
{
    using var doc = JsonDocument.Parse(badUnicode);
    var s = doc.RootElement.ToString();
    Console.WriteLine($"unpaired-surrogate: ACCEPTED -> {doc.RootElement.ToString()}");
}
catch (JsonException e)
{
    Console.WriteLine($"unpaired-surrogate: REJECTED -> {e.GetType().Name}: {e.Message}");
}

try
{
    using var doc = JsonDocument.Parse(unknown);
    Console.WriteLine($"raw-parse unknown members -> {doc.RootElement.ToString()}");
}
catch (JsonException e)
{
    Console.WriteLine($"raw-parse: REJECTED -> {e.Message}");
}
