namespace Store.Api.Features.Catalog;

public sealed class ProductImage
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public required string StorageKey { get; set; }
    public string? AltText { get; set; }
    public int SortOrder { get; set; }
}
