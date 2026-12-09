using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Store.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCategorySkus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Code",
                table: "Categories",
                type: "varchar(16)",
                unicode: false,
                maxLength: 16,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "LastSkuNumber",
                table: "Categories",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.DropIndex("IX_Products_Sku", "Products");

            migrationBuilder.Sql("""
                UPDATE Categories
                SET Code = CASE WHEN Id = -1 THEN 'unc' ELSE CONCAT('cat', Id) END;

                DECLARE @CatalogCategories TABLE (Code varchar(16) PRIMARY KEY, Name nvarchar(100));
                INSERT INTO @CatalogCategories (Code, Name) VALUES
                    ('acc', N'Accessories'), ('clo', N'Clothing'), ('hom', N'Home & Living'),
                    ('kit', N'Kitchen'), ('sta', N'Stationery'), ('tec', N'Tech');

                UPDATE category
                SET category.Code = standard.Code, category.Name = standard.Name
                FROM @CatalogCategories standard
                CROSS APPLY (
                    SELECT TOP (1) candidate.Id
                    FROM Categories candidate
                    WHERE candidate.Name = standard.Name OR
                        (standard.Code = 'hom' AND candidate.Name = N'Demo Home and Office')
                    ORDER BY CASE WHEN candidate.Name = standard.Name THEN 0 ELSE 1 END, candidate.Id
                ) chosen
                JOIN Categories category ON category.Id = chosen.Id;

                INSERT INTO Categories (Code, Name, LastSkuNumber)
                SELECT standard.Code, standard.Name, 0
                FROM @CatalogCategories standard
                WHERE NOT EXISTS (SELECT 1 FROM Categories category WHERE category.Code = standard.Code);

                UPDATE product
                SET CategoryId = category.Id
                FROM Products product
                JOIN Categories category ON category.Code =
                    CASE product.Sku WHEN 'DEMO-MUG' THEN 'kit' WHEN 'DEMO-NOTEBOOK' THEN 'sta' END;

                WITH NumberedProducts AS (
                    SELECT Id, CategoryId, ROW_NUMBER() OVER (PARTITION BY CategoryId ORDER BY Id) AS SkuNumber
                    FROM Products
                )
                UPDATE product
                SET Sku = CONCAT(category.Code, '-', CASE
                    WHEN numbered.SkuNumber < 1000 THEN RIGHT(CONCAT('000', numbered.SkuNumber), 3)
                    ELSE CONVERT(varchar(20), numbered.SkuNumber)
                END)
                FROM Products product
                JOIN NumberedProducts numbered ON numbered.Id = product.Id
                JOIN Categories category ON category.Id = numbered.CategoryId;

                UPDATE category
                SET LastSkuNumber = (
                    SELECT COUNT(*) FROM Products product WHERE product.CategoryId = category.Id
                )
                FROM Categories category;
                """);

            migrationBuilder.CreateIndex("IX_Products_Sku", "Products", "Sku", unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Categories_Code",
                table: "Categories",
                column: "Code",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Categories_Code",
                table: "Categories");

            migrationBuilder.DropColumn(
                name: "Code",
                table: "Categories");

            migrationBuilder.DropColumn(
                name: "LastSkuNumber",
                table: "Categories");
        }
    }
}
