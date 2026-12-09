using Microsoft.EntityFrameworkCore;
using Store.Api.Features.Catalog;
using Store.Api.Features.Orders;

namespace Store.Api.Data;

internal static class DemoData
{
    private static readonly Guid CheckoutId = new("ca99b8ce-b9d2-493e-adce-8ee6d2fdd522");

    private static readonly DemoProduct[] Catalog =
    [
        new("acc", "Canvas Tote", "A cotton canvas bag with reinforced handles.", 6.500m, 38, "canvas-tote"),
        new("acc", "Leather Cardholder", "A compact cardholder with four slots.", 8.750m, 22, "leather-cardholder"),
        new("clo", "Cotton T-Shirt", "A relaxed everyday T-shirt in ivory cotton.", 7.900m, 45, "cotton-tshirt"),
        new("clo", "Fleece Sweatshirt", "A soft crewneck sweatshirt in rust orange.", 15.500m, 26, "fleece-sweatshirt"),
        new("hom", "Sage Cushion", "A square cushion with a textured sage cover.", 9.250m, 18, "sage-cushion"),
        new("hom", "Pleated Table Lamp", "A warm accent lamp with a pleated shade.", 24.900m, 12, "table-lamp"),
        new("kit", "Ceramic Mug", "A 350 ml ceramic mug.", 4.500m, 19, "ceramic-mug", "demo/mug.png"),
        new("kit", "Glass Carafe", "A clear glass water carafe with a cork stopper.", 7.250m, 24, "glass-carafe"),
        new("sta", "A5 Notebook", "A lined notebook with a soft cover.", 2.750m, 30, "a5-notebook", "demo/notebook.png"),
        new("sta", "Fountain Pen", "A dark green fountain pen with a fine nib.", 5.900m, 34, "fountain-pen"),
        new("tec", "Wireless Headphones", "Over-ear headphones with cushioned ear cups.", 29.500m, 14, "wireless-headphones"),
        new("tec", "Wireless Mouse", "A compact wireless mouse in warm white.", 10.750m, 25, "wireless-mouse")
    ];

    public static async Task SeedAsync(StoreDbContext db, CancellationToken cancellationToken)
    {
        await using var transaction = db.Database.CurrentTransaction is null
            ? await db.Database.BeginTransactionAsync(cancellationToken)
            : null;
        var categories = await db.Categories.ToDictionaryAsync(category => category.Code, category => category.Id, cancellationToken);
        Product? mug = null;

        foreach (var sample in Catalog.OrderBy(entry => categories[entry.Category]))
        {
            var photoKey = $"demo/catalog/{sample.Slug}.jpg";
            var photo = await db.ProductImages.SingleOrDefaultAsync(
                image => image.StorageKey == photoKey || image.StorageKey == sample.PreviousImage, cancellationToken);
            Product product;
            if (photo is not null)
            {
                product = await db.Products.SingleAsync(row => row.Id == photo.ProductId, cancellationToken);
                if (photo.StorageKey != photoKey)
                {
                    photo.StorageKey = photoKey;
                    photo.AltText = sample.Name;
                }
            }
            else
            {
                var categoryId = categories[sample.Category];
                product = new Product
                {
                    CategoryId = categoryId,
                    Sku = (await ProductSku.AllocateAsync(db, categoryId, cancellationToken))!,
                    Name = sample.Name, Description = sample.Description, Price = sample.Price,
                    StockQuantity = sample.Stock
                };
                db.Products.Add(product);
                await db.SaveChangesAsync(cancellationToken);
                db.ProductImages.Add(new ProductImage
                {
                    ProductId = product.Id, StorageKey = photoKey, AltText = sample.Name
                });
            }
            if (sample.Slug == "ceramic-mug") mug = product;
        }

        if (mug is not null && !await db.Orders.AnyAsync(order => order.CheckoutRequestId == CheckoutId, cancellationToken))
        {
            var order = new Order
            {
                CheckoutRequestId = CheckoutId, CustomerName = "Demo Customer",
                CustomerEmail = "customer@example.test", CustomerPhone = "00000000",
                ShippingAddress = "Sample delivery address", CurrencyCode = "OMR",
                Subtotal = mug.Price, ShippingFee = 1m, Total = mug.Price + 1m,
                CreatedAtUtc = DateTimeOffset.UtcNow
            };
            db.Orders.Add(order);
            await db.SaveChangesAsync(cancellationToken);
            db.OrderItems.Add(new OrderItem
            {
                OrderId = order.Id, ProductId = mug.Id, ProductSku = mug.Sku,
                ProductName = mug.Name, UnitPrice = mug.Price, Quantity = 1
            });
        }
        await db.SaveChangesAsync(cancellationToken);
        if (transaction is not null) await transaction.CommitAsync(cancellationToken);
    }

    private sealed record DemoProduct(
        string Category, string Name, string Description, decimal Price, int Stock, string Slug, string? PreviousImage = null);
}
