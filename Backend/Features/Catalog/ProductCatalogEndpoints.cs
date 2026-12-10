using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Catalog;

internal static class ProductCatalogEndpoints
{
    internal static void MapProductCatalog(this WebApplication app)
    {
        app.MapGet("/api/products", GetProductsAsync);
        app.MapGet("/api/products/{id:int}", GetProductAsync);
    }

    private static async Task<IResult> GetProductsAsync(StoreDbContext db, CancellationToken cancellationToken)
    {
        var products = await QueryProducts(db).ToListAsync(cancellationToken);

        return Results.Ok(products.Select(product => new
        {
            product.Id, product.Sku, product.Name, product.Price, Currency = "OMR",
            product.StockQuantity, InStock = product.StockQuantity > 0, product.Category,
            Images = product.Images.Select(PublicImage)
        }));
    }

    private static async Task<IResult> GetProductAsync(int id, StoreDbContext db, CancellationToken cancellationToken)
    {
        var product = await QueryProducts(db, id).SingleOrDefaultAsync(cancellationToken);
        if (product is null) return Results.NotFound();

        return Results.Ok(new
        {
            product.Id, product.Sku, product.Name, product.Description, product.Price, Currency = "OMR",
            product.StockQuantity, InStock = product.StockQuantity > 0, product.Category,
            Images = product.Images.Select(PublicImage)
        });
    }

    private static IQueryable<CatalogProduct> QueryProducts(StoreDbContext db, int? id = null) =>
        from product in db.Products.AsNoTracking()
        join category in db.Categories on product.CategoryId equals category.Id
        where product.IsActive && (id == null || product.Id == id)
        orderby product.Name, product.Id
        select new CatalogProduct(product.Id, product.Sku, product.Name, product.Description,
            product.Price, product.StockQuantity, new CatalogCategory(category.Id, category.Name),
            db.ProductImages.Where(image => image.ProductId == product.Id)
                .OrderBy(image => image.SortOrder)
                .Select(image => new CatalogImage(image.StorageKey, image.AltText))
                .ToList());

    private static object PublicImage(CatalogImage image) => new
    {
        Url = "/" + string.Join("/", image.StorageKey.Split('/').Select(Uri.EscapeDataString)),
        image.AltText
    };

    private sealed record CatalogProduct(int Id, string Sku, string Name, string? Description,
        decimal Price, int StockQuantity, CatalogCategory Category, List<CatalogImage> Images);
    private sealed record CatalogCategory(int Id, string Name);
    private sealed record CatalogImage(string StorageKey, string? AltText);
}
