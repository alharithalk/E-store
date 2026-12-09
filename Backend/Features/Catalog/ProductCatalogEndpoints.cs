using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Catalog;

internal static class ProductCatalogEndpoints
{
    internal static void MapProductCatalog(this WebApplication app)
    {
        app.MapGet("/api/products", GetProductsAsync);
    }

    private static async Task<IResult> GetProductsAsync(
        StoreDbContext db, CancellationToken cancellationToken)
    {
        var products = await (
            from product in db.Products.AsNoTracking()
            join category in db.Categories on product.CategoryId equals category.Id
            where product.IsActive
            orderby product.Name, product.Id
            select new
            {
                product.Id,
                product.Sku,
                product.Name,
                product.Price,
                InStock = product.StockQuantity > 0,
                Category = new { category.Id, category.Name },
                Images = db.ProductImages
                    .Where(image => image.ProductId == product.Id)
                    .OrderBy(image => image.SortOrder)
                    .Select(image => new { image.StorageKey, image.AltText })
                    .ToList()
            }).ToListAsync(cancellationToken);

        return Results.Ok(products.Select(product => new
        {
            product.Id,
            product.Sku,
            product.Name,
            product.Price,
            Currency = "OMR",
            product.InStock,
            product.Category,
            Images = product.Images.Select(image => new
            {
                Url = "/" + string.Join("/", image.StorageKey.Split('/').Select(Uri.EscapeDataString)),
                image.AltText
            })
        }));
    }
}
