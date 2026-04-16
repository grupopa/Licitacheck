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
            this.tabControlMain = new System.Windows.Forms.TabControl();
            this.tabPageRadar = new System.Windows.Forms.TabPage();
            
            // --- TAB de SAAS (Bloqueio Licitacheck) ---
            this.tabPageSaas = new System.Windows.Forms.TabPage();
            this.panelLicitacheckLock = new System.Windows.Forms.GroupBox();
            this.labelSaasEmail = new System.Windows.Forms.Label();
            this.textBoxSaasEmail = new System.Windows.Forms.TextBox();
            this.labelSaasSenha = new System.Windows.Forms.Label();
            this.textBoxSaasSenha = new System.Windows.Forms.TextBox();
            this.buttonSaasLogin = new System.Windows.Forms.Button();

            // --- MENU AZUL CLICÁVEL (MenuStrip) ---
            this.menuStripBlue = new System.Windows.Forms.MenuStrip();
            this.menuEmpresas = new System.Windows.Forms.ToolStripMenuItem();
            this.menuUsuarios = new System.Windows.Forms.ToolStripMenuItem();
            this.menuAlterarSenha = new System.Windows.Forms.ToolStripMenuItem();
            this.menuSair = new System.Windows.Forms.ToolStripMenuItem();
            
            // --- TAB de EMPRESAS (A barra azul do RSystem) ---
            this.tabPageMenuPrata = new System.Windows.Forms.TabPage();
            this.panelBarraSelecao = new System.Windows.Forms.Panel();
            this.labelEmpresaCima = new System.Windows.Forms.Label();
            this.comboBoxPortalToolbar = new System.Windows.Forms.ComboBox();
            this.buttonLigarPortal = new System.Windows.Forms.Button();

            // Properties for panelBarraSelecao
            this.panelBarraSelecao.BackColor = System.Drawing.Color.LightSteelBlue;
            this.panelBarraSelecao.Dock = System.Windows.Forms.DockStyle.Top;
            this.panelBarraSelecao.Location = new System.Drawing.Point(0, 24);
            this.panelBarraSelecao.Size = new System.Drawing.Size(1176, 35);
            
            // Properties for elements inside panelBarraSelecao
            this.labelEmpresaCima.AutoSize = true;
            this.labelEmpresaCima.Location = new System.Drawing.Point(10, 8);
            this.labelEmpresaCima.Text = "Empresa (Salva):";
            
            this.comboBoxPortalToolbar.DropDownStyle = System.Windows.Forms.ComboBoxStyle.DropDownList;
            this.comboBoxPortalToolbar.Location = new System.Drawing.Point(110, 5);
            this.comboBoxPortalToolbar.Size = new System.Drawing.Size(400, 23);
            
            this.buttonLigarPortal.Location = new System.Drawing.Point(520, 4);
            this.buttonLigarPortal.Size = new System.Drawing.Size(100, 25);
            this.buttonLigarPortal.Text = "Selecionar";
            this.buttonLigarPortal.Click += new System.EventHandler(this.buttonLigarPortal_Click);

            this.panelBarraSelecao.Controls.Add(this.labelEmpresaCima);
            this.panelBarraSelecao.Controls.Add(this.comboBoxPortalToolbar);
            this.panelBarraSelecao.Controls.Add(this.buttonLigarPortal);

            // --- TAB DISPUTA (Tabela de Pregões) ---
            this.tabPageDisputa = new System.Windows.Forms.TabPage();
            this.tabPageDisputa.Location = new System.Drawing.Point(4, 24);
            this.tabPageDisputa.Name = "tabPageDisputa";
            this.tabPageDisputa.Size = new System.Drawing.Size(1176, 733);
            this.tabPageDisputa.Text = "Painel de Lances";
            this.tabPageDisputa.BackColor = System.Drawing.SystemColors.Control;

            this.webView = new Microsoft.Web.WebView2.WinForms.WebView2();

            // SETUP TABCONTROL
            this.tabControlMain.Controls.Add(this.tabPageSaas);
            this.tabControlMain.Controls.Add(this.tabPageMenuPrata);
            this.tabControlMain.Controls.Add(this.tabPageRadar);
            this.tabControlMain.Controls.Add(this.tabPageDisputa);
            this.tabControlMain.Dock = System.Windows.Forms.DockStyle.Fill;
            this.tabControlMain.Location = new System.Drawing.Point(0, 0);
            this.tabControlMain.Name = "tabControlMain";
            this.tabControlMain.SelectedIndex = 0;
            this.tabControlMain.Size = new System.Drawing.Size(1184, 761);

            // ------------------ TAB Licitacheck SaaS (Acesso) ------------------
            this.tabPageSaas.BackColor = System.Drawing.Color.White;
            this.tabPageSaas.Controls.Add(this.panelLicitacheckLock);
            this.tabPageSaas.Location = new System.Drawing.Point(4, 24);
            this.tabPageSaas.Name = "tabPageSaas";
            this.tabPageSaas.Size = new System.Drawing.Size(1176, 733);
            this.tabPageSaas.Text = "Acesso Licitacheck";

            this.panelLicitacheckLock.BackColor = System.Drawing.Color.AliceBlue;
            this.panelLicitacheckLock.Controls.Add(this.labelSaasEmail);
            this.panelLicitacheckLock.Controls.Add(this.textBoxSaasEmail);
            this.panelLicitacheckLock.Controls.Add(this.labelSaasSenha);
            this.panelLicitacheckLock.Controls.Add(this.textBoxSaasSenha);
            this.panelLicitacheckLock.Controls.Add(this.buttonSaasLogin);
            this.panelLicitacheckLock.Location = new System.Drawing.Point(400, 200);
            this.panelLicitacheckLock.Name = "panelLicitacheckLock";
            this.panelLicitacheckLock.Size = new System.Drawing.Size(350, 200);
            this.panelLicitacheckLock.Text = "Área Restrita do Assinante";

            this.labelSaasEmail.AutoSize = true;
            this.labelSaasEmail.Location = new System.Drawing.Point(40, 50);
            this.labelSaasEmail.Text = "E-mail App:";
            this.textBoxSaasEmail.Location = new System.Drawing.Point(120, 47);
            this.textBoxSaasEmail.Size = new System.Drawing.Size(180, 23);
            this.textBoxSaasEmail.Text = "admin@licitacheck.com.br";

            this.labelSaasSenha.AutoSize = true;
            this.labelSaasSenha.Location = new System.Drawing.Point(40, 90);
            this.labelSaasSenha.Text = "Senha App:";
            this.textBoxSaasSenha.Location = new System.Drawing.Point(120, 87);
            this.textBoxSaasSenha.PasswordChar = '*';
            this.textBoxSaasSenha.Size = new System.Drawing.Size(180, 23);

            this.buttonSaasLogin.Location = new System.Drawing.Point(120, 140);
            this.buttonSaasLogin.Size = new System.Drawing.Size(120, 30);
            this.buttonSaasLogin.BackColor = System.Drawing.Color.RoyalBlue;
            this.buttonSaasLogin.ForeColor = System.Drawing.Color.White;
            this.buttonSaasLogin.Text = "Liberar Robô";
            this.buttonSaasLogin.UseVisualStyleBackColor = false;
            this.buttonSaasLogin.Click += new System.EventHandler(this.buttonSaasLogin_Click);

            // ------------------ TAB MESA CENTRAL (GRID DE PREGÕES) ------------------
            this.tabPageMenuPrata.BackColor = System.Drawing.SystemColors.Control;
            this.tabPageMenuPrata.Controls.Add(this.panelBarraSelecao);
            this.tabPageMenuPrata.Controls.Add(this.menuStripBlue); // <--- Adicionando o MenuStrip na Aba
            this.tabPageMenuPrata.Location = new System.Drawing.Point(4, 24);
            this.tabPageMenuPrata.Name = "tabPageMenuPrata";
            this.tabPageMenuPrata.Size = new System.Drawing.Size(1176, 733);
            this.tabPageMenuPrata.Text = "Mesa Central de Licitações";

            // --- MENU AZUL CLICÁVEL (MenuStrip) ---
            this.menuStripBlue = new System.Windows.Forms.MenuStrip();
            this.menuEmpresas = new System.Windows.Forms.ToolStripMenuItem();
            this.menuUsuarios = new System.Windows.Forms.ToolStripMenuItem();
            this.menuAlterarSenha = new System.Windows.Forms.ToolStripMenuItem();
            this.menuSuporte = new System.Windows.Forms.ToolStripMenuItem(); // NEW
            this.menuSair = new System.Windows.Forms.ToolStripMenuItem();

            this.menuStripBlue.BackColor = System.Drawing.Color.FromArgb(0, 102, 204);
            this.menuStripBlue.ForeColor = System.Drawing.Color.White;
            this.menuStripBlue.Items.AddRange(new System.Windows.Forms.ToolStripItem[] {
                this.menuEmpresas, this.menuUsuarios, this.menuAlterarSenha, this.menuSuporte, this.menuSair
            });
            this.menuStripBlue.Location = new System.Drawing.Point(0, 0);
            this.menuStripBlue.Name = "menuStripBlue";
            this.menuStripBlue.Size = new System.Drawing.Size(1176, 24);
            this.menuStripBlue.TabIndex = 0;

            this.menuEmpresas.Name = "menuEmpresas";
            this.menuEmpresas.Size = new System.Drawing.Size(71, 20);
            this.menuEmpresas.Text = "Empresas";
            this.menuEmpresas.Click += new System.EventHandler(this.menuEmpresas_Click);

            this.menuUsuarios.Name = "menuUsuarios";
            this.menuUsuarios.Size = new System.Drawing.Size(64, 20);
            this.menuUsuarios.Text = "Usuários";

            this.menuAlterarSenha.Name = "menuAlterarSenha";
            this.menuAlterarSenha.Size = new System.Drawing.Size(118, 20);
            this.menuAlterarSenha.Text = "Alteração de senha";
            
            this.menuSuporte.Name = "menuSuporte";
            this.menuSuporte.Size = new System.Drawing.Size(60, 20);
            this.menuSuporte.Text = "Suporte";
            this.menuSuporte.Click += new System.EventHandler(this.menuSuporte_Click);

            this.menuSair.Name = "menuSair";
            this.menuSair.Size = new System.Drawing.Size(38, 20);
            this.menuSair.Text = "Sair";

            this.tabPageMenuPrata.Controls.Add(this.menuStripBlue);

            // GRID CENTRAL DE PREGÕES
            this.gridPregoes = new System.Windows.Forms.DataGridView();
            ((System.ComponentModel.ISupportInitialize)(this.gridPregoes)).BeginInit();
            this.gridPregoes.AllowUserToAddRows = false;
            this.gridPregoes.AllowUserToDeleteRows = false;
            this.gridPregoes.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridPregoes.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colPregPortal", HeaderText = "Portal", Width = 120, ReadOnly = true },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colPregId", HeaderText = "Pregão / Processo", Width = 150, ReadOnly = true },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colPregOrgao", HeaderText = "Órgão / Cliente", Width = 300, ReadOnly = true },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colPregAbertura", HeaderText = "Abertura", Width = 130, ReadOnly = true },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colPregSit", HeaderText = "Situação", Width = 150, ReadOnly = true }
            });
            this.gridPregoes.Dock = System.Windows.Forms.DockStyle.Fill;
            this.gridPregoes.Location = new System.Drawing.Point(0, 59); // Abaixo do panelBarraSelecao(35) + menuStrip(24)
            this.gridPregoes.Name = "gridPregoes";
            this.gridPregoes.SelectionMode = System.Windows.Forms.DataGridViewSelectionMode.FullRowSelect;
            this.gridPregoes.MultiSelect = false;
            this.gridPregoes.RowHeadersVisible = false;
            this.gridPregoes.CellDoubleClick += new System.Windows.Forms.DataGridViewCellEventHandler(this.gridPregoes_CellDoubleClick);
            this.tabPageMenuPrata.Controls.Add(this.gridPregoes);
            ((System.ComponentModel.ISupportInitialize)(this.gridPregoes)).EndInit();
            this.gridPregoes.BringToFront();

            // ------------------ TAB RADAR (MONITORAMENTO) ------------------
            this.tabPageRadar.BackColor = System.Drawing.SystemColors.Control;
            this.tabPageRadar.Location = new System.Drawing.Point(4, 24);
            this.tabPageRadar.Name = "tabPageRadar";
            this.tabPageRadar.Size = new System.Drawing.Size(1176, 733);
            this.tabPageRadar.Text = "Radar de Monitoramento";

            this.btnTestRadar = new System.Windows.Forms.Button();
            this.btnTestRadar.Text = "🧪 Testar Alerta";
            this.btnTestRadar.Size = new System.Drawing.Size(120, 25);
            this.btnTestRadar.Location = new System.Drawing.Point(1050, 2);
            this.btnTestRadar.Anchor = System.Windows.Forms.AnchorStyles.Top | System.Windows.Forms.AnchorStyles.Right;
            this.btnTestRadar.Font = new System.Drawing.Font("Segoe UI", 8F, System.Drawing.FontStyle.Bold);
            this.btnTestRadar.BackColor = System.Drawing.Color.PaleGoldenrod;
            this.btnTestRadar.Click += new System.EventHandler(this.btnTestRadar_Click);

            this.btnSyncHistory = new System.Windows.Forms.Button();
            this.btnSyncHistory.Text = "🔄 Sincronizar Histórico";
            this.btnSyncHistory.Size = new System.Drawing.Size(150, 25);
            this.btnSyncHistory.Location = new System.Drawing.Point(890, 2);
            this.btnSyncHistory.Anchor = System.Windows.Forms.AnchorStyles.Top | System.Windows.Forms.AnchorStyles.Right;
            this.btnSyncHistory.Font = new System.Drawing.Font("Segoe UI", 8F, System.Drawing.FontStyle.Bold);
            this.btnSyncHistory.BackColor = System.Drawing.Color.AliceBlue;
            this.btnSyncHistory.Click += new System.EventHandler(this.btnSyncHistory_Click);

            this.lblRadarStatus = new System.Windows.Forms.Label();
            this.lblRadarStatus.AutoSize = true;
            this.lblRadarStatus.Font = new System.Drawing.Font("Segoe UI", 12F, System.Drawing.FontStyle.Bold);
            this.lblRadarStatus.ForeColor = System.Drawing.Color.DarkGreen; // Agora padrão é verde pois monitoramento global é passivo
            this.lblRadarStatus.Location = new System.Drawing.Point(10, 5);
            this.lblRadarStatus.Name = "lblRadarStatus";
            this.lblRadarStatus.Text = "📡 RADAR: MONITORAMENTO GLOBAL ATIVO";
            this.lblRadarStatus.Dock = System.Windows.Forms.DockStyle.Top;

            this.splitRadar = new System.Windows.Forms.SplitContainer();
            this.gridRadarCompras = new System.Windows.Forms.DataGridView();
            this.gridRadarMensagens = new System.Windows.Forms.DataGridView();

            ((System.ComponentModel.ISupportInitialize)(this.splitRadar)).BeginInit();
            this.splitRadar.Panel1.SuspendLayout();
            this.splitRadar.Panel2.SuspendLayout();
            this.splitRadar.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.gridRadarCompras)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.gridRadarMensagens)).BeginInit();

            this.splitRadar.Dock = System.Windows.Forms.DockStyle.Fill;
            this.splitRadar.Location = new System.Drawing.Point(0, 30);
            this.splitRadar.Name = "splitRadar";
            this.splitRadar.SplitterDistance = 400;

            // GRID COMPRAS (MASTER - ESQUERDA)
            this.gridRadarCompras.AllowUserToAddRows = false;
            this.gridRadarCompras.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridRadarCompras.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colRadCompId", Visible = false },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colRadCompNum", HeaderText = "Compra / Pregão", Width = 150 },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colRadCompOrgao", HeaderText = "Órgão / Cliente", Width = 150 },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colRadCompStatus", HeaderText = "Status", Width = 80 }
            });
            this.gridRadarCompras.Dock = System.Windows.Forms.DockStyle.Fill;
            this.gridRadarCompras.SelectionMode = System.Windows.Forms.DataGridViewSelectionMode.FullRowSelect;
            this.gridRadarCompras.MultiSelect = false;
            this.gridRadarCompras.RowHeadersVisible = false;
            this.gridRadarCompras.CellClick += new System.Windows.Forms.DataGridViewCellEventHandler(this.gridRadarCompras_CellClick);

            // GRID MENSAGENS (DETAIL - DIREITA)
            this.gridRadarMensagens.AllowUserToAddRows = false;
            this.gridRadarMensagens.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridRadarMensagens.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colRadMsgHora", HeaderText = "Hora", Width = 80 },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colRadMsgRemet", HeaderText = "Remetente", Width = 150 },
                new System.Windows.Forms.DataGridViewTextBoxColumn { Name = "colRadMsgTexto", HeaderText = "Mensagem", Width = 500 }
            });
            this.gridRadarMensagens.Dock = System.Windows.Forms.DockStyle.Fill;
            this.gridRadarMensagens.RowHeadersVisible = false;
            
            this.splitRadar.Panel1.Controls.Add(this.gridRadarCompras);
            this.splitRadar.Panel2.Controls.Add(this.gridRadarMensagens);

            this.tabPageRadar.Controls.Add(this.splitRadar);
            this.tabPageRadar.Controls.Add(this.btnTestRadar);
            this.tabPageRadar.Controls.Add(this.btnSyncHistory);
            this.tabPageRadar.Controls.Add(this.lblRadarStatus);

            ((System.ComponentModel.ISupportInitialize)(this.gridRadarCompras)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.gridRadarMensagens)).EndInit();
            this.splitRadar.Panel1.ResumeLayout(false);
            this.splitRadar.Panel2.ResumeLayout(false);
            this.splitRadar.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.splitRadar)).EndInit();

            // ------------------ TAB DISPUTAS (MOTOR) ------------------
            this.panelControlesDisputa = new System.Windows.Forms.Panel();
            this.btnIniciarLances = new System.Windows.Forms.Button();
            this.lblDesconto = new System.Windows.Forms.Label();
            this.cmbTipoDesconto = new System.Windows.Forms.ComboBox();
            this.cmbDecimais = new System.Windows.Forms.ComboBox();
            this.lblDecimais = new System.Windows.Forms.Label();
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

            ((System.ComponentModel.ISupportInitialize)(this.gridDisputas)).BeginInit();
            
            // --- Painel de Controles ---
            this.panelControlesDisputa.Dock = System.Windows.Forms.DockStyle.Top;
            this.panelControlesDisputa.Height = 40;
            this.panelControlesDisputa.BackColor = System.Drawing.Color.LightGray;
            
            this.btnIniciarLances.Text = "Iniciar";
            this.btnIniciarLances.BackColor = System.Drawing.Color.Red;
            this.btnIniciarLances.ForeColor = System.Drawing.Color.White;
            this.btnIniciarLances.Location = new System.Drawing.Point(5, 5);
            this.btnIniciarLances.Size = new System.Drawing.Size(80, 30);
            
            this.lblDesconto.Text = "Desconto:";
            this.lblDesconto.Location = new System.Drawing.Point(95, 12);
            this.lblDesconto.AutoSize = true;
            
            this.cmbTipoDesconto.Items.AddRange(new object[] { "Valor", "%" });
            this.cmbTipoDesconto.SelectedIndex = 0;
            this.cmbTipoDesconto.Location = new System.Drawing.Point(160, 10);
            this.cmbTipoDesconto.Size = new System.Drawing.Size(80, 23);
            
            this.lblDecimais.Text = "Decimais:";
            this.lblDecimais.Location = new System.Drawing.Point(250, 12);
            this.lblDecimais.AutoSize = true;

            this.cmbDecimais.Items.AddRange(new object[] { "2 Casas", "4 Casas" });
            this.cmbDecimais.SelectedIndex = 1;
            this.cmbDecimais.Location = new System.Drawing.Point(310, 10);
            this.cmbDecimais.Size = new System.Drawing.Size(80, 23);

            this.chkDispAutomatica.Text = "Disp. Automática";
            this.chkDispAutomatica.Location = new System.Drawing.Point(410, 12);
            this.chkDispAutomatica.AutoSize = true;

            this.panelControlesDisputa.Controls.Add(this.btnIniciarLances);
            this.panelControlesDisputa.Controls.Add(this.lblDesconto);
            this.panelControlesDisputa.Controls.Add(this.cmbTipoDesconto);
            this.panelControlesDisputa.Controls.Add(this.lblDecimais);
            this.panelControlesDisputa.Controls.Add(this.cmbDecimais);
            this.panelControlesDisputa.Controls.Add(this.chkDispAutomatica);

            // --- Grid ---
            this.gridDisputas.AllowUserToAddRows = false;
            this.gridDisputas.AllowUserToDeleteRows = false;
            this.gridDisputas.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridDisputas.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
            this.colDispItem, this.colDispObjeto, this.colDispMelhor, this.colDispMinha, 
            this.colDispValorMinimo, this.colDispDescontoMin, this.colDispDescontoMax, 
            this.colDispIntervaloMin, this.colDispStatus});
            this.gridDisputas.Dock = System.Windows.Forms.DockStyle.Fill;
            this.gridDisputas.Location = new System.Drawing.Point(0, 40);
            this.gridDisputas.Size = new System.Drawing.Size(1176, 693);

            this.colDispItem.Name = "colDispItem"; this.colDispItem.HeaderText = "Item"; this.colDispItem.Width = 50; this.colDispItem.ReadOnly = true;
            this.colDispObjeto.Name = "colDispObjeto"; this.colDispObjeto.HeaderText = "Descrição"; this.colDispObjeto.Width = 200; this.colDispObjeto.ReadOnly = true;
            this.colDispMelhor.Name = "colDispMelhor"; this.colDispMelhor.HeaderText = "Melhor Lance"; this.colDispMelhor.Width = 110; this.colDispMelhor.ReadOnly = true;
            this.colDispMinha.Name = "colDispMinha"; this.colDispMinha.HeaderText = "Meu Lance"; this.colDispMinha.Width = 110; this.colDispMinha.ReadOnly = true;
            
            this.colDispValorMinimo.Name = "colDispValorMinimo"; this.colDispValorMinimo.HeaderText = "Valor Mínimo"; this.colDispValorMinimo.Width = 110;
            this.colDispDescontoMin.Name = "colDispDescontoMin"; this.colDispDescontoMin.HeaderText = "Desconto Min."; this.colDispDescontoMin.Width = 105;
            this.colDispDescontoMax.Name = "colDispDescontoMax"; this.colDispDescontoMax.HeaderText = "Desconto Máx."; this.colDispDescontoMax.Width = 105;
            this.colDispIntervaloMin.Name = "colDispIntervaloMin"; this.colDispIntervaloMin.HeaderText = "Intervalo Min."; this.colDispIntervaloMin.Width = 105;
            
            this.colDispStatus.Name = "colDispStatus"; this.colDispStatus.HeaderText = "Situação"; this.colDispStatus.Width = 280; this.colDispStatus.ReadOnly = true;

            this.tabPageDisputa.Controls.Add(this.gridDisputas);
            this.tabPageDisputa.Controls.Add(this.panelControlesDisputa);

            // ------------------ WEBVIEW ENGINE ------------------
            ((System.ComponentModel.ISupportInitialize)(this.webView)).BeginInit();
            this.webView.CreationProperties = null;
            this.webView.Location = new System.Drawing.Point(0, 0);
            this.webView.Name = "webViewEngine";
            this.webView.Size = new System.Drawing.Size(0, 0); // Invisível por padrão
            this.webView.Visible = false;
            this.webView.TabIndex = 99;
            this.tabPageMenuPrata.Controls.Add(this.webView);

            // 
            // Form1
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(7F, 15F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(1184, 761);
            this.Controls.Add(this.tabControlMain);
            this.Name = "Form1";
            this.StartPosition = System.Windows.Forms.FormStartPosition.CenterScreen;
            this.Text = "Licitacheck Desktop - Mestre";
            
            this.tabPageSaas.ResumeLayout(false);
            this.panelLicitacheckLock.ResumeLayout(false);
            this.panelLicitacheckLock.PerformLayout();
            this.tabPageMenuPrata.ResumeLayout(false);
            this.tabPageMenuPrata.PerformLayout();
            this.menuStripBlue.ResumeLayout(false);
            this.menuStripBlue.PerformLayout();
            this.panelBarraSelecao.ResumeLayout(false);
            this.panelBarraSelecao.PerformLayout();
            this.tabPageDisputa.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.gridDisputas)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.webView)).EndInit();
            this.ResumeLayout(false);
        }

        private System.Windows.Forms.TabControl tabControlMain;
        private System.Windows.Forms.TabPage tabPageSaas;
        private System.Windows.Forms.TabPage tabPageMenuPrata;
        private System.Windows.Forms.TabPage tabPageRadar;
        private System.Windows.Forms.TabPage tabPageDisputa;
        
        private System.Windows.Forms.GroupBox panelLicitacheckLock;
        private System.Windows.Forms.Label labelSaasEmail;
        private System.Windows.Forms.TextBox textBoxSaasEmail;
        private System.Windows.Forms.Label labelSaasSenha;
        private System.Windows.Forms.TextBox textBoxSaasSenha;
        private System.Windows.Forms.Button buttonSaasLogin;

        private System.Windows.Forms.MenuStrip menuStripBlue;
        private System.Windows.Forms.ToolStripMenuItem menuEmpresas;
        private System.Windows.Forms.ToolStripMenuItem menuUsuarios;
        private System.Windows.Forms.ToolStripMenuItem menuAlterarSenha;
        private System.Windows.Forms.ToolStripMenuItem menuSuporte;
        private System.Windows.Forms.ToolStripMenuItem menuSair;
        private System.Windows.Forms.Panel panelBarraSelecao;
        private System.Windows.Forms.Label labelEmpresaCima;
        private System.Windows.Forms.ComboBox comboBoxPortalToolbar;
        private System.Windows.Forms.Button buttonLigarPortal;

        private System.Windows.Forms.DataGridView gridPregoes;

        // Disputa (Lances) UI
        private System.Windows.Forms.Panel panelControlesDisputa;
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

        // Radar UI
        private System.Windows.Forms.Label lblRadarStatus;
        private System.Windows.Forms.SplitContainer splitRadar;
        private System.Windows.Forms.DataGridView gridRadarCompras;
        private System.Windows.Forms.DataGridView gridRadarMensagens;
        private System.Windows.Forms.Button btnTestRadar;
        private System.Windows.Forms.Button btnSyncHistory;

        private Microsoft.Web.WebView2.WinForms.WebView2 webView;
    }
}
