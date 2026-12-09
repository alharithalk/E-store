using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

var migrate = args.Contains("--migrate");
var builder = WebApplication.CreateBuilder(args.Where(arg => arg != "--migrate").ToArray());
builder.Services.AddDbContext<StoreDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Store")));
var app = builder.Build();

if (migrate)
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<StoreDbContext>().Database.MigrateAsync();
    return;
}

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));

app.Run();
