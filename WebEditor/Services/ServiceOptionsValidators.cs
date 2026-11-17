using Microsoft.Extensions.Options;

namespace WebEditor.Services;

public sealed class ArticleServiceOptionsValidator : IValidateOptions<ArticleServiceOptions>
{
    public ValidateOptionsResult Validate(string? name, ArticleServiceOptions options)
    {
        var failures = new List<string>();

        ServiceOptionsValidation.RequireHttpUrl(failures, $"{ArticleServiceOptions.SectionName}:{nameof(options.BaseUrl)}", options.BaseUrl);
        ServiceOptionsValidation.RequireGuid(failures, $"{ArticleServiceOptions.SectionName}:{nameof(options.TenantId)}", options.TenantId);

        return failures.Count > 0 ? ValidateOptionsResult.Fail(failures) : ValidateOptionsResult.Success;
    }
}

public sealed class StorageServiceOptionsValidator(IOptions<ArticleServiceOptions> articleOptions) : IValidateOptions<StorageServiceOptions>
{
    public ValidateOptionsResult Validate(string? name, StorageServiceOptions options)
    {
        var failures = new List<string>();

        ServiceOptionsValidation.RequireHttpUrl(failures, $"{StorageServiceOptions.SectionName}:{nameof(options.BaseUrl)}", options.BaseUrl);
        ServiceOptionsValidation.RequireGuid(failures, $"{StorageServiceOptions.SectionName}:{nameof(options.TenantId)}", options.TenantId);
        ServiceOptionsValidation.RequireGuid(failures, $"{StorageServiceOptions.SectionName}:{nameof(options.AttachmentFolderId)}", options.AttachmentFolderId);

        if (options.MaxImageBytes <= 0)
        {
            failures.Add($"{StorageServiceOptions.SectionName}:{nameof(options.MaxImageBytes)} must be greater than zero.");
        }

        if (options.TenantId != Guid.Empty
            && TryGetArticleTenantId(out var articleTenantId)
            && articleTenantId != Guid.Empty
            && articleTenantId != options.TenantId)
        {
            failures.Add($"{StorageServiceOptions.SectionName}:{nameof(options.TenantId)} must match {ArticleServiceOptions.SectionName}:{nameof(ArticleServiceOptions.TenantId)}.");
        }

        return failures.Count > 0 ? ValidateOptionsResult.Fail(failures) : ValidateOptionsResult.Success;
    }

    private bool TryGetArticleTenantId(out Guid tenantId)
    {
        try
        {
            tenantId = articleOptions.Value.TenantId;
            return true;
        }
        catch (OptionsValidationException)
        {
            // The ArticleService section reports its own failures; skip the cross-check.
            tenantId = Guid.Empty;
            return false;
        }
    }
}

internal static class ServiceOptionsValidation
{
    public static void RequireHttpUrl(List<string> failures, string key, string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            failures.Add($"{key} is required.");
        }
        else if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
        {
            failures.Add($"{key} must be an absolute http(s) URL, but was '{value}'.");
        }
    }

    public static void RequireGuid(List<string> failures, string key, Guid value)
    {
        if (value == Guid.Empty)
        {
            failures.Add($"{key} is required and must not be an empty GUID.");
        }
    }
}
