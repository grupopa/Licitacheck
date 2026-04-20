using System.Collections.Generic;

namespace Licitacheck_Robot;

internal sealed class PortalExtractionResult
{
    public bool Success { get; set; }
    public bool HasNewEvents { get; set; }
    public bool RequiresAttention { get; set; }
    public bool RequiresManualLogin { get; set; }
    public bool RequiresCaptcha { get; set; }
    public string Status { get; set; } = "pending";
    public string Error { get; set; } = string.Empty;
    public List<MonitorEvent> Events { get; set; } = new();

    public static PortalExtractionResult Empty(string status = "pending")
    {
        return new PortalExtractionResult
        {
            Success = true,
            Status = status
        };
    }
}
