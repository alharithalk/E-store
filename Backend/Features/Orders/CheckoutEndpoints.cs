using System.ComponentModel.DataAnnotations;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Orders;

internal static class CheckoutEndpoints
{
    internal static void MapCheckout(this WebApplication app) =>
        app.MapPost("/api/orders", PlaceOrder);

    private static async Task<IResult> PlaceOrder(Checkout request, StoreDbContext db, CancellationToken ct)
    {
        var name = request.Name?.Trim();
        var email = request.Email?.Trim();
        var phone = request.Phone?.Trim();
        var address = request.Address?.Trim();
        var lines = request.Items;
        if (request.RequestId == Guid.Empty || name is not { Length: > 0 and <= 150 } ||
            email is not { Length: > 0 and <= 254 } || !new EmailAddressAttribute().IsValid(email) ||
            phone is not { Length: > 0 and <= 32 } || address is not { Length: > 0 and <= 500 } ||
            lines is not { Length: > 0 and <= 50 } ||
            lines.Any(line => line is null || line.ProductId <= 0 || line.Quantity is < 1 or > 99 ||
                line.UnitPrice is < 0 or >= 1_000_000_000_000_000m) ||
            lines.Select(line => line.ProductId).Distinct().Count() != lines.Length)
        {
            return Results.Problem("Check your contact details and cart quantities.", statusCode: 400);
        }

        var existing = await FindOrder(db, request.RequestId, ct);
        if (existing is not null) return ExistingReceipt(existing, name, email, phone, address, request.Governorate, request.Wilaya);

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
                CustomerName = name,
                CustomerEmail = email,
                CustomerPhone = phone,
                ShippingAddress = address,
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

            foreach (var line in lines.OrderBy(line => line.ProductId))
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
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Receipt(order);
        }
        catch (DbUpdateException error) when (error.InnerException is SqlException { Number: 2601 or 2627 })
        {
            existing = await FindOrder(db, request.RequestId, ct);
            if (existing is null) throw;
            return ExistingReceipt(existing, name, email, phone, address, request.Governorate, request.Wilaya);
        }
    }

    private static Task<Order?> FindOrder(StoreDbContext db, Guid requestId, CancellationToken ct) =>
        db.Orders.AsNoTracking().SingleOrDefaultAsync(order => order.CheckoutRequestId == requestId, ct);

    private static IResult ExistingReceipt(Order order, string name, string email, string phone, string address,
        string? governorate, string? wilaya)
    {
        if (order.CustomerName != name ||
            !string.Equals(order.CustomerEmail, email, StringComparison.OrdinalIgnoreCase) ||
            order.CustomerPhone != phone || order.ShippingAddress != address ||
            (order.Governorate is not null && (order.Governorate != governorate || order.Wilaya != wilaya)))
        {
            return Results.Conflict();
        }
        return Receipt(order);
    }

    private static IResult Receipt(Order order) => Results.Ok(new
    {
        OrderNumber = order.Id, order.Status, order.CurrencyCode, order.Subtotal, order.ShippingFee, order.Total,
        order.TrackingToken, order.Carrier, order.TrackingNumber
    });

    private sealed record Checkout(Guid RequestId, string? Name, string? Email, string? Phone, string? Address, Item[]? Items,
        string? Governorate, string? Wilaya, int ShipmentCompanyId, decimal? ExpectedShippingFee);
    private sealed record Item(int ProductId, int Quantity, decimal UnitPrice);
}
