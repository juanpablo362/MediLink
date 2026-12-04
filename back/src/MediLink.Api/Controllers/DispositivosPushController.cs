using System.ComponentModel.DataAnnotations;
using MediLink.Api.Data;
using MediLink.Api.Security;
using MediLink.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MediLink.Api.Controllers;

[ApiController, Route("api/v1/cuentas-paciente/dispositivo-push"), Authorize(Roles = "paciente")]
public sealed class DispositivosPushController(MediLinkDbContext db, CurrentAccess access, IPushSender push) : ControllerBase
{
    [HttpPut]
    public async Task<IActionResult> Register(DispositivoPushRequest request, CancellationToken ct)
    {
        if (!push.Enabled) throw new ApiException(503, "Los avisos push aún no están disponibles.");
        var stamp = User.FindFirst("stamp")!.Value;
        // One active account per installation. A retry is safe and an old session cannot restore an expired binding.
        var updated = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "DispositivosPush" ("Fid", "CuentaId", "SecurityStamp")
            SELECT {request.Fid}, "Id", "SecurityStamp" FROM "Cuentas"
            WHERE "Id" = {access.Id} AND "SecurityStamp" = {stamp}
                AND "Rol" = 'paciente' AND "Activo" AND "PacienteId" IS NOT NULL
            ON CONFLICT ("Fid") DO UPDATE
            SET "CuentaId" = excluded."CuentaId", "SecurityStamp" = excluded."SecurityStamp"
            """, ct);
        return updated == 0 ? Unauthorized() : NoContent();
    }
}

public sealed class DispositivoPushRequest
{
    [Required, RegularExpression("^[A-Za-z0-9_-]{22}$")]
    public string Fid { get; set; } = "";
}
