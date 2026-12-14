using Microsoft.EntityFrameworkCore;
using Store.Api.Features.Catalog;
using Store.Api.Features.Orders;

namespace Store.Api.Data;

public sealed class StoreDbContext(DbContextOptions<StoreDbContext> options) : DbContext(options)
{
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<ProductImage> ProductImages => Set<ProductImage>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<ShipmentCompany> ShipmentCompanies => Set<ShipmentCompany>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var product = modelBuilder.Entity<Product>();
        product.Property(p => p.Sku).HasMaxLength(64);
        product.Property(p => p.Name).HasMaxLength(200);
        product.Property(p => p.Description).HasMaxLength(2000);
        product.Property(p => p.Price).HasPrecision(18, 3);
        product.HasIndex(p => p.Sku).IsUnique();
        product.HasOne<Category>().WithMany().HasForeignKey(p => p.CategoryId)
            .OnDelete(DeleteBehavior.Restrict);

        var category = modelBuilder.Entity<Category>();
        category.Property(c => c.Name).HasMaxLength(100);
        category.Property(c => c.Code).HasMaxLength(16).IsUnicode(false);
        category.HasIndex(c => c.Code).IsUnique();

        var image = modelBuilder.Entity<ProductImage>();
        image.Property(i => i.StorageKey).HasMaxLength(250);
        image.Property(i => i.AltText).HasMaxLength(200);
        image.HasIndex(i => i.StorageKey).IsUnique();
        image.HasIndex(i => new { i.ProductId, i.SortOrder }).IsUnique();
        image.HasOne<Product>().WithMany().HasForeignKey(i => i.ProductId);

        var company = modelBuilder.Entity<ShipmentCompany>();
        company.Property(c => c.Name).HasMaxLength(100);
        company.Property(c => c.Price).HasPrecision(18, 3);
        company.HasIndex(c => c.Name).IsUnique();
        company.HasData(
            new ShipmentCompany { Id = 1, Name = "Standard Delivery", Price = 1m },
            new ShipmentCompany { Id = 2, Name = "Express Delivery", Price = 2.5m });

        var order = modelBuilder.Entity<Order>();
        order.Property(o => o.GiftMessage).HasMaxLength(300);
        order.Property(o => o.RecipientName).HasMaxLength(150);
        order.Property(o => o.RecipientPhone).HasMaxLength(32);
        order.Property(o => o.PaymentSessionId).HasMaxLength(120).IsUnicode(false);
        order.HasIndex(o => new { o.Status, o.PaymentCheckedAtUtc });
        order.Property(o => o.Governorate).HasMaxLength(80);
        order.Property(o => o.Wilaya).HasMaxLength(80);
        order.HasOne<ShipmentCompany>().WithMany().HasForeignKey(o => o.ShipmentCompanyId)
            .OnDelete(DeleteBehavior.Restrict);
        order.HasIndex(o => o.CheckoutRequestId).IsUnique();
        order.Property(o => o.CheckoutFingerprint).HasMaxLength(64).IsUnicode(false);
        order.Property(o => o.TrackingToken).HasDefaultValueSql("NEWID()");
        order.HasIndex(o => o.TrackingToken).IsUnique();
        order.Property(o => o.CustomerName).HasMaxLength(150);
        order.Property(o => o.CustomerEmail).HasMaxLength(254);
        order.Property(o => o.CustomerPhone).HasMaxLength(32);
        order.Property(o => o.ShippingAddress).HasMaxLength(500);
        order.Property(o => o.Status).HasMaxLength(20);
        order.Property(o => o.Carrier).HasMaxLength(100);
        order.Property(o => o.TrackingNumber).HasMaxLength(100);
        order.Property(o => o.CurrencyCode).HasMaxLength(3).IsUnicode(false);
        order.Property(o => o.Subtotal).HasPrecision(18, 3);
        order.Property(o => o.ShippingFee).HasPrecision(18, 3);
        order.Property(o => o.Total).HasPrecision(18, 3);

        var item = modelBuilder.Entity<OrderItem>();
        item.Property(i => i.ProductSku).HasMaxLength(64);
        item.Property(i => i.ProductName).HasMaxLength(200);
        item.Property(i => i.UnitPrice).HasPrecision(18, 3);
        item.HasOne<Order>().WithMany().HasForeignKey(i => i.OrderId);
        item.HasOne<Product>().WithMany().HasForeignKey(i => i.ProductId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
