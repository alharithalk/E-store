namespace Store.Api.Features.Orders;

internal static class OmanDeliveryAreas
{
    // Oman NCSI Statistical Year Book 2026, Governorates and Wilayats.
    internal static IReadOnlyDictionary<string, string[]> Governorates { get; } = new Dictionary<string, string[]>
    {
        ["Muscat"] = ["Muscat", "Muttrah", "Al Amrat", "Bawshar", "Al Seeb", "Qurayyat"],
        ["Ad Dakhiliyah"] = ["Nizwa", "Jabal Al Akhdar", "Bahla", "Manah", "Al Hamra", "Adam", "Izki", "Samail", "Bid Bid"],
        ["Ad Dhahirah"] = ["Ibri", "Yanqul", "Dhank"],
        ["Al Buraimi"] = ["Al Buraimi", "Mahdah", "Al Sinainah"],
        ["Al Wusta"] = ["Haima", "Mahout", "Duqm", "Al Jazer"],
        ["Dhofar"] = ["Salalah", "Taqah", "Mirbat", "Thumrait", "Sadah", "Rakhyut", "Dhalkut", "Muqshin", "Shalim and Al Hallaniyat Islands", "Al Mazyunah"],
        ["Musandam"] = ["Khasab", "Bukha", "Dibba", "Madha"],
        ["North Al Batinah"] = ["Sohar", "Shinas", "Liwa", "Saham", "Al Khaburah", "Al Suwaiq"],
        ["North Ash Sharqiyah"] = ["Ibra", "Al Mudaybi", "Bidiyah", "Al Qabil", "Wadi Bani Khalid", "Dima Wa At Taiyyin", "Sinaw"],
        ["South Al Batinah"] = ["Ar Rustaq", "Al Awabi", "Nakhal", "Wadi Al Maawil", "Barka", "Al Musanaah"],
        ["South Ash Sharqiyah"] = ["Sur", "Al Kamil Wal Wafi", "Jalan Bani Bu Hassan", "Jalan Bani Bu Ali", "Masirah"]
    };

    internal static bool Contains(string? governorate, string? wilaya) =>
        governorate is not null && wilaya is not null &&
        Governorates.TryGetValue(governorate, out var wilayas) && wilayas.Contains(wilaya);
}
