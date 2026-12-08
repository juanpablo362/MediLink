using System.Net.Mail;

namespace MediLink.Api.Services;

public sealed class BrevoEmail(HttpClient client, IConfiguration config, ILogger<BrevoEmail> logger)
{
    public async Task SendResults(string recipient, string token, CancellationToken ct)
    {
        var key = config["Brevo:ApiKey"];
        var sender = config["Brevo:SenderEmail"];
        if (string.IsNullOrWhiteSpace(key) || !IsEmail(sender) ||
            !Uri.TryCreate(config["Brevo:PublicWebUrl"], UriKind.Absolute, out var web) ||
            web.Scheme != Uri.UriSchemeHttps || web.UserInfo.Length != 0 ||
            web.Query.Length != 0 || web.Fragment.Length != 0 || web.AbsolutePath != "/")
            throw new ApiException(503, "El envío de correo aún no está configurado.");

        var link = new Uri(web, $"r/{token}");
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.brevo.com/v3/smtp/email");
        request.Headers.Add("api-key", key.Trim());
        request.Content = JsonContent.Create(new
        {
            sender = new { email = sender, name = config["Brevo:SenderName"] ?? "MediLink" },
            to = new[] { new { email = recipient } },
            subject = "Tus resultados de laboratorio están disponibles",
            textContent = $"Consulta tus resultados con este enlace temporal:\n\n{link}\n\nSi no esperabas este mensaje, puedes ignorarlo."
        });

        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (response.StatusCode == System.Net.HttpStatusCode.Created) return;
            logger.LogWarning("Brevo rechazó un envío de resultados. Código HTTP: {Status}", (int)response.StatusCode);
            throw new ApiException(502, "El proveedor no aceptó el correo. Intenta de nuevo más tarde.");
        }
        catch (Exception error) when (error is HttpRequestException || (error is OperationCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("No se pudo confirmar el envío con Brevo. Error: {ErrorType}", error.GetType().Name);
            throw new ApiException(502, "No se pudo confirmar el envío. Revisa su estado antes de volver a enviarlo.");
        }
    }

    public static bool IsEmail(string? value) =>
        !string.IsNullOrWhiteSpace(value) && MailAddress.TryCreate(value, out var address) && address.Address == value;
}
