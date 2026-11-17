using Polly;

namespace WebEditor.Services;

/// <summary>
/// Translates resilience-pipeline failures (timeouts, open circuit) into <see cref="HttpRequestException"/>
/// so callers only need to handle one failure type for remote service calls.
/// </summary>
internal static class ServiceCallGuard
{
    public static async Task<T> ExecuteAsync<T>(string serviceName, Func<Task<T>> call, CancellationToken cancellationToken)
    {
        try
        {
            return await call();
        }
        catch (ExecutionRejectedException ex)
        {
            throw new HttpRequestException($"{serviceName} is temporarily unavailable: {ex.Message}", ex);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            throw new HttpRequestException($"{serviceName} did not respond in time.", ex);
        }
        catch (System.Text.Json.JsonException ex)
        {
            throw new HttpRequestException($"{serviceName} returned an invalid response.", ex);
        }
    }

    public static async Task ExecuteAsync(string serviceName, Func<Task> call, CancellationToken cancellationToken)
    {
        await ExecuteAsync(
            serviceName,
            async () =>
            {
                await call();
                return true;
            },
            cancellationToken);
    }
}
