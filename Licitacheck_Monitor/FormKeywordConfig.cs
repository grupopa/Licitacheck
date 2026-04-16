using System;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

namespace Licitacheck_Robot;

internal sealed class FormKeywordConfig : Form
{
    private readonly TextBox _txtKeywords;

    public FormKeywordConfig(string currentKeywords)
    {
        Text = "Palavra-Chave";
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ClientSize = new Size(460, 250);
        BackColor = Color.White;
        Font = new Font("Segoe UI", 9F);

        var lblTitle = new Label
        {
            AutoSize = true,
            Location = new Point(22, 18),
            Font = new Font("Segoe UI", 12F, FontStyle.Bold),
            ForeColor = Color.FromArgb(36, 49, 66),
            Text = "Palavras-chave do radar"
        };

        var lblDescription = new Label
        {
            AutoSize = false,
            Location = new Point(22, 48),
            Size = new Size(402, 34),
            ForeColor = Color.FromArgb(93, 104, 119),
            Text = "Digite palavras separadas por virgula. O radar vai destacar e priorizar mensagens relacionadas."
        };

        _txtKeywords = new TextBox
        {
            Location = new Point(22, 92),
            Size = new Size(402, 92),
            Multiline = true,
            ScrollBars = ScrollBars.Vertical,
            Text = currentKeywords
        };

        var btnSave = new Button
        {
            Text = "Salvar",
            Location = new Point(248, 198),
            Size = new Size(84, 28),
            DialogResult = DialogResult.OK
        };

        var btnCancel = new Button
        {
            Text = "Cancelar",
            Location = new Point(340, 198),
            Size = new Size(84, 28),
            DialogResult = DialogResult.Cancel
        };

        Controls.AddRange(new Control[] { lblTitle, lblDescription, _txtKeywords, btnSave, btnCancel });
        AcceptButton = btnSave;
        CancelButton = btnCancel;
    }

    public string Keywords => string.Join(", ",
        _txtKeywords.Text
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase));
}
