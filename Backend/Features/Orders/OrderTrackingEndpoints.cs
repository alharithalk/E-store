using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Orders;

internal static class OrderTrackingEndpoints
{
    internal static void MapOrderTracking(this WebApplication app)
    {
        var tracking = app.MapGroup("/api/order-tracking");
        tracking.MapPost("/link", FindByLink);
        tracking.MapPost("/phone", FindByPhone);
    }

    private static async Task<IResult> FindByLink(LinkRequest input, StoreDbContext db,
        PaymentReconciliation payments, ThawaniGateway gateway,
        HttpContext http, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (input.Token == Guid.Empty) return Results.NotFound();

        var order = await db.Orders.AsNoTracking().SingleOrDefaultAsync(row => row.TrackingToken == input.Token, ct);
        if (order is null) return Results.NotFound();
        if (order.Status == "AwaitingPayment")
        {
            await payments.Reconcile(order, ct);
            order = await db.Orders.AsNoTracking().SingleAsync(row => row.Id == order.Id, ct);
        }
        return Results.Ok(ToShipment(order, gateway));
    }

    private static async Task<IResult> FindByPhone(PhoneRequest input, StoreDbContext db, ThawaniGateway gateway,
        HttpContext http, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (input.Phone is not { Length: > 0 and <= 32 } ||
            input.Tokens is not { Length: > 0 and <= 50 } ||
            input.Tokens.Any(token => token == Guid.Empty))
        {
            return Results.BadRequest();
        }

        var phone = NormalizePhone(input.Phone);
        if (phone.Length == 0) return Results.BadRequest();

        // A phone number only filters orders whose private tokens are already held by the browser.
        var orders = await db.Orders.AsNoTracking().Where(order => input.Tokens.Contains(order.TrackingToken))
            .OrderByDescending(order => order.CreatedAtUtc).ThenByDescending(order => order.Id).ToListAsync(ct);

        return Results.Ok(orders.Where(order => NormalizePhone(order.CustomerPhone) == phone)
            .Select(order => ToShipment(order, gateway)));
    }

    internal static string NormalizePhone(string phone)
    {
        var digits = string.Concat(phone.Where(char.IsAsciiDigit));
        if (digits.Length == 13 && digits.StartsWith("00968", StringComparison.Ordinal)) return digits[5..];
        if (digits.Length == 11 && digits.StartsWith("968", StringComparison.Ordinal)) return digits[3..];
        return digits;
    }

    private static Shipment ToShipment(Order order, ThawaniGateway gateway) => new(order.Id,
        order.Status == "Fulfilled" ? "Delivered" : order.Status,
        order.Carrier, order.TrackingNumber, order.CreatedAtUtc, order.OnlinePayment,
        gateway.Enabled && order.Status == "AwaitingPayment" && order.PaymentSessionId is string sessionId
            ? gateway.CheckoutUrl(sessionId) : null);

    private sealed record Shipment(int OrderNumber, string Status, string? Carrier,
        string? TrackingNumber, DateTimeOffset CreatedAtUtc, bool OnlinePayment, string? PaymentUrl);
    private sealed record LinkRequest(Guid Token);
    private sealed record PhoneRequest(string? Phone, Guid[]? Tokens);
}
