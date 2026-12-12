using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Orders;

internal sealed class WhatsAppInvoiceWorker(IServiceScopeFactory scopes, ILogger<WhatsAppInvoiceWorker> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(15));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<WhatsAppInvoiceSender>().SendReadyInvoices(stoppingToken);
            }
            catch (Exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Could not check for WhatsApp test invoices. The worker will check again.");
            }
        }
    }
}

internal sealed class WhatsAppInvoiceSender(HttpClient client, IConfiguration config, StoreDbContext db,
    ILogger<WhatsAppInvoiceSender> logger)
{
    internal async Task SendReadyInvoices(CancellationToken ct)
    {
        var settings = config.GetSection("WhatsApp");
        var recipient = settings["TestRecipient"];
        var phoneId = settings["PhoneNumberId"];
        var accessToken = settings["AccessToken"];
        if (recipient is not { Length: >= 8 and <= 15 } || !recipient.All(char.IsAsciiDigit) ||
            string.IsNullOrEmpty(phoneId) || !phoneId.All(char.IsAsciiDigit) ||
            string.IsNullOrWhiteSpace(accessToken) ||
            !DateTimeOffset.TryParseExact(settings["TestFromUtc"], "yyyy-MM-dd'T'HH:mm:ss'Z'",
                CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var testFrom))
            return;

        var phone = OrderTrackingEndpoints.NormalizePhone(recipient);
        var eligible = db.Orders.Where(order => order.CreatedAtUtc >= testFrom &&
            order.WhatsAppInvoiceAttemptedAtUtc == null &&
            (order.Status == "Placed" || order.Status == "Shipped" || order.Status == "Delivered"));
        var orders = await eligible.AsNoTracking().OrderBy(order => order.Id).ToListAsync(ct);
        foreach (var order in orders.Where(order => OrderTrackingEndpoints.NormalizePhone(order.CustomerPhone) == phone).Take(10))
        {
            var items = await db.OrderItems.AsNoTracking().Where(item => item.OrderId == order.Id)
                .OrderBy(item => item.Id).ToListAsync(ct);
            var body = BuildMessage(order, items);
            // Claim before sending so checkout retries, concurrent workers, and unknown provider outcomes do not duplicate messages.
            if (await eligible.Where(row => row.Id == order.Id).ExecuteUpdateAsync(setters =>
                setters.SetProperty(row => row.WhatsAppInvoiceAttemptedAtUtc, DateTimeOffset.UtcNow), ct) == 0) continue;

            using var request = new HttpRequestMessage(HttpMethod.Post, $"https://graph.facebook.com/v27.0/{phoneId}/messages");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            request.Content = JsonContent.Create(new
            {
                messaging_product = "whatsapp",
                to = recipient,
                type = "text",
                text = new { body }
            });
            try
            {
                using var response = await client.SendAsync(request, ct);
                if (response.IsSuccessStatusCode)
                    logger.LogInformation("Meta accepted the WhatsApp test invoice for order {OrderId}.", order.Id);
                else
                    logger.LogWarning("Meta rejected the WhatsApp test invoice for order {OrderId} (HTTP {StatusCode}).",
                        order.Id, (int)response.StatusCode);
            }
            catch (Exception error) when (error is HttpRequestException ||
                error is OperationCanceledException && !ct.IsCancellationRequested)
            {
                logger.LogWarning("WhatsApp test invoice delivery could not be confirmed for order {OrderId}.", order.Id);
            }
        }
    }

    private static string BuildMessage(Order order, List<OrderItem> items)
    {
        string Amount(decimal value) => $"{order.CurrencyCode} {value.ToString("0.000", CultureInfo.InvariantCulture)}";
        var message = new StringBuilder($"E-store test invoice #{order.Id}\n");
        foreach (var item in items)
        {
            if (message.Length + item.ProductName.Length > 3400)
            {
                message.AppendLine("More items are listed on your store invoice.");
                break;
            }
            message.AppendLine($"{item.Quantity} × {item.ProductName} — {Amount(item.UnitPrice * item.Quantity)}");
        }
        message.AppendLine($"Subtotal: {Amount(order.Subtotal)}");
        message.AppendLine($"Delivery: {Amount(order.ShippingFee)}");
        message.AppendLine($"Total: {Amount(order.Total)}");
        message.Append(order.OnlinePayment ? "Paid via Thawani" : "Cash on delivery");
        return message.ToString();
    }
}
