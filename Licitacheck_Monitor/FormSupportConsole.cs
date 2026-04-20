using System;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;

namespace Licitacheck_Robot;

internal sealed class FormSupportConsole : Form
{
    private readonly Form1 _owner;
    private readonly TextBox _txtLiveState;
    private readonly TextBox _txtMonitorLog;
    private readonly TextBox _txtSpyLog;
    private readonly TextBox _txtPostLog;
    private readonly Label _lblRefresh;
    private readonly System.Windows.Forms.Timer _refreshTimer;

    public FormSupportConsole(Form1 owner)
    {
        _owner = owner;

        Text = "Central Tecnica de Suporte";
        StartPosition = FormStartPosition.CenterParent;
        WindowState = FormWindowState.Maximized;
        BackColor = Color.FromArgb(248, 250, 252);
        Font = new Font("Segoe UI", 9F);

        var topBar = new Panel
        {
            Dock = DockStyle.Top,
            Height = 48,
            BackColor = Color.FromArgb(236, 240, 245)
        };

        var btnRefresh = new Button
        {
            Text = "Atualizar agora",
            Location = new Point(12, 10),
            Size = new Size(120, 28)
        };
        btnRefresh.Click += (_, _) => RefreshData();

        var btnCopy = new Button
        {
            Text = "Copiar diagnostico",
            Location = new Point(140, 10),
            Size = new Size(132, 28)
        };
        btnCopy.Click += (_, _) => Clipboard.SetText(_owner.GetSupportCopyPayload());

        var btnOpenLogs = new Button
        {
            Text = "Abrir pasta de logs",
            Location = new Point(280, 10),
            Size = new Size(132, 28)
        };
        btnOpenLogs.Click += (_, _) => _owner.OpenSupportLogDirectory();

        var btnOpenExe = new Button
        {
            Text = "Abrir pasta do app",
            Location = new Point(420, 10),
            Size = new Size(128, 28)
        };
        btnOpenExe.Click += (_, _) =>
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = AppContext.BaseDirectory,
                UseShellExecute = true
            });
        };

        var btnExitSupport = new Button
        {
            Text = "Sair do modo suporte",
            Location = new Point(556, 10),
            Size = new Size(152, 28),
            BackColor = Color.FromArgb(224, 66, 66),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat
        };
        btnExitSupport.Click += (_, _) =>
        {
            _owner.ExitSupportVisualMode(notifyUser: false);
            Close();
        };

        _lblRefresh = new Label
        {
            AutoSize = true,
            Location = new Point(718, 16),
            ForeColor = Color.FromArgb(79, 92, 110),
            Text = "Atualizacao ao vivo: ativa"
        };

        topBar.Controls.AddRange(new Control[] { btnRefresh, btnCopy, btnOpenLogs, btnOpenExe, btnExitSupport, _lblRefresh });

        var tabs = new TabControl
        {
            Dock = DockStyle.Fill
        };

        _txtLiveState = CreateReadOnlyTextBox();
        _txtMonitorLog = CreateReadOnlyTextBox();
        _txtSpyLog = CreateReadOnlyTextBox();
        _txtPostLog = CreateReadOnlyTextBox();

        tabs.TabPages.Add(CreateTab("Ao vivo", _txtLiveState));
        tabs.TabPages.Add(CreateTab("Log interno", _txtMonitorLog));
        tabs.TabPages.Add(CreateTab("Spy log", _txtSpyLog));
        tabs.TabPages.Add(CreateTab("Post spy", _txtPostLog));

        Controls.Add(tabs);
        Controls.Add(topBar);

        _refreshTimer = new System.Windows.Forms.Timer { Interval = 1200 };
        _refreshTimer.Tick += (_, _) => RefreshData();
        _refreshTimer.Start();

        FormClosed += (_, _) => _refreshTimer.Stop();
        Shown += (_, _) => RefreshData();
    }

    private void RefreshData()
    {
        _txtLiveState.Text = _owner.GetSupportLiveState();
        _txtMonitorLog.Text = _owner.GetSupportMonitorLogTail();
        _txtSpyLog.Text = _owner.GetSupportSpyLogTail();
        _txtPostLog.Text = _owner.GetSupportPostLogTail();
        _lblRefresh.Text = $"Atualizacao ao vivo: ativa | {DateTime.Now:HH:mm:ss}";
    }

    private static TabPage CreateTab(string title, Control content)
    {
        var tab = new TabPage(title);
        content.Dock = DockStyle.Fill;
        tab.Controls.Add(content);
        return tab;
    }

    private static TextBox CreateReadOnlyTextBox()
    {
        return new TextBox
        {
            Multiline = true,
            ReadOnly = true,
            ScrollBars = ScrollBars.Both,
            WordWrap = false,
            BackColor = Color.White,
            ForeColor = Color.FromArgb(36, 44, 57),
            Font = new Font("Consolas", 9F)
        };
    }
}
