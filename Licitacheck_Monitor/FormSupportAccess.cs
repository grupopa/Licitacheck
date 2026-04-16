using System.Drawing;
using System.Windows.Forms;

namespace Licitacheck_Robot;

internal sealed class FormSupportAccess : Form
{
    private readonly TextBox _txtPassword;

    public FormSupportAccess()
    {
        Text = "Acesso de Suporte";
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ClientSize = new Size(420, 190);
        BackColor = Color.White;
        Font = new Font("Segoe UI", 9F);

        var lblTitle = new Label
        {
            AutoSize = true,
            Location = new Point(24, 20),
            Font = new Font("Segoe UI", 12F, FontStyle.Bold),
            ForeColor = Color.FromArgb(41, 52, 68),
            Text = "Modo interno de suporte"
        };

        var lblDescription = new Label
        {
            AutoSize = false,
            Location = new Point(24, 52),
            Size = new Size(360, 34),
            ForeColor = Color.FromArgb(92, 104, 120),
            Text = "Digite a senha de administrador para abrir a central tecnica com telemetria ao vivo e logs."
        };

        var lblPassword = new Label
        {
            AutoSize = true,
            Location = new Point(24, 100),
            Text = "Senha"
        };

        _txtPassword = new TextBox
        {
            Location = new Point(24, 122),
            Size = new Size(250, 24),
            PasswordChar = '*'
        };

        var btnEnter = new Button
        {
            Text = "Entrar",
            Location = new Point(286, 120),
            Size = new Size(88, 28),
            DialogResult = DialogResult.OK
        };

        var btnCancel = new Button
        {
            Text = "Cancelar",
            Location = new Point(286, 152),
            Size = new Size(88, 28),
            DialogResult = DialogResult.Cancel
        };

        Controls.AddRange(new Control[] { lblTitle, lblDescription, lblPassword, _txtPassword, btnEnter, btnCancel });
        AcceptButton = btnEnter;
        CancelButton = btnCancel;
    }

    public string Password => _txtPassword.Text.Trim();
}
