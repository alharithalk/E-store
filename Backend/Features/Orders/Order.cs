namespace Store.Api.Features.Orders;

public sealed class Order
{
    public int Id { get; set; }
    public Guid CheckoutRequestId { get; set; }
    public Guid TrackingToken { get; set; } = Guid.NewGuid();
    public required string CustomerName { get; set; }
    public required string CustomerEmail { get; set; }
    public required string CustomerPhone { get; set; }
    public required string ShippingAddress { get; set; }
    public string Status { get; set; } = "Placed";
    public string? Carrier { get; set; }
    public string? TrackingNumber { get; set; }
    public required string CurrencyCode { get; set; }
    public decimal Subtotal { get; set; }
    public decimal ShippingFee { get; set; }
    public decimal Total { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}
