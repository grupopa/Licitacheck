using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.WinForms;

namespace Licitacheck_Robot;

internal abstract class NonComprasPortalAdapterBase : INonComprasPortalAdapter
{
    public abstract string PortalName { get; }
    protected virtual string[] Aliases => Array.Empty<string>();

    public bool Matches(string portalName)
    {
        var normalized = MonitorJobRepository.NormalizePortalKey(portalName);
        if (MonitorJobRepository.NormalizePortalKey(PortalName) == normalized)
        {
            return true;
        }

        return Aliases.Any(alias => MonitorJobRepository.NormalizePortalKey(alias) == normalized);
    }

    public virtual string NormalizeMonitorUrl(string url)
    {
        return (url ?? string.Empty).Trim().TrimEnd('/');
    }

    public virtual Task PrepareNavigationAsync(Form1? form, MonitorJob job, WebView2? browser, CancellationToken cancellationToken = default)
    {
        return Task.CompletedTask;
    }

    public virtual Task<PortalExtractionResult> TryExtractAsync(MonitorJob job, string payloadType, string body, string requestUrl, CancellationToken cancellationToken = default)
    {
        return Task.FromResult(PortalExtractionResult.Empty("running"));
    }

    public virtual bool RequiresLogin(string pageTextOrUrl)
    {
        var text = (pageTextOrUrl ?? string.Empty).ToUpperInvariant();
        return text.Contains("LOGIN") || text.Contains("ENTRAR") || text.Contains("USUARIO") || text.Contains("SENHA");
    }

    public virtual bool RequiresCaptcha(string pageTextOrUrl)
    {
        var text = (pageTextOrUrl ?? string.Empty).ToUpperInvariant();
        return text.Contains("CAPTCHA") || text.Contains("HCAPTCHA") || text.Contains("RECAPTCHA");
    }

    public virtual bool ShouldAdvance(PortalExtractionResult result)
    {
        return result.Success && result.HasNewEvents;
    }

    public virtual string DescribeState(string pageTextOrUrl)
    {
        if (RequiresCaptcha(pageTextOrUrl))
        {
            return "captcha";
        }

        if (RequiresLogin(pageTextOrUrl))
        {
            return "login";
        }

        return "ready";
    }
}
