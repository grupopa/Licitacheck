using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Licitacheck_Robot;

public partial class Form1
{
    private const string DefaultSupportAdminPassword = "Licitacheck@Support2026";
    private readonly object _monitorLogLock = new();
    private string _monitorLogFilePath = string.Empty;
    private bool _supportVisualModeEnabled;
    private TabPage? _supportPreviousTab;
    private bool _supportPreviousWebViewVisible;
    private DockStyle _supportPreviousWebViewDock = DockStyle.Fill;

    private void InitializeInternalDiagnostics()
    {
        if (!string.IsNullOrWhiteSpace(_monitorLogFilePath))
        {
            return;
        }

        var logDirectory = Path.Combine(AppContext.BaseDirectory, "logs", "monitor");
        Directory.CreateDirectory(logDirectory);
        _monitorLogFilePath = Path.Combine(logDirectory, $"monitor-{DateTime.Now:yyyyMMdd}.log");

        Application.ThreadException += (_, args) =>
            LogMonitorError("UI", args.Exception, "Falha nao tratada na thread principal.");

        AppDomain.CurrentDomain.UnhandledException += (_, args) =>
        {
            if (args.ExceptionObject is Exception ex)
            {
                LogMonitorError("FATAL", ex, $"Falha nao tratada | IsTerminating={args.IsTerminating}");
            }
            else
            {
                LogMonitor("FATAL", $"Falha nao tratada sem objeto Exception | IsTerminating={args.IsTerminating}");
            }
        };

        TaskScheduler.UnobservedTaskException += (_, args) =>
        {
            LogMonitorError("TASK", args.Exception, "Task nao observada.");
            args.SetObserved();
        };

        LogMonitor("BOOT", $"Monitor inicializado | db={Path.GetFullPath(_dbPath)}");
        LogMonitor("BOOT", $"Arquivo de log interno: {_monitorLogFilePath}");
    }

    private void ShowSupportAccessGate()
    {
        if (_supportVisualModeEnabled)
        {
            ExitSupportVisualMode(notifyUser: true);
            return;
        }

        using var accessForm = new FormSupportAccess();
        var result = accessForm.ShowDialog(this);
        if (result != DialogResult.OK)
        {
            LogMonitor("SUPORTE", "Acesso de suporte cancelado pelo operador.");
            return;
        }

        if (!ValidateSupportPassword(accessForm.Password))
        {
            LogMonitor("SUPORTE", "Tentativa de acesso com senha invalida.");
            MessageBox.Show(
                "Senha de administrador invalida.",
                "Suporte",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
            return;
        }

        LogMonitor("SUPORTE", "Acesso de suporte liberado com sucesso.");
        EnterSupportVisualMode();
    }

    private void EnterSupportVisualMode()
    {
        _supportPreviousTab = tabControlMain.SelectedTab;
        _supportPreviousWebViewVisible = webView.Visible;
        _supportPreviousWebViewDock = webView.Dock;

        _supportVisualModeEnabled = true;
        UpdateSupportMenuVisualState();
        tabControlMain.SelectedTab = tabPageMenuPrata;
        webView.Visible = true;
        webView.Dock = DockStyle.Fill;
        webView.BringToFront();
        SyncSelectedPortalUi();
        QueueAutoStartForCurrentPortalSelection("modo-suporte");

        MessageBox.Show(
            "Modo suporte ativado. Para sair, clique novamente em 'Sair suporte' no menu superior.",
            "Suporte Ativado",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    internal void ExitSupportVisualMode(bool notifyUser)
    {
        if (!_supportVisualModeEnabled)
        {
            return;
        }

        _supportVisualModeEnabled = false;
        UpdateSupportMenuVisualState();

        webView.Dock = _supportPreviousWebViewDock;
        webView.Visible = _supportPreviousWebViewVisible;

        if (_supportPreviousTab != null && !_supportPreviousTab.IsDisposed)
        {
            tabControlMain.SelectedTab = _supportPreviousTab;
        }

        LogMonitor("SUPORTE", "Modo suporte visual encerrado pelo operador.");

        if (notifyUser)
        {
            MessageBox.Show(
                "Modo suporte desativado.",
                "Suporte",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information);
        }
    }

    private bool ValidateSupportPassword(string password)
    {
        var configuredPassword =
            Environment.GetEnvironmentVariable("LICITACHECK_SUPPORT_PASSWORD");

        if (string.IsNullOrWhiteSpace(configuredPassword))
        {
            configuredPassword = DefaultSupportAdminPassword;
        }

        return string.Equals(password, configuredPassword, StringComparison.Ordinal);
    }

    private void UpdateSupportMenuVisualState()
    {
        if (_menuSuporte == null)
        {
            return;
        }

        _menuSuporte.Text = _supportVisualModeEnabled ? "Sair suporte" : "Suporte tecnico";
    }

    internal string GetSupportLiveState()
    {
        var builder = new StringBuilder();
        builder.AppendLine($"Horario: {DateTime.Now:dd/MM/yyyy HH:mm:ss}");
        builder.AppendLine($"Tier SaaS: {_userTier}");
        builder.AppendLine($"Empresa selecionada: {_savedEmpresaRazao}");
        builder.AppendLine($"CNPJ em contexto: {_savedEmpresaCnpj}");
        builder.AppendLine($"Portal selecionado no combo: {comboBoxPortalToolbar.SelectedItem}");
        builder.AppendLine($"Botao portal: {buttonLigarPortal.Text} | Enabled={buttonLigarPortal.Enabled}");
        builder.AppendLine($"Bootstrap pendente: {_pendingAutoPortalBootstrap}");
        builder.AppendLine($"Bootstrap iniciado: {_autoPortalBootstrapStarted}");
        builder.AppendLine($"URL WebView: {webView.CoreWebView2?.Source ?? "(nao iniciado)"}");
        builder.AppendLine($"Mensagens lidas: {_totalMensagensScanned}");
        builder.AppendLine($"Compras no radar: {_radarCompras.Count}");
        builder.AppendLine($"Compra selecionada: {_compraSelecionada?.NumeroCompra ?? "(nenhuma)"}");
        builder.AppendLine($"Mensagens da compra selecionada: {_compraSelecionada?.Mensagens.Count ?? 0}");
        builder.AppendLine($"Status radar: {lblRadarStatus.Text}");
        builder.AppendLine($"Estado painel direito: {_ultimoEstadoOverlay}");
        builder.AppendLine($"Texto aba portais: {tabPageMenuPrata.Text}");
        builder.AppendLine($"Log interno: {_monitorLogFilePath}");
        builder.AppendLine($"Spy log: {Path.Combine(AppContext.BaseDirectory, "cli_spy_log.txt")}");
        builder.AppendLine($"Senha suporte: {GetSupportPasswordSourceDescription()}");
        return builder.ToString();
    }

    internal string GetSupportCopyPayload()
    {
        var builder = new StringBuilder();
        builder.AppendLine("=== ESTADO AO VIVO ===");
        builder.AppendLine(GetSupportLiveState());
        builder.AppendLine();
        builder.AppendLine("=== LOG INTERNO ===");
        builder.AppendLine(GetSupportMonitorLogTail());
        builder.AppendLine();
        builder.AppendLine("=== SPY LOG ===");
        builder.AppendLine(GetSupportSpyLogTail());
        return builder.ToString();
    }

    internal string GetSupportMonitorLogTail() => ReadTail(_monitorLogFilePath, 220);

    internal string GetSupportSpyLogTail()
    {
        var spyLog = Path.Combine(AppContext.BaseDirectory, "cli_spy_log.txt");
        return ReadTail(spyLog, 220);
    }

    internal string GetSupportPostLogTail()
    {
        var postSpy = Path.Combine(AppContext.BaseDirectory, "compra_post_spy.txt");
        return ReadTail(postSpy, 120);
    }

    internal string GetSupportLogDirectory() => Path.Combine(AppContext.BaseDirectory, "logs", "monitor");

    internal void OpenSupportLogDirectory()
    {
        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = GetSupportLogDirectory(),
                UseShellExecute = true
            });
            LogMonitor("SUPORTE", "Diretorio de logs aberto pela central de suporte.");
        }
        catch (Exception ex)
        {
            LogMonitorError("SUPORTE", ex, "Falha ao abrir diretorio de logs.");
        }
    }

