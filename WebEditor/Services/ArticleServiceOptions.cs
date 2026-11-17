namespace WebEditor.Services;

public sealed class ArticleServiceOptions
{
    public const string SectionName = "ArticleService";

    /// <summary>Absolute http(s) URL of the ArticleService. Required.</summary>
    public string BaseUrl { get; set; } = string.Empty;

    /// <summary>Tenant that owns the articles. Required.</summary>
    public Guid TenantId { get; set; }
}
