using System.Net;
using Bunit;
using Microsoft.AspNetCore.Mvc.Testing;
using WebEditor.Components;

namespace WebEditor.Tests;

public class EngineInteropTests
{
    private const string EngineModuleUrl = "http://localhost/js/engine/index.mjs";
    private const string EnginePingResult = "@marbletree/webeditor-engine@2.0.0+WE-M1.3";
    private const string HarnessModuleUrl = "http://localhost/js/engine-interop/verification.mjs";
    private static readonly string[] VerificationCases =
        ["load", "text", "mark", "structural", "mixed", "refusal", "ownership"];

    [Fact]
    public async Task Engine_module_is_served_from_the_Blazor_static_asset_root()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/js/engine/index.mjs");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var script = await response.Content.ReadAsStringAsync();
        Assert.Contains("@marbletree/webeditor-engine", script);
        Assert.Contains("as ping", script);
        Assert.Contains("as LAYERS", script);
    }

    [Fact]
    public async Task Engine_verification_harness_is_served_from_the_Blazor_static_asset_root()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/js/engine-interop/verification.mjs");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var script = await response.Content.ReadAsStringAsync();
        // The harness resolves the engine through the host-supplied published URL, so it receives the
        // module instance the page already holds, and it exposes only the two report entry points.
        Assert.Contains("await import(engineUrl)", script);
        Assert.Contains("export async function weEditorReport", script);
        Assert.Contains("export function weEditorEngineMarker", script);
    }

    [Fact]
    public async Task Engine_interop_page_renders_the_trigger_button_and_ping_placeholder()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/engine-interop");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var html = await response.Content.ReadAsStringAsync();
        Assert.Contains("data-role=\"engine-load\"", html);
        Assert.Contains("data-role=\"engine-ping\"", html);
        Assert.Contains("data-role=\"engine-ping-count\"", html);
        Assert.Contains("data-role=\"engine-root-count\"", html);

        // WE-M1.4.6 (WP4): one trigger and one report element per verification case.
        Assert.Contains("data-role=\"engine-verify\"", html);
        Assert.Contains("data-role=\"engine-verify-report\"", html);
        foreach (var verificationCase in VerificationCases)
        {
            Assert.Contains($"data-case=\"{verificationCase}\"", html);
        }
    }

    [Fact]
    public void Engine_and_verification_harness_modules_are_imported_once_each()
    {
        using var context = new BunitContext();
        context.JSInterop.Mode = JSRuntimeMode.Loose;
        var module = context.JSInterop.SetupModule(EngineModuleUrl);
        module.Setup<string>("ping").SetResult(EnginePingResult);

        var rendered = context.Render<Components.EngineInterop>();

        // Amended for WE-M1.4.6 (WP4, AD-I03): the page now performs two dynamic imports - the
        // published engine module and the verification harness that drives it. The count is still
        // one import per module, which is what keeps both sides on a single engine instance.
        context.JSInterop.VerifyInvoke("import", calledTimes: 2);
        module.VerifyInvoke("ping", calledTimes: 1);
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], EngineModuleUrl));
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], HarnessModuleUrl));

        // The ping string itself is asserted end-to-end in the browser (e2e/blazor/interop.spec.ts);
        // server-side rendering defers JS interop, so only the DOM contract is asserted here.
        Assert.True(rendered.Find("p[data-role='engine-ping']") is not null, "The rendered component exposes the engine ping placeholder.");
        Assert.True(rendered.Find("span[data-role='engine-ping-count']") is not null, "The rendered component exposes the engine ping counter.");
        Assert.True(rendered.Find("span[data-role='engine-root-count']") is not null, "The rendered component exposes the registered root counter.");
        Assert.Equal(VerificationCases.Length, rendered.FindAll("button[data-role='engine-verify']").Count);
        Assert.Equal(VerificationCases.Length, rendered.FindAll("pre[data-role='engine-verify-report']").Count);
    }
}
