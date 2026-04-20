namespace Licitacheck_Robot;

internal sealed class BncMonitorAdapter : NonComprasPortalAdapterBase
{
    public override string PortalName => "BNC";
    protected override string[] Aliases => new[] { "BNC COMPRAS", "BOLSA NACIONAL DE COMPRAS" };

    public override string DescribeState(string pageTextOrUrl)
    {
        return "placeholder";
    }
}
