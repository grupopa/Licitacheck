
using System;
using System.Drawing;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;

namespace Licitacheck_Robot;

public partial class Form1
{
    private Panel? _panelRadarLoginSurface;
    private Panel? _panelRadarLoginHost;
    private Panel? _panelRadarLoginCard;
    private Label? _lblRadarLoginTitle;
    private Label? _lblRadarLoginSubtitle;
    private Panel? _panelRadarLoginInner;
    private Panel? _panelRadarToolbar;
    private Panel? _panelRadarToolbarTopRow;
    private Panel? _panelRadarToolbarBottomRow;
    private TableLayoutPanel? _tlpRadarToolbar;
    private FlowLayoutPanel? _flpRadarChecks;
    private FlowLayoutPanel? _flpRadarActions;
    private FlowLayoutPanel? _flpRadarHealth;
    private Panel? _panelRadarToolbarDivider;
    private Panel? _panelRadarToolbarLinksLeft;
    private Panel? _panelRadarToolbarLinksRight;
    private Panel? _panelRadarDetailHeader;
    private Panel? _panelRadarOverlay;
    private Panel? _panelRadarOverlayCard;
    private TextBox? _txtFiltroCompra;
    private TextBox? _txtFiltroMensagem;
    private CheckBox? _chkRadarSuporte;
    private Button? _btnPesquisarCompra;
    private Button? _btnPesquisarMensagem;
    private CheckBox? _chkRadarSom;
    private CheckBox? _chkRadarVisual;
    private LinkLabel? _lnkMarcarTodosLidos;
    private LinkLabel? _lnkMarcarCompraLida;
    private LinkLabel? _lnkMarcarTodosNaoLidos;
    private LinkLabel? _lnkMarcarCompraNaoLida;
    private ToolStripMenuItem? _menuCompra;
    private ToolStripMenuItem? _menuSuporte;
    private Label? _lblRadarTotal;
    private Panel? _panelRadarHealthA;
    private Panel? _panelRadarHealthB;
    private Label? _lblRadarDetailTitle;
    private Label? _lblRadarDetailSubtitle;
    private Label? _lblRadarOverlayTitle;
    private Label? _lblRadarOverlaySubtitle;
    private LinkLabel? _lnkRadarAbrirPortais;
    private System.Windows.Forms.Timer? _monitorDashboardTimer;
    private string _ultimoFiltroCompra = string.Empty;
    private string _ultimoFiltroMensagem = string.Empty;
    private string _ultimoEstadoOverlay = string.Empty;
    private bool? _ultimoEstadoLoginVisivel;

    private static readonly Color RadarPrimary = Color.FromArgb(18, 99, 255);
    private static readonly Color RadarPrimaryDark = Color.FromArgb(10, 72, 188);
    private static readonly Color RadarSurface = Color.FromArgb(247, 249, 252);
    private static readonly Color RadarBorder = Color.FromArgb(220, 226, 234);
    private static readonly Color RadarText = Color.FromArgb(36, 48, 63);
    private static readonly Color RadarMuted = Color.FromArgb(106, 118, 134);

    private void InitializeMonitorDashboardUi()
    {
        DoubleBuffered = true;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
        UpdateStyles();

        BackColor = RadarSurface;
        Font = new Font("Segoe UI", 9F, FontStyle.Regular);
        tabPageRadar.BackColor = Color.White;

        StyleMonitorShell();
        StyleMonitorToolbarBase();
        BuildRadarEmbeddedLogin();
        BuildRadarToolbar();
        BuildRadarDetailHeader();
        BuildRadarOverlay();
        StyleRadarGrids();

        RefreshRadarDetailHeader();
        RefreshRadarWorkbenchState();

        _monitorDashboardTimer = new System.Windows.Forms.Timer { Interval = 700 };
        _monitorDashboardTimer.Tick += (_, _) => PulseMonitorDashboard();
        _monitorDashboardTimer.Start();

        tabPageRadar.Resize += (_, _) => LayoutRadarSurface();
        splitRadar.Resize += (_, _) => LayoutRadarSurface();
        splitRadar.SplitterMoved += (_, _) => LayoutRadarSurface();
        splitRadar.Panel2.Resize += (_, _) => LayoutRadarSurface();

        LayoutRadarSurface();
    }

    private void StyleMonitorShell()
    {
        tabControlMain.Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold);
        tabPageSaas.BackColor = Color.WhiteSmoke;
        tabPageMenuPrata.BackColor = Color.FromArgb(246, 248, 251);

        tabControlMain.Appearance = TabAppearance.FlatButtons;
        tabControlMain.ItemSize = new Size(0, 1);
        tabControlMain.SizeMode = TabSizeMode.Fixed;
        tabControlMain.Multiline = true;
        tabControlMain.Padding = new Point(0, 0);
        tabControlMain.SelectedTab = tabPageRadar;

