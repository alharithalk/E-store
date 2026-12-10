using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Features.Catalog;

namespace Store.Api.Features.Admin;

internal static class AdminProducts
{
    internal static void Map(RouteGroupBuilder admin, int uploadLimit)
    {
        admin.MapGet("/categories", (StoreDbContext db, CancellationToken ct) =>
            db.Categories.OrderBy(category => category.Name)
                .Select(category => new { category.Id, category.Name, category.Code }).ToListAsync(ct));
        admin.MapGet("/products", List);
        admin.MapPost("/products", (ProductInput input, StoreDbContext db, CancellationToken ct) =>
            Save(null, input, db, ct));
        admin.MapPut("/products/{id:int}", (int id, ProductInput input, StoreDbContext db, CancellationToken ct) =>
            Save(id, input, db, ct));
        admin.MapPut("/products/{id:int}/stock", UpdateStock);
        admin.MapPost("/products/{id:int}/images",
            (int id, HttpRequest request, IWebHostEnvironment env, StoreDbContext db, CancellationToken ct) =>
                Upload(id, request, env, db, uploadLimit, ct));
        admin.MapPost("/products/{id:int}/images/{imageId:int}/move-up", MovePhotoUp);
    }

    private static async Task<IResult> List(StoreDbContext db, CancellationToken ct)
    {
        var products = await db.Products.AsNoTracking().OrderBy(product => product.Name).ThenBy(product => product.Id)
            .Select(product => new
            {
                product.Id, product.Sku, product.Name, product.Description, product.Price,
                product.StockQuantity, product.CategoryId, product.IsActive,
                Images = db.ProductImages.Where(image => image.ProductId == product.Id)
                    .OrderBy(image => image.SortOrder)
                    .Select(image => new { image.Id, Url = "/" + image.StorageKey, image.AltText }).ToList()
            }).ToListAsync(ct);
        return Results.Ok(products);
    }

