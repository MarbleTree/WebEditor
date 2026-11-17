using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using WebEditor.Services;

namespace WebEditor.Tests;

public class ServiceOptionsValidationTests
{
    private static readonly Guid Tenant = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid Folder = Guid.Parse("22222222-2222-2222-2222-222222222222");

    private static ArticleServiceOptions ValidArticle() => new() { BaseUrl = "http://articles.test", TenantId = Tenant };

    private static StorageServiceOptions ValidStorage() => new() { BaseUrl = "https://storage.test", TenantId = Tenant, AttachmentFolderId = Folder };

    private static ValidateOptionsResult ValidateStorage(StorageServiceOptions storage, ArticleServiceOptions? article = null) =>
        new StorageServiceOptionsValidator(Options.Create(article ?? ValidArticle())).Validate(null, storage);

    [Fact]
    public void Valid_options_pass()
    {
        Assert.True(new ArticleServiceOptionsValidator().Validate(null, ValidArticle()).Succeeded);
        Assert.True(ValidateStorage(ValidStorage()).Succeeded);
    }

    [Fact]
    public void Defaults_are_not_silently_valid()
    {
        Assert.True(new ArticleServiceOptionsValidator().Validate(null, new ArticleServiceOptions()).Failed);
        Assert.True(ValidateStorage(new StorageServiceOptions()).Failed);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("not a url")]
    [InlineData("/relative/path")]
    [InlineData("ftp://articles.test")]
    public void Article_BaseUrl_must_be_an_absolute_http_url(string baseUrl)
    {
        var options = ValidArticle();
        options.BaseUrl = baseUrl;

        var result = new ArticleServiceOptionsValidator().Validate(null, options);

        Assert.True(result.Failed);
        Assert.Contains("ArticleService:BaseUrl", result.FailureMessage);
    }

    [Fact]
    public void Article_TenantId_is_required()
    {
        var options = ValidArticle();
        options.TenantId = Guid.Empty;

        var result = new ArticleServiceOptionsValidator().Validate(null, options);

        Assert.Contains("ArticleService:TenantId", result.FailureMessage);
    }

    [Fact]
    public void Storage_reports_every_failure()
    {
        var result = ValidateStorage(new StorageServiceOptions { BaseUrl = "nope", MaxImageBytes = 0 });

        Assert.Equal(4, result.Failures!.Count());
        Assert.Contains(result.Failures!, failure => failure.StartsWith("StorageService:BaseUrl", StringComparison.Ordinal));
        Assert.Contains(result.Failures!, failure => failure.StartsWith("StorageService:TenantId", StringComparison.Ordinal));
        Assert.Contains(result.Failures!, failure => failure.StartsWith("StorageService:AttachmentFolderId", StringComparison.Ordinal));
        Assert.Contains(result.Failures!, failure => failure.StartsWith("StorageService:MaxImageBytes", StringComparison.Ordinal));
    }

    [Fact]
    public void Storage_tenant_must_match_article_tenant()
    {
        var storage = ValidStorage();
        storage.TenantId = Guid.NewGuid();

        var result = ValidateStorage(storage);

        Assert.True(result.Failed);
        Assert.Contains("must match ArticleService:TenantId", result.FailureMessage);
    }

    [Fact]
    public void Storage_tenant_check_is_skipped_when_article_options_are_invalid()
    {
        var articleOptions = new ThrowingOptions<ArticleServiceOptions>();

        var result = new StorageServiceOptionsValidator(articleOptions).Validate(null, ValidStorage());

        Assert.True(result.Succeeded);
    }

    [Fact]
    public void Host_starts_with_the_shipped_configuration()
    {
        using var factory = new WebApplicationFactory<Program>();

        using var client = factory.CreateClient();

        Assert.NotNull(client);
    }

    [Theory]
    [InlineData("ArticleService:BaseUrl", "not a url")]
    [InlineData("ArticleService:TenantId", "00000000-0000-0000-0000-000000000000")]
    [InlineData("StorageService:AttachmentFolderId", "00000000-0000-0000-0000-000000000000")]
    [InlineData("StorageService:TenantId", "99999999-9999-9999-9999-999999999999")]
    public void Host_fails_fast_when_configuration_is_invalid(string key, string value)
    {
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, configuration) =>
                configuration.AddInMemoryCollection(new Dictionary<string, string?> { [key] = value })));

        var exception = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        Assert.Contains(key, Flatten(exception));
    }

    private static string Flatten(Exception exception)
    {
        var messages = new List<string>();

        for (var current = exception; current is not null; current = current.InnerException!)
        {
            messages.Add(current.Message);

            if (current.InnerException is null)
            {
                break;
            }
        }

        return string.Join(Environment.NewLine, messages);
    }

    private sealed class ThrowingOptions<T> : IOptions<T>
        where T : class
    {
        public T Value => throw new OptionsValidationException(string.Empty, typeof(T), ["invalid"]);
    }
}
