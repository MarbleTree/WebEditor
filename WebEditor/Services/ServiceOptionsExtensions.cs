using Microsoft.Extensions.Options;

namespace WebEditor.Services;

public static class ServiceOptionsExtensions
{
    /// <summary>
    /// Binds <see cref="ArticleServiceOptions"/> and <see cref="StorageServiceOptions"/> and validates them
    /// when the host starts, so a bad configuration fails immediately instead of on the first request.
    /// </summary>
    public static IServiceCollection AddWebEditorServiceOptions(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<ArticleServiceOptions>()
            .Bind(configuration.GetSection(ArticleServiceOptions.SectionName))
            .ValidateOnStart();
        services.AddOptions<StorageServiceOptions>()
            .Bind(configuration.GetSection(StorageServiceOptions.SectionName))
            .ValidateOnStart();

        services.AddSingleton<IValidateOptions<ArticleServiceOptions>, ArticleServiceOptionsValidator>();
        services.AddSingleton<IValidateOptions<StorageServiceOptions>, StorageServiceOptionsValidator>();

        return services;
    }
}
