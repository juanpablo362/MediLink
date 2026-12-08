using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediLink.Api.Data.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class OfflineOrderIdempotency : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ClaveCliente",
                table: "Ordenes",
                type: "character varying(36)",
                maxLength: 36,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Ordenes_ClaveCliente",
                table: "Ordenes",
                column: "ClaveCliente",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Ordenes_ClaveCliente",
                table: "Ordenes");

            migrationBuilder.DropColumn(
                name: "ClaveCliente",
                table: "Ordenes");
        }
    }
}
