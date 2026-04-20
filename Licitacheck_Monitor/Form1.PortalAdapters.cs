using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Licitacheck_Robot;

public partial class Form1
{
    private readonly List<IPortalMonitorAdapter> _portalAdapters = new();
    private readonly Dictionary<string, PortalSessionView> _portalSessionViews = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, WebView2> _portalBrowsers = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, List<RadarCompra>> _portalManualMonitorQueues = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, int> _portalManualMonitorIndices = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, string> _portalManualMonitorCurrentUrls = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, DateTime> _portalManualMonitorLastNavigateAt = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, DateTime> _portalManualMonitorLastLoginFieldAt = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, Dictionary<string, DateTime>> _portalManualMonitorLastSeenAt = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, Dictionary<string, DateTime>> _portalManualMonitorActivityAt = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _portalManualMonitorAdvancePending = new(StringComparer.OrdinalIgnoreCase);
    private string _lastAutoStartedPortalSelection = string.Empty;
    private DateTime _lastAutoStartedPortalAt = DateTime.MinValue;
    private bool _autoStartingPortalSelection;
    private bool _autoStartDeferredUntilShown;
    private TabControl? _portalSessionTabs;
    private Panel? _portalSessionPanel;
    private string _activePortalName = string.Empty;

    private void InitializePortalAdapters()
    {
        _portalAdapters.Clear();
        _portalAdapters.Add(new ComprasGovPortalAdapter());
        _portalAdapters.Add(new LicitarDigitalPortalAdapter());
        _portalAdapters.Add(new PortalComprasPublicasAdapter());
        _portalAdapters.Add(new BllComprasPortalAdapter());
        _portalAdapters.Add(new ComprasMgPortalAdapter());

        LogMonitor(
            "PORTAIS",
            $"Adapters registrados: {string.Join(", ", _portalAdapters.Select(a => $"{a.PortalName}{(a.HasMessageSupportEvidence ? "[chat]" : string.Empty)}"))}");
    }

