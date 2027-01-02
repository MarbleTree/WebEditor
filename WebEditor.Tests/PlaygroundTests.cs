using System.Net;
using System.Linq;
using Bunit;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace WebEditor.Tests;

/// WE-M1.4-P.1 (WP5): the .NET side of Playground isolation and single-engine-instance wiring.
///
/// These tests are the host-side half of Q-P04 and Q-P05: the development-only assets are actually served when the
/// development tooling is compiled in, the Playground route answers with the panel's DOM contract, the panel holds its
/// own reference to the published engine module rather than receiving one through the Playground module, and the
/// environment gate stops the panel offering controls even when it has been compiled into a non-development host.
///
/// R1 adds two more host-side halves. F04: the page publishes a native file chooser and names it, so the browser
/// layer - never C# - is the thing that reads the file. F05: the panel is disposable, so the component's own
/// teardown is part of the contract rather than something the browser happens to clean up.
///
/// The interactive behaviour behind these assertions is covered by the real-browser suite
/// (e2e/playground/playground.spec.ts); nothing here drives a browser.
public class PlaygroundTests
{
    private const string EngineModuleUrl = "http://localhost/js/engine/index.mjs";
    private const string PlaygroundModuleUrl = "http://localhost/js/playground/index.mjs";

    // The commands the panel offers before the Playground module has answered anything. The sample selector is
    // additional: its sample options are generated from the sample list the module reports, so a first render has none
    // R1 F04 adds openFile, which asks the browser layer to open the file the native chooser is holding; P.4.1-R1 (WP1)
    // then moves that command behind the chooser itself, so it is no longer a button of its own. P.2b adds
    // probe, which asks the browser layer to convert one coordinate; it is a verification control, not an editing one.
    // P.2c adds selection, which asks the browser layer for the bounded selection inspector report; like the probe it
    // publishes scalars only, so no DOM node, snapshot or engine handle crosses the interop boundary.
    private static readonly string[] FixedCommandNames =
        ["new", "export", "openSupplied", "inspect", "probe", "selection", "diagnostics", "refresh", "detach"];

    // P.3 WP5: the editing toolbar's commands. They are listed separately from FixedCommandNames because the toolbar
    // buttons carry their own data-role values, which is how the page keeps document editing visibly apart from the
    // diagnostic controls (directive §7.1). `palette` and `formatStyle` are deliberately absent: the first is issued by
    // the panel itself at attach time and the second is exercised through the browser suite, so neither is a button the
    // person can click. WE-M1.5-C WP2 adds undo and redo, which are the two commands the new history controls issue.
    private static readonly string[] ToolbarCommandNames =
        ["editOn", "editOff", "editing", "format", "clearFormat", "color", "link", "toolbar", "clipboard", "captureTarget",
         "undo", "redo"];

    // The six payload-free formatting controls the toolbar loops over. The three payload marks get their own controls
    // because the person has to choose a colour or an href, which the browser layer then reads from the page.
    private static readonly string[] ToolbarMarkNames =
        ["bold", "italic", "underline", "strike", "superscript", "subscript"];

    [Fact]
    public async Task Browser_layer_is_served_from_the_Blazor_static_asset_root()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/js/browser/index.mjs");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var script = await response.Content.ReadAsStringAsync();
        Assert.Contains("EditorSession", script);
        Assert.Contains("DEFAULT_ALLOWANCES", script);
        // WE-M1.6-A (WP1): the same served artifact carries the production adapter, which is why the Playground and
        // a production host consume one reviewed browser layer rather than two.
        Assert.Contains("ProductionEditor", script);

