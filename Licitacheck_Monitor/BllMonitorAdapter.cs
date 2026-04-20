namespace Licitacheck_Robot;

internal sealed class BllMonitorAdapter : NonComprasPortalAdapterBase
{
    public override string PortalName => "BLL COMPRAS";
    protected override string[] Aliases => new[] { "BLL", "BLLCOMPRAS" };

    public override string NormalizeMonitorUrl(string url)
    {
        return (url ?? string.Empty).Trim().TrimEnd('/');
    }

    internal static string ConvertToMessagesUrl(string url)
    {
        var normalized = (url ?? string.Empty).Trim().TrimEnd('/');
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return string.Empty;
        }

        if (!Uri.TryCreate(normalized, UriKind.Absolute, out var uri))
        {
            return normalized;
        }

        if (!uri.Host.Contains("bllcompras.com", StringComparison.OrdinalIgnoreCase))
        {
            return normalized;
        }

        var param1 = ExtractQueryParam(uri.Query, "param1");
        if (string.IsNullOrWhiteSpace(param1))
        {
            return normalized;
        }

        return $"https://bllcompras.com/BatchList/GetAllUnreadMessages?param1={Uri.EscapeDataString(param1)}";
    }

    private static string ExtractQueryParam(string query, string name)
    {
        if (string.IsNullOrWhiteSpace(query) || string.IsNullOrWhiteSpace(name))
        {
            return string.Empty;
        }

        var raw = query.TrimStart('?');
        if (raw.Length == 0)
        {
            return string.Empty;
        }

        var segments = raw.Split('&', StringSplitOptions.RemoveEmptyEntries);
        foreach (var segment in segments)
        {
            var kv = segment.Split('=', 2);
            if (!string.Equals(kv[0], name, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var value = kv.Length > 1 ? kv[1] : string.Empty;
            return Uri.UnescapeDataString(value.Replace("+", "%20"));
        }

        return string.Empty;
    }
}
