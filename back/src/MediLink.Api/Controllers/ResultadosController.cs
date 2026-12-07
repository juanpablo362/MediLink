using System.ComponentModel.DataAnnotations;
using MediLink.Api.Contracts;
using MediLink.Api.Data;
using MediLink.Api.Domain;
using MediLink.Api.Security;
using MediLink.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace MediLink.Api.Controllers;

[ApiController, Route("api/v1/resultados")]
public sealed class ResultadosController(MediLinkDbContext db, TimeProvider clock, ResultStorage storage, CurrentAccess access) : ControllerBase
{
    [HttpGet("contacto"), AllowAnonymous, EnableRateLimiting("public")]
    public async Task<IActionResult> Contact(CancellationToken ct) => Ok(await db.Instituciones.AsNoTracking()
        .Select(x => new { x.Nombre, x.Telefono, x.Correo }).SingleAsync(ct));

    [HttpGet("{token}"), AllowAnonymous, EnableRateLimiting("public")]
    public async Task<ActionResult<ResultadosDto>> Resolve([StringLength(100)] string token, CancellationToken ct)
        => await ResolveResults(token, ct);

    [HttpPost("consulta")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult<ResultadosDto>> Consult([FromBody] ConsultaResultados request, CancellationToken ct)
        => await ResolveResults(request.Token, ct);

    private async Task<ResultadosDto> ResolveResults(string token, CancellationToken ct)
    {
        var link = await ResolveLink(token, ct);
        return await ResultsFor(link.PacienteId, link.Expira, Orders(link), ct);
    }

    [HttpGet("cuenta"), Authorize(Roles = "paciente")]
    public async Task<ActionResult<ResultadosDto>> ResolveAccount([FromQuery] bool incluirPendientes, CancellationToken ct)
    {
        var patientId = await PatientId(ct);
        var orders = incluirPendientes
            ? PatientOrders(patientId).Where(x => x.Estado == "abierta" || x.Estado == "cerrada")
            : ClosedOrders(patientId);
        return await ResultsFor(patientId, null, orders, ct);
    }

    private async Task<ResultadosDto> ResultsFor(string patientId, DateTime? expires, IQueryable<Orden> query, CancellationToken ct)
    {
        var patient = await db.Pacientes.AsNoTracking().SingleAsync(x => x.Id == patientId, ct);
        var orders = await query.Include(x => x.Estudios).ThenInclude(x => x.Estudio)
            .Include(x => x.Estudios).ThenInclude(x => x.Adjuntos).AsSplitQuery().OrderByDescending(x => x.Folio).ToListAsync(ct);
        return new ResultadosDto("ok", $"{patient.Nombre} {patient.Apellidos}", expires,
            orders.Select(x => new ResultadoOrdenDto(x.Id, x.Folio, x.FechaEntrega, x.Estado,
                x.Estudios.Select(e => new ResultadoEstudioDto(e.EstudioId, e.Estudio.Clave, e.Estudio.Nombre, e.Estudio.Dicom,
                    x.Estado == "cerrada" ? e.Adjuntos.Select(Dto.ToDto).ToList() : [])).ToList())).ToList());
    }

    [HttpGet("{token}/archivos/{adjuntoId}"), AllowAnonymous, EnableRateLimiting("public")]
    public async Task<IActionResult> Download([StringLength(100)] string token, string adjuntoId, CancellationToken ct)
    {
        var link = await ResolveLink(token, ct);
        return await ReadAttachment(Orders(link), adjuntoId, ct);
    }

    [HttpGet("cuenta/archivos/{adjuntoId}"), Authorize(Roles = "paciente")]
    public async Task<IActionResult> DownloadAccount(string adjuntoId, CancellationToken ct) =>
        await ReadAttachment(ClosedOrders(await PatientId(ct)), adjuntoId, ct);

    private async Task<IActionResult> ReadAttachment(IQueryable<Orden> query, string adjuntoId, CancellationToken ct)
    {
        var attachment = await query.SelectMany(x => x.Estudios).SelectMany(x => x.Adjuntos)
            .SingleOrDefaultAsync(x => x.Id == adjuntoId, ct) ?? throw ApiException.NotFound();
        return File(await storage.Open(attachment.StorageKey, ct), attachment.Tipo == "pdf" ? "application/pdf" : "application/dicom", attachment.Nombre, enableRangeProcessing: true);
    }

    private async Task<EnlaceSeguro> ResolveLink(string token, CancellationToken ct)
    {
        if (token.Length != 43) throw ApiException.NotFound();
        var hash = TokenService.Hash(token);
        var link = await db.Enlaces.AsNoTracking().SingleOrDefaultAsync(x => x.TokenHash == hash, ct) ?? throw ApiException.NotFound();
        if (link.Revocado || link.Expira <= clock.GetUtcNow().UtcDateTime) throw new ApiException(410, "El enlace venció o fue revocado. Contacta al laboratorio.");
        return link;
    }

    private async Task<string> PatientId(CancellationToken ct) =>
        await db.Cuentas.Where(x => x.Id == access.Id).Select(x => x.PacienteId).SingleAsync(ct)
        ?? throw ApiException.NotFound();

    private IQueryable<Orden> PatientOrders(string patientId) =>
        db.Ordenes.AsNoTracking().Where(x => x.PacienteId == patientId);

    private IQueryable<Orden> ClosedOrders(string patientId) =>
        PatientOrders(patientId).Where(x => x.Estado == "cerrada");

    private IQueryable<Orden> Orders(EnlaceSeguro link) => ClosedOrders(link.PacienteId)
        .Where(x => x.SucursalId == link.SucursalId && (link.OrdenId == null || x.Id == link.OrdenId));

    public sealed record ConsultaResultados([property: Required, StringLength(43, MinimumLength = 43)] string Token);
}