    private string GetSupportPasswordSourceDescription()
    {
        return string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("LICITACHECK_SUPPORT_PASSWORD"))
            ? "fallback interna ativa"
            : "variavel LICITACHECK_SUPPORT_PASSWORD";
    }

    private static string ReadTail(string filePath, int maxLines)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath))
            {
                return "Arquivo ainda nao gerado.";
            }

            var queue = new Queue<string>();
            foreach (var line in File.ReadLines(filePath))
            {
                queue.Enqueue(line);
                if (queue.Count > maxLines)
                {
                    queue.Dequeue();
                }
            }

            return string.Join(Environment.NewLine, queue);
        }
        catch (Exception ex)
        {
            return $"Falha ao ler log: {ex.Message}";
        }
    }

    private void LogMonitor(string area, string message)
    {
        try
        {
            var line = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}] [{area}] {message}{Environment.NewLine}";
            lock (_monitorLogLock)
            {
                if (!string.IsNullOrWhiteSpace(_monitorLogFilePath))
                {
                    File.AppendAllText(_monitorLogFilePath, line, Encoding.UTF8);
                }
            }
        }
        catch
        {
        }
    }

    private void LogMonitorError(string area, Exception ex, string? context = null)
    {
        var builder = new StringBuilder();
        if (!string.IsNullOrWhiteSpace(context))
        {
            builder.Append(context).Append(" | ");
        }

        builder.Append(ex.GetType().Name).Append(": ").Append(ex.Message);
        if (!string.IsNullOrWhiteSpace(ex.StackTrace))
        {
            builder.AppendLine().Append(ex.StackTrace);
        }

        if (ex.InnerException != null)
        {
            builder.AppendLine().Append("INNER -> ")
                .Append(ex.InnerException.GetType().Name)
                .Append(": ")
                .Append(ex.InnerException.Message);
        }

        LogMonitor(area, builder.ToString());
    }
}
