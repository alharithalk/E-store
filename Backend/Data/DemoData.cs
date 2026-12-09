using Microsoft.EntityFrameworkCore;
using Store.Api.Features.Catalog;
using Store.Api.Features.Orders;

namespace Store.Api.Data;

internal static class DemoData
{
    private static readonly Guid CheckoutId = new("ca99b8ce-b9d2-493e-adce-8ee6d2fdd522");

    public static async Task SeedAsync(StoreDbContext db, CancellationToken cancellationToken)
    {
        if (await db.Orders.AnyAsync(order => order.CheckoutRequestId == CheckoutId, cancellationToken))
        {
            return;
        }

        var category = new Category { Name = "Demo Home and Office" };
        db.Categories.Add(category);
        await db.SaveChangesAsync(cancellationToken);

        var mug = new Product
        {
            CategoryId = category.Id, Sku = "DEMO-MUG", Name = "Ceramic Mug",
            Description = "A 350 ml ceramic mug.", Price = 4.500m, StockQuantity = 19
        };
        var notebook = new Product
        {
            CategoryId = category.Id, Sku = "DEMO-NOTEBOOK", Name = "A5 Notebook",
            Description = "A lined notebook with a soft cover.", Price = 2.750m, StockQuantity = 30
        };
        var order = new Order
        {
            CheckoutRequestId = CheckoutId, CustomerName = "Demo Customer",
            CustomerEmail = "customer@example.test", CustomerPhone = "00000000",
            ShippingAddress = "Sample delivery address", CurrencyCode = "OMR",
            Subtotal = mug.Price, ShippingFee = 1m, Total = mug.Price + 1m,
            CreatedAtUtc = DateTimeOffset.UtcNow
        };
        db.AddRange(mug, notebook, order);
        await db.SaveChangesAsync(cancellationToken);

        db.ProductImages.AddRange(
            new ProductImage { ProductId = mug.Id, StorageKey = "demo/mug.png", AltText = "Ceramic mug placeholder" },
            new ProductImage { ProductId = mug.Id, StorageKey = "demo/mug-side.png", AltText = "Mug side view placeholder", SortOrder = 1 },
            new ProductImage { ProductId = notebook.Id, StorageKey = "demo/notebook.png", AltText = "Notebook placeholder" });
        db.OrderItems.Add(new OrderItem
        {
            OrderId = order.Id, ProductId = mug.Id, ProductSku = mug.Sku,
            ProductName = mug.Name, UnitPrice = mug.Price, Quantity = 1
        });
        await db.SaveChangesAsync(cancellationToken);
    }
}
