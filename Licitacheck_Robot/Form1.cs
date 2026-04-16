using System;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using System.Drawing;
using System.Text.Json.Nodes;
using System.IO;
using Microsoft.Data.Sqlite;
using System.Collections.Generic;

namespace Licitacheck_Robot;

public partial class Form1 : Form
{
    private string _dbPath = "licitacheck_robot_vault.db";
    private string _userTier = "None"; // "Basico" ou "Avancado"
    private string _empresaSelecionadaId = "";
    private string _cnpjSelecionado = "";
    private bool _hasJumpedToModernComprasProvider = false;

    // Estado do Radar Master-Detail
    private List<RadarCompra> _radarCompras = new List<RadarCompra>();
    private RadarCompra _compraSelecionada = null;
    private int _totalMensagensScanned = 0;
    private GeminiService _gemini = new GeminiService();

    public Form1()
    {
        InitializeComponent();
        this.WindowState = FormWindowState.Maximized;

        tabPageSaas.Resize += (s, e) => {
            panelLicitacheckLock.Left = (tabPageSaas.Width - panelLicitacheckLock.Width) / 2;
            panelLicitacheckLock.Top = (tabPageSaas.Height - panelLicitacheckLock.Height) / 2;
        };
        InitializeDatabase();
        InitializeRobotMode();
        InitializeBidAutomation();
        InitializeAsync();
    }

    private void InitializeDatabase()
    {
        bool isNew = !File.Exists(_dbPath);
        using (var connection = new SqliteConnection($"Data Source={_dbPath}"))
        {
            connection.Open();
            var command = connection.CreateCommand();
            command.CommandText = @"
                CREATE TABLE IF NOT EXISTS tbl_empresas (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cnpj TEXT UNIQUE,
                    razao_social TEXT,
                    usuario TEXT,
                    portal TEXT,
                    senha TEXT
                );
            ";
            command.ExecuteNonQuery();

            // Migration para adicionar a coluna 'usuario' em bancos antigos pra o programa não crashar
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_empresas ADD COLUMN usuario TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { } 

            // Migration para adicionar a coluna 'whatsapp_notify'
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_empresas ADD COLUMN whatsapp_notify TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { } 
        }
    }

    private void gridRadarCompras_CellClick(object sender, DataGridViewCellEventArgs e)
    {
        if (e.RowIndex < 0) return;
        string auctionId = gridRadarCompras.Rows[e.RowIndex].Cells["colRadCompId"].Value?.ToString() ?? "";
        _compraSelecionada = _radarCompras.Find(c => c.AuctionId == auctionId);
        AtualizarGridMensagensDetail();
    }

    private void AtualizarGridMensagensDetail()
    {
        if (_compraSelecionada == null) return;
        this.Invoke(new Action(() => {
            gridRadarMensagens.Rows.Clear();
            foreach (var msg in _compraSelecionada.Mensagens.OrderBy(m => m.DataHora))
            {
                gridRadarMensagens.Rows.Add(msg.DataHora, msg.Remetente, msg.Texto);
            }
            if (gridRadarMensagens.Rows.Count > 0)
                gridRadarMensagens.FirstDisplayedScrollingRowIndex = gridRadarMensagens.Rows.Count - 1;
        }));
    }

