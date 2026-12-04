using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediLink.Api.Data.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class PatientPushNotifications : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DispositivosPush",
                columns: table => new
                {
                    Fid = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    CuentaId = table.Column<string>(type: "text", nullable: false),
                    SecurityStamp = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DispositivosPush", x => x.Fid);
                    table.ForeignKey(
                        name: "FK_DispositivosPush_Cuentas_CuentaId",
                        column: x => x.CuentaId,
                        principalTable: "Cuentas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "EnviosPush",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrdenId = table.Column<string>(type: "text", nullable: false),
                    Fid = table.Column<string>(type: "text", nullable: false),
                    CuentaId = table.Column<string>(type: "text", nullable: false),
                    SecurityStamp = table.Column<string>(type: "text", nullable: false),
                    FechaCierre = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ProximoIntento = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EnviosPush", x => x.Id);
                    table.ForeignKey(
                        name: "FK_EnviosPush_Ordenes_OrdenId",
                        column: x => x.OrdenId,
                        principalTable: "Ordenes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DispositivosPush_CuentaId",
                table: "DispositivosPush",
                column: "CuentaId");

            migrationBuilder.CreateIndex(
                name: "IX_EnviosPush_OrdenId",
                table: "EnviosPush",
                column: "OrdenId");

            migrationBuilder.CreateIndex(
                name: "IX_EnviosPush_ProximoIntento_Id",
                table: "EnviosPush",
                columns: new[] { "ProximoIntento", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DispositivosPush");

            migrationBuilder.DropTable(
                name: "EnviosPush");
        }
    }
}
