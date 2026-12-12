using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Store.Api.Data.Migrations;

[DbContext(typeof(StoreDbContext))]
[Migration("20261212230000_AddWhatsAppInvoiceAttempt")]
public sealed class AddWhatsAppInvoiceAttempt : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "WhatsAppInvoiceAttemptedAtUtc", table: "Orders", type: "datetimeoffset", nullable: true);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn(name: "WhatsAppInvoiceAttemptedAtUtc", table: "Orders");
}
