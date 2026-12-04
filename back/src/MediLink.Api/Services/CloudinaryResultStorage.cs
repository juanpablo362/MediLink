using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace MediLink.Api.Services;

public sealed class CloudinaryResultStorage(IConfiguration config, IHttpClientFactory clients, TimeProvider clock)
{
    public const string KeyPrefix = "cloudinary:";
    private const string DeliveryType = "authenticated";
    private const int MaxUploadBytes = 100_000_000;

    public bool Enabled => string.Equals(config["Storage:Provider"], "Cloudinary", StringComparison.OrdinalIgnoreCase);

    private string Setting(string key) => config[$"Cloudinary:{key}"] is { Length: > 0 } value
        && !string.IsNullOrWhiteSpace(value)
        ? value : throw new InvalidOperationException($"Define Cloudinary__{key}.");

    private string CloudName
    {
        get
        {
            var name = Setting("CloudName");
            return name.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_')
                ? name : throw new InvalidOperationException("Cloudinary__CloudName inválido.");
        }
    }

    public async Task Upload(string id, Stream source, long size, CancellationToken ct)
    {
        if (size > MaxUploadBytes)
            throw new ApiException(413, "El archivo supera los 100 MB admitidos por esta integración.");

        using var content = new MultipartFormDataContent();
        AddSignedFields(content, id, upload: true);
        content.Add(new StreamContent(source), "file", id);
        using var response = await Post("upload", content, ct);
        EnsureSuccess(response);
    }

    public async Task<Stream> Open(string id, CancellationToken ct)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(id + Setting("ApiSecret")));
        var signature = Convert.ToBase64String(hash)[..8].Replace('+', '-').Replace('/', '_');
        using var client = clients.CreateClient("Cloudinary");
        using var response = await client.GetAsync(
            $"https://res.cloudinary.com/{CloudName}/raw/{DeliveryType}/s--{signature}--/{id}",
            HttpCompletionOption.ResponseHeadersRead, ct);
        if (response.StatusCode == HttpStatusCode.NotFound) throw ApiException.NotFound();
        EnsureSuccess(response);

        // Use a seekable stream to preserve range requests and avoid buffering studies in memory.
        var target = new FileStream(Path.Combine(Path.GetTempPath(), Path.GetRandomFileName()),
            FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 81920,
            FileOptions.Asynchronous | FileOptions.DeleteOnClose);
        try
        {
            await response.Content.CopyToAsync(target, ct);
            target.Position = 0;
            return target;
        }
        catch
        {
            await target.DisposeAsync();
            throw;
        }
    }

    public async Task Delete(string id, CancellationToken ct)
    {
        using var content = new MultipartFormDataContent();
        AddSignedFields(content, id, upload: false);
        using var response = await Post("destroy", content, ct);
        EnsureSuccess(response);
    }

    private async Task<HttpResponseMessage> Post(string action, HttpContent content, CancellationToken ct)
    {
        using var client = clients.CreateClient("Cloudinary");
        return await client.PostAsync($"https://api.cloudinary.com/v1_1/{CloudName}/raw/{action}", content, ct);
    }

    private void AddSignedFields(MultipartFormDataContent content, string id, bool upload)
    {
        var timestamp = clock.GetUtcNow().ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        var fields = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["public_id"] = id,
            ["timestamp"] = timestamp,
            ["type"] = DeliveryType
        };
        if (upload) fields["overwrite"] = "false";
        else fields["invalidate"] = "true";

        var payload = string.Join("&", fields.Select(field => $"{field.Key}={field.Value}"));
        var signature = SHA256.HashData(Encoding.UTF8.GetBytes(payload + Setting("ApiSecret")));
        foreach (var (key, value) in fields) content.Add(new StringContent(value), key);
        content.Add(new StringContent(Setting("ApiKey")), "api_key");
        content.Add(new StringContent(Convert.ToHexStringLower(signature)), "signature");
    }

    private static void EnsureSuccess(HttpResponseMessage response)
    {
        if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge)
            throw new ApiException(413, "El archivo supera el límite de almacenamiento remoto.");
        if (!response.IsSuccessStatusCode)
            throw new ApiException(502, "El almacenamiento remoto no pudo completar la operación.");
    }
}
