using System;
using System.Drawing;
using System.Windows.Forms;

namespace Licitacheck_Robot;

public partial class Form1
{
    private Panel _pnlLoadingOverlay;
    private Label _lblLoadingText;
    private Label _lblGearSpinner;
    private System.Windows.Forms.Timer _spinnerTimer;
    private int _spinnerAngle = 0;
    
    // Status Bar do Rodapé
    private StatusStrip _uiStatusStrip;
    private ToolStripStatusLabel _uiStatusLabel;
    private ToolStripStatusLabel _uiStatusVersion;

    private void InitializeProfessionalsUI()
    {
        if (_uiStatusStrip != null) return; // Prevent double initialization

        // 1. Configurando a StatusStrip Profissional no Rodapé (Imagem 2)
        _uiStatusStrip = new StatusStrip();
        _uiStatusStrip.BackColor = Color.LightSteelBlue;
        _uiStatusStrip.SizingGrip = true;

        _uiStatusLabel = new ToolStripStatusLabel();
        _uiStatusLabel.Text = "Sistema Licitacheck conectado - Robô em órbita.";
        _uiStatusLabel.Spring = true;
        _uiStatusLabel.TextAlign = ContentAlignment.MiddleLeft;
        _uiStatusLabel.Font = new Font("Segoe UI", 9, FontStyle.Bold);
        _uiStatusLabel.IsLink = true;
        _uiStatusLabel.LinkBehavior = LinkBehavior.HoverUnderline;
        _uiStatusLabel.Click += UiStatusLabel_Click;

        _uiStatusVersion = new ToolStripStatusLabel();
        _uiStatusVersion.Text = "Gov.br Sync: Ocioso";

        _uiStatusStrip.Items.Add(_uiStatusLabel);
        _uiStatusStrip.Items.Add(_uiStatusVersion);
        this.Controls.Add(_uiStatusStrip);

        // 2. Configurando a Tela de Aguarde (Imagem 1) - Engrenagem + Status
        _pnlLoadingOverlay = new Panel();
        _pnlLoadingOverlay.BackColor = Color.WhiteSmoke;
        _pnlLoadingOverlay.BorderStyle = BorderStyle.FixedSingle;
        _pnlLoadingOverlay.Size = new Size(380, 160);
        _pnlLoadingOverlay.Visible = false;

        _lblGearSpinner = new Label();
        _lblGearSpinner.Font = new Font("Segoe UI Emoji", 30, FontStyle.Regular);
        _lblGearSpinner.Text = "⚙";
        _lblGearSpinner.AutoSize = true;
        _lblGearSpinner.Location = new Point(160, 20); // Centralizado horiz
        _pnlLoadingOverlay.Controls.Add(_lblGearSpinner);

        _lblLoadingText = new Label();
        _lblLoadingText.Text = "Aguarde\r\nO monitor está coletando notificações e montando o histórico da empresa selecionada.";
        _lblLoadingText.TextAlign = ContentAlignment.MiddleCenter;
        _lblLoadingText.Font = new Font("Segoe UI", 9, FontStyle.Regular);
        _lblLoadingText.AutoSize = false;
        _lblLoadingText.Size = new Size(360, 50);
        _lblLoadingText.Location = new Point(10, 80);
        _lblLoadingText.ForeColor = Color.DimGray;
        _pnlLoadingOverlay.Controls.Add(_lblLoadingText);

        // Insere o Overlay diretamente na TabPage ou Grid do Lado Esquerdo
        tabPageRadar.Controls.Add(_pnlLoadingOverlay);
        _pnlLoadingOverlay.BringToFront();

        // Timer para a animação da engrenagem rodando
        string[] frames = new string[] { "⚙", "⛭", "❂", "⛮", "☼" }; 
        _spinnerTimer = new System.Windows.Forms.Timer();
        _spinnerTimer.Interval = 200; // Vel de rotacao
        _spinnerTimer.Tick += (s, e) => {
            _spinnerAngle = (_spinnerAngle + 1) % frames.Length;
            _lblGearSpinner.Text = frames[_spinnerAngle];
        };
        _spinnerTimer.Start();
    }

    public void ShowLoadingOverlay(bool show)
    {
        if (InvokeRequired)
        {
            Invoke(new Action(() => ShowLoadingOverlay(show)));
            return;
        }

        if (show)
        {
            // Centraliza o card de aguarde na área de detalhes da direita,
            // alinhando com a posição visual do overlay principal do Radar.
            if (_pnlLoadingOverlay != null)
            {
                var anchorLeft = splitRadar.Left;
                var anchorTop = splitRadar.Top;
                var anchorWidth = splitRadar.Width;
                var anchorHeight = splitRadar.Height;

                if (splitRadar.Visible && splitRadar.Panel2 != null)
                {
                    var panel2Width = splitRadar.Width - splitRadar.SplitterDistance - splitRadar.SplitterWidth;
                    anchorLeft = splitRadar.Left + splitRadar.SplitterDistance + splitRadar.SplitterWidth;
                    anchorTop = splitRadar.Top;
                    anchorWidth = Math.Max(220, panel2Width);
                    anchorHeight = Math.Max(180, splitRadar.Height);
                }

                _pnlLoadingOverlay.Left = anchorLeft + Math.Max(20, (anchorWidth - _pnlLoadingOverlay.Width) / 2);
                _pnlLoadingOverlay.Top = anchorTop + Math.Max(44, (anchorHeight - _pnlLoadingOverlay.Height) / 2);
                _pnlLoadingOverlay.Visible = true;
                _pnlLoadingOverlay.BringToFront();
            }
            if (_uiStatusLabel != null) {
                _uiStatusLabel.Text = "Status: Coletando Notificações e Editais...";
                _uiStatusLabel.ForeColor = Color.DarkBlue;
            }
        }
        else
        {
            if (_pnlLoadingOverlay != null) _pnlLoadingOverlay.Visible = false;
            
            if (_uiStatusLabel != null) {
                _uiStatusLabel.Text = "Status: Atualizado em " + DateTime.Now.ToString("HH:mm:ss") + " | Sessão segura em Cache.";
                _uiStatusLabel.ForeColor = Color.DarkGreen;
            }
        }
    }

    private void UiStatusLabel_Click(object sender, EventArgs e)
    {
        try {
            string logFile = $"monitor-{DateTime.Now:yyyyMMdd}.txt";
            if (System.IO.File.Exists(logFile)) {
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo {
                    FileName = logFile,
                    UseShellExecute = true
                });
            } else {
                MessageBox.Show("Nenhum log gravado ainda para o dia de hoje.", "Logs API", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        } catch { }
    }
}
