using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Orders;

internal static class CheckoutEndpoints
{
    internal static void MapCheckout(this WebApplication app) =>
        app.MapPost("/api/orders", PlaceOrder);

    private static async Task<IResult> PlaceOrder(Checkout request, StoreDbContext db, ThawaniGateway gateway, CancellationToken ct)
    {
        var name = request.Name?.Trim();
        var email = request.Email?.Trim();
        var phone = request.Phone?.Trim();
        var address = request.Address?.Trim();
        var recipientName = request.IsGift == true ? request.RecipientName?.Trim() : null;
        var recipientPhone = request.IsGift == true ? request.RecipientPhone?.Trim() : null;
        var giftMessage = request.IsGift == false ? null : request.GiftMessage?.Trim();
        if (request.IsGift == true && (recipientName is not { Length: > 0 and <= 150 } ||
            recipientPhone is not { Length: > 0 and <= 32 } || !recipientPhone.Any(char.IsDigit)))
        {
            return Results.Problem("Enter the gift recipient’s name and phone number.", statusCode: 400);
        }
        if (giftMessage?.Length == 0) giftMessage = null;
        var online = request.PaymentMethod == "online";
        var lines = request.Items;
        if (request.RequestId == Guid.Empty || name is not { Length: > 0 and <= 150 } ||
            email is not { Length: > 0 and <= 254 } || !new EmailAddressAttribute().IsValid(email) ||
            phone is not { Length: > 0 and <= 32 } || address is not { Length: > 0 and <= 500 } ||
            giftMessage?.Length > 300 || request.PaymentMethod is not (null or "cod" or "online") ||
            lines is not { Length: > 0 and <= 50 } ||
            lines.Any(line => line is null || line.ProductId <= 0 || line.Quantity is < 1 or > 99 ||
                line.UnitPrice is < 0 or >= 1_000_000_000_000_000m) ||
            lines.Select(line => line.ProductId).Distinct().Count() != lines.Length)
        {
            return Results.Problem("Check your contact details and cart quantities.", statusCode: 400);
        }

        var sortedLines = lines.OrderBy(line => line.ProductId).ToArray();
        var fingerprint = CreateFingerprint(request, sortedLines, online, giftMessage);
        var existing = await FindOrder(db, request.RequestId, ct);
        if (existing is not null)
            return await ExistingReceipt(existing, request, sortedLines, fingerprint, db, gateway, ct);

        if (online && !gateway.Enabled)
            return Results.Problem("Online payment is currently unavailable. Choose payment on delivery.", statusCode: 503);

        if (!OmanDeliveryAreas.Contains(request.Governorate, request.Wilaya) ||
            request.ShipmentCompanyId <= 0 || request.ExpectedShippingFee is null)
        {
            return Results.Problem("Choose a valid governorate, wilaya, and shipment company.", statusCode: 400);
        }

        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var company = await db.ShipmentCompanies.FindAsync([request.ShipmentCompanyId], ct);
            if (company is null || company.Price != request.ExpectedShippingFee)
            {
                return Results.Problem("The delivery option changed. Review the delivery price and try again.", statusCode: 409);
            }
            var order = new Order
            {
                CheckoutRequestId = request.RequestId,
                CheckoutFingerprint = fingerprint,
                CustomerName = name,
                CustomerEmail = email,
                CustomerPhone = phone,
                ShippingAddress = address,
                RecipientName = recipientName,
                RecipientPhone = recipientPhone,
                GiftMessage = giftMessage,
                OnlinePayment = online,
                Status = online ? "AwaitingPayment" : "Placed",
                CurrencyCode = "OMR",
                Governorate = request.Governorate,
                Wilaya = request.Wilaya,
                ShipmentCompanyId = company.Id,
                Carrier = company.Name,
                ShippingFee = company.Price,
                CreatedAtUtc = DateTimeOffset.UtcNow
            };
            db.Orders.Add(order);
            await db.SaveChangesAsync(ct);

            order.TrackingNumber = DeliveryOptions.TrackingNumber(order.Id);

            foreach (var line in sortedLines)
            {
                var available = db.Products.Where(product => product.Id == line.ProductId &&
                    product.IsActive && product.StockQuantity >= line.Quantity && product.Price == line.UnitPrice);
                var updated = await available.ExecuteUpdateAsync(setters => setters
                    .SetProperty(product => product.StockQuantity, product => product.StockQuantity - line.Quantity), ct);
                if (updated == 0)
                {
                    return Results.Problem("A price or stock level changed. Review your cart and try again.", statusCode: 409);
                }

                var product = await db.Products.AsNoTracking().SingleAsync(item => item.Id == line.ProductId, ct);
                db.OrderItems.Add(new OrderItem
                {
                    OrderId = order.Id, ProductId = product.Id, ProductName = product.Name,
                    ProductSku = product.Sku, UnitPrice = product.Price, Quantity = line.Quantity
                });
                order.Subtotal += product.Price * line.Quantity;
            }

            order.Total = order.Subtotal + order.ShippingFee;
            if (order.Total >= 1_000_000_000_000_000m)
            {
                return Results.Problem("This order exceeds the maximum order value.", statusCode: 400);
            }
            if (online)
            {
                if (order.Total <= 0 || order.Total * 1000m > int.MaxValue)
                    return Results.Problem("This total is outside the online payment range.", statusCode: 400);
                order.PaymentSessionId = await gateway.CreateSession(order, ct);
            }
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Receipt(order, gateway);
        }
        catch (Exception error) when (error is HttpRequestException || error is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return Results.Problem("Could not start online payment. Retry or select payment on delivery.", statusCode: 503);
        }
        catch (DbUpdateException error) when (error.InnerException is SqlException { Number: 2601 or 2627 })
        {
            existing = await FindOrder(db, request.RequestId, ct);
            if (existing is null) throw;
            return await ExistingReceipt(existing, request, sortedLines, fingerprint, db, gateway, ct);
        }
    }

    private static Task<Order?> FindOrder(StoreDbContext db, Guid requestId, CancellationToken ct) =>
        db.Orders.AsNoTracking().SingleOrDefaultAsync(order => order.CheckoutRequestId == requestId, ct);

    private static async Task<IResult> ExistingReceipt(Order order, Checkout request, Item[] lines,
        string fingerprint, StoreDbContext db, ThawaniGateway gateway, CancellationToken ct)
    {
        if (order.CustomerName != request.Name?.Trim() ||
            !string.Equals(order.CustomerEmail, request.Email?.Trim(), StringComparison.OrdinalIgnoreCase) ||
            order.CustomerPhone != request.Phone?.Trim() || order.ShippingAddress != request.Address?.Trim() ||
            order.RecipientName != (request.IsGift == true ? request.RecipientName?.Trim() : null) ||
            order.RecipientPhone != (request.IsGift == true ? request.RecipientPhone?.Trim() : null) ||
            (order.Governorate is not null && (order.Governorate != request.Governorate || order.Wilaya != request.Wilaya)))
        {
            return ChangedRetry();
        }

        if (order.CheckoutFingerprint is string savedFingerprint)
        {
            return savedFingerprint == fingerprint ? Receipt(order, gateway) : ChangedRetry();
        }
        if (request.PaymentMethod == "online" || !string.IsNullOrWhiteSpace(request.GiftMessage) ||
            order.ShipmentCompanyId.GetValueOrDefault() != request.ShipmentCompanyId ||
            (request.ExpectedShippingFee ?? order.ShippingFee) != order.ShippingFee)
        {
            return ChangedRetry();
        }

        // Orders placed before fingerprints used the saved line items as their checkout record.
        var savedLines = await db.OrderItems.AsNoTracking().Where(item => item.OrderId == order.Id)
            .OrderBy(item => item.ProductId)
            .Select(item => new Item(item.ProductId, item.Quantity, item.UnitPrice)).ToListAsync(ct);
        return savedLines.SequenceEqual(lines) ? Receipt(order, gateway) : ChangedRetry();
    }

    private static IResult ChangedRetry() => Results.Problem(
        "This checkout attempt belongs to a different order. Check your earlier confirmation before placing another order.",
        statusCode: 409, type: "/problems/checkout-request-changed");

    private static string CreateFingerprint(Checkout request, Item[] lines, bool online, string? giftMessage)
    {
        // Normalize decimal formatting so an equivalent retry can use a different JSON scale.
        var order = new
        {
            request.ShipmentCompanyId,
            Fee = request.ExpectedShippingFee?.ToString("G29", CultureInfo.InvariantCulture),
            Lines = lines.Select(line => new
            {
                line.ProductId, line.Quantity,
                Price = line.UnitPrice.ToString("G29", CultureInfo.InvariantCulture)
            })
        };
        // Keep payment-on-delivery retries compatible with fingerprints written before online payments.
        var payload = online || giftMessage is not null
            ? JsonSerializer.SerializeToUtf8Bytes(new { Order = order, Online = online, GiftMessage = giftMessage })
            : JsonSerializer.SerializeToUtf8Bytes(order);
        return Convert.ToHexString(SHA256.HashData(payload));
    }

    private static IResult Receipt(Order order, ThawaniGateway gateway) => Results.Ok(new
    {
        OrderNumber = order.Id, order.Status, order.CurrencyCode, order.Subtotal, order.ShippingFee, order.Total,
        order.TrackingToken, order.Carrier, order.TrackingNumber, order.OnlinePayment,
        PaymentUrl = gateway.Enabled && order.Status == "AwaitingPayment" && order.PaymentSessionId is string sessionId
            ? gateway.CheckoutUrl(sessionId) : null
    });

    private sealed record Checkout(Guid RequestId, string? Name, string? Email, string? Phone, string? Address, Item[]? Items,
        string? Governorate, string? Wilaya, int ShipmentCompanyId, decimal? ExpectedShippingFee,
        string? PaymentMethod, string? GiftMessage, bool? IsGift, string? RecipientName, string? RecipientPhone);
    private sealed record Item(int ProductId, int Quantity, decimal UnitPrice);
}
