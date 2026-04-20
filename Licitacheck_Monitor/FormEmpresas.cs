using System;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Data.Sqlite;
using System.Linq;

namespace Licitacheck_Robot;

public partial class FormEmpresas : Form
{
    private string _dbPath;
    private string _userTier;

    public FormEmpresas(string dbPath, string userTier)
    {
        _dbPath = dbPath;
        _userTier = userTier;
        InitializeComponent();
        AtualizarAjudaPortal();
        LoadGrid();
    }

    private void LoadGrid()
    {
        gridDados.Rows.Clear();
        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT id, cnpj, razao_social, usuario, portal, senha, whatsapp_notify, perfil FROM tbl_empresas ORDER BY cnpj, portal";
            using (var reader = cmd.ExecuteReader())
            {
                while (reader.Read())
                {
                    string id = reader.GetString(0);
                    string cnpj = reader.GetString(1);
                    string razao = reader.IsDBNull(2) ? "" : reader.GetString(2);
                    string usuario = reader.IsDBNull(3) ? "" : reader.GetString(3);
                    string portal = reader.GetString(4);
                    string senha_raw = reader.GetString(5); 
                    string whatsapp = reader.IsDBNull(6) ? "" : reader.GetString(6);
                    string perfil = reader.IsDBNull(7) ? "" : reader.GetString(7);
                    
                    gridDados.Rows.Add(id, cnpj, razao, usuario, portal, perfil, "Ativo", whatsapp, senha_raw);
                }
            }
        }
    }

    private void btnIncluir_Click(object sender, EventArgs e)
    {
        string portal = cbPortal.Text.Trim();
        string cnpj = txtCnpj.Text.Trim(); // Sem formatação forte pra MVP, o Windows Form já aplica a mask
        string cnpjDigits = new string(cnpj.Where(char.IsDigit).ToArray());
        bool cnpjJaCadastrado = gridDados.Rows
            .Cast<DataGridViewRow>()
            .Any(r => new string((r.Cells["colCnpj"].Value?.ToString() ?? string.Empty).Where(char.IsDigit).ToArray()) == cnpjDigits);
        int currentCnpjCount = gridDados.Rows
            .Cast<DataGridViewRow>()
            .Select(r => new string((r.Cells["colCnpj"].Value?.ToString() ?? string.Empty).Where(char.IsDigit).ToArray()))
            .Where(v => !string.IsNullOrWhiteSpace(v))
            .Distinct()
            .Count();
        if(_userTier == "Basico" && !cnpjJaCadastrado && currentCnpjCount >= 1)
        {
            MessageBox.Show("O seu plano Básico permite apenas 1 CNPJ salvo. Assine o plano Avançado.", "Bloqueio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        string razao = txtRazao.Text.Trim();
        string usuario = txtUsuario.Text.Trim(); // Geralmente mesmo que CNPJ
        string senha = txtSenha.Text;
        string perfil = txtPerfil.Text.Trim();

        if (string.IsNullOrEmpty(portal) || portal == "Selecione um portal" || string.IsNullOrEmpty(cnpj) || string.IsNullOrEmpty(senha)) {
            MessageBox.Show("Preencha Portal, CNPJ e Senha obrigatórios."); return;
        }
        if (string.Equals(portal, "COMPRAS MG", StringComparison.OrdinalIgnoreCase) && string.IsNullOrWhiteSpace(usuario))
        {
            MessageBox.Show("No portal Compras MG, preencha o campo Usuário / CPF com o CPF de acesso.", "CPF obrigatório", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            txtUsuario.Focus();
            return;
        }

        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            cmd.CommandText = @"
                UPDATE tbl_empresas
                SET razao_social = $razao,
                    usuario = $usuario,
                    senha = $senha,
                    whatsapp_notify = $whatsapp,
                    perfil = $perfil
                WHERE cnpj = $cnpj AND portal = $portal;

                INSERT INTO tbl_empresas (cnpj, razao_social, usuario, portal, senha, whatsapp_notify, perfil)
                SELECT $cnpj, $razao, $usuario, $portal, $senha, $whatsapp, $perfil
                WHERE changes() = 0;
            ";
            cmd.Parameters.AddWithValue("$cnpj", cnpj); 
            cmd.Parameters.AddWithValue("$razao", razao);
            cmd.Parameters.AddWithValue("$usuario", usuario);
            cmd.Parameters.AddWithValue("$portal", portal);
            cmd.Parameters.AddWithValue("$senha", senha);
            cmd.Parameters.AddWithValue("$whatsapp", txtWhatsApp.Text.Trim());
            cmd.Parameters.AddWithValue("$perfil", perfil);
            cmd.ExecuteNonQuery();
        }

        LimparForm();
        LoadGrid();
    }

    private void btnNovo_Click(object sender, EventArgs e)
    {
         LimparForm();
    }

    private void btnExcluir_Click(object sender, EventArgs e)
    {
        if (gridDados.SelectedRows.Count == 0) return;
        
        string id = gridDados.SelectedRows[0].Cells["colId"].Value?.ToString();
        if(id != null)
        {
             using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
             {
                 conn.Open();
                 var cmd = conn.CreateCommand();
                 cmd.CommandText = "DELETE FROM tbl_empresas WHERE id = $id";
                 cmd.Parameters.AddWithValue("$id", id);
                 cmd.ExecuteNonQuery();
             }
             LoadGrid();
        }
    }

    private void gridDados_CellClick(object sender, DataGridViewCellEventArgs e)
    {
         if(e.RowIndex >= 0)
         {
             var row = gridDados.Rows[e.RowIndex];
             txtCnpj.Text = row.Cells["colCnpj"].Value?.ToString();
             txtRazao.Text = row.Cells["colRazao"].Value?.ToString();
             cbPortal.Text = row.Cells["colPortal"].Value?.ToString();
             
             // Opcional: preencher usuario e senha pros textboxes
             txtUsuario.Text = row.Cells["colUsuario"].Value?.ToString();
             txtSenha.Text = row.Cells["colSenhaOculta"].Value?.ToString();
             txtWhatsApp.Text = row.Cells["colWhatsApp"].Value?.ToString();
             txtPerfil.Text = row.Cells["colPerfil"].Value?.ToString();
             AtualizarAjudaPortal();
         }
    }

    private void LimparForm()
    {
         cbPortal.SelectedIndex = 0;
         txtCnpj.Text = "";
         txtRazao.Text = "";
         txtUsuario.Text = "";
         txtSenha.Text = "";
         txtPerfil.Text = "";
         txtWhatsApp.Text = "";
         AtualizarAjudaPortal();
    }

    private void cbPortal_SelectedIndexChanged(object sender, EventArgs e)
    {
        AtualizarAjudaPortal();
    }

    private void AtualizarAjudaPortal()
    {
        var portal = cbPortal.Text?.Trim() ?? string.Empty;
        if (string.Equals(portal, "COMPRAS MG", StringComparison.OrdinalIgnoreCase))
        {
            lblUsuario.Text = "CPF / Login:";
            txtUsuario.PlaceholderText = "Digite o CPF usado no Compras MG";
        }
        else
        {
            lblUsuario.Text = "Usuário:";
            txtUsuario.PlaceholderText = "Login, e-mail ou CPF do portal";
        }
    }
}
