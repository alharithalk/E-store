using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Store.Api.Data.Migrations;

[DbContext(typeof(StoreDbContext))]
[Migration("20261209000100_InitialCatalog")]
public sealed class InitialCatalog : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Products",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("SqlServer:Identity", "1, 1"),
                Sku = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                Price = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                StockQuantity = table.Column<int>(type: "int", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_Products", product => product.Id));

        migrationBuilder.CreateIndex("IX_Products_Sku", "Products", "Sku", unique: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("Products");
    }

    protected override void BuildTargetModel(ModelBuilder modelBuilder)
    {
        BuildInitialModel(modelBuilder);
    }

    internal static void BuildInitialModel(ModelBuilder modelBuilder)
    {
        modelBuilder.HasAnnotation("ProductVersion", "10.0.0")
            .HasAnnotation("Relational:MaxIdentifierLength", 128);
        modelBuilder.UseIdentityColumns();

        modelBuilder.Entity("Store.Api.Features.Catalog.Product", product =>
        {
            product.Property<int>("Id").ValueGeneratedOnAdd().HasColumnType("int").UseIdentityColumn();
            product.Property<string>("Sku").IsRequired().HasMaxLength(64).HasColumnType("nvarchar(64)");
            product.Property<string>("Name").IsRequired().HasMaxLength(200).HasColumnType("nvarchar(200)");
            product.Property<decimal>("Price").HasPrecision(18, 2).HasColumnType("decimal(18,2)");
            product.Property<int>("StockQuantity").HasColumnType("int");
            product.HasKey("Id");
            product.HasIndex("Sku").IsUnique();
            product.ToTable("Products");
        });
    }
}
