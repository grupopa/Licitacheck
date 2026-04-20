using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Data.Sqlite;

namespace Licitacheck_Robot;

public sealed class FormCompras : Form
{
    private readonly string _dbPath;
    private readonly MonitorJobRepository _repository;
    private readonly ComboBox _cbPortal;
    private readonly ComboBox _cbTipo;
    private readonly ComboBox _cbEmpresa;
    private readonly TextBox _txtCodigo;
    private readonly TextBox _txtCompra;
    private readonly TextBox _txtComprador;
    private readonly TextBox _txtItens;
    private readonly TextBox _txtUrl;
    private readonly DataGridView _grid;
    private readonly List<EmpresaOption> _empresas = new();
    private string? _selectedId;

    public FormCompras(string dbPath)
    {
        _dbPath = dbPath;
        _repository = new MonitorJobRepository(dbPath);
        _repository.EnsureSchema();

        Text = "Compras Monitoradas";
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ClientSize = new Size(1180, 670);
        BackColor = Color.White;
        Font = new Font("Segoe UI", 9F, FontStyle.Regular);

        const int left = 18;
        const int labelWidth = 56;
        const int fieldLeft = 78;
        const int row1Top = 18;
        const int row2Top = 56;
        const int row3Top = 94;
        const int row4Top = 132;
        const int row5Top = 170;

        Controls.Add(CreateLabel("Portal:", left, row1Top, labelWidth));
        _cbPortal = new ComboBox
        {
            Left = fieldLeft,
            Top = row1Top - 4,
            Width = 220,
            DropDownStyle = ComboBoxStyle.DropDownList
        };
        _cbPortal.Items.AddRange(new object[]
        {
            "COMPRAS.GOV.BR",
            "BLL COMPRAS",
            "PORTAL DE COMPRAS PUBLICAS",
            "LICITAR DIGITAL",
            "COMPRAS MG",
            "BNC"
        });
        Controls.Add(_cbPortal);

        Controls.Add(CreateLabel("Tipo:", 316, row1Top, 40));
        _cbTipo = new ComboBox
        {
            Left = 360,
            Top = row1Top - 4,
            Width = 140,
            DropDownStyle = ComboBoxStyle.DropDownList
        };
        _cbTipo.Items.AddRange(new object[] { "Pregão", "Dispensa", "Concorrência", "Outro" });
        Controls.Add(_cbTipo);

        Controls.Add(CreateLabel("Empresa:", left, row2Top, labelWidth));
        _cbEmpresa = new ComboBox
        {
            Left = fieldLeft,
            Top = row2Top - 4,
            Width = 1082,
            DropDownStyle = ComboBoxStyle.DropDownList
        };
        Controls.Add(_cbEmpresa);

        Controls.Add(CreateLabel("Código:", left, row3Top, labelWidth));
        _txtCodigo = CreateTextBox(fieldLeft, row3Top - 4, 260);
        Controls.Add(_txtCodigo);

        Controls.Add(CreateLabel("Compra:", 350, row3Top, 54));
        _txtCompra = CreateTextBox(408, row3Top - 4, 220);
        Controls.Add(_txtCompra);

        Controls.Add(CreateLabel("Comprador:", 650, row3Top, 74));
        _txtComprador = CreateTextBox(726, row3Top - 4, 434);
        Controls.Add(_txtComprador);

        Controls.Add(CreateLabel("Itens:", left, row4Top, labelWidth));
        _txtItens = CreateTextBox(fieldLeft, row4Top - 4, 1082);
        _txtItens.PlaceholderText = "Separar itens por virgula";
        Controls.Add(_txtItens);

        Controls.Add(CreateLabel("Link:", left, row5Top, labelWidth));
        _txtUrl = CreateTextBox(fieldLeft, row5Top - 4, 1082);
        _txtUrl.PlaceholderText = "Cole aqui o link direto da licitação para monitoramento";
        Controls.Add(_txtUrl);

        _grid = new DataGridView
        {
            Left = 18,
            Top = 214,
            Width = 1142,
            Height = 390,
            AllowUserToAddRows = false,
            AllowUserToDeleteRows = false,
            ReadOnly = true,
            MultiSelect = false,
            SelectionMode = DataGridViewSelectionMode.FullRowSelect,
            RowHeadersVisible = false,
            BackgroundColor = Color.White,
            BorderStyle = BorderStyle.FixedSingle,
            AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.None
        };
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colId", Visible = false });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colEmpresa", HeaderText = "Empresa", Width = 320 });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colPortal", HeaderText = "Portal", Width = 160 });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colTipo", HeaderText = "Tipo", Width = 100 });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colCodigo", HeaderText = "Código", Width = 140 });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colCompra", HeaderText = "Compra", Width = 130 });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colComprador", HeaderText = "Comprador", Width = 292 });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colUrl", Visible = false });
        _grid.Columns.Add(new DataGridViewTextBoxColumn { Name = "colItens", Visible = false });
        Controls.Add(_grid);

        var btnNovo = new Button { Left = 18, Top = 620, Width = 90, Height = 30, Text = "Novo" };
        var btnSalvar = new Button { Left = 118, Top = 620, Width = 90, Height = 30, Text = "Salvar" };
        var btnExcluir = new Button { Left = 218, Top = 620, Width = 90, Height = 30, Text = "Excluir" };
        Controls.Add(btnNovo);
        Controls.Add(btnSalvar);
        Controls.Add(btnExcluir);

        _grid.CellClick += Grid_CellClick;
        btnNovo.Click += (_, _) => LimparForm();
        btnSalvar.Click += (_, _) => Salvar();
        btnExcluir.Click += (_, _) => Excluir();

        _cbPortal.SelectedIndex = 0;
        _cbTipo.SelectedIndex = 0;

        LoadEmpresas();
        LoadGrid();
    }

    private static Label CreateLabel(string text, int left, int top, int width)
    {
        return new Label
        {
            Left = left,
            Top = top,
            Width = width,
            Height = 24,
            Text = text,
            TextAlign = ContentAlignment.MiddleLeft
        };
    }

    private static TextBox CreateTextBox(int left, int top, int width)
    {
        return new TextBox
        {
            Left = left,
            Top = top,
            Width = width,
            Height = 24,
            BorderStyle = BorderStyle.FixedSingle
        };
    }

    private void LoadEmpresas()
    {
        _empresas.Clear();
        _cbEmpresa.Items.Clear();

        using var conn = new SqliteConnection($"Data Source={_dbPath}");
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            SELECT DISTINCT
                COALESCE(cnpj, ''),
                COALESCE(razao_social, '')
            FROM tbl_empresas
            WHERE TRIM(COALESCE(cnpj, '')) <> ''
            ORDER BY cnpj, razao_social;
        ";

        using var reader = cmd.ExecuteReader();
        while (reader.Read())
        {
            var cnpj = reader.GetString(0);
            var razao = reader.GetString(1);
            var display = string.IsNullOrWhiteSpace(razao) ? cnpj : $"{cnpj} - {razao}";
            _empresas.Add(new EmpresaOption(cnpj, display));
            _cbEmpresa.Items.Add(display);
        }

        if (_cbEmpresa.Items.Count > 0)
        {
            _cbEmpresa.SelectedIndex = 0;
        }
    }

    private void LoadGrid()
    {
        _grid.Rows.Clear();
        var jobs = _repository.LoadActiveNonComprasJobs(includeComprasGov: true);
        foreach (var job in jobs)
        {
            var id = job.Id.ToString(CultureInfo.InvariantCulture);
            var empresa = _empresas.FirstOrDefault(e => e.Cnpj == job.Cnpj)?.Display ?? job.Cnpj;

            _grid.Rows.Add(id, empresa, job.Portal, job.Tipo, job.Codigo, job.Compra, job.Comprador, job.MonitorUrl, job.Itens);
        }
    }

    private void Grid_CellClick(object? sender, DataGridViewCellEventArgs e)
    {
        if (e.RowIndex < 0 || e.RowIndex >= _grid.Rows.Count)
        {
            return;
        }

        var row = _grid.Rows[e.RowIndex];
        _selectedId = row.Cells["colId"].Value?.ToString();
        _cbEmpresa.Text = row.Cells["colEmpresa"].Value?.ToString() ?? string.Empty;
        _cbPortal.Text = row.Cells["colPortal"].Value?.ToString() ?? string.Empty;
        _cbTipo.Text = row.Cells["colTipo"].Value?.ToString() ?? string.Empty;
        _txtCodigo.Text = row.Cells["colCodigo"].Value?.ToString() ?? string.Empty;
        _txtCompra.Text = row.Cells["colCompra"].Value?.ToString() ?? string.Empty;
        _txtComprador.Text = row.Cells["colComprador"].Value?.ToString() ?? string.Empty;
        _txtUrl.Text = row.Cells["colUrl"].Value?.ToString() ?? string.Empty;
        _txtItens.Text = row.Cells["colItens"].Value?.ToString() ?? string.Empty;
    }

    private void Salvar()
    {
        var empresa = _empresas.FirstOrDefault(e => string.Equals(e.Display, _cbEmpresa.Text.Trim(), StringComparison.OrdinalIgnoreCase));
        if (empresa == null)
        {
            MessageBox.Show(this, "Selecione uma empresa cadastrada.", "Compras monitoradas", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        var portal = _cbPortal.Text.Trim();
        var tipo = _cbTipo.Text.Trim();
        var codigo = _txtCodigo.Text.Trim();
        var compra = _txtCompra.Text.Trim();
        var comprador = _txtComprador.Text.Trim();
        var itens = _txtItens.Text.Trim();
        var url = NormalizeSubmittedMonitorUrl(portal, _txtUrl.Text.Trim());

        if (string.IsNullOrWhiteSpace(portal) || string.IsNullOrWhiteSpace(url))
        {
            MessageBox.Show(this, "Preencha pelo menos portal e link da licitação.", "Compras monitoradas", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        var job = new MonitorJob
        {
            Id = long.TryParse(_selectedId, NumberStyles.Integer, CultureInfo.InvariantCulture, out var selectedId) ? selectedId : 0,
            Cnpj = empresa.Cnpj,
            Portal = portal,
            Tipo = string.IsNullOrWhiteSpace(tipo) ? "Pregão" : tipo,
            Codigo = codigo,
            Compra = compra,
            Comprador = comprador,
            Itens = itens,
            MonitorUrl = url,
            Ativo = true,
            Status = "pending",
            Origem = "LOCAL"
        };

        _repository.SaveJob(job);

        LoadGrid();
        LimparForm();
    }

    private static string NormalizeSubmittedMonitorUrl(string portal, string url)
    {
        return (url ?? string.Empty).Trim();
    }

    private void Excluir()
    {
        if (string.IsNullOrWhiteSpace(_selectedId))
        {
            return;
        }

        if (!long.TryParse(_selectedId, NumberStyles.Integer, CultureInfo.InvariantCulture, out var selectedId))
        {
            return;
        }

        var existing = _repository.LoadActiveNonComprasJobs(includeComprasGov: true)
            .FirstOrDefault(job => job.Id == selectedId);
        if (existing != null)
        {
            existing.Ativo = false;
            existing.Status = "paused";
            _repository.SaveJob(existing);
        }

        LoadGrid();
        LimparForm();
    }

    private void LimparForm()
    {
        _selectedId = null;
        if (_cbPortal.Items.Count > 0) _cbPortal.SelectedIndex = 0;
        if (_cbTipo.Items.Count > 0) _cbTipo.SelectedIndex = 0;
        if (_cbEmpresa.Items.Count > 0) _cbEmpresa.SelectedIndex = 0;
        _txtCodigo.Text = string.Empty;
        _txtCompra.Text = string.Empty;
        _txtComprador.Text = string.Empty;
        _txtItens.Text = string.Empty;
        _txtUrl.Text = string.Empty;
    }

    private sealed record EmpresaOption(string Cnpj, string Display);
}
