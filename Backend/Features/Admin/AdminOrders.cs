using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Features.Orders;

namespace Store.Api.Features.Admin;

internal static class AdminOrders
{
    internal static void Map(RouteGroupBuilder admin)
    {
        admin.MapShipmentCompanies();
        admin.MapGet("/orders", (StoreDbContext db, CancellationToken ct) =>
            db.Orders.OrderByDescending(order => order.CreatedAtUtc).ThenByDescending(order => order.Id)
                .Select(order => new
                {
                    order.Id, order.CustomerName, order.CustomerPhone, order.ShippingAddress, order.Governorate, order.Wilaya,
                    order.Status, order.Carrier, order.ShipmentCompanyId,
                    order.TrackingNumber, order.Total, order.CurrencyCode, order.CreatedAtUtc, order.OnlinePayment
                }).ToListAsync(ct));
        admin.MapGet("/orders/{id:int}", GetOrderDetails);
        admin.MapPut("/orders/{id:int}/shipment", UpdateShipment);
        admin.MapGet("/dashboard", Dashboard);
    }

    private static async Task<IResult> GetOrderDetails(int id, StoreDbContext db, CancellationToken ct)
    {
        var order = await db.Orders.AsNoTracking().Where(row => row.Id == id)
            .Select(row => new
            {
                row.CustomerPhone, row.CustomerEmail, row.RecipientName, row.RecipientPhone, row.GiftMessage,
                row.Subtotal, row.ShippingFee, row.Total, row.CurrencyCode,
                Items = db.OrderItems.Where(item => item.OrderId == row.Id).OrderBy(item => item.Id)
                    .Select(item => new { item.Id, item.ProductName, item.ProductSku, item.Quantity, item.UnitPrice }).ToList()
            }).SingleOrDefaultAsync(ct);
        return order is null ? Results.NotFound() : Results.Ok(order);
    }

    private static async Task<IResult> UpdateShipment(int id, Shipment input, StoreDbContext db, CancellationToken ct)
    {
        if (input.Status is not ("Shipped" or "Delivered") || input.ShipmentCompanyId <= 0)
        {
            return Results.Problem("Choose a shipment company and status.", statusCode: 400);
        }
        var company = await db.ShipmentCompanies.FindAsync([input.ShipmentCompanyId], ct);
        if (company is null) return Results.Problem("Choose an available shipment company.", statusCode: 400);
        var order = await db.Orders.FindAsync([id], ct);
        if (order is null) return Results.NotFound();
        if (order.Status is "AwaitingPayment" or "Cancelled")
            return Results.Problem("This order cannot be shipped while payment is pending or cancelled.", statusCode: 409);
        if (order.Status == "Placed" && input.Status == "Delivered" ||
            order.Status is "Delivered" or "Fulfilled" && input.Status == "Shipped")
        {
            return Results.Problem("Shipment status must move forward in order.", statusCode: 409);
        }
        var priorStatus = order.Status;
        var updated = await db.Orders.Where(row => row.Id == id && row.Status == priorStatus)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(row => row.Carrier, company.Name)
                .SetProperty(row => row.ShipmentCompanyId, company.Id)
                .SetProperty(row => row.TrackingNumber, order.TrackingNumber ?? DeliveryOptions.TrackingNumber(id))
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
                Value = byDay[date].Where(order => order.CurrencyCode == "OMR" &&
                    order.Status is not ("AwaitingPayment" or "Cancelled")).Sum(order => order.Total)
            };
        });
        var statuses = orders.GroupBy(order => order.Status)
            .Select(group => new { Status = group.Key, Count = group.Count() }).OrderBy(group => group.Status);
        return Results.Ok(new { Days = days, Statuses = statuses, Currency = "OMR" });
    }

    private sealed record Shipment(string? Status, int ShipmentCompanyId);
}
