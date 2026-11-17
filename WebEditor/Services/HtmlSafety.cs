using System.Text.RegularExpressions;

namespace WebEditor.Services;

/// <summary>
/// Validates untrusted document values before they are written into generated HTML.
/// Each method returns the trimmed value when it is safe, otherwise null.
/// </summary>
public static partial class HtmlSafety
{
    private static readonly string[] AllowedLinkSchemes = ["http", "https", "mailto", "tel"];
    private static readonly string[] AllowedImageSchemes = ["http", "https"];

    public static string? SanitizeCssColor(string? value)
    {
        var trimmed = value?.Trim();

        if (string.IsNullOrEmpty(trimmed) || trimmed.Length > 64)
        {
            return null;
        }

        return HexColorPattern().IsMatch(trimmed)
            || NamedColorPattern().IsMatch(trimmed)
            || FunctionalColorPattern().IsMatch(trimmed)
            ? trimmed
            : null;
    }

    public static string? SanitizeLinkUrl(string? value) => SanitizeUrl(value, AllowedLinkSchemes, allowImageDataUri: false);

    public static string? SanitizeImageUrl(string? value) => SanitizeUrl(value, AllowedImageSchemes, allowImageDataUri: true);

    private static string? SanitizeUrl(string? value, string[] allowedSchemes, bool allowImageDataUri)
    {
        var trimmed = value?.Trim();

        if (string.IsNullOrEmpty(trimmed) || trimmed.Any(char.IsControl))
        {
            return null;
        }

        var schemeMatch = SchemePattern().Match(trimmed);

        if (!schemeMatch.Success)
        {
            return trimmed;
        }

        var scheme = schemeMatch.Groups[1].Value.ToLowerInvariant();

        if (allowedSchemes.Contains(scheme))
        {
            return trimmed;
        }

        return allowImageDataUri && DataImagePattern().IsMatch(trimmed) ? trimmed : null;
    }

    [GeneratedRegex(@"^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")]
    private static partial Regex HexColorPattern();

    [GeneratedRegex(@"^[a-zA-Z]{3,32}$")]
    private static partial Regex NamedColorPattern();

    [GeneratedRegex(@"^(?:rgb|rgba|hsl|hsla)\(\s*[0-9.]+%?(?:\s*[,/\s]\s*[0-9.]+%?){2,3}\s*\)$", RegexOptions.IgnoreCase)]
    private static partial Regex FunctionalColorPattern();

    [GeneratedRegex(@"^([a-zA-Z][a-zA-Z0-9+.\-]*):")]
    private static partial Regex SchemePattern();

    [GeneratedRegex(@"^data:image/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$", RegexOptions.IgnoreCase)]
    private static partial Regex DataImagePattern();
}
