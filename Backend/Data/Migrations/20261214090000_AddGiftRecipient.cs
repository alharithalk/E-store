using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Store.Api.Data.Migrations;

[DbContext(typeof(StoreDbContext))]
[Migration("20261214090000_AddGiftRecipient")]
public sealed class AddGiftRecipient : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "RecipientName", table: "Orders", type: "nvarchar(150)", maxLength: 150, nullable: true);
        migrationBuilder.AddColumn<string>(
            name: "RecipientPhone", table: "Orders", type: "nvarchar(32)", maxLength: 32, nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "RecipientName", table: "Orders");
        migrationBuilder.DropColumn(name: "RecipientPhone", table: "Orders");
    }
}
