using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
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
    private const string SandboxSender = "whatsapp:+14155238886";

    internal async Task SendReadyInvoices(CancellationToken ct)
    {
        var settings = config.GetSection("WhatsApp");
        var recipient = settings["TestRecipient"];
        var accountSid = settings["TwilioAccountSid"];
        var authToken = settings["TwilioAuthToken"];
        if (recipient is not { Length: >= 8 and <= 15 } || !recipient.All(char.IsAsciiDigit) ||
            accountSid is not { Length: 34 } || !accountSid.StartsWith("AC", StringComparison.Ordinal) ||
            !accountSid.Skip(2).All(char.IsAsciiHexDigit) || string.IsNullOrWhiteSpace(authToken) ||
            !DateTimeOffset.TryParseExact(settings["TestFromUtc"], "yyyy-MM-dd'T'HH:mm:ss'Z'",
                CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var testFrom))
            return;

        var phone = OrderTrackingEndpoints.NormalizePhone(recipient);
        var eligible = db.Orders.Where(order => order.CreatedAtUtc >= testFrom &&
            order.WhatsAppInvoiceAttemptedAtUtc == null &&
            (order.Status == "Placed" || order.Status == "Shipped" || order.Status == "Delivered"));
        var orders = await eligible.AsNoTracking().OrderBy(order => order.Id).ToListAsync(ct);
        foreach (var order in orders.Where(order => OrderTrackingEndpoints.NormalizePhone(order.CustomerPhone) == phone).Take(1))
        {
            var items = await db.OrderItems.AsNoTracking().Where(item => item.OrderId == order.Id)
                .OrderBy(item => item.Id).ToListAsync(ct);
            var body = BuildMessage(order, items);
            // Claim before sending so checkout retries, concurrent workers, and unknown provider outcomes do not duplicate messages.
            if (await eligible.Where(row => row.Id == order.Id).ExecuteUpdateAsync(setters =>
                setters.SetProperty(row => row.WhatsAppInvoiceAttemptedAtUtc, DateTimeOffset.UtcNow), ct) == 0) continue;

            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://api.twilio.com/2010-04-01/Accounts/{accountSid}/Messages.json");
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes($"{accountSid}:{authToken}")));
            request.Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["From"] = SandboxSender,
                ["To"] = $"whatsapp:+{recipient}",
                ["Body"] = body
            });
            try
            {
                using var response = await client.SendAsync(request, ct);
                if (response.IsSuccessStatusCode)
                    logger.LogInformation("Twilio accepted the WhatsApp test invoice for order {OrderId}.", order.Id);
                else
                    logger.LogWarning("Twilio rejected the WhatsApp test invoice for order {OrderId} (HTTP {StatusCode}, code {ErrorCode}).",
                        order.Id, (int)response.StatusCode, await ReadErrorCode(response, ct));
            }
            catch (Exception error) when (error is HttpRequestException ||
                error is OperationCanceledException && !ct.IsCancellationRequested)
            {
                logger.LogWarning("WhatsApp test invoice delivery could not be confirmed for order {OrderId}.", order.Id);
            }
        }
    }

    private static async Task<int?> ReadErrorCode(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            return json.RootElement.ValueKind == JsonValueKind.Object &&
                json.RootElement.TryGetProperty("code", out var code) &&
                code.ValueKind == JsonValueKind.Number && code.TryGetInt32(out var value) ? value : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string BuildMessage(Order order, List<OrderItem> items)
    {
        string Amount(decimal value) => $"{order.CurrencyCode} {value.ToString("0.000", CultureInfo.InvariantCulture)}";
        var message = new StringBuilder($"E-store test invoice #{order.Id}\n");
        foreach (var item in items)
        {
            var line = $"{item.Quantity} × {item.ProductName} — {Amount(item.UnitPrice * item.Quantity)}";
            if (message.Length + line.Length > 1400)
            {
                message.AppendLine("More items are listed on your store invoice.");
                break;
            }
            message.AppendLine(line);
        }
        message.AppendLine($"Subtotal: {Amount(order.Subtotal)}");
        message.AppendLine($"Delivery: {Amount(order.ShippingFee)}");
        message.AppendLine($"Total: {Amount(order.Total)}");
        message.Append(order.OnlinePayment ? "Paid via Thawani" : "Cash on delivery");
        return message.ToString();
    }
}
