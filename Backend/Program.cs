using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Features.Catalog;
using Store.Api.Features.Admin;
using Store.Api.Features.Orders;

var migrate = args.Contains("--migrate");
var seedDemo = migrate && args.Contains("--seed-demo");
var builder = WebApplication.CreateBuilder(args.Where(arg => arg is not "--migrate" and not "--seed-demo").ToArray());
builder.Services.AddStoreAdmin();
builder.Services.AddHttpClient<ThawaniGateway>(client => client.Timeout = TimeSpan.FromSeconds(10))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddScoped<PaymentReconciliation>();
builder.Services.AddHostedService<PaymentWorker>();
builder.Services.AddHttpClient<WhatsAppInvoiceSender>(client => client.Timeout = TimeSpan.FromSeconds(15))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHostedService<WhatsAppInvoiceWorker>();
builder.Services.AddDbContext<StoreDbContext>(options =>
{
    options.UseSqlServer(builder.Configuration.GetConnectionString("Store"));
    if (seedDemo)
    {
        options.UseAsyncSeeding((context, _, cancellationToken) =>
            DemoData.SeedAsync((StoreDbContext)context, cancellationToken));
    }
});
var app = builder.Build();

if (migrate)
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<StoreDbContext>().Database.MigrateAsync();
    return;
}

app.UseStaticFiles();
app.UseRateLimiter();
app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapProductCatalog();
app.MapStoreAdmin();
app.MapCheckout();
app.MapDeliveryOptions();
app.MapOrderTracking();

app.Run();
