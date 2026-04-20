namespace Licitacheck_Robot;

internal sealed class LicitarDigitalMonitorAdapter : NonComprasPortalAdapterBase
{
    public override string PortalName => "LICITAR DIGITAL";
    protected override string[] Aliases => new[] { "LICITARDIGITAL", "LD" };
}
