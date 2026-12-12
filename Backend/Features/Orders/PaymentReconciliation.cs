using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Orders;

internal sealed class PaymentReconciliation(ThawaniGateway gateway, StoreDbContext db,
    ILogger<PaymentReconciliation> logger)
{
    internal async Task Reconcile(Order order, CancellationToken ct)
    {
        if (!gateway.Enabled || order.Status != "AwaitingPayment" || order.PaymentSessionId is null) return;
        var pending = db.Orders.Where(row => row.Id == order.Id && row.Status == "AwaitingPayment");
        var now = DateTimeOffset.UtcNow;
        var checkedBefore = now.AddSeconds(-5);
        if (await pending.Where(row => row.PaymentCheckedAtUtc == null || row.PaymentCheckedAtUtc < checkedBefore)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.PaymentCheckedAtUtc, now), ct) == 0) return;

        ThawaniGateway.Session session;
        try
        {
            session = await gateway.RetrieveSession(order, ct);
        }
        catch (Exception error) when (error is HttpRequestException || error is OperationCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning("Could not verify payment for order {OrderId}. It remains pending.", order.Id);
            return;
        }

        if (session.Status == "paid")
        {
            await pending.ExecuteUpdateAsync(setters => setters.SetProperty(row => row.Status, "Placed"), ct);
            return;
        }

        var expired = session.Status == "unpaid" &&
            DateTimeOffset.TryParse(session.ExpiresAt, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var expiry) &&
            expiry.AddMinutes(5) <= now;
        if (session.Status is not ("cancelled" or "expired") && !expired) return;

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (await pending.ExecuteUpdateAsync(setters => setters.SetProperty(row => row.Status, "Cancelled"), ct) == 0) return;
        var items = await db.OrderItems.Where(item => item.OrderId == order.Id).OrderBy(item => item.ProductId)
            .Select(item => new { item.ProductId, item.Quantity }).ToListAsync(ct);
        foreach (var item in items)
        {
            await db.Products.Where(product => product.Id == item.ProductId).ExecuteUpdateAsync(setters =>
                setters.SetProperty(product => product.StockQuantity, product => product.StockQuantity + item.Quantity), ct);
        }
        await transaction.CommitAsync(ct);
    }
}

internal sealed class PaymentWorker(IServiceScopeFactory scopes, ILogger<PaymentWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                if (!scope.ServiceProvider.GetRequiredService<ThawaniGateway>().Enabled) continue;
                var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
                var reconciliation = scope.ServiceProvider.GetRequiredService<PaymentReconciliation>();
                var orders = await db.Orders.AsNoTracking().Where(order => order.Status == "AwaitingPayment")
                    .OrderBy(order => order.PaymentCheckedAtUtc).ThenBy(order => order.Id).Take(25).ToListAsync(stoppingToken);
                foreach (var order in orders) await reconciliation.Reconcile(order, stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(error, "Payment reconciliation will retry on the next cycle.");
            }
        }
    }
}
