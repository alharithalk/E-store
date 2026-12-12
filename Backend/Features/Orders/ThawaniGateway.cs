using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Store.Api.Features.Orders;

internal sealed class ThawaniGateway(HttpClient client, IConfiguration config)
{
    private const string Host = "https://uatcheckout.thawani.om";
    private const string Sessions = Host + "/api/v1/checkout/session";

    internal bool Enabled => !string.IsNullOrWhiteSpace(config["Thawani:SecretKey"]) &&
        !string.IsNullOrWhiteSpace(config["Thawani:PublishableKey"]) && StoreOrigin is not null;

    private string? StoreOrigin
    {
        get
        {
            if (!Uri.TryCreate(config["Thawani:StoreOrigin"], UriKind.Absolute, out var uri) ||
                (uri.Scheme != "https" && !(uri.IsLoopback && uri.Scheme == "http")) ||
                uri.UserInfo.Length != 0 || uri.PathAndQuery != "/" || uri.Fragment.Length != 0)
            {
                return null;
            }
            return uri.GetLeftPart(UriPartial.Authority);
        }
    }

    internal async Task<string> CreateSession(Order order, CancellationToken ct)
    {
        var callback = StoreOrigin + "/track-order#" + order.TrackingToken;
        using var request = new HttpRequestMessage(HttpMethod.Post, Sessions)
        {
            Content = JsonContent.Create(new
            {
                client_reference_id = Reference(order),
                mode = "payment",
                products = new[] { new { name = $"Store order {order.Id}", quantity = 1, unit_amount = Amount(order) } },
                success_url = callback,
                cancel_url = callback
            })
        };
        var session = await Send(request, ct);
        if (session.SessionId is not { Length: > 0 and <= 120 } id ||
            !id.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_'))
        {
            throw new HttpRequestException("Payment gateway returned an invalid session ID.");
        }
        return id;
    }

    internal string CheckoutUrl(string sessionId) =>
        Host + "/pay/" + Uri.EscapeDataString(sessionId) + "?key=" + Uri.EscapeDataString(config["Thawani:PublishableKey"]!);

    internal async Task<Session> RetrieveSession(Order order, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, Sessions + "/" + Uri.EscapeDataString(order.PaymentSessionId!));
        var session = await Send(request, ct);
        if (session.SessionId != order.PaymentSessionId || session.Reference != Reference(order) ||
            session.Amount != Amount(order) || session.Currency != order.CurrencyCode)
        {
            throw new HttpRequestException("Payment gateway returned a mismatched order reference, amount, or currency.");
        }
        return session;
    }

    private async Task<Session> Send(HttpRequestMessage request, CancellationToken ct)
    {
        request.Headers.Add("Thawani-Api-Key", config["Thawani:SecretKey"]!);
        using var response = await client.SendAsync(request, ct);
        response.EnsureSuccessStatusCode();
        try
        {
            var envelope = await response.Content.ReadFromJsonAsync<Envelope>(cancellationToken: ct);
            return envelope is { Success: true, Data: not null } ? envelope.Data
                : throw new HttpRequestException("Payment gateway rejected the request.");
        }
        catch (JsonException error)
        {
            throw new HttpRequestException("Payment gateway returned an invalid response.", error);
        }
    }

    private static string Reference(Order order) => order.CheckoutRequestId.ToString("N");
    private static int Amount(Order order) => checked((int)(order.Total * 1000m));
    private sealed record Envelope(bool Success, Session? Data);
    internal sealed record Session(
        [property: JsonPropertyName("session_id")] string? SessionId,
        [property: JsonPropertyName("client_reference_id")] string? Reference,
        [property: JsonPropertyName("total_amount")] int Amount,
        [property: JsonPropertyName("currency")] string? Currency,
        [property: JsonPropertyName("payment_status")] string? Status,
        [property: JsonPropertyName("expire_at")] string? ExpiresAt);
}
