namespace WebEditor.Services;

public sealed class StorageServiceOptions
{
    public const string SectionName = "StorageService";

    /// <summary>Absolute http(s) URL of the StorageService. Required.</summary>
    public string BaseUrl { get; set; } = string.Empty;

    /// <summary>Tenant used for uploads; must match <see cref="ArticleServiceOptions.TenantId"/>. Required.</summary>
    public Guid TenantId { get; set; }

    /// <summary>Existing StorageService folder that receives uploaded images. Required.</summary>
    public Guid AttachmentFolderId { get; set; }

    /// <summary>Maximum accepted image size in bytes. Must be greater than zero.</summary>
    public long MaxImageBytes { get; set; } = 30 * 1024 * 1024;
}
