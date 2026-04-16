namespace Licitacheck_Robot
{
    partial class Form1
    {
        private System.ComponentModel.IContainer components = null;

        protected override void Dispose(bool disposing)
        {
            if (disposing && (components != null))
            {
                components.Dispose();
            }
            base.Dispose(disposing);
        }

        private void InitializeComponent()
        {
            this.components = new System.ComponentModel.Container();
            this.tabControlMain = new System.Windows.Forms.TabControl();
            this.tabPageSaas = new System.Windows.Forms.TabPage();
            this.tabPageMenuPrata = new System.Windows.Forms.TabPage();
            this.tabPageRadar = new System.Windows.Forms.TabPage();
            this.tabPageDisputa = new System.Windows.Forms.TabPage();

            this.menuStripBlue = new System.Windows.Forms.MenuStrip();
            this.menuEmpresas = new System.Windows.Forms.ToolStripMenuItem();
            this.menuUsuarios = new System.Windows.Forms.ToolStripMenuItem();
            this.menuAlterarSenha = new System.Windows.Forms.ToolStripMenuItem();
            this.menuSair = new System.Windows.Forms.ToolStripMenuItem();

            this.panelSaasHost = new System.Windows.Forms.Panel();
            this.panelSaasHeader = new System.Windows.Forms.Panel();
            this.lblSaasTitulo = new System.Windows.Forms.Label();
            this.lblSaasDescricao = new System.Windows.Forms.Label();
            this.panelLicitacheckLock = new System.Windows.Forms.GroupBox();
            this.labelSaasEmail = new System.Windows.Forms.Label();
            this.textBoxSaasEmail = new System.Windows.Forms.TextBox();
            this.labelSaasSenha = new System.Windows.Forms.Label();
            this.textBoxSaasSenha = new System.Windows.Forms.TextBox();
            this.buttonSaasLogin = new System.Windows.Forms.Button();
            this.checkBoxSaveCredentials = new System.Windows.Forms.CheckBox();

            this.panelBarraSelecao = new System.Windows.Forms.Panel();
            this.toolbarLayout = new System.Windows.Forms.TableLayoutPanel();
            this.labelEmpresaCima = new System.Windows.Forms.Label();
            this.comboBoxPortalToolbar = new System.Windows.Forms.ComboBox();
            this.buttonLigarPortal = new System.Windows.Forms.Button();
            this.webView = new Microsoft.Web.WebView2.WinForms.WebView2();

            this.panelRadarTop = new System.Windows.Forms.Panel();
            this.radarTopLayout = new System.Windows.Forms.TableLayoutPanel();
            this.lblRadarStatus = new System.Windows.Forms.Label();
            this.btnSyncHistory = new System.Windows.Forms.Button();
            this.btnTestRadar = new System.Windows.Forms.Button();
            this.splitRadar = new System.Windows.Forms.SplitContainer();
            this.gridRadarCompras = new System.Windows.Forms.DataGridView();
            this.gridRadarMensagens = new System.Windows.Forms.DataGridView();

            this.panelControlesDisputa = new System.Windows.Forms.Panel();
            this.disputaTopLayout = new System.Windows.Forms.TableLayoutPanel();
            this.btnIniciarLances = new System.Windows.Forms.Button();
            this.lblDesconto = new System.Windows.Forms.Label();
            this.cmbTipoDesconto = new System.Windows.Forms.ComboBox();
            this.lblDecimais = new System.Windows.Forms.Label();
            this.cmbDecimais = new System.Windows.Forms.ComboBox();
            this.chkDispAutomatica = new System.Windows.Forms.CheckBox();
            this.gridDisputas = new System.Windows.Forms.DataGridView();
            this.colDispItem = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispObjeto = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispMelhor = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispMinha = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispValorMinimo = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispDescontoMin = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispDescontoMax = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispIntervaloMin = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colDispStatus = new System.Windows.Forms.DataGridViewTextBoxColumn();

            ((System.ComponentModel.ISupportInitialize)(this.webView)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.splitRadar)).BeginInit();
            this.splitRadar.Panel1.SuspendLayout();
            this.splitRadar.Panel2.SuspendLayout();
            this.splitRadar.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.gridRadarCompras)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.gridRadarMensagens)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.gridDisputas)).BeginInit();
            this.tabControlMain.SuspendLayout();
            this.tabPageSaas.SuspendLayout();
            this.panelSaasHost.SuspendLayout();
            this.panelSaasHeader.SuspendLayout();
            this.panelLicitacheckLock.SuspendLayout();
            this.tabPageMenuPrata.SuspendLayout();
            this.panelBarraSelecao.SuspendLayout();
            this.toolbarLayout.SuspendLayout();
            this.tabPageRadar.SuspendLayout();
            this.panelRadarTop.SuspendLayout();
            this.radarTopLayout.SuspendLayout();
            this.tabPageDisputa.SuspendLayout();
            this.panelControlesDisputa.SuspendLayout();
            this.disputaTopLayout.SuspendLayout();
            this.SuspendLayout();

            // 
            // tabControlMain
            // 
            this.tabControlMain.Controls.Add(this.tabPageSaas);
            this.tabControlMain.Controls.Add(this.tabPageMenuPrata);
            this.tabControlMain.Controls.Add(this.tabPageRadar);
            this.tabControlMain.Controls.Add(this.tabPageDisputa);
            this.tabControlMain.Dock = System.Windows.Forms.DockStyle.Fill;
            this.tabControlMain.Location = new System.Drawing.Point(0, 0);
            this.tabControlMain.Name = "tabControlMain";
            this.tabControlMain.SelectedIndex = 0;
            this.tabControlMain.Size = new System.Drawing.Size(1280, 800);
            this.tabControlMain.TabIndex = 0;

            // 
            // tabPageSaas
            // 
            this.tabPageSaas.BackColor = System.Drawing.Color.FromArgb(245, 247, 250);
            this.tabPageSaas.Controls.Add(this.panelSaasHost);
            this.tabPageSaas.Location = new System.Drawing.Point(4, 24);
            this.tabPageSaas.Name = "tabPageSaas";
            this.tabPageSaas.Padding = new System.Windows.Forms.Padding(0);
            this.tabPageSaas.Size = new System.Drawing.Size(1272, 772);
            this.tabPageSaas.TabIndex = 0;
            this.tabPageSaas.Text = "Acesso Licitacheck";

            // 
            // panelSaasHost
            // 
            this.panelSaasHost.Controls.Add(this.panelLicitacheckLock);
            this.panelSaasHost.Controls.Add(this.panelSaasHeader);
            this.panelSaasHost.Dock = System.Windows.Forms.DockStyle.Fill;
            this.panelSaasHost.Location = new System.Drawing.Point(0, 0);
            this.panelSaasHost.Name = "panelSaasHost";
            this.panelSaasHost.Padding = new System.Windows.Forms.Padding(24);
            this.panelSaasHost.Size = new System.Drawing.Size(1272, 772);
            this.panelSaasHost.TabIndex = 0;
            this.panelSaasHost.Resize += (s, e) =>
            {
                this.panelSaasHeader.Left = (this.panelSaasHost.ClientSize.Width - this.panelSaasHeader.Width) / 2;
                this.panelSaasHeader.Top = System.Math.Max(70, (this.panelSaasHost.ClientSize.Height - this.panelLicitacheckLock.Height) / 2 - 110);
                this.panelLicitacheckLock.Left = (this.panelSaasHost.ClientSize.Width - this.panelLicitacheckLock.Width) / 2;
                this.panelLicitacheckLock.Top = (this.panelSaasHost.ClientSize.Height - this.panelLicitacheckLock.Height) / 2;
            };

            // 
            // panelSaasHeader
            // 
            this.panelSaasHeader.Controls.Add(this.lblSaasDescricao);
            this.panelSaasHeader.Controls.Add(this.lblSaasTitulo);
            this.panelSaasHeader.Location = new System.Drawing.Point(0, 0);
            this.panelSaasHeader.Name = "panelSaasHeader";
            this.panelSaasHeader.Size = new System.Drawing.Size(600, 90);
            this.panelSaasHeader.TabIndex = 1;

            // 
            // lblSaasTitulo
            // 
            this.lblSaasTitulo.Dock = System.Windows.Forms.DockStyle.Top;
            this.lblSaasTitulo.Font = new System.Drawing.Font("Segoe UI", 18F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.lblSaasTitulo.ForeColor = System.Drawing.Color.FromArgb(28, 57, 99);
            this.lblSaasTitulo.Location = new System.Drawing.Point(0, 0);
            this.lblSaasTitulo.Name = "lblSaasTitulo";
            this.lblSaasTitulo.Size = new System.Drawing.Size(600, 42);
            this.lblSaasTitulo.TabIndex = 0;
            this.lblSaasTitulo.Text = "Acesso Licitacheck";
            this.lblSaasTitulo.TextAlign = System.Drawing.ContentAlignment.MiddleCenter;

            // 
            // lblSaasDescricao
            // 
            this.lblSaasDescricao.Dock = System.Windows.Forms.DockStyle.Top;
            this.lblSaasDescricao.Font = new System.Drawing.Font("Segoe UI", 9.5F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point);
            this.lblSaasDescricao.ForeColor = System.Drawing.Color.FromArgb(86, 98, 115);
            this.lblSaasDescricao.Location = new System.Drawing.Point(0, 42);
            this.lblSaasDescricao.Name = "lblSaasDescricao";
            this.lblSaasDescricao.Padding = new System.Windows.Forms.Padding(20, 0, 20, 0);
            this.lblSaasDescricao.Size = new System.Drawing.Size(600, 42);
            this.lblSaasDescricao.TabIndex = 1;
            this.lblSaasDescricao.Text = "Entre com o usuário do cliente para iniciar o monitoramento e liberar o uso do robô sem abrir telas separadas.";
            this.lblSaasDescricao.TextAlign = System.Drawing.ContentAlignment.MiddleCenter;

            // 
            // panelLicitacheckLock
            // 
            this.panelLicitacheckLock.Anchor = System.Windows.Forms.AnchorStyles.None;
            this.panelLicitacheckLock.BackColor = System.Drawing.Color.White;
            this.panelLicitacheckLock.Controls.Add(this.buttonSaasLogin);
            this.panelLicitacheckLock.Controls.Add(this.textBoxSaasSenha);
            this.panelLicitacheckLock.Controls.Add(this.labelSaasSenha);
            this.panelLicitacheckLock.Controls.Add(this.textBoxSaasEmail);
            this.panelLicitacheckLock.Controls.Add(this.labelSaasEmail);
            this.panelLicitacheckLock.Controls.Add(this.checkBoxSaveCredentials);
            this.panelLicitacheckLock.FlatStyle = System.Windows.Forms.FlatStyle.Flat;
            this.panelLicitacheckLock.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.panelLicitacheckLock.ForeColor = System.Drawing.Color.FromArgb(28, 57, 99);
            this.panelLicitacheckLock.Location = new System.Drawing.Point(426, 236);
            this.panelLicitacheckLock.Name = "panelLicitacheckLock";
            this.panelLicitacheckLock.Padding = new System.Windows.Forms.Padding(16);
            this.panelLicitacheckLock.Size = new System.Drawing.Size(420, 240);
            this.panelLicitacheckLock.TabIndex = 0;
            this.panelLicitacheckLock.TabStop = false;
            this.panelLicitacheckLock.Text = "Área restrita do assinante";

            // 
            // labelSaasEmail
            // 
            this.labelSaasEmail.AutoSize = true;
            this.labelSaasEmail.Font = new System.Drawing.Font("Segoe UI", 9.75F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point);
            this.labelSaasEmail.ForeColor = System.Drawing.Color.FromArgb(58, 68, 84);
            this.labelSaasEmail.Location = new System.Drawing.Point(30, 63);
            this.labelSaasEmail.Name = "labelSaasEmail";
            this.labelSaasEmail.Size = new System.Drawing.Size(70, 17);
            this.labelSaasEmail.TabIndex = 0;
            this.labelSaasEmail.Text = "E-mail app";

            // 
            // textBoxSaasEmail
            // 
            this.textBoxSaasEmail.BorderStyle = System.Windows.Forms.BorderStyle.FixedSingle;
            this.textBoxSaasEmail.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point);
            this.textBoxSaasEmail.Location = new System.Drawing.Point(130, 58);
            this.textBoxSaasEmail.Name = "textBoxSaasEmail";
            this.textBoxSaasEmail.Size = new System.Drawing.Size(220, 25);
            this.textBoxSaasEmail.TabIndex = 1;
            this.textBoxSaasEmail.Text = "admin@licitacheck.com.br";

            // 
            // labelSaasSenha
            // 
            this.labelSaasSenha.AutoSize = true;
            this.labelSaasSenha.Font = new System.Drawing.Font("Segoe UI", 9.75F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point);
            this.labelSaasSenha.ForeColor = System.Drawing.Color.FromArgb(58, 68, 84);
            this.labelSaasSenha.Location = new System.Drawing.Point(30, 113);
            this.labelSaasSenha.Name = "labelSaasSenha";
            this.labelSaasSenha.Size = new System.Drawing.Size(71, 17);
            this.labelSaasSenha.TabIndex = 2;
            this.labelSaasSenha.Text = "Senha app";

            // 
            // textBoxSaasSenha
            // 
            this.textBoxSaasSenha.BorderStyle = System.Windows.Forms.BorderStyle.FixedSingle;
            this.textBoxSaasSenha.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point);
            this.textBoxSaasSenha.Location = new System.Drawing.Point(130, 108);
            this.textBoxSaasSenha.Name = "textBoxSaasSenha";
            this.textBoxSaasSenha.PasswordChar = '*';
            this.textBoxSaasSenha.Size = new System.Drawing.Size(220, 25);
            this.textBoxSaasSenha.TabIndex = 3;

            // 
            // buttonSaasLogin
            // 
            this.buttonSaasLogin.BackColor = System.Drawing.Color.FromArgb(0, 102, 204);
            this.buttonSaasLogin.Cursor = System.Windows.Forms.Cursors.Hand;
            this.buttonSaasLogin.FlatAppearance.BorderSize = 0;
            this.buttonSaasLogin.FlatStyle = System.Windows.Forms.FlatStyle.Flat;
            this.buttonSaasLogin.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.buttonSaasLogin.ForeColor = System.Drawing.Color.White;
            this.buttonSaasLogin.Location = new System.Drawing.Point(135, 170);
            this.buttonSaasLogin.Name = "buttonSaasLogin";
            this.buttonSaasLogin.Size = new System.Drawing.Size(150, 35);
            this.buttonSaasLogin.TabIndex = 5;
            this.buttonSaasLogin.Text = "Liberar robô";
            this.buttonSaasLogin.UseVisualStyleBackColor = false;
            this.buttonSaasLogin.Click += new System.EventHandler(this.buttonSaasLogin_Click);

            // 
            // checkBoxSaveCredentials
            // 
            this.checkBoxSaveCredentials.AutoSize = true;
            this.checkBoxSaveCredentials.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point);
            this.checkBoxSaveCredentials.ForeColor = System.Drawing.Color.FromArgb(58, 68, 84);
            this.checkBoxSaveCredentials.Location = new System.Drawing.Point(130, 140);
            this.checkBoxSaveCredentials.Name = "checkBoxSaveCredentials";
            this.checkBoxSaveCredentials.Size = new System.Drawing.Size(117, 19);
            this.checkBoxSaveCredentials.TabIndex = 4;
            this.checkBoxSaveCredentials.Text = "Lembrar de mim";
            this.checkBoxSaveCredentials.UseVisualStyleBackColor = true;

            // 
            // tabPageMenuPrata
            // 
            this.tabPageMenuPrata.BackColor = System.Drawing.SystemColors.Control;
            this.tabPageMenuPrata.Controls.Add(this.webView);
            this.tabPageMenuPrata.Controls.Add(this.panelBarraSelecao);
            this.tabPageMenuPrata.Controls.Add(this.menuStripBlue);
            this.tabPageMenuPrata.Location = new System.Drawing.Point(4, 24);
            this.tabPageMenuPrata.Name = "tabPageMenuPrata";
            this.tabPageMenuPrata.Padding = new System.Windows.Forms.Padding(0);
            this.tabPageMenuPrata.Size = new System.Drawing.Size(1272, 772);
            this.tabPageMenuPrata.TabIndex = 1;
            this.tabPageMenuPrata.Text = "Suas Empresas/Portais";

            // 
            // menuStripBlue
            // 
            this.menuStripBlue.BackColor = System.Drawing.Color.FromArgb(0, 102, 204);
            this.menuStripBlue.ForeColor = System.Drawing.Color.White;
            this.menuStripBlue.Items.AddRange(new System.Windows.Forms.ToolStripItem[] {
            this.menuEmpresas,
            this.menuUsuarios,
            this.menuAlterarSenha,
            this.menuSair});
            this.menuStripBlue.Location = new System.Drawing.Point(0, 0);
            this.menuStripBlue.Name = "menuStripBlue";
            this.menuStripBlue.Padding = new System.Windows.Forms.Padding(10, 2, 0, 2);
            this.menuStripBlue.Size = new System.Drawing.Size(1272, 28);
            this.menuStripBlue.TabIndex = 0;
            this.menuStripBlue.Text = "menuStripBlue";

            // 
            // menuEmpresas
            // 
            this.menuEmpresas.ForeColor = System.Drawing.Color.White;
            this.menuEmpresas.Name = "menuEmpresas";
            this.menuEmpresas.Padding = new System.Windows.Forms.Padding(8, 2, 8, 2);
            this.menuEmpresas.Size = new System.Drawing.Size(83, 24);
            this.menuEmpresas.Text = "Empresas";
            this.menuEmpresas.Click += new System.EventHandler(this.menuEmpresas_Click);

            // 
            // menuUsuarios
            // 
            this.menuUsuarios.ForeColor = System.Drawing.Color.White;
            this.menuUsuarios.Name = "menuUsuarios";
            this.menuUsuarios.Padding = new System.Windows.Forms.Padding(8, 2, 8, 2);
            this.menuUsuarios.Size = new System.Drawing.Size(76, 24);
            this.menuUsuarios.Text = "Usuários";

            // 
            // menuAlterarSenha
            // 
            this.menuAlterarSenha.ForeColor = System.Drawing.Color.White;
            this.menuAlterarSenha.Name = "menuAlterarSenha";
            this.menuAlterarSenha.Padding = new System.Windows.Forms.Padding(8, 2, 8, 2);
            this.menuAlterarSenha.Size = new System.Drawing.Size(130, 24);
            this.menuAlterarSenha.Text = "Alteração de senha";

            // 
            // menuSair
            // 
            this.menuSair.Alignment = System.Windows.Forms.ToolStripItemAlignment.Right;
            this.menuSair.ForeColor = System.Drawing.Color.White;
            this.menuSair.Name = "menuSair";
            this.menuSair.Padding = new System.Windows.Forms.Padding(8, 2, 8, 2);
            this.menuSair.Size = new System.Drawing.Size(50, 24);
            this.menuSair.Text = "Sair";

            // 
            // panelBarraSelecao
            // 
            this.panelBarraSelecao.BackColor = System.Drawing.Color.WhiteSmoke;
            this.panelBarraSelecao.Controls.Add(this.toolbarLayout);
            this.panelBarraSelecao.Dock = System.Windows.Forms.DockStyle.Top;
            this.panelBarraSelecao.Location = new System.Drawing.Point(0, 28);
            this.panelBarraSelecao.Name = "panelBarraSelecao";
            this.panelBarraSelecao.Padding = new System.Windows.Forms.Padding(10, 6, 10, 6);
            this.panelBarraSelecao.Size = new System.Drawing.Size(1272, 48);
            this.panelBarraSelecao.TabIndex = 1;

            // 
            // toolbarLayout
            // 
            this.toolbarLayout.ColumnCount = 4;
            this.toolbarLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 130F));
            this.toolbarLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.toolbarLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 120F));
            this.toolbarLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 10F));
            this.toolbarLayout.Controls.Add(this.labelEmpresaCima, 0, 0);
            this.toolbarLayout.Controls.Add(this.comboBoxPortalToolbar, 1, 0);
            this.toolbarLayout.Controls.Add(this.buttonLigarPortal, 2, 0);
            this.toolbarLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.toolbarLayout.Location = new System.Drawing.Point(10, 6);
            this.toolbarLayout.Name = "toolbarLayout";
            this.toolbarLayout.RowCount = 1;
            this.toolbarLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.toolbarLayout.Size = new System.Drawing.Size(1252, 36);
            this.toolbarLayout.TabIndex = 0;

            // 
            // labelEmpresaCima
            // 
            this.labelEmpresaCima.Anchor = System.Windows.Forms.AnchorStyles.Left;
            this.labelEmpresaCima.AutoSize = true;
            this.labelEmpresaCima.Font = new System.Drawing.Font("Segoe UI", 9.5F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.labelEmpresaCima.ForeColor = System.Drawing.Color.FromArgb(58, 68, 84);
            this.labelEmpresaCima.Location = new System.Drawing.Point(3, 9);
            this.labelEmpresaCima.Name = "labelEmpresaCima";
            this.labelEmpresaCima.Size = new System.Drawing.Size(116, 17);
            this.labelEmpresaCima.TabIndex = 0;
            this.labelEmpresaCima.Text = "Empresa (salva):";

            // 
            // comboBoxPortalToolbar
            // 
            this.comboBoxPortalToolbar.Anchor = ((System.Windows.Forms.AnchorStyles)((System.Windows.Forms.AnchorStyles.Left | System.Windows.Forms.AnchorStyles.Right)));
            this.comboBoxPortalToolbar.DropDownStyle = System.Windows.Forms.ComboBoxStyle.DropDownList;
            this.comboBoxPortalToolbar.Font = new System.Drawing.Font("Segoe UI", 9.5F, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Point);
            this.comboBoxPortalToolbar.FormattingEnabled = true;
            this.comboBoxPortalToolbar.Location = new System.Drawing.Point(133, 5);
            this.comboBoxPortalToolbar.Name = "comboBoxPortalToolbar";
            this.comboBoxPortalToolbar.Size = new System.Drawing.Size(986, 25);
            this.comboBoxPortalToolbar.TabIndex = 1;

            // 
            // buttonLigarPortal
            // 
            this.buttonLigarPortal.Anchor = System.Windows.Forms.AnchorStyles.None;
            this.buttonLigarPortal.BackColor = System.Drawing.Color.FromArgb(0, 102, 204);
            this.buttonLigarPortal.Cursor = System.Windows.Forms.Cursors.Hand;
            this.buttonLigarPortal.FlatAppearance.BorderSize = 0;
            this.buttonLigarPortal.FlatStyle = System.Windows.Forms.FlatStyle.Flat;
            this.buttonLigarPortal.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.buttonLigarPortal.ForeColor = System.Drawing.Color.White;
            this.buttonLigarPortal.Location = new System.Drawing.Point(1130, 4);
            this.buttonLigarPortal.Name = "buttonLigarPortal";
            this.buttonLigarPortal.Size = new System.Drawing.Size(100, 28);
            this.buttonLigarPortal.TabIndex = 2;
            this.buttonLigarPortal.Text = "Selecionar";
            this.buttonLigarPortal.UseVisualStyleBackColor = false;
            this.buttonLigarPortal.Click += new System.EventHandler(this.buttonLigarPortal_Click);

            // 
            // webView
            // 
            this.webView.AllowExternalDrop = true;
            this.webView.CreationProperties = null;
            this.webView.DefaultBackgroundColor = System.Drawing.Color.White;
            this.webView.Dock = System.Windows.Forms.DockStyle.Fill;
            this.webView.Location = new System.Drawing.Point(0, 76);
            this.webView.Name = "webView";
            this.webView.Size = new System.Drawing.Size(1272, 696);
            this.webView.TabIndex = 2;
            this.webView.ZoomFactor = 1D;

            // 
            // tabPageRadar
            // 
            this.tabPageRadar.BackColor = System.Drawing.SystemColors.Control;
            this.tabPageRadar.Controls.Add(this.splitRadar);
            this.tabPageRadar.Controls.Add(this.panelRadarTop);
            this.tabPageRadar.Location = new System.Drawing.Point(4, 24);
            this.tabPageRadar.Name = "tabPageRadar";
            this.tabPageRadar.Padding = new System.Windows.Forms.Padding(0);
            this.tabPageRadar.Size = new System.Drawing.Size(1272, 772);
            this.tabPageRadar.TabIndex = 2;
            this.tabPageRadar.Text = "Radar de Monitoramento";

            // 
            // panelRadarTop
            // 
            this.panelRadarTop.BackColor = System.Drawing.Color.WhiteSmoke;
            this.panelRadarTop.Controls.Add(this.radarTopLayout);
            this.panelRadarTop.Dock = System.Windows.Forms.DockStyle.Top;
            this.panelRadarTop.Location = new System.Drawing.Point(0, 0);
            this.panelRadarTop.Name = "panelRadarTop";
            this.panelRadarTop.Padding = new System.Windows.Forms.Padding(10, 6, 10, 6);
            this.panelRadarTop.Size = new System.Drawing.Size(1272, 48);
            this.panelRadarTop.TabIndex = 0;

            // 
            // radarTopLayout
            // 
            this.radarTopLayout.ColumnCount = 4;
            this.radarTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.radarTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 170F));
            this.radarTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 130F));
            this.radarTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 10F));
            this.radarTopLayout.Controls.Add(this.lblRadarStatus, 0, 0);
            this.radarTopLayout.Controls.Add(this.btnSyncHistory, 1, 0);
            this.radarTopLayout.Controls.Add(this.btnTestRadar, 2, 0);
            this.radarTopLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.radarTopLayout.Location = new System.Drawing.Point(10, 6);
            this.radarTopLayout.Name = "radarTopLayout";
            this.radarTopLayout.RowCount = 1;
            this.radarTopLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.radarTopLayout.Size = new System.Drawing.Size(1252, 36);
            this.radarTopLayout.TabIndex = 0;

            // 
            // lblRadarStatus
            // 
            this.lblRadarStatus.Anchor = System.Windows.Forms.AnchorStyles.Left;
            this.lblRadarStatus.AutoSize = true;
            this.lblRadarStatus.Font = new System.Drawing.Font("Segoe UI", 11.5F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.lblRadarStatus.ForeColor = System.Drawing.Color.DarkGreen;
            this.lblRadarStatus.Location = new System.Drawing.Point(3, 7);
            this.lblRadarStatus.Name = "lblRadarStatus";
            this.lblRadarStatus.Size = new System.Drawing.Size(337, 21);
            this.lblRadarStatus.TabIndex = 0;
            this.lblRadarStatus.Text = "📡 RADAR: MONITORAMENTO GLOBAL ATIVO";

            // 
            // btnSyncHistory
            // 
            this.btnSyncHistory.Anchor = System.Windows.Forms.AnchorStyles.None;
            this.btnSyncHistory.BackColor = System.Drawing.Color.AliceBlue;
            this.btnSyncHistory.Cursor = System.Windows.Forms.Cursors.Hand;
            this.btnSyncHistory.FlatStyle = System.Windows.Forms.FlatStyle.Flat;
            this.btnSyncHistory.Font = new System.Drawing.Font("Segoe UI", 8.5F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.btnSyncHistory.Location = new System.Drawing.Point(946, 5);
            this.btnSyncHistory.Name = "btnSyncHistory";
            this.btnSyncHistory.Size = new System.Drawing.Size(150, 26);
            this.btnSyncHistory.TabIndex = 1;
            this.btnSyncHistory.Text = "🔄 Sincronizar histórico";
            this.btnSyncHistory.UseVisualStyleBackColor = false;
            this.btnSyncHistory.Click += new System.EventHandler(this.btnSyncHistory_Click);

            // 
            // btnTestRadar
            // 
            this.btnTestRadar.Anchor = System.Windows.Forms.AnchorStyles.None;
            this.btnTestRadar.BackColor = System.Drawing.Color.PaleGoldenrod;
            this.btnTestRadar.Cursor = System.Windows.Forms.Cursors.Hand;
            this.btnTestRadar.FlatStyle = System.Windows.Forms.FlatStyle.Flat;
            this.btnTestRadar.Font = new System.Drawing.Font("Segoe UI", 8.5F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.btnTestRadar.Location = new System.Drawing.Point(1111, 5);
            this.btnTestRadar.Name = "btnTestRadar";
            this.btnTestRadar.Size = new System.Drawing.Size(120, 26);
            this.btnTestRadar.TabIndex = 2;
            this.btnTestRadar.Text = "🧪 Testar alerta";
            this.btnTestRadar.UseVisualStyleBackColor = false;
            this.btnTestRadar.Click += new System.EventHandler(this.btnTestRadar_Click);

            // 
            // splitRadar
            // 
            this.splitRadar.Dock = System.Windows.Forms.DockStyle.Fill;
            this.splitRadar.Location = new System.Drawing.Point(0, 48);
            this.splitRadar.Name = "splitRadar";
            this.splitRadar.Panel1.Controls.Add(this.gridRadarCompras);
            this.splitRadar.Panel2.Controls.Add(this.gridRadarMensagens);
            this.splitRadar.Size = new System.Drawing.Size(1272, 724);
            this.splitRadar.SplitterDistance = 420;
            this.splitRadar.TabIndex = 1;

            // 
            // gridRadarCompras
            // 
            this.gridRadarCompras.AllowUserToAddRows = false;
            this.gridRadarCompras.AllowUserToDeleteRows = false;
            this.gridRadarCompras.AutoSizeColumnsMode = System.Windows.Forms.DataGridViewAutoSizeColumnsMode.None;
            this.gridRadarCompras.BackgroundColor = System.Drawing.Color.White;
            this.gridRadarCompras.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridRadarCompras.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompId", Visible = false },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompComprador", HeaderText = "Comprador", Width = 185, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompNum", HeaderText = "Compra", Width = 96, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompTipo", HeaderText = "Tipo", Width = 74, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompPortal", HeaderText = "Portal", Width = 60, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompUltLeitura", HeaderText = "Últ. leitura", Width = 114, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompOrgao", HeaderText = "Órgão", Visible = false, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadCompStatus", HeaderText = "Status", Visible = false, ReadOnly = true }
            });
            this.gridRadarCompras.Dock = System.Windows.Forms.DockStyle.Fill;
            this.gridRadarCompras.EditMode = System.Windows.Forms.DataGridViewEditMode.EditProgrammatically;
            this.gridRadarCompras.Location = new System.Drawing.Point(0, 0);
            this.gridRadarCompras.MultiSelect = false;
            this.gridRadarCompras.Name = "gridRadarCompras";
            this.gridRadarCompras.ReadOnly = true;
            this.gridRadarCompras.RowHeadersVisible = false;
            this.gridRadarCompras.SelectionMode = System.Windows.Forms.DataGridViewSelectionMode.FullRowSelect;
            this.gridRadarCompras.Size = new System.Drawing.Size(420, 724);
            this.gridRadarCompras.TabIndex = 0;
            this.gridRadarCompras.CellClick += new System.Windows.Forms.DataGridViewCellEventHandler(this.gridRadarCompras_CellClick);
            this.gridRadarCompras.SelectionChanged += new System.EventHandler(this.gridRadarCompras_SelectionChanged);

            // 
            // gridRadarMensagens
            // 
            this.gridRadarMensagens.AllowUserToAddRows = false;
            this.gridRadarMensagens.AllowUserToDeleteRows = false;
            this.gridRadarMensagens.BackgroundColor = System.Drawing.Color.White;
            this.gridRadarMensagens.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridRadarMensagens.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadMsgItem", HeaderText = "Item", Width = 54, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadMsgDataHora", HeaderText = "Data/Hora", Width = 126, ReadOnly = true },
            new System.Windows.Forms.DataGridViewTextBoxColumn() { Name = "colRadMsgTexto", HeaderText = "Mensagem", AutoSizeMode = System.Windows.Forms.DataGridViewAutoSizeColumnMode.Fill, ReadOnly = true }
            });
            this.gridRadarMensagens.Dock = System.Windows.Forms.DockStyle.Fill;
            this.gridRadarMensagens.EditMode = System.Windows.Forms.DataGridViewEditMode.EditProgrammatically;
            this.gridRadarMensagens.Location = new System.Drawing.Point(0, 0);
            this.gridRadarMensagens.Name = "gridRadarMensagens";
            this.gridRadarMensagens.ReadOnly = true;
            this.gridRadarMensagens.RowHeadersVisible = false;
            this.gridRadarMensagens.Size = new System.Drawing.Size(848, 724);
            this.gridRadarMensagens.TabIndex = 0;

            // 
            // tabPageDisputa
            // 
            this.tabPageDisputa.BackColor = System.Drawing.SystemColors.Control;
            this.tabPageDisputa.Controls.Add(this.gridDisputas);
            this.tabPageDisputa.Controls.Add(this.panelControlesDisputa);
            this.tabPageDisputa.Location = new System.Drawing.Point(4, 24);
            this.tabPageDisputa.Name = "tabPageDisputa";
            this.tabPageDisputa.Padding = new System.Windows.Forms.Padding(0);
            this.tabPageDisputa.Size = new System.Drawing.Size(1272, 772);
            this.tabPageDisputa.TabIndex = 3;
            this.tabPageDisputa.Text = "Painel de Lances";

            // 
            // panelControlesDisputa
            // 
            this.panelControlesDisputa.BackColor = System.Drawing.Color.WhiteSmoke;
            this.panelControlesDisputa.Controls.Add(this.disputaTopLayout);
            this.panelControlesDisputa.Dock = System.Windows.Forms.DockStyle.Top;
            this.panelControlesDisputa.Location = new System.Drawing.Point(0, 0);
            this.panelControlesDisputa.Name = "panelControlesDisputa";
            this.panelControlesDisputa.Padding = new System.Windows.Forms.Padding(10, 6, 10, 6);
            this.panelControlesDisputa.Size = new System.Drawing.Size(1272, 50);
            this.panelControlesDisputa.TabIndex = 0;

            // 
            // disputaTopLayout
            // 
            this.disputaTopLayout.ColumnCount = 8;
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 95F));
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 85F));
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 70F));
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 95F));
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 85F));
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 160F));
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.disputaTopLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 10F));
            this.disputaTopLayout.Controls.Add(this.btnIniciarLances, 0, 0);
            this.disputaTopLayout.Controls.Add(this.lblDesconto, 1, 0);
            this.disputaTopLayout.Controls.Add(this.cmbTipoDesconto, 2, 0);
            this.disputaTopLayout.Controls.Add(this.lblDecimais, 3, 0);
            this.disputaTopLayout.Controls.Add(this.cmbDecimais, 4, 0);
            this.disputaTopLayout.Controls.Add(this.chkDispAutomatica, 5, 0);
            this.disputaTopLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.disputaTopLayout.Location = new System.Drawing.Point(10, 6);
            this.disputaTopLayout.Name = "disputaTopLayout";
            this.disputaTopLayout.RowCount = 1;
            this.disputaTopLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.disputaTopLayout.Size = new System.Drawing.Size(1252, 38);
            this.disputaTopLayout.TabIndex = 0;

            // 
            // btnIniciarLances
            // 
            this.btnIniciarLances.Anchor = System.Windows.Forms.AnchorStyles.None;
            this.btnIniciarLances.BackColor = System.Drawing.Color.Firebrick;
            this.btnIniciarLances.FlatAppearance.BorderSize = 0;
            this.btnIniciarLances.FlatStyle = System.Windows.Forms.FlatStyle.Flat;
            this.btnIniciarLances.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.btnIniciarLances.ForeColor = System.Drawing.Color.White;
            this.btnIniciarLances.Location = new System.Drawing.Point(7, 4);
            this.btnIniciarLances.Name = "btnIniciarLances";
            this.btnIniciarLances.Size = new System.Drawing.Size(80, 30);
            this.btnIniciarLances.TabIndex = 0;
            this.btnIniciarLances.Text = "Iniciar";
            this.btnIniciarLances.UseVisualStyleBackColor = false;

            // 
            // lblDesconto
            // 
            this.lblDesconto.Anchor = System.Windows.Forms.AnchorStyles.Left;
            this.lblDesconto.AutoSize = true;
            this.lblDesconto.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.lblDesconto.Location = new System.Drawing.Point(98, 11);
            this.lblDesconto.Name = "lblDesconto";
            this.lblDesconto.Size = new System.Drawing.Size(64, 15);
            this.lblDesconto.TabIndex = 1;
            this.lblDesconto.Text = "Desconto:";

            // 
            // cmbTipoDesconto
            // 
            this.cmbTipoDesconto.Anchor = System.Windows.Forms.AnchorStyles.Left;
            this.cmbTipoDesconto.DropDownStyle = System.Windows.Forms.ComboBoxStyle.DropDownList;
            this.cmbTipoDesconto.FormattingEnabled = true;
            this.cmbTipoDesconto.Items.AddRange(new object[] {
            "Valor",
            "%"});
            this.cmbTipoDesconto.Location = new System.Drawing.Point(183, 7);
            this.cmbTipoDesconto.Name = "cmbTipoDesconto";
            this.cmbTipoDesconto.Size = new System.Drawing.Size(60, 23);
            this.cmbTipoDesconto.TabIndex = 2;

            // 
            // lblDecimais
            // 
            this.lblDecimais.Anchor = System.Windows.Forms.AnchorStyles.Left;
            this.lblDecimais.AutoSize = true;
            this.lblDecimais.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.lblDecimais.Location = new System.Drawing.Point(253, 11);
            this.lblDecimais.Name = "lblDecimais";
            this.lblDecimais.Size = new System.Drawing.Size(61, 15);
            this.lblDecimais.TabIndex = 3;
            this.lblDecimais.Text = "Decimais:";

            // 
            // cmbDecimais
            // 
            this.cmbDecimais.Anchor = System.Windows.Forms.AnchorStyles.Left;
            this.cmbDecimais.DropDownStyle = System.Windows.Forms.ComboBoxStyle.DropDownList;
            this.cmbDecimais.FormattingEnabled = true;
            this.cmbDecimais.Items.AddRange(new object[] {
            "2 Casas",
            "4 Casas"});
            this.cmbDecimais.Location = new System.Drawing.Point(348, 7);
            this.cmbDecimais.Name = "cmbDecimais";
            this.cmbDecimais.Size = new System.Drawing.Size(78, 23);
            this.cmbDecimais.TabIndex = 4;

            // 
            // chkDispAutomatica
            // 
            this.chkDispAutomatica.Anchor = System.Windows.Forms.AnchorStyles.Left;
            this.chkDispAutomatica.AutoSize = true;
            this.chkDispAutomatica.Font = new System.Drawing.Font("Segoe UI", 9F, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Point);
            this.chkDispAutomatica.Location = new System.Drawing.Point(433, 9);
            this.chkDispAutomatica.Name = "chkDispAutomatica";
            this.chkDispAutomatica.Size = new System.Drawing.Size(126, 19);
            this.chkDispAutomatica.TabIndex = 5;
            this.chkDispAutomatica.Text = "Disp. automática";
            this.chkDispAutomatica.UseVisualStyleBackColor = true;

            // 
            // gridDisputas
            // 
            this.gridDisputas.AllowUserToAddRows = false;
            this.gridDisputas.AllowUserToDeleteRows = false;
            this.gridDisputas.BackgroundColor = System.Drawing.Color.White;
            this.gridDisputas.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridDisputas.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
            this.colDispItem,
            this.colDispObjeto,
            this.colDispMelhor,
            this.colDispMinha,
            this.colDispValorMinimo,
            this.colDispDescontoMin,
            this.colDispDescontoMax,
            this.colDispIntervaloMin,
            this.colDispStatus});
            this.gridDisputas.Dock = System.Windows.Forms.DockStyle.Fill;
            this.gridDisputas.Location = new System.Drawing.Point(0, 50);
            this.gridDisputas.Name = "gridDisputas";
            this.gridDisputas.RowHeadersVisible = false;
            this.gridDisputas.Size = new System.Drawing.Size(1272, 722);
            this.gridDisputas.TabIndex = 1;

            // 
            // colDispItem
            // 
            this.colDispItem.HeaderText = "Item";
            this.colDispItem.Name = "colDispItem";
            this.colDispItem.ReadOnly = true;
            this.colDispItem.Width = 50;

            // 
            // colDispObjeto
            // 
            this.colDispObjeto.HeaderText = "Descrição";
            this.colDispObjeto.Name = "colDispObjeto";
            this.colDispObjeto.ReadOnly = true;
            this.colDispObjeto.Width = 220;

            // 
            // colDispMelhor
            // 
            this.colDispMelhor.HeaderText = "Melhor lance";
            this.colDispMelhor.Name = "colDispMelhor";
            this.colDispMelhor.ReadOnly = true;
            this.colDispMelhor.Width = 110;

            // 
            // colDispMinha
            // 
            this.colDispMinha.HeaderText = "Meu lance";
            this.colDispMinha.Name = "colDispMinha";
            this.colDispMinha.ReadOnly = true;
            this.colDispMinha.Width = 110;

            // 
            // colDispValorMinimo
            // 
            this.colDispValorMinimo.HeaderText = "Valor mínimo";
            this.colDispValorMinimo.Name = "colDispValorMinimo";
            this.colDispValorMinimo.Width = 110;

            // 
            // colDispDescontoMin
            // 
            this.colDispDescontoMin.HeaderText = "Desconto min.";
            this.colDispDescontoMin.Name = "colDispDescontoMin";
            this.colDispDescontoMin.Width = 105;

            // 
            // colDispDescontoMax
            // 
            this.colDispDescontoMax.HeaderText = "Desconto máx.";
            this.colDispDescontoMax.Name = "colDispDescontoMax";
            this.colDispDescontoMax.Width = 105;

            // 
            // colDispIntervaloMin
            // 
            this.colDispIntervaloMin.HeaderText = "Intervalo min.";
            this.colDispIntervaloMin.Name = "colDispIntervaloMin";
            this.colDispIntervaloMin.Width = 105;

            // 
            // colDispStatus
            // 
            this.colDispStatus.AutoSizeMode = System.Windows.Forms.DataGridViewAutoSizeColumnMode.Fill;
            this.colDispStatus.HeaderText = "Situação";
            this.colDispStatus.Name = "colDispStatus";
            this.colDispStatus.ReadOnly = true;

            // defaults
            this.cmbTipoDesconto.SelectedIndex = 0;
            this.cmbDecimais.SelectedIndex = 1;

            // 
            // Form1
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(7F, 15F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(1280, 800);
            this.Controls.Add(this.tabControlMain);
            this.MinimumSize = new System.Drawing.Size(1100, 700);
            this.Name = "Form1";
            this.StartPosition = System.Windows.Forms.FormStartPosition.CenterScreen;
            this.Text = "Licitacheck Desktop - Mestre";

            this.splitRadar.Panel1.ResumeLayout(false);
            this.splitRadar.Panel2.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.splitRadar)).EndInit();
            this.splitRadar.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.webView)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.gridRadarCompras)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.gridRadarMensagens)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.gridDisputas)).EndInit();
            this.tabControlMain.ResumeLayout(false);
            this.tabPageSaas.ResumeLayout(false);
            this.panelSaasHost.ResumeLayout(false);
            this.panelSaasHeader.ResumeLayout(false);
            this.panelLicitacheckLock.ResumeLayout(false);
            this.panelLicitacheckLock.PerformLayout();
            this.tabPageMenuPrata.ResumeLayout(false);
            this.tabPageMenuPrata.PerformLayout();
            this.panelBarraSelecao.ResumeLayout(false);
            this.toolbarLayout.ResumeLayout(false);
            this.toolbarLayout.PerformLayout();
            this.menuStripBlue.ResumeLayout(false);
            this.menuStripBlue.PerformLayout();
            this.tabPageRadar.ResumeLayout(false);
            this.panelRadarTop.ResumeLayout(false);
            this.radarTopLayout.ResumeLayout(false);
            this.radarTopLayout.PerformLayout();
            this.tabPageDisputa.ResumeLayout(false);
            this.panelControlesDisputa.ResumeLayout(false);
            this.disputaTopLayout.ResumeLayout(false);
            this.disputaTopLayout.PerformLayout();
            this.ResumeLayout(false);
        }

        private System.Windows.Forms.TabControl tabControlMain;
        private System.Windows.Forms.TabPage tabPageSaas;
        private System.Windows.Forms.TabPage tabPageMenuPrata;
        private System.Windows.Forms.TabPage tabPageRadar;
        private System.Windows.Forms.TabPage tabPageDisputa;

        private System.Windows.Forms.Panel panelSaasHost;
        private System.Windows.Forms.Panel panelSaasHeader;
        private System.Windows.Forms.Label lblSaasTitulo;
        private System.Windows.Forms.Label lblSaasDescricao;
        private System.Windows.Forms.GroupBox panelLicitacheckLock;
        private System.Windows.Forms.Label labelSaasEmail;
        private System.Windows.Forms.TextBox textBoxSaasEmail;
        private System.Windows.Forms.Label labelSaasSenha;
        private System.Windows.Forms.TextBox textBoxSaasSenha;
        private System.Windows.Forms.Button buttonSaasLogin;
        private System.Windows.Forms.CheckBox checkBoxSaveCredentials;

        private System.Windows.Forms.MenuStrip menuStripBlue;
        private System.Windows.Forms.ToolStripMenuItem menuEmpresas;
        private System.Windows.Forms.ToolStripMenuItem menuUsuarios;
        private System.Windows.Forms.ToolStripMenuItem menuAlterarSenha;
        private System.Windows.Forms.ToolStripMenuItem menuSair;
        private System.Windows.Forms.Panel panelBarraSelecao;
        private System.Windows.Forms.TableLayoutPanel toolbarLayout;
        private System.Windows.Forms.Label labelEmpresaCima;
        private System.Windows.Forms.ComboBox comboBoxPortalToolbar;
        private System.Windows.Forms.Button buttonLigarPortal;

        private System.Windows.Forms.Panel panelControlesDisputa;
        private System.Windows.Forms.TableLayoutPanel disputaTopLayout;
        private System.Windows.Forms.Button btnIniciarLances;
        private System.Windows.Forms.Label lblDesconto;
        private System.Windows.Forms.ComboBox cmbTipoDesconto;
        private System.Windows.Forms.Label lblDecimais;
        private System.Windows.Forms.ComboBox cmbDecimais;
        private System.Windows.Forms.CheckBox chkDispAutomatica;

        private System.Windows.Forms.DataGridView gridDisputas;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispItem;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispObjeto;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispMelhor;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispMinha;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispValorMinimo;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispDescontoMin;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispDescontoMax;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispIntervaloMin;
        private System.Windows.Forms.DataGridViewTextBoxColumn colDispStatus;

        private System.Windows.Forms.Panel panelRadarTop;
        private System.Windows.Forms.TableLayoutPanel radarTopLayout;
        private System.Windows.Forms.Label lblRadarStatus;
        private System.Windows.Forms.SplitContainer splitRadar;
        private System.Windows.Forms.DataGridView gridRadarCompras;
        private System.Windows.Forms.DataGridView gridRadarMensagens;
        private System.Windows.Forms.Button btnTestRadar;
        private System.Windows.Forms.Button btnSyncHistory;

        private Microsoft.Web.WebView2.WinForms.WebView2 webView;
    }
}
