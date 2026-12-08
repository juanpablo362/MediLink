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

[ApiController, Route("api/v1/enlaces"), Authorize(Policy = "Lab")]
public sealed class EnlacesController(MediLinkDbContext db, CurrentAccess access, TimeProvider clock) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<EnlaceDto>> Create(EnlaceRequest request, CancellationToken ct)
    {
        await access.RequireBranch(request.SucursalId, ct);
        await RequireResults(request.PacienteId, request.SucursalId, request.OrdenId, ct);
        var token = TokenService.NewLinkToken();
        var now = clock.GetUtcNow().UtcDateTime;
        var days = await db.Instituciones.Select(x => x.VigenciaEnlaceDias).SingleAsync(ct);
        var link = new EnlaceSeguro
        {
            TokenHash = TokenService.Hash(token), PacienteId = request.PacienteId, SucursalId = request.SucursalId,
            OrdenId = request.OrdenId, Creado = now, Expira = now.AddDays(days)
        };
        db.Enlaces.Add(link);
        if (request.OrdenId is not null)
            db.Actividad.Add(new() { OrdenId = request.OrdenId, UsuarioId = access.Id, Tipo = "enlace-compartido", Descripcion = "Enlace de resultados generado", Fecha = now });
        await db.SaveChangesAsync(ct);
        return StatusCode(201, new EnlaceDto(link.Id, token, link.PacienteId, link.Creado, link.Expira));
    }

    [HttpPost("{id}/correo"), EnableRateLimiting("email")]
    public async Task<IActionResult> SendEmail(string id, EnviarEnlaceCorreoRequest request, [FromServices] BrevoEmail email, CancellationToken ct)
    {
        var hash = TokenService.Hash(request.Token);
        var now = clock.GetUtcNow().UtcDateTime;
        var link = await db.Enlaces.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == id && x.TokenHash == hash && !x.Revocado && x.Expira > now, ct)
            ?? throw ApiException.NotFound();
        await access.RequireBranch(link.SucursalId, ct);
        await RequireResults(link.PacienteId, link.SucursalId, link.OrdenId, ct);
        var recipient = await db.Pacientes.Where(x => x.Id == link.PacienteId).Select(x => x.Correo).SingleAsync(ct);
        if (!BrevoEmail.IsEmail(recipient)) throw ApiException.Invalid("El paciente no tiene un correo válido registrado.");

        await email.SendResults(recipient, request.Token, ct);
        return NoContent();
    }

    private async Task RequireResults(string patientId, string branchId, string? orderId, CancellationToken ct)
    {
        var orders = access.Orders().Where(x => x.PacienteId == patientId && x.SucursalId == branchId && x.Estado == "cerrada");
        if (orderId is not null) orders = orders.Where(x => x.Id == orderId);
        if (!await orders.AnyAsync(ct)) throw ApiException.Invalid("El paciente no tiene resultados listos dentro del alcance solicitado.");
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Revoke(string id, CancellationToken ct)
    {
        var link = await db.Enlaces.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiException.NotFound();
        await access.RequireBranch(link.SucursalId, ct);
        link.Revocado = true; await db.SaveChangesAsync(ct); return NoContent();
    }
}
