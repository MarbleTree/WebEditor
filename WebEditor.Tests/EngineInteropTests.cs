using System.Net;
using Bunit;
using Microsoft.AspNetCore.Mvc.Testing;
using WebEditor.Components;

namespace WebEditor.Tests;

public class EngineInteropTests
{
    private const string EngineModuleUrl = "http://localhost/js/engine/index.mjs";
    private const string EnginePingResult = "@marbletree/webeditor-engine@2.0.0+WE-M1.2";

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
    public async Task Engine_interop_page_renders_the_trigger_button_and_ping_placeholder()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/engine-interop");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var html = await response.Content.ReadAsStringAsync();
        Assert.Contains("data-role=\"engine-load\"", html);
        Assert.Contains("data-role=\"engine-ping\"", html);
    }

    [Fact]
    public void Engine_module_is_imported_once_and_ping_is_invoked_once()
    {
        using var context = new BunitContext();
        context.JSInterop.Mode = JSRuntimeMode.Loose;
        var module = context.JSInterop.SetupModule(EngineModuleUrl);
        module.Setup<string>("ping").SetResult(EnginePingResult);

        var rendered = context.Render<Components.EngineInterop>();

        context.JSInterop.VerifyInvoke("import", calledTimes: 1);
        module.VerifyInvoke("ping", calledTimes: 1);
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], EngineModuleUrl));

        // The ping string itself is asserted end-to-end in the browser (e2e/blazor/interop.spec.ts);
        // server-side rendering defers JS interop, so only the DOM contract is asserted here.
        Assert.True(rendered.Find("p[data-role='engine-ping']") is not null, "The rendered component exposes the engine ping placeholder.");
        Assert.True(rendered.Find("span[data-role='engine-ping-count']") is not null, "The rendered component exposes the engine ping counter.");
    }
}
