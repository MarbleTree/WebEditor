using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using WebEditor.Models;
using WebEditor.Services;

namespace WebEditor.Tests;

public class HtmlSafetyTests
{
    [Theory]
    [InlineData("#fff")]
    [InlineData("#FFAA00")]
    [InlineData("#ff000080")]
    [InlineData("red")]
    [InlineData("rgb(255, 0, 0)")]
    [InlineData("rgba(0,0,0,0.5)")]
    [InlineData("hsl(120 50% 50%)")]
    public void Css_colors_accept_common_formats(string value)
    {
        Assert.Equal(value, HtmlSafety.SanitizeCssColor(value));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("red\" onmouseover=\"alert(1)")]
    [InlineData("red;background:url(javascript:alert(1))")]
    [InlineData("url(javascript:alert(1))")]
    [InlineData("expression(alert(1))")]
    [InlineData("#12")]
    [InlineData("#gggggg")]
    [InlineData("rgb(1,2,3);color:red")]
    public void Css_colors_reject_injection_attempts(string? value)
    {
        Assert.Null(HtmlSafety.SanitizeCssColor(value));
    }

    [Theory]
    [InlineData("https://example.com/a?b=c")]
    [InlineData("HTTP://example.com")]
    [InlineData("mailto:user@example.com")]
    [InlineData("tel:+15551234567")]
    [InlineData("/relative/path")]
    [InlineData("#anchor")]
    public void Link_urls_accept_safe_schemes_and_relative_urls(string value)
    {
        Assert.Equal(value, HtmlSafety.SanitizeLinkUrl(value));
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("  JaVaScRiPt:alert(1)")]
    [InlineData("java\tscript:alert(1)")]
    [InlineData("vbscript:msgbox(1)")]
    [InlineData("data:text/html,<script>alert(1)</script>")]
    [InlineData("data:image/png;base64,AAAA")]
    [InlineData("")]
    [InlineData(null)]
    public void Link_urls_reject_dangerous_schemes(string? value)
    {
        Assert.Null(HtmlSafety.SanitizeLinkUrl(value));
    }

    [Theory]
    [InlineData("https://example.com/a.png")]
    [InlineData("/storage/images/33333333-3333-3333-3333-333333333333")]
    [InlineData("data:image/png;base64,iVBORw0KGgo=")]
    [InlineData("data:image/webp;base64,AAAA")]
    public void Image_urls_accept_http_relative_and_raster_data_uris(string value)
    {
        Assert.Equal(value, HtmlSafety.SanitizeImageUrl(value));
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:image/svg+xml;base64,AAAA")]
    [InlineData("data:text/html;base64,AAAA")]
    [InlineData("data:image/png;base64,AAAA\"onerror=\"alert(1)")]
    [InlineData("mailto:user@example.com")]
    public void Image_urls_reject_unsafe_sources(string value)
    {
        Assert.Null(HtmlSafety.SanitizeImageUrl(value));
    }
}

public class HomePreviewSanitizationTests
{
    [Fact]
    public async Task Preview_neutralizes_malicious_document_values_and_keeps_safe_ones()
    {
        var content = JsonSerializer.Serialize(new
        {
            schema = "we-content",
            version = 1,
            meta = new { title = "t" },
            blocks = new object[]
            {
                new
                {
                    id = "b1",
                    type = "paragraph",
                    content = new object[]
                    {
                        new { text = "evil", marks = new object[] { new { type = "link", href = "javascript:alert(1)" } } },
                        new { text = "good", marks = new object[] { new { type = "link", href = "https://example.com/" } } }
                    }
                },
                new
                {
                    id = "b2",
                    type = "table",
                    rows = new[] { new[] { new[] { new { text = "cell" } } } },
                    cellBorderColor = "red\" onmouseover=\"alert(1)",
                    cellStyles = new[] { new[] { new { backgroundColor = "#ff0000" } } }
                },
                new
                {
                    id = "b3",
                    type = "table",
                    rows = new[] { new[] { new[] { new { text = "cell" } } } },
                    cellBorderColor = "#00ff00",
                    cellStyles = new[] { new[] { new { backgroundColor = "red\"><img src=x onerror=alert(1)>" } } }
                },
                new { id = "b4", type = "attachment", src = "javascript:alert(1)" },
                new { id = "b5", type = "attachment", src = "https://example.com/safe.png" }
            }
        });

        var html = await GetHomeHtmlAsync(content);

        Assert.DoesNotContain("href=\"javascript:", html);
        Assert.DoesNotContain("src=\"javascript:", html);
        Assert.DoesNotContain("onmouseover=\"alert", html);
        Assert.DoesNotContain("<img src=x", html);
        Assert.Contains("href=\"https://example.com/\"", html);
        Assert.Contains("src=\"https://example.com/safe.png\"", html);
        Assert.Contains("background-color:#ff0000", html);
        Assert.Contains("border-color:#00ff00", html);
    }

    private static async Task<string> GetHomeHtmlAsync(string content)
    {
        var article = new ArticleModel { Id = 1, Title = "Test", Content = content, DateUpdated = DateTime.UtcNow };
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IArticleService>(new StubArticleService(article));
        }));
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadAsStringAsync();
    }

    private sealed class StubArticleService(ArticleModel article) : IArticleService
    {
        public Task<List<ArticleModel>> GetArticlesAsync(Guid? tenantId = null, CancellationToken cancellationToken = default) =>
            Task.FromResult(new List<ArticleModel> { article });

        public Task<ArticleModel> GetArticleAsync(long id, CancellationToken cancellationToken = default) => Task.FromResult(article);

        public Task DeleteArticleAsync(long id, CancellationToken cancellationToken = default) => Task.CompletedTask;

        public Task<ArticleModel> CreateArticleAsync(ArticleCreateModel article, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }
}
