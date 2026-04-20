using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.WinForms;

namespace Licitacheck_Robot;

internal interface INonComprasPortalAdapter
{
    string PortalName { get; }
    bool Matches(string portalName);
    string NormalizeMonitorUrl(string url);
    Task PrepareNavigationAsync(Form1? form, MonitorJob job, WebView2? browser, CancellationToken cancellationToken = default);
    Task<PortalExtractionResult> TryExtractAsync(MonitorJob job, string payloadType, string body, string requestUrl, CancellationToken cancellationToken = default);
    bool RequiresLogin(string pageTextOrUrl);
    bool RequiresCaptcha(string pageTextOrUrl);
    bool ShouldAdvance(PortalExtractionResult result);
    string DescribeState(string pageTextOrUrl);
}