    private static async Task<IResult> MovePhotoUp(int id, int imageId, StoreDbContext db, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var images = db.ProductImages.Where(image => image.ProductId == id);
        var photo = await images.SingleOrDefaultAsync(image => image.Id == imageId, ct);
        if (photo is null) return Results.NotFound();
        var previous = await images.Where(image => image.SortOrder < photo.SortOrder)
            .OrderByDescending(image => image.SortOrder).FirstOrDefaultAsync(ct);
        if (previous is null) return Results.NoContent();

        var oldOrder = photo.SortOrder;
        photo.SortOrder = -1;
        await db.SaveChangesAsync(ct);
        var previousOrder = previous.SortOrder;
        previous.SortOrder = oldOrder;
        await db.SaveChangesAsync(ct);
        photo.SortOrder = previousOrder;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Save(int? id, ProductInput input, StoreDbContext db, CancellationToken ct)
    {
        var name = input.Name?.Trim();
        if (string.IsNullOrEmpty(name) || name.Length > 200 ||
            input.Description?.Length > 2000 || input.Price < 0 || input.Price >= 1_000_000_000_000_000m ||
            decimal.Round(input.Price, 3) != input.Price || input.StockQuantity < 0)
        {
            return Results.Problem("Enter a valid name, price and stock quantity.", statusCode: 400);
        }
        if (!await db.Categories.AnyAsync(category => category.Id == input.CategoryId, ct))
        {
            return Results.Problem("Choose an existing category.", statusCode: 400);
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        Product? product;
        if (id is int productId)
        {
            product = await db.Products.FindAsync([productId], ct);
        }
        else
        {
            var sku = await ProductSku.AllocateAsync(db, input.CategoryId, ct);
            if (sku is null) return Results.Problem("Choose an existing category.", statusCode: 400);
            product = new Product { Sku = sku, Name = name };
        }
        if (product is null)
        {
            return Results.NotFound();
        }
        product.Name = name;
        product.Description = input.Description?.Trim();
        product.Price = input.Price;
        product.CategoryId = input.CategoryId;
        product.IsActive = input.IsActive;
        if (id is null)
        {
            product.StockQuantity = input.StockQuantity;
            db.Products.Add(product);
        }
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Results.Problem("This SKU already exists.", statusCode: 409);
        }
        await transaction.CommitAsync(ct);
        return Results.Ok(new { product.Id, product.Sku });
    }

    private static async Task<IResult> UpdateStock(int id, StockInput input, StoreDbContext db, CancellationToken ct)
    {
        if (input.ExpectedStockQuantity is not int expected || expected < 0 ||
            input.StockQuantity is not int quantity || quantity < 0)
        {
            return Results.Problem("Enter a whole stock quantity of zero or more.", statusCode: 400);
        }

        var product = db.Products.Where(row => row.Id == id);
        var updated = await product.Where(row => row.StockQuantity == expected)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.StockQuantity, quantity), ct);
        if (updated > 0) return Results.NoContent();
        if (!await product.AnyAsync(ct)) return Results.NotFound();
        return Results.Problem("Stock changed since you opened this form. Review the latest quantity and try again.",
            statusCode: 409);
    }

    private static async Task<IResult> Upload(int id, HttpRequest request, IWebHostEnvironment env,
        StoreDbContext db, int limit, CancellationToken ct)
    {
        if (!request.HasFormContentType || request.ContentLength > limit + 65536)
        {
            return Results.Problem("Upload one image up to 5 MB.", statusCode: 400);
        }
        if (!await db.Products.AnyAsync(product => product.Id == id, ct))
        {
            return Results.NotFound();
        }

        IFormCollection form;
        try { form = await request.ReadFormAsync(ct); }
        catch (InvalidDataException) { return Results.Problem("Invalid image upload.", statusCode: 400); }
        var file = form.Files.GetFile("file");
        var altText = form["altText"].ToString().Trim();
        if (file is null || form.Files.Count != 1 || file.Length < 12 || file.Length > limit || altText.Length > 200)
        {
            return Results.Problem("Upload one image up to 5 MB with alt text up to 200 characters.", statusCode: 400);
        }
        await using var stream = file.OpenReadStream();
        var header = new byte[12];
        await stream.ReadExactlyAsync(header, ct);
        var extension = ImageExtension(header);
        if (extension is null)
        {
            return Results.Problem("Choose a JPEG, PNG, or WebP image.", statusCode: 400);
        }
        var directory = Path.Combine(env.WebRootPath, "uploads");
        Directory.CreateDirectory(directory);
        var fileName = $"{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(directory, fileName);
        var sortOrder = await db.ProductImages.Where(image => image.ProductId == id)
            .MaxAsync(image => (int?)image.SortOrder, ct) ?? -1;
        try
        {
            await using (var output = File.Create(path))
            {
                await output.WriteAsync(header, ct);
                await stream.CopyToAsync(output, ct);
            }
            db.ProductImages.Add(new ProductImage
            {
                ProductId = id, StorageKey = "uploads/" + fileName, AltText = altText, SortOrder = sortOrder + 1
            });
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            File.Delete(path);
            return Results.Problem("Another photo was added at the same time. Retry the upload.", statusCode: 409);
        }
        catch
        {
            File.Delete(path);
            throw;
        }
        return Results.NoContent();
    }

    private static string? ImageExtension(ReadOnlySpan<byte> header)
    {
        if (header.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })) return ".png";
        if (header.StartsWith(new byte[] { 255, 216, 255 })) return ".jpg";
        return header[..4].SequenceEqual("RIFF"u8) && header[8..].SequenceEqual("WEBP"u8) ? ".webp" : null;
    }

    private sealed record ProductInput(string? Name, string? Description, decimal Price,
        int StockQuantity, int CategoryId, bool IsActive);
    private sealed record StockInput(int? ExpectedStockQuantity, int? StockQuantity);
}
