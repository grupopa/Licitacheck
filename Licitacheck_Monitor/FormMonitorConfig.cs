using System.Drawing;
using System.Windows.Forms;

namespace Licitacheck_Robot;

internal sealed class FormMonitorConfig : Form
{
    private readonly CheckBox _chkSom;
    private readonly CheckBox _chkVisual;

    public FormMonitorConfig(bool somAtivo, bool visualAtivo)
    {
        Text = "Configuracao do Monitor";
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ClientSize = new Size(360, 190);
        BackColor = Color.White;
        Font = new Font("Segoe UI", 9F);

        var lblTitle = new Label
        {
            AutoSize = true,
            Location = new Point(22, 18),
            Font = new Font("Segoe UI", 12F, FontStyle.Bold),
            ForeColor = Color.FromArgb(36, 49, 66),
            Text = "Configuracao rapida"
        };

        var lblDescription = new Label
        {
            AutoSize = false,
            Location = new Point(22, 48),
            Size = new Size(300, 30),
            ForeColor = Color.FromArgb(93, 104, 119),
            Text = "Ajuste som e destaque visual sem expor detalhes tecnicos ao cliente."
        };

        _chkSom = new CheckBox
        {
            AutoSize = true,
            Location = new Point(24, 92),
            Text = "Alertas sonoros",
            Checked = somAtivo
        };

        _chkVisual = new CheckBox
        {
            AutoSize = true,
            Location = new Point(24, 120),
            Text = "Destaque visual no radar",
            Checked = visualAtivo
        };

        var btnSave = new Button
        {
            Text = "Aplicar",
            Location = new Point(182, 146),
            Size = new Size(74, 28),
            DialogResult = DialogResult.OK
        };

        var btnCancel = new Button
        {
            Text = "Cancelar",
            Location = new Point(266, 146),
            Size = new Size(74, 28),
            DialogResult = DialogResult.Cancel
        };

        Controls.AddRange(new Control[] { lblTitle, lblDescription, _chkSom, _chkVisual, btnSave, btnCancel });
        AcceptButton = btnSave;
        CancelButton = btnCancel;
    }

    public bool SomAtivo => _chkSom.Checked;
    public bool VisualAtivo => _chkVisual.Checked;
}