        // Q-P05: the browser layer is written against an injected engine, so the published artifact carries no
        // engine copy and no engine URL of its own.
        Assert.DoesNotContain("@marbletree/webeditor-engine", script);
        Assert.DoesNotContain("js/engine/index.mjs", script);
    }

    [Fact]
    public async Task Playground_module_is_served_from_the_Blazor_static_asset_root()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/js/playground/index.mjs");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var script = await response.Content.ReadAsStringAsync();
        Assert.Contains("wePlaygroundAttach", script);
        Assert.Contains("wePlaygroundCommand", script);

        // The engine arrives as an argument the page supplies, never as a bundled second instance.
        Assert.DoesNotContain("@marbletree/webeditor-engine", script);
        Assert.DoesNotContain("js/engine/index.mjs", script);
    }

    [Fact]
    public async Task Playground_route_serves_the_panel_dom_contract()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/playground");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var html = await response.Content.ReadAsStringAsync();
        Assert.Contains("data-role=\"playground-root\"", html);
        Assert.Contains("id=\"we-playground-stage\"", html);
        Assert.Contains("data-role=\"playground-open\"", html);
        // R1 F04 (WP1): the file chooser is the browser's own control, published by the page and named by the page.
        Assert.Contains("id=\"we-playground-file\"", html);
        Assert.Contains("data-role=\"playground-file\"", html);
        // R1 F04 (WP3): the sample selector is published the same way - a page element the browser layer reads.
        Assert.Contains("id=\"we-playground-sample\"", html);
        Assert.Contains("data-role=\"playground-sample-select\"", html);
        // P.2b: the coordinate-probe request is likewise a page element the browser layer reads, so a coordinate never
        // travels through C# in either direction.
        Assert.Contains("id=\"we-playground-probe\"", html);
        Assert.Contains("data-role=\"playground-probe\"", html);
        // P.2c: the selection inspector's request control is published the same way, for the same reason.
        Assert.Contains("id=\"we-playground-selection\"", html);
        Assert.Contains("data-role=\"playground-selection\"", html);
        Assert.Contains("data-role=\"playground-report\"", html);
        Assert.Contains("data-role=\"playground-status\"", html);
        Assert.Contains("data-role=\"playground-engine-root-count\"", html);
        foreach (var command in FixedCommandNames.Concat(ToolbarCommandNames))
        {
            Assert.Contains($"data-command=\"{command}\"", html);
        }

        // The sample control is a dropdown whose options are driven by the sample list the module reports, so it is not
        // populated in the first render, and it carries no data-command of its own: the choice is read from the selector
        // by the browser layer rather than passed through C# (P.4.1-R1 WP3).
        Assert.DoesNotContain("data-command=\"sample\"", html);
        // F-P41R1-02: the page itself publishes a neutral placeholder option with an empty value. It is what the dropdown
        // shows when no sample choice is pending, and it is where the browser layer returns the selector after a sample
        // opens, which is what makes choosing the same sample twice in a row a real selection rather than a no-op. Razor
        // writes the empty attribute value in its bare form, which is the same empty string to the parser.
        Assert.Contains("<option value>Choose sample...</option>", html);

        // P.3 §7.1 supersedes the P.1 read-only rule for this page, so this is one of the inherited assertions the
        // directive asks to be recorded as changed. It used to read:
        //
        //     Assert.DoesNotContain("data-role=\"playground-toolbar\"", html);
        //
        // The justification is WP5 itself: the Playground must publish a practical formatting toolbar so a person can
        // test formatting without constructing canonical commands by hand. The guard is not weakened - it is inverted and
        // then pinned further, because the toolbar's own identity and every control on it are now asserted by name.
        Assert.Contains("data-role=\"playground-toolbar\"", html);
        Assert.Contains("id=\"we-playground-toolbar\"", html);
        foreach (var mark in ToolbarMarkNames)
        {
            Assert.Contains($"data-argument=\"{mark}\"", html);
        }
        Assert.Contains("id=\"we-playground-color\"", html);
        Assert.Contains("id=\"we-playground-highlight\"", html);
        Assert.Contains("id=\"we-playground-link\"", html);

        // The second half of the old P.1 assertion still holds and still has to: the page's own markup never declares an
        // editing host. contenteditable is written by the browser layer onto the projection root, and the projection
        // observer watches the published root's own attributes, so a page-authored attribute would be indistinguishable
        // from an unauthorised native change (directive §9.3).
        Assert.DoesNotContain("contenteditable", html);
    }

    [Fact]
    public void Playground_page_imports_the_engine_and_the_playground_module_once_each()
    {
        using var context = NewContext(environmentName: "Development");
        context.JSInterop.Mode = JSRuntimeMode.Loose;

        context.Render<Components.PlaygroundPanel>();

        // Two imports, one per module: the page's own engine reference is what makes the registered-root count
        // meaningful, because the Playground module is handed the very same URL and therefore receives this module
        // object. A third import, or an engine import from inside the Playground artifact, would mean two engine
        // instances, which is what this count guards against.
        context.JSInterop.VerifyInvoke("import", calledTimes: 2);
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], EngineModuleUrl));
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], PlaygroundModuleUrl));
    }

    [Fact]
    public void Playground_panel_owns_the_stage_the_browser_layer_may_write_into()
    {
        using var context = NewContext(environmentName: "Development");
        context.JSInterop.Mode = JSRuntimeMode.Loose;

        var rendered = context.Render<Components.PlaygroundPanel>();

        // The page keeps DOM ownership: the browser layer is named one element and is never handed an element handle.
        Assert.True(rendered.Find("div[id='we-playground-stage'][data-role='playground-stage']") is not null,
            "The panel supplies the single container the Playground may project into.");
        Assert.True(rendered.Find("textarea[id='we-playground-open'][data-role='playground-open']") is not null,
            "The supplied-document control is a page element the browser layer reads directly, with no server bind.");
        // R1 F04 (WP1): a native file chooser, not a textarea and not an upload control. The page names it; the browser
        // layer binds its change event and reads File.size before reading the file, so no file contents cross here. P.4.1-R1
        // moves it out of the developer panel and into the document toolbar, because opening a document is a document
        // action and the directive requires that the person never opens developer tools to open a document.
        Assert.True(rendered.Find("input[id='we-playground-file'][type='file'][data-role='playground-file']") is not null,
            "The page offers a browser-owned file chooser whose contents never travel through C#.");
        Assert.Single(rendered.FindAll("div[data-role='playground-doc-toolbar'] input[type='file'][data-role='playground-file']"));
        // R1 F04 (WP3): one dropdown replaces the row of per-sample buttons, and it sits in the same toolbar row.
        Assert.True(rendered.Find("select[id='we-playground-sample'][data-role='playground-sample-select']") is not null,
            "The page offers one sample selector rather than a button per sample.");
        Assert.Single(rendered.FindAll("div[data-role='playground-doc-toolbar'] select[data-role='playground-sample-select']"));
        // P.2b: the probe request control is a plain text input the browser layer reads when the probe button is clicked.
        // It is not bound, so no coordinate crosses the interop boundary inbound, and the report the page renders back
        // is scalars only.
        Assert.True(rendered.Find("input[id='we-playground-probe'][type='text'][data-role='playground-probe']") is not null,
            "The page publishes a coordinate-probe request control the browser layer reads directly, with no server bind.");
        // P.2c: the selection inspector request control is a plain text input the browser layer reads when the selection
        // button is clicked. It is not bound, so no selection request crosses the interop boundary inbound.
        Assert.True(rendered.Find("input[id='we-playground-selection'][type='text'][data-role='playground-selection']") is not null,
            "The page publishes a selection-inspector request control the browser layer reads directly, with no server bind.");
        Assert.True(rendered.Find("pre[data-role='playground-report']") is not null,
            "The panel renders the browser layer's report verbatim.");
        Assert.True(rendered.Find("span[data-role='playground-engine-root-count']") is not null,
            "The panel publishes the engine's registered root count read through its own engine reference.");
        Assert.Equal(FixedCommandNames.Length, rendered.FindAll("button[data-role='playground-command']").Count);
        foreach (var command in FixedCommandNames)
        {
            Assert.True(rendered.Find($"button[data-role='playground-command'][data-command='{command}']") is not null,
                $"The panel exposes a control for the {command} command.");
        }
        Assert.Empty(rendered.FindAll("button[data-role='playground-command'][data-command='sample']"));
        // R1 F04 (WP3): the document toolbar keeps exactly the two document commands it still shows as buttons - New and
        // Export - so a later milestone cannot quietly fold the diagnostic controls back into this row.
        Assert.Equal(2, rendered.FindAll("div[data-role='playground-doc-toolbar'] button[data-role='playground-command']").Count);

        // R1 F04 (WP2): the Playground enables editing when it attaches, so the on/off controls are developer tools rather
        // than document-toolbar affordances. They keep their own data-role, so the population is still pinned to two below;
        // what P.4.1-R1 changes is where they sit, which is the half of the product-owner observation this test can pin
        // without a browser.
        Assert.Equal(2, rendered.FindAll("div[data-role='playground-devtools-body'] button[data-role='playground-edit-mode']").Count);
        Assert.Empty(rendered.FindAll("div[data-role='playground-doc-toolbar'] button[data-role='playground-edit-mode']"));

        // P.3 §7.1: the toolbar buttons carry their own data-role values rather than playground-command, which is how the
        // page keeps normal document editing visibly separate from the diagnostic controls on the same page. The
        // population is pinned per role so a later milestone cannot quietly fold the two groups together or drop a
        // control without a test noticing.
        Assert.Equal(2, rendered.FindAll("button[data-role='playground-edit-mode']").Count);
        Assert.Equal(ToolbarMarkNames.Length, rendered.FindAll("button[data-role='playground-format']").Count);
        Assert.Single(rendered.FindAll("button[data-role='playground-clear-format']"));
        Assert.Equal(2, rendered.FindAll("button[data-role='playground-color-apply']").Count);
        Assert.Single(rendered.FindAll("button[data-role='playground-link-apply']"));
        Assert.Equal(3, rendered.FindAll("button[data-role='playground-toolbar-state']," +
            "button[data-role='playground-editing-state'],button[data-role='playground-clipboard-state']").Count);
        Assert.Single(rendered.FindAll("button[data-role='playground-target-capture']"));
        // WE-M1.5-C WP2: the two history controls carry their own data-role, so the population above stays pinned to the
        // formatting, colour, link and state controls it was before. Two of them, both with a command - P.3's always-disabled
        // "Future" pair is gone, and a later milestone cannot fold these back into the formatting group.
        Assert.Equal(2, rendered.FindAll("button[data-role='playground-history']").Count);
        Assert.Empty(rendered.FindAll("button[data-role='playground-history'][data-command='']"));
        Assert.True(rendered.Find("button[id='we-playground-undo'][data-command='undo']") is not null,
            "The page names the Undo control so the browser layer can bind it without a command crossing the boundary.");
        Assert.True(rendered.Find("button[id='we-playground-redo'][data-command='redo']") is not null,
            "The page names the Redo control for the same reason.");
        // WE-M1.4-P.4.3 §3: the seven-stage panel control carries its own data-role, like the other state readers, so the
        // command-control population above stays pinned to FixedCommandNames and cannot absorb a diagnostic control.
        Assert.Single(rendered.FindAll("button[data-role='playground-performance-state'][data-command='performance']"));
        Assert.Single(rendered.FindAll("button[data-role='playground-performance-clear'][data-command='performance-clear']"));
        Assert.Empty(rendered.FindAll("div[data-role='playground-doc-toolbar'] button[data-command='performance']"));
        Assert.Empty(rendered.FindAll("div[data-role='playground-doc-toolbar'] button[data-command='performance-clear']"));
        foreach (var command in ToolbarCommandNames)
        {
            Assert.True(rendered.Find($"button[data-command='{command}']") is not null,
                $"The panel exposes a toolbar control for the {command} command.");
        }
    }

    [Fact]
    public async Task Playground_panel_releases_the_browser_layer_when_the_component_is_disposed()
    {
        using var context = NewContext(environmentName: "Development");
        context.JSInterop.Mode = JSRuntimeMode.Loose;

        var rendered = context.Render<Components.PlaygroundPanel>();

        // R1 F05: the page owns what it imported, so the component declares its own teardown. Navigation away and
        // return must not leave an obsolete host attached to a stage that is no longer in the page.
        Assert.IsAssignableFrom<IAsyncDisposable>(rendered.Instance);
        await rendered.Instance.DisposeAsync();

        // The detach request is best-effort only - during navigation away the circuit is routinely already
        // disconnected, and disposal must not depend on it. The browser-side lifecycle guard covers that case, so
        // what this assertion pins down is that the panel asks at all rather than leaving the host alive silently.
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "wePlaygroundCommand" && Equals(invocation.Arguments[1], "detach"));

        // Disposal releases this component's handles on the published modules; a later page imports its own. The
        // import count stays at two because disposal must not re-import anything on the way out.
        context.JSInterop.VerifyInvoke("import", calledTimes: 2);
    }

    [Fact]
    public void Playground_panel_refuses_to_offer_controls_outside_a_development_environment()
    {
        using var context = NewContext(environmentName: "Production");
        context.JSInterop.Mode = JSRuntimeMode.Loose;

        var rendered = context.Render<Components.PlaygroundPanel>();

        // Defence in depth for Q-P04: the packaging gate removes the page from a production publication entirely,
        // and this gate means the page is inert even in the case where a development build is served elsewhere.
        Assert.True(rendered.Find("p[data-role='playground-refusal']") is not null,
            "The panel states that it only runs in a development environment.");
        Assert.Empty(rendered.FindAll("button[data-role='playground-command']"));
        Assert.True(rendered.Find("div[id='we-playground-stage']") is not null,
            "The stage element is still present so the refusal is not mistaken for a broken page.");
        context.JSInterop.VerifyNotInvoke("import");
    }

    /// A test context whose host environment is named explicitly, so both sides of the environment gate can be
    /// asserted without depending on what a rendering framework registers by default. bUnit supplies no host
    /// environment of its own, so one is offered through a fallback provider.
    private static BunitContext NewContext(string environmentName)
    {
        var context = new BunitContext();
        context.Services.AddFallbackServiceProvider(new NamedEnvironmentProvider(new NamedEnvironment(environmentName)));
        return context;
    }

    /// The smallest provider that can answer the panel's host-environment injection.
    private sealed class NamedEnvironmentProvider(NamedEnvironment environment) : IServiceProvider
    {
        public object? GetService(Type serviceType) =>
            serviceType == typeof(IHostEnvironment) ? environment : null;
    }

    /// The host environment as the panel sees it. Only the environment name matters for the gate, so the
    /// remaining members are filled in with real values rather than faked; nothing in the panel reads a content root.
    private sealed class NamedEnvironment : IHostEnvironment
    {
        public NamedEnvironment(string environmentName)
        {
            EnvironmentName = environmentName;
        }

        public string EnvironmentName { get; set; }
        public string ApplicationName { get; set; } = "WebEditor.Tests";
        public string RootPath { get; set; } = Directory.GetCurrentDirectory();
        public string ContentRootPath { get; set; } = Directory.GetCurrentDirectory();
        public IFileProvider ContentRootFileProvider { get; set; } = null!;
    }
}
