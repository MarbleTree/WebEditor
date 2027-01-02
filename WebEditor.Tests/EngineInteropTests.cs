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
    private const string BrowserModuleUrl = "http://localhost/js/browser/index.mjs";
    private static readonly string[] VerificationCases =
        ["load", "text", "mark", "structural", "mixed", "refusal", "ownership"];

    // WE-M1.6-A (WP6, A-4/A-6): the live document-transfer cases, each driven through the served browser artifact by
    // the host-side loop in EngineInterop.razor. The workload cases are split into a load phase and an export phase so
    // a real keystroke can be typed between them.
    private static readonly string[] TransportCases =
    [
        "transport-identity",
        "transport-unicode",
        "transport-refusals",
        "transport-recovery",
        "transport-retirement",
        // WE-M1.6-A-R1 (F-A07): the editing-driven growth case, split so a real keystroke crosses the ordinary
        // export boundary between its two halves.
        "growth-load",
        "growth-export",
        "workload-sparse30000-load",
        "workload-sparse30000-export",
        "workload-sparse60000-load",
        "workload-sparse60000-export",
        "workload-formatted30000-load",
        "workload-formatted30000-export",
        "workload-formatted60000-load",
        "workload-formatted60000-export",
    ];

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

        // WE-M1.6-A (WP6): the live transport lane - one root container per adapter instance, and one trigger and
        // one report element per transport case.
        Assert.Contains("data-role=\"we-transport\"", html);
        Assert.Contains("data-role=\"we-transport-root\"", html);
        Assert.Contains("data-role=\"engine-transport\"", html);
        Assert.Contains("data-role=\"engine-transport-report\"", html);
        foreach (var transportCase in TransportCases)
        {
            Assert.Contains($"data-case=\"{transportCase}\"", html);
        }
    }

    [Fact]
    public void Engine_browser_and_verification_harness_modules_are_imported_once_each()
    {
        using var context = new BunitContext();
        context.JSInterop.Mode = JSRuntimeMode.Loose;
        var module = context.JSInterop.SetupModule(EngineModuleUrl);
        module.Setup<string>("ping").SetResult(EnginePingResult);

        var rendered = context.Render<Components.EngineInterop>();

        // Amended for WE-M1.6-A (WP6): the page now performs three dynamic imports - the published engine module,
        // the shared browser artifact the transport lane drives, and the verification harness. The count is still
        // one import per module, which is what keeps every consumer on a single engine and browser instance.
        context.JSInterop.VerifyInvoke("import", calledTimes: 3);
        module.VerifyInvoke("ping", calledTimes: 1);
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], EngineModuleUrl));
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], BrowserModuleUrl));
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], HarnessModuleUrl));

        // The ping string itself is asserted end-to-end in the browser (e2e/blazor/interop.spec.ts);
        // server-side rendering defers JS interop, so only the DOM contract is asserted here.
        Assert.True(rendered.Find("p[data-role='engine-ping']") is not null, "The rendered component exposes the engine ping placeholder.");
        Assert.True(rendered.Find("span[data-role='engine-ping-count']") is not null, "The rendered component exposes the engine ping counter.");
        Assert.True(rendered.Find("span[data-role='engine-root-count']") is not null, "The rendered component exposes the registered root counter.");
        Assert.Equal(VerificationCases.Length, rendered.FindAll("button[data-role='engine-verify']").Count);
        Assert.Equal(VerificationCases.Length, rendered.FindAll("pre[data-role='engine-verify-report']").Count);
        Assert.Equal(TransportCases.Length, rendered.FindAll("button[data-role='engine-transport']").Count);
        Assert.Equal(TransportCases.Length, rendered.FindAll("pre[data-role='engine-transport-report']").Count);
        // One container per adapter instance the lane can claim: the two default-allowance instances, the minimum-allowance
        // instance, the instance whose ordinary export bound the recovery case proves, and the fresh instance WE-M1.6-A-R1
        // (F-A07) re-imports the host's own received bytes into.
        Assert.Equal(5, rendered.FindAll("div[data-role='we-transport-root']").Count);
        foreach (var instance in new[] { "a", "b", "c", "d", "e" })
        {
            Assert.Single(rendered.FindAll($"div[data-instance='{instance}']"));
        }
    }
}
