using System;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Data.Sqlite;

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
        LoadGrid();
    }

    private void LoadGrid()
    {
        gridDados.Rows.Clear();
        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT id, cnpj, razao_social, usuario, portal, senha, whatsapp_notify FROM tbl_empresas";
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
                    
                    gridDados.Rows.Add(id, cnpj, razao, usuario, portal, "Ativo", whatsapp, senha_raw);
                }
            }
        }
    }

    private void btnIncluir_Click(object sender, EventArgs e)
    {
        int currentCount = gridDados.Rows.Count;
        if(_userTier == "Basico" && currentCount >= 1)
        {
            MessageBox.Show("O seu plano Básico permite apenas 1 CNPJ salvo. Assine o plano Avançado.", "Bloqueio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        string portal = cbPortal.Text;
        string cnpj = txtCnpj.Text; // Sem formatação forte pra MVP, o Windows Form já aplica a mask
        string razao = txtRazao.Text;
        string usuario = txtUsuario.Text; // Geralmente mesmo que CNPJ
        string senha = txtSenha.Text;

        if (string.IsNullOrEmpty(portal) || portal == "Selecione um portal" || string.IsNullOrEmpty(cnpj) || string.IsNullOrEmpty(senha)) {
            MessageBox.Show("Preencha Portal, CNPJ e Senha obrigatórios."); return;
        }

        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            cmd.CommandText = "INSERT OR REPLACE INTO tbl_empresas (cnpj, razao_social, usuario, portal, senha, whatsapp_notify) VALUES ($cnpj, $razao, $usuario, $portal, $senha, $whatsapp)";
            cmd.Parameters.AddWithValue("$cnpj", cnpj); 
            cmd.Parameters.AddWithValue("$razao", razao);
            cmd.Parameters.AddWithValue("$usuario", usuario);
            cmd.Parameters.AddWithValue("$portal", portal);
            cmd.Parameters.AddWithValue("$senha", senha);
            cmd.Parameters.AddWithValue("$whatsapp", txtWhatsApp.Text.Trim());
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
    }
}
