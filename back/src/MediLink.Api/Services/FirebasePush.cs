using System.Net;
using System.Net.Http.Headers;
using Google.Apis.Auth.OAuth2;
using MediLink.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace MediLink.Api.Services;

public interface IPushSender
{
    bool Enabled { get; }
    Task<HttpStatusCode> Send(string fid, string deliveryId, CancellationToken ct);
}

public sealed class FirebasePush(IConfiguration config, IHttpClientFactory clients) : IPushSender
{
    private readonly Lazy<GoogleCredential> credential = new(() =>
        CredentialFactory.FromJson<ServiceAccountCredential>(config["Firebase:ServiceAccountJson"]!)
            .ToGoogleCredential().CreateScoped("https://www.googleapis.com/auth/firebase.messaging"));

    public bool Enabled => !string.IsNullOrWhiteSpace(config["Firebase:ProjectId"])
        && !string.IsNullOrWhiteSpace(config["Firebase:ServiceAccountJson"]);

    public async Task<HttpStatusCode> Send(string fid, string deliveryId, CancellationToken ct)
    {
        using var client = clients.CreateClient("FirebasePush");
        var project = Uri.EscapeDataString(config["Firebase:ProjectId"]!);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"https://fcm.googleapis.com/v1/projects/{project}/messages:send")
        {
            Content = JsonContent.Create(new { message = new
            {
                fid,
                notification = new { title = "MediLink", body = "Tienes una novedad en MediLink." },
                android = new { ttl = "3600s", notification = new { tag = deliveryId } }
            } })
        };
        var token = await credential.Value.UnderlyingCredential.GetAccessTokenForRequestAsync(cancellationToken: ct);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        return response.StatusCode;
    }
}

public sealed class EnviosPushWorker(IServiceScopeFactory scopes, IPushSender push, TimeProvider clock,
    ILogger<EnviosPushWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!push.Enabled) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (await timer.WaitForNextTickAsync(ct))
        {
            try
            {
                for (var i = 0; i < 20 && await Dispatch(ct); i++) { }
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                logger.LogWarning("No se pudo procesar la cola de avisos push ({ErrorType})", ex.GetType().Name);
            }
        }
    }

    private async Task<bool> Dispatch(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<MediLinkDbContext>();
        var now = clock.GetUtcNow().UtcDateTime;
        var ready = db.EnviosPush.Where(x => x.ProximoIntento <= now);
        var job = await ready.AsNoTracking().OrderBy(x => x.ProximoIntento).ThenBy(x => x.Id).FirstOrDefaultAsync(ct);
        if (job is null) return false;

        // Claim the row before contacting FCM so multiple App Service workers do not send it concurrently.
        var row = db.EnviosPush.Where(x => x.Id == job.Id);
        var claimed = await ready.Where(x => x.Id == job.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.ProximoIntento, now.AddMinutes(2)), ct);
        if (claimed == 0) return true;

        var current = job.FechaCierre >= now.AddDays(-1) && await db.DispositivosPush.AnyAsync(x =>
            x.Fid == job.Fid && x.CuentaId == job.CuentaId && x.SecurityStamp == job.SecurityStamp
            && x.Cuenta.Activo && x.Cuenta.Rol == "paciente" && x.Cuenta.SecurityStamp == job.SecurityStamp
            && db.Ordenes.Any(o => o.Id == job.OrdenId && o.PacienteId == x.Cuenta.PacienteId
                && o.Estado == "cerrada" && o.FechaCierre == job.FechaCierre), ct);

        if (current)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(15));
            var status = await push.Send(job.Fid, job.Id, timeout.Token);
            if ((int)status >= 400) logger.LogWarning("Firebase respondió HTTP {Status} al procesar un aviso", (int)status);
            if (!((int)status is >= 200 and < 300 || status is HttpStatusCode.NotFound or HttpStatusCode.BadRequest))
                return true;
        }
        await row.ExecuteDeleteAsync(ct);
        return true;
    }
}
