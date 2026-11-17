using System.Net;
using System.Text;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Polly.CircuitBreaker;
using WebEditor.Models;
using WebEditor.Services;

namespace WebEditor.Tests;

public class ServiceClientErrorHandlingTests
{
    private static readonly Guid Tenant = Guid.Parse("11111111-1111-1111-1111-111111111111");

    [Fact]
    public async Task Failure_status_throws_HttpRequestException_with_status_code_and_body()
    {
        var service = CreateService(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError) { Content = new StringContent("boom") });

        var ex = await Assert.ThrowsAsync<HttpRequestException>(() => service.GetArticleAsync(1));

        Assert.Equal(HttpStatusCode.InternalServerError, ex.StatusCode);
        Assert.Contains("500", ex.Message);
        Assert.Contains("boom", ex.Message);
    }

    [Fact]
    public async Task Responses_are_disposed_after_success_and_failure()
    {
        var tracked = new List<TrackingContent>();
        var service = CreateService(request =>
        {
            var content = new TrackingContent(request.Method == HttpMethod.Get ? "{\"id\":1,\"title\":\"A\"}" : "failure");
            tracked.Add(content);
            return new HttpResponseMessage(request.Method == HttpMethod.Get ? HttpStatusCode.OK : HttpStatusCode.BadRequest) { Content = content };
        });

        await service.GetArticleAsync(1);
        await Assert.ThrowsAsync<HttpRequestException>(() => service.DeleteArticleAsync(1));

        Assert.Equal(2, tracked.Count);
        Assert.All(tracked, content => Assert.True(content.IsDisposed));
    }

    [Fact]
    public async Task Timeout_without_caller_cancellation_becomes_HttpRequestException()
    {
        var service = CreateService(_ => throw new TaskCanceledException("timed out"));

        var ex = await Assert.ThrowsAsync<HttpRequestException>(() => service.GetArticlesAsync());

        Assert.Contains("did not respond in time", ex.Message);
    }

    [Fact]
    public async Task Caller_cancellation_is_not_translated()
    {
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();
        var service = CreateService(_ => throw new TaskCanceledException());

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => service.GetArticlesAsync(cancellationToken: cts.Token));
    }

    [Fact]
    public async Task Open_circuit_becomes_HttpRequestException()
    {
        var service = CreateService(_ => throw new BrokenCircuitException());

        var ex = await Assert.ThrowsAsync<HttpRequestException>(() => service.GetArticleAsync(1));

        Assert.Contains("temporarily unavailable", ex.Message);
    }

    [Fact]
    public async Task Malformed_json_becomes_HttpRequestException()
    {
        var service = CreateService(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("{not json", Encoding.UTF8, "application/json")
        });

        var ex = await Assert.ThrowsAsync<HttpRequestException>(() => service.GetArticleAsync(1));

        Assert.Contains("invalid response", ex.Message);
    }

    [Fact]
    public async Task Storage_download_translates_timeouts()
    {
        var client = new StorageServiceClient(
            new HttpClient(new StubHandler(_ => throw new TaskCanceledException())) { BaseAddress = new Uri("https://storage.test") },
            Microsoft.Extensions.Options.Options.Create(new StorageServiceOptions { TenantId = Tenant }));

        await Assert.ThrowsAsync<HttpRequestException>(() => client.GetImageAsync(Guid.NewGuid()));
    }

    [Fact]
    public async Task Create_article_is_not_retried_after_a_server_error()
    {
        var attempts = 0;
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.AddHttpClient<IArticleService, ArticleServiceClient>()
                .ConfigurePrimaryHttpMessageHandler(() => new StubHandler(_ =>
                {
                    Interlocked.Increment(ref attempts);
                    return new HttpResponseMessage(HttpStatusCode.InternalServerError);
                }));
        }));
        var service = factory.Services.GetRequiredService<IArticleService>();

        await Assert.ThrowsAsync<HttpRequestException>(() => service.CreateArticleAsync(new ArticleCreateModel { TenantId = Tenant, Title = "t", Content = "{}" }));

        Assert.Equal(1, attempts);
    }

    private static ArticleServiceClient CreateService(Func<HttpRequestMessage, HttpResponseMessage> respond) =>
        new(new HttpClient(new StubHandler(respond)) { BaseAddress = new Uri("http://localhost:32768") });

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(respond(request));
    }

    private sealed class TrackingContent(string value) : StringContent(value, Encoding.UTF8, "application/json")
    {
        public bool IsDisposed { get; private set; }

        protected override void Dispose(bool disposing)
        {
            IsDisposed = true;
            base.Dispose(disposing);
        }
    }
}
