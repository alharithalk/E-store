namespace Store.Api.Features.Orders;

public sealed class Order
{
    public int Id { get; set; }
    public Guid CheckoutRequestId { get; set; }
    public string? CheckoutFingerprint { get; set; }
    public Guid TrackingToken { get; set; } = Guid.NewGuid();
    public required string CustomerName { get; set; }
    public required string CustomerEmail { get; set; }
    public required string CustomerPhone { get; set; }
    public required string ShippingAddress { get; set; }
    public string? RecipientName { get; set; }
    public string? RecipientPhone { get; set; }
    public string? GiftMessage { get; set; }
    public string Status { get; set; } = "Placed";
    public bool OnlinePayment { get; set; }
    public string? PaymentSessionId { get; set; }
    public DateTimeOffset? PaymentCheckedAtUtc { get; set; }
    public DateTimeOffset? WhatsAppInvoiceAttemptedAtUtc { get; set; }
    public string? Governorate { get; set; }
    public string? Wilaya { get; set; }
    public int? ShipmentCompanyId { get; set; }
    public string? Carrier { get; set; }
    public string? TrackingNumber { get; set; }
    public required string CurrencyCode { get; set; }
    public decimal Subtotal { get; set; }
    public decimal ShippingFee { get; set; }
    public decimal Total { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}