    async void InitializeAsync()
    {
        // Força a criação de um diretório Temporário não-bloqueado pelo SO para o motor gráfico do navegador e evita bug de Tela Preta
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Path.GetTempPath(), "LicitacheckRobotProfile"));
        await webView.EnsureCoreWebView2Async(env);
        
        webView.DefaultBackgroundColor = Color.White;
        await webView.CoreWebView2.Profile.ClearBrowsingDataAsync();
        
        webView.CoreWebView2.NavigationCompleted += CoreWebView2_NavigationCompleted;
        webView.CoreWebView2.NewWindowRequested += CoreWebView2_NewWindowRequested;
        webView.CoreWebView2.WebMessageReceived += CoreWebView2_WebMessageReceived;

        // CAMADA STEALTH (UC MODE): Torna o WebView2 indetectável para o Gov.br
        await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(@"
            // 1. Remove flag de WebDriver
            Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
            
            // 2. Simula presença do Chrome Real (chrome.runtime)
            window.chrome = {
                runtime: {
                    OnInstalledReason: { INSTALL: 'install', UPDATE: 'update', CHROME_UPDATE: 'chrome_update', SHARED_MODULE_UPDATE: 'shared_module_update' },
                    OnRestartRequiredReason: { APP_UPDATE: 'app_update', OS_UPDATE: 'os_update', PERIODIC: 'periodic' },
                    PlatformArch: { ARM: 'arm', ARM64: 'arm64', X86_32: 'x86-32', X86_64: 'x86-64' },
                    PlatformNaclArch: { ARM: 'arm', MIPS: 'mips', MIPS64: 'mips64', X86_32: 'x86-32', X86_64: 'x86-64' },
                    PlatformOs: { ANDROID: 'android', CROS: 'cros', LINUX: 'linux', MAC: 'mac', OPENBSD: 'openbsd', WIN: 'win' },
                    RequestUpdateCheckStatus: { THROTTLED: 'throttled', NO_UPDATE: 'no_update', UPDATE_AVAILABLE: 'update_available' }
                },
                app: { isInstalled: false, InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' }, runningState: { CANNOT_RUN: 'cannot_run', RUNNING: 'running', READY_TO_RUN: 'ready_to_run' } },
                loadTimes: () => ({})
            };

            // 3. Mascara Plugins (evita lista vazia de automação)
            Object.defineProperty(navigator, 'plugins', {
                get: () => [
                    { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                    { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Google Chrome PDF Viewer' },
                    { name: 'Microsoft Edge PDF Viewer', filename: 'internal-pdf-viewer', description: 'Microsoft Edge PDF Viewer' }
                ]
            });

            // 4. Mascara Idiomas e Hardware
            Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en-US', 'en'] });
            Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 1 });

                    originalQuery(parameters)
            );

            // MOTOR INTEGRADO DE LOGIN (Executa em qualquer página do Governo ou Licitar)
            window.typingMotor = async (tipo) => {
                // Solicita dados ao C# se necessário
                window.chrome.webview.postMessage(JSON.stringify({ type: 'request_credentials_and_type' }));
            };

            let checkLoginExist = setInterval(() => {
                let url = window.location.href;

                // [LIMPA TRILHOS] Roadblock Clearance for landing pages
                if (url.includes('gov.br/compras') || url.includes('comprasnet.gov.br')) {
                    // 1. Aceitar Cookies
                    let btnCookies = document.querySelector('button#aceitar-cookies') || 
                                    Array.from(document.querySelectorAll('button')).find(b => b.innerText.toLowerCase().includes('aceitar cookies'));
                    if (btnCookies && btnCookies.offsetParent !== null) {
                        btnCookies.click();
                        console.log('🤖 Cookies aceitos automaticamente.');
                    }

                    // 2. Botão Entrar / Acesso ao Sistema
                    let btnEntrar = document.querySelector('.login-button') || 
                                   document.querySelector('button.primary') ||
                                   Array.from(document.querySelectorAll('a, button')).find(b => b.innerText.toLowerCase().includes('entrar com gov.br') || b.innerText.toLowerCase().includes('acesso ao sistema'));
                    
                    if (btnEntrar && btnEntrar.offsetParent !== null && !window._landingJumped) {
                        window._landingJumped = true;
                        btnEntrar.click();
                        console.log('🤖 Navegando para o Login automaticamente.');
                    }
                }

                if (!url.includes('acesso.gov.br') && !url.includes('licitardigital.com.br')) return;

                let inputCpf = document.getElementById('accountId') || document.getElementById('username') || document.querySelector('input[placeholder*=""CPF""]');
                let inputPass = document.getElementById('password') || document.querySelector('input[type=""password""]');

                if ((inputCpf || inputPass) && !window._typingStarted) {
                     window._typingStarted = true;
                     console.log('🤖 Campo de Login detectado! Acionando motor C#...');
                     window.chrome.webview.postMessage(JSON.stringify({ type: 'request_credentials_and_type' }));
                }

                // DETECÇÃO DE HCAPTCHA
                let hcaptchaFrame = document.querySelector('iframe[src*=""hcaptcha.com/get_captcha""], iframe[title*=""hCaptcha""]');
                if (hcaptchaFrame && hcaptchaFrame.offsetParent !== null && !window._hcaptchaTriggered) {
                    window._hcaptchaTriggered = true;
                    let rect = hcaptchaFrame.getBoundingClientRect();
                    window.chrome.webview.postMessage(JSON.stringify({ 
                        type: 'hcaptcha_detected', 
                        x: Math.round(rect.left + 30), 
                        y: Math.round(rect.top + 35) 
                    }));
                }
            }, 800);
        ");

        // Oculta botões de teste para versão de produção
        btnTestRadar.Visible = false;
        btnSyncHistory.Visible = false;

        string scriptSpyApi = @"
            (function() {
                if (window._apiInjected) return;
                window._apiInjected = true;

                // ESPIAO DE CLIQUES NA TELA
                document.addEventListener('click', function(e) {
                    try {
                        let elem = e.target;
                        let info = {
                            type: 'click_spy',
                            tag: elem.tagName,
                            text: elem.innerText ? elem.innerText.substring(0, 50).trim() : '',
                            id: elem.id || '',
                            className: elem.className || ''
                        };
                        window.chrome.webview.postMessage(JSON.stringify(info));
                    } catch(err) {}
                }, true);

                // MOTOR RADAR: Coração Batedor (Polling de Fundo)
                window._radarState = {
                    lastAuctionId: '',
                    lastParticipante: '',
                    lastCaptcha: '',
                    intervalId: null
                };

                window._startRadar = function(url) {
                    try {
                        // Tenta pegar o ID da compra da URL (v1/compras/ID/itens ou v2/chat/ID/itens/1)
                        let match = url.match(/\/chat\/([^\/]+)\/itens/) || url.match(/\/compras\/([^\/]+)\/itens/);
                        if (match) {
                            let id = match[1];
                            let urlObj = new URL(url, window.location.origin);
                            let participante = urlObj.searchParams.get('identificadorParticipante') || '';
                            let captcha = urlObj.searchParams.get('captcha') || '';

                            if (id && id !== window._radarState.lastAuctionId) {
                                window._radarState.lastAuctionId = id;
                                if (captcha) window._radarState.lastCaptcha = captcha;

                                if (window._radarState.intervalId) clearInterval(window._radarState.intervalId);
                                
                                window._radarState.intervalId = setInterval(async () => {
                                    try {
                                        let pollUrl = `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-mensagem/v2/chat/${window._radarState.lastAuctionId}/itens/1?size=15&page=0&incluirMensagensCompra=true`;
                                        if (window._radarState.lastParticipante) pollUrl += `&identificadorParticipante=${window._radarState.lastParticipante}`;
                                        if (window._radarState.lastCaptcha) pollUrl += `&captcha=${window._radarState.lastCaptcha}`;
                                        
                                        const res = await originalFetch(pollUrl);
                                        const text = await res.text();
                                        if (window.chrome && window.chrome.webview) {
                                            window.chrome.webview.postMessage(JSON.stringify({ type: 'chat_intercept_gov', url: pollUrl, data: text, isHeartbeat: true }));
                                        }
                                    } catch(e) {}
                                }, 25000); 
                            }
                        }
                    } catch(e) {}
                };

                // GLOBAL RADAR: Vigia o Centro de Mensagens de TODAS as licitações
                window._startGlobalRadar = function() {
                    if (window._globalRadarInterval) return;
                    
                    // Busca inicial (Histórico de 100 mensagens)
                    window._triggerRadarFetch(100);

                    window._globalRadarInterval = setInterval(async () => {
                        window._triggerRadarFetch(15); // Monitoramento contínuo (recentes)
                    }, 50000); 
                };

                window._triggerRadarFetch = async function(size) {
                    try {
                        const pollUrl = `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-mensagem/v1/destinatarios/notificacoes?size=${size}&page=0`;
                        const res = await originalFetch(pollUrl);
                        const text = await res.text();
                        if (window.chrome && window.chrome.webview) {
                            window.chrome.webview.postMessage(JSON.stringify({ type: 'global_notification_intercept', url: pollUrl, data: text }));
                        }
                    } catch(e) {}
                };

                // SPY DE INTERVALO MÍNIMO (Mapeia as abas dos lotes que abrem)
                setInterval(() => {
                    if(!window.location.href.includes('/comprasnet-web/')) return;
                    let smalls = document.querySelectorAll('small, span, div');
                    for(let s of smalls) {
                        let txt = s.innerText || '';
                        if(txt.includes('Intervalo mínimo entre lances:')) {
                            // Encontra a qual item isso pertence
                            // Normalmente está dentro de um container que tem o número do item no início
                            let card = s.closest('p-panel') || s.closest('.card') || s.parentElement;
                            let itemRegex = /Item\s*(\d+)/i;
                            let m = card ? itemRegex.exec(card.innerText) : null;
                            let itemNo = m ? m[1] : '';
                            
                            let extVal = txt.split('R$')[1];
                            if(extVal) {
                                let valFormatado = extVal.trim();
                                window.chrome.webview.postMessage(JSON.stringify({
                                    type: 'interval_spy',
                                    item: itemNo,
                                    intervalo: valFormatado
                                }));
                            }
                        }
                    }
                }, 3000);
            };

                const originalFetch = window.fetch;
                window.fetch = async function(...args) {
                    const response = await originalFetch.apply(this, args);
                    const url = args[0] && typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url ? args[0].url : '');
                    
                    if (url.includes('manager-api.licitardigital.com.br/auction-notice-lot/listLotsbyAuctionId')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept', url: url, data: text }));
                            }
                        }).catch(e => {});
                    }
                    if (url.includes('manager-api.licitardigital.com.br/auction-notice-transactions/listTransactionsByAuctionId')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({ type: 'transactions_intercept', url: url, data: text }));
                            }
                        }).catch(e => {});
                    }
                    
                    // SNIFFER: Interceptador Oficial de Lotes do Compras.gov
                    if (url.includes('/comprasnet-fase-externa/') && url.includes('/itens')) {
                        try {
                            window._startRadar(url);
                            response.clone().text().then(t => {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept_gov', url: url, data: t }));
                                }
                            }).catch(e => {});
                        } catch(e) {}
                    }
                    
                    // SNIFFER PROPOSED: Interceptador de PREGOES / LISTA DE PARTICIPACOES
                    if (url.includes('/comprasnet-fase-externa/') && !url.includes('/itens') && (url.includes('fornecedor/participacoes') || url.includes('/v1/compras'))) {
                        try {
                            response.clone().text().then(t => {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'pregoes_intercept_gov', url: url, data: t }));
                                }
                            }).catch(e => {});
                        } catch(e) {}
                    }
                    
                    // SNIFFER: Captura de Mensagens e Chat do Compras.gov
                    try {
                        if (url.includes('/mensagem') || url.includes('/mensagens') || url.includes('/chat') || url.includes('mensagens')) {
                            window._startRadar(url);
                            window._startGlobalRadar(); // Ativa o global assim que detecta qualquer atividade de mensagem
                            response.clone().text().then(t => {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'chat_intercept_gov', url: url, data: t }));
                                }
                            }).catch(e => {});
                        }
                    } catch(e) {}
                    
                    // SNIFFER: Captura de Envios (POST/PUT) para mapear o Míssil de Lances
                    try {
                        let methodStr = args[1] && args[1].method ? args[1].method.toUpperCase() : 'GET';
                        if ((methodStr === 'POST' || methodStr === 'PUT') && !url.includes('google-analytics')) {
                            let payload = args[1].body;
                            if (typeof payload === 'string' && payload.length > 0) {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'post_spy', url: url, method: methodStr, body: payload }));
                                }
                            }
                        }
                    } catch(e) {}
                    
                    return response;
                };

                const originalOpen = XMLHttpRequest.prototype.open;
                const originalSend = XMLHttpRequest.prototype.send;
                
                XMLHttpRequest.prototype.open = function(method, url, async, user, password) {
                    this._url = url;
                    this._netMethod = method;
                    return originalOpen.apply(this, arguments);
                };
                
                XMLHttpRequest.prototype.send = function(body) {
                    this.addEventListener('load', function() {
                        if (this._url && this._url.includes('manager-api.licitardigital.com.br/auction-notice-lot/listLotsbyAuctionId')) {
                            try {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept', url: this._url, data: this.responseText }));
                                }
                            } catch(e) {}
                        }
                        
                        // SNIFFER: Interceptador Oficial de Lotes do Compras.gov via XHR
                        if (this._url && this._url.includes('/comprasnet-fase-externa/') && this._url.includes('/itens')) {
                            try {
                                window._startRadar(this._url);
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept_gov', url: this._url, data: this.responseText }));
                                }
                            } catch(e) {}
                        }
                        
                        // SNIFFER: Captura de Mensagens e Chat via XHR
                        if (this._url && (this._url.includes('/mensagem') || this._url.includes('/mensagens') || this._url.includes('/chat') || this._url.includes('mensagens'))) {
                            try {
                                window._startRadar(this._url);
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'chat_intercept_gov', url: this._url, data: this.responseText }));
                                }
                            } catch(e) {}
                        }
                    });
                    
                    // SNIFFER: Captura de Envios (POST/PUT) XHR
                    try {
                        if (this._url && !this._url.includes('google-analytics')) {
                            let methodStr = this._netMethod ? this._netMethod.toUpperCase() : 'GET';
                            if (methodStr === 'POST' || methodStr === 'PUT') {
                                if (body && typeof body === 'string' && body.length > 0) {
                                    if (window.chrome && window.chrome.webview) {
                                        window.chrome.webview.postMessage(JSON.stringify({ type: 'post_spy', url: this._url, method: methodStr, body: body }));
                                    }
                                }
                            }
                        }
                    } catch(e) {}
                    
                    return originalSend.apply(this, arguments);
                };
            })();
        ";
        
        await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(scriptSpyApi);
    }

    private void buttonSaasLogin_Click(object sender, EventArgs e)
    {
        string email = textBoxSaasEmail.Text.Trim();
        string senha = textBoxSaasSenha.Text.Trim();

        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(senha))
        {
            MessageBox.Show("Informe o e-mail e a senha da sua conta Licitacheck.", "Campos obrigatórios", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        buttonSaasLogin.Enabled = false;
        buttonSaasLogin.Text = "Verificando...";

        _ = Task.Run(async () =>
        {
            string errorMsg = null;
            string tier     = null;

            try
            {
                var baseUrl = LoadSaaSBaseUrl();
                using var http = new System.Net.Http.HttpClient { Timeout = TimeSpan.FromSeconds(15) };

                var payload = System.Text.Json.JsonSerializer.Serialize(new { email, password = senha });
                var content = new System.Net.Http.StringContent(payload, System.Text.Encoding.UTF8, "application/json");
                var response = await http.PostAsync($"{baseUrl.TrimEnd('/')}/api/auth/validate-desktop", content);
                var body     = await response.Content.ReadAsStringAsync();

                if (response.IsSuccessStatusCode)
                {
                    var root      = System.Text.Json.Nodes.JsonNode.Parse(body);
                    var planKey   = root?["planKey"]?.GetValue<string>() ?? "FREE_TRIAL";
                    tier = planKey is "PRO" or "ENTERPRISE" ? "Avancado" : "Basico";
                }
                else
                {
                    var root = System.Text.Json.Nodes.JsonNode.Parse(body);
                    errorMsg = root?["error"]?.GetValue<string>()
                               ?? "Credenciais incorretas ou conta inativa.";
                }
            }
            catch (Exception ex)
            {
                errorMsg = $"Falha de comunicação com o servidor: {ex.Message}";
            }

            Invoke(new Action(() =>
            {
                buttonSaasLogin.Enabled = true;
                buttonSaasLogin.Text = "Entrar";

                if (errorMsg != null)
                {
                    MessageBox.Show(errorMsg, "Erro de Autenticação", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                _userTier = tier;
                MessageBox.Show("Autenticação aceita! Bem-vindo.", "Sucesso", MessageBoxButtons.OK, MessageBoxIcon.Information);
                panelLicitacheckLock.Visible = false;
                LoadEmpresasIntoGrid();
                TryAutoBootstrapPortalLogin();
            }));
        });
    }

    private static string LoadSaaSBaseUrl()
    {
        try
        {
            var candidates = new[]
            {
                Path.Combine(AppContext.BaseDirectory, "appsettings.json"),
                Path.Combine(Directory.GetCurrentDirectory(), "appsettings.json")
            };
            foreach (var path in candidates)
            {
                if (!File.Exists(path)) continue;
                var root = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(path));
                var url  = root?["SaaS"]?["ApiBaseUrl"]?.GetValue<string>()?.Trim();
                if (!string.IsNullOrWhiteSpace(url)) return url;
            }
        }
        catch { }
        return "https://licitacheck.com.br";
    }


    private void LoadEmpresasIntoGrid()
    {
        comboBoxPortalToolbar.Items.Clear();
        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT id, cnpj, razao_social, portal FROM tbl_empresas";
            using (var reader = cmd.ExecuteReader())
            {
                while (reader.Read())
                {
                    string cnpj = reader.GetString(1).Replace(",", ".");
                    string portal = reader.GetString(3);
                    comboBoxPortalToolbar.Items.Add($"{cnpj} - {portal}");
                }
            }
        }
    }

    private void TryAutoBootstrapPortalLogin()
    {
        for (int i = 0; i < comboBoxPortalToolbar.Items.Count; i++)
        {
            string itemTexto = comboBoxPortalToolbar.Items[i]?.ToString() ?? "";
            if (itemTexto.EndsWith("COMPRAS.GOV.BR", StringComparison.OrdinalIgnoreCase))
            {
                comboBoxPortalToolbar.SelectedIndex = i;
                buttonLigarPortal_Click(buttonLigarPortal, EventArgs.Empty);
                return;
            }
        }
    }

    private void menuSuporte_Click(object sender, EventArgs e)
    {
        using (var prompt = new Form())
        {
            prompt.Width = 300;
            prompt.Height = 150;
            prompt.StartPosition = FormStartPosition.CenterParent;
            prompt.Text = "Acesso de Suporte (Debug)";

            var lbl = new Label { Left = 20, Top = 20, Text = "Senha de Suporte:" };
            var txtPass = new TextBox { Left = 130, Top = 18, Width = 140, PasswordChar = '*' };
            var btnOk = new Button { Text = "Acessar Navegador Visível", Left = 80, Top = 60, Width = 160 };

            btnOk.Click += (s, ev) => { prompt.DialogResult = DialogResult.OK; };
            prompt.Controls.Add(lbl);
            prompt.Controls.Add(txtPass);
            prompt.Controls.Add(btnOk);

            if (prompt.ShowDialog() == DialogResult.OK && txtPass.Text == "admin")
            {
                webView.Visible = true;
                webView.Size = new Size(1150, 650);
                webView.BringToFront();
                MessageBox.Show("Modo de suporte ativado. O navegador interno agora está visível.", "Modo Stealth Desativado", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            else if (prompt.DialogResult == DialogResult.OK)
            {
                 MessageBox.Show("Senha incorreta.", "Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }

    private void menuEmpresas_Click(object sender, EventArgs e)
    {
        var formEx = new FormEmpresas(_dbPath, _userTier);
        formEx.ShowDialog();
        
        // Assim que o modal fechar, atualizamos o comboBox da tela raiz!
        LoadEmpresasIntoGrid();
    }

    private void buttonLigarPortal_Click(object sender, EventArgs e)
    {
        if(comboBoxPortalToolbar.SelectedIndex == -1) {
            MessageBox.Show("Selecione uma Empresa salva na aba superior primeiro!"); return;
        }

        string selectedStr = comboBoxPortalToolbar.SelectedItem.ToString();
        int separatorIdx = selectedStr.LastIndexOf(" - ");
        string cnpjSelecionado = selectedStr.Substring(0, separatorIdx).Trim();
        string portalSelecionado = selectedStr.Substring(separatorIdx + 3).Trim();

        string senhaGuardada = "";
        string portal = "";
        string userString = cnpjSelecionado;
        string razaoSocial = "";

        // Busca no banco local
        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            // Garante pegar a credencial EXATA daquele CNPJ naquele PORTAL
            cmd.CommandText = "SELECT portal, senha, usuario, razao_social FROM tbl_empresas WHERE REPLACE(cnpj, ',', '.') = $cnpj AND portal = $portal";
            cmd.Parameters.AddWithValue("$cnpj", cnpjSelecionado);
            cmd.Parameters.AddWithValue("$portal", portalSelecionado);
            using (var r = cmd.ExecuteReader())
            {
                if(r.Read())
                {
                    portal = r.GetString(0);
                    senhaGuardada = r.GetString(1);
                    string usuarioSalvo = r.IsDBNull(2) ? "" : r.GetString(2);
                    razaoSocial = r.GetString(3);
                    
                    // Se o usuário não preencheu o campo login (CPF), usamos o próprio CNPJ como fallback
                    userString = String.IsNullOrEmpty(usuarioSalvo) ? cnpjSelecionado : usuarioSalvo;
                }
            }
        }

        if(portal == "LICITAR DIGITAL") {
            // Mandamos o navegador injetar com o Usuario correto pra trocar empresa e capturar API
            IniciarMotorLicitarDigital(userString, senhaGuardada, cnpjSelecionado, razaoSocial);
        }
        else if(portal == "COMPRAS.GOV.BR") {
            // Navega para o painel legado PWA do Serpro e aciona o robô Gov.br
            IniciarMotorComprasGov(userString, senhaGuardada, cnpjSelecionado, razaoSocial);
        }
        else {
             MessageBox.Show("Módulo não implementado pra este portal.", "Alerta");
        }
    }

    private void IniciarMotorComprasGov(string user, string pass, string cnpj, string razao)
    {
        buttonLigarPortal.Enabled = false;
        buttonLigarPortal.Text = "Autenticando Gov.br...";
        
        // Passa pros globais para o injetor capturar
        _savedRobotUser = user;
        _savedRobotPass = pass;
        _savedEmpresaCnpj = cnpj;
        _savedEmpresaRazao = razao;
        _cnpjSelecionado = cnpj; // Sincroniza para o Radar

        if(webView.CoreWebView2 != null)
             webView.CoreWebView2.Navigate("https://www.comprasnet.gov.br/seguro/loginPortalFornecedor.asp");
    }

    private void IniciarMotorLicitarDigital(string user, string pass, string cnpj, string razao)
    {
        buttonLigarPortal.Enabled = false;
        buttonLigarPortal.Text = "Acessando Licitar Digital...";
        
        // Passa pros globais ou injeta
        _savedRobotUser = user;
        _savedRobotPass = pass;
        _savedEmpresaCnpj = cnpj;
        _savedEmpresaRazao = razao;
        _cnpjSelecionado = cnpj; // Sincroniza para o Radar

        if(webView.CoreWebView2 != null)
             webView.CoreWebView2.Navigate("https://app.licitardigital.com.br/login/");
    }

    private void btnTestRadar_Click(object sender, EventArgs e)
    {
        // Simulador de Mensagem Fake para Teste do Radar
        if (string.IsNullOrEmpty(_savedEmpresaCnpj)) {
             MessageBox.Show("Selecione uma empresa na barra superior antes de testar!"); return;
        }

        string fakeAuctionId = "99999/2026";
        string msgText = $"🚨 CONVOCAÇÃO URGENTE: Empresa {_savedEmpresaRazao} (CNPJ {_savedEmpresaCnpj}), favor apresentar proposta em 20 minutos sob pena de desclassificação.";
        
        var fakeData = new JsonArray {
            new JsonObject {
                ["texto"] = msgText,
                ["dataHora"] = DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss"),
                ["identificadorRemetente"] = "Pregoeiro (SIMULADO)",
                ["identificadorCompra"] = fakeAuctionId
            }
        };

        var fakeMessage = new JsonObject {
            ["type"] = "global_notification_intercept",
            ["url"] = "https://mock-test-url",
            ["data"] = fakeData.ToJsonString()
        };

        // Injeta o JSON falso diretamente no processador do Radar
        ProcessarMensagem(fakeMessage.ToJsonString());
    }

    private async void btnSyncHistory_Click(object sender, EventArgs e)
    {
        if (webView.CoreWebView2 == null) return;
        btnSyncHistory.Text = "Sincronizando...";
        btnSyncHistory.Enabled = false;
        
        // Chama a função JS para coletar as últimas 100 notificações do portal
        await webView.CoreWebView2.ExecuteScriptAsync("window._triggerRadarFetch(100);");
        
        await Task.Delay(2000);
        btnSyncHistory.Text = "🔄 Sincronizar Histórico";
        btnSyncHistory.Enabled = true;

        MessageBox.Show("Busca de histórico concluída! O Radar vasculhou as últimas 100 notificações do Compras.gov em busca do seu CNPJ.", "Sincronização", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    private string _savedRobotUser = "";
    private string _savedRobotPass = "";
    private string _savedEmpresaCnpj = "";
    private string _savedEmpresaRazao = "";

    private async void CoreWebView2_NavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        string url = webView.CoreWebView2.Source;

        // DEBUG VISUAL PARA O USUÁRIO SABER ONDE O ROBÔ ESTÁ
        Invoke(new Action(() => {
             tabPageMenuPrata.Text = "Robô: " + (url != null && url.Length > 40 ? url.Substring(0, 40) + "..." : url);
        }));

        if(url != null && url.Contains("intro.htm"))
        {
             Invoke(new Action(() => {
                 buttonLigarPortal.Text = "Logado! Acessando Portal Moderno...";
                 buttonLigarPortal.BackColor = Color.LightGreen;
             }));

if (!_hasJumpedToModernComprasProvider) {
                 _hasJumpedToModernComprasProvider = true;
                 _ = Task.Run(async () => {
                      // 3s leeway: Wait for session cookies to settle in the legacy portal
                      await Task.Delay(3000); 
                      Invoke(new Action(async () => {
                          try {
                               // CRITICAL: Use JS-based redirect so the request carries the correct
                               // Referer and session context from within comprasnet.gov.br.
                               // C# Navigate() loses the Referer header, causing cnetmobile to block.
                               string bridgeUrl = "https://www.comprasnet.gov.br/seguro/loginPortal.asp?url=https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras?compra=";
                               LogRobo($"[NAV] Handshake: Disparando ponte via JavaScript (com Referer)...");
                               await webView.CoreWebView2.ExecuteScriptAsync($"top.location.href = '{bridgeUrl}';");
                          } catch(Exception ex) {
                               LogRobo($"[NAV] Falha na Ponte JS: {ex.Message}");
                          }
                      }));
                 });
             }
        }

        // Se logou com sucesso no OAuth e caiu no index_govbr, só altera a UI
        if(url != null && url.Contains("index_govbr.asp"))
        {
             Invoke(new Action(() => {
                 buttonLigarPortal.Text = "Confirmando Acesso...";
                 buttonLigarPortal.BackColor = Color.Yellow;
             }));
        }

        // Log de Navegação para Auditoria
        try { File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] NAV -> {url}\n"); } catch {}

        // MOTOR DE LOGIN GOV.BR - Dispara quando o WebView navega para a página de CPF
        // O campo accountId está no documento principal de sso.acesso.gov.br, não em iframe
        if (url != null && url.Contains("sso.acesso.gov.br") && !string.IsNullOrEmpty(_savedRobotUser))
        {
            // Aguarda o DOM carregar e injeta o motor de digitação
            await Task.Delay(1500);
            await webView.CoreWebView2.ExecuteScriptAsync($@"
                (async function() {{
                    console.log('[ROBO] Página Gov.br detectada. Iniciando motor...');
                    
                    const digitarHumano = async (el, texto) => {{
                        el.focus();
                        el.value = '';
                        el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                        for (let i = 0; i < texto.length; i++) {{
                            let ch = texto[i];
                            el.dispatchEvent(new KeyboardEvent('keydown', {{ key: ch, bubbles: true }}));
                            el.value += ch;
                            el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                            el.dispatchEvent(new KeyboardEvent('keyup', {{ key: ch, bubbles: true }}));
                            await new Promise(r => setTimeout(r, 30 + Math.random() * 40));
                        }}
                        el.dispatchEvent(new Event('change', {{ bubbles: true }}));
                    }};

                    // Monitor do hCaptcha - verifica DOM principal E iframes
                    let captchaMonitorNew = setInterval(() => {{
                        if (window._captchaTriggered) return;
                        
                        // Tenta no DOM principal primeiro
                        let taskGrid = document.querySelector('.task-grid');
                        let promptText = document.querySelector('.prompt-text');
                        
                        // Se não achou, procura nos iframes
                        if (!taskGrid || !promptText) {{
                            for (let f of document.querySelectorAll('iframe')) {{
                                try {{
                                    let fd = f.contentDocument || f.contentWindow.document;
                                    if (!taskGrid) taskGrid = fd.querySelector('.task-grid');
                                    if (!promptText) promptText = fd.querySelector('.prompt-text');
                                }} catch(e) {{ /* iframe cross-origin - ignorar */ }}
                            }}
                        }}
                        
                        if (taskGrid && promptText && !window._captchaTriggered) {{
                            window._captchaTriggered = true;
                            clearInterval(captchaMonitorNew);
                            
                            let instrucao = promptText.innerText.trim();
                            
                            // Extrai as URLs das 9 imagens da grade
                            let urls = [];
                            let rootDoc = taskGrid.ownerDocument;
                            let tasks = rootDoc.querySelectorAll('.task');
                            tasks.forEach(task => {{
                                let imgEl = task.querySelector('.image');
                                if (imgEl) {{
                                    let bg = imgEl.style.background || imgEl.style.backgroundImage || '';
                                    let s = bg.indexOf('https://');
                                    if (s < 0) s = bg.indexOf('http://');
                                    let urlStr = '';
                                    if (s >= 0) {{
                                        let e = bg.length;
                                        let dq = bg.indexOf(String.fromCharCode(34), s);
                                        let sq = bg.indexOf(String.fromCharCode(39), s);
                                        let pa = bg.indexOf(')', s);
                                        if (dq > 0 && dq < e) e = dq;
                                        if (sq > 0 && sq < e) e = sq;
                                        if (pa > 0 && pa < e) e = pa;
                                        urlStr = bg.substring(s, e);
                                    }}
                                    urls.push(urlStr);
                                }} else {{
                                    urls.push('');
                                }}
                            }});
                            
                            window.chrome.webview.postMessage(JSON.stringify({{
                                type: 'captcha_ready_dom',
                                instrucao: instrucao,
                                urls: urls
                            }}));
                        }}
                    }}, 400);

                    // Tenta encontrar os campos por até 20 segundos
                    let tentativas = 0;
                    let intervalo = setInterval(async () => {{
                        tentativas++;
                        if (tentativas > 40) {{ clearInterval(intervalo); return; }}

                        let cpfInput = document.getElementById('accountId');
                        let btnAvancar = document.getElementById('enter-account-id');
                        let pwInput = document.getElementById('password');
                        let btnEntrar = document.getElementById('submit-button');

                        if (cpfInput && !window._cpfPreenchido && !pwInput) {{
                            window._cpfPreenchido = true;
                            await digitarHumano(cpfInput, '{_savedRobotUser}');
                            await new Promise(r => setTimeout(r, 800));
                            if (btnAvancar) btnAvancar.click();
                            
                            // Fallback: tenta ler instrução real antes de submeter
                            setTimeout(() => {{
                                let instrucaoReal = '';
                                try {{
                                    instrucaoReal = document.querySelector('.prompt-text')?.innerText?.trim() || '';
                                    if (!instrucaoReal) {{
                                        for (let f of document.querySelectorAll('iframe')) {{
                                            try {{
                                                instrucaoReal = (f.contentDocument || f.contentWindow.document).querySelector('.prompt-text')?.innerText?.trim() || '';
                                                if (instrucaoReal) break;
                                            }} catch(e) {{}}
                                        }}
                                    }}
                                }} catch(e) {{}}
                                window.chrome.webview.postMessage(JSON.stringify({{ 
                                    type: 'cpf_submitted',
                                }}));
                            }}, 1500);
                        }}

                        if (pwInput && !window._senhaPreenchida) {{
                            window._senhaPreenchida = true;
                            // Não limpa o intervalo caso haja redirecionamentos estranhos, apenas marca a flag
                            await digitarHumano(pwInput, '{_savedRobotPass}');
                            await new Promise(r => setTimeout(r, 800));
                            if (btnEntrar) btnEntrar.click();
                        }}
                        
                        if (window._senhaPreenchida && window._cpfPreenchido) {{
                             clearInterval(intervalo);
                        }}
                    }}, 500);
                }})();
            ");
        }


        // Injeta o ESPIÃO VISUAL GLOBAL que mapeia OS CLIQUES em qualquer página (Diagnóstico)
        if (url != null)
        {
             string spyGlobal = $@"
                (function() {{
                    if (!window._spyInjectedGlobal) {{
                        window._spyInjectedGlobal = true;
                        console.log('🤖 Espião Global Licitacheck Ativado na URL: ' + window.location.href);

                        document.addEventListener('click', function(e) {{
                            try {{
                                let elem = e.target;
                                let info = {{
                                    type: 'click_spy',
                                    tag: elem.tagName,
                                    text: elem.innerText ? elem.innerText.substring(0, 50).trim() : '',
                                    id: elem.id || '',
                                    className: elem.className || '',
                                    url: window.location.href
                                }};
                                window.chrome.webview.postMessage(JSON.stringify(info));
                            }} catch(err) {{}}
                        }}, true);
                    }}
                }})();
             ";
             await webView.CoreWebView2.ExecuteScriptAsync(spyGlobal);
        }

        // Mapeamento específico do Compras.gov (Empresa, Itens, etc)
        if (url != null && (url.Contains("comprasnet.gov.br") || url.Contains("compras.gov.br") || url.Contains("estaleiro.serpro.gov.br")))
        {
             string spyComprasGov = $@"
                (function() {{
                    if (!window._apiInjectedComprasGov) {{
                        window._apiInjectedComprasGov = true;

                        // ESPIAO DE CLIQUES NA TELA
                        document.addEventListener('click', function(e) {{
                            try {{
                                let elem = e.target;
                                let info = {{
                                    type: 'click_spy',
                                    tag: elem.tagName,
                                    text: elem.innerText ? elem.innerText.substring(0, 50).trim() : '',
                                    id: elem.id || '',
                                    className: elem.className || '',
                                    url: window.location.href
                                }};
                                window.chrome.webview.postMessage(JSON.stringify(info));
                            }} catch(err) {{}}
                        }}, true);
                    }}

                    // Motor Híbrido Pula-Catraca (Seleção de Empresa)
                    if(window.cgBypassInterval) clearInterval(window.cgBypassInterval);
                    window.cgBypassInterval = setInterval(() => {{
                        
                        // 1. Verificar Tela Inicial (Entrar com Gov.br) - BUSCA CASE-INSENSITIVE
                        let buttons = Array.from(document.querySelectorAll('button'));
                        let btnGovBr = buttons.find(b => b.innerText && b.innerText.toUpperCase().includes('GOV.BR'));
                        console.log('Busca por Botao GovBr:', btnGovBr ? 'ACHOU' : 'NAO ACHOU');
                        if (btnGovBr) {{ btnGovBr.click(); return; }}

                        // 2. Tela de Seleção do CNPJ após Login
                        let targetCnpj = '{_savedEmpresaCnpj}';
                        let rawCnpjText = targetCnpj.replace(/[^\d]/g, ''); // Apenas números para facilitar o match caso a mascara quebre

                        let labels = Array.from(document.querySelectorAll('label, div, span, p'));
                        for (let label of labels) {{
                            // Checamos se o texto visível desse nó possui o nosso CNPJ alvo
                            if (label.innerText && (label.innerText.includes(targetCnpj) || label.innerText.replace(/[^\d]/g, '').includes(rawCnpjText))) {{
                                
                                // Ache o Radio correspondente e clique na Label e no Radio!
                                let radio = label.parentElement.querySelector('input[type=""radio""]');
                                if (!radio) radio = label.querySelector('input[type=""radio""]');
                                
                                if (radio && !radio.checked) {{
                                    radio.click(); // Marca a bolinha
                                    
                                    // Depois de marcar a bolinha, Acha o botão ""Confirmar""
                                    setTimeout(() => {{
                                        let btns = Array.from(document.querySelectorAll('button'));
                                        let btnConfirmar = btns.find(b => b.innerText && b.innerText.toUpperCase().includes('CONFIRMAR'));
                                        if (btnConfirmar) {{
                                            btnConfirmar.click();
                                            clearInterval(window.cgBypassInterval); // Para o scanner após entrar!
                                        }}
                                    }}, 800);
                                    return; // Executou a injeção com sucesso no clico atual
                                }}
                            }}
                        }}
                    }}, 2000);
                }})();
             ";
             await webView.CoreWebView2.ExecuteScriptAsync(spyComprasGov);
        }

        if (url != null && url.Contains("minhaconta.licitardigital.com.br") && _savedRobotUser != "")
        {
            // Auto-Preenchimento dinâmico de qualquer form de login nativo no novo portal app.licitardigital.com.br
            string loginScript = $@"
                if(window.roboLoginInterval) clearInterval(window.roboLoginInterval);
                window.roboLoginInterval = setInterval(() => {{
                    // O React/Angular pode demorar a montar os inputs
                    let inputs = document.querySelectorAll('input');
                    let userField = null;
                    let passField = null;
                    // Varre os inputs para achar os campos principais e VISÍVEIS
                    inputs.forEach(input => {{
                        // Ignora inputs invisíveis ou desabilitados
                        if (input.disabled || input.offsetWidth === 0 || input.offsetHeight === 0) return;
                        
                        let t = input.type.toLowerCase();
                        let n = (input.name || '').toLowerCase();
                        let id = (input.id || '').toLowerCase();
                        let p = (input.placeholder || '').toLowerCase();
                        
                        if ((t === 'text' || t === 'email' || t === 'number') && userField === null) {{
                            if (n.includes('login') || n.includes('email') || n.includes('cpf') || n.includes('cnpj') || n.includes('user') || id.includes('login') || p.includes('cpf') || p.includes('cnpj') || p.includes('usu')) {{
                                userField = input;
                            }}
                        }}
                        
                        if (t === 'password' && passField === null) {{
                            passField = input;
                        }}
                    }});
                    
                    if (!userField && inputs.length >= 2) {{
                        let possibleUsers = Array.from(inputs).filter(i => i.type !== 'password' && i.type !== 'hidden' && i.type !== 'submit' && i.type !== 'button' && !i.disabled && i.offsetWidth > 0);
                        if (possibleUsers.length > 0) userField = possibleUsers[0];
                    }}

                    // Força o preenchimento burlando a máscara do React
                    const typeVal = (el, val) => {{
                        el.focus();
                        let nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, ""value"").set;
                        if (nativeInputValueSetter) {{ nativeInputValueSetter.call(el, val); }}
                        else {{ el.value = val; }}
                        el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                        el.dispatchEvent(new Event('change', {{ bubbles: true }}));
                    }};
                    
                    const clickSubmit = () => {{
                        let tries = 0;
                        let btnFn = setInterval(() => {{
                            tries++;
                            let btns = document.querySelectorAll('button, a.login100-form-btn, input[type=""submit""]');
                            for (let b of btns) {{
                                let txt = (b.innerText || b.textContent || b.value || '').toLowerCase().trim();
                                let cid = (b.id || '').toLowerCase();
                                let cls = (typeof b.className === 'string' ? b.className : '').toLowerCase();
                                if (txt.includes('entrar') || txt.includes('login') || txt.includes('avançar') || txt.includes('acessar') || b.type === 'submit' || cid.includes('login') || cls.includes('login100-form-btn')) {{
                                    if (!b.disabled) {{ b.click(); }}
                                }}
                            }}
                            if (tries >= 4) clearInterval(btnFn);
                        }}, 500);
                    }};

                    let acted = false;

                    // Avalia e digita Usuário se for a tela dele
                    if (userField && userField.value.replace(/\D/g, '') !== '{_savedRobotUser}'.replace(/\D/g, '') && userField.value !== '{_savedRobotUser}') {{
                        typeVal(userField, '{_savedRobotUser}');
                        clickSubmit();
                        acted = true;
                    }}

                    // Avalia e digita Senha se for a tela dela
                    if (passField && passField.value !== '{_savedRobotPass}') {{
                        typeVal(passField, '{_savedRobotPass}');
                        clickSubmit();
                        acted = true;
                    }}
                    
                    // Se bateu na página final logada fecha o loop
                    if (window.location.href.includes('app.licitardigital.com.br/painel')) {{
                        clearInterval(window.roboLoginInterval);
                    }}
                }}, 1000);
            ";
            await webView.CoreWebView2.ExecuteScriptAsync(loginScript);
        }

        if (url != null && url.Contains("licitardigital.com.br") && !url.Contains("minhaconta") && _savedRobotUser != "")
        {
            string switchScript = $@"
                if(window.roboCompanyInterval) clearInterval(window.roboCompanyInterval);
                window.roboCompanyInterval = setInterval(() => {{
                    
                    let targetName = '{_savedEmpresaRazao}';
                    let targetWord = targetName.split(' ')[0].toUpperCase(); 
                    let targetCnpj = '{_savedEmpresaCnpj}';
                    let rawCnpj = targetCnpj.replace(/[^\d]/g, '');

                    // Se não tiver menu principal, não está logado ainda
                    let hasHeader = document.querySelector('header, .MuiAppBar-root') != null;
                    if (!hasHeader) return; 

                    let allTexts = Array.from(document.querySelectorAll('span, p, h1, div, li')).filter(n => n.offsetWidth > 0 && n.innerText);
                    let correctNodes = allTexts.filter(n => {{
                        let up = n.innerText.toUpperCase();
                        let raw = up.replace(/[^\d]/g, '');
                        return n.children.length < 3 && (up.includes(targetWord) || (rawCnpj.length >= 14 && raw.includes(rawCnpj)));
                    }});

                    let visibleCorrectNodes = correctNodes.filter(n => n.offsetWidth > 0);
                    
                    if (visibleCorrectNodes.length === 0) {{
                        // Empresa Errada. Abre o menu principal dropdown!
                        let headerSpans = Array.from(document.querySelectorAll('header span, .MuiAppBar-root span, .MuiToolbar-root span')).filter(s => s.innerText && s.innerText.length > 8);
                        if (headerSpans.length > 0) {{
                            headerSpans[0].click(); 
                        }} else {{
                            // Fallback para clicar no CNPJ genérico no cabeçalho
                            let cnpjSpans = Array.from(document.querySelectorAll('span')).filter(s => s.innerText && s.innerText.includes('CNPJ'));
                            if (cnpjSpans.length > 0) cnpjSpans[0].click();
                        }}
                    }} else {{
                        // Empresa na tela! Pode ser um item do Dropdown aberto ou já ativada no Header.
                        let dropdownItems = visibleCorrectNodes.filter(n => n.tagName === 'LI' || n.tagName === 'P' || (typeof n.className === 'string' && n.className.includes('MenuItem')));
                        
                        if (dropdownItems.length > 0) {{
                            // Está no dropdown aberto, vamos clicar para efetivar a troca!
                            dropdownItems[dropdownItems.length - 1].click();
                        }} else {{
                            // Já está logada no cabeçalho. Vamos direto buscar o botão de PROPOSTAS!
                            let propostasBtn = Array.from(document.querySelectorAll('span, button, a, div, p, li')).find(node => node.innerText && node.offsetWidth > 0 && (node.innerText.trim().toUpperCase() === 'PROPOSTAS' || node.innerText.trim().toUpperCase() === 'SUAS PROPOSTAS' || node.innerText.trim().toUpperCase() === 'MINHAS PROPOSTAS'));
                            if (propostasBtn && !window._clickedPropostas) {{
                                window._clickedPropostas = true;
                                propostasBtn.click();
                                clearInterval(window.roboCompanyInterval); // Orquestra finalizada
                            }}
                        }}
                    }}
                }}, 2000);
            ";
            await webView.CoreWebView2.ExecuteScriptAsync(switchScript);
        }
    }

    private void CoreWebView2_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        ProcessarMensagem(e.WebMessageAsJson);
    }

    private void ProcessarMensagem(string jsonRaw)
    {
        try {
            if (jsonRaw.StartsWith("\"")) {
                jsonRaw = System.Text.Json.JsonSerializer.Deserialize<string>(jsonRaw) ?? jsonRaw;
            }

            var root = JsonNode.Parse(jsonRaw);
            if (root == null) return;
            string tipo = root["type"]?.ToString() ?? "";
            
            if (tipo == "click_spy") {
                string tag = root["tag"]?.ToString() ?? "";
                string txt = root["text"]?.ToString() ?? "";
                string cl = root["className"]?.ToString() ?? "";
                
                string logLine = $"[{DateTime.Now:HH:mm:ss}] CLICK -> Tag:{tag} | Text:{txt} | Class:{cl}\n";
                System.IO.File.AppendAllText("cli_spy_log.txt", logLine);
            }

            if(tipo == "login_error_detected") {
                Invoke(new Action(() => {
                    MessageBox.Show("CREDENCIAIS INVÁLIDAS NO PORTAL DO GOVERNO! O Licitar Digital recusou sua senha. Por favor, vá na aba Cadastros e Edite a Senha.", "Erro Fatal Oculto", MessageBoxButtons.OK, MessageBoxIcon.Stop);
                    buttonLigarPortal.Text = "Selecionar";
                    buttonLigarPortal.Enabled = true;
                    buttonLigarPortal.BackColor = SystemColors.Control;
                }));
                return;
            }

            if (tipo == "request_credentials_and_type") {
                // O navegador achou o campo accountId e pediu os dados.
                // Vamos injetar o script de digitação com a senha/user carregados no C#
                InjectTypingScript();
            }


            if (tipo == "cpf_submitted") {
                string instrucaoRecebida = root["instrucao"]?.ToString() ?? "";
                LogRobo($"[CAPTCHA] CPF submetido! Instrução recebida: '{instrucaoRecebida}'. Timer de 8s...");
                Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: aguardando captcha..."));
                var captchaTimer = new System.Windows.Forms.Timer();
                captchaTimer.Interval = 8000;
                captchaTimer.Tick += async (s, e) => {
                    captchaTimer.Stop();
                    captchaTimer.Dispose();
                    LogRobo("[CAPTCHA] Timer disparou! Iniciando Sniper Visual...");
                    Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: resolvendo captcha..."));
                    try {
                        await ResolverHcaptchaPorVisaoAsync(0, 0, instrucaoRecebida);
                    } catch (Exception ex) {
                        LogRobo($"[CAPTCHA] ERRO no Sniper: {ex.Message}");
                    }
                };
                captchaTimer.Start();
            }




            if (tipo == "captcha_ready_dom") {
                // O JS extraiu a instrução e as URLs das 9 imagens diretamente do DOM
                string instrucao = root["instrucao"]?.ToString() ?? "Selecione as imagens solicitadas";
                var urlsNode = root["urls"]?.AsArray();
                var imageUrls = new List<string>();
                if (urlsNode != null)
                    foreach (var u in urlsNode)
                        imageUrls.Add(u?.ToString() ?? "");

                LogRobo($"[CAPTCHA-DOM] Detectado! Instrução: '{instrucao}' | {imageUrls.Count} imagens");
                Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: captcha DOM detectado!"));

                _ = ResolverHcaptchaViaDomAsync(instrucao, imageUrls);
            }

            // Fallback: handler antigo por coordenadas (caso DOM falhe)
            if (tipo == "hcaptcha_detected") {
                int x = root["x"]?.GetValue<int>() ?? 0;
                int y = root["y"]?.GetValue<int>() ?? 0;
                string instrucao = root["instrucao"]?.ToString() ?? "";
                LogRobo($"[CAPTCHA-COORD] Detectado em ({x},{y}) | Instrução: {instrucao}");
                _ = ResolverHcaptchaPorVisaoAsync(x, y, instrucao);
            }



            if (tipo == "network_spy") {
                string spyUrl = root["url"]?.ToString() ?? "";
                string spyMethod = root["method"]?.ToString() ?? "";
                string bodySize = root["bodySize"]?.ToString() ?? "0";
                string logLine = $"[{DateTime.Now:HH:mm:ss}] NET -> {spyMethod} {spyUrl} | Size:{bodySize}\n";
                try { System.IO.File.AppendAllText("cli_spy_log.txt", logLine); } catch {}
            }

            if (tipo == "lots_intercept") {
                string innerData = root["data"]?.ToString() ?? "";
                if (!string.IsNullOrEmpty(innerData)) {
                    var lotsData = JsonNode.Parse(innerData);
                    var lotsArray = lotsData?["data"]?.AsArray();
                    
                    if (lotsArray != null) {
                        Invoke(new Action(() => {
                            gridDisputas.Rows.Clear();
                            foreach (var lot in lotsArray) {
                                string item = lot["item"]?.ToString() ?? "";
                                string desc = lot["lotDescription"]?.ToString() ?? "";
                                string status = lot["status"]?.ToString() ?? "";
                                
                                // Tratamento estético pro inglês do servidor
                                if(status == "negotiation_finished") status = "Encerrado";
                                else if(status == "bidding") status = "Em Disputa";

                                // colDispItem, colDispObjeto, colDispMelhor, colDispMinha, colDispValorMinimo, colDispDescontoMin, colDispDescontoMax, colDispIntervaloMin, colDispStatus
                                gridDisputas.Rows.Add(item, desc, "R$ 0,00", "R$ 0,00", "0,00", "0,01", "0,00", "0,00", status);
                            }
                            tabControlMain.SelectedIndex = 2; // Garante que a gente veja a aba de Disputas
                        }));
                    }
                }
            }

            if (tipo == "pregoes_intercept_gov") {
                string innerData = root["data"]?.ToString() ?? "";
                string requestUrl = root["url"]?.ToString() ?? "";

                if (!string.IsNullOrEmpty(innerData)) {
                    Invoke(new Action(() => {
                        try {
                            ProcessComprasGovAuctionsPayload(requestUrl, innerData);
                        } catch(Exception) {}
                    }));
                }
            }

            if (tipo == "lots_intercept_gov") {
                string innerData = root["data"]?.ToString() ?? "";
                string requestUrl = root["url"]?.ToString() ?? "";

                if (!string.IsNullOrEmpty(innerData)) {
                    // Armazena no arquivo local apenas por segurança / log de auditoria
                    try {
                        string logData = $"\n\n================ {DateTime.Now:HH:mm:ss} - URL: {requestUrl} ================\n{innerData}";
                        System.IO.File.AppendAllText("comprasgov_lots.json", logData);
                    } catch {}

                    Invoke(new Action(() => {
                        lblRadarStatus.Text = "📡 RADAR: ATIVO (Monitorando Disputa e Chat)";
                        lblRadarStatus.ForeColor = Color.Green;
                    }));

                    try {
                        ProcessComprasGovLotPayload(requestUrl, innerData);
                        Invoke(new Action(() => {
                            if (gridDisputas.Rows.Count > 0) {
                                tabControlMain.SelectedIndex = 2;
                            }
                        }));
                    } catch(Exception) { }
                }
            }
            
            if (tipo == "interval_spy") {
                string itemHtml = root["item"]?.ToString() ?? "";
                string intervaloExtracted = root["intervalo"]?.ToString() ?? "";

                Invoke(new Action(() => UpdateIntervalFromSpy(itemHtml, intervaloExtracted)));
            }
            
            if (tipo == "post_spy") {
                string spyUrl = root["url"]?.ToString() ?? "";
                string spyMethod = root["method"]?.ToString() ?? "";
                string spyBody = root["body"]?.ToString() ?? "";
                
                string logLine = $"\n\n[{DateTime.Now:HH:mm:ss}] MÍSSIL (LANCE) CAPTURADO -> {spyMethod} {spyUrl}\nPAYLOAD: {spyBody}\n";
                try { System.IO.File.AppendAllText("compra_post_spy.txt", logLine); } catch {}
            }
            
            if (tipo == "global_notification_intercept" || tipo == "chat_intercept_gov") {
                string innerData = root["data"]?.ToString() ?? "";
                string requestUrl = root["url"]?.ToString() ?? "";
                bool isHeartbeat = root["isHeartbeat"]?.GetValue<bool>() ?? false;

                if (!string.IsNullOrEmpty(innerData)) {
                    try {
                        var jsonNode = JsonNode.Parse(innerData);
                        JsonArray itemsArray = null;

                        if (tipo == "global_notification_intercept") {
                            // FORMATO PAGINADO: { "content": [ ... ] }
                            itemsArray = jsonNode?["content"]?.AsArray() ?? jsonNode?.AsArray();
                        } else {
                            itemsArray = jsonNode?.AsArray();
                        }

                        if (itemsArray != null) {
                            Invoke(new Action(() => {
                                foreach (var msgItem in itemsArray) {
                                    string texto = msgItem["texto"]?.ToString() ?? msgItem["mensagem"]?.ToString() ?? "";
                                    string dataHora = msgItem["dataHora"]?.ToString() ?? "";
                                    string remetente = msgItem["identificadorRemetente"]?.ToString() ?? "Sistema";
                                    string auctionId = msgItem["identificadorCompra"]?.ToString() ?? "";
                                    
                                    // Se não veio auctionId no corpo (no caso do chat direto), pegamos da URL
                                    if (string.IsNullOrEmpty(auctionId)) {
                                        var match = System.Text.RegularExpressions.Regex.Match(requestUrl, @"/chat/([^/]+)/");
                                        if (match.Success) auctionId = match.Groups[1].Value;
                                    }

                                    if (string.IsNullOrEmpty(auctionId)) continue;

                                    // Busca ou cria a Compra no Radar
                                    var compra = _radarCompras.Find(c => c.AuctionId == auctionId);
                                    if (compra == null) {
                                        compra = new RadarCompra { AuctionId = auctionId, NumeroCompra = auctionId };
                                        _radarCompras.Add(compra);
                                        // Adiciona no grid da esquerda se for novo
                                        gridRadarCompras.Rows.Add(auctionId, auctionId, "Carregando...", "Novo");
                                    }

                                    // Adiciona mensagem se não for duplicada
                                    if (!compra.Mensagens.Any(m => m.Texto == texto && m.DataHora == dataHora)) {
                                        compra.Mensagens.Add(new RadarMensagem { 
                                            DataHora = dataHora, 
                                            Remetente = remetente, 
                                            Texto = texto 
                                        });

                                        // Alerta Crítico: Busca pelo CNPJ ou pelo Nome da Empresa (Resiliente a formatacao)
                                        bool citouEmpresa = false;
                                        string textUpper = texto.ToUpper();
                                        
                                        if (!string.IsNullOrEmpty(_cnpjSelecionado)) {
                                            string cleanCnpj = new string(_cnpjSelecionado.Where(char.IsDigit).ToArray());
                                            string cleanText = new string(texto.Where(char.IsDigit).ToArray());
                                            if (cleanText.Contains(cleanCnpj)) citouEmpresa = true;
                                            if (texto.Contains(_cnpjSelecionado)) citouEmpresa = true;
                                        }

                                        if (!citouEmpresa && !string.IsNullOrEmpty(_savedEmpresaRazao)) {
                                            string firstWord = _savedEmpresaRazao.Split(' ')[0].ToUpper();
                                            if (textUpper.Contains(firstWord)) citouEmpresa = true;
                                        }

                                        if (citouEmpresa) {
                                            System.Media.SystemSounds.Exclamation.Play();
                                            // TODO: Mensagem pro Zap salva no banco da empresa
                                            var row = gridRadarCompras.Rows.Cast<DataGridViewRow>()
                                                .FirstOrDefault(r => r.Cells["colRadCompId"].Value?.ToString() == auctionId);
                                            if (row != null) row.DefaultCellStyle.BackColor = Color.MistyRose;
                                        }
                                    }
                                }

                                // Se a compra selecionada for a que recebeu mensagem, atualiza o detail
                                if (_compraSelecionada != null) AtualizarGridMensagensDetail();
                                
                                _totalMensagensScanned++;
                                lblRadarStatus.Text = $"📡 RADAR GLOBAL: PULSANDO ({_totalMensagensScanned} lidas | {DateTime.Now:HH:mm:ss})";
                                lblRadarStatus.ForeColor = Color.DarkGreen;
                            }));
                        }
                    } catch { }
                }
            }
        }
        catch(Exception) { }
    }

    private void CoreWebView2_NewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        // Se for o popup chato de aviso do SICAF no Comprasnet, nós simplesmente bloqueamos (Cancelamos a abertura)
        if (e.Uri != null && e.Uri.Contains("comprasnet.gov.br") && e.Uri.Contains("popup"))
        {
            e.Handled = true;
            return;
        }

        // Para outras telas que abrem em nova janela (como editais), redirecionamos pra tela principal do robô
        e.Handled = true;
        webView.CoreWebView2.Navigate(e.Uri);
    }

    private async void InjectTypingScript()
    {
        if (string.IsNullOrEmpty(_savedRobotUser)) return;

        // Feedback visual no terminal/log
        Console.WriteLine($"[ROBOT] Injetando Script de Digitação para: {_savedRobotUser}");

        string script = $@"
            (async function() {{
                console.log('🤖 MOTOR DE DIGITAÇÃO ATIVADO PARA: {_savedRobotUser}');
                
                const isVisible = (el) => {{
                    if (!el) return false;
                    const style = window.getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden') return false;
                    const rect = el.getBoundingClientRect();
                    return (rect.width > 0 && rect.height > 0);
                }};

                const digitarHumano = async (elemento, texto) => {{
                    for (let i = 0; i < texto.length; i++) {{
                        elemento.focus();
                        let char = texto[i];
                        
                        // Eventos de teclado completos para enganar scripts de detecção
                        elemento.dispatchEvent(new KeyboardEvent('keydown', {{ key: char, bubbles: true }}));
                        elemento.value += char;
                        elemento.dispatchEvent(new Event('input', {{ bubbles: true }}));
                        elemento.dispatchEvent(new Event('change', {{ bubbles: true }}));
                        elemento.dispatchEvent(new KeyboardEvent('keyup', {{ key: char, bubbles: true }}));
                        
                        await new Promise(r => setTimeout(r, 10 + Math.random() * 30));
                    }}
                }};

                let isProcessing = false;
                let stepCpf = false;
                let stepSenha = false;

                if (window.typingInterval) clearInterval(window.typingInterval);
                window.typingInterval = setInterval(async function() {{
                    if (isProcessing) return;
                    isProcessing = true;
                    try {{
                        let inputCpf = document.getElementById('accountId') || document.getElementById('username') || document.querySelector('input[placeholder*=""CPF""]');
                        let btnAvancar = document.getElementById('enter-account-id') || document.getElementById('next-button') || Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.toUpperCase().includes('CONTINUAR'));
                        
                        let inputSenha = document.getElementById('password') || document.querySelector('input[type=""password""]');
                        let btnEntrar = document.getElementById('login') || document.getElementById('submit-button') || Array.from(document.querySelectorAll('button')).find(b => b.innerText && (b.innerText.toUpperCase().includes('ENTRAR') || b.innerText.toUpperCase().includes('LOGIN')));

                        if (!stepCpf && inputCpf && isVisible(inputCpf) && (inputCpf.value === '' || inputCpf.value.length < 11)) {{
                            stepCpf = true; 
                            inputCpf.focus();
                            inputCpf.value = '';
                            await digitarHumano(inputCpf, '{_savedRobotUser}');
                            setTimeout(() => {{ if(btnAvancar) btnAvancar.click(); }}, 600);
                        }}

                        if (!stepSenha && inputSenha && isVisible(inputSenha) && inputSenha.value === '') {{
                            stepSenha = true; 
                            inputSenha.focus();
                            await digitarHumano(inputSenha, '{_savedRobotPass}');
                            setTimeout(() => {{ if(btnEntrar) btnEntrar.click(); }}, 1000); 
                        }}
                    }} catch(e) {{}}
                    finally {{ isProcessing = false; }}
                }}, 800);
            }})();
        ";
        await webView.CoreWebView2.ExecuteScriptAsync(script);
    }

    private void LogRobo(string msg)
    {
        try { System.IO.File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] {msg}\n"); } catch {}
    }

    private async Task ResolverHcaptchaViaDomAsync(string instrucao, List<string> imageUrls)
    {
        try
        {
            LogRobo($"[DOM-SOLVER] Iniciando. Instrução: '{instrucao}' | URLs: {imageUrls.Count}");
            Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: baixando imagens..."));

            // 1. Baixa as 9 imagens e converte para base64 (para enviar ao Gemini)
            using var httpClient = new System.Net.Http.HttpClient();
            httpClient.Timeout = TimeSpan.FromSeconds(15);

            // Monta um grid visual: concatena as imagens lado a lado via HTML canvas para o Gemini ver a grade
            // Por ora, usa a primeira imagem válida + instrução para cada análise
            // Melhor: baixa todas e cria um base64 de cada uma para comparação
            
            var imageBase64List = new List<string>();
            for (int i = 0; i < Math.Min(imageUrls.Count, 9); i++)
            {
                var url = imageUrls[i];
                if (string.IsNullOrEmpty(url)) { imageBase64List.Add(""); continue; }
                try
                {
                    var bytes = await httpClient.GetByteArrayAsync(url);
                    imageBase64List.Add(Convert.ToBase64String(bytes));
                    LogRobo($"[DOM-SOLVER] Imagem {i+1} baixada ({bytes.Length} bytes)");
                }
                catch (Exception ex)
                {
                    LogRobo($"[DOM-SOLVER] Erro baixando imagem {i+1}: {ex.Message}");
                    imageBase64List.Add("");
                }
            }

            // 2. Cria um collage 3x3 via screenshot para mandar ao Gemini
            // Usa screenshot da tela completa (mais confiável que montar manualmente)
            LogRobo("[DOM-SOLVER] Capturando screenshot para análise do Gemini...");
            var captureParams = new JsonObject { ["format"] = "png", ["fromSurface"] = true };
            string devToolsResult = await webView.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", captureParams.ToJsonString());
            var resultObj = JsonNode.Parse(devToolsResult);
            string base64Screen = resultObj?["data"]?.ToString() ?? "";

            if (string.IsNullOrEmpty(base64Screen))
            {
                LogRobo("[DOM-SOLVER] Screenshot falhou! Abortando.");
                return;
            }

            LogRobo($"[DOM-SOLVER] Screenshot OK. Enviando ao Gemini com instrução: '{instrucao}'");
            Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: IA analisando captcha..."));

            // 3. Envia ao Gemini/OpenRouter com a instrução real
            var _geminiLocal = new GeminiService();
            List<int> indices = await _geminiLocal.AnalisarDesafioAsync(base64Screen, instrucao);

            if (indices == null || indices.Count == 0)
            {
                LogRobo("[DOM-SOLVER] IA não retornou índices. Captcha não resolvido.");
                Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: captcha falhou"));
                return;
            }

            LogRobo($"[DOM-SOLVER] IA selecionou imagens: [{string.Join(", ", indices)}]");
            Invoke(new Action(() => tabPageMenuPrata.Text = $"Robô: clicando {indices.Count} imagens via DOM..."));

            // 4. Clica nos elementos corretos pelo aria-label (sem coordenadas!)
            await Task.Delay(300);
            foreach (int idx in indices)
            {
                string clickScript = $@"
                    (function() {{
                        let tasks = document.querySelectorAll('.task');
                        let target = tasks[{idx - 1}];
                        if (target) {{
                            target.click();
                            return 'clicked_' + {idx};
                        }}
                        // Fallback: por aria-label
                        let byLabel = document.querySelector('[aria-label=""Imagem do desafio {idx}""]');
                        if (byLabel) {{ byLabel.click(); return 'clicked_label_{idx}'; }}
                        return 'not_found_{idx}';
                    }})()
                ";
                string clickResult = await webView.CoreWebView2.ExecuteScriptAsync(clickScript);
                LogRobo($"[DOM-SOLVER] Clique {idx}: {clickResult}");
                await Task.Delay(new Random().Next(400, 800));
            }

            // 5. Clica no botão "Avançar"
            await Task.Delay(600);
            string avancarScript = @"
                (function() {
                    // Procura o botão Avançar/Verificar
                    let btns = document.querySelectorAll('button');
                    for (let b of btns) {
                        let txt = (b.innerText || b.textContent || '').toLowerCase();
                        if (txt.includes('avan') || txt.includes('verif') || txt.includes('next')) {
                            b.click(); return 'ok_' + txt;
                        }
                    }
                    // Fallback: procura por classe
                    let btn = document.querySelector('.button-submit, [class*=verify], .submit-button');
                    if (btn) { btn.click(); return 'ok_class'; }
                    return 'not_found';
                })()
            ";
            string avancarResult = await webView.CoreWebView2.ExecuteScriptAsync(avancarScript);
            LogRobo($"[DOM-SOLVER] Botão Avançar: {avancarResult}");

            if (avancarResult.Contains("not_found"))
            {
                // Último fallback: CDP click na posição conhecida
                LogRobo("[DOM-SOLVER] Botão não encontrado via JS, usando CDP click (388, 590)");
                await SimularCliqueCDP(388, 590);
            }

            LogRobo("[DOM-SOLVER] Captcha submetido com sucesso!");
            Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: captcha enviado!"));
        }
        catch (Exception ex)
        {
            LogRobo($"[DOM-SOLVER] EXCEÇÃO: {ex.GetType().Name} - {ex.Message}");
        }
    }

    private async Task ResolverHcaptchaPorVisaoAsync(int frameX, int frameY, string instrucaoTexto = "")
    {
        for (int fase = 1; fase <= 15; fase++)
        {
            try
            {
                LogRobo($"[SNIPER] Iniciando Fase {fase}...");
            // Aguarda o captcha renderizar completamente
            await Task.Delay(1000);

            LogRobo("[SNIPER] Tirando screenshot da tela inteira...");
            // 1. Tira screenshot da tela INTEIRA
            var captureParams = new JsonObject {
                ["format"] = "png",
                ["fromSurface"] = true
            };
            string devToolsResult = await webView.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", captureParams.ToJsonString());
            var resultObj = JsonNode.Parse(devToolsResult);
            string base64Image = resultObj?["data"]?.ToString() ?? "";

            if (string.IsNullOrEmpty(base64Image)) { LogRobo("[SNIPER] Screenshot vazio! Abortando."); return; }
            LogRobo($"[SNIPER] Screenshot capturado ({base64Image.Length} chars). Buscando instrução...");

            // 2. Busca a instrução real do captcha na página
            string getInstrucaoScript = @"
                (function() {
                    try {
                        // Tenta pegar o texto do desafio diretamente 
                        let selectors = ['.prompt-text', '.challenge-prompt', '[class*=challenge] h2', '[class*=captcha] h2', '.task-image-wrapper + div h2', '#challenge-instructions'];
                        for(let s of selectors) {
                            let el = document.querySelector(s);
                            if(el && el.innerText.trim()) return el.innerText.trim();
                        }
                        // Tenta via iframes
                        for(let f of document.querySelectorAll('iframe')) {
                            try {
                                for(let s of ['.prompt-text', 'h2', '#challenge-instructions']) {
                                    let el = f.contentDocument?.querySelector(s);
                                    if(el && el.innerText.trim()) return el.innerText.trim();
                                }
                            } catch(e) {}
                        }
                    } catch(e) {}
                    return '';
                })()
            ";
            string instrucaoRaw = await webView.CoreWebView2.ExecuteScriptAsync(getInstrucaoScript);
            // Remove aspas da string JSON retornada
            string instrucao = instrucaoRaw.Trim('"').Replace("\\n", " ").Replace("\\", "");
            if (string.IsNullOrEmpty(instrucao)) instrucao = instrucaoTexto;
            // Se continuar vazia, NÃO injetamos texto genérico. O GeminiService já tem um prompt 
            // pedindo para a IA ler o texto no topo do widget caso a instrução venha vazia.

            LogRobo($"[SNIPER] Instrução a enviar: '{(string.IsNullOrEmpty(instrucao) ? "DELEGAR_LEITURA_VISUAL" : instrucao)}'. Enviando para IA...");
            Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: IA analisando captcha..."));

            // 3. Pede para o Gemini Analisar a imagem COMPLETA + instrução real
            List<int> indices = await _gemini.AnalisarDesafioAsync(base64Image, instrucao);

            if (indices == null || indices.Count == 0) {
                LogRobo("[SNIPER] IA não retornou índices. Captcha não resolvido.");
                Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: captcha falhou"));
                return;
            }

            LogRobo($"[SNIPER] IA selecionou imagens: [{string.Join(", ", indices)}]. Clicando...");
            Invoke(new Action(() => tabPageMenuPrata.Text = $"Robô: clicando {indices.Count} imagens (Fase {fase})..."));

            // 4. Calcula a posição EXATA do iframe do hCaptcha dinamicamente na tela (a cada fase, pois ele pode piscar e mover)
            int startX = 77, startY = 177, step = 116; // fallbacks
            double frameL = 0, frameT = 0, frameW = 400, frameH = 600;
            try
            {
                string getIframeRectScript = @"
                    (function() {
                        let iframes = document.querySelectorAll('iframe');
                        for(let i=0; i<iframes.length; i++) {
                            let f = iframes[i];
                            // O hCaptcha challenge geralmente tem src com 'bframe' ou título 'Main content of the hCaptcha'
                            // Pegamos o que tem largura considerável para evitar trackers ocultos
                            if((f.src && (f.src.includes('bframe') || f.src.includes('hcaptcha'))) || f.title.toLowerCase().includes('hcaptcha')) {
                                let rect = f.getBoundingClientRect();
                                if(rect.width > 200 && rect.height > 200) {
                                    return JSON.stringify({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
                                }
                            }
                        }
                        
                        // Fallback se estivermos num segundo nivel
                        let g = document.querySelector('.task-grid')?.ownerDocument?.defaultView?.frameElement;
                        if(g) {
                            let rect = g.getBoundingClientRect();
                            return JSON.stringify({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
                        }
                        return '';
                    })()
                ";
                string jsonRect = await webView.CoreWebView2.ExecuteScriptAsync(getIframeRectScript);
                jsonRect = jsonRect.Trim('"').Replace("\\", "");
                if (!string.IsNullOrEmpty(jsonRect) && jsonRect != "null")
                {
                    var rect = JsonNode.Parse(jsonRect);
                    frameL = rect?["x"]?.GetValue<double>() ?? 0;
                    frameT = rect?["y"]?.GetValue<double>() ?? 0;
                    frameW = rect?["w"]?.GetValue<double>() ?? 400;
                    frameH = rect?["h"]?.GetValue<double>() ?? 600;
                    
                    LogRobo($"[SNIPER] Fase {fase} | Iframe dinâmico: X:{frameL}, Y:{frameT}, L:{frameW}, A:{frameH}");

                    // hCaptcha layout: margem lateral de ~4% (15px), cabeçalho de ~100px, 3 colunas de 30% da largura original (116px).
                    // Para larguras adaptativas, step = iframeWidth / 3.4
                    step = (int)(frameW / 3.4);
                    startX = (int)frameL + (int)(frameW * 0.05); // margem esquerda
                    startY = (int)frameT + 105; // pula o cabeçalho azul
                }
                else
                {
                    LogRobo($"[SNIPER] Fase {fase} | JS não achou iframe do hCaptcha. Usando fallbacks...");
                    if (frameX != 0 || frameY != 0) { startX = frameX + 15; startY = frameY + 105; step = 116; }
                }
            }
            catch (Exception ex) { LogRobo($"[SNIPER] Fase {fase} | Erro extraindo Iframe rect: {ex.Message}"); }

            foreach (int index in indices)
            {
                int row = (index - 1) / 3;
                int col = (index - 1) % 3;
                int clickX = startX + (col * step) + (step / 2);
                int clickY = startY + (row * step) + (step / 2);

                Console.WriteLine($"[SNIPER] Clicando célula {index} em ({clickX},{clickY})");
                await SimularCliqueCDP(clickX, clickY);
                await Task.Delay(new Random().Next(300, 700));
            }

            // 5. Sempre clica Avançar via CDP porque o hCaptcha via JS bloqueia cross-origin e shadow DOM.
            int clickAvancarX = (int)(frameL + frameW - 70);
            int clickAvancarY = (int)(frameT + frameH - 45);

            if (clickAvancarX < 50 || clickAvancarY < 50) { 
                clickAvancarX = 388; clickAvancarY = 590; 
            } // default extremo se o rect falhou

            LogRobo($"[SNIPER] Clicando botão Avançar CDP em ({clickAvancarX},{clickAvancarY})...");
            await SimularCliqueCDP(clickAvancarX, clickAvancarY);

            LogRobo($"[SNIPER] Fase {fase} resolvida! Aguardando resultado da página...");
            
            // Aguardar a animação do Gov.br girar ou atualizar o iframe do hCaptcha
            await Task.Delay(4000); 

            // Verifica se a tela grande do captcha continua aberta na tela (fase 2)
            string checkEndScript = @"
                (function() {
                    let iframes = document.querySelectorAll('iframe');
                    for(let i=0; i<iframes.length; i++) {
                        let f = iframes[i];
                        if((f.src && (f.src.includes('bframe') || f.src.includes('hcaptcha'))) || f.title.toLowerCase().includes('hcaptcha')) {
                            let rect = f.getBoundingClientRect();
                            if(f.style.visibility !== 'hidden' && f.style.opacity !== '0' && rect.height > 200 && rect.width > 200) {
                                return 'mais_fase';
                            }
                        }
                    }
                    // Se não tem iframe grande vísivel = sucesso/fechado
                    return 'acabou';
                })()
            ";
            string endStatus = (await webView.CoreWebView2.ExecuteScriptAsync(checkEndScript))?.Replace("\"", "");
            if (endStatus == "acabou")
            {
                LogRobo("[SNIPER] Captcha finalizado com sucesso!");
                Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: captcha enviado!"));
                break; // Sai do loop de fases
            }
            else
            {
                LogRobo($"[SNIPER] Captcha exigindo mais 1 fase. Nova fase {fase + 1} em andamento...");
            }
        }
        catch (Exception ex)
        {
            LogRobo($"[SNIPER] EXCEÇÃO Fase {fase}: {ex.GetType().Name} - {ex.Message}");
            break;
        }
        } // fecha o FOR
    } // fecha o método

    private async Task SimularCliqueCDP(int x, int y)
    {
        if (webView.CoreWebView2 == null) return;
        
        // Simula MouseDown
        var mouseDownParams = new JsonObject {
            ["type"] = "mousePressed",
            ["x"] = x,
            ["y"] = y,
            ["button"] = "left",
            ["clickCount"] = 1
        };
        await webView.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", mouseDownParams.ToJsonString());

        // Pequeno delay humano
        await Task.Delay(new Random().Next(50, 150));

        // Simula MouseUp
        var mouseUpParams = new JsonObject {
            ["type"] = "mouseReleased",
            ["x"] = x,
            ["y"] = y,
            ["button"] = "left",
            ["clickCount"] = 1
        };
        await webView.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", mouseUpParams.ToJsonString());
    }
}

public class RadarCompra
{
    public string AuctionId { get; set; } = "";
    public string NumeroCompra { get; set; } = "";
    public string Orgao { get; set; } = "";
    public string Status { get; set; } = "Ativo";
    public List<RadarMensagem> Mensagens { get; set; } = new List<RadarMensagem>();
}

public class RadarMensagem
{
    public string DataHora { get; set; } = "";
    public string Remetente { get; set; } = "";
    public string Texto { get; set; } = "";
    public bool Lida { get; set; } = false;
}