    private void InitializePortalSessionTabs()
    {
        if (_portalSessionTabs != null)
        {
            return;
        }

        _portalSessionPanel = new Panel
        {
            Dock = DockStyle.Top,
            Height = 92,
            Padding = new Padding(8, 4, 8, 4),
            BackColor = Color.FromArgb(238, 242, 247)
        };

        _portalSessionTabs = new TabControl
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 8.5F, FontStyle.Regular, GraphicsUnit.Point)
        };

        _portalSessionPanel.Controls.Add(_portalSessionTabs);
        tabPageMenuPrata.Controls.Add(_portalSessionPanel);
        tabPageMenuPrata.Controls.SetChildIndex(menuStripBlue, 0);
        tabPageMenuPrata.Controls.SetChildIndex(panelBarraSelecao, 1);
        tabPageMenuPrata.Controls.SetChildIndex(_portalSessionPanel, 2);
        tabPageMenuPrata.Controls.SetChildIndex(webView, 3);

        foreach (var adapter in _portalAdapters.OrderByDescending(a => a.AutoBootstrapPriority))
        {
            var view = CreatePortalSessionTab(adapter);
            _portalSessionViews[adapter.PortalName] = view;
            _portalSessionTabs.TabPages.Add(view.Page);
        }

        comboBoxPortalToolbar.SelectedIndexChanged += (_, _) => SyncSelectedPortalUi();
        SyncSelectedPortalUi();
    }

    private PortalSessionView CreatePortalSessionTab(IPortalMonitorAdapter adapter)
    {
        var page = new TabPage(GetPortalTabTitle(adapter.PortalName, "parado"))
        {
            BackColor = Color.White
        };

        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 3,
            RowCount = 2,
            Padding = new Padding(8, 5, 8, 5)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 18F));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 180F));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 26F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 26F));

        var lamp = new Panel
        {
            Width = 11,
            Height = 11,
            Margin = new Padding(2, 8, 5, 2),
            BackColor = Color.Firebrick
        };

        var status = new Label
        {
            Dock = DockStyle.Fill,
            Text = "Parado",
            Font = new Font("Segoe UI", 9F, FontStyle.Bold, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(45, 55, 72),
            TextAlign = ContentAlignment.MiddleLeft
        };

        var detail = new Label
        {
            Dock = DockStyle.Fill,
            Text = adapter.Plan.Notes,
            AutoEllipsis = true,
            ForeColor = Color.FromArgb(71, 85, 105),
            TextAlign = ContentAlignment.MiddleLeft
        };

        var url = new Label
        {
            Dock = DockStyle.Fill,
            Text = adapter.Plan.LoginUrl,
            AutoEllipsis = true,
            ForeColor = Color.FromArgb(88, 99, 115),
            TextAlign = ContentAlignment.MiddleLeft
        };

        layout.Controls.Add(lamp, 0, 0);
        layout.Controls.Add(status, 1, 0);
        layout.Controls.Add(detail, 2, 0);
        layout.Controls.Add(new Label
        {
            Dock = DockStyle.Fill,
            Text = "URL",
            ForeColor = Color.FromArgb(88, 99, 115),
            TextAlign = ContentAlignment.MiddleLeft
        }, 1, 1);
        layout.Controls.Add(url, 2, 1);
        page.Controls.Add(layout);

        return new PortalSessionView(adapter.PortalName, page, lamp, status, detail, url);
    }

    private string GetPortalTabTitle(string portalName, string state)
    {
        var shortName = portalName switch
        {
            "COMPRAS.GOV.BR" => "Compras.gov",
            "PORTAL DE COMPRAS PUBLICAS" => "PCP",
            "BLL COMPRAS" => "BLL",
            "LICITAR DIGITAL" => "Licitar",
            "COMPRAS MG" => "Compras MG",
            _ => portalName
        };

        return $"{shortName} - {state}";
    }

    private void SyncSelectedPortalUi()
    {
        buttonLigarPortal.Enabled = true;
        buttonLigarPortal.BackColor = Color.FromArgb(0, 102, 204);
        buttonLigarPortal.ForeColor = Color.White;

        if (!TryParseEmpresaPortalSelection(comboBoxPortalToolbar.SelectedItem?.ToString(), out _, out var portal))
        {
            buttonLigarPortal.Text = comboBoxPortalToolbar.Items.Count == 0 ? "Cadastre empresa" : "Selecionar";
            UpdatePortalSelectionPlaceholder();
            return;
        }

        var adapter = ResolvePortalAdapter(portal);
        if (adapter == null)
        {
            buttonLigarPortal.Text = "Sem módulo";
            return;
        }

        buttonLigarPortal.Text = "Acessar";
        SelectPortalSessionTab(adapter.PortalName);
        UpdatePortalSessionStatus(adapter.PortalName, "Selecionado", "Credencial escolhida. Clique em Acessar para iniciar este portal.", adapter.Plan.LoginUrl, Color.DarkGoldenrod);
        TryAutoStartKnownStablePortal(adapter);
    }

    private void TryAutoStartKnownStablePortal(IPortalMonitorAdapter adapter)
    {
        // Só inicia automaticamente depois da autenticação do operador.
        if (string.Equals(_userTier, "None", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        if (_autoStartingPortalSelection)
        {
            return;
        }

        if (!string.Equals(adapter.PortalName, "BLL COMPRAS", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(adapter.PortalName, "COMPRAS.GOV.BR", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var selectionText = comboBoxPortalToolbar.SelectedItem?.ToString() ?? string.Empty;
        if (!TryParseEmpresaPortalSelection(selectionText, out var cnpj, out _))
        {
            return;
        }

        var digitsOnly = new string((cnpj ?? string.Empty).Where(char.IsDigit).ToArray());
        var selectionKey = $"{adapter.PortalName}|{digitsOnly}";
        if (string.Equals(selectionKey, _lastAutoStartedPortalSelection, StringComparison.OrdinalIgnoreCase) &&
            (DateTime.Now - _lastAutoStartedPortalAt).TotalSeconds < 10)
        {
            return;
        }

        _lastAutoStartedPortalSelection = selectionKey;
        _lastAutoStartedPortalAt = DateTime.Now;
        if (!IsHandleCreated)
        {
            if (!_autoStartDeferredUntilShown)
            {
                _autoStartDeferredUntilShown = true;
                Shown += (_, _) =>
                {
                    _autoStartDeferredUntilShown = false;
                    var selectedPortal = comboBoxPortalToolbar.SelectedItem?.ToString() ?? string.Empty;
                    if (!TryParseEmpresaPortalSelection(selectedPortal, out _, out var selectedPortalName))
                    {
                        return;
                    }

                    var selectedAdapter = ResolvePortalAdapter(selectedPortalName);
                    if (selectedAdapter != null)
                    {
                        TryAutoStartKnownStablePortal(selectedAdapter);
                    }
                };
            }

            LogMonitor("BOOTSTRAP", $"Auto-start adiado até a janela ficar pronta: {adapter.PortalName} ({cnpj}).");
            return;
        }

        _autoStartingPortalSelection = true;
        LogMonitor("BOOTSTRAP", $"Auto-start habilitado para portal estável: {adapter.PortalName} ({cnpj}).");

        BeginInvoke(new Action(() =>
        {
            try
            {
                if (!buttonLigarPortal.Enabled || string.Equals(buttonLigarPortal.Text, "Acessando...", StringComparison.OrdinalIgnoreCase))
                {
                    return;
                }

                buttonLigarPortal.PerformClick();
            }
            finally
            {
                _autoStartingPortalSelection = false;
            }
        }));
    }

    private void QueueAutoStartForCurrentPortalSelection(string source)
    {
        if (!IsHandleCreated)
        {
            return;
        }

        BeginInvoke(new Action(() =>
        {
            try
            {
                var selectionText = comboBoxPortalToolbar.SelectedItem?.ToString() ?? string.Empty;
                if (!TryParseEmpresaPortalSelection(selectionText, out var cnpj, out var portal))
                {
                    LogMonitor("BOOTSTRAP", $"Auto-start ignorado ({source}): nenhuma selecao valida.");
                    return;
                }

                var adapter = ResolvePortalAdapter(portal);
                if (adapter == null)
                {
                    LogMonitor("BOOTSTRAP", $"Auto-start ignorado ({source}): portal sem adapter ({portal}).");
                    return;
                }

                var isKnownStable =
                    string.Equals(adapter.PortalName, "BLL COMPRAS", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(adapter.PortalName, "COMPRAS.GOV.BR", StringComparison.OrdinalIgnoreCase);
                if (!isKnownStable)
                {
                    LogMonitor("BOOTSTRAP", $"Auto-start preservado em modo manual para {adapter.PortalName} ({source}).");
                    return;
                }

                if (!buttonLigarPortal.Enabled)
                {
                    LogMonitor("BOOTSTRAP", $"Auto-start aguardando botao habilitar para {adapter.PortalName} ({cnpj}).");
                    return;
                }

                LogMonitor("BOOTSTRAP", $"Disparando auto-start apos login Licitacheck: {adapter.PortalName} ({cnpj}) | origem={source}");
                buttonLigarPortal.PerformClick();
            }
            catch (Exception ex)
            {
                LogMonitor("BOOTSTRAP", $"Falha ao disparar auto-start ({source}): {ex.Message}");
            }
        }));
    }

    private void UpdatePortalSelectionPlaceholder()
    {
        if (InvokeRequired)
        {
            BeginInvoke(new Action(UpdatePortalSelectionPlaceholder));
            return;
        }

        foreach (var browser in _portalBrowsers.Values)
        {
            browser.Visible = false;
        }

        webView.Visible = true;
        if (webView.CoreWebView2 != null)
        {
            webView.CoreWebView2.NavigateToString(@"
                <html>
                    <body style='font-family:Segoe UI;background:#f4f6f8;color:#243b53;margin:0;display:flex;align-items:center;justify-content:center;height:100vh;'>
                        <div style='padding:24px 28px;border:1px solid #cbd5e1;background:white;min-width:420px;text-align:center;box-shadow:0 8px 24px rgba(15,23,42,0.08);'>
                            <div style='font-size:26px;font-weight:700;margin-bottom:12px;'>Sessão de portal</div>
                            <div style='font-size:15px;line-height:1.5;'>Selecione um CNPJ e um portal salvo na barra superior para iniciar a sessão isolada.</div>
                        </div>
                    </body>
                </html>");
        }
    }

    private void SelectPortalSessionTab(string portalName)
    {
        var adapter = ResolvePortalAdapter(portalName);
        if (_portalSessionTabs == null || adapter == null || !_portalSessionViews.TryGetValue(adapter.PortalName, out var view))
        {
            return;
        }

        _portalSessionTabs.SelectedTab = view.Page;
    }

    private void UpdatePortalSessionStatus(string portalName, string status, string detail, string? url = null, Color? lampColor = null)
    {
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => UpdatePortalSessionStatus(portalName, status, detail, url, lampColor)));
            return;
        }

        var adapter = ResolvePortalAdapter(portalName);
        if (adapter == null || !_portalSessionViews.TryGetValue(adapter.PortalName, out var view))
        {
            return;
        }

        view.Page.Text = GetPortalTabTitle(adapter.PortalName, status.ToLowerInvariant());
        view.Status.Text = status;
        view.Detail.Text = detail;
        if (!string.IsNullOrWhiteSpace(url))
        {
            view.Url.Text = url;
        }

        view.Lamp.BackColor = lampColor ?? Color.ForestGreen;
        SelectPortalSessionTab(adapter.PortalName);
    }

    private IPortalMonitorAdapter? ResolvePortalAdapter(string? portalName)
    {
        if (string.IsNullOrWhiteSpace(portalName))
        {
            return null;
        }

        return _portalAdapters.FirstOrDefault(adapter => adapter.Matches(portalName));
    }

    private bool TryParseEmpresaPortalSelection(string? selectedItem, out string cnpj, out string portal)
    {
        cnpj = string.Empty;
        portal = string.Empty;

        if (string.IsNullOrWhiteSpace(selectedItem))
        {
            return false;
        }

        var separatorIdx = selectedItem.LastIndexOf(" - ", StringComparison.Ordinal);
        if (separatorIdx <= 0)
        {
            return false;
        }

        cnpj = selectedItem.Substring(0, separatorIdx).Trim();
        portal = selectedItem.Substring(separatorIdx + 3).Trim();
        return !string.IsNullOrWhiteSpace(cnpj) && !string.IsNullOrWhiteSpace(portal);
    }

    private void ApplyPortalCredentialState(PortalCredential credential, PortalBootstrapPlan plan)
    {
        _activePortalName = credential.Portal;
        UpdatePortalSessionStatus(credential.Portal, "Iniciando", $"Login automatico para {credential.Cnpj}.", plan.LoginUrl, Color.DarkOrange);

        buttonLigarPortal.Enabled = false;
        buttonLigarPortal.Text = plan.ButtonText;
        buttonLigarPortal.BackColor = SystemColors.Control;

        _savedRobotUser = credential.Usuario;
        _savedRobotPass = credential.Senha;
        _savedEmpresaCnpj = credential.Cnpj;
        _savedEmpresaRazao = credential.RazaoSocial;
        _cnpjSelecionado = credential.Cnpj;

        ShowLoadingOverlay(true);
        LogMonitor(plan.LogPrefix, $"Disparando login automatico | cnpj={credential.Cnpj} | usuario={credential.Usuario}");
    }

    internal void StartComprasGovPortal(PortalCredential credential)
    {
        ApplyPortalCredentialState(credential, new ComprasGovPortalAdapter().Plan);
        ShowPortalBrowser("COMPRAS.GOV.BR", useMainComprasGovBrowser: true);
        LoadBidsFromDatabase(credential.Cnpj);

        if (webView.CoreWebView2 != null)
        {
            LogMonitor("COMPRASGOV", "Navegando para a tela de login do Compras.gov.");
            UpdatePortalSessionStatus(credential.Portal, "Navegando", "Abrindo login do Compras.gov no navegador interno.", "https://www.comprasnet.gov.br/seguro/loginPortalFornecedor.asp", Color.DodgerBlue);
            webView.CoreWebView2.Navigate("https://www.comprasnet.gov.br/seguro/loginPortalFornecedor.asp");
        }
    }

    internal void StartLicitarDigitalPortal(PortalCredential credential)
    {
        _nonComprasMonitorOrchestrator.AssignPortalJobs(credential.Portal, credential.Cnpj);
        _ = StartGenericPortalNavigationAsync(credential, new LicitarDigitalPortalAdapter().Plan);
    }

    internal void StartBllComprasPortal(PortalCredential credential)
    {
        LoadBidsFromDatabase(credential.Cnpj);
        CleanupBllDatabaseNoise(credential.Cnpj);
        _nonComprasMonitorOrchestrator.AssignPortalJobs(credential.Portal, credential.Cnpj);
        PrepareManualPortalMonitorQueue(credential);

        var plan = new BllComprasPortalAdapter().Plan;
        if (_portalManualMonitorQueues.TryGetValue("BLL COMPRAS", out var queue) && queue.Count > 0)
        {
            var firstManualUrl = NormalizeManualNavigationUrl(queue[0].MonitorUrl);
            if (!string.IsNullOrWhiteSpace(firstManualUrl))
            {
                plan = plan with
                {
                    LoginUrl = firstManualUrl,
                    WorkspaceUrl = firstManualUrl,
                    Notes = "Fluxo BLL direto: abrindo o primeiro link salvo em Compras para iniciar monitoramento sem tela inicial."
                };

                LogMonitor(
                    "BLL",
                    $"BLL iniciará direto no link salvo 1/{queue.Count}: compra={queue[0].NumeroCompra} | comprador={queue[0].Comprador} | url={ShortUrlForLog(firstManualUrl)}");
            }
        }

        _ = StartGenericPortalNavigationAsync(credential, plan);
    }

    internal void StartComprasMgPortal(PortalCredential credential)
    {
        LoadBidsFromDatabase(credential.Cnpj);
        _nonComprasMonitorOrchestrator.AssignPortalJobs(credential.Portal, credential.Cnpj);
        PrepareManualPortalMonitorQueue(credential);

        var plan = new ComprasMgPortalAdapter().Plan;
        if (_portalManualMonitorQueues.TryGetValue("COMPRAS MG", out var queue) && queue.Count > 0)
        {
            var firstManualUrl = NormalizeMonitorUrl("COMPRAS MG", queue[0].MonitorUrl);
            if (!string.IsNullOrWhiteSpace(firstManualUrl))
            {
                plan = plan with
                {
                    LoginUrl = firstManualUrl,
                    WorkspaceUrl = firstManualUrl,
                    Notes = "Fluxo manual do Compras MG: abrindo direto o link salvo da licitação para monitorar o histórico, sem depender da busca antiga."
                };

                LogMonitor(
                    "CMG",
                    $"Compras MG iniciará direto pelo link manual 1/{queue.Count}: compra={queue[0].NumeroCompra} | comprador={queue[0].Comprador} | url={ShortUrlForLog(firstManualUrl)}");
            }
        }

        _ = StartGenericPortalNavigationAsync(credential, plan);
    }

    internal void StartGenericPortalNavigation(PortalCredential credential, PortalBootstrapPlan plan)
    {
        _ = StartGenericPortalNavigationAsync(credential, plan);
    }

    private async Task StartGenericPortalNavigationAsync(PortalCredential credential, PortalBootstrapPlan plan)
    {
        ApplyPortalCredentialState(credential, plan);
        LoadBidsFromDatabase(credential.Cnpj);
        if (!string.Equals(credential.Portal, "COMPRAS.GOV.BR", StringComparison.OrdinalIgnoreCase))
        {
            _nonComprasMonitorOrchestrator.AssignPortalJobs(credential.Portal, credential.Cnpj);
            plan = plan with
            {
                LoginUrl = _nonComprasMonitorOrchestrator.GetInitialNavigationTarget(credential.Portal, plan.LoginUrl),
                WorkspaceUrl = _nonComprasMonitorOrchestrator.GetInitialNavigationTarget(credential.Portal, plan.WorkspaceUrl ?? plan.LoginUrl)
            };
        }

        try
        {
            var browser = await EnsurePortalBrowserAsync(credential, plan);
            ShowPortalBrowser(credential.Portal, useMainComprasGovBrowser: false);
            LogMonitor(plan.LogPrefix, $"Navegando em sessão isolada para {plan.LoginUrl}");
            LogMonitor(plan.LogPrefix, $"Plano do adapter: {plan.Notes}");
            UpdatePortalSessionStatus(credential.Portal, "Navegando", plan.Notes, plan.LoginUrl, Color.DodgerBlue);
            browser.CoreWebView2.Navigate(plan.LoginUrl);
        }
        catch (Exception ex)
        {
            LogMonitor(plan.LogPrefix, $"Falha ao iniciar sessão isolada: {ex.Message}");
            UpdatePortalSessionStatus(credential.Portal, "Erro", $"Falha ao iniciar WebView isolado: {ex.Message}", plan.LoginUrl, Color.Firebrick);
        }
    }

    private void PrepareManualPortalMonitorQueue(PortalCredential credential)
    {
        var adapter = ResolvePortalAdapter(credential.Portal);
        var key = adapter?.PortalName ?? credential.Portal;
        var assignedJobs = _nonComprasMonitorOrchestrator.GetPortalJobsByCnpj(key, credential.Cnpj);
        HashSet<string>? assignedIds = null;
        if (assignedJobs.Count > 0)
        {
            assignedIds = assignedJobs
                .Select(job => job.Id.ToString())
                .ToHashSet(StringComparer.Ordinal);
        }

        // Fonte da verdade para fila manual: jobs ativos atribuídos do banco.
        var queue = assignedJobs
            .Where(job => !string.IsNullOrWhiteSpace(job.MonitorUrl))
            .OrderBy(job => job.Portal)
            .ThenBy(job => job.Compra)
            .ThenBy(job => job.Comprador)
            .Select(job => ResolveOrCreateManualRadarCompra(key, job.Id.ToString(), string.IsNullOrWhiteSpace(job.Portal) ? key : job.Portal, job.Comprador, job.Compra, job.Codigo, job.Tipo, job.MonitorUrl, job.Itens))
            .ToList();

        // Fallback local: sem jobs atribuídos ainda, usa o que está no radar em memória.
        if (queue.Count == 0)
        {
            queue = _radarCompras
                .Where(compra =>
                    compra.IsManual &&
                    !string.IsNullOrWhiteSpace(compra.MonitorUrl) &&
                    adapter != null &&
                    adapter.Matches(compra.Portal) &&
                    (assignedIds == null || assignedIds.Count == 0 || assignedIds.Contains(compra.ManualEntryId)))
                .OrderBy(compra => compra.Portal)
                .ThenBy(compra => compra.NumeroCompra)
                .ThenBy(compra => compra.Comprador)
                .ToList();
        }

        _portalManualMonitorQueues[key] = queue;
        _portalManualMonitorIndices[key] = 0;
        _portalManualMonitorCurrentUrls[key] = string.Empty;
        _portalManualMonitorLastNavigateAt[key] = DateTime.MinValue;
        _portalManualMonitorLastLoginFieldAt[key] = DateTime.MinValue;
        _portalManualMonitorLastSeenAt[key] = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        _portalManualMonitorActivityAt[key] = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        _portalManualMonitorAdvancePending.Remove(key);

        LogMonitor(
            "PORTAL",
            $"Fila manual preparada para {key}: {queue.Count} link(s) monitorado(s) para {credential.Cnpj}.");
        if (queue.Count > 0)
        {
            LogMonitor(
                "PORTAL",
                $"Fila {key} => {string.Join(" || ", queue.Take(6).Select((c, i) => $"#{i + 1}:{c.NumeroCompra}|{c.Comprador}|{ShortUrlForLog(c.MonitorUrl)}"))}");
        }
    }

    private RadarCompra ResolveOrCreateManualRadarCompra(
        string queueKey,
        string manualEntryId,
        string portalName,
        string? comprador,
        string? compra,
        string? codigo,
        string? tipo,
        string? monitorUrl,
        string? itens)
    {
        var auctionId = $"MANUAL|{queueKey}|{manualEntryId}";
        var identityKey = $"MANUAL|{queueKey}|{manualEntryId}";
        var existing = _radarCompras.FirstOrDefault(compraRadar =>
            compraRadar.IsManual &&
            (string.Equals(compraRadar.ManualEntryId, manualEntryId, StringComparison.Ordinal) ||
             string.Equals(compraRadar.AuctionId, auctionId, StringComparison.Ordinal) ||
             string.Equals(compraRadar.CompraIdentityKey, identityKey, StringComparison.Ordinal)));

        var resolvedComprador = string.IsNullOrWhiteSpace(comprador) ? $"LINK MANUAL {queueKey}" : comprador.Trim();
        var resolvedNumero = string.IsNullOrWhiteSpace(compra)
            ? (string.IsNullOrWhiteSpace(codigo) ? $"Manual {manualEntryId}" : codigo.Trim())
            : compra.Trim();
        var resolvedTipo = string.IsNullOrWhiteSpace(tipo) ? "Pregão" : tipo.Trim();
        var resolvedMonitorUrl = monitorUrl?.Trim() ?? string.Empty;
        var resolvedItens = itens?.Trim() ?? string.Empty;

        if (existing == null)
        {
            existing = new RadarCompra
            {
                IsManual = true,
                ManualEntryId = manualEntryId,
                Portal = portalName,
                NumeroCompra = resolvedNumero,
                Comprador = resolvedComprador,
                Tipo = resolvedTipo,
                MonitorUrl = resolvedMonitorUrl,
                Itens = resolvedItens,
                AuctionId = auctionId,
                CompraIdentityKey = identityKey,
                Orgao = string.IsNullOrWhiteSpace(comprador) ? queueKey : resolvedComprador,
                Status = "Monitorando"
            };

            _radarCompras.Add(existing);
        }
        else
        {
            existing.IsManual = true;
            existing.ManualEntryId = manualEntryId;
            existing.Portal = string.IsNullOrWhiteSpace(existing.Portal) ? portalName : existing.Portal;
            existing.Comprador = MergePortalFieldValue(existing.Comprador, resolvedComprador, "comprador", true);
            existing.NumeroCompra = MergePortalFieldValue(existing.NumeroCompra, resolvedNumero, "numero", true);
            existing.Tipo = MergePortalFieldValue(existing.Tipo, resolvedTipo, "tipo", true);
            existing.Orgao = MergePortalFieldValue(existing.Orgao, string.IsNullOrWhiteSpace(comprador) ? queueKey : resolvedComprador, "orgao", true);
            if (string.IsNullOrWhiteSpace(existing.AuctionId))
            {
                existing.AuctionId = auctionId;
            }

            if (string.IsNullOrWhiteSpace(existing.CompraIdentityKey))
            {
                existing.CompraIdentityKey = identityKey;
            }

            if (string.IsNullOrWhiteSpace(existing.MonitorUrl))
            {
                existing.MonitorUrl = resolvedMonitorUrl;
            }

            if (string.IsNullOrWhiteSpace(existing.Itens))
            {
                existing.Itens = resolvedItens;
            }
        }

        UpsertRadarCompraGridRow(existing);
        return existing;
    }

    private async Task HandleManualPortalSessionEventAsync(string portalName, string url, string detail)
    {
        var adapter = ResolvePortalAdapter(portalName);
        var key = adapter?.PortalName ?? portalName;
        if (!_portalManualMonitorQueues.TryGetValue(key, out var queue) || queue.Count == 0)
        {
            return;
        }

        var currentUrl = NormalizeMonitorUrl(key, url);
        if (string.IsNullOrWhiteSpace(currentUrl))
        {
            return;
        }

        if (detail.Contains("usuário/senha", StringComparison.OrdinalIgnoreCase))
        {
            _portalManualMonitorLastLoginFieldAt[key] = DateTime.Now;
            _nonComprasMonitorOrchestrator.NotifyAttention(key, currentUrl, detail);
            return;
        }

        if (_portalManualMonitorLastLoginFieldAt.TryGetValue(key, out var lastLoginAt) &&
            lastLoginAt != DateTime.MinValue &&
            (DateTime.Now - lastLoginAt).TotalSeconds < 8)
        {
            _ = Task.Run(async () =>
            {
                await Task.Delay(9000);
                await NavigateManualPortalEntryAsync(key, advanceFromCurrent: false, "aguardando conclusao do login");
            });
            return;
        }

        var currentIndex = queue.FindIndex(compra =>
            PortalUrlsReferToSameManualTarget(key, compra.MonitorUrl, currentUrl));

        if (currentIndex >= 0)
        {
            _portalManualMonitorIndices[key] = currentIndex;
            _portalManualMonitorCurrentUrls[key] = currentUrl;
            RegisterManualPortalSeen(key, currentUrl);
            _nonComprasMonitorOrchestrator.NotifyNavigation(key, currentUrl);
            var compraAtual = queue[currentIndex];
            UpdatePortalSessionStatus(
                key,
                "Monitorando",
                $"Compra manual ativa: {compraAtual.NumeroCompra} | {compraAtual.Comprador}",
                url,
                Color.ForestGreen);

            if (_portalManualMonitorAdvancePending.Add(key))
            {
                _ = Task.Run(async () =>
                {
                    var delay = ResolveManualAdvanceDelay(key, queue.Count, hot: false);
                    await Task.Delay(delay);
                    _portalManualMonitorAdvancePending.Remove(key);
                    await NavigateManualPortalEntryAsync(key, advanceFromCurrent: true, "rodizio automatico");
                });
            }

            return;
        }

        var hasKnownCurrent = _portalManualMonitorCurrentUrls.TryGetValue(key, out var rememberedUrl) &&
                              !string.IsNullOrWhiteSpace(rememberedUrl);
        await NavigateManualPortalEntryAsync(
            key,
            advanceFromCurrent: hasKnownCurrent,
            hasKnownCurrent ? "url fora da fila, avancando para proxima compra" : "inicializacao de links manuais");
    }

    private void QueueBllManualProbeAdvance(string url)
    {
        const string key = "BLL COMPRAS";
        if (!_portalManualMonitorQueues.TryGetValue(key, out var queue) || queue.Count <= 1)
        {
            return;
        }

        var normalizedUrl = NormalizeMonitorUrl(key, url);
        if (!string.IsNullOrWhiteSpace(normalizedUrl))
        {
            RegisterManualPortalActivity(key, normalizedUrl);
        }

        if (!_portalManualMonitorAdvancePending.Add(key))
        {
            return;
        }

        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(3));
                await NavigateManualPortalEntryAsync(key, advanceFromCurrent: true, "fallback da sonda BLL");
            }
            finally
            {
                _portalManualMonitorAdvancePending.Remove(key);
            }
        });
    }

    private async Task NavigateManualPortalEntryAsync(string portalName, bool advanceFromCurrent, string reason)
    {
        var adapter = ResolvePortalAdapter(portalName);
        var key = adapter?.PortalName ?? portalName;
        if (!_portalManualMonitorQueues.TryGetValue(key, out var queue) || queue.Count == 0)
        {
            return;
        }

        if (!_portalBrowsers.TryGetValue(key, out var browser) || browser.CoreWebView2 == null)
        {
            return;
        }

        var minCooldownSeconds = ResolveManualNavigateCooldownSeconds(key, queue.Count);
        if (_portalManualMonitorLastNavigateAt.TryGetValue(key, out var lastNavigateAt) &&
            (DateTime.Now - lastNavigateAt).TotalSeconds < minCooldownSeconds)
        {
            return;
        }

        var nextIndex = _portalManualMonitorIndices.TryGetValue(key, out var currentIndex) ? currentIndex : 0;
        if (advanceFromCurrent)
        {
            nextIndex = SelectNextManualPortalIndex(key, queue, currentIndex);
        }

        var target = queue[nextIndex];
        var targetUrl = NormalizeManualNavigationUrl(target.MonitorUrl);
        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            return;
        }

        var browserUrl = NormalizeManualNavigationUrl(browser.Source?.AbsoluteUri ?? browser.CoreWebView2.Source ?? string.Empty);
        if (string.Equals(browserUrl, targetUrl, StringComparison.OrdinalIgnoreCase))
        {
            var distinctIndex = FindNextDistinctManualPortalIndex(queue, nextIndex, browserUrl);
            if (distinctIndex < 0)
            {
                return;
            }

            nextIndex = distinctIndex;
            target = queue[nextIndex];
            targetUrl = NormalizeManualNavigationUrl(target.MonitorUrl);
            if (string.IsNullOrWhiteSpace(targetUrl))
            {
                return;
            }
        }

        _portalManualMonitorIndices[key] = nextIndex;
        _portalManualMonitorCurrentUrls[key] = targetUrl;
        _portalManualMonitorLastNavigateAt[key] = DateTime.Now;
        RegisterManualPortalSeen(key, targetUrl);
        _nonComprasMonitorOrchestrator.NotifyHeartbeat(key, targetUrl);

        LogMonitor(
            key.StartsWith("BLL", StringComparison.OrdinalIgnoreCase) ? "BLL" : "CMG",
            $"Navegando para compra manual {nextIndex + 1}/{queue.Count} | compra={target.NumeroCompra} | comprador={target.Comprador} | motivo={reason} | url={ShortUrlForLog(targetUrl)}");

        UpdatePortalSessionStatus(
            key,
            "Monitorando",
            $"Abrindo compra manual {nextIndex + 1}/{queue.Count}: {target.NumeroCompra} | {target.Comprador}",
            targetUrl,
            Color.ForestGreen);

        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => browser.CoreWebView2.Navigate(targetUrl)));
        }
        else
        {
            browser.CoreWebView2.Navigate(targetUrl);
        }

        await Task.CompletedTask;
    }

    private string NormalizeMonitorUrl(string portalName, string url)
    {
        var normalized = _nonComprasMonitorOrchestrator.ResolveAdapter(portalName)?.NormalizeMonitorUrl(url);
        if (!string.IsNullOrWhiteSpace(normalized))
        {
            return normalized.Trim().TrimEnd('/');
        }

        return (url ?? string.Empty).Trim().TrimEnd('/');
    }

    private static string NormalizeManualNavigationUrl(string url)
    {
        return (url ?? string.Empty).Trim().TrimEnd('/');
    }

    private static double ResolveManualNavigateCooldownSeconds(string portalName, int queueSize)
    {
        if (string.Equals(portalName, "BLL COMPRAS", StringComparison.OrdinalIgnoreCase))
        {
            if (queueSize >= 20) return 1.5;
            if (queueSize >= 10) return 2.0;
            if (queueSize >= 5) return 2.5;
            return 3.0;
        }

        return 6.0;
    }

    private TimeSpan ResolveManualAdvanceDelay(string portalName, int queueSize, bool hot)
    {
        if (string.Equals(portalName, "BLL COMPRAS", StringComparison.OrdinalIgnoreCase))
        {
            if (hot)
            {
                if (queueSize >= 20) return TimeSpan.FromSeconds(1.8);
                if (queueSize >= 10) return TimeSpan.FromSeconds(2.2);
                return TimeSpan.FromSeconds(2.8);
            }

            if (queueSize >= 20) return TimeSpan.FromSeconds(3.0);
            if (queueSize >= 10) return TimeSpan.FromSeconds(4.0);
            return TimeSpan.FromSeconds(6.0);
        }

        return TimeSpan.FromSeconds(18);
    }

    private void RegisterManualPortalSeen(string portalName, string monitorUrl)
    {
        var key = (portalName ?? string.Empty).Trim();
        var normalizedUrl = NormalizeManualNavigationUrl(monitorUrl);
        if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(normalizedUrl))
        {
            return;
        }

        if (!_portalManualMonitorLastSeenAt.TryGetValue(key, out var map))
        {
            map = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
            _portalManualMonitorLastSeenAt[key] = map;
        }

        map[normalizedUrl] = DateTime.UtcNow;
    }

    private void RegisterManualPortalActivity(string portalName, string monitorUrl)
    {
        var key = (portalName ?? string.Empty).Trim();
        var normalizedUrl = NormalizeManualNavigationUrl(monitorUrl);
        if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(normalizedUrl))
        {
            return;
        }

        if (!_portalManualMonitorActivityAt.TryGetValue(key, out var map))
        {
            map = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
            _portalManualMonitorActivityAt[key] = map;
        }

        map[normalizedUrl] = DateTime.UtcNow;
        RegisterManualPortalSeen(key, normalizedUrl);
    }

    private int SelectNextManualPortalIndex(string portalName, IReadOnlyList<RadarCompra> queue, int currentIndex)
    {
        if (queue.Count <= 1)
        {
            return currentIndex < 0 ? 0 : currentIndex;
        }

        if (!_portalManualMonitorLastSeenAt.TryGetValue(portalName, out var seenAt))
        {
            seenAt = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
            _portalManualMonitorLastSeenAt[portalName] = seenAt;
        }

        if (!_portalManualMonitorActivityAt.TryGetValue(portalName, out var activityAt))
        {
            activityAt = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
            _portalManualMonitorActivityAt[portalName] = activityAt;
        }

        var now = DateTime.UtcNow;
        var bestIndex = (currentIndex + 1) % queue.Count;
        double bestScore = double.NegativeInfinity;

        for (var i = 0; i < queue.Count; i++)
        {
            if (i == currentIndex)
            {
                continue;
            }

            var targetUrl = NormalizeManualNavigationUrl(queue[i].MonitorUrl);
            if (string.IsNullOrWhiteSpace(targetUrl))
            {
                continue;
            }

            seenAt.TryGetValue(targetUrl, out var lastSeen);
            activityAt.TryGetValue(targetUrl, out var lastActivity);

            var idleSeconds = lastSeen == default ? 1_000_000 : Math.Max(0, (now - lastSeen).TotalSeconds);
            var hotAgeSeconds = lastActivity == default ? double.PositiveInfinity : Math.Max(0, (now - lastActivity).TotalSeconds);

            var hotBonus = hotAgeSeconds <= 30 ? 240 :
                           hotAgeSeconds <= 90 ? 120 :
                           hotAgeSeconds <= 180 ? 60 :
                           0;

            var score = idleSeconds + hotBonus;
            if (score > bestScore)
            {
                bestScore = score;
                bestIndex = i;
            }
        }

        return bestIndex;
    }

    private static int FindNextDistinctManualPortalIndex(IReadOnlyList<RadarCompra> queue, int currentIndex, string currentUrl)
    {
        if (queue.Count <= 1)
        {
            return -1;
        }

        for (var offset = 1; offset < queue.Count; offset++)
        {
            var candidateIndex = (currentIndex + offset) % queue.Count;
            var candidateUrl = NormalizeManualNavigationUrl(queue[candidateIndex].MonitorUrl);
            if (string.IsNullOrWhiteSpace(candidateUrl))
            {
                continue;
            }

            if (!string.Equals(candidateUrl, currentUrl, StringComparison.OrdinalIgnoreCase))
            {
                return candidateIndex;
            }
        }

        return -1;
    }

    private bool PortalUrlsReferToSameManualTarget(string portalName, string? savedUrl, string? currentUrl)
    {
        var normalizedSaved = NormalizeMonitorUrl(portalName, savedUrl ?? string.Empty);
        var normalizedCurrent = NormalizeMonitorUrl(portalName, currentUrl ?? string.Empty);
        if (string.IsNullOrWhiteSpace(normalizedSaved) || string.IsNullOrWhiteSpace(normalizedCurrent))
        {
            return false;
        }

        if (string.Equals(normalizedSaved, normalizedCurrent, StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        if (string.Equals(portalName, "BLL COMPRAS", StringComparison.OrdinalIgnoreCase))
        {
            var savedParam1 = ExtractUrlParameter(normalizedSaved, "param1");
            var currentParam1 = ExtractUrlParameter(normalizedCurrent, "param1");
            if (!string.IsNullOrWhiteSpace(savedParam1) &&
                string.Equals(savedParam1, currentParam1, StringComparison.Ordinal))
            {
                return true;
            }
        }

        return false;
    }

    private async Task<WebView2> EnsurePortalBrowserAsync(PortalCredential credential, PortalBootstrapPlan plan)
    {
        var adapter = ResolvePortalAdapter(credential.Portal);
        var key = adapter?.PortalName ?? credential.Portal;

        if (_portalBrowsers.TryGetValue(key, out var existing) && existing.CoreWebView2 != null)
        {
            return existing;
        }

        var browser = new WebView2
        {
            Name = $"webViewPortal_{PortalMonitorAdapterBase.NormalizePortalKey(key).Replace(" ", "_").Replace(".", "_")}",
            Dock = DockStyle.Fill,
            Visible = false,
            DefaultBackgroundColor = Color.White
        };

        tabPageMenuPrata.Controls.Add(browser);
        tabPageMenuPrata.Controls.SetChildIndex(browser, 3);

        var safeKey = PortalMonitorAdapterBase.NormalizePortalKey(key).Replace(" ", "_").Replace(".", "_").Replace("/", "_");
        var profileDir = Path.Combine(Path.GetTempPath(), "LicitacheckMonitorProfiles", safeKey);
        Directory.CreateDirectory(profileDir);
        var env = await CoreWebView2Environment.CreateAsync(null, profileDir);
        await browser.EnsureCoreWebView2Async(env);

        browser.CoreWebView2.NavigationCompleted += (_, e) =>
        {
            var url = browser.CoreWebView2.Source;
            UpdatePortalSessionStatus(key, e.IsSuccess ? "Aberto" : "Falha", e.IsSuccess ? "Pagina carregada na sessão isolada." : $"Falha de navegação: {e.WebErrorStatus}", url, e.IsSuccess ? Color.ForestGreen : Color.Firebrick);
            LogMonitor(plan.LogPrefix, $"Sessao isolada NavigationCompleted => {url}");
            if (e.IsSuccess)
            {
                _nonComprasMonitorOrchestrator.NotifyHeartbeat(key, url);
            }
            else
            {
                _nonComprasMonitorOrchestrator.NotifyError(key, url, $"Falha de navegação: {e.WebErrorStatus}");
            }
        };
        browser.CoreWebView2.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            browser.CoreWebView2.Navigate(e.Uri);
        };
        browser.CoreWebView2.WebMessageReceived += CoreWebView2_WebMessageReceived;
        browser.CoreWebView2.WebResourceResponseReceived += CoreWebView2_WebResourceResponseReceived;
        browser.CoreWebView2.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        browser.CoreWebView2.WebResourceRequested += CoreWebView2_WebResourceRequested;
        await browser.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(BuildGenericPortalSessionScript(credential, key));

        _portalBrowsers[key] = browser;
        UpdatePortalSessionStatus(key, "Pronto", "Sessão isolada criada. Cookies e login ficam separados dos outros portais.", plan.LoginUrl, Color.DarkGoldenrod);
        return browser;
    }

    private void ShowPortalBrowser(string portalName, bool useMainComprasGovBrowser)
    {
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => ShowPortalBrowser(portalName, useMainComprasGovBrowser)));
            return;
        }

        webView.Visible = useMainComprasGovBrowser;
        foreach (var browser in _portalBrowsers.Values)
        {
            browser.Visible = false;
        }

        if (!useMainComprasGovBrowser)
        {
            var adapter = ResolvePortalAdapter(portalName);
            var key = adapter?.PortalName ?? portalName;
            if (_portalBrowsers.TryGetValue(key, out var browser))
            {
                browser.Visible = true;
                browser.BringToFront();
            }
        }
        else
        {
            webView.BringToFront();
        }
    }

    private async Task SimularCliqueCDPPortalAsync(string portalName, int x, int y)
    {
        try
        {
            var adapter = ResolvePortalAdapter(portalName);
            var key = adapter?.PortalName ?? portalName;
            if (!_portalBrowsers.TryGetValue(key, out var browser) || browser.CoreWebView2 == null)
            {
                return;
            }

            var jitterX = Random.Shared.Next(-2, 3);
            var jitterY = Random.Shared.Next(-2, 3);
            var targetX = x + jitterX;
            var targetY = y + jitterY;

            var moveStartParams = new JsonObject
            {
                ["type"] = "mouseMoved",
                ["x"] = Math.Max(1, targetX - Random.Shared.Next(8, 18)),
                ["y"] = Math.Max(1, targetY - Random.Shared.Next(4, 12)),
                ["button"] = "none",
                ["buttons"] = 0
            };

            await browser.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", moveStartParams.ToJsonString());
            await Task.Delay(Random.Shared.Next(70, 140));

            var moveTargetParams = new JsonObject
            {
                ["type"] = "mouseMoved",
                ["x"] = targetX,
                ["y"] = targetY,
                ["button"] = "none",
                ["buttons"] = 0
            };

            await browser.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", moveTargetParams.ToJsonString());
            await Task.Delay(Random.Shared.Next(90, 170));

            var mouseDownParams = new JsonObject
            {
                ["type"] = "mousePressed",
                ["x"] = targetX,
                ["y"] = targetY,
                ["button"] = "left",
                ["buttons"] = 1,
                ["clickCount"] = 1
            };

            await browser.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", mouseDownParams.ToJsonString());
            await Task.Delay(Random.Shared.Next(95, 190));

            var mouseUpParams = new JsonObject
            {
                ["type"] = "mouseReleased",
                ["x"] = targetX,
                ["y"] = targetY,
                ["button"] = "left",
                ["buttons"] = 0,
                ["clickCount"] = 1
            };

            await browser.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", mouseUpParams.ToJsonString());
            await Task.Delay(Random.Shared.Next(55, 110));
        }
        catch (Exception ex)
        {
            LogMonitor("PORTAL", $"Falha no clique CDP do portal {portalName}: {ex.Message}");
        }
    }

    private string BuildGenericPortalSessionScript(PortalCredential credential, string portalName)
    {
        var usuario = JsonSerializer.Serialize(credential.Usuario ?? string.Empty);
        var senha = JsonSerializer.Serialize(credential.Senha ?? string.Empty);
        var cnpj = JsonSerializer.Serialize(credential.Cnpj ?? string.Empty);
        var portal = JsonSerializer.Serialize(portalName);
        var perfil = JsonSerializer.Serialize(credential.Perfil ?? string.Empty);

        return $@"
            (function() {{
                if (window.__licitacheck_portal_session) return;
                window.__licitacheck_portal_session = true;
                const LC_PORTAL = {portal};
                const LC_USER = {usuario};
                const LC_PASS = {senha};
                const LC_CNPJ = {cnpj};
                const LC_PROFILE = {perfil};

                function lcPost(obj) {{
                    try {{
                        obj.portal = obj.portal || LC_PORTAL;
                        if (window.chrome && window.chrome.webview) {{
                            window.chrome.webview.postMessage(JSON.stringify(obj));
                        }}
                    }} catch(e) {{}}
                }}

                function normalizeText(value) {{
                    return (value || '').replace(/\s+/g, ' ').trim();
                }}

                function getElementCenter(el) {{
                    try {{
                        const rect = el.getBoundingClientRect();
                        return {{
                            x: Math.round(rect.left + (rect.width / 2)),
                            y: Math.round(rect.top + (rect.height / 2))
                        }};
                    }} catch(e) {{}}
                    return null;
                }}

                function clickElement(el) {{
                    if (!el) return false;
                    try {{
                        el.scrollIntoView({{ block: 'center', inline: 'center' }});
                    }} catch(e) {{}}
                    try {{
                        el.dispatchEvent(new MouseEvent('mousedown', {{ bubbles: true, cancelable: true, view: window }}));
                        el.dispatchEvent(new MouseEvent('mouseup', {{ bubbles: true, cancelable: true, view: window }}));
                    }} catch(e) {{}}
                    try {{ el.click(); return true; }} catch(e) {{}}
                    try {{
                        el.dispatchEvent(new MouseEvent('click', {{ bubbles: true, cancelable: true, view: window }}));
                        return true;
                    }} catch(e) {{}}
                    return false;
                }}

                function triggerEnterActivation(el) {{
                    if (!el) return false;
                    try {{ el.focus(); }} catch(e) {{}}
                    try {{
                        el.dispatchEvent(new PointerEvent('pointerdown', {{ bubbles: true, cancelable: true, pointerType: 'mouse' }}));
                        el.dispatchEvent(new PointerEvent('pointerup', {{ bubbles: true, cancelable: true, pointerType: 'mouse' }}));
                    }} catch(e) {{}}
                    try {{
                        el.dispatchEvent(new MouseEvent('mousedown', {{ bubbles: true, cancelable: true, view: window }}));
                        el.dispatchEvent(new MouseEvent('mouseup', {{ bubbles: true, cancelable: true, view: window }}));
                        el.dispatchEvent(new MouseEvent('click', {{ bubbles: true, cancelable: true, view: window }}));
                    }} catch(e) {{}}
                    try {{
                        el.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'Enter', code: 'Enter', bubbles: true }}));
                        el.dispatchEvent(new KeyboardEvent('keyup', {{ key: 'Enter', code: 'Enter', bubbles: true }}));
                    }} catch(e) {{}}
                    try {{ el.click(); }} catch(e) {{}}
                    try {{
                        const onclick = el.getAttribute && el.getAttribute('onclick');
                        if (onclick) {{
                            (new Function(onclick)).call(el);
                        }}
                    }} catch(e) {{}}
                    try {{
                        if (typeof el.submit === 'function') {{
                            el.submit();
                        }}
                    }} catch(e) {{}}
                    try {{
                        const form = el.closest('form') || document.querySelector('form');
                        if (form) {{
                            try {{ form.dispatchEvent(new Event('submit', {{ bubbles: true, cancelable: true }})); }} catch(e) {{}}
                            try {{ form.submit(); }} catch(e) {{}}
                        }}
                    }} catch(e) {{}}
                    return true;
                }}

                function logBllSubmitSnapshot() {{
                    try {{
                        const fields = Array.from(document.querySelectorAll('input, textarea, select'))
                            .map(el => {{
                                const type = normalizeText(el.getAttribute('type') || '');
                                const name = normalizeText(el.getAttribute('name') || '');
                                const id = normalizeText(el.getAttribute('id') || '');
                                const rawValue = String(el.value || '');
                                if (!rawValue && !name && !id) return null;
                                if (name.includes('token') || id.includes('token') || name.includes('password') || id.includes('password') || name.includes('senha') || id.includes('senha') || type === 'hidden' || type === 'password' || type === 'email') {{
                                    return {{
                                        name: name || '(sem-name)',
                                        id: id || '(sem-id)',
                                        type: type || '(sem-type)',
                                        len: rawValue.length,
                                        prefix: rawValue.substring(0, Math.min(18, rawValue.length))
                                    }};
                                }}
                                return null;
                            }})
                            .filter(Boolean);
                        lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL snapshot pre-submit: ' + JSON.stringify(fields) }});
                    }} catch (e) {{}}
                }}

                function requestNativePortalClick(el, kind, detail) {{
                    const center = getElementCenter(el);
                    if (!center) return false;
                    return requestNativePortalPointClick(center.x, center.y, kind, detail);
                }}

                function requestNativePortalPointClick(x, y, kind, detail) {{
                    if (!x || !y) return false;
                    lcPost({{
                        type: 'portal_native_click_request',
                        kind: kind || 'click',
                        detail: detail || '',
                        x: Math.round(x),
                        y: Math.round(y),
                        url: location.href
                    }});
                    return true;
                }}

                function getBllProgressValue() {{
                    try {{
                        const candidates = Array.from(document.querySelectorAll(
                            '.progress-bar, .ui-progressbar-value, [role=""progressbar""], div[class*=""progress""] div, div[id*=""progress""] div'
                        ));
                        let best = 0;
                        for (const el of candidates) {{
                            const styleWidth = (el.style && el.style.width) ? parseFloat(String(el.style.width).replace(',', '.')) : 0;
                            const ariaNow = parseFloat(el.getAttribute && (el.getAttribute('aria-valuenow') || '0'));
                            const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
                            const parent = el.parentElement && el.parentElement.getBoundingClientRect ? el.parentElement.getBoundingClientRect() : null;
                            let ratio = 0;
                            if (rect && parent && parent.width > 0 && rect.width > 0) {{
                                ratio = Math.min(100, Math.max(0, (rect.width / parent.width) * 100));
                            }}
                            const value = Math.max(
                                isNaN(styleWidth) ? 0 : styleWidth,
                                isNaN(ariaNow) ? 0 : ariaNow,
                                isNaN(ratio) ? 0 : ratio
                            );
                            if (value > best) best = value;
                        }}
                        return best;
                    }} catch(e) {{}}
                    return 0;
                }}

                function getBllPairButtons() {{
                    return Array.from(document.querySelectorAll('button, input[type=""button""], a'))
                        .filter(el => {{
                            const text = normalizeText(el.innerText || el.value || '');
                            return /^\d+\s*ou\s*\d+$/i.test(text);
                        }});
                }}

                function extractBllParams(text) {{
                    text = text || '';
                    const params = [];
                    const regex = /\[gkz\][^\x22'\\\]\),\s]+/g;
                    let match;
                    while ((match = regex.exec(text)) !== null) {{
                        params.push(match[0]);
                    }}
                    return params;
                }}

                function parseComprasMgManualUrlParts() {{
                    try {{
                        const match = location.pathname.match(/\/visualizar\/(\d{{4}})\/(\d+)\/(\d+)/i);
                        if (!match) return null;
                        return {{
                            ano: match[1],
                            numero: match[2],
                            codigo: match[3]
                        }};
                    }} catch (e) {{}}
                    return null;
                }}

                function extractComprasMgProcedureId(value) {{
                    try {{
                        const text = String(value || '');
                        const patterns = [
                            /idProcedimento[""':=\s]+(\d{{2,}})/i,
                            /procedimentoId[""':=\s]+(\d{{2,}})/i,
                            /recuperatodos\/(\d{{2,}})/i,
                            /id-procedimento[""':=\s]+(\d{{2,}})/i
                        ];
                        for (const pattern of patterns) {{
                            const match = text.match(pattern);
                            if (match && match[1]) return match[1];
                        }}
                    }} catch (e) {{}}
                    return '';
                }}

                async function probeComprasMgLeiNova() {{
                    try {{
                        if (!location.hostname.includes('compras.mg.gov.br')) return false;
                        if (!(location.pathname || '').includes('/n/procedimentolei14133/consulta/eletronico/visualizar/')) return false;
                        try {{ sessionStorage.setItem('lc_cmg_current_page_url', location.href); }} catch(e) {{}}

                        const now = Date.now();
                        const lastProbe = parseInt(sessionStorage.getItem('lc_cmg_probe_at') || '0', 10) || 0;
                        if ((now - lastProbe) < 6000) return false;
                        sessionStorage.setItem('lc_cmg_probe_at', String(now));

                        let procedureId = sessionStorage.getItem('lc_cmg_procedure_id') || '';
                        if (!procedureId) {{
                            procedureId = extractComprasMgProcedureId(document.documentElement ? document.documentElement.outerHTML : '');
                        }}

                        const parts = parseComprasMgManualUrlParts();
                        if (!parts) return false;

                        const visualizeServiceUrl = location.origin + '/servico/procedimentolei14133/consulta/eletronico/' + parts.ano + '/' + parts.numero + '/' + parts.codigo + '?operacao=visualizar';
                        if (!procedureId) {{
                            try {{
                                const visualizeResp = await fetch(visualizeServiceUrl, {{ credentials: 'include' }});
                                const visualizeText = await visualizeResp.text();
                                lcPost({{ type: 'cmg_api_intercept', url: visualizeServiceUrl, data: visualizeText, status: visualizeResp.status, pageUrl: location.href }});
                                const discovered = extractComprasMgProcedureId(visualizeText);
                                if (discovered) {{
                                    procedureId = discovered;
                                    sessionStorage.setItem('lc_cmg_procedure_id', discovered);
                                }}
                            }} catch (e) {{}}
                        }}

                        if (!procedureId) {{
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'Compras MG aguardando identificação do idProcedimento na página manual.' }});
                            return false;
                        }}

                        const lotesUrl = location.origin + '/servico/procedimentolei14133/lote/acoes/recuperatodos/' + procedureId + '?inversaoFase=false&page=1&participanteLote=true&sizePerPage=200&sort=';
                        try {{
                            const lotesResp = await fetch(lotesUrl, {{ credentials: 'include' }});
                            const lotesText = await lotesResp.text();
                            lcPost({{ type: 'cmg_api_intercept', url: lotesUrl, data: lotesText, status: lotesResp.status, pageUrl: location.href }});
                        }} catch (e) {{}}

                        const chatUrl = location.origin + '/servico/procedimentolei14133/chat/recuperarHistoricoChat?idProcedimento=' + procedureId;
                        const chatPayload = JSON.stringify({{
                            filtros: {{ lote: 'Todos os lotes' }},
                            ordenacoes: [{{ sortName: 'dataHoraEnvio', sortOrder: 'asc' }}],
                            sizePerPage: 200
                        }});

                        try {{
                            const chatResp = await fetch(chatUrl, {{
                                method: 'POST',
                                credentials: 'include',
                                headers: {{
                                    'content-type': 'application/json;charset=UTF-8',
                                    'accept': 'application/json, text/plain, */*'
                                }},
                                body: chatPayload
                            }});
                            const chatText = await chatResp.text();
                            lcPost({{ type: 'cmg_chat_intercept', url: chatUrl, data: chatText, status: chatResp.status, pageUrl: location.href }});
                            return true;
                        }} catch (e) {{}}
                    }} catch (e) {{}}
                    return false;
                }}

                function findComprasMgCaptchaModal() {{
                    try {{
                        const dialogs = Array.from(document.querySelectorAll('.modal, .modal-dialog, .ui-dialog, [role=""dialog""], .swal2-popup, .cdk-overlay-pane'));
                        return dialogs.find(el => {{
                            const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
                            const text = normalizeText(el.innerText || el.textContent || '');
                            return !!rect &&
                                rect.width > 180 &&
                                rect.height > 120 &&
                                /hcaptcha|sou humano|confirmação|confirmar/i.test(text);
                        }}) || null;
                    }} catch (e) {{}}
                    return null;
                }}

                function monitorComprasMgHcaptcha() {{
                    try {{
                        if (!location.hostname.includes('compras.mg.gov.br')) return false;

                        const modal = findComprasMgCaptchaModal();
                        if (!modal) return false;

                        const modalText = normalizeText(modal.innerText || modal.textContent || '');
                        const now = Date.now();
                        const tokenField =
                            document.querySelector('textarea[name=""h-captcha-response""]') ||
                            document.querySelector('textarea[id*=""h-captcha-response""]') ||
                            document.querySelector('textarea[name=""g-recaptcha-response""]');
                        const tokenReady = !!(tokenField && String(tokenField.value || '').trim().length > 20);

                        const frames = Array.from(document.querySelectorAll('iframe')).filter(frame => {{
                            const src = String(frame.src || '');
                            const title = String(frame.title || '');
                            return /hcaptcha/i.test(src) || /hcaptcha/i.test(title);
                        }});
                        const checkboxFrame = frames.find(frame => {{
                            const rect = frame.getBoundingClientRect ? frame.getBoundingClientRect() : null;
                            return !!rect && rect.width >= 80 && rect.width <= 360 && rect.height >= 60 && rect.height <= 180;
                        }}) || null;
                        const challengeFrame = frames.find(frame => {{
                            const rect = frame.getBoundingClientRect ? frame.getBoundingClientRect() : null;
                            return !!rect && rect.width > 250 && rect.height > 250;
                        }}) || null;

                        if (challengeFrame && (!window.__lc_cmg_last_visual_captcha_at || (now - window.__lc_cmg_last_visual_captcha_at) > 6000)) {{
                            window.__lc_cmg_last_visual_captcha_at = now;
                            const rect = challengeFrame.getBoundingClientRect();
                            lcPost({{
                                type: 'portal_captcha_status',
                                url: location.href,
                                detail: 'Compras MG abriu desafio visual do hCaptcha.'
                            }});
                            lcPost({{
                                type: 'portal_hcaptcha_detected',
                                x: Math.round(rect.left),
                                y: Math.round(rect.top),
                                instrucao: modalText,
                                url: location.href
                            }});
                            return true;
                        }}

                        if (checkboxFrame && !tokenReady && (!window.__lc_cmg_last_checkbox_click_at || (now - window.__lc_cmg_last_checkbox_click_at) > 7000)) {{
                            window.__lc_cmg_last_checkbox_click_at = now;
                            const rect = checkboxFrame.getBoundingClientRect();
                            const checkboxX = rect.left + Math.max(26, Math.min(40, rect.width * 0.14));
                            const checkboxY = rect.top + (rect.height / 2);
                            lcPost({{
                                type: 'portal_captcha_status',
                                url: location.href,
                                detail: 'Compras MG aguardando clique no checkbox do hCaptcha.'
                            }});
                            requestNativePortalPointClick(checkboxX, checkboxY, 'captcha_checkbox', 'Compras MG checkbox hCaptcha');
                            return true;
                        }}

                        const confirmButton = Array.from(modal.querySelectorAll('button, input[type=""button""], input[type=""submit""], a'))
                            .find(el => /confirmar/i.test(normalizeText(el.innerText || el.textContent || el.value || '')));
                        if (tokenReady && confirmButton && !confirmButton.disabled && (!window.__lc_cmg_last_confirm_click_at || (now - window.__lc_cmg_last_confirm_click_at) > 5000)) {{
                            window.__lc_cmg_last_confirm_click_at = now;
                            lcPost({{
                                type: 'portal_captcha_status',
                                url: location.href,
                                detail: 'Compras MG hCaptcha validado; confirmando modal.'
                            }});
                            requestNativePortalClick(confirmButton, 'captcha_confirm', 'Compras MG confirmar hCaptcha');
                            try {{ clickElement(confirmButton); }} catch (e) {{}}
                            return true;
                        }}
                    }} catch (e) {{}}
                    return false;
                }}

                function getBllCurrentProposalContext() {{
                    try {{
                        const raw = sessionStorage.getItem('lc_bll_current_ctx');
                        const current = raw ? JSON.parse(raw) : {{}};
                        const title = normalizeText(document.title || '');
                        const bodyText = normalizeText(document.body ? (document.body.innerText || document.body.textContent || '') : '');
                        const path = (location.pathname || '').toLowerCase();

                        if (location.hostname.includes('bllcompras.com')) {{
                            const normalizeParamValue = (value) => {{
                                if (!value) return '';
                                try {{
                                    return decodeURIComponent(String(value)).replace(/\s+/g, '+').trim();
                                }} catch (_e) {{
                                    return String(value).replace(/\s+/g, '+').trim();
                                }}
                            }};
                            const currentParam1Raw = (new URL(location.href)).searchParams.get('param1') || '';
                            const currentParam1 = normalizeParamValue(currentParam1Raw);

                            const parseProposalSearchForParam = (html, targetParam1) => {{
                                try {{
                                    const parser = new DOMParser();
                                    const doc = parser.parseFromString(html, 'text/html');
                                    const table = doc.querySelector('#tableProposalData') || doc.querySelector('table.table-data');
                                    if (!table) return null;

                                    const headerTexts = Array.from(table.querySelectorAll('thead th'))
                                        .map(th => normalizeText(th.innerText || th.textContent || ''));

                                    const findCellByHeader = (cells, ...names) => {{
                                        for (const name of names) {{
                                            const idx = headerTexts.findIndex(h => h.toLowerCase() === name.toLowerCase());
                                            if (idx >= 0 && idx < cells.length && cells[idx]) return cells[idx];
                                        }}
                                        return '';
                                    }};

                                    const rows = Array.from(table.querySelectorAll('tbody tr'));
                                    for (const tr of rows) {{
                                        const cells = Array.from(tr.querySelectorAll('td'))
                                            .map(td => normalizeText(td.innerText || td.textContent || ''))
                                            .filter(Boolean);
                                        const batchLink = tr.querySelector('a[href*=""/BatchList?param1=""]');
                                        if (!batchLink) continue;

                                        const href = batchLink.getAttribute('href') || '';
                                        const hrefAbsolute = new URL(href, 'https://bllcompras.com').toString();
                                        const rowParam1 = normalizeParamValue((new URL(hrefAbsolute)).searchParams.get('param1') || '');
                                        if (!rowParam1 || !targetParam1 || rowParam1 !== targetParam1) continue;

                                        const numeroCompra =
                                            findCellByHeader(cells, 'Processo', 'Edital', 'Nº Edital', 'N° Edital', 'Número', 'Numero', 'Compra') ||
                                            cells.find(c => /\d{1,7}\s*\/\s*20\d{2}/.test(c)) || '';
                                        const comprador =
                                            findCellByHeader(cells, 'Promotor', 'Comprador', 'Órgão', 'Orgao', 'Entidade') ||
                                            cells[0] || '';
                                        const tipo = findCellByHeader(cells, 'Modalidade', 'Tipo') || '';
                                        return {{
                                            numeroCompra: normalizeText(numeroCompra).replace(/\s+/g, ''),
                                            comprador: normalizeText(comprador),
                                            orgao: normalizeText(comprador),
                                            tipo: normalizeText(tipo)
                                        }};
                                    }}
                                }} catch (_e) {{}}
                                return null;
                            }};

                            const shouldLookupFromProposalSearch =
                                !!currentParam1 &&
                                (
                                    !current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra) ||
                                    !current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador)
                                );

                            if (shouldLookupFromProposalSearch) {{
                                const cacheKey = 'lc_bll_ctx_by_param1_' + currentParam1;
                                try {{
                                    const cacheRaw = sessionStorage.getItem(cacheKey);
                                    if (cacheRaw) {{
                                        const cached = JSON.parse(cacheRaw);
                                        if (cached && typeof cached === 'object') {{
                                            if (cached.numeroCompra && (!current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra))) {{
                                                current.numeroCompra = cached.numeroCompra;
                                            }}
                                            if (cached.comprador && (!current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador))) {{
                                                current.comprador = cached.comprador;
                                            }}
                                            if (cached.orgao && (!current.orgao || /^bll compras$/i.test(current.orgao) || /^carregando/i.test(current.orgao))) {{
                                                current.orgao = cached.orgao;
                                            }}
                                            if (cached.tipo && (!current.tipo || /^preg[aã]o$/i.test(current.tipo))) {{
                                                current.tipo = cached.tipo;
                                            }}
                                        }}
                                    }}
                                }} catch (_e) {{}}

                                const inflightKey = '__lc_bll_ctx_lookup_' + currentParam1;
                                if (!window[inflightKey]) {{
                                    window[inflightKey] = true;
                                    fetch('/Proposal/ProposalSearch?param1=0', {{ credentials: 'include' }})
                                        .then(r => r.text())
                                        .then(html => {{
                                            const found = parseProposalSearchForParam(html, currentParam1);
                                            if (found) {{
                                                try {{ sessionStorage.setItem(cacheKey, JSON.stringify(found)); }} catch (_e) {{}}
                                                if (found.numeroCompra && (!current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra))) {{
                                                    current.numeroCompra = found.numeroCompra;
                                                }}
                                                if (found.comprador && (!current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador))) {{
                                                    current.comprador = found.comprador;
                                                }}
                                                if (found.orgao && (!current.orgao || /^bll compras$/i.test(current.orgao) || /^carregando/i.test(current.orgao))) {{
                                                    current.orgao = found.orgao;
                                                }}
                                                if (found.tipo && (!current.tipo || /^preg[aã]o$/i.test(current.tipo))) {{
                                                    current.tipo = found.tipo;
                                                }}
                                                try {{ sessionStorage.setItem('lc_bll_current_ctx', JSON.stringify(current)); }} catch(_e) {{}}
                                                lcPost({{
                                                    type: 'portal_login_fields_detected',
                                                    url: location.href,
                                                    detail: 'BLL contexto enriquecido via ProposalSearch: compra=' + (found.numeroCompra || '') + ' | comprador=' + (found.comprador || '')
                                                }});
                                            }}
                                        }})
                                        .catch(() => {{}})
                                        .finally(() => {{ window[inflightKey] = false; }});
                                }}
                            }}

                            const titleMatch = title.match(/^(.+?)\s*-\s*(.+?)\s*-\s*bllcompras$/i);
                            if (titleMatch) {{
                                if (!current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra)) {{
                                    current.numeroCompra = normalizeText(titleMatch[1]);
                                }}
                                if (!current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador)) {{
                                    current.comprador = normalizeText(titleMatch[2]);
                                }}
                            }}

                            // Tenta enriquecer contexto diretamente na tela do pregão.
                            if (path.includes('/process/processview') || path.includes('/batchlist')) {{
                                const directNumber = normalizeText(
                                    (document.querySelector('#Number') && (document.querySelector('#Number').value || document.querySelector('#Number').getAttribute('value') || '')) ||
                                    ''
                                );
                                if (directNumber && (!current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra))) {{
                                    current.numeroCompra = directNumber.replace(/\s+/g, '');
                                }}

                                const directPromoter = normalizeText(
                                    (document.querySelector('#Organization') && (document.querySelector('#Organization').value || document.querySelector('#Organization').getAttribute('value') || '')) ||
                                    ''
                                );
                                if (directPromoter) {{
                                    if (!current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador)) {{
                                        current.comprador = directPromoter;
                                    }}
                                    if (!current.orgao || /^bll compras$/i.test(current.orgao) || /^carregando/i.test(current.orgao)) {{
                                        current.orgao = directPromoter;
                                    }}
                                }}

                                // Captura pares do layout da ProcessView (label + input/valor na mesma célula).
                                const fieldPairs = Array.from(document.querySelectorAll('td, div, .form-group'))
                                    .map(container => {{
                                        const labelEl = container.querySelector('label');
                                        if (!labelEl) return null;
                                        const label = normalizeText(labelEl.innerText || labelEl.textContent || '');
                                        if (!label) return null;

                                        const inputEl = container.querySelector('input, textarea, select');
                                        let value = '';
                                        if (inputEl) {{
                                            value = normalizeText(inputEl.value || inputEl.getAttribute('value') || inputEl.textContent || '');
                                        }}
                                        if (!value) {{
                                            const text = normalizeText(container.innerText || container.textContent || '');
                                            value = normalizeText(text.replace(label, ''));
                                        }}
                                        if (!value) return null;
                                        return {{ label, value }};
                                    }})
                                    .filter(Boolean);

                                const pickFieldValue = (...names) => {{
                                    for (const pair of fieldPairs) {{
                                        const labelNorm = (pair.label || '').toLowerCase();
                                        if (!labelNorm) continue;
                                        if (names.some(n => labelNorm.includes((n || '').toLowerCase()))) {{
                                            return normalizeText(pair.value || '');
                                        }}
                                    }}
                                    return '';
                                }};

                                const numeroByField = pickFieldValue('nº edital', 'n° edital', 'numero edital', 'edital', 'processo', 'pregão', 'pregao', 'compra');
                                if (numeroByField && (!current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra))) {{
                                    const numeroByFieldMatch = numeroByField.match(/(\d{1,7}\s*\/\s*20\d{2})/i);
                                    current.numeroCompra = normalizeText(numeroByFieldMatch ? numeroByFieldMatch[1] : numeroByField).replace(/\s+/g, '');
                                }}

                                const compradorByField = pickFieldValue('promotor', 'comprador', 'órgão', 'orgao', 'entidade');
                                if (compradorByField) {{
                                    if (!current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador)) {{
                                        current.comprador = compradorByField;
                                    }}
                                    if (!current.orgao || /^bll compras$/i.test(current.orgao) || /^carregando/i.test(current.orgao)) {{
                                        current.orgao = compradorByField;
                                    }}
                                }}

                                const kvRows = Array.from(document.querySelectorAll('tr'))
                                    .map(tr => {{
                                        const cells = Array.from(tr.querySelectorAll('th,td'))
                                            .map(td => normalizeText(td.innerText || td.textContent || ''))
                                            .filter(Boolean);
                                        if (cells.length < 2) return null;
                                        return {{ label: cells[0], value: cells[1] }};
                                    }})
                                    .filter(Boolean);

                                const pickByLabel = (...names) => {{
                                    for (const row of kvRows) {{
                                        const labelNorm = (row.label || '').toLowerCase();
                                        if (!labelNorm) continue;
                                        if (names.some(n => labelNorm.includes((n || '').toLowerCase()))) {{
                                            return normalizeText(row.value || '');
                                        }}
                                    }}
                                    return '';
                                }};

                                const numeroByLabel =
                                    pickByLabel('processo', 'pregão', 'pregao', 'edital', 'compra', 'nº', 'n°', 'numero') ||
                                    '';
                                if (numeroByLabel && (!current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra))) {{
                                    const numeroMatchByLabel = numeroByLabel.match(/(\d{1,7}\s*\/\s*20\d{2})/i);
                                    current.numeroCompra = normalizeText(numeroMatchByLabel ? numeroMatchByLabel[1] : numeroByLabel).replace(/\s+/g, '');
                                }}

                                const compradorByLabel = pickByLabel('promotor', 'comprador', 'órgão', 'orgao', 'entidade');
                                if (compradorByLabel) {{
                                    if (!current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador)) {{
                                        current.comprador = compradorByLabel;
                                    }}
                                    if (!current.orgao || /^bll compras$/i.test(current.orgao) || /^carregando/i.test(current.orgao)) {{
                                        current.orgao = compradorByLabel;
                                    }}
                                }}

                                const numeroMatch =
                                    bodyText.match(/(?:processo|preg[aã]o|edital|compra)\s*(?:n[oº°]\.?)?\s*[:\-]?\s*(\d{1,7}\s*\/\s*20\d{2})/i) ||
                                    title.match(/(\d{1,7}\s*\/\s*20\d{2})/i);
                                if (numeroMatch && (!current.numeroCompra || /^manual\s+\d+/i.test(current.numeroCompra) || /^lote\s+\d+/i.test(current.numeroCompra))) {{
                                    current.numeroCompra = normalizeText(numeroMatch[1]).replace(/\s+/g, '');
                                }}

                                if (!current.tipo || /^preg[aã]o$/i.test(current.tipo)) {{
                                    if (/dispensa/i.test(bodyText)) current.tipo = 'Dispensa';
                                    else if (/concorr[êe]ncia/i.test(bodyText)) current.tipo = 'Concorrência';
                                    else if (/preg[aã]o eletr[oô]nico/i.test(bodyText)) current.tipo = 'Pregão Eletrônico';
                                    else if (/preg[aã]o/i.test(bodyText)) current.tipo = 'Pregão';
                                }}

                                const orgaoMatch =
                                    bodyText.match(/(?:promotor|[óo]rg[aã]o|entidade|comprador)\s*[:\-]\s*([^\n\r]+)/i) ||
                                    title.match(/^.+?\s*-\s*(.+?)\s*-\s*bllcompras$/i);
                                if (orgaoMatch) {{
                                    const orgaoValue = normalizeText(orgaoMatch[1] || '');
                                    if (orgaoValue) {{
                                        if (!current.comprador || /^bll$/i.test(current.comprador) || /^link manual/i.test(current.comprador)) {{
                                            current.comprador = orgaoValue;
                                        }}
                                        if (!current.orgao || /^bll compras$/i.test(current.orgao) || /^carregando/i.test(current.orgao)) {{
                                            current.orgao = orgaoValue;
                                        }}
                                    }}
                                }}
                            }}
                        }}

                        if (Object.keys(current).length) {{
                            try {{ sessionStorage.setItem('lc_bll_current_ctx', JSON.stringify(current)); }} catch(e) {{}}
                            return current;
                        }}
                    }} catch(e) {{}}
                    return null;
                }}

                function tryBllProfileChooser() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return false;
                        if (!/ProfileChooser/i.test(location.href) && !/Escolha de perfil/i.test(document.body ? document.body.innerText || '' : '')) return false;

                        const desired = normalizeText(LC_PROFILE);
                        if (!desired) {{
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL perfil pendente: cadastre o nome do perfil para seleção automática.' }});
                            return true;
                        }}

                        const rows = Array.from(document.querySelectorAll('tr'))
                            .map(tr => {{
                                const cells = Array.from(tr.querySelectorAll('td, th')).map(td => normalizeText(td.innerText || td.textContent || '')).filter(Boolean);
                                const profileName = cells.length ? cells[0] : normalizeText(tr.innerText || tr.textContent || '');
                                const text = normalizeText(tr.innerText || tr.textContent || '');
                                const button =
                                    tr.querySelector('a[href*=""ProfileChooser""][href*=""profileId=""]') ||
                                    tr.querySelector('button, input[type=""button""], a.btn, a');
                                return {{ tr, text, profileName, button }};
                            }})
                            .filter(x => x.button && x.text);

                        window.__lc_bll_available_profiles = rows.map(x => {{
                            const href = (x.button && x.button.getAttribute && x.button.getAttribute('href')) || '';
                            return {{
                                profileName: x.profileName,
                                text: x.text,
                                href: href
                            }};
                        }});

                        const availableProfiles = rows
                            .map(x => x.profileName)
                            .filter(Boolean)
                            .join(' | ');

                        if (availableProfiles && window.__lc_bll_profiles_logged !== availableProfiles) {{
                            window.__lc_bll_profiles_logged = availableProfiles;
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL perfis encontrados: ' + availableProfiles }});
                        }}

                        const desiredUpper = desired.toUpperCase();
                        const deniedProfiles = Array.isArray(window.__lc_bll_denied_profiles) ? window.__lc_bll_denied_profiles : [];
                        const usableRows = rows.filter(x => !deniedProfiles.includes(normalizeText(x.profileName).toUpperCase()));
                        const match =
                            usableRows.find(x => normalizeText(x.profileName).toUpperCase() === desiredUpper) ||
                            usableRows.find(x => normalizeText(x.profileName).toUpperCase().includes(desiredUpper)) ||
                            usableRows.find(x => x.text.toUpperCase().includes(desiredUpper)) ||
                            usableRows.find(x => /OPERADOR/i.test(x.profileName)) ||
                            usableRows[0];
                        if (!match) {{
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL perfil não encontrado na lista: ' + desired }});
                            return true;
                        }}

                        if (window.__lc_bll_profile_selected === desired) {{
                            return true;
                        }}

                        window.__lc_bll_profile_selected = desired;
                        window.__lc_bll_last_profile_attempt = normalizeText(match.profileName).toUpperCase();
                        window.__lc_bll_profile_navigation_in_progress = true;
                        try {{ sessionStorage.setItem('lc_bll_force_proposal_search', '1'); }} catch(e) {{}}
                        if (window.__lc_bll_state) {{
                            window.__lc_bll_state.submitted = true;
                            window.__lc_bll_state.pendingDigit = null;
                            window.__lc_bll_state.readyToSubmitAt = 0;
                        }}
                        const href = (match.button.getAttribute && match.button.getAttribute('href')) || '';
                        lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL selecionando perfil: ' + desired + ' | href=' + href }});
                        if (href && /ProfileChooser/i.test(href) && /profileId=/i.test(href)) {{
                            try {{
                                const absoluteHref = new URL(href, location.href).toString();
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL navegando direto para perfil: ' + absoluteHref }});
                                location.assign(absoluteHref);
                                return true;
                            }} catch (e) {{}}
                        }}
                        requestNativePortalClick(match.button, 'profile', 'BLL perfil ' + desired);
                        return true;
                    }} catch (e) {{}}
                    return false;
                }}

                function handleBllProfileDeniedState() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return false;
                        const bodyText = normalizeText(document.body ? document.body.innerText || '' : '');
                        if (!/ação não pode ser realizada para este usuário/i.test(bodyText) && !/Sequence contains no elements/i.test(bodyText)) return false;

                        const lastProfile = normalizeText(window.__lc_bll_last_profile_attempt || '').toUpperCase();
                        if (lastProfile) {{
                            if (!Array.isArray(window.__lc_bll_denied_profiles)) window.__lc_bll_denied_profiles = [];
                            if (!window.__lc_bll_denied_profiles.includes(lastProfile)) {{
                                window.__lc_bll_denied_profiles.push(lastProfile);
                            }}
                        }}

                        const availableProfiles = Array.isArray(window.__lc_bll_available_profiles) ? window.__lc_bll_available_profiles : [];
                        const nextProfile = availableProfiles.find(p => {{
                            const name = normalizeText((p && p.profileName) || '').toUpperCase();
                            return name && (!Array.isArray(window.__lc_bll_denied_profiles) || !window.__lc_bll_denied_profiles.includes(name)) && /OPERADOR/i.test(name);
                        }}) || availableProfiles.find(p => {{
                            const name = normalizeText((p && p.profileName) || '').toUpperCase();
                            return name && (!Array.isArray(window.__lc_bll_denied_profiles) || !window.__lc_bll_denied_profiles.includes(name));
                        }});

                        const closeButton = Array.from(document.querySelectorAll('button, a, span, div'))
                            .find(el => /^fechar$/i.test(normalizeText(el.innerText || el.textContent || '')) || /^x$/i.test(normalizeText(el.innerText || el.textContent || '')));
                        if (closeButton) {{
                            requestNativePortalClick(closeButton, 'error_close', 'BLL fechar erro de perfil');
                            try {{ clickElement(closeButton); }} catch(e) {{}}
                        }}

                        if (nextProfile && nextProfile.href) {{
                            try {{
                                const absoluteHref = new URL(nextProfile.href, location.href).toString();
                                window.__lc_bll_profile_navigation_in_progress = true;
                                window.__lc_bll_profile_selected = normalizeText(nextProfile.profileName);
                                window.__lc_bll_last_profile_attempt = normalizeText(nextProfile.profileName).toUpperCase();
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL perfil recusado; tentando próximo perfil: ' + window.__lc_bll_profile_selected + ' | href=' + absoluteHref }});
                                setTimeout(() => location.assign(absoluteHref), 600);
                                return true;
                            }} catch (e) {{}}
                        }}

                        lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL sem perfil alternativo disponível após recusa do perfil atual.' }});
                        return true;
                    }} catch(e) {{}}
                    return false;
                }}

                function tryBllVirtualPasswordLogin() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return;
                        if (!LC_PASS) return;
                        if (window.__lc_bll_profile_navigation_in_progress) return true;
                        if (/ProfileChooser/i.test(location.href) || /Escolha de perfil/i.test(document.body ? document.body.innerText || '' : '')) return true;

                        const pairButtons = getBllPairButtons();
                        if (!pairButtons.length) return;

                        if (!window.__lc_bll_state) {{
                            window.__lc_bll_state = {{
                                digits: String(LC_PASS).replace(/\D/g, '').split(''),
                                encodedPassword: '',
                                clicked: 0,
                                startedAt: Date.now(),
                                submitted: false,
                                lastClickAt: 0,
                                lastProgress: 0,
                                readyToSubmitAt: 0,
                                submitAttemptCount: 0,
                                lastSubmitAt: 0,
                                pendingDigit: null,
                                pendingSince: 0,
                                fallbackDomClickUsed: false,
                                pendingDigitValue: '',
                                pendingButtonLabel: '',
                                nextClickAllowedAt: 0
                            }};
                        }}

                        const state = window.__lc_bll_state;
                        if (!state.digits.length) return;

                        function getBllHiddenPasswordField() {{
                            return document.querySelector('input[type=""hidden""][name=""Password""], input[type=""hidden""][id=""Password""], input[name=""Password""], input[id=""Password""]');
                        }}

                        function applyBllEncodedPassword() {{
                            try {{
                                const hiddenPassword = getBllHiddenPasswordField();
                                if (!hiddenPassword) return false;
                                hiddenPassword.value = state.encodedPassword || '';
                                hiddenPassword.setAttribute('value', hiddenPassword.value);
                                hiddenPassword.dispatchEvent(new Event('input', {{ bubbles: true }}));
                                hiddenPassword.dispatchEvent(new Event('change', {{ bubbles: true }}));
                                return true;
                            }} catch(e) {{}}
                            return false;
                        }}

                        const progress = getBllProgressValue();
                        if (progress > state.lastProgress) {{
                            state.lastProgress = progress;
                        }}

                        if (state.pendingDigit !== null) {{
                            const expectedDigit = state.digits[state.pendingDigit];
                            if (progress >= Math.min(99, ((state.pendingDigit + 1) / state.digits.length) * 100 - 3)) {{
                                const encodedChunk = String(state.pendingButtonLabel || '').replace(/\D/g, '');
                                if (encodedChunk) {{
                                    state.encodedPassword += encodedChunk;
                                    applyBllEncodedPassword();
                                }}
                                state.clicked = Math.max(state.clicked, state.pendingDigit + 1);
                                state.pendingDigit = null;
                                state.pendingSince = 0;
                                state.fallbackDomClickUsed = false;
                                state.nextClickAllowedAt = Date.now() + 820 + Math.floor(Math.random() * 520);
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL dígito virtual confirmado ' + state.clicked + '/' + state.digits.length + ' | digito=' + state.pendingDigitValue + ' | botao=' + state.pendingButtonLabel + ' | encoded=' + state.encodedPassword }}); 
                                state.pendingDigitValue = '';
                                state.pendingButtonLabel = '';
                            }} else if ((Date.now() - state.pendingSince) > 1400 && !state.fallbackDomClickUsed) {{
                                const retryButtons = getBllPairButtons();
                                const retryButton = retryButtons.find(el => {{
                                    const text = normalizeText(el.innerText || el.value || '');
                                    const nums = text.split(/ou/i).map(part => normalizeText(part));
                                    return nums.includes(expectedDigit);
                                }});
                                if (retryButton && clickElement(retryButton)) {{
                                    state.fallbackDomClickUsed = true;
                                    state.pendingSince = Date.now();
                                    lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL retry DOM para dígito ' + (state.pendingDigit + 1) + '/' + state.digits.length + ' | digito=' + expectedDigit + ' | botao=' + normalizeText(retryButton.innerText || retryButton.value || '') }}); 
                                }}
                            }} else if ((Date.now() - state.pendingSince) > 2600) {{
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL aguardando confirmação do dígito ' + (state.pendingDigit + 1) + '/' + state.digits.length + ' (' + Math.round(progress) + '%) | digito=' + expectedDigit + ' | botao=' + state.pendingButtonLabel }}); 
                            }}
                            return true;
                        }}

                        if (state.clicked >= state.digits.length) {{
                            if (progress < 95) {{
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL aguardando barra de senha completar (' + Math.round(progress) + '%).' }});
                                return true;
                            }}

                            if (!state.readyToSubmitAt) {{
                                state.readyToSubmitAt = Date.now() + 900;
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL senha completa; aguardando estabilização da barra antes de entrar.' }});
                                return true;
                            }}

                            if (Date.now() < state.readyToSubmitAt) {{
                                return true;
                            }}

                            if (!state.submitted) {{
                                applyBllEncodedPassword();
                                const keepConnected = document.querySelector('input[type=""checkbox""][id*=""manter"" i], input[type=""checkbox""][name*=""manter"" i]');
                                if (keepConnected && !keepConnected.checked) {{
                                    clickElement(keepConnected);
                                }}

                                const enterButton = Array.from(document.querySelectorAll('button, input[type=""submit""], input[type=""button""], a'))
                                    .find(el => /entrar/i.test(normalizeText(el.innerText || el.value || '')));
                                if (enterButton) {{
                                    state.submitAttemptCount += 1;
                                    state.lastSubmitAt = Date.now();
                                    logBllSubmitSnapshot();
                                    lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL senha virtual preenchida; tentativa de entrar ' + state.submitAttemptCount + ' | encoded=' + state.encodedPassword }});
                                    requestNativePortalClick(enterButton, 'enter', 'BLL tentativa de entrar ' + state.submitAttemptCount);
                                    if (state.submitAttemptCount >= 2) {{
                                        triggerEnterActivation(enterButton);
                                    }}
                                    if (state.submitAttemptCount >= 3) {{
                                        state.submitted = true;
                                    }}
                                }}
                            }}
                            return true;
                        }}

                        if (state.nextClickAllowedAt && Date.now() < state.nextClickAllowedAt) {{
                            return true;
                        }}

                        if (Date.now() - state.lastClickAt < 700) {{
                            return true;
                        }}

                        const digit = state.digits[state.clicked];
                        const button = pairButtons.find(el => {{
                            const text = normalizeText(el.innerText || el.value || '');
                            const nums = text.split(/ou/i).map(part => normalizeText(part));
                            return nums.includes(digit);
                        }});

                        if (!button) {{
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL aguardando par de senha para o dígito ' + digit }});
                            return true;
                        }}

                        requestNativePortalClick(button, 'digit', 'BLL dígito ' + (state.clicked + 1) + '/' + state.digits.length);
                        state.pendingDigit = state.clicked;
                        state.pendingDigitValue = digit;
                        state.pendingButtonLabel = normalizeText(button.innerText || button.value || '');
                        state.pendingSince = Date.now();
                        state.lastClickAt = Date.now();
                        state.fallbackDomClickUsed = false;
                        lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL clique solicitado para dígito ' + (state.clicked + 1) + '/' + state.digits.length + ' | digito=' + digit + ' | botao=' + state.pendingButtonLabel }});
                        return true;
                    }} catch(e) {{}}
                    return false;
                }}

                function tryLoginFill() {{
                    try {{
                        const url = location.href.toLowerCase();
                        if (!url.includes('bllcompras') &&
                            !url.includes('portaldecompraspublicas') &&
                            !url.includes('licitardigital') &&
                            !url.includes('compras.mg.gov.br') &&
                            !url.includes('compras.mg')) return;

                        if (handleBllProfileDeniedState()) {{
                            return;
                        }}

                        const userInput = document.querySelector(
                            'input[name=""username""], input[name=""email""], input[name=""login""], input[name=""Usuario""], input[name=""usuario""], input[id*=""user"" i], input[id*=""login"" i], input[type=""email""], input[placeholder*=""CPF"" i], input[placeholder*=""CNPJ"" i], input[placeholder*=""Usu"" i], input[placeholder*=""E-mail"" i]'
                        );
                        const passInput = document.querySelector('input[type=""password""], input[name=""password""], input[name=""senha""], input[id*=""pass"" i], input[id*=""senha"" i]');

                        if (userInput && !userInput.value && LC_USER) {{
                            userInput.focus();
                            userInput.value = LC_USER;
                            userInput.dispatchEvent(new Event('input', {{ bubbles: true }}));
                            userInput.dispatchEvent(new Event('change', {{ bubbles: true }}));
                        }}

                        if (passInput && !passInput.value && LC_PASS) {{
                            passInput.focus();
                            passInput.value = LC_PASS;
                            passInput.dispatchEvent(new Event('input', {{ bubbles: true }}));
                            passInput.dispatchEvent(new Event('change', {{ bubbles: true }}));
                        }}

                        const isComprasMg = url.includes('compras.mg.gov.br') || url.includes('compras.mg');
                        if (isComprasMg) {{
                            const cpfInput = document.querySelector(
                                'input[name*=""cpf"" i], input[id*=""cpf"" i], input[placeholder*=""cpf"" i], input[aria-label*=""cpf"" i]'
                            );
                            const cnpjInput = document.querySelector(
                                'input[name*=""cnpj"" i], input[id*=""cnpj"" i], input[placeholder*=""cnpj"" i], input[aria-label*=""cnpj"" i]'
                            );
                            if (cpfInput && !cpfInput.value && LC_USER) {{
                                cpfInput.focus();
                                cpfInput.value = LC_USER;
                                cpfInput.dispatchEvent(new Event('input', {{ bubbles: true }}));
                                cpfInput.dispatchEvent(new Event('change', {{ bubbles: true }}));
                            }}
                            if (cnpjInput && !cnpjInput.value && LC_CNPJ) {{
                                cnpjInput.focus();
                                cnpjInput.value = LC_CNPJ;
                                cnpjInput.dispatchEvent(new Event('input', {{ bubbles: true }}));
                                cnpjInput.dispatchEvent(new Event('change', {{ bubbles: true }}));
                            }}
                            probeComprasMgLeiNova();
                        }}

                        const handledByBllProfileChooser = tryBllProfileChooser();
                        if (handledByBllProfileChooser) {{
                            return;
                        }}

                        if (location.hostname.includes('bllcompras.com') &&
                            (location.pathname || '').toLowerCase().includes('/batchlist/getprocessmessageview')) {{
                            return;
                        }}

                        if (location.hostname.includes('bllcompras.com') &&
                            (location.pathname || '').toLowerCase().includes('/batchlist/getbatchmessageview')) {{
                            return;
                        }}

                        if (location.hostname.includes('bllcompras.com') &&
                            (location.pathname || '').toLowerCase().includes('/process/processview')) {{
                            return;
                        }}

                        const currentBllPath = (location.pathname || '').toLowerCase();
                        const handledByBllProposalRedirect = currentBllPath.includes('/batchlist')
                            ? false
                            : ensureBllProposalSearch();
                        if (handledByBllProposalRedirect) {{
                            return;
                        }}

                        const handledByBllVirtualKeyboard = tryBllVirtualPasswordLogin();

                        if (!handledByBllVirtualKeyboard && !handledByBllProfileChooser && (userInput || passInput)) {{
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href }});
                        }}
                    }} catch(e) {{}}
                }}

                function scanBllList() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return;
                        if (/ProfileChooser/i.test(location.href) || /Escolha de perfil/i.test(document.body ? document.body.innerText || '' : '')) return;
                        const path = (location.pathname || '').toLowerCase();
                        if (path.includes('/batchlist/getprocessmessageview') || path.includes('/batchlist/getbatchmessageview') || path.includes('/process/processview')) return;
                        if (!path.includes('/batchlist') && ensureBllProposalSearch()) return;
                        if (!path.includes('/proposal/proposalsearch')) return;
                        const table = document.querySelector('#tableProposalData');
                        if (!table) return;

                        const headerTexts = Array.from(table.querySelectorAll('thead th')).map(th => normalizeText(th.innerText));
                        const tableText = normalizeText(table.innerText || table.textContent || '');
                        if (/Nome do Perfil/i.test(tableText) || /REPRESENTANTE LEGAL/i.test(tableText) || /OPERADOR\s+[A-Z]/i.test(tableText) || table.querySelector('a[href*=""ProfileChooser""][href*=""profileId=""]')) {{
                            return;
                        }}
                        const headerBlob = headerTexts.join(' | ');
                        if (!/promotor/i.test(headerBlob) || !/processo/i.test(headerBlob)) {{
                            return;
                        }}
                        const rows = [];
                        Array.from(table.querySelectorAll('tbody tr')).forEach((tr, index) => {{
                            const cells = Array.from(tr.querySelectorAll('td')).map(td => normalizeText(td.innerText));
                            if (cells.filter(Boolean).length < 2) return;
                            const clickable = tr.querySelector('[onclick*=""ParticipantBatchMessage""], [onclick*=""GetBatchMessageList""], [onclick*=""GetBatchMessageView""], [onclick*=""GetProcessMessageView""], a[href*=""BatchList""], button[onclick], a[onclick]');
                            const actionText = clickable ? ((clickable.getAttribute('onclick') || '') + ' ' + (clickable.getAttribute('href') || '') + ' ' + (clickable.title || '')).trim() : '';
                            const params = extractBllParams(actionText);
                            const batchLink = tr.querySelector('a[href*=""/BatchList?param1=""]');
                            rows.push({{
                                index,
                                headers: headerTexts,
                                cells,
                                action: actionText,
                                param1: params.length > 0 ? params[0] : '',
                                param2: params.length > 1 ? params[1] : '',
                                batchHref: batchLink ? (batchLink.getAttribute('href') || '') : '',
                                text: normalizeText(tr.innerText)
                            }});
                        }});
                        if (rows.length) lcPost({{ type: 'bll_dom_list_intercept', url: location.href, rows }});
                    }} catch(e) {{}}
                }}

                function closeBllAttentionModal() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return false;
                        const modalCandidates = Array.from(document.querySelectorAll('.modal, .modal-dialog, .ui-dialog, [role=""dialog""]'));
                        const modal = modalCandidates.find(el => {{
                            const text = normalizeText(el.innerText || el.textContent || '');
                            return /atenção/i.test(text) || /alterações na progressão de fases/i.test(text) || /ação não pode ser realizada/i.test(text);
                        }});
                        if (!modal) return false;

                        const closeButton =
                            modal.querySelector('button.close, .close, [data-dismiss=""modal""], [aria-label=""Close""], [aria-label=""Fechar""]') ||
                            Array.from(modal.querySelectorAll('button, a, span, div'))
                                .find(el => /^x$/i.test(normalizeText(el.innerText || el.textContent || '')));
                        if (!closeButton) return false;

                        const modalHash = normalizeText(modal.innerText || modal.textContent || '').substring(0, 180);
                        if (window.__lc_bll_last_closed_modal === modalHash && (Date.now() - (window.__lc_bll_last_closed_modal_at || 0)) < 4000) {{
                            return true;
                        }}

                        window.__lc_bll_last_closed_modal = modalHash;
                        window.__lc_bll_last_closed_modal_at = Date.now();
                        lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL fechando modal de atenção para liberar varredura.' }});
                        requestNativePortalClick(closeButton, 'modal_close', 'BLL fechar modal de atenção');
                        try {{ clickElement(closeButton); }} catch(e) {{}}
                        return true;
                    }} catch(e) {{}}
                    return false;
                }}

                function ensureBllProposalSearch() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return false;
                        if (/ProfileChooser/i.test(location.href) || /Escolha de perfil/i.test(document.body ? document.body.innerText || '' : '')) return false;
                        if (/Home\/Login/i.test(location.href) || /Base\/ErrorView/i.test(location.href)) return false;

                        const pathname = (location.pathname || '').toLowerCase();
                        if (pathname.includes('/proposal/proposalsearch')) {{
                            window.__lc_bll_proposal_redirect_done = true;
                            try {{ sessionStorage.removeItem('lc_bll_force_proposal_search'); }} catch(e) {{}}
                            return false;
                        }}

                        if (pathname.includes('/batchlist')) {{
                            return false;
                        }}

                        let forceProposalSearch = false;
                        try {{
                            forceProposalSearch = sessionStorage.getItem('lc_bll_force_proposal_search') === '1';
                        }} catch(e) {{}}

                        const bodyText = normalizeText(document.body ? document.body.innerText || '' : '');
                        const looksLikeParticipantHome =
                            pathname.includes('/participant') ||
                            pathname === '/' ||
                            pathname.includes('/home') ||
                            /notificações/i.test(bodyText) ||
                            /configurações do participante/i.test(bodyText) ||
                            /banco de conteúdos/i.test(bodyText);

                        if (!forceProposalSearch && !looksLikeParticipantHome) return false;

                        const desiredUrl = 'https://bllcompras.com/Process/ProcessSearchPublic?param1=0';
                        if (window.__lc_bll_last_forced_nav === desiredUrl && (Date.now() - (window.__lc_bll_last_forced_nav_at || 0)) < 12000) {{
                            return true;
                        }}

                        window.__lc_bll_last_forced_nav = desiredUrl;
                        window.__lc_bll_last_forced_nav_at = Date.now();
                        lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL redirecionando para página de propostas: ' + desiredUrl }});
                        location.assign(desiredUrl);
                        return true;
                    }} catch(e) {{}}
                    return false;
                }}

                function cycleBllBatchListNavigation() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return false;
                        if (/ProfileChooser/i.test(location.href) || /Escolha de perfil/i.test(document.body ? document.body.innerText || '' : '')) return false;

                        const path = (location.pathname || '').toLowerCase();
                        if (path.includes('/proposal/proposalsearch')) {{
                            const table = document.querySelector('#tableProposalData');
                            if (!table) return false;
                            const headerTexts = Array.from(table.querySelectorAll('thead th')).map(th => normalizeText(th.innerText || th.textContent || ''));
                            const pickCell = (cells, ...names) => {{
                                for (const name of names) {{
                                    const idx = headerTexts.findIndex(h => h.toLowerCase() === name.toLowerCase());
                                    if (idx >= 0 && idx < cells.length && cells[idx]) return cells[idx];
                                }}
                                return '';
                            }};
                            const rawRows = Array.from(table.querySelectorAll('tbody tr'));
                            const searchButton = document.querySelector('#btnProposalSearch, button[onclick*=""ProposalSearch""]');
                            if (searchButton && rawRows.length <= 1) {{
                                const now = Date.now();
                                if (!window.__lc_bll_last_proposal_search_click_at || (now - window.__lc_bll_last_proposal_search_click_at) > 12000) {{
                                    window.__lc_bll_last_proposal_search_click_at = now;
                                    lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL disparando busca de propostas para carregar a grade completa.' }});
                                    requestNativePortalClick(searchButton, 'proposal_search', 'BLL buscar propostas');
                                    try {{ clickElement(searchButton); }} catch(e) {{}}
                                    return true;
                                }}
                            }}
                            const rows = rawRows.map((tr, index) => {{
                                const cells = Array.from(tr.querySelectorAll('td')).map(td => normalizeText(td.innerText)).filter(Boolean);
                                const batchLink = tr.querySelector('a[href*=""/BatchList?param1=""]');
                                if (!batchLink || cells.length < 2) return null;
                                const textBlob = cells.join(' | ');
                                return {{
                                    index,
                                    comprador: pickCell(cells, 'Promotor', 'Comprador', 'Órgão', 'Orgao', 'Entidade') || cells[0] || '',
                                    numeroCompra: pickCell(cells, 'Processo', 'Edital', 'Nº Edital', 'N° Edital', 'Número', 'Numero', 'Compra') || cells.find(c => /\d+\/\d{4}/.test(c)) || '',
                                    tipo: pickCell(cells, 'Modalidade', 'Tipo') || '',
                                    status: pickCell(cells, 'Situação', 'Situacao', 'Status', 'Etapa') || '',
                                    href: batchLink.getAttribute('href') || '',
                                    text: textBlob
                                }};
                            }}).filter(Boolean);
                            if (!rows.length) return false;

                            const lastNavAt = parseInt(sessionStorage.getItem('lc_bll_batch_nav_at') || '0', 10) || 0;
                            if ((Date.now() - lastNavAt) < 5000) return false;

                            let nextIndex = parseInt(sessionStorage.getItem('lc_bll_batch_nav_index') || '0', 10) || 0;
                            const selected = rows[nextIndex % rows.length];
                            sessionStorage.setItem('lc_bll_batch_nav_index', String((nextIndex + 1) % rows.length));
                            sessionStorage.setItem('lc_bll_batch_nav_at', String(Date.now()));
                            sessionStorage.setItem('lc_bll_current_ctx', JSON.stringify(selected));

                            const absoluteHref = new URL(selected.href, location.origin).toString();
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL abrindo disputa para coletar mensagens: ' + selected.numeroCompra + ' | href=' + absoluteHref }});
                            location.assign(absoluteHref);
                            return true;
                        }}

                        if (path.includes('/process/processview')) {{
                            if (!sessionStorage.getItem('lc_bll_batch_entered_at')) {{
                                sessionStorage.setItem('lc_bll_batch_entered_at', String(Date.now()));
                            }}
                            return false;
                        }}

                        if (path.includes('/batchlist')) {{
                            if (!sessionStorage.getItem('lc_bll_batch_entered_at')) {{
                                sessionStorage.setItem('lc_bll_batch_entered_at', String(Date.now()));
                            }}
                            const lastRealCaptureAt = parseInt(sessionStorage.getItem('lc_bll_last_real_message_capture_at') || '0', 10) || 0;
                            if (lastRealCaptureAt > 0 && (Date.now() - lastRealCaptureAt) > 2500) {{
                                sessionStorage.removeItem('lc_bll_last_real_message_capture_at');
                                sessionStorage.removeItem('lc_bll_batch_entered_at');
                                sessionStorage.setItem('lc_bll_force_proposal_search', '1');
                                const proposalUrl = 'https://bllcompras.com/Process/ProcessSearchPublic?param1=0';
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL ciclo concluído; retornando para propostas para avançar à próxima licitação.' }});
                                location.assign(proposalUrl);
                                return true;
                            }}
                            return false;
                        }}
                    }} catch(e) {{}}
                    return false;
                }}

                function probeNextBllMessageButton() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return;
                        if (/ProfileChooser/i.test(location.href) || /Escolha de perfil/i.test(document.body ? document.body.innerText || '' : '')) return;
                        const directMessagePath = (location.pathname || '').toLowerCase();
                        if (directMessagePath.includes('/batchlist/getprocessmessageview') || directMessagePath.includes('/batchlist/getbatchmessageview')) return;
                        if (closeBllAttentionModal()) return;
                        const currentBllPath = (location.pathname || '').toLowerCase();
                        if (!currentBllPath.includes('/batchlist') && !currentBllPath.includes('/process/processview') && ensureBllProposalSearch()) return;
                        if (cycleBllBatchListNavigation()) return;

                        if (!window.__lc_bll_probe_state) {{
                            window.__lc_bll_probe_state = {{
                                actionIndex: 0,
                                probing: false,
                                lastProbeAt: 0
                            }};
                        }}

                        const state = window.__lc_bll_probe_state;
                        if (state.probing) return;
                        if ((Date.now() - state.lastProbeAt) < 3500) return;

                        const allActions = Array.from(document.querySelectorAll(
                            '[onclick*=""ParticipantBatchMessage""], [onclick*=""GetBatchMessageList""], [onclick*=""GetBatchMessageView""], [onclick*=""GetProcessMessageView""], [onclick*=""GetMsgCountDetailedView""], [onclick*=""GetAllUnreadMessages""], a[href*=""BatchListParticipant/ParticipantBatchMessage""], a[href*=""BatchList/GetBatchMessageList""], a[href*=""BatchList/GetBatchMessageView""], a[href*=""BatchList/GetProcessMessageView""], a[href*=""BatchList/GetMsgCountDetailedView""], a[href*=""BatchList/GetAllUnreadMessages""], button[onclick*=""ParticipantBatchMessage""], button[onclick*=""GetBatchMessageList""], button[onclick*=""GetBatchMessageView""], button[onclick*=""GetProcessMessageView""], button[onclick*=""GetMsgCountDetailedView""], button[onclick*=""GetAllUnreadMessages""], #msgButton'
                        )).filter(el => el.offsetWidth > 0 && el.offsetHeight > 0);
                        const actionKind = (el) => {{
                            const meta = ((el.getAttribute('onclick') || '') + ' ' + (el.getAttribute('href') || '') + ' ' + (el.id || '')).toLowerCase();
                            if (meta.includes('getprocessmessageview')) return 'process';
                            if (meta.includes('getbatchmessageview') || meta.includes('getbatchmessagelist') || meta.includes('participantbatchmessage')) return 'batch';
                            if (meta.includes('getmsgcountdetailedview') || meta.includes('getallunreadmessages') || (el.id || '') === 'msgButton') return 'summary';
                            return 'other';
                        }};
                        let actions = allActions.filter(el => {{
                            const kind = actionKind(el);
                            return kind === 'process' || kind === 'batch';
                        }});
                        if (!actions.length) {{
                            actions = allActions.filter(el => actionKind(el) === 'summary');
                        }}
                        const path = (location.pathname || '').toLowerCase();
                        const lastMessageCaptureAt = parseInt(sessionStorage.getItem('lc_bll_last_message_capture_at') || '0', 10) || 0;
                        if (path.includes('/batchlist') && lastMessageCaptureAt > 0 && (Date.now() - lastMessageCaptureAt) > 6000) {{
                            sessionStorage.removeItem('lc_bll_last_message_capture_at');
                            state.lastProbeAt = Date.now();
                            return;
                        }}
                        if (!actions.length) {{
                            const batchEnteredAt = parseInt(sessionStorage.getItem('lc_bll_batch_entered_at') || '0', 10) || 0;
                            if ((path.includes('/batchlist') || path.includes('/process/processview')) && batchEnteredAt > 0 && (Date.now() - batchEnteredAt) > 8000) {{
                                state.lastProbeAt = Date.now();
                            }}
                            return;
                        }}

                        const item = actions[state.actionIndex % actions.length];
                        state.actionIndex++;
                        state.probing = true;
                        state.lastProbeAt = Date.now();

                        const probeIndex = state.actionIndex;
                        const probeTotal = actions.length;
                        const probeText = normalizeText(item.innerText || item.textContent || item.getAttribute('title') || item.getAttribute('onclick') || '');

                        const kind = actionKind(item);
                        if (kind === 'process' || kind === 'batch') {{
                            try {{
                                const inlineHandler = item.getAttribute('onclick') || '';
                                if (inlineHandler) {{
                                    lcPost({{
                                        type: 'portal_login_fields_detected',
                                        url: location.href,
                                        detail: 'BLL executando ação inline de mensagem: ' + kind + ' | ' + probeText
                                    }});
                                    (new Function(inlineHandler)).call(item);
                                }} else if (typeof item.click === 'function') {{
                                    item.click();
                                }} else {{
                                    requestNativePortalClick(item, 'message_probe', 'BLL varredura de mensagens ' + probeIndex + '/' + probeTotal);
                                }}
                            }} catch(e) {{
                                requestNativePortalClick(item, 'message_probe', 'BLL varredura de mensagens ' + probeIndex + '/' + probeTotal);
                                try {{ clickElement(item); }} catch(_e) {{}}
                            }}
                        }} else {{
                            requestNativePortalClick(item, 'message_probe', 'BLL varredura de mensagens ' + probeIndex + '/' + probeTotal);
                            try {{ clickElement(item); }} catch(e) {{}}
                        }}

                        lcPost({{
                            type: 'bll_message_probe',
                            url: location.href,
                            index: probeIndex,
                            total: probeTotal,
                            detail: probeText
                        }});

                        setTimeout(() => {{
                            state.probing = false;
                        }}, 5000);
                    }} catch(e) {{
                        try {{
                            if (window.__lc_bll_probe_state) window.__lc_bll_probe_state.probing = false;
                        }} catch(_e) {{}}
                    }}
                }}

                function publishBllProcessContextSnapshot() {{
                    try {{
                        if (!location.hostname.includes('bllcompras.com')) return;
                        const path = (location.pathname || '').toLowerCase();
                        if (!path.includes('/process/processview') && !path.includes('/batchlist')) return;

                        const readInputValue = (selector) => {{
                            const el = document.querySelector(selector);
                            if (!el) return '';
                            return normalizeText(el.value || el.getAttribute('value') || el.textContent || '');
                        }};

                        const readByLabel = (...names) => {{
                            const containers = Array.from(document.querySelectorAll('td, div, .form-group'));
                            for (const container of containers) {{
                                const labelEl = container.querySelector('label');
                                if (!labelEl) continue;
                                const label = normalizeText(labelEl.innerText || labelEl.textContent || '').toLowerCase();
                                if (!label) continue;
                                if (!names.some(n => label.includes((n || '').toLowerCase()))) continue;
                                const inputEl = container.querySelector('input, textarea, select');
                                if (inputEl) {{
                                    const value = normalizeText(inputEl.value || inputEl.getAttribute('value') || inputEl.textContent || '');
                                    if (value) return value;
                                }}
                                const text = normalizeText(container.innerText || container.textContent || '');
                                const value = normalizeText(text.replace(labelEl.innerText || labelEl.textContent || '', ''));
                                if (value) return value;
                            }}
                            return '';
                        }};

                        const comprador = readInputValue('#Organization') || readByLabel('promotor', 'comprador', 'órgão', 'orgao', 'entidade');
                        const numeroCompra = readInputValue('#Number') || readByLabel('nº edital', 'n° edital', 'numero edital', 'edital', 'processo', 'pregão', 'pregao', 'compra');
                        const tipo = readInputValue('#Type') || readByLabel('modalidade', 'tipo');
                        const orgao = comprador;

                        if (!comprador && !numeroCompra) return;
                        const key = [normalizeText(comprador), normalizeText(numeroCompra), normalizeText(tipo), normalizeText(location.href)].join('|');
                        if (window.__lc_bll_last_process_ctx_key === key) return;
                        window.__lc_bll_last_process_ctx_key = key;

                        lcPost({{
                            type: 'bll_process_context',
                            url: location.href,
                            comprador: comprador,
                            numeroCompra: numeroCompra,
                            tipo: tipo,
                            orgao: orgao
                        }});
                    }} catch(e) {{}}
                }}

                const originalFetch = window.fetch;
                window.fetch = async function(...args) {{
                    const response = await originalFetch.apply(this, args);
                    try {{
                        const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url ? args[0].url : '');
                        if (url.includes('apipcp.portaldecompraspublicas.com.br/')) {{
                            response.clone().text().then(text => lcPost({{ type: url.includes('/chat') ? 'pcp_chat_intercept' : 'pcp_api_intercept', url, data: text, status: response.status }})).catch(() => {{}});
                        }}
                        if (url.includes('bllcompras.com/BatchListParticipant/ParticipantBatchMessage') ||
                            url.includes('bllcompras.com/BatchList/GetBatchMessageList') ||
                            url.includes('bllcompras.com/BatchList/GetBatchMessageView') ||
                            url.includes('bllcompras.com/BatchList/GetProcessMessageView') ||
                            url.includes('bllcompras.com/BatchList/GetMsgCountDetailedView') ||
                            url.includes('bllcompras.com/BatchList/GetAllUnreadMessages')) {{
                            try {{
                                sessionStorage.setItem('lc_bll_last_message_capture_at', String(Date.now()));
                                if (url.includes('GetBatchMessageList') || url.includes('GetBatchMessageView') || url.includes('GetProcessMessageView') || url.includes('ParticipantBatchMessage')) {{
                                    sessionStorage.setItem('lc_bll_last_real_message_capture_at', String(Date.now()));
                                }}
                            }} catch(e) {{}}
                            response.clone().text().then(text => lcPost({{ type: 'bll_messages_intercept', url, data: text, status: response.status, proposalContext: getBllCurrentProposalContext(), pageUrl: location.href }})).catch(() => {{}});
                        }}
                        if (url.includes('bllcompras.com/BatchList?')) {{
                            response.clone().text().then(text => lcPost({{ type: 'bll_batchlist_intercept', url, data: text, status: response.status, proposalContext: getBllCurrentProposalContext(), pageUrl: location.href }})).catch(() => {{}});
                        }}
                        if (url.includes('bllcompras.com/signalr/')) {{
                            response.clone().text().then(text => lcPost({{ type: 'bll_signalr_intercept', url, data: text, status: response.status }})).catch(() => {{}});
                        }}
                        if (url.includes('/servico/procedimentolei14133/')) {{
                            response.clone().text().then(text => {{
                                try {{
                                    const procedureId = extractComprasMgProcedureId(text);
                                    if (procedureId) {{
                                        sessionStorage.setItem('lc_cmg_procedure_id', procedureId);
                                    }}
                                }} catch (e) {{}}
                                lcPost({{
                                    type: url.includes('/chat/recuperarHistoricoChat') ? 'cmg_chat_intercept' : 'cmg_api_intercept',
                                    url,
                                    data: text,
                                    status: response.status,
                                    pageUrl: location.href
                                }});
                            }}).catch(() => {{}});
                        }}
                    }} catch(e) {{}}
                    return response;
                }};

                const originalOpen = XMLHttpRequest.prototype.open;
                const originalSend = XMLHttpRequest.prototype.send;
                XMLHttpRequest.prototype.open = function(method, url) {{
                    this.__lc_url = url || '';
                    return originalOpen.apply(this, arguments);
                }};
                XMLHttpRequest.prototype.send = function(body) {{
                    this.addEventListener('load', function() {{
                        try {{
                            const url = this.__lc_url || '';
                            if (url.includes('apipcp.portaldecompraspublicas.com.br/')) {{
                                lcPost({{ type: url.includes('/chat') ? 'pcp_chat_intercept' : 'pcp_api_intercept', url, data: this.responseText, status: this.status }});
                            }}
                            if (url.includes('bllcompras.com/BatchListParticipant/ParticipantBatchMessage') ||
                                url.includes('bllcompras.com/BatchList/GetBatchMessageList') ||
                                url.includes('bllcompras.com/BatchList/GetBatchMessageView') ||
                                url.includes('bllcompras.com/BatchList/GetProcessMessageView') ||
                                url.includes('bllcompras.com/BatchList/GetMsgCountDetailedView') ||
                                url.includes('bllcompras.com/BatchList/GetAllUnreadMessages')) {{
                                try {{
                                    sessionStorage.setItem('lc_bll_last_message_capture_at', String(Date.now()));
                                    if (url.includes('GetBatchMessageList') || url.includes('GetBatchMessageView') || url.includes('GetProcessMessageView') || url.includes('ParticipantBatchMessage')) {{
                                        sessionStorage.setItem('lc_bll_last_real_message_capture_at', String(Date.now()));
                                    }}
                                }} catch(e) {{}}
                                lcPost({{ type: 'bll_messages_intercept', url, data: this.responseText, status: this.status, proposalContext: getBllCurrentProposalContext(), pageUrl: location.href }});
                            }}
                            if (url.includes('bllcompras.com/BatchList?')) {{
                                lcPost({{ type: 'bll_batchlist_intercept', url, data: this.responseText, status: this.status, proposalContext: getBllCurrentProposalContext(), pageUrl: location.href }});
                            }}
                            if (url.includes('bllcompras.com/signalr/')) {{
                                lcPost({{ type: 'bll_signalr_intercept', url, data: this.responseText, status: this.status }});
                            }}
                            if (url.includes('/servico/procedimentolei14133/')) {{
                                try {{
                                    const procedureId = extractComprasMgProcedureId(this.responseText);
                                    if (procedureId) {{
                                        sessionStorage.setItem('lc_cmg_procedure_id', procedureId);
                                    }}
                                }} catch (e) {{}}
                                lcPost({{
                                    type: url.includes('/chat/recuperarHistoricoChat') ? 'cmg_chat_intercept' : 'cmg_api_intercept',
                                    url,
                                    data: this.responseText,
                                    status: this.status,
                                    pageUrl: location.href
                                }});
                            }}
                        }} catch(e) {{}}
                    }});
                    return originalSend.apply(this, arguments);
                }};

                setInterval(tryLoginFill, 900);
                setInterval(scanBllList, 4000);
                setInterval(probeNextBllMessageButton, 9000);
                setInterval(publishBllProcessContextSnapshot, 2500);
                setInterval(probeComprasMgLeiNova, 5000);
                setInterval(monitorComprasMgHcaptcha, 1800);
                lcPost({{ type: 'portal_session_ready', url: location.href }});
            }})();
        ";
    }

    private sealed class PortalSessionView
    {
        public PortalSessionView(string portalName, TabPage page, Panel lamp, Label status, Label detail, Label url)
        {
            PortalName = portalName;
            Page = page;
            Lamp = lamp;
            Status = status;
            Detail = detail;
            Url = url;
        }

        public string PortalName { get; }
        public TabPage Page { get; }
        public Panel Lamp { get; }
        public Label Status { get; }
        public Label Detail { get; }
        public Label Url { get; }
    }
}
