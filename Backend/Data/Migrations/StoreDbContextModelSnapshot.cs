using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;

namespace Store.Api.Data.Migrations;

[DbContext(typeof(StoreDbContext))]
public sealed class StoreDbContextModelSnapshot : ModelSnapshot
{
    protected override void BuildModel(ModelBuilder modelBuilder) => BuildInitialModel(modelBuilder);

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
