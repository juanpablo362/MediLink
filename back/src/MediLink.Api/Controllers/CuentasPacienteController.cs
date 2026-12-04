using MediLink.Api.Contracts;
using MediLink.Api.Data;
using MediLink.Api.Domain;
using MediLink.Api.Security;
using MediLink.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace MediLink.Api.Controllers;

[ApiController, Route("api/v1/cuentas-paciente")]
public sealed class CuentasPacienteController(MediLinkDbContext db, CurrentAccess access, TimeProvider clock,
    IPasswordHasher<Cuenta> passwords) : ControllerBase
{
    [HttpPost("{pacienteId}/invitaciones"), Authorize(Policy = "Lab")]
    public async Task<IActionResult> Invite(string pacienteId, CancellationToken ct)
    {
        if (!await access.Orders().AnyAsync(x => x.PacienteId == pacienteId, ct))
            throw ApiException.NotFound();
        if (await db.Cuentas.AnyAsync(x => x.PacienteId == pacienteId, ct))
            throw ApiException.Conflict("El paciente ya tiene una cuenta.");

        var token = TokenService.NewLinkToken();
        var invite = new InvitacionPaciente
        {
            PacienteId = pacienteId, TokenHash = TokenService.Hash(token),
            Expira = clock.GetUtcNow().UtcDateTime.AddHours(24)
        };
        db.InvitacionesPaciente.Add(invite);
        await db.SaveChangesAsync(ct);
        return StatusCode(201, new { codigo = token, expira = invite.Expira });
    }

    [HttpPost("activar"), AllowAnonymous, EnableRateLimiting("login")]
    public async Task<IActionResult> Activate(ActivarCuentaPacienteRequest request, CancellationToken ct)
    {
        var hash = TokenService.Hash(request.Token);
        var invite = await db.InvitacionesPaciente.SingleOrDefaultAsync(x => x.TokenHash == hash, ct)
            ?? throw ApiException.NotFound();
        if (invite.Consumida || invite.Expira <= clock.GetUtcNow().UtcDateTime
            || await db.Cuentas.AnyAsync(x => x.PacienteId == invite.PacienteId, ct))
            throw new ApiException(410, "La invitación ya venció o se utilizó.");

        var patient = await db.Pacientes.SingleAsync(x => x.Id == invite.PacienteId, ct);
        var username = request.Usuario.ToUpperInvariant();
        if (await db.Cuentas.AnyAsync(x => x.UsuarioNormalizado == username, ct))
            throw ApiException.Conflict("Ese usuario ya está en uso. Elige otro.");

        var account = new Cuenta
        {
            PacienteId = patient.Id, Rol = "paciente", Nombre = $"{patient.Nombre} {patient.Apellidos}",
            Correo = patient.Correo, Usuario = request.Usuario, UsuarioNormalizado = username
        };
        account.PasswordHash = passwords.HashPassword(account, request.Contrasena);
        db.Cuentas.Add(account);
        invite.Consumida = true;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
