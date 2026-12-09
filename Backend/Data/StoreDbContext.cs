using Microsoft.EntityFrameworkCore;
using Store.Api.Features.Catalog;

namespace Store.Api.Data;

public sealed class StoreDbContext(DbContextOptions<StoreDbContext> options) : DbContext(options)
{
    public DbSet<Product> Products => Set<Product>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var product = modelBuilder.Entity<Product>();
        product.Property(p => p.Sku).HasMaxLength(64);
        product.Property(p => p.Name).HasMaxLength(200);
        product.Property(p => p.Price).HasPrecision(18, 2);
        product.HasIndex(p => p.Sku).IsUnique();
    }
}
