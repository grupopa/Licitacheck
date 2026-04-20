namespace Licitacheck_Robot;

internal sealed class MonitorEvent
{
    public string Id { get; set; } = string.Empty;
    public long JobId { get; set; }
    public string Portal { get; set; } = string.Empty;
    public string AuctionId { get; set; } = string.Empty;
    public string CompraIdentityKey { get; set; } = string.Empty;
    public string Item { get; set; } = string.Empty;
    public string DataHora { get; set; } = string.Empty;
    public string Remetente { get; set; } = string.Empty;
    public string Texto { get; set; } = string.Empty;
    public bool CitouEmpresa { get; set; }
    public string EventHash { get; set; } = string.Empty;
    public string CriadoEm { get; set; } = string.Empty;
}
