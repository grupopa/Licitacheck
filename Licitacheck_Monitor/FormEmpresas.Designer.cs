namespace Licitacheck_Robot
{
    partial class FormEmpresas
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
            this.lblPortal = new System.Windows.Forms.Label();
            this.cbPortal = new System.Windows.Forms.ComboBox();
            this.lblCnpj = new System.Windows.Forms.Label();
            this.txtCnpj = new System.Windows.Forms.MaskedTextBox();
            this.lblRazao = new System.Windows.Forms.Label();
            this.txtRazao = new System.Windows.Forms.TextBox();
            this.lblUsuario = new System.Windows.Forms.Label();
            this.txtUsuario = new System.Windows.Forms.TextBox();
            this.lblSenha = new System.Windows.Forms.Label();
            this.txtSenha = new System.Windows.Forms.TextBox();
            this.lblPerfil = new System.Windows.Forms.Label();
            this.txtPerfil = new System.Windows.Forms.TextBox();
            this.lblWhatsApp = new System.Windows.Forms.Label();
            this.txtWhatsApp = new System.Windows.Forms.TextBox();

            this.gridDados = new System.Windows.Forms.DataGridView();
            this.colId = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colCnpj = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colRazao = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colUsuario = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colPortal = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colPerfil = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colStatus = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colWhatsApp = new System.Windows.Forms.DataGridViewTextBoxColumn();
            this.colSenhaOculta = new System.Windows.Forms.DataGridViewTextBoxColumn();

            this.btnNovo = new System.Windows.Forms.Button();
            this.btnIncluir = new System.Windows.Forms.Button();
            this.btnAlterar = new System.Windows.Forms.Button();
            this.btnExcluir = new System.Windows.Forms.Button();

            ((System.ComponentModel.ISupportInitialize)(this.gridDados)).BeginInit();
            this.SuspendLayout();

            // LABELS E INPUTS SUPERIORES
            this.lblPortal.AutoSize = true;
            this.lblPortal.Location = new System.Drawing.Point(50, 20);
            this.lblPortal.Text = "Portal:";
            this.cbPortal.FormattingEnabled = true;
            this.cbPortal.Items.AddRange(new object[] { "Selecione um portal", "COMPRAS.GOV.BR", "BLL COMPRAS", "PORTAL DE COMPRAS PUBLICAS", "LICITAR DIGITAL", "COMPRAS MG", "BNC" });
            this.cbPortal.Location = new System.Drawing.Point(100, 17);
            this.cbPortal.Size = new System.Drawing.Size(200, 23);
            this.cbPortal.SelectedIndex = 0;
            this.cbPortal.TabIndex = 1;
            this.cbPortal.SelectedIndexChanged += new System.EventHandler(this.cbPortal_SelectedIndexChanged);

            this.lblCnpj.AutoSize = true;
            this.lblCnpj.Location = new System.Drawing.Point(50, 50);
            this.lblCnpj.Text = "CNPJ:";
            this.txtCnpj.Location = new System.Drawing.Point(100, 47);
            this.txtCnpj.Mask = @"00\.000\.000\/0000\-00";
            this.txtCnpj.Size = new System.Drawing.Size(200, 23);
            this.txtCnpj.TabIndex = 2;

            this.lblRazao.AutoSize = true;
            this.lblRazao.Location = new System.Drawing.Point(20, 80);
            this.lblRazao.Text = "Razão Social:";
            this.txtRazao.Location = new System.Drawing.Point(100, 77);
            this.txtRazao.Size = new System.Drawing.Size(600, 23);
            this.txtRazao.TabIndex = 3;

            this.lblUsuario.AutoSize = true;
            this.lblUsuario.Location = new System.Drawing.Point(40, 110);
            this.lblUsuario.Text = "Usuário / CPF:";
            this.txtUsuario.Location = new System.Drawing.Point(100, 107);
            this.txtUsuario.Size = new System.Drawing.Size(150, 23);
            this.txtUsuario.TabIndex = 4;

            this.lblSenha.AutoSize = true;
            this.lblSenha.Location = new System.Drawing.Point(260, 110);
            this.lblSenha.Text = "Senha:";
            this.txtSenha.Location = new System.Drawing.Point(310, 107);
            this.txtSenha.PasswordChar = '*';
            this.txtSenha.Size = new System.Drawing.Size(150, 23);
            this.txtSenha.TabIndex = 5;

            this.lblPerfil.AutoSize = true;
            this.lblPerfil.Location = new System.Drawing.Point(470, 110);
            this.lblPerfil.Text = "Perfil:";
            this.txtPerfil.Location = new System.Drawing.Point(510, 107);
            this.txtPerfil.Size = new System.Drawing.Size(190, 23);
            this.txtPerfil.Enabled = true; 
            this.txtPerfil.TabIndex = 6;

            this.lblWhatsApp.AutoSize = true;
            this.lblWhatsApp.Location = new System.Drawing.Point(500, 50);
            this.lblWhatsApp.Text = "WhatsApp p/ Alerta:";
            this.txtWhatsApp.Location = new System.Drawing.Point(610, 47);
            this.txtWhatsApp.Size = new System.Drawing.Size(140, 23);
            this.txtWhatsApp.TabIndex = 2; // Mesma tab do CNPJ pra agilizar

            // GRID CENTRAL
            this.gridDados.AllowUserToAddRows = false;
            this.gridDados.AllowUserToDeleteRows = false;
            this.gridDados.ColumnHeadersHeightSizeMode = System.Windows.Forms.DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            this.gridDados.Columns.AddRange(new System.Windows.Forms.DataGridViewColumn[] {
            this.colId, this.colCnpj, this.colRazao, this.colUsuario, this.colPortal, this.colPerfil, this.colStatus, this.colWhatsApp, this.colSenhaOculta});
            this.gridDados.Location = new System.Drawing.Point(20, 150);
            this.gridDados.Name = "gridDados";
            this.gridDados.RowHeadersVisible = false;
            this.gridDados.SelectionMode = System.Windows.Forms.DataGridViewSelectionMode.FullRowSelect;
            this.gridDados.Size = new System.Drawing.Size(750, 200);
            this.gridDados.CellClick += new System.Windows.Forms.DataGridViewCellEventHandler(this.gridDados_CellClick);

            this.colId.Name = "colId"; this.colId.Visible = false;
            this.colCnpj.HeaderText = "CNPJ"; this.colCnpj.Name = "colCnpj"; this.colCnpj.Width = 120;
            this.colRazao.HeaderText = "Razão Social"; this.colRazao.Name = "colRazao"; this.colRazao.Width = 250;
            this.colUsuario.HeaderText = "Usuário"; this.colUsuario.Name = "colUsuario"; this.colUsuario.Width = 120; // Ele usa o CNPJ no DB por hora
            this.colPortal.HeaderText = "Portal"; this.colPortal.Name = "colPortal"; this.colPortal.Width = 120;
            this.colPerfil.HeaderText = "Perfil"; this.colPerfil.Name = "colPerfil"; this.colPerfil.Width = 160;
            this.colStatus.HeaderText = "Status"; this.colStatus.Name = "colStatus"; this.colStatus.Width = 60;
            this.colWhatsApp.HeaderText = "WhatsApp Alerta"; this.colWhatsApp.Name = "colWhatsApp"; this.colWhatsApp.Width = 130;
            this.colSenhaOculta.Name = "colSenhaOculta"; this.colSenhaOculta.Visible = false;

            // BOTÕES INFERIORES
            this.btnNovo.Location = new System.Drawing.Point(20, 370);
            this.btnNovo.Size = new System.Drawing.Size(90, 30);
            this.btnNovo.Text = "Novo";
            this.btnNovo.TabIndex = 8;
            this.btnNovo.Click += new System.EventHandler(this.btnNovo_Click);

            this.btnIncluir.Location = new System.Drawing.Point(120, 370);
            this.btnIncluir.Size = new System.Drawing.Size(90, 30);
            this.btnIncluir.Text = "Incluir";
            this.btnIncluir.TabIndex = 6;
            this.btnIncluir.Click += new System.EventHandler(this.btnIncluir_Click);

            this.btnAlterar.Location = new System.Drawing.Point(220, 370);
            this.btnAlterar.Size = new System.Drawing.Size(90, 30);
            this.btnAlterar.Text = "Alterar";
            this.btnAlterar.Enabled = false; // Em uma versão final habilitaremos na edicao

            this.btnExcluir.Location = new System.Drawing.Point(320, 370);
            this.btnExcluir.Size = new System.Drawing.Size(90, 30);
            this.btnExcluir.Text = "Excluir";
            this.btnExcluir.Click += new System.EventHandler(this.btnExcluir_Click);

            // TELA
            this.ClientSize = new System.Drawing.Size(800, 420);
            this.Controls.Add(this.btnExcluir);
            this.Controls.Add(this.btnAlterar);
            this.Controls.Add(this.btnIncluir);
            this.Controls.Add(this.btnNovo);
            this.Controls.Add(this.gridDados);
            this.Controls.Add(this.txtPerfil);
            this.Controls.Add(this.lblPerfil);
            this.Controls.Add(this.txtSenha);
            this.Controls.Add(this.lblSenha);
            this.Controls.Add(this.txtUsuario);
            this.Controls.Add(this.lblUsuario);
            this.Controls.Add(this.txtRazao);
            this.Controls.Add(this.lblRazao);
            this.Controls.Add(this.txtCnpj);
            this.Controls.Add(this.lblCnpj);
            this.Controls.Add(this.cbPortal);
            this.Controls.Add(this.txtWhatsApp);
            this.Controls.Add(this.lblWhatsApp);
            this.Controls.Add(this.lblPortal);
            this.FormBorderStyle = System.Windows.Forms.FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.StartPosition = System.Windows.Forms.FormStartPosition.CenterParent;
            this.Text = "Empresas";
            
            ((System.ComponentModel.ISupportInitialize)(this.gridDados)).EndInit();
            this.ResumeLayout(false);
            this.PerformLayout();
        }

        private System.Windows.Forms.Label lblPortal;
        private System.Windows.Forms.ComboBox cbPortal;
        private System.Windows.Forms.Label lblCnpj;
        private System.Windows.Forms.MaskedTextBox txtCnpj;
        private System.Windows.Forms.Label lblRazao;
        private System.Windows.Forms.TextBox txtRazao;
        private System.Windows.Forms.Label lblUsuario;
        private System.Windows.Forms.TextBox txtUsuario;
        private System.Windows.Forms.Label lblSenha;
        private System.Windows.Forms.TextBox txtSenha;
        private System.Windows.Forms.Label lblPerfil;
        private System.Windows.Forms.TextBox txtPerfil;
        private System.Windows.Forms.Label lblWhatsApp;
        private System.Windows.Forms.TextBox txtWhatsApp;

        private System.Windows.Forms.DataGridView gridDados;
        private System.Windows.Forms.DataGridViewTextBoxColumn colId;
        private System.Windows.Forms.DataGridViewTextBoxColumn colCnpj;
        private System.Windows.Forms.DataGridViewTextBoxColumn colRazao;
        private System.Windows.Forms.DataGridViewTextBoxColumn colUsuario;
        private System.Windows.Forms.DataGridViewTextBoxColumn colPortal;
        private System.Windows.Forms.DataGridViewTextBoxColumn colPerfil;
        private System.Windows.Forms.DataGridViewTextBoxColumn colStatus;
        private System.Windows.Forms.DataGridViewTextBoxColumn colWhatsApp;
        private System.Windows.Forms.DataGridViewTextBoxColumn colSenhaOculta;

        private System.Windows.Forms.Button btnNovo;
        private System.Windows.Forms.Button btnIncluir;
        private System.Windows.Forms.Button btnAlterar;
        private System.Windows.Forms.Button btnExcluir;
    }
}
