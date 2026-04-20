namespace Licitacheck_Robot;

internal sealed class PcpMonitorAdapter : NonComprasPortalAdapterBase
{
    public override string PortalName => "PORTAL DE COMPRAS PUBLICAS";
    protected override string[] Aliases => new[]
    {
        "PORTAL DE COMPRAS PÚBLICAS",
        "COMPRAS PUBLICAS",
        "PCP",
        "PORTAL DE COMPRAS PUBLICAS LTDA"
    };
}
