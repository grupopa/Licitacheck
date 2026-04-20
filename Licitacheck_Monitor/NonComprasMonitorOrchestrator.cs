using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Web.WebView2.WinForms;

namespace Licitacheck_Robot;

internal sealed class NonComprasMonitorOrchestrator
{
    private readonly MonitorJobRepository _repository;
    private readonly MonitorEventPersistenceService _eventPersistence;
    private readonly List<INonComprasPortalAdapter> _adapters;
    private readonly Dictionary<string, List<MonitorJob>> _jobsByPortal = new(StringComparer.OrdinalIgnoreCase);
    private readonly string _assignedAgent = Environment.MachineName;

    public NonComprasMonitorOrchestrator(
        MonitorJobRepository repository,
        MonitorEventPersistenceService eventPersistence,
        IEnumerable<INonComprasPortalAdapter> adapters)
    {
        _repository = repository;
        _eventPersistence = eventPersistence;
        _adapters = adapters.ToList();
    }

    public event Action<MonitorJob, string>? JobStatusChanged;

    public void EnsureSchema()
    {
        _repository.EnsureSchema();
    }

    public IReadOnlyList<MonitorJob> LoadActiveJobs(string? cnpj = null)
    {
        var jobs = _repository.LoadActiveNonComprasJobs(cnpj);
        _jobsByPortal.Clear();
        foreach (var group in jobs.GroupBy(job => NormalizePortal(job.Portal), StringComparer.OrdinalIgnoreCase))
        {
            _jobsByPortal[group.Key] = group.ToList();
        }

        return jobs;
    }

    public IReadOnlyList<MonitorJob> AssignPortalJobs(string portal, string cnpj)
    {
        var key = NormalizePortal(portal);
        var jobs = _repository
            .LoadJobsByPortal(portal, cnpj)
            .Where(job => !job.IsComprasGov)
            .ToList();

        if (jobs.Count == 0 && !string.IsNullOrWhiteSpace(cnpj))
        {
            var cnpjKey = NormalizeCnpj(cnpj);
            jobs = _repository
                .LoadJobsByPortal(portal, null)
                .Where(job => !job.IsComprasGov && CnpjMatches(job.Cnpj, cnpjKey))
                .ToList();
        }

        _jobsByPortal[key] = jobs;
        foreach (var job in jobs)
        {
            var nextStatus = string.Equals(job.Status, "paused", StringComparison.OrdinalIgnoreCase) ? "paused" : "assigned";
            job.AssignedAgent = _assignedAgent;
            job.Status = nextStatus;
            _repository.UpdateJobStatus(job.Id, nextStatus, _assignedAgent);
            _repository.UpdateJobHeartbeat(job.Id, _assignedAgent);
            JobStatusChanged?.Invoke(job, nextStatus);
        }

        return jobs;
    }

    public MonitorJob? GetFirstRunnableJob(string portal)
    {
        var key = NormalizePortal(portal);
        if (_jobsByPortal.TryGetValue(key, out var jobs))
        {
            return jobs.FirstOrDefault(job => job.Ativo && !string.Equals(job.Status, "paused", StringComparison.OrdinalIgnoreCase));
        }

        return null;
    }

    public string GetInitialNavigationTarget(string portal, string fallbackUrl)
    {
        var job = GetFirstRunnableJob(portal);
        return string.IsNullOrWhiteSpace(job?.MonitorUrl) ? fallbackUrl : NormalizeUrl(portal, job.MonitorUrl);
    }

    public List<MonitorJob> GetPortalJobs(string portal)
    {
        var key = NormalizePortal(portal);
        return _jobsByPortal.TryGetValue(key, out var jobs) ? jobs.ToList() : new List<MonitorJob>();
    }

    public List<MonitorJob> GetPortalJobsByCnpj(string portal, string cnpj)
    {
        var cnpjKey = NormalizeCnpj(cnpj);
        return GetPortalJobs(portal)
            .Where(job => CnpjMatches(job.Cnpj, cnpjKey))
            .ToList();
    }

    public MonitorJob? MatchJobByUrl(string portal, string url)
    {
        var normalizedUrl = NormalizeUrl(portal, url);
        return GetPortalJobs(portal).FirstOrDefault(job =>
            string.Equals(NormalizeUrl(job.Portal, job.MonitorUrl), normalizedUrl, StringComparison.OrdinalIgnoreCase));
    }

