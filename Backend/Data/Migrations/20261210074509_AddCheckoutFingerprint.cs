using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Store.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCheckoutFingerprint : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CheckoutFingerprint",
                table: "Orders",
                type: "varchar(64)",
                unicode: false,
                maxLength: 64,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CheckoutFingerprint",
                table: "Orders");
        }
    }
}
