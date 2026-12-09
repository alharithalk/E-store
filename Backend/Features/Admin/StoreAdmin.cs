using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;

namespace Store.Api.Features.Admin;

internal static class StoreAdmin
{
    private const int UploadLimit = 5 * 1024 * 1024;

    internal static void AddStoreAdmin(this IServiceCollection services)
    {
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
        {
            options.Cookie.Name = "Store.Admin";
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };
        });
        services.AddAuthorization(options =>
            options.AddPolicy("StoreAdmin", policy => policy.RequireRole("Admin")));
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddFixedWindowLimiter("AdminLogin", limiter =>
            {
                limiter.PermitLimit = 10;
                limiter.Window = TimeSpan.FromMinutes(1);
            });
        });
        services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(options =>
            options.MultipartBodyLengthLimit = UploadLimit);
    }

    internal static void MapStoreAdmin(this WebApplication app)
    {
        var admin = app.MapGroup("/api/admin");
        admin.AddEndpointFilter(async (context, next) =>
        {
            var request = context.HttpContext.Request;
            if (!HttpMethods.IsGet(request.Method) && request.Headers["X-Store-Admin"] != "1")
            {
                return Results.BadRequest();
            }
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });
        admin.MapPost("/login", SignIn).RequireRateLimiting("AdminLogin");

        var secured = admin.MapGroup("").RequireAuthorization("StoreAdmin");
        secured.MapGet("/session", () => Results.Ok());
        secured.MapPost("/logout", (HttpContext http) => http.SignOutAsync());
        AdminProducts.Map(secured, UploadLimit);
        AdminOrders.Map(secured);
    }

    private static async Task<IResult> SignIn(Login input, IConfiguration config, HttpContext http)
    {
        var password = config["Admin:Password"];
        if (string.IsNullOrWhiteSpace(password) || password.Length < 16)
        {
            return Results.Problem("Configure a local admin password of at least 16 characters.", statusCode: 503);
        }
        if (input.Password is null || input.Password.Length > 256 ||
            !CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes(password)),
                SHA256.HashData(Encoding.UTF8.GetBytes(input.Password))))
        {
            return Results.Unauthorized();
        }

        var identity = new ClaimsIdentity(
            [new(ClaimTypes.Name, "Store Admin"), new(ClaimTypes.Role, "Admin")],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await http.SignInAsync(new ClaimsPrincipal(identity));
        return Results.NoContent();
    }

    private sealed record Login(string? Password);
}