    public void NotifyNavigation(string portal, string url)
    {
        var job = MatchJobByUrl(portal, url) ?? GetFirstRunnableJob(portal);
        if (job == null)
        {
            return;
        }

        job.Status = "running";
        _repository.UpdateJobStatus(job.Id, "running", _assignedAgent);
        _repository.UpdateJobLastCheck(job.Id);
        JobStatusChanged?.Invoke(job, "running");
    }

    public void NotifyHeartbeat(string portal, string? url = null)
    {
        var job = !string.IsNullOrWhiteSpace(url) ? MatchJobByUrl(portal, url) : GetFirstRunnableJob(portal);
        if (job == null)
        {
            return;
        }

        _repository.UpdateJobHeartbeat(job.Id, _assignedAgent);
        JobStatusChanged?.Invoke(job, "heartbeat");
    }

    public void NotifyAttention(string portal, string url, string detail)
    {
        var job = MatchJobByUrl(portal, url) ?? GetFirstRunnableJob(portal);
        if (job == null)
        {
            return;
        }

        job.Status = "attention";
        job.LastError = detail ?? string.Empty;
        _repository.UpdateJobStatus(job.Id, "attention", _assignedAgent);
        _repository.UpdateJobError(job.Id, job.LastError);
        JobStatusChanged?.Invoke(job, "attention");
    }

    public void NotifyError(string portal, string? url, string error)
    {
        var job = !string.IsNullOrWhiteSpace(url) ? MatchJobByUrl(portal, url) : GetFirstRunnableJob(portal);
        if (job == null)
        {
            return;
        }

        job.Status = "error";
        job.LastError = error ?? string.Empty;
        _repository.UpdateJobError(job.Id, job.LastError);
        JobStatusChanged?.Invoke(job, "error");
    }

    public IReadOnlyList<MonitorEvent> PersistEvents(string portal, string url, IReadOnlyList<MonitorEvent> events)
    {
        var job = MatchJobByUrl(portal, url) ?? GetFirstRunnableJob(portal);
        if (job == null || events.Count == 0)
        {
            return Array.Empty<MonitorEvent>();
        }

        var persisted = _eventPersistence.PersistRadarCompatibleEvents(job, events);
        if (persisted.Count > 0)
        {
            _repository.UpdateJobLastEvent(job.Id);
            _repository.UpdateJobStatus(job.Id, "running", _assignedAgent);
            JobStatusChanged?.Invoke(job, "event");
        }

        return persisted;
    }

    public INonComprasPortalAdapter? ResolveAdapter(string portal)
    {
        return _adapters.FirstOrDefault(adapter => adapter.Matches(portal));
    }

    public void AttachBrowser(string portal, WebView2? browser)
    {
        var job = GetFirstRunnableJob(portal);
        var adapter = ResolveAdapter(portal);
        if (job == null || adapter == null)
        {
            return;
        }

        _ = adapter.PrepareNavigationAsync(null, job, browser);
    }

    public void SyncPendingJobsFromServerAsync()
    {
    }

    public void PushMonitorHeartbeatAsync(MonitorJob job)
    {
    }

    public void PushMonitorEventsAsync(MonitorJob job, IReadOnlyList<MonitorEvent> events)
    {
    }

    private string NormalizePortal(string portal)
    {
        return ResolveAdapter(portal)?.PortalName ?? MonitorJobRepository.NormalizePortalKey(portal);
    }

    private string NormalizeUrl(string portal, string url)
    {
        var adapter = ResolveAdapter(portal);
        return adapter?.NormalizeMonitorUrl(url) ?? (url ?? string.Empty).Trim().TrimEnd('/');
    }

    private static bool CnpjMatches(string? left, string? rightNormalized)
    {
        var leftNormalized = NormalizeCnpj(left);
        return !string.IsNullOrWhiteSpace(leftNormalized) &&
               !string.IsNullOrWhiteSpace(rightNormalized) &&
               string.Equals(leftNormalized, rightNormalized, StringComparison.Ordinal);
    }

    private static string NormalizeCnpj(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }

        Span<char> buffer = stackalloc char[value.Length];
        var count = 0;
        foreach (var ch in value)
        {
            if (char.IsDigit(ch))
            {
                buffer[count++] = ch;
            }
        }

        return count == 0 ? string.Empty : new string(buffer[..count]);
    }
}
