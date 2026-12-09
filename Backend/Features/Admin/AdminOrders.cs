using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Admin;

internal static class AdminOrders
{
    internal static void Map(RouteGroupBuilder admin)
    {
        admin.MapGet("/orders", (StoreDbContext db, CancellationToken ct) =>
            db.Orders.OrderByDescending(order => order.CreatedAtUtc).ThenByDescending(order => order.Id)
                .Select(order => new
                {
                    order.Id, order.CustomerName, order.ShippingAddress, order.Status, order.Carrier,
                    order.TrackingNumber, order.Total, order.CurrencyCode, order.CreatedAtUtc
                }).ToListAsync(ct));
        admin.MapPut("/orders/{id:int}/shipment", UpdateShipment);
        admin.MapGet("/dashboard", Dashboard);
    }

    private static async Task<IResult> UpdateShipment(int id, Shipment input, StoreDbContext db, CancellationToken ct)
    {
        var carrier = input.Carrier?.Trim();
        var tracking = input.TrackingNumber?.Trim();
        if (input.Status is not ("Shipped" or "Delivered") ||
            string.IsNullOrEmpty(carrier) || carrier.Length > 100 ||
            string.IsNullOrEmpty(tracking) || tracking.Length > 100)
        {
            return Results.Problem("Enter a carrier and tracking number and choose a shipment status.", statusCode: 400);
        }
        var order = await db.Orders.FindAsync([id], ct);
        if (order is null) return Results.NotFound();
        if (order.Status == "Placed" && input.Status == "Delivered" ||
            order.Status is "Delivered" or "Fulfilled" && input.Status == "Shipped")
        {
            return Results.Problem("Shipment status must move forward in order.", statusCode: 409);
        }
        var priorStatus = order.Status;
        var updated = await db.Orders.Where(row => row.Id == id && row.Status == priorStatus)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(row => row.Carrier, carrier)
                .SetProperty(row => row.TrackingNumber, tracking)
                .SetProperty(row => row.Status, input.Status), ct);
        if (updated == 0) return Results.Conflict();
        return Results.NoContent();
    }

    private static async Task<IResult> Dashboard(StoreDbContext db, CancellationToken ct)
    {
        var start = DateTimeOffset.UtcNow.Date.AddDays(-13);
        var orders = await db.Orders.AsNoTracking().Where(order => order.CreatedAtUtc >= start)
            .Select(order => new { order.CreatedAtUtc, order.Total, order.CurrencyCode, order.Status }).ToListAsync(ct);
        var byDay = orders.ToLookup(order => order.CreatedAtUtc.UtcDateTime.Date);
        var days = Enumerable.Range(0, 14).Select(offset =>
        {
            var date = start.AddDays(offset);
            return new
            {
                Date = DateOnly.FromDateTime(date),
                Orders = byDay[date].Count(),
                Value = byDay[date].Where(order => order.CurrencyCode == "OMR").Sum(order => order.Total)
            };
        });
        var statuses = orders.GroupBy(order => order.Status)
            .Select(group => new { Status = group.Key, Count = group.Count() }).OrderBy(group => group.Status);
        return Results.Ok(new { Days = days, Statuses = statuses, Currency = "OMR" });
    }

    private sealed record Shipment(string? Status, string? Carrier, string? TrackingNumber);
}
