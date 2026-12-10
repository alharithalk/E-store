using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Store.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddShipmentCompaniesAndDeliveryAreas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Governorate",
                table: "Orders",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ShipmentCompanyId",
                table: "Orders",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Wilaya",
                table: "Orders",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ShipmentCompanies",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Price = table.Column<decimal>(type: "decimal(18,3)", precision: 18, scale: 3, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShipmentCompanies", x => x.Id);
                });

            migrationBuilder.InsertData(
                table: "ShipmentCompanies",
                columns: new[] { "Id", "Name", "Price" },
                values: new object[,]
                {
                    { 1, "Standard Delivery", 1m },
                    { 2, "Express Delivery", 2.5m }
                });

            migrationBuilder.CreateIndex(
                name: "IX_Orders_ShipmentCompanyId",
                table: "Orders",
                column: "ShipmentCompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_ShipmentCompanies_Name",
                table: "ShipmentCompanies",
                column: "Name",
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_Orders_ShipmentCompanies_ShipmentCompanyId",
                table: "Orders",
                column: "ShipmentCompanyId",
                principalTable: "ShipmentCompanies",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Orders_ShipmentCompanies_ShipmentCompanyId",
                table: "Orders");

            migrationBuilder.DropTable(
                name: "ShipmentCompanies");

            migrationBuilder.DropIndex(
                name: "IX_Orders_ShipmentCompanyId",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "Governorate",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "ShipmentCompanyId",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "Wilaya",
                table: "Orders");
        }
    }
}
