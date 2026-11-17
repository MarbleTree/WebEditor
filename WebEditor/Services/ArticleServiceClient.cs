using System.Net.Http.Json;
using WebEditor.Models;

namespace WebEditor.Services;

public sealed class ArticleServiceClient(HttpClient httpClient) : IArticleService
{
    private const string ServiceName = "ArticleService";

    public Task<List<ArticleModel>> GetArticlesAsync(Guid? tenantId = null, CancellationToken cancellationToken = default)
    {
        var path = "/api/Articles";

        if (tenantId.HasValue)
        {
            path = $"{path}?tenantId={tenantId.Value:D}";
        }

        return ServiceCallGuard.ExecuteAsync(ServiceName, async () =>
        {
            using var response = await httpClient.GetAsync(path, cancellationToken);
            await EnsureSuccessAsync(response, "list", cancellationToken);

            var articles = await response.Content.ReadFromJsonAsync<List<ArticleModel>>(cancellationToken);

            return articles ?? [];
        }, cancellationToken);
    }

    public Task<ArticleModel> GetArticleAsync(long id, CancellationToken cancellationToken = default)
    {
        return ServiceCallGuard.ExecuteAsync(ServiceName, async () =>
        {
            using var response = await httpClient.GetAsync($"/api/Articles/{id}", cancellationToken);
            await EnsureSuccessAsync(response, "get", cancellationToken);

            var article = await response.Content.ReadFromJsonAsync<ArticleModel>(cancellationToken);

            return article ?? throw new InvalidOperationException("ArticleService returned an empty article response.");
        }, cancellationToken);
    }

    public Task DeleteArticleAsync(long id, CancellationToken cancellationToken = default)
    {
        return ServiceCallGuard.ExecuteAsync(ServiceName, async () =>
        {
            using var response = await httpClient.DeleteAsync($"/api/Articles/{id}", cancellationToken);
            await EnsureSuccessAsync(response, "delete", cancellationToken);
        }, cancellationToken);
    }

    public Task<ArticleModel> CreateArticleAsync(
        ArticleCreateModel article,
        CancellationToken cancellationToken = default)
    {
        return ServiceCallGuard.ExecuteAsync(ServiceName, async () =>
        {
            using var response = await httpClient.PostAsJsonAsync(
                "/api/Articles",
                article,
                cancellationToken);
            await EnsureSuccessAsync(response, "create", cancellationToken);

            var created = await response.Content.ReadFromJsonAsync<ArticleModel>(cancellationToken);

            return created ?? throw new InvalidOperationException("ArticleService returned an empty response.");
        }, cancellationToken);
    }

    private static async Task EnsureSuccessAsync(HttpResponseMessage response, string operation, CancellationToken cancellationToken)
    {
        if (response.IsSuccessStatusCode)
        {
            return;
        }

        var errorBody = await response.Content.ReadAsStringAsync(cancellationToken);
        throw new HttpRequestException(
            $"{ServiceName} {operation} failed with {(int)response.StatusCode} ({response.StatusCode}). Body: {errorBody}",
            inner: null,
            response.StatusCode);
    }
}
