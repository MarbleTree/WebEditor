// C01 (WE-M1.4-A4 verification closure): read the canonical DJSON WebEditor authored with DocumentPlatform's
// accepted Amendment A4 reader at implementation revision c7fbb991b8acfafd642e355a09ce659c658a4041, prove the
// colour pair is accepted with no conflict finding, and prove the canonical read/write round-trip preserves it.
using System.Security.Cryptography;
using System.Text;
using DocumentPlatform.Core;

if (args.Length < 1)
{
    Console.WriteLine("usage: InteropA4 <path to WebEditor-authored canonical DJSON>");
    return 2;
}

var failures = new List<string>();

void Fail(string message)
{
    failures.Add(message);
}

var path = args[0];
var fileBytes = File.ReadAllBytes(path);
var json = File.ReadAllText(path);

Console.WriteLine($"input path       : {path}");
Console.WriteLine($"input bytes      : {fileBytes.Length}");
Console.WriteLine($"input sha256     : {BitConverter.ToString(SHA256.HashData(fileBytes)).Replace("-", "").ToLowerInvariant()}");

var limits = new DocumentJsonLimits();
var policy = new DocumentJsonReadPolicy();
var read = DocumentJsonReader.Read(json, limits, policy);

Console.WriteLine($"read accepted    : {read.Accepted}");
Console.WriteLine($"read classification: {read.Classification}");
Console.WriteLine($"read encodedBytes: {read.EncodedBytes} nodes: {read.NodeCount}");

foreach (var diagnostic in read.Diagnostics)
{
    Console.WriteLine($"  read diagnostic: {diagnostic.Code} [{diagnostic.Severity}] path={diagnostic.Path} {diagnostic.Message}");
}

if (!read.Accepted)
{
    Fail("the accepted A4 reader refused the WebEditor document");
    Console.WriteLine($"diagnostics      : {read.Diagnostics.Count}");
    foreach (var failure in failures)
    {
        Console.WriteLine("FAIL: " + failure);
    }

    return 1;
}

if (read.Diagnostics.Count != 0)
{
    Fail("the accepted A4 reader reported findings for a document that carries both colour marks");
}

var colours = new List<string>();
var highlights = new List<string>();
var runLines = new List<string>();

static void Inspect(DocumentModel model, string label, List<string> colourValues, List<string> highlightValues, List<string> lines)
{
    foreach (var section in model.Sections)
    {
        foreach (var block in section.Blocks)
        {
            for (var index = 0; index < block.Content.Count; index += 1)
            {
                var item = block.Content[index];
                var marks = new List<string>();

                foreach (var mark in item.Marks)
                {
                    var payload = mark.Value == null ? "" : $" value={mark.Value.Kind}:{mark.Value.Hex}:{mark.Value.Theme}:{mark.Value.Tint}";
                    marks.Add(mark.Type + payload);

                    if (mark.Type == "color" && mark.Value != null)
                    {
                        colourValues.Add(mark.Value.Hex);
                    }

                    if (mark.Type == "highlight" && mark.Value != null)
                    {
                        highlightValues.Add(mark.Value.Hex);
                    }
                }

                lines.Add($"{label} {block.Id}[{index}] type={item.Type} text=\"{item.Text}\" marks=[{string.Join(", ", marks)}]");
            }
        }
    }
}

Inspect(read.Document!, "read", colours, highlights, runLines);

foreach (var line in runLines)
{
    Console.WriteLine("  " + line);
}

Console.WriteLine($"read colour hex  : [{string.Join(", ", colours)}]");
Console.WriteLine($"read highlight hex: [{string.Join(", ", highlights)}]");

if (colours.Count != 1 || colours[0] != "ff0000")
{
    Fail("the foreground colour mark was not preserved with its exact value");
}

if (highlights.Count != 1 || highlights[0] != "ffff00")
{
    Fail("the background highlight mark was not preserved with its exact value");
}

var written = DocumentJsonWriter.Write(read.Document!, limits);

Console.WriteLine($"write written    : {written.Written} bytes: {written.EncodedBytes}");

foreach (var diagnostic in written.Diagnostics)
{
    Console.WriteLine($"  write diagnostic: {diagnostic.Code} [{diagnostic.Severity}] {diagnostic.Message}");
}

if (!written.Written || written.Json == null)
{
    Fail("the accepted A4 canonical writer refused the model the reader produced");
}
else
{
    var reexportPath = Path.Combine(Path.GetDirectoryName(path) ?? ".", "documentplatform-a4-reexport.json");
    File.WriteAllText(reexportPath, written.Json);

    var reexportBytes = Encoding.UTF8.GetBytes(written.Json);
    Console.WriteLine($"reexport path    : {reexportPath}");
    Console.WriteLine($"reexport bytes   : {reexportBytes.Length}");
    Console.WriteLine($"reexport sha256  : {BitConverter.ToString(SHA256.HashData(reexportBytes)).Replace("-", "").ToLowerInvariant()}");
    Console.WriteLine($"reexport json    : {written.Json}");
    Console.WriteLine($"reexport equals WebEditor input: {written.Json == json}");

    var back = DocumentJsonReader.Read(written.Json, limits, policy);
    Console.WriteLine($"roundtrip accepted: {back.Accepted} classification: {back.Classification} diagnostics: {back.Diagnostics.Count}");

    if (!back.Accepted || back.Document == null)
    {
        Fail("the canonical re-export did not read back through the accepted A4 reader");
    }
    else
    {
        var writtenAgain = DocumentJsonWriter.Write(back.Document, limits);
        Console.WriteLine($"roundtrip byte-stable: {writtenAgain.Written && writtenAgain.Json == written.Json}");

        if (!writtenAgain.Written || writtenAgain.Json != written.Json)
        {
            Fail("the canonical read/write round-trip is not byte-stable");
        }

        var roundtripColours = new List<string>();
        var roundtripHighlights = new List<string>();
        var roundtripLines = new List<string>();
        Inspect(back.Document, "roundtrip", roundtripColours, roundtripHighlights, roundtripLines);

        foreach (var line in roundtripLines)
        {
            Console.WriteLine("  " + line);
        }

        if (roundtripColours.Count != 1 || roundtripColours[0] != "ff0000" || roundtripHighlights.Count != 1 || roundtripHighlights[0] != "ffff00")
        {
            Fail("the round-tripped model lost one of the two colour marks");
        }
    }
}

if (failures.Count == 0)
{
    Console.WriteLine("RESULT: PASS - the WebEditor-authored colour pair is accepted, preserved and byte-stable under the accepted A4 contract");
    return 0;
}

foreach (var failure in failures)
{
    Console.WriteLine("FAIL: " + failure);
}

return 1;
