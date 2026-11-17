using Microsoft.Extensions.Http.Resilience;
using WebEditor.Components;
using WebEditor.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();

builder.Services.AddSignalR(options =>
{
    options.MaximumReceiveMessageSize = 512 * 1024;
});

builder.Services.Configure<ArticleServiceOptions>(
    builder.Configuration.GetSection(ArticleServiceOptions.SectionName));
builder.Services.Configure<StorageServiceOptions>(
    builder.Configuration.GetSection(StorageServiceOptions.SectionName));
builder.Services.AddHttpClient<StorageServiceClient>((serviceProvider, client) =>
{
    var options = serviceProvider.GetRequiredService<Microsoft.Extensions.Options.IOptions<StorageServiceOptions>>().Value;
    client.BaseAddress = new Uri(options.BaseUrl, UriKind.Absolute);
    client.Timeout = TimeSpan.FromMinutes(6);
})
.AddStandardResilienceHandler(options =>
{
    // Uploads stream up to MaxImageBytes and cannot be replayed, so only safe methods are retried.
    options.Retry.DisableForUnsafeHttpMethods();
    options.AttemptTimeout.Timeout = TimeSpan.FromMinutes(2);
    options.TotalRequestTimeout.Timeout = TimeSpan.FromMinutes(5);
    options.CircuitBreaker.SamplingDuration = TimeSpan.FromMinutes(4);
});

builder.Services
    .AddHttpClient<IArticleService, ArticleServiceClient>((serviceProvider, client) =>
    {
        var options = serviceProvider
            .GetRequiredService<Microsoft.Extensions.Options.IOptions<ArticleServiceOptions>>()
            .Value;

        var baseUrl = string.IsNullOrWhiteSpace(options.BaseUrl)
            ? ArticleServiceOptions.DefaultBaseUrl
            : options.BaseUrl;

        client.BaseAddress = new Uri(baseUrl, UriKind.Absolute);
    })
    .AddStandardResilienceHandler(options =>
    {
        // Creating or deleting an article must not be replayed after an ambiguous failure.
        options.Retry.DisableForUnsafeHttpMethods();
    });

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error");
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseStaticFiles();
app.UseAntiforgery();

app.MapGet("/storage/images/{id:guid}", async (Guid id, StorageServiceClient storage, HttpContext context) =>
{
    HttpResponseMessage response;

    try
    {
        response = await storage.GetImageAsync(id, context.RequestAborted);
    }
    catch (HttpRequestException)
    {
        context.Response.StatusCode = StatusCodes.Status502BadGateway;
        return;
    }

    using var _ = response;

    if (!response.IsSuccessStatusCode)
    {
        context.Response.StatusCode = (int)response.StatusCode;
        return;
    }

    var contentType = response.Content.Headers.ContentType?.MediaType;
    if (!StorageServiceClient.IsSupportedImageType(contentType))
    {
        context.Response.StatusCode = StatusCodes.Status415UnsupportedMediaType;
        return;
    }

    context.Response.ContentType = contentType;
    context.Response.Headers.XContentTypeOptions = "nosniff";
    context.Response.Headers.ContentSecurityPolicy = "sandbox";
    await response.Content.CopyToAsync(context.Response.Body, context.RequestAborted);
});

app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();

public partial class Program
{
}