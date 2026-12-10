namespace Store.Api.Features.Orders;

public sealed class ShipmentCompany
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public decimal Price { get; set; }
}
