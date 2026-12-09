namespace Store.Api.Features.Catalog;

public sealed class Category
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public required string Code { get; set; }
    public int LastSkuNumber { get; set; }
}
