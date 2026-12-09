using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Catalog;

internal static class ProductSku
{
    // The caller keeps the category row locked until the product has been saved.
    internal static async Task<string?> AllocateAsync(StoreDbContext db, int categoryId, CancellationToken ct)
    {
        var category = db.Categories.Where(row => row.Id == categoryId);
        var updated = await category.ExecuteUpdateAsync(setters => setters
            .SetProperty(row => row.LastSkuNumber, row => row.LastSkuNumber + 1), ct);
        if (updated == 0) return null;

        var sequence = await category.Select(row => new { row.Code, row.LastSkuNumber }).SingleAsync(ct);
        return sequence.Code + "-" + sequence.LastSkuNumber.ToString("D3", CultureInfo.InvariantCulture);
    }
}
