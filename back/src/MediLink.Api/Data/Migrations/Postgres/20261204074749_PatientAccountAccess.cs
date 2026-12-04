using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediLink.Api.Data.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class PatientAccountAccess : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PacienteId",
                table: "Cuentas",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "InvitacionesPaciente",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    PacienteId = table.Column<string>(type: "text", nullable: false),
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    Expira = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Consumida = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InvitacionesPaciente", x => x.Id);
                    table.ForeignKey(
                        name: "FK_InvitacionesPaciente_Pacientes_PacienteId",
                        column: x => x.PacienteId,
                        principalTable: "Pacientes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Cuentas_PacienteId",
                table: "Cuentas",
                column: "PacienteId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_InvitacionesPaciente_PacienteId",
                table: "InvitacionesPaciente",
                column: "PacienteId");

            migrationBuilder.CreateIndex(
                name: "IX_InvitacionesPaciente_TokenHash",
                table: "InvitacionesPaciente",
                column: "TokenHash",
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_Cuentas_Pacientes_PacienteId",
                table: "Cuentas",
                column: "PacienteId",
                principalTable: "Pacientes",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Cuentas_Pacientes_PacienteId",
                table: "Cuentas");

            migrationBuilder.DropTable(
                name: "InvitacionesPaciente");

            migrationBuilder.DropIndex(
                name: "IX_Cuentas_PacienteId",
                table: "Cuentas");

            migrationBuilder.DropColumn(
                name: "PacienteId",
                table: "Cuentas");
        }
    }
}
