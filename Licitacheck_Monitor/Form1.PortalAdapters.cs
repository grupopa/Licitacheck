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
        _ = StartGenericPortalNavigationAsync(credential, new LicitarDigitalPortalAdapter().Plan);
    }

    internal void StartGenericPortalNavigation(PortalCredential credential, PortalBootstrapPlan plan)
    {
        _ = StartGenericPortalNavigationAsync(credential, plan);
    }

    private async Task StartGenericPortalNavigationAsync(PortalCredential credential, PortalBootstrapPlan plan)
    {
        ApplyPortalCredentialState(credential, plan);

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
        var portal = JsonSerializer.Serialize(portalName);
        var perfil = JsonSerializer.Serialize(credential.Perfil ?? string.Empty);

        return $@"
            (function() {{
                if (window.__licitacheck_portal_session) return;
                window.__licitacheck_portal_session = true;
                const LC_PORTAL = {portal};
                const LC_USER = {usuario};
                const LC_PASS = {senha};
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
                    lcPost({{
                        type: 'portal_native_click_request',
                        kind: kind || 'click',
                        detail: detail || '',
                        x: center.x,
                        y: center.y,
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

                function getBllCurrentProposalContext() {{
                    try {{
                        const raw = sessionStorage.getItem('lc_bll_current_ctx');
                        if (!raw) return null;
                        return JSON.parse(raw);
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
                            !url.includes('compras.mg.gov.br')) return;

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

                        const handledByBllProfileChooser = tryBllProfileChooser();
                        if (handledByBllProfileChooser) {{
                            return;
                        }}

                        const handledByBllProposalRedirect = ensureBllProposalSearch();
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
                        if (ensureBllProposalSearch()) return;
                        const path = (location.pathname || '').toLowerCase();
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
                            const clickable = tr.querySelector('[onclick*=""ParticipantBatchMessage""], [onclick*=""GetBatchMessageList""], a[href*=""BatchList""], button[onclick], a[onclick]');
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

                        const desiredUrl = 'https://bllcompras.com/Proposal/ProposalSearch';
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
                                return {{
                                    index,
                                    comprador: cells[1] || '',
                                    numeroCompra: cells[2] || '',
                                    tipo: cells[3] || '',
                                    status: cells[5] || '',
                                    href: batchLink.getAttribute('href') || ''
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

                        if (path.includes('/batchlist')) {{
                            if (!sessionStorage.getItem('lc_bll_batch_entered_at')) {{
                                sessionStorage.setItem('lc_bll_batch_entered_at', String(Date.now()));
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
                        if (closeBllAttentionModal()) return;
                        if (ensureBllProposalSearch()) return;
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

                        const actions = Array.from(document.querySelectorAll(
                            '[onclick*=""ParticipantBatchMessage""], [onclick*=""GetBatchMessageList""], a[href*=""BatchListParticipant/ParticipantBatchMessage""], a[href*=""BatchList/GetBatchMessageList""], button[onclick*=""ParticipantBatchMessage""], button[onclick*=""GetBatchMessageList""]'
                        )).filter(el => el.offsetWidth > 0 && el.offsetHeight > 0);
                        const path = (location.pathname || '').toLowerCase();
                        const lastMessageCaptureAt = parseInt(sessionStorage.getItem('lc_bll_last_message_capture_at') || '0', 10) || 0;
                        if (path.includes('/batchlist') && lastMessageCaptureAt > 0 && (Date.now() - lastMessageCaptureAt) > 6000) {{
                            sessionStorage.removeItem('lc_bll_batch_entered_at');
                            sessionStorage.removeItem('lc_bll_last_message_capture_at');
                            lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL mensagens capturadas; retornando para ProposalSearch.' }});
                            location.assign('https://bllcompras.com/Proposal/ProposalSearch');
                            return;
                        }}
                        if (!actions.length) {{
                            const batchEnteredAt = parseInt(sessionStorage.getItem('lc_bll_batch_entered_at') || '0', 10) || 0;
                            if (path.includes('/batchlist') && batchEnteredAt > 0 && (Date.now() - batchEnteredAt) > 8000) {{
                                sessionStorage.removeItem('lc_bll_batch_entered_at');
                                lcPost({{ type: 'portal_login_fields_detected', url: location.href, detail: 'BLL sem botões de mensagem visíveis; retornando para ProposalSearch.' }});
                                location.assign('https://bllcompras.com/Proposal/ProposalSearch');
                                return;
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

                        requestNativePortalClick(item, 'message_probe', 'BLL varredura de mensagens ' + probeIndex + '/' + probeTotal);
                        try {{ clickElement(item); }} catch(e) {{}}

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

                const originalFetch = window.fetch;
                window.fetch = async function(...args) {{
                    const response = await originalFetch.apply(this, args);
                    try {{
                        const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url ? args[0].url : '');
                        if (url.includes('apipcp.portaldecompraspublicas.com.br/')) {{
                            response.clone().text().then(text => lcPost({{ type: url.includes('/chat') ? 'pcp_chat_intercept' : 'pcp_api_intercept', url, data: text, status: response.status }})).catch(() => {{}});
                        }}
                        if (url.includes('bllcompras.com/BatchListParticipant/ParticipantBatchMessage') || url.includes('bllcompras.com/BatchList/GetBatchMessageList')) {{
                            try {{ sessionStorage.setItem('lc_bll_last_message_capture_at', String(Date.now())); }} catch(e) {{}}
                            response.clone().text().then(text => lcPost({{ type: 'bll_messages_intercept', url, data: text, status: response.status, proposalContext: getBllCurrentProposalContext() }})).catch(() => {{}});
                        }}
                        if (url.includes('bllcompras.com/BatchList?')) {{
                            response.clone().text().then(text => lcPost({{ type: 'bll_batchlist_intercept', url, data: text, status: response.status, proposalContext: getBllCurrentProposalContext() }})).catch(() => {{}});
                        }}
                        if (url.includes('bllcompras.com/signalr/')) {{
                            response.clone().text().then(text => lcPost({{ type: 'bll_signalr_intercept', url, data: text, status: response.status }})).catch(() => {{}});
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
                            if (url.includes('bllcompras.com/BatchListParticipant/ParticipantBatchMessage') || url.includes('bllcompras.com/BatchList/GetBatchMessageList')) {{
                                try {{ sessionStorage.setItem('lc_bll_last_message_capture_at', String(Date.now())); }} catch(e) {{}}
                                lcPost({{ type: 'bll_messages_intercept', url, data: this.responseText, status: this.status, proposalContext: getBllCurrentProposalContext() }});
                            }}
                            if (url.includes('bllcompras.com/BatchList?')) {{
                                lcPost({{ type: 'bll_batchlist_intercept', url, data: this.responseText, status: this.status, proposalContext: getBllCurrentProposalContext() }});
                            }}
                            if (url.includes('bllcompras.com/signalr/')) {{
                                lcPost({{ type: 'bll_signalr_intercept', url, data: this.responseText, status: this.status }});
                            }}
                        }} catch(e) {{}}
                    }});
                    return originalSend.apply(this, arguments);
                }};

                setInterval(tryLoginFill, 900);
                setInterval(scanBllList, 4000);
                setInterval(probeNextBllMessageButton, 9000);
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
