using System.Net;
using Bunit;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using WebEditor.Models;
using WebEditor.Services;

namespace WebEditor.Tests;

public class WebEditorLifecycleTests
{
    private const string EditorModuleUrl = "http://localhost/js/editor/index.js";

    [Fact]
    public async Task Disposing_an_initialized_editor_runs_JS_cleanup_once()
    {
        using var context = CreateContext();
        var module = SetupEditorModule(context);

        context.Render<Components.WebEditor>();
        await context.DisposeComponentsAsync();

        module.VerifyInvoke("init", calledTimes: 1);
        module.VerifyInvoke("dispose", calledTimes: 1);
    }

    [Fact]
    public async Task Disposing_an_editor_whose_initialization_failed_skips_JS_cleanup()
    {
        using var context = CreateContext();
        var module = SetupEditorModule(context);
        module.SetupVoid("init", _ => true).SetException(new InvalidOperationException("JS interop unavailable"));

        Assert.ThrowsAny<Exception>(() => context.Render<Components.WebEditor>());
        await context.DisposeComponentsAsync();

        module.VerifyNotInvoke("dispose");
    }

    [Fact]
    public void Editor_script_is_loaded_as_an_ES_module_from_an_absolute_URL()
    {
        using var context = CreateContext();
        var module = SetupEditorModule(context);

        context.Render<Components.WebEditor>();

        module.VerifyInvoke("init", calledTimes: 1);
        Assert.Contains(context.JSInterop.Invocations, invocation =>
            invocation.Identifier == "import" && Equals(invocation.Arguments[0], EditorModuleUrl));
    }

    [Fact]
    public async Task Prerendered_page_with_editor_renders_and_disposes_without_JS_interop()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IArticleService>(new NoopArticleService());
        }));
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/add-article");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var html = await response.Content.ReadAsStringAsync();
        Assert.Contains("editor-container", html);
        Assert.Contains("importmap", html);
        Assert.DoesNotContain("?v=", html);
    }

    private static BunitJSModuleInterop SetupEditorModule(BunitContext context)
    {
        var module = context.JSInterop.SetupModule(EditorModuleUrl);
        module.Mode = JSRuntimeMode.Loose;
        return module;
    }

    private static BunitContext CreateContext()
    {
        var context = new BunitContext();
        context.JSInterop.Mode = JSRuntimeMode.Loose;
        context.Services.AddLogging();
        context.Services.AddSingleton(Options.Create(new StorageServiceOptions()));
        context.Services.AddSingleton(Options.Create(new ArticleServiceOptions()));
        context.Services.AddSingleton(new StorageServiceClient(new HttpClient { BaseAddress = new Uri("https://storage.test") }, Options.Create(new StorageServiceOptions())));
        return context;
    }

    private sealed class NoopArticleService : IArticleService
    {
        public Task<List<ArticleModel>> GetArticlesAsync(Guid? tenantId = null, CancellationToken cancellationToken = default) => Task.FromResult(new List<ArticleModel>());

        public Task<ArticleModel> GetArticleAsync(long id, CancellationToken cancellationToken = default) => throw new NotSupportedException();

        public Task DeleteArticleAsync(long id, CancellationToken cancellationToken = default) => Task.CompletedTask;

        public Task<ArticleModel> CreateArticleAsync(ArticleCreateModel article, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }
}
