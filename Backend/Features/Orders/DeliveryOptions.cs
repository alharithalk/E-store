using System.Globalization;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Orders;

internal static class DeliveryOptions
{
    internal static void MapDeliveryOptions(this WebApplication app)
    {
        app.MapGet("/api/delivery-options", async (StoreDbContext db, ThawaniGateway gateway, CancellationToken ct) => new
        {
            Companies = await ListCompanies(db, ct),
            OnlinePaymentAvailable = gateway.Enabled,
            Governorates = OmanDeliveryAreas.Governorates
                .Select(g => new { Name = g.Key, Wilayas = g.Value })
        });
    }

    internal static void MapShipmentCompanies(this RouteGroupBuilder admin)
    {
        admin.MapGet("/shipment-companies", ListCompanies);
        admin.MapPost("/shipment-companies", AddCompany);
    }

    internal static string TrackingNumber(int orderId) =>
        "SHP-" + orderId.ToString("D6", CultureInfo.InvariantCulture);

    private static Task<List<CompanyOption>> ListCompanies(StoreDbContext db, CancellationToken ct) =>
        db.ShipmentCompanies.AsNoTracking().OrderBy(company => company.Name)
            .Select(company => new CompanyOption(company.Id, company.Name, company.Price)).ToListAsync(ct);

    private static async Task<IResult> AddCompany(CompanyInput input, StoreDbContext db, CancellationToken ct)
    {
        var name = input.Name?.Trim();
        if (name is not { Length: > 0 and <= 100 } || input.Price is not decimal price ||
            price < 0 || price >= 1_000_000_000_000_000m || decimal.Round(price, 3) != price)
        {
            return Results.Problem("Enter a company name and a non-negative price with up to three decimals.", statusCode: 400);
        }
        var company = new ShipmentCompany { Name = name, Price = price };
        db.ShipmentCompanies.Add(company);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Results.Problem("This shipment company already exists.", statusCode: 409);
        }
        return Results.Ok(new CompanyOption(company.Id, company.Name, company.Price));
    }

    private sealed record CompanyInput(string? Name, decimal? Price);
    private sealed record CompanyOption(int Id, string Name, decimal Price);
}