        menuStripBlue.BackColor = RadarPrimary;
        menuStripBlue.ForeColor = Color.White;
        menuStripBlue.Dock = DockStyle.Top;
        menuStripBlue.RenderMode = ToolStripRenderMode.System;
        menuStripBlue.Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold);
        menuStripBlue.BringToFront();
        menuEmpresas.Text = "Empresa";
        menuUsuarios.Text = "Palavra-Chave";
        menuAlterarSenha.Text = "Configuracao";
        menuSair.Text = "Sair";
        _menuCompra ??= new ToolStripMenuItem
        {
            Name = "menuCompra",
            Text = "Compra"
        };
        _menuSuporte ??= new ToolStripMenuItem
        {
            Name = "menuSuporteTecnico",
            Text = "Suporte tecnico",
            Alignment = ToolStripItemAlignment.Right
        };
        menuEmpresas.Click -= menuEmpresas_Click;
        menuEmpresas.Click += menuEmpresas_Click;
        menuUsuarios.Click -= menuPalavraChave_Click;
        menuUsuarios.Click += menuPalavraChave_Click;
        menuAlterarSenha.Click -= menuConfiguracao_Click;
        menuAlterarSenha.Click += menuConfiguracao_Click;
        menuSair.Click -= menuSair_Click;
        menuSair.Click += menuSair_Click;
        _menuCompra.Click -= menuCompra_Click;
        _menuCompra.Click += menuCompra_Click;
        _menuSuporte.Click -= MenuSuporte_Click;
        _menuSuporte.Click += MenuSuporte_Click;

        if (!menuStripBlue.Items.Contains(_menuCompra))
        {
            menuStripBlue.Items.Insert(Math.Max(0, menuStripBlue.Items.IndexOf(menuSair)), _menuCompra);
        }
        if (!menuStripBlue.Items.Contains(_menuSuporte))
        {
            menuStripBlue.Items.Add(_menuSuporte);
        }
        UpdateSupportMenuVisualState();

        if (menuStripBlue.Parent != this)
        {
            Controls.Add(menuStripBlue);
            MainMenuStrip = menuStripBlue;
        }

        panelBarraSelecao.BackColor = Color.FromArgb(236, 239, 244);
        panelBarraSelecao.Height = 42;
        labelEmpresaCima.ForeColor = RadarText;
        labelEmpresaCima.Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold);
        comboBoxPortalToolbar.FlatStyle = FlatStyle.Flat;
        comboBoxPortalToolbar.BackColor = Color.White;
        comboBoxPortalToolbar.ForeColor = RadarText;
        buttonLigarPortal.FlatStyle = FlatStyle.Flat;
        buttonLigarPortal.BackColor = Color.White;
        buttonLigarPortal.ForeColor = RadarText;
        buttonLigarPortal.FlatAppearance.BorderColor = Color.FromArgb(180, 190, 205);

        // O radar usa a toolbar nova; escondemos a faixa antiga do designer para
        // remover o espaco vazio entre o menu azul e os filtros.
        panelRadarTop.Visible = false;
        panelRadarTop.Height = 0;
        panelRadarTop.Dock = DockStyle.None;
    }

    private void BuildRadarEmbeddedLogin()
    {
        _panelRadarLoginSurface ??= new Panel
        {
            Dock = DockStyle.None,
            Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right,
            BackColor = Color.White
        };

        _panelRadarLoginHost ??= new Panel
        {
            Dock = DockStyle.Fill,
            BackColor = Color.White
        };

        _panelRadarLoginCard ??= new Panel
        {
            Size = new Size(470, 240),
            BackColor = Color.White,
            BorderStyle = BorderStyle.FixedSingle
        };

        _panelRadarLoginInner ??= new Panel
        {
            Size = new Size(382, 156),
            BackColor = Color.FromArgb(81, 106, 147),
            BorderStyle = BorderStyle.FixedSingle
        };

        _lblRadarLoginTitle ??= new Label
        {
            AutoSize = true,
            Font = new Font("Segoe UI", 17F, FontStyle.Bold),
            ForeColor = Color.FromArgb(52, 68, 92),
            Text = "Acesso Licitacheck"
        };

        _lblRadarLoginSubtitle ??= new Label
        {
            AutoSize = false,
            Size = new Size(430, 40),
            TextAlign = ContentAlignment.MiddleCenter,
            Font = new Font("Segoe UI", 9F),
            ForeColor = Color.FromArgb(116, 124, 137),
            Text = "Entre com o usuario do cliente para iniciar o monitoramento sem abrir telas separadas."
        };

        labelSaasEmail.Text = "Usuario:";
        labelSaasSenha.Text = "Senha:";
        labelSaasEmail.ForeColor = Color.White;
        labelSaasSenha.ForeColor = Color.White;
        labelSaasEmail.BackColor = Color.Transparent;
        labelSaasSenha.BackColor = Color.Transparent;
        labelSaasEmail.Font = new Font("Segoe UI", 9F, FontStyle.Regular);
        labelSaasSenha.Font = new Font("Segoe UI", 9F, FontStyle.Regular);

        checkBoxSaveCredentials.ForeColor = Color.White;
        checkBoxSaveCredentials.BackColor = Color.Transparent;
        checkBoxSaveCredentials.Font = new Font("Segoe UI", 9F, FontStyle.Regular);

        textBoxSaasEmail.BorderStyle = BorderStyle.FixedSingle;
        textBoxSaasSenha.BorderStyle = BorderStyle.FixedSingle;
        textBoxSaasEmail.Size = new Size(214, 23);
        textBoxSaasSenha.Size = new Size(214, 23);
        textBoxSaasEmail.BackColor = Color.White;
        textBoxSaasSenha.BackColor = Color.White;
        textBoxSaasEmail.Font = new Font("Segoe UI", 9F);
        textBoxSaasSenha.Font = new Font("Segoe UI", 9F);

        buttonSaasLogin.Text = "Entrar";
        buttonSaasLogin.Size = new Size(98, 30);
        buttonSaasLogin.FlatStyle = FlatStyle.Flat;
        buttonSaasLogin.FlatAppearance.BorderSize = 0;
        buttonSaasLogin.BackColor = RadarPrimary;
        buttonSaasLogin.ForeColor = Color.White;
        buttonSaasLogin.Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold);

        panelLicitacheckLock.Visible = false;
        panelLicitacheckLock.Text = string.Empty;

        if (!_panelRadarLoginCard.Controls.Contains(_lblRadarLoginTitle)) _panelRadarLoginCard.Controls.Add(_lblRadarLoginTitle);
        if (!_panelRadarLoginCard.Controls.Contains(_lblRadarLoginSubtitle)) _panelRadarLoginCard.Controls.Add(_lblRadarLoginSubtitle);
        if (!_panelRadarLoginCard.Controls.Contains(_panelRadarLoginInner)) _panelRadarLoginCard.Controls.Add(_panelRadarLoginInner);
        if (!_panelRadarLoginInner.Controls.Contains(labelSaasEmail)) _panelRadarLoginInner.Controls.Add(labelSaasEmail);
        if (!_panelRadarLoginInner.Controls.Contains(textBoxSaasEmail)) _panelRadarLoginInner.Controls.Add(textBoxSaasEmail);
        if (!_panelRadarLoginInner.Controls.Contains(labelSaasSenha)) _panelRadarLoginInner.Controls.Add(labelSaasSenha);
        if (!_panelRadarLoginInner.Controls.Contains(textBoxSaasSenha)) _panelRadarLoginInner.Controls.Add(textBoxSaasSenha);
        if (!_panelRadarLoginInner.Controls.Contains(checkBoxSaveCredentials)) _panelRadarLoginInner.Controls.Add(checkBoxSaveCredentials);
        if (!_panelRadarLoginInner.Controls.Contains(buttonSaasLogin)) _panelRadarLoginInner.Controls.Add(buttonSaasLogin);

        if (!_panelRadarLoginHost.Controls.Contains(_panelRadarLoginCard)) _panelRadarLoginHost.Controls.Add(_panelRadarLoginCard);
        if (!_panelRadarLoginSurface.Controls.Contains(_panelRadarLoginHost))
        {
            _panelRadarLoginSurface.Controls.Add(_panelRadarLoginHost);
            _panelRadarLoginHost.BringToFront();
        }
        if (!tabPageRadar.Controls.Contains(_panelRadarLoginSurface))
        {
            tabPageRadar.Controls.Add(_panelRadarLoginSurface);
            _panelRadarLoginSurface.BringToFront();
        }

        EnableDoubleBuffering(_panelRadarLoginSurface);
        EnableDoubleBuffering(_panelRadarLoginHost);
        EnableDoubleBuffering(_panelRadarLoginCard);
        EnableDoubleBuffering(_panelRadarLoginInner);

        _panelRadarLoginHost.Resize += (_, _) => LayoutRadarEmbeddedLogin();
        LayoutRadarEmbeddedLogin();
        UpdateRadarLoginVisibility();
    }

    private void LayoutRadarEmbeddedLogin()
    {
        if (_panelRadarLoginHost == null || _panelRadarLoginCard == null || _lblRadarLoginTitle == null || _lblRadarLoginSubtitle == null)
        {
            return;
        }

        var availableWidth = _panelRadarLoginHost.ClientSize.Width;
        var availableHeight = _panelRadarLoginHost.ClientSize.Height;

        _panelRadarLoginCard.Left = Math.Max(18, (availableWidth - _panelRadarLoginCard.Width) / 2);
        _panelRadarLoginCard.Top = Math.Max(36, (availableHeight - _panelRadarLoginCard.Height) / 2);

        _lblRadarLoginTitle.Location = new Point((_panelRadarLoginCard.Width - _lblRadarLoginTitle.Width) / 2, 18);
        _lblRadarLoginSubtitle!.Location = new Point((_panelRadarLoginCard.Width - _lblRadarLoginSubtitle.Width) / 2, 52);
        _panelRadarLoginInner!.Location = new Point((_panelRadarLoginCard.Width - _panelRadarLoginInner.Width) / 2, 100);

        labelSaasEmail.Location = new Point(28, 22);
        textBoxSaasEmail.Location = new Point(108, 18);

        labelSaasSenha.Location = new Point(28, 62);
        textBoxSaasSenha.Location = new Point(108, 58);

        checkBoxSaveCredentials.Location = new Point(106, 88);
        buttonSaasLogin.Location = new Point(108, 114);
    }

    private void StyleMonitorToolbarBase()
    {
        lblRadarStatus.Dock = DockStyle.None;
        lblRadarStatus.AutoSize = false;
        lblRadarStatus.Size = new Size(170, 20);
        lblRadarStatus.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
        lblRadarStatus.BackColor = Color.Transparent;
        lblRadarStatus.ForeColor = Color.FromArgb(39, 99, 66);
        lblRadarStatus.TextAlign = ContentAlignment.MiddleRight;
        lblRadarStatus.AutoEllipsis = true;
        lblRadarStatus.Padding = new Padding(0);

        btnSyncHistory.Visible = false;
        btnSyncHistory.Text = "Sincronizar";
        btnSyncHistory.FlatStyle = FlatStyle.Flat;
        btnSyncHistory.FlatAppearance.BorderColor = Color.FromArgb(191, 201, 214);
        btnSyncHistory.BackColor = Color.White;
        btnSyncHistory.ForeColor = RadarText;
        btnSyncHistory.Font = new Font("Segoe UI Semibold", 8.5F, FontStyle.Bold);
        btnSyncHistory.Size = new Size(104, 28);
        btnSyncHistory.Anchor = AnchorStyles.Top | AnchorStyles.Right;

        btnTestRadar.Visible = false;
    }

    private void BuildRadarToolbar()
    {
        _panelRadarToolbar ??= new Panel
        {
            Dock = DockStyle.Top,
            Height = 50,
            BackColor = Color.White,
            BorderStyle = BorderStyle.FixedSingle
        };

        _tlpRadarToolbar ??= new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            BackColor = Color.White,
            ColumnCount = 9,
            RowCount = 2,
            Padding = new Padding(8, 1, 8, 2),
            Margin = new Padding(0)
        };

        _tlpRadarToolbar.ColumnStyles.Clear();
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 200F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 78F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 124F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 138F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 12F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 200F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 78F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        _tlpRadarToolbar.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 64F));
        _tlpRadarToolbar.RowStyles.Clear();
        _tlpRadarToolbar.RowStyles.Add(new RowStyle(SizeType.Absolute, 22F));
        _tlpRadarToolbar.RowStyles.Add(new RowStyle(SizeType.Absolute, 15F));

        _flpRadarChecks ??= new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoSize = false,
            WrapContents = false,
            FlowDirection = FlowDirection.LeftToRight,
            Margin = new Padding(0, 0, 0, 0),
            Padding = new Padding(0)
        };

        _chkRadarSuporte ??= new CheckBox { Text = "Suporte", AutoSize = true };
        _chkRadarSom ??= new CheckBox { Text = "Som", AutoSize = true, Checked = true };
        _chkRadarVisual ??= new CheckBox { Text = "Visual", AutoSize = true, Checked = true };

        StyleToolbarCheck(_chkRadarSuporte);
        StyleToolbarCheck(_chkRadarSom);
        StyleToolbarCheck(_chkRadarVisual);

        if (!_flpRadarChecks.Controls.Contains(_chkRadarSuporte)) _flpRadarChecks.Controls.Add(_chkRadarSuporte);
        if (!_flpRadarChecks.Controls.Contains(_chkRadarSom)) _flpRadarChecks.Controls.Add(_chkRadarSom);
        if (!_flpRadarChecks.Controls.Contains(_chkRadarVisual)) _flpRadarChecks.Controls.Add(_chkRadarVisual);

        _txtFiltroCompra ??= new TextBox { Name = "txtFiltroCompra", Dock = DockStyle.Fill, BorderStyle = BorderStyle.FixedSingle };
        _txtFiltroMensagem ??= new TextBox { Name = "txtFiltroMensagem", Dock = DockStyle.Fill, BorderStyle = BorderStyle.FixedSingle };
        _txtFiltroCompra.Font = new Font("Segoe UI", 8.75F);
        _txtFiltroMensagem.Font = new Font("Segoe UI", 8.75F);
        _txtFiltroCompra.Margin = new Padding(0, 0, 4, 0);
        _txtFiltroMensagem.Margin = new Padding(10, 0, 4, 0);

        _btnPesquisarCompra ??= new Button();
        _btnPesquisarMensagem ??= new Button();

        StyleToolbarButton(_btnPesquisarCompra, "Pesquisar");
        StyleToolbarButton(_btnPesquisarMensagem, "Pesquisar");
        StyleToolbarButton(btnSyncHistory, "Sincronizar");

        _lblRadarTotal ??= new Label();
        _lblRadarTotal.Text = "Total: 0";
        _lblRadarTotal.Dock = DockStyle.Fill;
        _lblRadarTotal.TextAlign = ContentAlignment.MiddleCenter;
        _lblRadarTotal.AutoSize = false;
        _lblRadarTotal.Font = new Font("Segoe UI Semibold", 8.75F, FontStyle.Bold);
        _lblRadarTotal.ForeColor = RadarText;
        _lblRadarTotal.Margin = new Padding(0);

        _panelRadarHealthA ??= CreateHealthDot();
        _panelRadarHealthB ??= CreateHealthDot();
        _panelRadarToolbarDivider ??= new Panel
        {
            Dock = DockStyle.None,
            Width = 1,
            BackColor = Color.FromArgb(92, 100, 112),
            Margin = new Padding(0)
        };

        _flpRadarHealth ??= new FlowLayoutPanel
        {
            Dock = DockStyle.Right,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = false,
            FlowDirection = FlowDirection.LeftToRight,
            Margin = new Padding(0, 3, 0, 0),
            Padding = new Padding(0)
        };
        if (!_flpRadarHealth.Controls.Contains(_panelRadarHealthA)) _flpRadarHealth.Controls.Add(_panelRadarHealthA);
        if (!_flpRadarHealth.Controls.Contains(_panelRadarHealthB)) _flpRadarHealth.Controls.Add(_panelRadarHealthB);

        _flpRadarActions ??= new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoSize = false,
            WrapContents = false,
            FlowDirection = FlowDirection.RightToLeft,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        if (!_flpRadarActions.Controls.Contains(_flpRadarHealth)) _flpRadarActions.Controls.Add(_flpRadarHealth);

        _lnkMarcarTodosLidos ??= CreateToolbarLink("Marcar como lido (Todos)", MarkAllVisibleComprasAsRead);
        _lnkMarcarCompraLida ??= CreateToolbarLink("Marcar como lido", MarkSelectedCompraAsRead);

        _panelRadarToolbarLinksLeft ??= new Panel { Dock = DockStyle.Fill, BackColor = Color.White, Margin = new Padding(0) };
        _panelRadarToolbarLinksRight ??= new Panel { Dock = DockStyle.Fill, BackColor = Color.White, Margin = new Padding(0) };

        if (_lnkMarcarTodosLidos.Parent != _panelRadarToolbarLinksLeft)
        {
            _lnkMarcarTodosLidos.Parent?.Controls.Remove(_lnkMarcarTodosLidos);
            _panelRadarToolbarLinksLeft.Controls.Add(_lnkMarcarTodosLidos);
        }
        if (_lnkMarcarCompraLida.Parent != _panelRadarToolbarLinksRight)
        {
            _lnkMarcarCompraLida.Parent?.Controls.Remove(_lnkMarcarCompraLida);
            _panelRadarToolbarLinksRight.Controls.Add(_lnkMarcarCompraLida);
        }

        _lnkMarcarTodosLidos.Location = new Point(2, 3);
        _lnkMarcarCompraLida.Location = new Point(Math.Max(0, _panelRadarToolbarLinksRight.Width - _lnkMarcarCompraLida.Width - 2), 3);
        _panelRadarToolbarLinksRight.Resize -= PanelRadarToolbarLinksRight_Resize;
        _panelRadarToolbarLinksRight.Resize += PanelRadarToolbarLinksRight_Resize;

        _txtFiltroCompra.PlaceholderText = "Buscar compra, orgao ou status";
        _txtFiltroMensagem.PlaceholderText = "Filtrar mensagem ou remetente";

        _txtFiltroCompra.KeyDown -= TxtFiltroCompra_KeyDown;
        _txtFiltroCompra.KeyDown += TxtFiltroCompra_KeyDown;
        _txtFiltroMensagem.KeyDown -= TxtFiltroMensagem_KeyDown;
        _txtFiltroMensagem.KeyDown += TxtFiltroMensagem_KeyDown;

        _chkRadarSuporte.CheckedChanged -= ChkRadarSuporte_CheckedChanged;
        _chkRadarSuporte.CheckedChanged += ChkRadarSuporte_CheckedChanged;
        _chkRadarSom.CheckedChanged -= ChkRadarSom_CheckedChanged;
        _chkRadarSom.CheckedChanged += ChkRadarSom_CheckedChanged;
        _chkRadarVisual.CheckedChanged -= ChkRadarVisual_CheckedChanged;
        _chkRadarVisual.CheckedChanged += ChkRadarVisual_CheckedChanged;

        _btnPesquisarCompra.Click -= BtnPesquisarCompra_Click;
        _btnPesquisarCompra.Click += BtnPesquisarCompra_Click;
        _btnPesquisarMensagem.Click -= BtnPesquisarMensagem_Click;
        _btnPesquisarMensagem.Click += BtnPesquisarMensagem_Click;

        if (!tabPageRadar.Controls.Contains(_panelRadarToolbar))
        {
            tabPageRadar.Controls.Add(_panelRadarToolbar);
            _panelRadarToolbar.BringToFront();
        }

        if (!_panelRadarToolbar.Controls.Contains(_tlpRadarToolbar))
        {
            _panelRadarToolbar.Controls.Add(_tlpRadarToolbar);
        }
        if (!_panelRadarToolbar.Controls.Contains(_panelRadarToolbarDivider))
        {
            _panelRadarToolbar.Controls.Add(_panelRadarToolbarDivider);
            _panelRadarToolbarDivider.BringToFront();
        }

        _tlpRadarToolbar.Controls.Clear();
        _tlpRadarToolbar.Controls.Add(_flpRadarChecks, 0, 0);
        _tlpRadarToolbar.SetColumnSpan(_flpRadarChecks, 4);
        _tlpRadarToolbar.Controls.Add(_flpRadarActions, 8, 0);

        _tlpRadarToolbar.Controls.Add(_txtFiltroCompra, 0, 1);
        _tlpRadarToolbar.Controls.Add(_btnPesquisarCompra, 1, 1);
        _tlpRadarToolbar.Controls.Add(_lblRadarTotal, 2, 1);
        _tlpRadarToolbar.Controls.Add(_panelRadarToolbarLinksLeft, 3, 1);
        _tlpRadarToolbar.Controls.Add(_txtFiltroMensagem, 5, 1);
        _tlpRadarToolbar.Controls.Add(_btnPesquisarMensagem, 6, 1);
        _tlpRadarToolbar.Controls.Add(_panelRadarToolbarLinksRight, 8, 1);

        if (_lnkMarcarTodosNaoLidos?.Parent != null)
        {
            _lnkMarcarTodosNaoLidos.Parent.Controls.Remove(_lnkMarcarTodosNaoLidos);
            _lnkMarcarTodosNaoLidos.Dispose();
            _lnkMarcarTodosNaoLidos = null;
        }
        if (_lnkMarcarCompraNaoLida?.Parent != null)
        {
            _lnkMarcarCompraNaoLida.Parent.Controls.Remove(_lnkMarcarCompraNaoLida);
            _lnkMarcarCompraNaoLida.Dispose();
            _lnkMarcarCompraNaoLida = null;
        }
        if (lblRadarStatus.Parent != null)
        {
            lblRadarStatus.Visible = false;
        }

        EnableDoubleBuffering(_panelRadarToolbar);
    }

    private void BuildRadarDetailHeader()
    {
        _panelRadarDetailHeader ??= new Panel
        {
            Dock = DockStyle.Top,
            Height = 52,
            BackColor = Color.White,
            Padding = new Padding(14, 8, 14, 8)
        };

        _lblRadarDetailTitle ??= new Label
        {
            AutoSize = true,
            Location = new Point(14, 8),
            Font = new Font("Segoe UI Semibold", 10.5F, FontStyle.Bold),
            ForeColor = RadarText,
            Text = "Detalhes do monitor"
        };

        _lblRadarDetailSubtitle ??= new Label
        {
            AutoSize = true,
            Location = new Point(14, 28),
            Font = new Font("Segoe UI", 8.75F),
            ForeColor = RadarMuted,
            Text = "Selecione uma compra na lista à esquerda."
        };

        if (!_panelRadarDetailHeader.Controls.Contains(_lblRadarDetailTitle)) _panelRadarDetailHeader.Controls.Add(_lblRadarDetailTitle);
        if (!_panelRadarDetailHeader.Controls.Contains(_lblRadarDetailSubtitle)) _panelRadarDetailHeader.Controls.Add(_lblRadarDetailSubtitle);
        if (splitRadar.Panel2.Controls.Contains(_panelRadarDetailHeader))
        {
            splitRadar.Panel2.Controls.Remove(_panelRadarDetailHeader);
        }
        _panelRadarDetailHeader.Visible = false;
    }

    private void BuildRadarOverlay()
    {
        _panelRadarOverlay ??= new Panel
        {
            Dock = DockStyle.Fill,
            BackColor = Color.White
        };

        _panelRadarOverlayCard ??= new Panel
        {
            Size = new Size(390, 162),
            BackColor = RadarSurface,
            BorderStyle = BorderStyle.FixedSingle
        };

        _lblRadarOverlayTitle ??= new Label
        {
            AutoSize = true,
            Font = new Font("Segoe UI", 16F, FontStyle.Bold),
            ForeColor = RadarText,
            Text = "Aguarde"
        };

        _lblRadarOverlaySubtitle ??= new Label
        {
            AutoSize = false,
            Size = new Size(320, 44),
            TextAlign = ContentAlignment.MiddleCenter,
            Font = new Font("Segoe UI", 9F),
            ForeColor = RadarMuted,
            Text = "Carregando as informações do monitor."
        };

        _lnkRadarAbrirPortais ??= new LinkLabel
        {
            AutoSize = true,
            Font = new Font("Segoe UI Semibold", 8.5F, FontStyle.Bold),
            Text = "Ir para Portais",
            LinkColor = RadarPrimary,
            ActiveLinkColor = RadarPrimaryDark,
            VisitedLinkColor = RadarPrimary
        };
        _lnkRadarAbrirPortais.LinkClicked += (_, _) => tabControlMain.SelectedTab = tabPageMenuPrata;

        if (!_panelRadarOverlayCard.Controls.Contains(_lblRadarOverlayTitle)) _panelRadarOverlayCard.Controls.Add(_lblRadarOverlayTitle);
        if (!_panelRadarOverlayCard.Controls.Contains(_lblRadarOverlaySubtitle)) _panelRadarOverlayCard.Controls.Add(_lblRadarOverlaySubtitle);
        if (!_panelRadarOverlayCard.Controls.Contains(_lnkRadarAbrirPortais)) _panelRadarOverlayCard.Controls.Add(_lnkRadarAbrirPortais);
        if (!_panelRadarOverlay.Controls.Contains(_panelRadarOverlayCard)) _panelRadarOverlay.Controls.Add(_panelRadarOverlayCard);
        if (!splitRadar.Panel2.Controls.Contains(_panelRadarOverlay))
        {
            splitRadar.Panel2.Controls.Add(_panelRadarOverlay);
            _panelRadarOverlay.BringToFront();
        }

        _panelRadarOverlay.Resize += (_, _) => LayoutRadarOverlay();
        LayoutRadarOverlay();
    }

    private void LayoutRadarOverlay()
    {
        if (_panelRadarOverlay == null || _panelRadarOverlayCard == null) return;

        _panelRadarOverlayCard.Left = Math.Max(20, (_panelRadarOverlay.ClientSize.Width - _panelRadarOverlayCard.Width) / 2);
        _panelRadarOverlayCard.Top = Math.Max(50, (_panelRadarOverlay.ClientSize.Height - _panelRadarOverlayCard.Height) / 2);

        _lblRadarOverlayTitle!.Location = new Point((_panelRadarOverlayCard.Width - _lblRadarOverlayTitle.Width) / 2, 24);
        _lblRadarOverlaySubtitle!.Location = new Point((_panelRadarOverlayCard.Width - _lblRadarOverlaySubtitle.Width) / 2, 58);
        _lnkRadarAbrirPortais!.Location = new Point((_panelRadarOverlayCard.Width - _lnkRadarAbrirPortais.Width) / 2, 118);
    }

    private void StyleRadarGrids()
    {
        splitRadar.Dock = DockStyle.None;
        splitRadar.Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right;
        splitRadar.Panel1.BackColor = Color.White;
        splitRadar.Panel2.BackColor = Color.White;
        splitRadar.BackColor = RadarBorder;
        splitRadar.SplitterWidth = 4;
        splitRadar.Panel1MinSize = 340;
        splitRadar.Panel2MinSize = 420;
        splitRadar.SplitterDistance = Math.Min(580, Math.Max(380, tabPageRadar.ClientSize.Width / 3));

        StyleGrid(gridRadarCompras, true);
        StyleGrid(gridRadarMensagens, false);

        if (gridRadarMensagens.Columns.Contains("colRadMsgTexto"))
        {
            gridRadarMensagens.Columns["colRadMsgTexto"].AutoSizeMode = DataGridViewAutoSizeColumnMode.None;
            gridRadarMensagens.Columns["colRadMsgTexto"].DefaultCellStyle.WrapMode = DataGridViewTriState.False;
        }
        gridRadarMensagens.AutoSizeRowsMode = DataGridViewAutoSizeRowsMode.None;
        gridRadarMensagens.ColumnHeadersVisible = true;
        gridRadarMensagens.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing;
        gridRadarMensagens.ColumnHeadersHeight = 24;
        gridRadarMensagens.DefaultCellStyle.WrapMode = DataGridViewTriState.False;
        gridRadarMensagens.RowTemplate.Height = 22;
        gridRadarMensagens.ScrollBars = ScrollBars.Both;
        gridRadarMensagens.SelectionMode = DataGridViewSelectionMode.FullRowSelect;
        gridRadarMensagens.AllowUserToOrderColumns = false;
        gridRadarMensagens.Dock = DockStyle.Fill;
        gridRadarMensagens.BringToFront();
        splitRadar.Panel2.Controls.SetChildIndex(gridRadarMensagens, 0);

        ApplyRadarMessageGridSizing();
    }

    private void StyleGrid(DataGridView grid, bool compact)
    {
        grid.ColumnHeadersVisible = true;
        grid.BackgroundColor = Color.White;
        grid.BorderStyle = BorderStyle.None;
        grid.GridColor = Color.FromArgb(210, 217, 228);
        grid.EnableHeadersVisualStyles = false;
        grid.RowHeadersVisible = false;
        grid.AllowUserToResizeRows = false;
        grid.AllowUserToResizeColumns = true;
        grid.ReadOnly = true;
        grid.EditMode = DataGridViewEditMode.EditProgrammatically;
        grid.CellBorderStyle = DataGridViewCellBorderStyle.Single;
        grid.ColumnHeadersBorderStyle = DataGridViewHeaderBorderStyle.Single;
        grid.AdvancedColumnHeadersBorderStyle.All = DataGridViewAdvancedCellBorderStyle.Single;
        grid.AdvancedCellBorderStyle.Left = DataGridViewAdvancedCellBorderStyle.Single;
        grid.AdvancedCellBorderStyle.Right = DataGridViewAdvancedCellBorderStyle.Single;
        grid.AdvancedCellBorderStyle.Top = DataGridViewAdvancedCellBorderStyle.Single;
        grid.AdvancedCellBorderStyle.Bottom = DataGridViewAdvancedCellBorderStyle.Single;
        grid.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing;
        grid.ColumnHeadersHeight = compact ? 32 : 34;
        grid.RowTemplate.Height = compact ? 30 : 32;
        grid.ColumnHeadersDefaultCellStyle.BackColor = Color.FromArgb(243, 247, 253);
        grid.ColumnHeadersDefaultCellStyle.ForeColor = RadarText;
        grid.ColumnHeadersDefaultCellStyle.Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold);
        grid.ColumnHeadersDefaultCellStyle.Alignment = DataGridViewContentAlignment.MiddleLeft;
        grid.ColumnHeadersDefaultCellStyle.WrapMode = DataGridViewTriState.False;
        grid.ColumnHeadersDefaultCellStyle.SelectionBackColor = Color.FromArgb(243, 247, 253);
        grid.ColumnHeadersDefaultCellStyle.SelectionForeColor = RadarText;
        grid.DefaultCellStyle.Font = new Font("Segoe UI", compact ? 8.75F : 9F);
        grid.DefaultCellStyle.BackColor = Color.White;
        grid.DefaultCellStyle.ForeColor = RadarText;
        grid.DefaultCellStyle.SelectionBackColor = Color.FromArgb(222, 236, 255);
        grid.DefaultCellStyle.SelectionForeColor = RadarText;
        grid.DefaultCellStyle.WrapMode = compact ? DataGridViewTriState.False : DataGridViewTriState.True;
        grid.AlternatingRowsDefaultCellStyle.BackColor = Color.FromArgb(250, 252, 255);
        grid.SelectionMode = DataGridViewSelectionMode.FullRowSelect;
        grid.MultiSelect = false;
        grid.RowHeadersWidthSizeMode = DataGridViewRowHeadersWidthSizeMode.DisableResizing;
    }

    private void ApplyRadarMessageGridSizing()
    {
        if (!gridRadarMensagens.Columns.Contains("colRadMsgTexto"))
        {
            return;
        }

        var msgColumn = gridRadarMensagens.Columns["colRadMsgTexto"];
        msgColumn.MinimumWidth = 780;
        msgColumn.Width = Math.Max(780, splitRadar.Panel2.ClientSize.Width - 220);
    }

    private void PulseMonitorDashboard()
    {
        EnsureRadarMensagemHeaderLocked();

        if (_txtFiltroCompra?.Text != _ultimoFiltroCompra) ApplyRadarCompraFilter();
        if (_txtFiltroMensagem?.Text != _ultimoFiltroMensagem) ApplyRadarMensagemFilter();

        UpdateRadarLoginVisibility();
        UpdateRadarHealthIndicators();
        if (_userTier != "Avancado")
        {
            return;
        }

        if (_hasJumpedToModernComprasProvider && _historicoBootstrapExecutado)
        {
            var now = DateTime.UtcNow;
            if ((now - _lastSniperLoopPulseAt).TotalSeconds >= 12)
            {
                _lastSniperLoopPulseAt = now;
                _ = TriggerChatSweepFromRadarAsync("sniper-loop", false);
            }
        }

        EnsureRadarSelectionForVisibleRows();
        var totalText = $"Total: {GetVisibleRadarCompraRows().Count()}";
        if (!string.Equals(_lblRadarTotal!.Text, totalText, StringComparison.Ordinal))
        {
            _lblRadarTotal.Text = totalText;
        }
        RefreshRadarDetailHeader();
        RefreshRadarWorkbenchState();
    }

    private void EnsureRadarMensagemHeaderLocked()
    {
        if (gridRadarMensagens == null || gridRadarMensagens.IsDisposed)
        {
            return;
        }

        gridRadarMensagens.ColumnHeadersVisible = true;
        gridRadarMensagens.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing;
        gridRadarMensagens.ColumnHeadersHeight = 24;
        gridRadarMensagens.EnableHeadersVisualStyles = false;
        gridRadarMensagens.ColumnHeadersDefaultCellStyle.BackColor = Color.FromArgb(243, 247, 253);
        gridRadarMensagens.ColumnHeadersDefaultCellStyle.ForeColor = RadarText;
        gridRadarMensagens.ColumnHeadersDefaultCellStyle.Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold);

        if (gridRadarMensagens.Columns.Contains("colRadMsgItem"))
        {
            gridRadarMensagens.Columns["colRadMsgItem"].HeaderText = "Item";
            gridRadarMensagens.Columns["colRadMsgItem"].Width = 54;
        }
        if (gridRadarMensagens.Columns.Contains("colRadMsgDataHora"))
        {
            gridRadarMensagens.Columns["colRadMsgDataHora"].HeaderText = "Data/Hora";
            gridRadarMensagens.Columns["colRadMsgDataHora"].Width = 126;
        }
        if (gridRadarMensagens.Columns.Contains("colRadMsgTexto"))
        {
            gridRadarMensagens.Columns["colRadMsgTexto"].HeaderText = "Mensagem";
        }

        gridRadarMensagens.Dock = DockStyle.Fill;
        gridRadarMensagens.BringToFront();
    }

    private void ApplyRadarCompraFilter()
    {
        var filtro = (_txtFiltroCompra?.Text ?? string.Empty).Trim().ToUpperInvariant();
        _ultimoFiltroCompra = filtro;

        foreach (DataGridViewRow row in gridRadarCompras.Rows)
        {
            var textoLinha = string.Join(" ",
                row.Cells.Cast<DataGridViewCell>()
                    .Select(c => c.Value?.ToString() ?? string.Empty))
                .ToUpperInvariant();

            row.Visible = string.IsNullOrWhiteSpace(filtro) || textoLinha.Contains(filtro);
        }

        EnsureRadarSelectionForVisibleRows();
    }

    private void MarkAllVisibleComprasAsRead()
    {
        var visibleAuctionIds = GetVisibleRadarCompraRows()
            .Select(row => row.Cells["colRadCompId"].Value?.ToString() ?? string.Empty)
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .ToHashSet(StringComparer.Ordinal);

        if (visibleAuctionIds.Count == 0)
        {
            return;
        }

        foreach (var compra in _radarCompras.Where(compra => visibleAuctionIds.Contains(compra.AuctionId)))
        {
            compra.Status = "Lido";
            foreach (var mensagem in compra.Mensagens)
            {
                mensagem.Lida = true;
            }
            UpdateRadarCompraVisual(compra);
        }

        LogMonitor("RADAR", $"Compras marcadas como lidas em lote: {visibleAuctionIds.Count}");
        _ = PersistRadarComprasStateAsync(visibleAuctionIds);
        _ = PersistReadStateForAuctionIdsAsync(visibleAuctionIds);
        EnsureRadarSelectionForVisibleRows();
        AtualizarGridMensagensDetail();
    }

    private void MarkSelectedCompraAsRead()
    {
        EnsureRadarSelectionForVisibleRows();
        if (_compraSelecionada == null)
        {
            return;
        }

        _compraSelecionada.Status = "Lido";
        foreach (var mensagem in _compraSelecionada.Mensagens)
        {
            mensagem.Lida = true;
        }

        UpdateRadarCompraVisual(_compraSelecionada);
        LogMonitor("RADAR", $"Compra marcada como lida: {_compraSelecionada.NumeroCompra}");
        _ = PersistRadarComprasStateAsync(new[] { _compraSelecionada.AuctionId });
        _ = PersistReadStateForAuctionIdsAsync(new[] { _compraSelecionada.AuctionId });
        AtualizarGridMensagensDetail();
    }

    private void MarkAllVisibleComprasAsUnread()
    {
        var visibleAuctionIds = GetVisibleRadarCompraRows()
            .Select(row => row.Cells["colRadCompId"].Value?.ToString() ?? string.Empty)
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .ToHashSet(StringComparer.Ordinal);

        if (visibleAuctionIds.Count == 0)
        {
            return;
        }

        foreach (var compra in _radarCompras.Where(compra => visibleAuctionIds.Contains(compra.AuctionId)))
        {
            compra.Status = "Atualizado";
            foreach (var mensagem in compra.Mensagens)
            {
                mensagem.Lida = false;
            }
            UpdateRadarCompraVisual(compra);
        }

        LogMonitor("RADAR", $"Compras marcadas como nao lidas em lote: {visibleAuctionIds.Count}");
        _ = PersistRadarComprasStateAsync(visibleAuctionIds);
        _ = PersistReadStateForAuctionIdsAsync(visibleAuctionIds, false);
        EnsureRadarSelectionForVisibleRows();
        AtualizarGridMensagensDetail();
    }

    private void MarkSelectedCompraAsUnread()
    {
        EnsureRadarSelectionForVisibleRows();
        if (_compraSelecionada == null)
        {
            return;
        }

        _compraSelecionada.Status = "Atualizado";
        foreach (var mensagem in _compraSelecionada.Mensagens)
        {
            mensagem.Lida = false;
        }

        UpdateRadarCompraVisual(_compraSelecionada);
        LogMonitor("RADAR", $"Compra marcada como nao lida: {_compraSelecionada.NumeroCompra}");
        _ = PersistRadarComprasStateAsync(new[] { _compraSelecionada.AuctionId });
        _ = PersistReadStateForAuctionIdsAsync(new[] { _compraSelecionada.AuctionId }, false);
        AtualizarGridMensagensDetail();
    }

    private void ApplyRadarMensagemFilter()
    {
        var filtro = (_txtFiltroMensagem?.Text ?? string.Empty).Trim().ToUpperInvariant();
        _ultimoFiltroMensagem = filtro;

        foreach (DataGridViewRow row in gridRadarMensagens.Rows)
        {
            var textoLinha = string.Join(" ",
                row.Cells.Cast<DataGridViewCell>()
                    .Select(c => c.Value?.ToString() ?? string.Empty))
                .ToUpperInvariant();

            row.Visible = string.IsNullOrWhiteSpace(filtro) || textoLinha.Contains(filtro);
        }
    }

    private void RefreshRadarDetailHeader()
    {
        if (_lblRadarDetailTitle == null || _lblRadarDetailSubtitle == null) return;

        if (_panelRadarDetailHeader != null)
        {
            _panelRadarDetailHeader.Visible = false;
        }

        if (_compraSelecionada == null)
        {
            _lblRadarDetailTitle.Text = "Detalhes do monitor";
            _lblRadarDetailSubtitle.Text = "Selecione uma compra na lista à esquerda para abrir as mensagens.";
            return;
        }

        _lblRadarDetailTitle.Text = BuildRadarDetailTitle(_compraSelecionada);
        var ultimaLeitura = FormatRadarDateForGrid(_compraSelecionada.UltimaLeitura);
        if (_compraSelecionada.Mensagens.Count == 0)
        {
            _lblRadarDetailSubtitle.Text = $"Sem histórico local desta compra ainda. Últ. leitura: {ultimaLeitura}.";
            return;
        }

        _lblRadarDetailSubtitle.Text = $"{_compraSelecionada.Mensagens.Count} mensagem(ns) carregada(s). Últ. leitura: {ultimaLeitura}.";
    }

    private void RefreshRadarWorkbenchState()
    {
        if (_panelRadarOverlay == null || _lblRadarOverlayTitle == null || _lblRadarOverlaySubtitle == null || _lnkRadarAbrirPortais == null)
        {
            return;
        }

        if (_userTier != "Avancado")
        {
            _panelRadarOverlay.Visible = false;
            return;
        }

        if (string.IsNullOrWhiteSpace(_savedEmpresaCnpj))
        {
            SetRadarOverlay("Aguarde", "O monitor esta coletando notificacoes e montando o historico da empresa selecionada.", false);
            return;
        }

        if (_radarCompras.Count == 0 && _compraSelecionada == null)
        {
            SetRadarOverlay("Aguarde", "O monitor esta coletando notificacoes e montando o historico da empresa selecionada.", false);
            return;
        }

        if (_compraSelecionada == null)
        {
            SetRadarOverlay("Selecione uma compra", "Os eventos aparecem aqui quando voce escolher um pregao na lista da esquerda.", false);
            return;
        }

        if (GetVisibleRadarMensagemCount() == 0)
        {
            SetRadarOverlay("Sem mensagens", "Essa compra ainda nao possui mensagens exibiveis para o filtro atual.", false);
            return;
        }

        _panelRadarOverlay.Visible = false;
    }

    private void UpdateRadarLoginVisibility()
    {
        if (_panelRadarLoginHost == null || _panelRadarLoginSurface == null)
        {
            return;
        }

        var mostrarLogin = _userTier == "None";
        if (_ultimoEstadoLoginVisivel == mostrarLogin)
        {
            return;
        }

        _ultimoEstadoLoginVisivel = mostrarLogin;
        _panelRadarLoginHost.Visible = mostrarLogin;
        _panelRadarLoginSurface.Visible = mostrarLogin;
        splitRadar.Visible = !mostrarLogin;
        if (_panelRadarDetailHeader != null)
        {
            _panelRadarDetailHeader.Visible = false;
        }
        gridRadarMensagens.Visible = !mostrarLogin;
        if (mostrarLogin)
        {
            _panelRadarLoginSurface.BringToFront();
            LayoutRadarEmbeddedLogin();
        }
        else
        {
            splitRadar.BringToFront();
        }

        _panelRadarToolbar?.BringToFront();
    }

    private void SetRadarOverlay(string title, string subtitle, bool showPortalsLink)
    {
        _panelRadarOverlay!.Visible = true;
        _panelRadarOverlay.BringToFront();
        _lblRadarOverlayTitle!.Text = title;
        _lblRadarOverlaySubtitle!.Text = subtitle;
        _lnkRadarAbrirPortais!.Visible = showPortalsLink;

        var estadoAtual = $"{title} | {subtitle}";
        if (!string.Equals(_ultimoEstadoOverlay, estadoAtual, StringComparison.Ordinal))
        {
            _ultimoEstadoOverlay = estadoAtual;
            LogMonitor("UI", $"Estado do painel de mensagens: {estadoAtual}");
        }

        LayoutRadarOverlay();
    }

    private IEnumerable<DataGridViewRow> GetVisibleRadarCompraRows()
    {
        return gridRadarCompras.Rows.Cast<DataGridViewRow>().Where(row => row.Visible);
    }

    private int GetVisibleRadarMensagemCount()
    {
        return gridRadarMensagens.Rows.Cast<DataGridViewRow>().Count(row => row.Visible);
    }

    private void EnsureRadarSelectionForVisibleRows()
    {
        if (gridRadarCompras.Rows.Count == 0)
        {
            _compraSelecionada = null;
            return;
        }

        var visibleRows = GetVisibleRadarCompraRows().ToList();
        if (visibleRows.Count == 0)
        {
            gridRadarCompras.ClearSelection();
            _compraSelecionada = null;
            return;
        }

        if (_compraSelecionada != null)
        {
            var selectedStillVisible = visibleRows.FirstOrDefault(row =>
                string.Equals(
                    row.Cells["colRadCompId"].Value?.ToString(),
                    _compraSelecionada.AuctionId,
                    StringComparison.Ordinal));

            if (selectedStillVisible != null)
            {
                if (!selectedStillVisible.Selected)
                {
                    _suppressRadarSelectionSync = true;
                    try
                    {
                        gridRadarCompras.ClearSelection();
                        selectedStillVisible.Selected = true;
                        gridRadarCompras.CurrentCell = selectedStillVisible.Cells
                            .Cast<DataGridViewCell>()
                            .FirstOrDefault(cell => cell.Visible);
                    }
                    finally
                    {
                        _suppressRadarSelectionSync = false;
                    }
                }
                return;
            }
        }

        var firstVisibleRow = visibleRows[0];
        _suppressRadarSelectionSync = true;
        try
        {
            gridRadarCompras.ClearSelection();
            firstVisibleRow.Selected = true;
            gridRadarCompras.CurrentCell = firstVisibleRow.Cells
                .Cast<DataGridViewCell>()
                .FirstOrDefault(cell => cell.Visible);
        }
        finally
        {
            _suppressRadarSelectionSync = false;
        }

        SelectRadarCompraByRowIndex(firstVisibleRow.Index, false);
    }

    private void FocusRadarCompraWorkspace()
    {
        tabControlMain.SelectedTab = tabPageRadar;
        EnsureRadarSelectionForVisibleRows();
        if (_compraSelecionada != null)
        {
            gridRadarCompras.Focus();
            return;
        }

        _txtFiltroCompra?.Focus();
        _txtFiltroCompra?.SelectAll();
    }

    private void TxtFiltroCompra_KeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.Enter)
        {
            e.SuppressKeyPress = true;
            ApplyRadarCompraFilter();
            return;
        }

        if (e.KeyCode == Keys.Escape && _txtFiltroCompra != null)
        {
            e.SuppressKeyPress = true;
            _txtFiltroCompra.Clear();
            ApplyRadarCompraFilter();
        }
    }

    private void TxtFiltroMensagem_KeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.Enter)
        {
            e.SuppressKeyPress = true;
            ApplyRadarMensagemFilter();
            return;
        }

        if (e.KeyCode == Keys.Escape && _txtFiltroMensagem != null)
        {
            e.SuppressKeyPress = true;
            _txtFiltroMensagem.Clear();
            ApplyRadarMensagemFilter();
        }
    }

    private void ChkRadarSom_CheckedChanged(object? sender, EventArgs e)
    {
        LogMonitor("CONFIG", $"Som do radar {(_chkRadarSom?.Checked == true ? "ativado" : "desativado")}.");
    }

    private void ChkRadarVisual_CheckedChanged(object? sender, EventArgs e)
    {
        LogMonitor("CONFIG", $"Destaque visual do radar {(_chkRadarVisual?.Checked == true ? "ativado" : "desativado")}.");
        RefreshRadarHighlights();
    }

    private void ChkRadarSuporte_CheckedChanged(object? sender, EventArgs e)
    {
        if (_chkRadarSuporte?.Checked == true)
        {
            ShowSupportAccessGate();
            _chkRadarSuporte.Checked = false;
        }
    }

    private void MenuSuporte_Click(object? sender, EventArgs e)
    {
        ShowSupportAccessGate();
    }

    private void UpdateRadarHealthIndicators()
    {
        if (_panelRadarHealthA == null || _panelRadarHealthB == null)
        {
            return;
        }

        var monitorando = _radarCompras.Count > 0 && btnSyncHistory.Enabled;
        var healthColor = monitorando ? Color.LimeGreen : Color.Firebrick;
        _panelRadarHealthA.BackColor = healthColor;
        _panelRadarHealthB.BackColor = healthColor;
    }

    private void LayoutRadarSurface()
    {
        LayoutRadarToolbar();
        var topOffset = _panelRadarToolbar?.Bottom ?? 0;
        var usableHeight = Math.Max(120, tabPageRadar.ClientSize.Height - topOffset);
        splitRadar.Location = new Point(0, topOffset);
        splitRadar.Size = new Size(tabPageRadar.ClientSize.Width, usableHeight);
        if (_panelRadarLoginSurface != null)
        {
            _panelRadarLoginSurface.Location = new Point(0, topOffset);
            _panelRadarLoginSurface.Size = new Size(tabPageRadar.ClientSize.Width, usableHeight);
        }
        ApplyRadarMessageGridSizing();
        LayoutRadarEmbeddedLogin();
    }

    private void LayoutRadarToolbar()
    {
        if (_panelRadarToolbar == null || _tlpRadarToolbar == null)
        {
            return;
        }

        _panelRadarToolbar.Height = 50;
        var leftPad = _tlpRadarToolbar.Padding.Left;
        var panel2Left = splitRadar.Left + splitRadar.Panel2.Left;
        var splitterCenter = splitRadar.Left + splitRadar.SplitterDistance + (splitRadar.SplitterWidth / 2);
        var dividerGap = 12F;
        var leftZoneWidth = Math.Max(320, panel2Left - leftPad - dividerGap - 6);
        var leftButtonWidth = 78F;
        var leftTotalWidth = 64F;
        var leftLinkWidth = 150F;
        var leftSearchWidth = Math.Max(120F, leftZoneWidth - leftButtonWidth - leftTotalWidth - leftLinkWidth);

        _tlpRadarToolbar.ColumnStyles[0].Width = leftSearchWidth;
        _tlpRadarToolbar.ColumnStyles[1].Width = leftButtonWidth;
        _tlpRadarToolbar.ColumnStyles[2].Width = leftTotalWidth;
        _tlpRadarToolbar.ColumnStyles[3].Width = Math.Max(120F, leftZoneWidth - leftSearchWidth - leftButtonWidth - leftTotalWidth);
        _tlpRadarToolbar.ColumnStyles[4].Width = dividerGap;
        _tlpRadarToolbar.ColumnStyles[5].Width = 200F;
        _tlpRadarToolbar.ColumnStyles[6].Width = 78F;
        _tlpRadarToolbar.ColumnStyles[8].Width = 124F;

        if (_panelRadarToolbarDivider != null)
        {
            _panelRadarToolbarDivider.Location = new Point(Math.Max(0, splitterCenter), 0);
            _panelRadarToolbarDivider.Height = _panelRadarToolbar.ClientSize.Height;
            _panelRadarToolbarDivider.BringToFront();
        }

        if (_panelRadarToolbarLinksLeft != null && _lnkMarcarTodosLidos != null)
        {
            _lnkMarcarTodosLidos.Location = new Point(0, 3);
        }
        if (_panelRadarToolbarLinksRight != null && _lnkMarcarCompraLida != null)
        {
            _lnkMarcarCompraLida.Location = new Point(
                Math.Max(12, _panelRadarToolbarLinksRight.ClientSize.Width - _lnkMarcarCompraLida.Width - 12),
                3);
        }
    }

    private void EnableDoubleBuffering(Control? control)
    {
        if (control == null)
        {
            return;
        }

        typeof(Control)
            .GetProperty("DoubleBuffered", BindingFlags.Instance | BindingFlags.NonPublic)
            ?.SetValue(control, true, null);
    }

    private void StyleToolbarCheck(CheckBox check)
    {
        check.Font = new Font("Segoe UI", 8.75F);
        check.ForeColor = RadarText;
        check.BackColor = Color.Transparent;
        check.Margin = new Padding(0, 1, 10, 0);
        check.Padding = new Padding(0);
    }

    private void StyleToolbarButton(Button button, string text)
    {
        button.Text = text;
        button.Dock = DockStyle.Fill;
        button.FlatStyle = FlatStyle.Flat;
        button.FlatAppearance.BorderColor = Color.FromArgb(188, 198, 212);
        button.FlatAppearance.MouseOverBackColor = Color.FromArgb(236, 242, 255);
        button.FlatAppearance.MouseDownBackColor = Color.FromArgb(220, 232, 255);
        button.BackColor = Color.White;
        button.ForeColor = RadarText;
        button.Font = new Font("Segoe UI Semibold", 8.75F, FontStyle.Bold);
        button.Margin = new Padding(0);
        button.MinimumSize = new Size(78, 22);
    }

    private Panel CreateHealthDot()
    {
        return new Panel
        {
            Size = new Size(11, 11),
            BackColor = Color.Firebrick,
            BorderStyle = BorderStyle.FixedSingle,
            Margin = new Padding(0, 4, 6, 0)
        };
    }

    private LinkLabel CreateToolbarLink(string text, Action onClick)
    {
        var link = new LinkLabel
        {
            AutoSize = true,
            Font = new Font("Segoe UI", 8.5F),
            Text = text,
            LinkColor = RadarPrimary,
            ActiveLinkColor = RadarPrimaryDark,
            VisitedLinkColor = RadarPrimary,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        link.LinkClicked += (_, _) => onClick();
        return link;
    }

    private void BtnPesquisarCompra_Click(object? sender, EventArgs e)
    {
        ApplyRadarCompraFilter();
    }

    private void BtnPesquisarMensagem_Click(object? sender, EventArgs e)
    {
        ApplyRadarMensagemFilter();
    }

    private void PanelRadarToolbarLinksRight_Resize(object? sender, EventArgs e)
    {
        if (_panelRadarToolbarLinksRight != null && _lnkMarcarCompraLida != null)
        {
            _lnkMarcarCompraLida.Location = new Point(
                Math.Max(12, _panelRadarToolbarLinksRight.ClientSize.Width - _lnkMarcarCompraLida.Width - 12),
                3);
        }
    }
}
