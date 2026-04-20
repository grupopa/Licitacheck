namespace Licitacheck_Robot;

internal sealed class ComprasMgMonitorAdapter : NonComprasPortalAdapterBase
{
    public override string PortalName => "COMPRAS MG";
    protected override string[] Aliases => new[] { "MG", "PORTAL DE COMPRAS MG", "COMPRASMG" };
}
