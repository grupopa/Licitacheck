using System;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using System.Drawing;
using System.Text.Json.Nodes;
using System.IO;
using Microsoft.Data.Sqlite;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Globalization;
using Microsoft.Web.WebView2.WinForms;

namespace Licitacheck_Robot;

public partial class Form1 : Form
{
    private string _dbPath = "licitacheck_monitor_vault.db";
    private string _userTier = "None"; // "Basico" ou "Avancado"
    private string _authEmail = "";
    private string _authPass = "";
    private string _empresaSelecionadaId = "";
    private string _cnpjSelecionado = "";
    private string _keywordFilter = "";
    private bool _pendingAutoPortalBootstrap;
    private bool _autoPortalBootstrapStarted;
    private bool _hasJumpedToModernComprasProvider = false;
    private string _cnetBearerToken = "";
    private string _cnetCaptchaHint = "";
    private string _cnetParticipanteHint = "";
    private bool _cnetComprasUrlNormalized = false;
    private const string ComprasGovLegacyRedirectUrl = "https://www.comprasnet.gov.br/assinadas/dispensa_eletronica.asp";
    private string _pendingComprasGovSecureUrl = "https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras";
    private DateTime _lastComprasGovSecureRedirectAt = DateTime.MinValue;
    private bool _comprasGovSecureSessionEstablished = false;
    private string _lastComprasGovSessionCompraId = "";
    private bool _globalRadarBootStarted = false;
    private const int MinAnoMonitoramento = 2025;
    private readonly object _responsePayloadLock = new object();
    private readonly object _chatSweepStateLock = new object();
    private string _lastParticipacoesFingerprint = string.Empty;
    private string _lastNotificacoesFingerprint = string.Empty;
    private string _lastChatFingerprint = string.Empty;
    private string _lastMensagensFeedFingerprint = string.Empty;
    private string _lastUnreadCountFingerprint = string.Empty;
    private string _lastPcpChatFingerprint = string.Empty;
    private string _lastPcpApiFingerprint = string.Empty;
    private string _lastBllMessagesFingerprint = string.Empty;
    private string _lastBllSignalrFingerprint = string.Empty;
    private string _lastBllDomListFingerprint = string.Empty;
    private string _lastBllBatchListFingerprint = string.Empty;
    private string _lastCmgChatFingerprint = string.Empty;
    private string _lastCmgApiFingerprint = string.Empty;
    private DateTime _lastParticipacoesAt = DateTime.MinValue;
    private DateTime _lastNotificacoesAt = DateTime.MinValue;
    private DateTime _lastChatAt = DateTime.MinValue;
    private DateTime _lastMensagensFeedAt = DateTime.MinValue;
    private DateTime _lastUnreadCountAt = DateTime.MinValue;
    private DateTime _lastPcpChatAt = DateTime.MinValue;
    private DateTime _lastPcpApiAt = DateTime.MinValue;
    private DateTime _lastBllMessagesAt = DateTime.MinValue;
    private DateTime _lastBllSignalrAt = DateTime.MinValue;
    private DateTime _lastBllDomListAt = DateTime.MinValue;
    private DateTime _lastBllBatchListAt = DateTime.MinValue;
    private DateTime _lastCmgChatAt = DateTime.MinValue;
    private DateTime _lastCmgApiAt = DateTime.MinValue;
    private DateTime _lastChatSweepAt = DateTime.MinValue;
    private DateTime _lastMensagensFeedSweepAt = DateTime.MinValue;
    private bool _chatSweepRunning;
    private int _chatSweepCursor;
    private readonly object _participacoesPaginationLock = new object();
    private DateTime _lastParticipacoesPaginationAt = DateTime.MinValue;
    private bool _participacoesPaginationRunning;
    private bool _suppressRadarSelectionSync;
    private string _lastSelectionSweepAuctionId = string.Empty;
    private DateTime _lastSelectionSweepAt = DateTime.MinValue;
    private bool _historicoBootstrapExecutado;
    private DateTime _lastSniperLoopPulseAt = DateTime.MinValue;
    private readonly Dictionary<string, string> _compradorOrgaoCache = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _compradorOrgaoLookupInFlight = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    private readonly object _compradorOrgaoLookupLock = new object();
    private readonly Dictionary<string, (string Comprador, string NumeroCompra, string Tipo, string Orgao)> _bllParamContextCache =
        new Dictionary<string, (string Comprador, string NumeroCompra, string Tipo, string Orgao)>(StringComparer.Ordinal);
    private readonly MonitorJobRepository _monitorJobRepository;
    private readonly MonitorEventPersistenceService _monitorEventPersistence;
    private readonly NonComprasMonitorOrchestrator _nonComprasMonitorOrchestrator;

    // Estado do Radar Master-Detail
    private List<RadarCompra> _radarCompras = new List<RadarCompra>();
    private RadarCompra? _compraSelecionada;
    private int _totalMensagensScanned = 0;
    private GeminiService _gemini = new GeminiService();
    private System.Windows.Forms.Timer _antiIdleTimer = new System.Windows.Forms.Timer();

    public Form1()
    {
        _monitorJobRepository = new MonitorJobRepository(_dbPath);
        _monitorEventPersistence = new MonitorEventPersistenceService(_dbPath);
        _nonComprasMonitorOrchestrator = new NonComprasMonitorOrchestrator(
            _monitorJobRepository,
            _monitorEventPersistence,
            new INonComprasPortalAdapter[]
            {
                new BllMonitorAdapter(),
                new PcpMonitorAdapter(),
                new LicitarDigitalMonitorAdapter(),
                new ComprasMgMonitorAdapter(),
                new BncMonitorAdapter()
            });

        InitializeComponent();
        LoadSavedCredentials();
        InitializeInternalDiagnostics();
        this.WindowState = FormWindowState.Maximized;

        tabPageSaas.Resize += (s, e) => {
            panelLicitacheckLock.Left = (tabPageSaas.Width - panelLicitacheckLock.Width) / 2;
            panelLicitacheckLock.Top = (tabPageSaas.Height - panelLicitacheckLock.Height) / 2;
        };
        InitializeDatabase();
        _nonComprasMonitorOrchestrator.JobStatusChanged += HandleNonComprasJobStatusChanged;
        InitializePortalAdapters();
        InitializePortalSessionTabs();
        LoadEmpresasIntoGrid();
        InitializeMonitorMode();
        InitializeMonitorDashboardUi();
        InitializeProfessionalsUI();
        InitializeAsync();
        
        // Timer de Keep-Alive (A cada 3 minutos)
        _antiIdleTimer.Interval = 180000;
        _antiIdleTimer.Tick += AntiIdleTimer_Tick;
    }

    private void AntiIdleTimer_Tick(object? sender, EventArgs e)
    {
        if (webView.CoreWebView2 != null && _hasJumpedToModernComprasProvider)
        {
            LogMonitor("KEEP-ALIVE", "Enviando pulso de atividade invisivel para manter sessao do gov.br (Anti-Timeout)...");
            // Clica no botao de atualizacao nativo se existir, senao da um reload silencioso
            webView.CoreWebView2.ExecuteScriptAsync(@"
                try {
                    let btnRefresh = document.querySelector('button .fa-sync-alt') || document.querySelector('.icon-refresh');
                    if(btnRefresh) { 
                        btnRefresh.closest('button').click(); 
                    } else {
                        // O painel faz auto-fetch, mas podemos tocar o objeto window
                        window.dispatchEvent(new Event('mousemove'));
                        window.dispatchEvent(new Event('scroll'));
                    }
                } catch(err) {}
            ");
        }
    }

    private void InitializeDatabase()
    {
        bool isNew = !File.Exists(_dbPath);
        using (var connection = new SqliteConnection($"Data Source={_dbPath}"))
        {
            connection.Open();
            var command = connection.CreateCommand();
            command.CommandText = @"
                CREATE TABLE IF NOT EXISTS tbl_empresas (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cnpj TEXT,
                    razao_social TEXT,
                    usuario TEXT,
                    portal TEXT,
                    senha TEXT,
                    perfil TEXT DEFAULT ''
                );
            ";
            command.ExecuteNonQuery();

            // Cache Físico de Pregões (Offline)
            var cmdCompras = connection.CreateCommand();
            cmdCompras.CommandText = @"
                CREATE TABLE IF NOT EXISTS tbl_compras_gov (
                    auction_id TEXT PRIMARY KEY,
                    comprador TEXT,
                    numero_compra TEXT,
                    compra_codigo TEXT,
                    orgao TEXT,
                    status TEXT,
                    modalidade TEXT,
                    portal TEXT,
                    ultima_leitura TEXT,
                    compra_identity_key TEXT,
                    cnpj_vinculado TEXT
                );
            ";
            cmdCompras.ExecuteNonQuery();

            var cmdCompradorAlias = connection.CreateCommand();
            cmdCompradorAlias.CommandText = @"
                CREATE TABLE IF NOT EXISTS tbl_comprador_orgao_cache (
                    comprador TEXT PRIMARY KEY,
                    orgao TEXT,
                    atualizado_em TEXT
                );
            ";
            cmdCompradorAlias.ExecuteNonQuery();

            var cmdComprasMonitoradas = connection.CreateCommand();
            cmdComprasMonitoradas.CommandText = @"
                CREATE TABLE IF NOT EXISTS tbl_compras_monitoradas (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cnpj TEXT,
                    portal TEXT,
                    tipo TEXT,
                    codigo TEXT,
                    compra TEXT,
                    comprador TEXT,
                    itens TEXT,
                    monitor_url TEXT,
                    ativo INTEGER DEFAULT 1,
                    criado_em TEXT DEFAULT CURRENT_TIMESTAMP
                );
            ";
            cmdComprasMonitoradas.ExecuteNonQuery();

            // Cache de Mensagens
            var cmdMsgs = connection.CreateCommand();
            cmdMsgs.CommandText = @"
                CREATE TABLE IF NOT EXISTS tbl_mensagens_gov (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    auction_id TEXT,
                    compra_identity_key TEXT,
                    item TEXT,
                    data_hora TEXT,
                    remetente TEXT,
                    texto TEXT,
                    lida INTEGER DEFAULT 0,
                    citou_empresa INTEGER DEFAULT 0,
                    cnpj_vinculado TEXT,
                    message_hash TEXT
                );
            ";
            cmdMsgs.ExecuteNonQuery();

            try
            {
                var cmdMsgIdx = connection.CreateCommand();
                cmdMsgIdx.CommandText = @"
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_mensagens_gov_hash
                    ON tbl_mensagens_gov (cnpj_vinculado, auction_id, message_hash)
                    WHERE message_hash <> '';
                ";
                cmdMsgIdx.ExecuteNonQuery();
            }
            catch
            {
            }

            // Migration para adicionar a coluna 'usuario' em bancos antigos pra o programa não crashar
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_empresas ADD COLUMN usuario TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { } 

            // Migration para adicionar a coluna 'whatsapp_notify'
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_empresas ADD COLUMN whatsapp_notify TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { } 
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_empresas ADD COLUMN perfil TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }

            EnsureEmpresasPortalCredentialSchema(connection);

            // Migration em bancos antigos (cache de compras)
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_gov ADD COLUMN comprador TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_gov ADD COLUMN compra_codigo TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_gov ADD COLUMN portal TEXT DEFAULT 'CN';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_gov ADD COLUMN ultima_leitura TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_gov ADD COLUMN compra_identity_key TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }

            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_monitoradas ADD COLUMN itens TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_monitoradas ADD COLUMN monitor_url TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_compras_monitoradas ADD COLUMN ativo INTEGER DEFAULT 1;";
                cmdMigrate.ExecuteNonQuery();
            } catch { }

            _monitorJobRepository.EnsureSchema();

            try
            {
                var cmdBackfillAlias = connection.CreateCommand();
                cmdBackfillAlias.CommandText = @"
                    INSERT OR REPLACE INTO tbl_comprador_orgao_cache (comprador, orgao, atualizado_em)
                    SELECT DISTINCT
                        TRIM(comprador),
                        TRIM(orgao),
                        datetime('now')
                    FROM tbl_compras_gov
                    WHERE TRIM(COALESCE(comprador, '')) <> ''
                      AND TRIM(COALESCE(orgao, '')) <> ''
                      AND LOWER(TRIM(orgao)) <> 'carregando...'
                      AND LOWER(TRIM(orgao)) <> 'órgão desconhecido'
                      AND LOWER(TRIM(orgao)) <> 'orgão desconhecido';
                ";
                cmdBackfillAlias.ExecuteNonQuery();
            } catch { }

            // Migration em bancos antigos (cache de mensagens)
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_mensagens_gov ADD COLUMN compra_identity_key TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_mensagens_gov ADD COLUMN cnpj_vinculado TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_mensagens_gov ADD COLUMN message_hash TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_mensagens_gov ADD COLUMN item TEXT DEFAULT '';";
                cmdMigrate.ExecuteNonQuery();
            } catch { }
            try {
                var cmdMigrate = connection.CreateCommand();
                cmdMigrate.CommandText = "ALTER TABLE tbl_mensagens_gov ADD COLUMN citou_empresa INTEGER DEFAULT 0;";
                cmdMigrate.ExecuteNonQuery();
            } catch { }

            try
            {
                var cmdMsgIdx = connection.CreateCommand();
                cmdMsgIdx.CommandText = @"
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_mensagens_gov_hash
                    ON tbl_mensagens_gov (cnpj_vinculado, auction_id, message_hash)
                    WHERE message_hash <> '';
                ";
                cmdMsgIdx.ExecuteNonQuery();
            }
            catch
            {
            }
        }
    }

    private void HandleNonComprasJobStatusChanged(MonitorJob job, string state)
    {
        if (job == null || string.IsNullOrWhiteSpace(job.Portal))
        {
            return;
        }

        var detail = string.IsNullOrWhiteSpace(job.Compra)
            ? $"Job {job.Id} em {state}."
            : $"Job {job.Id}: {job.Compra} em {state}.";

        LogMonitor("JOB", $"{job.Portal} | {detail}");
    }

    private static void EnsureEmpresasPortalCredentialSchema(SqliteConnection connection)
    {
        try
        {
            var tableInfo = connection.CreateCommand();
            tableInfo.CommandText = "PRAGMA table_info(tbl_empresas);";
            var columns = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var reader = tableInfo.ExecuteReader())
            {
                while (reader.Read())
                {
                    columns.Add(reader["name"]?.ToString() ?? string.Empty);
                }
            }

            var hasWhatsapp = columns.Contains("whatsapp_notify");
            var hasUsuario = columns.Contains("usuario");
            var hasPerfil = columns.Contains("perfil");

            var indexList = connection.CreateCommand();
            indexList.CommandText = "PRAGMA index_list(tbl_empresas);";
            var hasCnpjOnlyUnique = false;
            using (var reader = indexList.ExecuteReader())
            {
                while (reader.Read())
                {
                    var unique = Convert.ToInt32(reader["unique"] ?? 0) == 1;
                    var origin = reader["origin"]?.ToString() ?? string.Empty;
                    var indexName = reader["name"]?.ToString() ?? string.Empty;
                    if (!unique || string.IsNullOrWhiteSpace(indexName))
                    {
                        continue;
                    }

                    var idxInfo = connection.CreateCommand();
                    idxInfo.CommandText = $"PRAGMA index_info({QuoteSqliteIdentifier(indexName)});";
                    var indexedColumns = new List<string>();
                    using (var idxReader = idxInfo.ExecuteReader())
                    {
                        while (idxReader.Read())
                        {
                            indexedColumns.Add(idxReader["name"]?.ToString() ?? string.Empty);
                        }
                    }

                    if (indexedColumns.Count == 1 &&
                        indexedColumns[0].Equals("cnpj", StringComparison.OrdinalIgnoreCase) &&
                        origin.Equals("u", StringComparison.OrdinalIgnoreCase))
                    {
                        hasCnpjOnlyUnique = true;
                        break;
                    }
                }
            }

            if (hasCnpjOnlyUnique)
            {
                using var tx = connection.BeginTransaction();
                var createNew = connection.CreateCommand();
                createNew.Transaction = tx;
                createNew.CommandText = @"
                    CREATE TABLE IF NOT EXISTS tbl_empresas_v2 (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        cnpj TEXT,
                        razao_social TEXT,
                        usuario TEXT,
                        portal TEXT,
                        senha TEXT,
                        whatsapp_notify TEXT DEFAULT '',
                        perfil TEXT DEFAULT ''
                    );
                ";
                createNew.ExecuteNonQuery();

                var copy = connection.CreateCommand();
                copy.Transaction = tx;
                copy.CommandText = $@"
                    INSERT INTO tbl_empresas_v2 (id, cnpj, razao_social, usuario, portal, senha, whatsapp_notify, perfil)
                    SELECT
                        id,
                        cnpj,
                        razao_social,
                        {(hasUsuario ? "usuario" : "''")} AS usuario,
                        portal,
                        senha,
                        {(hasWhatsapp ? "whatsapp_notify" : "''")} AS whatsapp_notify,
                        {(hasPerfil ? "perfil" : "''")} AS perfil
                    FROM tbl_empresas
                    GROUP BY TRIM(COALESCE(cnpj, '')), TRIM(COALESCE(portal, ''));
                ";
                copy.ExecuteNonQuery();

                var dropOld = connection.CreateCommand();
                dropOld.Transaction = tx;
                dropOld.CommandText = "DROP TABLE tbl_empresas;";
                dropOld.ExecuteNonQuery();

                var rename = connection.CreateCommand();
                rename.Transaction = tx;
                rename.CommandText = "ALTER TABLE tbl_empresas_v2 RENAME TO tbl_empresas;";
                rename.ExecuteNonQuery();

                tx.Commit();
            }

            var idx = connection.CreateCommand();
            idx.CommandText = @"
                CREATE UNIQUE INDEX IF NOT EXISTS idx_empresas_cnpj_portal
                ON tbl_empresas (cnpj, portal);
            ";
            idx.ExecuteNonQuery();
        }
        catch (Exception ex)
        {
            try
            {
                File.AppendAllText("monitor_schema_errors.log", $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] Falha migrando tbl_empresas: {ex.Message}{Environment.NewLine}");
            }
            catch
            {
            }
        }
    }

    private static string QuoteSqliteIdentifier(string identifier)
    {
        return "\"" + identifier.Replace("\"", "\"\"") + "\"";
    }

    private void gridRadarCompras_CellClick(object sender, DataGridViewCellEventArgs e)
    {
        SelectRadarCompraByRowIndex(e.RowIndex, true);
    }

    private void gridRadarCompras_SelectionChanged(object? sender, EventArgs e)
    {
        if (_suppressRadarSelectionSync)
        {
            return;
        }

        if (gridRadarCompras.CurrentRow == null || gridRadarCompras.CurrentRow.Index < 0)
        {
            return;
        }

        SelectRadarCompraByRowIndex(gridRadarCompras.CurrentRow.Index, false);
    }

    private void SelectRadarCompraByRowIndex(int rowIndex, bool forceSweepWhenEmpty)
    {
        if (rowIndex < 0 || rowIndex >= gridRadarCompras.Rows.Count)
        {
            return;
        }

        var row = gridRadarCompras.Rows[rowIndex];
        if (!row.Visible)
        {
            return;
        }

        string auctionId = row.Cells["colRadCompId"].Value?.ToString() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(auctionId))
        {
            return;
        }

        var targetCompra = _radarCompras.Find(c => c.AuctionId == auctionId);
        if (targetCompra == null)
        {
            return;
        }

        _compraSelecionada = ResolveCompraAliasForMessages(targetCompra);
        if (_compraSelecionada == null)
        {
            return;
        }

        if (_compraSelecionada.Mensagens.Count == 0)
        {
            LoadCachedMessagesForCompra(_compraSelecionada);
        }

        AtualizarGridMensagensDetail();
        {
            var now = DateTime.UtcNow;
            var shouldForceSweep =
                forceSweepWhenEmpty ||
                !string.Equals(_lastSelectionSweepAuctionId, _compraSelecionada.AuctionId, StringComparison.Ordinal) ||
                (now - _lastSelectionSweepAt).TotalSeconds > 8;

            if (shouldForceSweep)
            {
                _lastSelectionSweepAuctionId = _compraSelecionada.AuctionId;
                _lastSelectionSweepAt = now;
                _ = TriggerChatSweepFromRadarAsync("selecao-manual", true, _compraSelecionada.AuctionId);
            }
        }
    }

    private static string NormalizeRadarMessageText(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return string.Empty;
        }

        var normalized = Regex.Replace(text.Trim(), @"\s+", " ");
        return normalized.ToUpperInvariant();
    }

    private static string BuildRadarMessageDedupKey(
        string explicitId,
        string auctionId,
        string compraIdentityKey,
        string item,
        string dataHora,
        string remetente,
        string texto)
    {
        if (!string.IsNullOrWhiteSpace(explicitId))
        {
            return $"id::{explicitId.Trim()}";
        }

        var normalizedText = NormalizeRadarMessageText(texto);
        var normalizedDate = NormalizeRadarMessageText(dataHora);
        var normalizedSender = NormalizeRadarMessageText(remetente);
        var normalizedItem = new string((item ?? string.Empty).Where(char.IsDigit).ToArray());
        var scope = !string.IsNullOrWhiteSpace(auctionId) ? auctionId : compraIdentityKey;
        return $"sig::{scope}::{normalizedItem}::{normalizedDate}::{normalizedSender}::{normalizedText}";
    }

    private static string BuildRadarMessageSemanticKey(string item, string dataHora, string remetente, string texto)
    {
        var normalizedItem = new string((item ?? string.Empty).Where(char.IsDigit).ToArray());
        var normalizedSender = NormalizeRadarMessageText(remetente);
        var normalizedText = NormalizeRadarMessageText(texto);
        var dayKey = ParseRadarDateOrMin(dataHora) == DateTime.MinValue
            ? NormalizeRadarMessageText(dataHora)
            : ParseRadarDateOrMin(dataHora).ToString("yyyy-MM-dd");
        return $"sem::{normalizedItem}::{dayKey}::{normalizedSender}::{normalizedText}";
    }

    private static RadarMensagem? FindRadarMessageDuplicate(
        IEnumerable<RadarMensagem> messages,
        string dedupKey,
        string item,
        string texto,
        string dataHora,
        string remetente)
    {
        var semanticKey = BuildRadarMessageSemanticKey(item, dataHora, remetente, texto);
        foreach (var existing in messages)
        {
            if (IsRadarMessageDuplicate(existing, dedupKey, texto, dataHora, remetente))
            {
                return existing;
            }

            var existingSemanticKey = BuildRadarMessageSemanticKey(existing.Item, existing.DataHora, existing.Remetente, existing.Texto);
            if (string.Equals(existingSemanticKey, semanticKey, StringComparison.Ordinal))
            {
                return existing;
            }
        }

        return null;
    }

    private static bool MergeRadarMessage(RadarMensagem existing, RadarMensagem incoming)
    {
        var changed = false;
        var existingDate = ParseRadarDateOrMin(existing.DataHora);
        var incomingDate = ParseRadarDateOrMin(incoming.DataHora);

        if (incomingDate > existingDate || (existingDate == DateTime.MinValue && !string.IsNullOrWhiteSpace(incoming.DataHora)))
        {
            existing.DataHora = incoming.DataHora;
            changed = true;
        }

        if (string.IsNullOrWhiteSpace(existing.Item) && !string.IsNullOrWhiteSpace(incoming.Item))
        {
            existing.Item = incoming.Item;
            changed = true;
        }

        if (string.IsNullOrWhiteSpace(existing.MessageKey) && !string.IsNullOrWhiteSpace(incoming.MessageKey))
        {
            existing.MessageKey = incoming.MessageKey;
            changed = true;
        }

        if (incoming.CitouEmpresa && !existing.CitouEmpresa)
        {
            existing.CitouEmpresa = true;
            changed = true;
        }

        if (!incoming.Lida && existing.Lida)
        {
            existing.Lida = false;
            changed = true;
        }

        return changed;
    }

    private static bool IsRadarMessageDuplicate(RadarMensagem existing, string dedupKey, string texto, string dataHora, string remetente)
    {
        if (!string.IsNullOrWhiteSpace(dedupKey) &&
            string.Equals(existing.MessageKey, dedupKey, StringComparison.Ordinal))
        {
            return true;
        }

        return string.Equals(existing.Texto, texto, StringComparison.Ordinal) &&
               string.Equals(existing.DataHora, dataHora, StringComparison.Ordinal) &&
               string.Equals(existing.Remetente, remetente, StringComparison.Ordinal);
    }

    private RadarCompra ResolveCompraAliasForMessages(RadarCompra compra)
    {
        if (compra.Mensagens.Count > 0 || string.IsNullOrWhiteSpace(compra.CompraIdentityKey))
        {
            return compra;
        }

        var fallback = _radarCompras
            .Where(c =>
                !ReferenceEquals(c, compra) &&
                string.Equals(c.CompraIdentityKey, compra.CompraIdentityKey, StringComparison.Ordinal) &&
                c.Mensagens.Count > 0)
            .OrderByDescending(c => c.Mensagens.Count)
            .FirstOrDefault();

        if (fallback != null)
        {
            foreach (var msg in fallback.Mensagens)
            {
                if (compra.Mensagens.Any(m =>
                    m.Texto == msg.Texto &&
                    m.DataHora == msg.DataHora &&
                    m.Remetente == msg.Remetente))
                {
                    continue;
                }

                compra.Mensagens.Add(new RadarMensagem
                {
                    Item = msg.Item,
                    DataHora = msg.DataHora,
                    Remetente = msg.Remetente,
                    Texto = msg.Texto,
                    MessageKey = msg.MessageKey,
                    Lida = msg.Lida,
                    CitouEmpresa = msg.CitouEmpresa
                });
            }

            compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, fallback.UltimaLeitura);
            LogMonitor("RADAR", $"Compra com alias resolvido para mensagens: {compra.AuctionId} <= {fallback.AuctionId}");
        }

        return compra;
    }

    private void AtualizarGridMensagensDetail()
    {
        if (_compraSelecionada == null) return;
        this.Invoke(new Action(() => {
            gridRadarMensagens.ColumnHeadersVisible = true;
            gridRadarMensagens.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing;
            gridRadarMensagens.ColumnHeadersHeight = 24;
            gridRadarMensagens.DefaultCellStyle.WrapMode = DataGridViewTriState.False;
            gridRadarMensagens.AutoSizeRowsMode = DataGridViewAutoSizeRowsMode.None;
            gridRadarMensagens.RowTemplate.Height = 22;
            gridRadarMensagens.EnableHeadersVisualStyles = false;
            if (gridRadarMensagens.Columns.Contains("colRadMsgItem"))
            {
                gridRadarMensagens.Columns["colRadMsgItem"].HeaderText = "Item";
            }
            if (gridRadarMensagens.Columns.Contains("colRadMsgDataHora"))
            {
                gridRadarMensagens.Columns["colRadMsgDataHora"].HeaderText = "Data/Hora";
            }
            if (gridRadarMensagens.Columns.Contains("colRadMsgTexto"))
            {
                gridRadarMensagens.Columns["colRadMsgTexto"].HeaderText = "Mensagem";
            }
            gridRadarMensagens.Rows.Clear();
            foreach (var msg in _compraSelecionada.Mensagens
                .OrderByDescending(m => ParseRadarDateOrMin(m.DataHora))
                .ThenByDescending(m => m.DataHora))
            {
                var itemDisplay = string.IsNullOrWhiteSpace(msg.Item) ? "-" : msg.Item;
                var dataHoraDisplay = string.IsNullOrWhiteSpace(msg.DataHora) ? "-" : msg.DataHora;
                var textoDisplay = string.IsNullOrWhiteSpace(msg.Remetente) || msg.Remetente.Equals("Sistema", StringComparison.OrdinalIgnoreCase)
                    ? msg.Texto
                    : $"[{msg.Remetente}] {msg.Texto}";

                var rowIndex = gridRadarMensagens.Rows.Add(itemDisplay, dataHoraDisplay, textoDisplay);
                if (rowIndex >= 0)
                {
                    gridRadarMensagens.Rows[rowIndex].Height = 22;
                }
                if (rowIndex >= 0 && msg.CitouEmpresa)
                {
                    var row = gridRadarMensagens.Rows[rowIndex];
                    row.DefaultCellStyle.ForeColor = Color.FromArgb(114, 35, 58);
                    row.DefaultCellStyle.BackColor = Color.FromArgb(255, 244, 219);
                    row.DefaultCellStyle.SelectionBackColor = Color.FromArgb(255, 229, 190);
                    row.DefaultCellStyle.SelectionForeColor = Color.FromArgb(90, 23, 45);
                }
            }
            if (gridRadarMensagens.Rows.Count > 0)
                gridRadarMensagens.FirstDisplayedScrollingRowIndex = 0;
            ApplyRadarMensagemFilter();
        }));
    }

    private void RefreshRadarHighlights()
    {
        foreach (var compra in _radarCompras)
        {
            UpdateRadarCompraVisual(compra);
        }

        if (_compraSelecionada != null)
        {
            AtualizarGridMensagensDetail();
        }
    }

    private void UpdateRadarCompraVisual(RadarCompra compra)
    {
        var row = gridRadarCompras.Rows.Cast<DataGridViewRow>()
            .FirstOrDefault(r => r.Cells["colRadCompId"].Value?.ToString() == compra.AuctionId);

        if (row == null)
        {
            return;
        }

        row.Cells["colRadCompComprador"].Value = BuildCompradorDisplay(compra);
        row.Cells["colRadCompNum"].Value = string.IsNullOrWhiteSpace(compra.NumeroCompra) ? compra.AuctionId : compra.NumeroCompra;
        row.Cells["colRadCompTipo"].Value = string.IsNullOrWhiteSpace(compra.Tipo) ? "Pregão" : compra.Tipo;
        row.Cells["colRadCompPortal"].Value = string.IsNullOrWhiteSpace(compra.Portal) ? "CN" : compra.Portal;
        row.Cells["colRadCompUltLeitura"].Value = FormatRadarDateForGrid(compra.UltimaLeitura);
        row.Cells["colRadCompOrgao"].Value = string.IsNullOrWhiteSpace(compra.Orgao) ? "Carregando..." : compra.Orgao;
        row.Cells["colRadCompStatus"].Value = compra.Status;

        if (_chkRadarVisual != null && !_chkRadarVisual.Checked)
        {
            row.DefaultCellStyle.BackColor = Color.White;
            return;
        }

        if (compra.Status == "Alerta")
        {
            row.DefaultCellStyle.BackColor = Color.FromArgb(198, 239, 206);
            return;
        }

        if (compra.Status == "Novo" || compra.Status == "Atualizado")
        {
            row.DefaultCellStyle.BackColor = Color.FromArgb(226, 239, 218);
            return;
        }

        if (compra.Status == "Lido" || compra.Status == "Em Andamento")
        {
            row.DefaultCellStyle.BackColor = Color.White;
            return;
        }

        if (!string.IsNullOrWhiteSpace(_keywordFilter) && compra.Mensagens.Any(m => MessageMatchesKeywordFilter(m.Texto)))
        {
            row.DefaultCellStyle.BackColor = Color.LemonChiffon;
            return;
        }

        row.DefaultCellStyle.BackColor = Color.White;
    }

    private bool MessageMatchesKeywordFilter(string text)
    {
        if (string.IsNullOrWhiteSpace(_keywordFilter))
        {
            return false;
        }

        var upperText = text.ToUpperInvariant();
        return _keywordFilter
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Any(keyword => upperText.Contains(keyword.ToUpperInvariant()));
    }

    private string BuildCompradorDisplay(RadarCompra compra)
    {
        var comprador = (compra.Comprador ?? string.Empty).Trim();
        var orgao = ResolveOrgaoFallback(compra).Trim();

        if (string.IsNullOrWhiteSpace(comprador))
        {
            if (string.IsNullOrWhiteSpace(orgao) || orgao == "Carregando...")
            {
                return "Carregando...";
            }

            return TruncateGridText(orgao, 34);
        }

        if (string.IsNullOrWhiteSpace(orgao) || orgao == "Carregando...")
        {
            return comprador;
        }

        return $"{comprador} - {TruncateGridText(orgao, 22)}";
    }

    private string ResolveOrgaoFallback(RadarCompra compra)
    {
        var orgao = NormalizeRadarOrgao(compra.Orgao);
        if (!string.IsNullOrWhiteSpace(orgao))
        {
            return orgao;
        }

        var comprador = (compra.Comprador ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(comprador))
        {
            return orgao;
        }

        var cache = ResolveCompradorOrgaoCached(comprador);
        if (!string.IsNullOrWhiteSpace(cache))
        {
            return cache;
        }

        var alias = _radarCompras.FirstOrDefault(c =>
            !ReferenceEquals(c, compra) &&
            string.Equals((c.Comprador ?? string.Empty).Trim(), comprador, StringComparison.OrdinalIgnoreCase) &&
            !string.IsNullOrWhiteSpace(NormalizeRadarOrgao(c.Orgao)));
        return NormalizeRadarOrgao(alias?.Orgao) ?? orgao;
    }

    private static string BuildRadarDetailTitle(RadarCompra compra)
    {
        var portal = string.IsNullOrWhiteSpace(compra.Portal) ? "CN" : compra.Portal;
        var comprador = string.IsNullOrWhiteSpace(compra.Comprador) ? "-----" : compra.Comprador;
        var orgao = string.IsNullOrWhiteSpace(compra.Orgao) ? "Órgão não identificado" : compra.Orgao;
        var compraCodigo = string.IsNullOrWhiteSpace(compra.NumeroCompra) ? compra.AuctionId : compra.NumeroCompra;
        return $"[{portal}] {comprador} - {orgao} - {compraCodigo}";
    }

    private static string TruncateGridText(string value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length <= maxLength)
        {
            return value;
        }

        return value.Substring(0, Math.Max(0, maxLength - 3)) + "...";
    }

    private static string FormatRadarDateForGrid(string? rawValue)
    {
        if (string.IsNullOrWhiteSpace(rawValue))
        {
            return "01/01/00 00...";
        }

        if (DateTime.TryParse(rawValue, out var parsed))
        {
            return parsed.ToString("dd/MM/yy HH:mm");
        }

        var normalized = rawValue.Trim();
        if (normalized.Length > 14)
        {
            return normalized.Substring(0, 14) + "...";
        }

        return normalized;
    }

    private static DateTime ParseRadarDateOrMin(string? rawValue)
    {
        if (string.IsNullOrWhiteSpace(rawValue))
        {
            return DateTime.MinValue;
        }

        return DateTime.TryParse(rawValue, out var parsed)
            ? parsed
            : DateTime.MinValue;
    }

    private static string NormalizeCompraTipo(string? modalidadeRaw)
    {
        if (string.IsNullOrWhiteSpace(modalidadeRaw))
        {
            return "Pregão";
        }

        var upper = modalidadeRaw.Trim().ToUpperInvariant();
        if (upper == "6" || upper.Contains("DISP"))
        {
            return "Dispensa";
        }

        return "Pregão";
    }

    private static string ResolveCompradorCode(string? uasgRaw, string? auctionIdFallback)
    {
        var uasgDigits = new string((uasgRaw ?? string.Empty).Where(char.IsDigit).ToArray());
        if (!string.IsNullOrWhiteSpace(uasgDigits))
        {
            return uasgDigits;
        }

        var auctionDigits = new string((auctionIdFallback ?? string.Empty).Where(char.IsDigit).ToArray());
        if (auctionDigits.Length >= 5)
        {
            return auctionDigits.Substring(0, 5);
        }

        return string.Empty;
    }

    private static string NormalizeRadarOrgao(string? orgao)
    {
        var value = (orgao ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }

        if (string.Equals(value, "Carregando...", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(value, "Órgão Desconhecido", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(value, "Orgao Desconhecido", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(value, "Orgão Desconhecido", StringComparison.OrdinalIgnoreCase))
        {
            return string.Empty;
        }

        return value;
    }

    private void LoadCompradorOrgaoCache(SqliteConnection conn)
    {
        _compradorOrgaoCache.Clear();

        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            SELECT TRIM(COALESCE(comprador, '')), TRIM(COALESCE(orgao, ''))
            FROM tbl_comprador_orgao_cache
            WHERE TRIM(COALESCE(comprador, '')) <> ''
              AND TRIM(COALESCE(orgao, '')) <> '';
        ";
        using var reader = cmd.ExecuteReader();
        while (reader.Read())
        {
            var comprador = reader.GetString(0).Trim();
            var orgao = NormalizeRadarOrgao(reader.GetString(1));
            if (!string.IsNullOrWhiteSpace(comprador) && !string.IsNullOrWhiteSpace(orgao))
            {
                _compradorOrgaoCache[comprador] = orgao;
            }
        }
    }

    private string ResolveCompradorOrgaoCached(string? comprador)
    {
        var key = (comprador ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(key))
        {
            return string.Empty;
        }

        if (_compradorOrgaoCache.TryGetValue(key, out var orgao) && !string.IsNullOrWhiteSpace(orgao))
        {
            return orgao;
        }

        var alias = _radarCompras.FirstOrDefault(c =>
            string.Equals((c.Comprador ?? string.Empty).Trim(), key, StringComparison.OrdinalIgnoreCase) &&
            !string.IsNullOrWhiteSpace(NormalizeRadarOrgao(c.Orgao)));
        return NormalizeRadarOrgao(alias?.Orgao);
    }

    private bool HasCompradorOrgaoResolved(string? comprador)
    {
        return !string.IsNullOrWhiteSpace(ResolveCompradorOrgaoCached(comprador));
    }

    private void EnqueueCompradorOrgaoApiLookup(string? comprador)
    {
        var key = (comprador ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(key) || HasCompradorOrgaoResolved(key))
        {
            return;
        }

        lock (_compradorOrgaoLookupLock)
        {
            if (_compradorOrgaoLookupInFlight.Contains(key))
            {
                return;
            }

            _compradorOrgaoLookupInFlight.Add(key);
        }

        _ = Task.Run(async () =>
        {
            try
            {
                var orgao = await ResolveCompradorOrgaoViaApiAsync(key);
                if (!string.IsNullOrWhiteSpace(orgao))
                {
                    LogMonitor("UASG API", $"Comprador {key} resolvido via API oficial: {orgao}");
                    RememberCompradorOrgao(key, orgao);
                }
                else
                {
                    LogMonitor("UASG API", $"Nenhum nome encontrado na API oficial para o comprador {key}.");
                }
            }
            catch (Exception ex)
            {
                LogMonitor("UASG API", $"Falha consultando comprador {key}: {ex.Message}");
            }
            finally
            {
                lock (_compradorOrgaoLookupLock)
                {
                    _compradorOrgaoLookupInFlight.Remove(key);
                }
            }
        });
    }

    private void EnqueueCompradorOrgaoApiLookupForMissingRows()
    {
        var pendentes = _radarCompras
            .Where(c => string.IsNullOrWhiteSpace(NormalizeRadarOrgao(c.Orgao)))
            .Select(c => (c.Comprador ?? string.Empty).Trim())
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        foreach (var comprador in pendentes)
        {
            EnqueueCompradorOrgaoApiLookup(comprador);
        }
    }

    private static string ExtractUasgApiName(JsonNode? node)
    {
        if (node == null)
        {
            return string.Empty;
        }

        var direct = NormalizeRadarOrgao(PickValue(
            node,
            "nome",
            "nomeResumido",
            "descricao",
            "titulo",
            "nomeUasg",
            "nomeUnidade",
            "nomeUnidadeCompradora",
            "orgao"));
        if (!string.IsNullOrWhiteSpace(direct))
        {
            return direct;
        }

        if (node["_embedded"] is JsonObject embeddedObj)
        {
            foreach (var kv in embeddedObj)
            {
                if (kv.Value is JsonArray arr)
                {
                    foreach (var item in arr)
                    {
                        var nested = ExtractUasgApiName(item);
                        if (!string.IsNullOrWhiteSpace(nested))
                        {
                            return nested;
                        }
                    }
                }
                else
                {
                    var nested = ExtractUasgApiName(kv.Value);
                    if (!string.IsNullOrWhiteSpace(nested))
                    {
                        return nested;
                    }
                }
            }
        }

        return ExtractRadarOrgao(node);
    }

    private static void CollectCompradorOrgaoPairsFromNode(JsonNode? node, Dictionary<string, string> pairs)
    {
        if (node == null)
        {
            return;
        }

        if (node is JsonObject obj)
        {
            var codigo = ResolveCompradorCode(
                PickValue(obj, "numeroUasg", "uasg", "codigo", "codigoUasg", "id"),
                null);
            var nome = NormalizeRadarOrgao(ExtractUasgApiName(obj));
            if (!string.IsNullOrWhiteSpace(codigo) && !string.IsNullOrWhiteSpace(nome))
            {
                pairs[codigo] = nome;
            }

            foreach (var kv in obj)
            {
                CollectCompradorOrgaoPairsFromNode(kv.Value, pairs);
            }

            return;
        }

        if (node is JsonArray arr)
        {
            foreach (var item in arr)
            {
                CollectCompradorOrgaoPairsFromNode(item, pairs);
            }
        }
    }

    private IEnumerable<string> GetComprasHarCandidateFiles()
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var dirs = new List<string>();

        try
        {
            var baseDir = AppContext.BaseDirectory;
            if (!string.IsNullOrWhiteSpace(baseDir))
            {
                dirs.Add(Path.Combine(baseDir, "comprasnet arquivos"));
                var current = new DirectoryInfo(baseDir);
                for (var i = 0; i < 6 && current != null; i++, current = current.Parent)
                {
                    dirs.Add(Path.Combine(current.FullName, "comprasnet arquivos"));
                }
            }
        }
        catch
        {
        }

        dirs.Add(Path.Combine(Environment.CurrentDirectory, "Licitacheck_Monitor", "comprasnet arquivos"));
        dirs.Add(Path.Combine(Environment.CurrentDirectory, "comprasnet arquivos"));

        foreach (var dir in dirs.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (!Directory.Exists(dir))
            {
                continue;
            }

            IEnumerable<string> files = Array.Empty<string>();
            try
            {
                files = Directory.EnumerateFiles(dir, "*.har", SearchOption.TopDirectoryOnly);
            }
            catch
            {
            }

            foreach (var file in files)
            {
                if (seen.Add(file))
                {
                    yield return file;
                }
            }
        }
    }

    private void PrimeCompradorOrgaoCacheFromLocalHarFiles()
    {
        try
        {
            var pending = _radarCompras
                .Where(c => string.IsNullOrWhiteSpace(NormalizeRadarOrgao(c.Orgao)))
                .Select(c => (c.Comprador ?? string.Empty).Trim())
                .Where(c => !string.IsNullOrWhiteSpace(c))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (pending.Count == 0)
            {
                return;
            }

            var pairs = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            var harFiles = GetComprasHarCandidateFiles().ToList();
            if (harFiles.Count == 0)
            {
                LogMonitor("HAR UASG", "Nenhum arquivo HAR local encontrado para enriquecer nomes de UASG.");
                return;
            }

            foreach (var harFile in harFiles)
            {
                try
                {
                    var text = File.ReadAllText(harFile, Encoding.UTF8);
                    if (string.IsNullOrWhiteSpace(text))
                    {
                        continue;
                    }

                    var root = JsonNode.Parse(text);
                    var entries = root?["log"]?["entries"]?.AsArray();
                    if (entries == null)
                    {
                        continue;
                    }

                    foreach (var entry in entries)
                    {
                        var contentText = entry?["response"]?["content"]?["text"]?.ToString();
                        if (string.IsNullOrWhiteSpace(contentText))
                        {
                            continue;
                        }

                        if (!contentText.Contains("nomeUasg", StringComparison.OrdinalIgnoreCase) &&
                            !contentText.Contains("nomeUnidadeCompradora", StringComparison.OrdinalIgnoreCase) &&
                            !contentText.Contains("numeroUasg", StringComparison.OrdinalIgnoreCase))
                        {
                            continue;
                        }

                        try
                        {
                            var payloadNode = JsonNode.Parse(contentText);
                            CollectCompradorOrgaoPairsFromNode(payloadNode, pairs);
                        }
                        catch
                        {
                        }
                    }
                }
                catch (Exception ex)
                {
                    LogMonitor("HAR UASG", $"Falha lendo {Path.GetFileName(harFile)}: {ex.Message}");
                }
            }

            var imported = 0;
            foreach (var comprador in pending)
            {
                if (pairs.TryGetValue(comprador, out var orgao) && !string.IsNullOrWhiteSpace(orgao))
                {
                    RememberCompradorOrgao(comprador, orgao);
                    imported++;
                }
            }

            LogMonitor("HAR UASG", $"Cache enriquecido via HAR local: {imported} comprador(es) preenchido(s).");
        }
        catch (Exception ex)
        {
            LogMonitor("HAR UASG", $"Falha ao enriquecer cache via HAR: {ex.Message}");
        }
    }

    private async Task<string> ResolveCompradorOrgaoViaApiAsync(string comprador)
    {
        if (string.IsNullOrWhiteSpace(comprador))
        {
            return string.Empty;
        }

        var urls = new[]
        {
            $"https://compras.dados.gov.br/licitacoes/id/uasg/{comprador}.json",
            $"https://compras.dados.gov.br/licitacoes/v1/uasgs.json?codigo={comprador}"
        };

        using var client = new HttpClient();
        client.Timeout = TimeSpan.FromSeconds(12);
        client.DefaultRequestHeaders.UserAgent.ParseAdd("LicitacheckMonitor/1.0");
        client.DefaultRequestHeaders.Accept.ParseAdd("application/json");

        foreach (var url in urls)
        {
            try
            {
                using var response = await client.GetAsync(url);
                if (!response.IsSuccessStatusCode)
                {
                    continue;
                }

                var payload = await response.Content.ReadAsStringAsync();
                if (string.IsNullOrWhiteSpace(payload))
                {
                    continue;
                }

                var node = JsonNode.Parse(payload);
                var orgao = ExtractUasgApiName(node);
                if (!string.IsNullOrWhiteSpace(orgao))
                {
                    return orgao;
                }
            }
            catch
            {
            }
        }

        return string.Empty;
    }

    private void RememberCompradorOrgao(string? comprador, string? orgao, bool persist = true)
    {
        var key = (comprador ?? string.Empty).Trim();
        var value = NormalizeRadarOrgao(orgao);
        if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(value))
        {
            return;
        }

        _compradorOrgaoCache[key] = value;
        foreach (var compra in _radarCompras.Where(c =>
                     string.Equals((c.Comprador ?? string.Empty).Trim(), key, StringComparison.OrdinalIgnoreCase) &&
                     string.IsNullOrWhiteSpace(NormalizeRadarOrgao(c.Orgao))))
        {
            compra.Orgao = value;
            if (IsHandleCreated && InvokeRequired)
            {
                BeginInvoke(new Action<RadarCompra>(UpdateRadarCompraVisual), compra);
            }
            else
            {
                UpdateRadarCompraVisual(compra);
            }
        }

        if (!persist)
        {
            return;
        }

        try
        {
            using var conn = new SqliteConnection($"Data Source={_dbPath}");
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = @"
                INSERT OR REPLACE INTO tbl_comprador_orgao_cache (comprador, orgao, atualizado_em)
                VALUES ($comprador, $orgao, $atualizadoEm);
            ";
            cmd.Parameters.AddWithValue("$comprador", key);
            cmd.Parameters.AddWithValue("$orgao", value);
            cmd.Parameters.AddWithValue("$atualizadoEm", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
            cmd.ExecuteNonQuery();

            using var updateCompras = conn.CreateCommand();
            updateCompras.CommandText = @"
                UPDATE tbl_compras_gov
                SET orgao = $orgao
                WHERE TRIM(COALESCE(comprador, '')) = $comprador
                  AND (
                        TRIM(COALESCE(orgao, '')) = ''
                     OR LOWER(TRIM(COALESCE(orgao, ''))) IN ('carregando...', 'órgão desconhecido', 'orgao desconhecido', 'orgão desconhecido')
                  );
            ";
            updateCompras.Parameters.AddWithValue("$comprador", key);
            updateCompras.Parameters.AddWithValue("$orgao", value);
            updateCompras.ExecuteNonQuery();
        }
        catch
        {
        }
    }

    private static string ExtractCompraCodigo(string? rawValue)
    {
        if (string.IsNullOrWhiteSpace(rawValue))
        {
            return string.Empty;
        }

        var work = rawValue.Trim();
        if (work.Contains('-'))
        {
            work = work.Split('-', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).LastOrDefault() ?? work;
        }

        var slashMatch = Regex.Match(work, @"\d{1,8}/\d{2,4}");
        if (slashMatch.Success)
        {
            return slashMatch.Value;
        }

        var digitMatch = Regex.Match(work, @"\d{4,12}");
        if (digitMatch.Success)
        {
            return digitMatch.Value;
        }

        return work;
    }

    private static string ExtractAnoFromAuctionId(string? auctionId)
    {
        if (string.IsNullOrWhiteSpace(auctionId))
        {
            return string.Empty;
        }

        var match = Regex.Match(auctionId, @"(20\d{2})$");
        if (match.Success)
        {
            return match.Groups[1].Value;
        }

        var any = Regex.Match(auctionId, @"(20\d{2})");
        return any.Success ? any.Groups[1].Value : string.Empty;
    }

    private static string FormatCompraCodigoDisplay(string? compraCodigoRaw, string? anoRaw, string? auctionIdFallback)
    {
        var compraCodigo = ExtractCompraCodigo(compraCodigoRaw);
        var ano = TryParseAno(anoRaw)?.ToString() ?? ExtractAnoFromAuctionId(auctionIdFallback);

        if (string.IsNullOrWhiteSpace(compraCodigo))
        {
            return string.IsNullOrWhiteSpace(auctionIdFallback) ? string.Empty : auctionIdFallback;
        }

        if (compraCodigo.Contains('/'))
        {
            return compraCodigo;
        }

        if (!string.IsNullOrWhiteSpace(ano))
        {
            return $"{compraCodigo}/{ano}";
        }

        return compraCodigo;
    }

    private static string ExtractCompraCodigoOnly(string? numeroCompraDisplayOrCode)
    {
        if (string.IsNullOrWhiteSpace(numeroCompraDisplayOrCode))
        {
            return string.Empty;
        }

        var value = numeroCompraDisplayOrCode.Trim();
        if (value.Contains('/'))
        {
            value = value.Split('/', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? value;
        }

        return ExtractCompraCodigo(value);
    }

    private static string ResolveMensagemItem(string? itemRaw, string? texto)
    {
        if (!string.IsNullOrWhiteSpace(itemRaw))
        {
            var digits = new string(itemRaw.Where(char.IsDigit).ToArray());
            if (!string.IsNullOrWhiteSpace(digits))
            {
                return digits;
            }
        }

        if (string.IsNullOrWhiteSpace(texto))
        {
            return string.Empty;
        }

        var match = Regex.Match(texto, @"\bitem\s*(\d{1,3})\b", RegexOptions.IgnoreCase);
        if (match.Success)
        {
            return match.Groups[1].Value;
        }

        return string.Empty;
    }

    private static string ExtractRadarOrgao(JsonNode? node)
    {
        if (node == null)
        {
            return string.Empty;
        }

        var direct = NormalizeRadarOrgao(PickValue(
            node,
            "nomeOrgao",
            "orgao",
            "nomeUasg",
            "nomeUnidadeCompradora",
            "unidadeCompradora",
            "nomeOrgaoEntidade",
            "nomeUnidade",
            "descricaoUasg",
            "orgaoEntidade"));
        if (!string.IsNullOrWhiteSpace(direct))
        {
            return direct;
        }

        if (node["orgao"] is JsonObject orgaoObj)
        {
            var nested = NormalizeRadarOrgao(PickValue(orgaoObj, "nome", "descricao", "titulo", "razaoSocial"));
            if (!string.IsNullOrWhiteSpace(nested))
            {
                return nested;
            }
        }

        if (node["unidadeCompradora"] is JsonObject unidadeObj)
        {
            var nested = NormalizeRadarOrgao(PickValue(unidadeObj, "nome", "descricao", "titulo"));
            if (!string.IsNullOrWhiteSpace(nested))
            {
                return nested;
            }
        }

        if (node["orgaoEntidade"] is JsonObject orgaoEntidadeObj)
        {
            var nested = NormalizeRadarOrgao(PickValue(orgaoEntidadeObj, "nome", "descricao", "titulo"));
            if (!string.IsNullOrWhiteSpace(nested))
            {
                return nested;
            }
        }

        if (node["compra"] is JsonObject compraObj)
        {
            var nested = ExtractRadarOrgao(compraObj);
            if (!string.IsNullOrWhiteSpace(nested))
            {
                return nested;
            }
        }

        return string.Empty;
    }

    private void UpsertRadarCompraGridRow(RadarCompra compra)
    {
        var row = gridRadarCompras.Rows.Cast<DataGridViewRow>()
            .FirstOrDefault(r => string.Equals(r.Cells["colRadCompId"].Value?.ToString(), compra.AuctionId, StringComparison.Ordinal));

        var compradorDisplay = BuildCompradorDisplay(compra);
        var numeroCompra = string.IsNullOrWhiteSpace(compra.NumeroCompra) ? compra.AuctionId : compra.NumeroCompra;
        var tipo = string.IsNullOrWhiteSpace(compra.Tipo) ? "Pregão" : compra.Tipo;
        var portal = string.IsNullOrWhiteSpace(compra.Portal) ? "CN" : compra.Portal;
        var ultimaLeitura = FormatRadarDateForGrid(compra.UltimaLeitura);
        var orgao = string.IsNullOrWhiteSpace(compra.Orgao) ? "Carregando..." : compra.Orgao;
        var status = string.IsNullOrWhiteSpace(compra.Status) ? "Em Andamento" : compra.Status;

        if (row == null)
        {
            gridRadarCompras.Rows.Add(compra.AuctionId, compradorDisplay, numeroCompra, tipo, portal, ultimaLeitura, orgao, status);
            return;
        }

        row.Cells["colRadCompComprador"].Value = compradorDisplay;
        row.Cells["colRadCompNum"].Value = numeroCompra;
        row.Cells["colRadCompTipo"].Value = tipo;
        row.Cells["colRadCompPortal"].Value = portal;
        row.Cells["colRadCompUltLeitura"].Value = ultimaLeitura;
        row.Cells["colRadCompOrgao"].Value = orgao;
        row.Cells["colRadCompStatus"].Value = status;
    }

    private static string PickMostRecentDateValue(string currentValue, string incomingValue)
    {
        if (string.IsNullOrWhiteSpace(incomingValue))
        {
            return currentValue;
        }

        if (string.IsNullOrWhiteSpace(currentValue))
        {
            return incomingValue;
        }

        if (DateTime.TryParse(currentValue, out var currentDt) && DateTime.TryParse(incomingValue, out var incomingDt))
        {
            return incomingDt >= currentDt ? incomingValue : currentValue;
        }

        return incomingValue;
    }

    private bool ContainsCompanyMention(string texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
        {
            return false;
        }

        if (!string.IsNullOrWhiteSpace(_cnpjSelecionado))
        {
            var cleanCnpj = new string(_cnpjSelecionado.Where(char.IsDigit).ToArray());
            var cleanText = new string(texto.Where(char.IsDigit).ToArray());
            if (!string.IsNullOrWhiteSpace(cleanCnpj) && cleanText.Contains(cleanCnpj, StringComparison.Ordinal))
            {
                return true;
            }

            if (texto.Contains(_cnpjSelecionado, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        if (string.IsNullOrWhiteSpace(_savedEmpresaRazao))
        {
            return false;
        }

        var upperText = texto.ToUpperInvariant();
        var stopWords = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "LTDA", "Ltda", "ME", "EPP", "EIRELI", "SA", "S/A", "DA", "DE", "DO", "DAS", "DOS", "E", "COMERCIO", "SERVICOS"
        };

        var tokens = _savedEmpresaRazao
            .Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(token => token.Length >= 4 && !stopWords.Contains(token))
            .Select(token => token.ToUpperInvariant())
            .Take(4);

        return tokens.Any(token => upperText.Contains(token, StringComparison.Ordinal));
    }

    private void LoadRadarMessagesFromDatabase(string cnpj)
    {
        if (string.IsNullOrWhiteSpace(cnpj))
        {
            return;
        }

        var loaded = 0;
        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            cmd.CommandText = @"
                SELECT
                    COALESCE(auction_id, ''),
                    COALESCE(compra_identity_key, ''),
                    COALESCE(item, ''),
                    COALESCE(data_hora, ''),
                    COALESCE(remetente, ''),
                    COALESCE(texto, ''),
                    COALESCE(lida, 0),
                    COALESCE(citou_empresa, 0),
                    COALESCE(message_hash, '')
                FROM tbl_mensagens_gov
                WHERE (cnpj_vinculado = $cnpj OR COALESCE(cnpj_vinculado, '') = '')
                ORDER BY id ASC
            ";
            cmd.Parameters.AddWithValue("$cnpj", cnpj);
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                var auctionId = reader.GetString(0);
                var identityKey = reader.GetString(1);
                var item = reader.GetString(2);
                var dataHora = reader.GetString(3);
                var remetente = reader.GetString(4);
                var texto = reader.GetString(5);
                var lida = reader.GetInt32(6) == 1;
                var citouEmpresa = reader.GetInt32(7) == 1;
                var messageHash = reader.GetString(8);
                var dedupKey = BuildRadarMessageDedupKey(string.Empty, auctionId, identityKey, item, dataHora, remetente, texto);

                if (string.IsNullOrWhiteSpace(texto))
                {
                    continue;
                }

                var compra = _radarCompras.FirstOrDefault(c =>
                    (!string.IsNullOrWhiteSpace(auctionId) && string.Equals(c.AuctionId, auctionId, StringComparison.Ordinal)) ||
                    (!string.IsNullOrWhiteSpace(identityKey) && string.Equals(c.CompraIdentityKey, identityKey, StringComparison.Ordinal)));

                if (compra == null)
                {
                    continue;
                }

                var duplicate = FindRadarMessageDuplicate(compra.Mensagens, dedupKey, item, texto, dataHora, remetente);
                if (duplicate != null)
                {
                    MergeRadarMessage(duplicate, new RadarMensagem
                    {
                        Item = ResolveMensagemItem(item, texto),
                        DataHora = dataHora,
                        Remetente = string.IsNullOrWhiteSpace(remetente) ? "Sistema" : remetente,
                        Texto = texto,
                        MessageKey = string.IsNullOrWhiteSpace(dedupKey) ? messageHash : dedupKey,
                        Lida = lida,
                        CitouEmpresa = citouEmpresa || ContainsCompanyMention(texto)
                    });
                    compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, dataHora);
                    continue;
                }

                compra.Mensagens.Add(new RadarMensagem
                {
                    Item = ResolveMensagemItem(item, texto),
                    DataHora = dataHora,
                    Remetente = string.IsNullOrWhiteSpace(remetente) ? "Sistema" : remetente,
                    Texto = texto,
                    MessageKey = string.IsNullOrWhiteSpace(dedupKey) ? messageHash : dedupKey,
                    Lida = lida,
                    CitouEmpresa = citouEmpresa || ContainsCompanyMention(texto)
                });

                compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, dataHora);
                if (!lida && !string.Equals(compra.Status, "Alerta", StringComparison.Ordinal))
                {
                    compra.Status = "Atualizado";
                }
                loaded++;
            }
        }

        if (loaded > 0)
        {
            LogMonitor("DB CACHE", $"Mensagens restauradas do cache local: {loaded}");
        }
    }

    private void LoadCachedMessagesForCompra(RadarCompra compra)
    {
        if (string.IsNullOrWhiteSpace(_cnpjSelecionado))
        {
            return;
        }

        try
        {
            using var conn = new SqliteConnection($"Data Source={_dbPath}");
            conn.Open();
            var cmd = conn.CreateCommand();
            if (!string.IsNullOrWhiteSpace(compra.CompraIdentityKey))
            {
                cmd.CommandText = @"
                    SELECT
                        COALESCE(item, ''),
                        COALESCE(data_hora, ''),
                        COALESCE(remetente, ''),
                        COALESCE(texto, ''),
                        COALESCE(lida, 0),
                        COALESCE(citou_empresa, 0),
                        COALESCE(message_hash, '')
                    FROM tbl_mensagens_gov
                    WHERE (cnpj_vinculado = $cnpj OR COALESCE(cnpj_vinculado, '') = '')
                      AND (auction_id = $auctionId OR compra_identity_key = $identity)
                    ORDER BY id ASC
                ";
                cmd.Parameters.AddWithValue("$identity", compra.CompraIdentityKey);
            }
            else
            {
                cmd.CommandText = @"
                    SELECT
                        COALESCE(item, ''),
                        COALESCE(data_hora, ''),
                        COALESCE(remetente, ''),
                        COALESCE(texto, ''),
                        COALESCE(lida, 0),
                        COALESCE(citou_empresa, 0),
                        COALESCE(message_hash, '')
                    FROM tbl_mensagens_gov
                    WHERE (cnpj_vinculado = $cnpj OR COALESCE(cnpj_vinculado, '') = '')
                      AND auction_id = $auctionId
                    ORDER BY id ASC
                ";
            }

            cmd.Parameters.AddWithValue("$cnpj", _cnpjSelecionado);
            cmd.Parameters.AddWithValue("$auctionId", compra.AuctionId);
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                var item = reader.GetString(0);
                var dataHora = reader.GetString(1);
                var remetente = reader.GetString(2);
                var texto = reader.GetString(3);
                var lida = reader.GetInt32(4) == 1;
                var citouEmpresa = reader.GetInt32(5) == 1;
                var messageHash = reader.GetString(6);
                var dedupKey = BuildRadarMessageDedupKey(string.Empty, compra.AuctionId, compra.CompraIdentityKey, item, dataHora, remetente, texto);

                if (string.IsNullOrWhiteSpace(texto))
                {
                    continue;
                }

                var duplicate = FindRadarMessageDuplicate(compra.Mensagens, dedupKey, item, texto, dataHora, remetente);
                if (duplicate != null)
                {
                    MergeRadarMessage(duplicate, new RadarMensagem
                    {
                        Item = ResolveMensagemItem(item, texto),
                        DataHora = dataHora,
                        Remetente = string.IsNullOrWhiteSpace(remetente) ? "Sistema" : remetente,
                        Texto = texto,
                        MessageKey = string.IsNullOrWhiteSpace(dedupKey) ? messageHash : dedupKey,
                        Lida = lida,
                        CitouEmpresa = citouEmpresa || ContainsCompanyMention(texto)
                    });
                    compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, dataHora);
                    continue;
                }

                compra.Mensagens.Add(new RadarMensagem
                {
                    Item = ResolveMensagemItem(item, texto),
                    DataHora = dataHora,
                    Remetente = string.IsNullOrWhiteSpace(remetente) ? "Sistema" : remetente,
                    Texto = texto,
                    MessageKey = string.IsNullOrWhiteSpace(dedupKey) ? messageHash : dedupKey,
                    Lida = lida,
                    CitouEmpresa = citouEmpresa || ContainsCompanyMention(texto)
                });
                compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, dataHora);
            }
        }
        catch (Exception ex)
        {
            LogMonitor("DB CACHE", $"Falha ao restaurar mensagens da compra {compra.AuctionId}: {ex.Message}");
        }
    }

    private string ResolveCurrentCnpjForPersistence(RadarCompra? _ = null)
    {
        if (!string.IsNullOrWhiteSpace(_cnpjSelecionado))
        {
            return _cnpjSelecionado.Trim();
        }

        if (!string.IsNullOrWhiteSpace(_savedEmpresaCnpj))
        {
            return _savedEmpresaCnpj.Trim();
        }

        return string.Empty;
    }

    private async Task PersistRadarMensagensBatchAsync(IReadOnlyCollection<RadarMensagemPersistRecord> records)
    {
        if (records.Count == 0)
        {
            return;
        }

        await Task.Run(() =>
        {
            try
            {
                using var conn = new SqliteConnection($"Data Source={_dbPath}");
                conn.Open();
                using var tx = conn.BeginTransaction();
                foreach (var record in records)
                {
                    var cnpjVinculado = string.IsNullOrWhiteSpace(record.CnpjVinculado)
                        ? ResolveCurrentCnpjForPersistence()
                        : record.CnpjVinculado;

                    if (string.IsNullOrWhiteSpace(cnpjVinculado) ||
                        string.IsNullOrWhiteSpace(record.AuctionId) ||
                        string.IsNullOrWhiteSpace(record.Texto))
                    {
                        continue;
                    }

                    var cmd = conn.CreateCommand();
                    cmd.CommandText = @"
                        INSERT OR IGNORE INTO tbl_mensagens_gov (
                            auction_id,
                            compra_identity_key,
                            item,
                            data_hora,
                            remetente,
                            texto,
                            lida,
                            citou_empresa,
                            cnpj_vinculado,
                            message_hash
                        )
                        VALUES ($auctionId, $identity, $item, $dataHora, $remetente, $texto, $lida, $citouEmpresa, $cnpj, $hash)
                    ";
                    cmd.Parameters.AddWithValue("$auctionId", record.AuctionId);
                    cmd.Parameters.AddWithValue("$identity", record.CompraIdentityKey);
                    cmd.Parameters.AddWithValue("$item", record.Item);
                    cmd.Parameters.AddWithValue("$dataHora", record.DataHora);
                    cmd.Parameters.AddWithValue("$remetente", record.Remetente);
                    cmd.Parameters.AddWithValue("$texto", record.Texto);
                    cmd.Parameters.AddWithValue("$lida", record.Lida ? 1 : 0);
                    cmd.Parameters.AddWithValue("$citouEmpresa", record.CitouEmpresa ? 1 : 0);
                    cmd.Parameters.AddWithValue("$cnpj", cnpjVinculado);
                    cmd.Parameters.AddWithValue("$hash", BuildRadarMessageHash(record));
                    cmd.ExecuteNonQuery();
                }
                tx.Commit();
            }
            catch (Exception ex)
            {
                LogMonitor("DB CACHE", $"Falha ao persistir lote de mensagens: {ex.Message}");
            }
        });
    }

    private async Task PersistRadarComprasStateAsync(IEnumerable<string> auctionIds)
    {
        var ids = auctionIds?
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .Distinct(StringComparer.Ordinal)
            .ToList() ?? new List<string>();

        if (ids.Count == 0 || string.IsNullOrWhiteSpace(_cnpjSelecionado))
        {
            return;
        }

        await Task.Run(() =>
        {
            try
            {
                using var conn = new SqliteConnection($"Data Source={_dbPath}");
                conn.Open();
                using var tx = conn.BeginTransaction();
                foreach (var auctionId in ids)
                {
                    var compra = _radarCompras.FirstOrDefault(c => string.Equals(c.AuctionId, auctionId, StringComparison.Ordinal));
                    if (compra == null)
                    {
                        continue;
                    }

                    var cmd = conn.CreateCommand();
                    cmd.CommandText = @"
                        INSERT OR REPLACE INTO tbl_compras_gov (
                            auction_id,
                            comprador,
                            numero_compra,
                            compra_codigo,
                            orgao,
                            status,
                            modalidade,
                            portal,
                            ultima_leitura,
                            compra_identity_key,
                            cnpj_vinculado
                        )
                        VALUES ($id, $comprador, $num, $codigo, $orgao, $status, $modalidade, $portal, $ultimaLeitura, $identity, $cnpj)
                    ";
                    cmd.Parameters.AddWithValue("$id", compra.AuctionId);
                    cmd.Parameters.AddWithValue("$comprador", compra.Comprador ?? string.Empty);
                    cmd.Parameters.AddWithValue("$num", compra.NumeroCompra ?? string.Empty);
                    cmd.Parameters.AddWithValue("$codigo", ExtractCompraCodigoOnly(compra.NumeroCompra));
                    cmd.Parameters.AddWithValue("$orgao", compra.Orgao ?? string.Empty);
                    cmd.Parameters.AddWithValue("$status", compra.Status ?? "Em Andamento");
                    cmd.Parameters.AddWithValue("$modalidade", NormalizeCompraTipo(compra.Tipo));
                    cmd.Parameters.AddWithValue("$portal", string.IsNullOrWhiteSpace(compra.Portal) ? "CN" : compra.Portal);
                    cmd.Parameters.AddWithValue("$ultimaLeitura", compra.UltimaLeitura ?? string.Empty);
                    cmd.Parameters.AddWithValue("$identity", compra.CompraIdentityKey ?? string.Empty);
                    cmd.Parameters.AddWithValue("$cnpj", _cnpjSelecionado);
                    cmd.ExecuteNonQuery();
                }
                tx.Commit();
            }
            catch (Exception ex)
            {
                LogMonitor("DB CACHE", $"Falha ao persistir compras atualizadas: {ex.Message}");
            }
        });
    }

    private async Task PersistReadStateForAuctionIdsAsync(IEnumerable<string> auctionIds, bool markAsRead = true)
    {
        var ids = auctionIds?
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .Distinct(StringComparer.Ordinal)
            .ToList() ?? new List<string>();

        if (ids.Count == 0 || string.IsNullOrWhiteSpace(_cnpjSelecionado))
        {
            return;
        }

        await Task.Run(() =>
        {
            try
            {
                using var conn = new SqliteConnection($"Data Source={_dbPath}");
                conn.Open();
                using var tx = conn.BeginTransaction();
                foreach (var auctionId in ids)
                {
                    var compra = _radarCompras.FirstOrDefault(c => string.Equals(c.AuctionId, auctionId, StringComparison.Ordinal));
                    var identityKey = compra?.CompraIdentityKey ?? string.Empty;

                    var cmd = conn.CreateCommand();
                    cmd.CommandText = @"
                        UPDATE tbl_mensagens_gov
                        SET lida = $lida
                        WHERE (cnpj_vinculado = $cnpj OR COALESCE(cnpj_vinculado, '') = '')
                          AND (auction_id = $auctionId OR ($identity <> '' AND compra_identity_key = $identity))
                    ";
                    cmd.Parameters.AddWithValue("$cnpj", _cnpjSelecionado);
                    cmd.Parameters.AddWithValue("$auctionId", auctionId);
                    cmd.Parameters.AddWithValue("$identity", identityKey);
                    cmd.Parameters.AddWithValue("$lida", markAsRead ? 1 : 0);
                    cmd.ExecuteNonQuery();
                }
                tx.Commit();
            }
            catch (Exception ex)
            {
                LogMonitor("DB CACHE", $"Falha ao persistir estado de leitura: {ex.Message}");
            }
        });
    }

    private static string BuildRadarMessageHash(RadarMensagemPersistRecord record)
    {
        var primaryKey = !string.IsNullOrWhiteSpace(record.MessageHash) && record.MessageHash.StartsWith("id::", StringComparison.Ordinal)
            ? record.MessageHash
            : BuildRadarMessageSemanticKey(record.Item, record.DataHora, record.Remetente, record.Texto);
        var raw = $"{record.CnpjVinculado}|{record.AuctionId}|{record.CompraIdentityKey}|{primaryKey}";
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(hashBytes);
    }

    async void InitializeAsync()
    {
        // Força a criação de um diretório Temporário não-bloqueado pelo SO para o motor gráfico do navegador e evita bug de Tela Preta
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Path.GetTempPath(), "LicitacheckMonitorProfile"));
        await webView.EnsureCoreWebView2Async(env);
        
        webView.DefaultBackgroundColor = Color.White;
        await webView.CoreWebView2.Profile.ClearBrowsingDataAsync();
        
        webView.CoreWebView2.NavigationCompleted += CoreWebView2_NavigationCompleted;
        webView.CoreWebView2.NewWindowRequested += CoreWebView2_NewWindowRequested;
        webView.CoreWebView2.WebMessageReceived += CoreWebView2_WebMessageReceived;
        webView.CoreWebView2.WebResourceResponseReceived += CoreWebView2_WebResourceResponseReceived;

        // FILTRO SNIFFER: Interceptar headers de todas as requisições para pescar o TOKEN
        webView.CoreWebView2.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        webView.CoreWebView2.WebResourceRequested += CoreWebView2_WebResourceRequested;

        // CAMADA STEALTH (UC MODE): Torna o WebView2 indetectável para o Gov.br
        await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(@"
            // 1. Remove flag de WebDriver
            Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
            
            // 2. Simula presença do Chrome Real (chrome.runtime)
            window.chrome = {
                runtime: {
                    OnInstalledReason: { INSTALL: 'install', UPDATE: 'update', CHROME_UPDATE: 'chrome_update', SHARED_MODULE_UPDATE: 'shared_module_update' },
                    OnRestartRequiredReason: { APP_UPDATE: 'app_update', OS_UPDATE: 'os_update', PERIODIC: 'periodic' },
                    PlatformArch: { ARM: 'arm', ARM64: 'arm64', X86_32: 'x86-32', X86_64: 'x86-64' },
                    PlatformNaclArch: { ARM: 'arm', MIPS: 'mips', MIPS64: 'mips64', X86_32: 'x86-32', X86_64: 'x86-64' },
                    PlatformOs: { ANDROID: 'android', CROS: 'cros', LINUX: 'linux', MAC: 'mac', OPENBSD: 'openbsd', WIN: 'win' },
                    RequestUpdateCheckStatus: { THROTTLED: 'throttled', NO_UPDATE: 'no_update', UPDATE_AVAILABLE: 'update_available' }
                },
                app: { isInstalled: false, InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' }, runningState: { CANNOT_RUN: 'cannot_run', RUNNING: 'running', READY_TO_RUN: 'ready_to_run' } },
                loadTimes: () => ({})
            };

            // 3. Mascara Plugins (evita lista vazia de automação)
            Object.defineProperty(navigator, 'plugins', {
                get: () => [
                    { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                    { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Google Chrome PDF Viewer' },
                    { name: 'Microsoft Edge PDF Viewer', filename: 'internal-pdf-viewer', description: 'Microsoft Edge PDF Viewer' }
                ]
            });

            // 4. Mascara Idiomas e Hardware
            Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en-US', 'en'] });
            Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 1 });

                    originalQuery(parameters)
            );

            // MOTOR INTEGRADO DE LOGIN (Executa em qualquer página do Governo ou Licitar)
            window.typingMotor = async (tipo) => {
                // Solicita dados ao C# se necessário
                window.chrome.webview.postMessage(JSON.stringify({ type: 'request_credentials_and_type' }));
            };

            let checkLoginExist = setInterval(() => {
                let url = window.location.href;

                // [LIMPA TRILHOS] Roadblock Clearance for landing pages
                if (url.includes('gov.br/compras') || url.includes('comprasnet.gov.br')) {
                    // 1. Aceitar Cookies
                    let btnCookies = document.querySelector('button#aceitar-cookies') || 
                                    Array.from(document.querySelectorAll('button')).find(b => b.innerText.toLowerCase().includes('aceitar cookies'));
                    if (btnCookies && btnCookies.offsetParent !== null) {
                        btnCookies.click();
                        console.log('🤖 Cookies aceitos automaticamente.');
                    }

                    // 2. Botão Entrar / Acesso ao Sistema
                    let btnEntrar = document.querySelector('.login-button') || 
                                   document.querySelector('button.primary') ||
                                   Array.from(document.querySelectorAll('a, button')).find(b => b.innerText.toLowerCase().includes('entrar com gov.br') || b.innerText.toLowerCase().includes('acesso ao sistema'));
                    
                    if (btnEntrar && btnEntrar.offsetParent !== null && !window._landingJumped) {
                        window._landingJumped = true;
                        btnEntrar.click();
                        console.log('🤖 Navegando para o Login automaticamente.');
                    }
                }

                if (!url.includes('acesso.gov.br') &&
                    !url.includes('licitardigital.com.br') &&
                    !url.includes('iam.secure.portaldecompraspublicas.com.br') &&
                    !url.includes('bllcompras.com') &&
                    !url.includes('compras.mg.gov.br')) return;

                let inputCpf = document.getElementById('accountId') ||
                               document.getElementById('username') ||
                               document.querySelector('input[name=""username""], input[name=""email""], input[name=""login""], input[type=""email""], input[placeholder*=""CPF""], input[placeholder*=""CNPJ""], input[placeholder*=""Usu""]');
                let inputPass = document.getElementById('password') || document.querySelector('input[type=""password""]');

                if ((inputCpf || inputPass) && !window._typingStarted) {
                     window._typingStarted = true;
                     console.log('🤖 Campo de Login detectado! Acionando motor C#...');
                     window.chrome.webview.postMessage(JSON.stringify({ type: 'request_credentials_and_type' }));
                }

                // DETECÇÃO DE HCAPTCHA
                let hcaptchaFrame = document.querySelector('iframe[src*=""hcaptcha.com/get_captcha""], iframe[title*=""hCaptcha""]');
                if (hcaptchaFrame && hcaptchaFrame.offsetParent !== null && !window._hcaptchaTriggered) {
                    window._hcaptchaTriggered = true;
                    let rect = hcaptchaFrame.getBoundingClientRect();
                    window.chrome.webview.postMessage(JSON.stringify({ 
                        type: 'hcaptcha_detected', 
                        x: Math.round(rect.left + 30), 
                        y: Math.round(rect.top + 35) 
                    }));
                }
            }, 800);
        ");

        // Oculta botões de teste para versão de produção
        btnTestRadar.Visible = false;
        btnSyncHistory.Visible = true;

        string scriptSpyApi = @"
            (function() {
                if (window._apiInjected) return;
                window._apiInjected = true;

                // ESPIAO DE CLIQUES NA TELA
                document.addEventListener('click', function(e) {
                    try {
                        let elem = e.target;
                        let info = {
                            type: 'click_spy',
                            tag: elem.tagName,
                            text: elem.innerText ? elem.innerText.substring(0, 50).trim() : '',
                            id: elem.id || '',
                            className: elem.className || ''
                        };
                        window.chrome.webview.postMessage(JSON.stringify(info));
                    } catch(err) {}
                }, true);

                // MOTOR RADAR: Coração Batedor (Polling de Fundo)
                window._radarState = {
                    lastAuctionId: '',
                    lastParticipante: '',
                    lastCaptcha: '',
                    intervalId: null
                };

                window._startRadar = function(url) {
                    try {
                        let urlObj = new URL(url, window.location.origin);
                        let participante = urlObj.searchParams.get('identificadorParticipante') || '';
                        let captcha = urlObj.searchParams.get('captcha') || '';
                        if (participante) window._radarState.lastParticipante = participante;
                        if (captcha) window._radarState.lastCaptcha = captcha;

                        // Tenta pegar o ID da compra da URL (v1/compras/ID/itens, v2/chat/ID/itens/1 ou v2/chat/ID)
                        let match = url.match(/\/chat\/([^\/?]+)\/itens/) || url.match(/\/chat\/([^\/?]+)/) || url.match(/\/compras\/([^\/?]+)\/itens/);
                        if (match) {
                            let id = match[1] || match[2];

                            if (id && id !== window._radarState.lastAuctionId) {
                                window._radarState.lastAuctionId = id;
                                if (captcha) window._radarState.lastCaptcha = captcha;
                                if (participante) window._radarState.lastParticipante = participante;

                                if (window._radarState.intervalId) clearInterval(window._radarState.intervalId);
                                
                                window._radarState.intervalId = setInterval(async () => {
                                    try {
                                        let pollUrl = `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-mensagem/v2/chat/${window._radarState.lastAuctionId}?size=30&page=0&legadoAsp=false`;
                                        if (window._radarState.lastParticipante) pollUrl += `&identificadorParticipante=${window._radarState.lastParticipante}`;
                                        if (window._radarState.lastCaptcha) pollUrl += `&captcha=${window._radarState.lastCaptcha}`;
                                        const authHeader = (window.__cnet_last_headers && (window.__cnet_last_headers.Authorization || window.__cnet_last_headers.authorization))
                                            ? (window.__cnet_last_headers.Authorization || window.__cnet_last_headers.authorization)
                                            : '';
                                        const reqOptions = authHeader
                                            ? { headers: { 'Authorization': authHeader, 'Accept': 'application/json' }, credentials: 'include' }
                                            : { headers: { 'Accept': 'application/json' }, credentials: 'include' };

                                        const res = await originalFetch(pollUrl, reqOptions);
                                        const text = await res.text();
                                        if (window.chrome && window.chrome.webview) {
                                            window.chrome.webview.postMessage(JSON.stringify({ type: 'chat_intercept_gov', url: pollUrl, data: text, status: res.status, isHeartbeat: true }));
                                        }
                                    } catch(e) {}
                                }, 25000); 
                            }
                        }
                    } catch(e) {}
                };

                // GLOBAL RADAR: Vigia o Centro de Mensagens de TODAS as licitações
                window._startGlobalRadar = function() {
                    if (window._globalRadarInterval) return;
                    
                    // Busca inicial (Histórico de 100 mensagens)
                    window._triggerRadarFetch(100);

                    window._globalRadarInterval = setInterval(async () => {
                        window._triggerRadarFetch(15); // Monitoramento contínuo (recentes)
                    }, 50000); 
                };

                window._triggerRadarFetch = async function(size) {
                    try {
                        const pollUrl = `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-mensagem/v1/destinatarios/notificacoes?size=${size}&page=0`;
                        const res = await originalFetch(pollUrl);
                        const text = await res.text();
                        if (window.chrome && window.chrome.webview) {
                            window.chrome.webview.postMessage(JSON.stringify({ type: 'global_notification_intercept', url: pollUrl, data: text }));
                        }
                    } catch(e) {}
                };

                // SPY DE INTERVALO MÍNIMO (Mapeia as abas dos lotes que abrem)
                setInterval(() => {
                    if(!window.location.href.includes('/comprasnet-web/')) return;
                    let smalls = document.querySelectorAll('small, span, div');
                    for(let s of smalls) {
                        let txt = s.innerText || '';
                        if(txt.includes('Intervalo mínimo entre lances:')) {
                            // Encontra a qual item isso pertence
                            // Normalmente está dentro de um container que tem o número do item no início
                            let card = s.closest('p-panel') || s.closest('.card') || s.parentElement;
                            let itemRegex = /Item\s*(\d+)/i;
                            let m = card ? itemRegex.exec(card.innerText) : null;
                            let itemNo = m ? m[1] : '';
                            
                            let extVal = txt.split('R$')[1];
                            if(extVal) {
                                let valFormatado = extVal.trim();
                                window.chrome.webview.postMessage(JSON.stringify({
                                    type: 'interval_spy',
                                    item: itemNo,
                                    intervalo: valFormatado
                                }));
                            }
                        }
                    }
                }, 3000);
            };

                const originalFetch = window.fetch;
                window.fetch = async function(...args) {
                    const response = await originalFetch.apply(this, args);
                    const url = args[0] && typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url ? args[0].url : '');
                    
                    if (url.includes('manager-api.licitardigital.com.br/auction-notice-lot/listLotsbyAuctionId')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept', url: url, data: text }));
                            }
                        }).catch(e => {});
                    }
                    if (url.includes('manager-api.licitardigital.com.br/auction-notice-transactions/listTransactionsByAuctionId')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({ type: 'transactions_intercept', url: url, data: text }));
                            }
                        }).catch(e => {});
                    }
                    if (url.includes('apipcp.portaldecompraspublicas.com.br/')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                const pcpType = url.includes('/chat') ? 'pcp_chat_intercept' : 'pcp_api_intercept';
                                window.chrome.webview.postMessage(JSON.stringify({ type: pcpType, url: url, data: text, status: response.status }));
                            }
                        }).catch(e => {});
                    }
                    if (url.includes('bllcompras.com/BatchListParticipant/ParticipantBatchMessage') ||
                        url.includes('bllcompras.com/BatchList/GetBatchMessageList') ||
                        url.includes('bllcompras.com/BatchList/GetBatchMessageView') ||
                        url.includes('bllcompras.com/BatchList/GetProcessMessageView') ||
                        url.includes('bllcompras.com/BatchList/GetMsgCountDetailedView') ||
                        url.includes('bllcompras.com/BatchList/GetAllUnreadMessages')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({ type: 'bll_messages_intercept', url: url, data: text, status: response.status }));
                            }
                        }).catch(e => {});
                    }
                    if (url.includes('bllcompras.com/BatchList?')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({ type: 'bll_batchlist_intercept', url: url, data: text, status: response.status }));
                            }
                        }).catch(e => {});
                    }
                    if (url.includes('bllcompras.com/signalr/')) {
                        response.clone().text().then(text => {
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({ type: 'bll_signalr_intercept', url: url, data: text, status: response.status }));
                            }
                        }).catch(e => {});
                    }
                    
                    // SNIFFER: Interceptador Oficial de Lotes do Compras.gov
                    if (url.includes('/comprasnet-fase-externa/')) {
                        // Lista Mestre de Participacoes (dashboard principal do fornecedor)
                        if (url.includes('/compras/participacoes')) {
                            try {
                                response.clone().text().then(t => {
                                    if (window.chrome && window.chrome.webview) {
                                        window.chrome.webview.postMessage(JSON.stringify({ type: 'PARTICIPACOES_LISTA_MESTRE', url: url, data: t }));
                                    }
                                }).catch(e => {});
                            } catch(e) {}
                        } else if (url.includes('/itens') || url.includes('/participacoes')) {
                            try {
                                window._startRadar(url);
                                response.clone().text().then(t => {
                                    if (window.chrome && window.chrome.webview) {
                                        window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept_gov', url: url, data: t }));
                                    }
                                }).catch(e => {});
                            } catch(e) {}
                        }
                    }
                    
                    // SNIFFER: Captura de Mensagens e Chat do Compras.gov
                    try {
                        if (url.includes('/mensagem') || url.includes('/mensagens') || url.includes('/chat') || url.includes('mensagens')) {
                            window._startRadar(url);
                            window._startGlobalRadar(); // Ativa o global assim que detecta qualquer atividade de mensagem
                            response.clone().text().then(t => {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'chat_intercept_gov', url: url, data: t }));
                                }
                            }).catch(e => {});
                        }
                    } catch(e) {}
                    
                    // SNIFFER: Captura de Envios (POST/PUT) para mapear o Míssil de Lances
                    try {
                        let methodStr = args[1] && args[1].method ? args[1].method.toUpperCase() : 'GET';
                        if ((methodStr === 'POST' || methodStr === 'PUT') && !url.includes('google-analytics')) {
                            let payload = args[1].body;
                            if (typeof payload === 'string' && payload.length > 0) {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'post_spy', url: url, method: methodStr, body: payload }));
                                }
                            }
                        }
                    } catch(e) {}
                    
                    return response;
                };

                const originalOpen = XMLHttpRequest.prototype.open;
                const originalSend = XMLHttpRequest.prototype.send;
                
                XMLHttpRequest.prototype.open = function(method, url, async, user, password) {
                    this._url = url;
                    this._netMethod = method;
                    return originalOpen.apply(this, arguments);
                };
                
                XMLHttpRequest.prototype.send = function(body) {
                    this.addEventListener('load', function() {
                        if (this._url && this._url.includes('manager-api.licitardigital.com.br/auction-notice-lot/listLotsbyAuctionId')) {
                            try {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept', url: this._url, data: this.responseText }));
                                }
                            } catch(e) {}
                        }
                        if (this._url && this._url.includes('apipcp.portaldecompraspublicas.com.br/')) {
                            try {
                                if (window.chrome && window.chrome.webview) {
                                    const pcpType = this._url.includes('/chat') ? 'pcp_chat_intercept' : 'pcp_api_intercept';
                                    window.chrome.webview.postMessage(JSON.stringify({ type: pcpType, url: this._url, data: this.responseText, status: this.status }));
                                }
                            } catch(e) {}
                        }
                        if (this._url && (this._url.includes('bllcompras.com/BatchListParticipant/ParticipantBatchMessage') || this._url.includes('bllcompras.com/BatchList/GetBatchMessageList') || this._url.includes('bllcompras.com/BatchList/GetBatchMessageView') || this._url.includes('bllcompras.com/BatchList/GetProcessMessageView') || this._url.includes('bllcompras.com/BatchList/GetMsgCountDetailedView') || this._url.includes('bllcompras.com/BatchList/GetAllUnreadMessages'))) {
                            try {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'bll_messages_intercept', url: this._url, data: this.responseText, status: this.status }));
                                }
                            } catch(e) {}
                        }
                        if (this._url && this._url.includes('bllcompras.com/BatchList?')) {
                            try {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'bll_batchlist_intercept', url: this._url, data: this.responseText, status: this.status }));
                                }
                            } catch(e) {}
                        }
                        if (this._url && this._url.includes('bllcompras.com/signalr/')) {
                            try {
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'bll_signalr_intercept', url: this._url, data: this.responseText, status: this.status }));
                                }
                            } catch(e) {}
                        }
                        
                        // SNIFFER: Interceptador Oficial de Lotes do Compras.gov via XHR
                        if (this._url && this._url.includes('/comprasnet-fase-externa/')) {
                            // Lista Mestre de Participacoes (dashboard principal do fornecedor)
                            if (this._url.includes('/compras/participacoes')) {
                                try {
                                    if (window.chrome && window.chrome.webview) {
                                        window.chrome.webview.postMessage(JSON.stringify({ type: 'PARTICIPACOES_LISTA_MESTRE', url: this._url, data: this.responseText }));
                                    }
                                } catch(e) {}
                            } else if (this._url.includes('/itens') || this._url.includes('/participacoes')) {
                                try {
                                    window._startRadar(this._url);
                                    if (window.chrome && window.chrome.webview) {
                                        window.chrome.webview.postMessage(JSON.stringify({ type: 'lots_intercept_gov', url: this._url, data: this.responseText }));
                                    }
                                } catch(e) {}
                            }
                        }
                        
                        // SNIFFER: Captura de Mensagens e Chat via XHR
                        if (this._url && (this._url.includes('/mensagem') || this._url.includes('/mensagens') || this._url.includes('/chat') || this._url.includes('mensagens'))) {
                            try {
                                window._startRadar(this._url);
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({ type: 'chat_intercept_gov', url: this._url, data: this.responseText }));
                                }
                            } catch(e) {}
                        }
                    });
                    
                    // SNIFFER: Captura de Envios (POST/PUT) XHR
                    try {
                        if (this._url && !this._url.includes('google-analytics')) {
                            let methodStr = this._netMethod ? this._netMethod.toUpperCase() : 'GET';
                            if (methodStr === 'POST' || methodStr === 'PUT') {
                                if (body && typeof body === 'string' && body.length > 0) {
                                    if (window.chrome && window.chrome.webview) {
                                        window.chrome.webview.postMessage(JSON.stringify({ type: 'post_spy', url: this._url, method: methodStr, body: body }));
                                    }
                                }
                            }
                        }
                    } catch(e) {}
                    
                    return originalSend.apply(this, arguments);
                };

                window._bllMonitorState = window._bllMonitorState || {
                    lastListHash: '',
                    actionIndex: 0,
                    probing: false
                };

                window._normalizeBllText = function(value) {
                    return (value || '').replace(/\s+/g, ' ').trim();
                };

                window._extractBllParams = function(text) {
                    text = text || '';
                    const params = [];
                    const regex = /\[gkz\][^\x22'\\\]\),\s]+/g;
                    let match;
                    while ((match = regex.exec(text)) !== null) {
                        params.push(match[0]);
                    }
                    return params;
                };

                window._scanBllProposalList = function() {
                    try {
                        if (!location.hostname.includes('bllcompras.com')) return;
                        const table = document.querySelector('#tableProposalData') || document.querySelector('table.table-data');
                        if (!table) return;

                        const headerTexts = Array.from(table.querySelectorAll('thead th')).map(th => window._normalizeBllText(th.innerText));
                        const rows = [];
                        Array.from(table.querySelectorAll('tbody tr')).forEach((tr, index) => {
                            const cells = Array.from(tr.querySelectorAll('td')).map(td => window._normalizeBllText(td.innerText));
                            if (cells.filter(Boolean).length < 2) return;

                            const clickable = tr.querySelector('[onclick*=""ParticipantBatchMessage""], [onclick*=""GetBatchMessageList""], [onclick*=""GetBatchMessageView""], [onclick*=""GetProcessMessageView""], [onclick*=""GetMsgCountDetailedView""], a[href*=""BatchList""], button[onclick], a[onclick]');
                            const actionText = clickable ? ((clickable.getAttribute('onclick') || '') + ' ' + (clickable.getAttribute('href') || '') + ' ' + (clickable.title || '')).trim() : '';
                            const params = window._extractBllParams(actionText);

                            rows.push({
                                index: index,
                                headers: headerTexts,
                                cells: cells,
                                action: actionText,
                                param1: params.length > 0 ? params[0] : '',
                                param2: params.length > 1 ? params[1] : '',
                                text: window._normalizeBllText(tr.innerText)
                            });
                        });

                        if (!rows.length) return;
                        const hash = rows.map(r => r.cells.join('|') + '|' + r.param1 + '|' + r.param2).join('##');
                        if (hash !== window._bllMonitorState.lastListHash) {
                            window._bllMonitorState.lastListHash = hash;
                            if (window.chrome && window.chrome.webview) {
                                window.chrome.webview.postMessage(JSON.stringify({
                                    type: 'bll_dom_list_intercept',
                                    url: location.href,
                                    rows: rows
                                }));
                            }
                        }
                    } catch(e) {}
                };

                window._probeNextBllMessageButton = function() {
                    try {
                        if (!location.hostname.includes('bllcompras.com')) return;
                        if (window._bllMonitorState.probing) return;
                        if (location.href.includes('/Proposal/ProposalSearch')) {
                            const batchLinks = Array.from(document.querySelectorAll('a[href*=""BatchList?param1=""], [onclick*=""BatchList""], button[onclick*=""BatchList""]'))
                                .filter(el => el.offsetWidth > 0 && el.offsetHeight > 0);
                            if (batchLinks.length) {
                                const nextLink = batchLinks[window._bllMonitorState.actionIndex % batchLinks.length];
                                window._bllMonitorState.actionIndex++;
                                window._bllMonitorState.probing = true;
                                nextLink.click();
                                if (window.chrome && window.chrome.webview) {
                                    window.chrome.webview.postMessage(JSON.stringify({
                                        type: 'bll_message_probe',
                                        url: location.href,
                                        index: window._bllMonitorState.actionIndex,
                                        total: batchLinks.length
                                    }));
                                }
                                setTimeout(() => { window._bllMonitorState.probing = false; }, 5000);
                                return;
                            }
                        }
                        const actions = Array.from(document.querySelectorAll('[onclick*=""ParticipantBatchMessage""], [onclick*=""GetBatchMessageList""], [onclick*=""GetBatchMessageView""], [onclick*=""GetProcessMessageView""], [onclick*=""GetMsgCountDetailedView""], [onclick*=""GetAllUnreadMessages""], #msgButton'))
                            .filter(el => el.offsetWidth > 0 && el.offsetHeight > 0);
                        if (!actions.length) return;

                        const item = actions[window._bllMonitorState.actionIndex % actions.length];
                        window._bllMonitorState.actionIndex++;
                        window._bllMonitorState.probing = true;
                        item.click();
                        if (window.chrome && window.chrome.webview) {
                            window.chrome.webview.postMessage(JSON.stringify({
                                type: 'bll_message_probe',
                                url: location.href,
                                index: window._bllMonitorState.actionIndex,
                                total: actions.length
                            }));
                        }
                        setTimeout(() => { window._bllMonitorState.probing = false; }, 3500);
                    } catch(e) {
                        window._bllMonitorState.probing = false;
                    }
                };

                setInterval(window._scanBllProposalList, 4000);
                setInterval(window._probeNextBllMessageButton, 12000);
            })();
        ";
        
        await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(scriptSpyApi);

        _pendingAutoPortalBootstrap = false;
    }

    private void buttonSaasLogin_Click(object sender, EventArgs e)
    {
        string email = textBoxSaasEmail.Text.Trim();
        string senha = textBoxSaasSenha.Text.Trim();

        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(senha))
        {
            MessageBox.Show("Informe o e-mail e a senha da sua conta Licitacheck.", "Campos obrigatórios", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        buttonSaasLogin.Enabled = false;
        buttonSaasLogin.Text = "Verificando...";

        _ = Task.Run(async () =>
        {
            string errorMsg = null;
            string tier     = null;

            try
            {
                var baseUrl = LoadSaaSBaseUrl();
                using var http = new System.Net.Http.HttpClient { Timeout = TimeSpan.FromSeconds(15) };

                var payload = System.Text.Json.JsonSerializer.Serialize(new { email, password = senha });
                var content = new System.Net.Http.StringContent(payload, System.Text.Encoding.UTF8, "application/json");
                var response = await http.PostAsync($"{baseUrl.TrimEnd('/')}/api/auth/validate-desktop", content);
                var body     = await response.Content.ReadAsStringAsync();

                if (response.IsSuccessStatusCode)
                {
                    var root      = System.Text.Json.Nodes.JsonNode.Parse(body);
                    var planKey   = root?["planKey"]?.GetValue<string>() ?? "FREE_TRIAL";
                    tier = planKey is "PRO" or "ENTERPRISE" ? "Avancado" : "Basico";
                }
                else
                {
                    try {
                        var root = System.Text.Json.Nodes.JsonNode.Parse(body);
                        errorMsg = root?["error"]?.GetValue<string>()
                                   ?? $"Credenciais inválidas. Url: {baseUrl}\nResposta: {body}";
                    } catch {
                        errorMsg = $"Aviso: Formato inválido do servidor (vazio ou erro fatal).\nUrl: {baseUrl}\nCorpo recebido: {body}";
                    }
                }
            }
            catch (Exception ex)
            {
                errorMsg = $"Falha de comunicação com o servidor: {ex.Message}";
            }

            Invoke(new Action(() =>
            {
                buttonSaasLogin.Enabled = true;
                buttonSaasLogin.Text = "Entrar";

                if (errorMsg != null)
                {
                    MessageBox.Show(errorMsg, "Erro de Autenticação", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                _userTier = tier;
                _authEmail = email;
                _authPass = senha;
                SaveCredentials(email, senha, checkBoxSaveCredentials.Checked);
                _autoPortalBootstrapStarted = false;
                _pendingAutoPortalBootstrap = false;
                LogMonitor("AUTH", $"Login Licitacheck validado com sucesso (Tier: {tier}).");

                panelLicitacheckLock.Visible = false;
                tabControlMain.SelectedTab = tabPageRadar;
                RefreshRadarWorkbenchState();
                LoadEmpresasIntoGrid();
                SyncSelectedPortalUi();
                UpdatePortalSelectionPlaceholder();
                QueueAutoStartForCurrentPortalSelection("login-licitacheck");
            }));
        });
    }

    private class UserPrefs
    {
        public string Email { get; set; } = "";
        public string Pass { get; set; } = "";
        public bool Remember { get; set; } = false;
    }

    private void LoadSavedCredentials()
    {
        try 
        {
            if (System.IO.File.Exists("user_prefs.json"))
            {
                var json = System.IO.File.ReadAllText("user_prefs.json");
                var prefs = System.Text.Json.JsonSerializer.Deserialize<UserPrefs>(json);
                if (prefs != null && prefs.Remember)
                {
                    textBoxSaasEmail.Text = prefs.Email ?? "";
                    textBoxSaasSenha.Text = prefs.Pass ?? "";
                    checkBoxSaveCredentials.Checked = true;
                }
            }
        }
        catch { }
    }

    private void SaveCredentials(string email, string pass, bool remember)
    {
        try 
        {
            var prefs = new UserPrefs { Email = remember ? email : "", Pass = remember ? pass : "", Remember = remember };
            var json = System.Text.Json.JsonSerializer.Serialize(prefs);
            System.IO.File.WriteAllText("user_prefs.json", json);
        }
        catch { }
    }

    private static string LoadSaaSBaseUrl()
    {
        try
        {
            var candidates = new[]
            {
                Path.Combine(AppContext.BaseDirectory, "appsettings.json"),
                Path.Combine(Directory.GetCurrentDirectory(), "appsettings.json")
            };
            foreach (var path in candidates)
            {
                if (!File.Exists(path)) continue;
                var root = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(path));
                var url  = root?["SaaS"]?["ApiBaseUrl"]?.GetValue<string>()?.Trim();
                if (!string.IsNullOrWhiteSpace(url)) return url;
            }
        }
        catch { }
        return "https://app.licitacheck.com.br";
    }

    private void LoadEmpresasIntoGrid()
    {
        comboBoxPortalToolbar.Items.Clear();
        comboBoxPortalToolbar.SelectedIndex = -1;
        int totalEmpresas = 0;
        int totalComprasGov = 0;
        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT id, cnpj, razao_social, portal FROM tbl_empresas";
            using (var reader = cmd.ExecuteReader())
            {
                while (reader.Read())
                {
                    string cnpj = reader.GetString(1).Replace(",", ".");
                    string portal = reader.IsDBNull(3) ? string.Empty : reader.GetString(3).Trim();
                    if (string.IsNullOrWhiteSpace(portal))
                    {
                        portal = "COMPRAS.GOV.BR";
                    }

                    var adapter = ResolvePortalAdapter(portal);
                    var portalDisplay = adapter?.PortalName ?? portal;
                    totalEmpresas++;
                    if (adapter is ComprasGovPortalAdapter || string.Equals(portalDisplay, "COMPRAS.GOV.BR", StringComparison.OrdinalIgnoreCase))
                    {
                        totalComprasGov++;
                    }
                    comboBoxPortalToolbar.Items.Add($"{cnpj} - {portalDisplay}");
                }
            }
        }

        LogMonitor("EMPRESAS", $"Empresas carregadas no monitor: total={totalEmpresas} | comprasGov={totalComprasGov}");
        if (comboBoxPortalToolbar.Items.Count > 0 && comboBoxPortalToolbar.SelectedIndex < 0)
        {
            comboBoxPortalToolbar.SelectedIndex = 0;
        }
        else if (comboBoxPortalToolbar.Items.Count == 0)
        {
            buttonLigarPortal.Text = "Cadastre empresa";
        }
    }

    private void TryAutoBootstrapPortalLogin()
    {
        _autoPortalBootstrapStarted = false;
        _pendingAutoPortalBootstrap = false;
        LogMonitor("BOOTSTRAP", "Auto bootstrap bloqueado. O monitor agora so inicia portal manualmente pelo botao Acessar.");
    }

    private void menuEmpresas_Click(object? sender, EventArgs e)
    {
        var formEx = new FormEmpresas(_dbPath, _userTier);
        formEx.ShowDialog();
        
        // Assim que o modal fechar, atualizamos o comboBox da tela raiz!
        LoadEmpresasIntoGrid();
        SyncSelectedPortalUi();
        UpdatePortalSelectionPlaceholder();
        LogMonitor("EMPRESAS", "Cadastro de empresas fechado; lista do monitor recarregada.");
        LogMonitor("BOOTSTRAP", "Inicialização automática desativada após recarga do cadastro.");
    }

    private void menuPalavraChave_Click(object? sender, EventArgs e)
    {
        using var form = new FormKeywordConfig(_keywordFilter);
        if (form.ShowDialog(this) != DialogResult.OK)
        {
            return;
        }

        _keywordFilter = form.Keywords;
        LogMonitor("CONFIG", $"Palavras-chave atualizadas: {_keywordFilter}");
        RefreshRadarHighlights();
    }

    private void menuConfiguracao_Click(object? sender, EventArgs e)
    {
        using var form = new FormMonitorConfig(_chkRadarSom?.Checked ?? true, _chkRadarVisual?.Checked ?? true);
        if (form.ShowDialog(this) != DialogResult.OK)
        {
            return;
        }

        if (_chkRadarSom != null) _chkRadarSom.Checked = form.SomAtivo;
        if (_chkRadarVisual != null) _chkRadarVisual.Checked = form.VisualAtivo;
        LogMonitor("CONFIG", $"Configuracao aplicada | som={form.SomAtivo} | visual={form.VisualAtivo}");
        RefreshRadarHighlights();
    }

    private void menuCompra_Click(object? sender, EventArgs e)
    {
        using (var form = new FormCompras(_dbPath))
        {
            form.ShowDialog(this);
        }

        if (!string.IsNullOrWhiteSpace(_cnpjSelecionado))
        {
            LoadBidsFromDatabase(_cnpjSelecionado);
        }

        FocusRadarCompraWorkspace();
    }

    private void menuSair_Click(object? sender, EventArgs e)
    {
        Close();
    }

    private void buttonLigarPortal_Click(object sender, EventArgs e)
    {
        if(comboBoxPortalToolbar.SelectedIndex == -1) {
            LogMonitor("PORTAL", "Tentativa de iniciar portal sem empresa selecionada.");
            MessageBox.Show("Selecione uma Empresa salva na aba superior primeiro!"); return;
        }

        string selectedStr = comboBoxPortalToolbar.SelectedItem?.ToString() ?? string.Empty;
        if (!TryParseEmpresaPortalSelection(selectedStr, out var cnpjSelecionado, out var portalSelecionado))
        {
            LogMonitor("PORTAL", $"Nao foi possivel interpretar a selecao atual: {selectedStr}");
            MessageBox.Show("Formato da empresa/portal inválido.", "Alerta");
            return;
        }

        string senhaGuardada = "";
        string portal = "";
        string userString = cnpjSelecionado;
        string razaoSocial = "";
        string perfilSalvo = "";
        LogMonitor("PORTAL", $"Empresa selecionada para inicializacao: {selectedStr}");
        UpdatePortalSessionStatus(portalSelecionado, "Preparando", $"Buscando credencial salva para {cnpjSelecionado}.", null, Color.DarkOrange);

        // Busca no banco local
        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
        {
            conn.Open();
            var cmd = conn.CreateCommand();
            // Garante pegar a credencial EXATA daquele CNPJ naquele PORTAL
            cmd.CommandText = "SELECT portal, senha, usuario, razao_social, perfil FROM tbl_empresas WHERE REPLACE(cnpj, ',', '.') = $cnpj AND UPPER(portal) = UPPER($portal)";
            cmd.Parameters.AddWithValue("$cnpj", cnpjSelecionado);
            cmd.Parameters.AddWithValue("$portal", portalSelecionado);
            using (var r = cmd.ExecuteReader())
            {
                if(r.Read())
                {
                    portal = r.GetString(0);
                    senhaGuardada = r.GetString(1);
                    string usuarioSalvo = r.IsDBNull(2) ? "" : r.GetString(2);
                    razaoSocial = r.GetString(3);
                    perfilSalvo = r.IsDBNull(4) ? "" : r.GetString(4);
                    
                    userString = String.IsNullOrEmpty(usuarioSalvo)
                        ? (string.Equals(portalSelecionado, "COMPRAS MG", StringComparison.OrdinalIgnoreCase) ? string.Empty : cnpjSelecionado)
                        : usuarioSalvo;
                }
            }
        }

        if (string.IsNullOrWhiteSpace(portal))
        {
            var fallbackAdapter = ResolvePortalAdapter(portalSelecionado);
            if (fallbackAdapter != null)
            {
                using var conn = new SqliteConnection($"Data Source={_dbPath}");
                conn.Open();
                var cmd = conn.CreateCommand();
                cmd.CommandText = "SELECT portal, senha, usuario, razao_social, perfil FROM tbl_empresas WHERE REPLACE(cnpj, ',', '.') = $cnpj";
                cmd.Parameters.AddWithValue("$cnpj", cnpjSelecionado);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var storedPortal = r.IsDBNull(0) ? string.Empty : r.GetString(0);
                    if (!fallbackAdapter.Matches(storedPortal))
                    {
                        continue;
                    }

                    portal = storedPortal;
                    senhaGuardada = r.IsDBNull(1) ? string.Empty : r.GetString(1);
                    var usuarioSalvo = r.IsDBNull(2) ? string.Empty : r.GetString(2);
                    razaoSocial = r.IsDBNull(3) ? string.Empty : r.GetString(3);
                    perfilSalvo = r.IsDBNull(4) ? string.Empty : r.GetString(4);
                    userString = string.IsNullOrEmpty(usuarioSalvo)
                        ? (string.Equals(portalSelecionado, "COMPRAS MG", StringComparison.OrdinalIgnoreCase) ? string.Empty : cnpjSelecionado)
                        : usuarioSalvo;
                    break;
                }
            }
        }

        if (string.Equals(portalSelecionado, "COMPRAS MG", StringComparison.OrdinalIgnoreCase) && string.IsNullOrWhiteSpace(userString))
        {
            LogMonitor("PORTAL", $"Compras MG sem CPF/login cadastrado para {cnpjSelecionado}.");
            UpdatePortalSessionStatus(portalSelecionado, "Erro", "Compras MG exige CPF/login no cadastro da empresa.", null, Color.Firebrick);
            MessageBox.Show("No portal Compras MG, preencha o campo Usuário / CPF com o CPF de acesso da empresa.", "CPF obrigatório", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        var adapter = ResolvePortalAdapter(portal);
        if (adapter == null)
        {
            LogMonitor("PORTAL", $"Portal ainda nao mapeado no registry: {portal}");
            UpdatePortalSessionStatus(portalSelecionado, "Erro", "Nao encontramos adapter/credencial para este portal.", null, Color.Firebrick);
            MessageBox.Show("Módulo não implementado pra este portal.", "Alerta");
            return;
        }

        LogMonitor("PORTAL", $"Iniciando fluxo do portal {portal} para {cnpjSelecionado} via adapter {adapter.PortalName}");
        adapter.Start(this, new PortalCredential(portal, cnpjSelecionado, userString, senhaGuardada, razaoSocial, perfilSalvo));
    }

    private void LoadBidsFromDatabase(string cnpj)
    {
        LogMonitor("DB CACHE", $"Carregando pregões offline salvos para {cnpj} (recorte >= {MinAnoMonitoramento})...");
        _radarCompras.Clear();
        gridRadarCompras.Rows.Clear();
        _compraSelecionada = null;
        _historicoBootstrapExecutado = false;
        _chatSweepCursor = 0;
        _lastSniperLoopPulseAt = DateTime.MinValue;
        
        try {
            var ignoradosPorAno = 0;
            using (var conn = new SqliteConnection($"Data Source={_dbPath}")) {
                conn.Open();
                LoadCompradorOrgaoCache(conn);
                _nonComprasMonitorOrchestrator.LoadActiveJobs(cnpj);
                var cmd = conn.CreateCommand();
                cmd.CommandText = @"
                    SELECT
                        auction_id,
                        COALESCE(comprador, ''),
                        COALESCE(numero_compra, ''),
                        COALESCE(compra_codigo, ''),
                        COALESCE(orgao, ''),
                        COALESCE(status, 'Em Andamento'),
                        COALESCE(modalidade, ''),
                        COALESCE(portal, 'CN'),
                        COALESCE(ultima_leitura, ''),
                        COALESCE(compra_identity_key, '')
                    FROM tbl_compras_gov
                    WHERE cnpj_vinculado = $cnpj
                ";
                cmd.Parameters.AddWithValue("$cnpj", cnpj);
                using (var r = cmd.ExecuteReader()) {
                    while (r.Read()) {
                        string id = r.GetString(0);
                        string comprador = r.GetString(1);
                        string numeroCompraDisplay = r.GetString(2);
                        string compraCodigo = r.GetString(3);
                        string orgao = r.GetString(4);
                        string status = r.GetString(5);
                        string modalidade = r.GetString(6);
                        string portal = r.GetString(7);
                        string ultimaLeitura = r.GetString(8);
                        string identityFromDb = r.GetString(9);

                        if (string.IsNullOrWhiteSpace(compraCodigo))
                        {
                            compraCodigo = ExtractCompraCodigo(numeroCompraDisplay);
                        }
                        if (string.IsNullOrWhiteSpace(comprador))
                        {
                            comprador = ResolveCompradorCode(null, id);
                        }
                        if (string.IsNullOrWhiteSpace(NormalizeRadarOrgao(orgao)))
                        {
                            orgao = ResolveCompradorOrgaoCached(comprador);
                        }

                        var anoCompra = ResolveCompraAno(null, compraCodigo, id);
                        if (!IsAnoPermitido(anoCompra))
                        {
                            ignoradosPorAno++;
                            continue;
                        }

                        var identityKey = string.IsNullOrWhiteSpace(identityFromDb)
                            ? BuildCompraIdentityKey(comprador, compraCodigo, null, id, numeroCompraDisplay)
                            : identityFromDb;

                        var numeroCompraExibicao = string.IsNullOrWhiteSpace(numeroCompraDisplay)
                            ? FormatCompraCodigoDisplay(compraCodigo, null, id)
                            : FormatCompraCodigoDisplay(numeroCompraDisplay, null, id);

                        var compra = new RadarCompra {
                            AuctionId = id,
                            Comprador = comprador,
                            NumeroCompra = numeroCompraExibicao,
                            Orgao = orgao,
                            Status = status,
                            Tipo = NormalizeCompraTipo(modalidade),
                            Portal = string.IsNullOrWhiteSpace(portal) ? "CN" : portal,
                            UltimaLeitura = ultimaLeitura,
                            CompraIdentityKey = identityKey
                        };
                        _radarCompras.Add(compra);
                        RememberCompradorOrgao(compra.Comprador, compra.Orgao, persist: false);
                        UpsertRadarCompraGridRow(compra);
                    }
                }

                foreach (var manualJob in _monitorJobRepository.LoadActiveNonComprasJobs(cnpj))
                {
                    var manualId = manualJob.Id.ToString(CultureInfo.InvariantCulture);
                    var portalManual = manualJob.Portal;
                    var auctionId = $"MANUAL|{portalManual}|{manualId}";
                    var identityKey = $"MANUAL|{portalManual}|{manualId}";

                    var compraManual = new RadarCompra
                    {
                        AuctionId = auctionId,
                        CompraIdentityKey = identityKey,
                        Comprador = string.IsNullOrWhiteSpace(manualJob.Comprador) ? $"LINK MANUAL {portalManual}" : manualJob.Comprador,
                        NumeroCompra = string.IsNullOrWhiteSpace(manualJob.Compra)
                            ? (string.IsNullOrWhiteSpace(manualJob.Codigo) ? $"Manual {manualId}" : manualJob.Codigo)
                            : manualJob.Compra,
                        Orgao = string.IsNullOrWhiteSpace(manualJob.Comprador) ? "Monitoramento manual" : manualJob.Comprador,
                        Status = "Monitorando",
                        Tipo = string.IsNullOrWhiteSpace(manualJob.Tipo) ? "Pregão" : manualJob.Tipo,
                        Portal = string.IsNullOrWhiteSpace(portalManual) ? "MANUAL" : portalManual,
                        UltimaLeitura = string.Empty,
                        IsManual = true,
                        ManualEntryId = manualId,
                        MonitorUrl = manualJob.MonitorUrl,
                        Itens = manualJob.Itens
                    };

                    _radarCompras.Add(compraManual);
                    UpsertRadarCompraGridRow(compraManual);
                }
            }
            LogMonitor("DB CACHE", $"Compras offline carregadas na memoria: {_radarCompras.Count}. Iniciando historico local de mensagens...");
            LoadRadarMessagesFromDatabase(cnpj);
            LogMonitor("DB CACHE", "Historico local de mensagens carregado. Aplicando filtros e destaques...");
            LogMonitor("DB CACHE", $"Memória offline carregada: {_radarCompras.Count} licitações | ignoradas por ano: {ignoradosPorAno}");
            ApplyRadarCompraFilter();
            EnsureRadarSelectionForVisibleRows();
            RefreshRadarHighlights();
            PrimeCompradorOrgaoCacheFromLocalHarFiles();
            EnqueueCompradorOrgaoApiLookupForMissingRows();
        }
        catch (Exception ex)
        {
            LogMonitor("DB CACHE", $"Falha ao carregar cache de compras: {ex.Message}");
        }
    }

    private void IniciarMotorComprasGov(string user, string pass, string cnpj, string razao)
    {
        buttonLigarPortal.Enabled = false;
        buttonLigarPortal.Text = "Autenticando Gov.br...";
        LogMonitor("COMPRASGOV", $"Disparando login automatico | cnpj={cnpj} | usuario={user}");
        ShowLoadingOverlay(true);
        LoadBidsFromDatabase(cnpj);
        
        // Passa pros globais para o injetor capturar
        _savedRobotUser = user;
        _savedRobotPass = pass;
        _savedEmpresaCnpj = cnpj;
        _savedEmpresaRazao = razao;
        _cnpjSelecionado = cnpj; // Sincroniza para o Radar
        _pendingComprasGovSecureUrl = "https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras";
        _lastComprasGovSecureRedirectAt = DateTime.MinValue;
        _comprasGovSecureSessionEstablished = false;
        _lastComprasGovSessionCompraId = string.Empty;
        _hasJumpedToModernComprasProvider = false;

        if(webView.CoreWebView2 != null)
        {
             LogMonitor("COMPRASGOV", "Navegando para a tela de login do Compras.gov.");
             webView.CoreWebView2.Navigate("https://www.comprasnet.gov.br/seguro/loginPortalFornecedor.asp");
        }
    }

    private void IniciarMotorLicitarDigital(string user, string pass, string cnpj, string razao)
    {
        buttonLigarPortal.Enabled = false;
        buttonLigarPortal.Text = "Acessando Licitar Digital...";
        LogMonitor("LICITAR", $"Disparando login automatico | cnpj={cnpj} | usuario={user}");
        ShowLoadingOverlay(true);
        
        // Passa pros globais ou injeta
        _savedRobotUser = user;
        _savedRobotPass = pass;
        _savedEmpresaCnpj = cnpj;
        _savedEmpresaRazao = razao;
        _cnpjSelecionado = cnpj; // Sincroniza para o Radar

        if(webView.CoreWebView2 != null)
        {
             LogMonitor("LICITAR", "Navegando para a tela de login do Licitar Digital.");
             webView.CoreWebView2.Navigate("https://app.licitardigital.com.br/login/");
        }
    }

    private void btnTestRadar_Click(object sender, EventArgs e)
    {
        // Simulador de Mensagem Fake para Teste do Radar
        if (string.IsNullOrEmpty(_savedEmpresaCnpj)) {
             MessageBox.Show("Selecione uma empresa na barra superior antes de testar!"); return;
        }

        string fakeAuctionId = "99999/2026";
        string msgText = $"🚨 CONVOCAÇÃO URGENTE: Empresa {_savedEmpresaRazao} (CNPJ {_savedEmpresaCnpj}), favor apresentar proposta em 20 minutos sob pena de desclassificação.";
        
        var fakeData = new JsonArray {
            new JsonObject {
                ["texto"] = msgText,
                ["dataHora"] = DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss"),
                ["identificadorRemetente"] = "Pregoeiro (SIMULADO)",
                ["identificadorCompra"] = fakeAuctionId
            }
        };

        var fakeMessage = new JsonObject {
            ["type"] = "global_notification_intercept",
            ["url"] = "https://mock-test-url",
            ["data"] = fakeData.ToJsonString()
        };

        // Injeta o JSON falso diretamente no processador do Radar
        ProcessarMensagem(fakeMessage.ToJsonString());
    }

    private async void btnSyncHistory_Click(object sender, EventArgs e)
    {
        if (webView.CoreWebView2 == null) return;
        btnSyncHistory.Text = "Sincronizando...";
        btnSyncHistory.Enabled = false;
        LogMonitor("RADAR", "Sincronizacao manual do historico iniciada.");

        _historicoBootstrapExecutado = false;
        _chatSweepCursor = 0;
        
        // Chama a função JS para coletar as últimas 100 notificações do portal
        await webView.CoreWebView2.ExecuteScriptAsync("window._triggerRadarFetch(100);");
        await TriggerChatSweepFromRadarAsync("manual", true);
        
        await Task.Delay(2000);
        btnSyncHistory.Text = "Sincronizar";
        btnSyncHistory.Enabled = true;
        LogMonitor("RADAR", "Sincronizacao manual do historico concluida.");

        MessageBox.Show("Sincronização concluída. O Radar refez o bootstrap completo do histórico de todas as compras listadas e voltou para o modo sniper.", "Sincronização", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    private string _savedRobotUser = "";
    private string _savedRobotPass = "";
    private string _savedEmpresaCnpj = "";
    private string _savedEmpresaRazao = "";

    private string GetPreferredComprasGovSecureUrl()
    {
        if (!string.IsNullOrWhiteSpace(_pendingComprasGovSecureUrl))
        {
            return _pendingComprasGovSecureUrl;
        }

        return "https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras";
    }

    private string GetComprasGovRecoveryUrl(string reason)
    {
        if (reason.Contains("sessao-segura", StringComparison.OrdinalIgnoreCase))
        {
            return GetPreferredComprasGovSecureUrl();
        }

        if (reason.Contains("landing-publica", StringComparison.OrdinalIgnoreCase) ||
            reason.Contains("acesso-nao-autorizado", StringComparison.OrdinalIgnoreCase) ||
            reason.Contains("govbr-publico", StringComparison.OrdinalIgnoreCase) ||
            reason.Contains("sso-publico", StringComparison.OrdinalIgnoreCase))
        {
            return ComprasGovLegacyRedirectUrl;
        }

        return GetPreferredComprasGovSecureUrl();
    }

    private bool LooksLikeComprasGovPublicLanding(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return false;
        }

        return url.Contains("www.gov.br/compras/pt-br", StringComparison.OrdinalIgnoreCase) ||
               url.Contains("www.gov.br/compras/pt-br/", StringComparison.OrdinalIgnoreCase) ||
               url.Contains("gov.br/compras/pt-br", StringComparison.OrdinalIgnoreCase) ||
               url.Contains("compras.gov.br", StringComparison.OrdinalIgnoreCase);
    }

    private bool LooksLikeComprasGovUnauthorized(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return false;
        }

        return url.Contains("acesso-nao-autorizado", StringComparison.OrdinalIgnoreCase);
    }

    private bool LooksLikeComprasGovSsoPublicBridge(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return false;
        }

        return url.Contains("landing_sso.asp", StringComparison.OrdinalIgnoreCase) ||
               url.Contains("loginPortalAcessoFornecedor.asp", StringComparison.OrdinalIgnoreCase) ||
               url.Contains("loginPortalAssocEmpresa.asp", StringComparison.OrdinalIgnoreCase);
    }

    private static string? TryExtractQueryParameter(string? url, string parameterName)
    {
        if (string.IsNullOrWhiteSpace(url) || string.IsNullOrWhiteSpace(parameterName))
        {
            return null;
        }

        try
        {
            if (Uri.TryCreate(url, UriKind.Absolute, out var uri))
            {
                var query = uri.Query;
                if (string.IsNullOrWhiteSpace(query))
                {
                    return null;
                }

                foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
                {
                    var parts = pair.Split('=', 2);
                    if (parts.Length == 2 && string.Equals(parts[0], parameterName, StringComparison.OrdinalIgnoreCase))
                    {
                        return Uri.UnescapeDataString(parts[1]);
                    }
                }
            }
        }
        catch
        {
        }

        return null;
    }

    private void ScheduleComprasGovSecureNavigation(string reason, string? currentUrl = null)
    {
        if (webView.CoreWebView2 == null)
        {
            return;
        }

        if (DateTime.UtcNow - _lastComprasGovSecureRedirectAt < TimeSpan.FromSeconds(4))
        {
            return;
        }

        if (_comprasGovSecureSessionEstablished &&
            (reason.Contains("landing-publica", StringComparison.OrdinalIgnoreCase) ||
             reason.Contains("acesso-nao-autorizado", StringComparison.OrdinalIgnoreCase)))
        {
            reason = "sessao-segura";
        }

        var targetUrl = GetComprasGovRecoveryUrl(reason);
        _lastComprasGovSecureRedirectAt = DateTime.UtcNow;
        LogMonitor("COMPRASGOV", $"Forçando navegação para portal seguro ({reason}) => {targetUrl} | origem={ShortUrlForLog(currentUrl ?? string.Empty)}");
        UpdatePortalSessionStatus("COMPRAS.GOV.BR", "Migrando", $"Redirecionando para a área segura do fornecedor ({reason}).", targetUrl, Color.DarkOrange);
        webView.CoreWebView2.Navigate(targetUrl);
    }

    private async Task TryJumpToModernComprasPortalAsync(string sourceUrl)
    {
        if (webView.CoreWebView2 == null)
        {
            return;
        }

        try
        {
            var fallbackJumpUrl = (LooksLikeComprasGovPublicLanding(sourceUrl) || LooksLikeComprasGovUnauthorized(sourceUrl))
                ? ComprasGovLegacyRedirectUrl
                : GetPreferredComprasGovSecureUrl();

            var preferredSecureUrl = fallbackJumpUrl.Replace("\\", "\\\\").Replace("'", "\\'");
            var script = @"
                (function() {
                    function collectDocs(rootWindow) {
                        const docs = [];
                        try { if (rootWindow.document) docs.push(rootWindow.document); } catch(e) {}
                        try {
                            for (let i = 0; i < rootWindow.frames.length; i++) {
                                try {
                                    const fd = rootWindow.frames[i].document;
                                    if (fd) docs.push(fd);
                                } catch(e) {}
                            }
                        } catch(e) {}
                        return docs;
                    }

                    function pickCandidate(doc) {
                        const candidates = [];
                        const elements = doc.querySelectorAll('a, button, input[type=button], input[type=submit], area, span[onclick], div[onclick], td[onclick], li[onclick]');
                        for (const el of elements) {
                            const href = (el.getAttribute('href') || '').trim();
                            const onclick = (el.getAttribute('onclick') || '').trim();

                            const rawText = (el.innerText || el.textContent || el.getAttribute('alt') || el.getAttribute('title') || '').trim().toLowerCase();
                            const fullText = (rawText + ' ' + href + ' ' + onclick).toLowerCase();

                            // REJEIÇÃO IMEDIATA dos falsos positivos do painel
                            if (fullText.includes('contrato') || fullText.includes('transparencia') || fullText.includes('aviso') || fullText.includes('mobile') || fullText.includes('aplicativo') || href.includes('gov.br/compras')) {
                                continue;
                            }

                            let score = 0;

                            // Bônus máximo (Tiro Certo no Menu Principal de Compras):
                            if (rawText === 'compras' || rawText === 'compras.gov.br') score += 1000;

                            // Padrão CnetMobile/Portal Moderno:
                            if (fullText.includes('cnetmobile')) score += 100;
                            if (fullText.includes('comprasnet-web')) score += 90;
                            if (fullText.includes('portal moderno')) score += 80;

                            // Palavras-chave fracas:
                            if (fullText.includes('compras')) score += 20;
                            if (fullText.includes('dispensa eletr')) score += 10;
                            if (fullText.includes('pregão eletr')) score += 10;

                            if (score > 0) {
                                candidates.push({ el, href, onclick, text: rawText, score });
                            }
                        }
                        candidates.sort((a, b) => b.score - a.score);
                        return candidates.length ? candidates[0] : null;
                    }

                    const docs = collectDocs(window.top || window);
                    for (const doc of docs) {
                        const candidate = pickCandidate(doc);
                        if (!candidate) continue;
                        if (candidate.href && (candidate.href.includes('cnetmobile') || candidate.href.includes('comprasnet-web'))) {
                            window.top.location.href = candidate.href;
                            return 'URL:' + candidate.href;
                        }
                        try {
                            candidate.el.click();
                            return 'CLICK:' + (candidate.text || '');
                        } catch(e) {}
                    }

                    // Fallback Javascript: usa o melhor elo da cadeia atual para preservar o contexto de autorização.
                    window.top.location.href = '__LC_SECURE_URL__';
                    return 'FORCED_JAVASCRIPT_JUMP';
                })();
            ";
            script = script.Replace("__LC_SECURE_URL__", preferredSecureUrl);

            var jumpResult = await webView.CoreWebView2.ExecuteScriptAsync(script);
            LogMonitor("NAV", $"Tentativa de salto para portal moderno a partir de {sourceUrl}: {jumpResult}");
        }
        catch (Exception ex)
        {
            _hasJumpedToModernComprasProvider = false;
            LogMonitor("NAV", $"Falha tentando localizar entrada do portal moderno em {sourceUrl}: {ex.Message}");
        }
    }

    private async void CoreWebView2_NavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        string url = webView.CoreWebView2.Source;
        var comprasIdFromUrl = TryExtractQueryParameter(url, "compras-id");
        if (!string.IsNullOrWhiteSpace(comprasIdFromUrl))
        {
            _lastComprasGovSessionCompraId = comprasIdFromUrl;
            _pendingComprasGovSecureUrl = $"https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras?compras-id={comprasIdFromUrl}&compra=";
            LogMonitor("COMPRASGOV", $"Compras-id capturado da sessão: {comprasIdFromUrl}");
        }

        if (!string.IsNullOrWhiteSpace(_activePortalName))
        {
            UpdatePortalSessionStatus(
                _activePortalName,
                e.IsSuccess ? "Aberto" : "Falha",
                e.IsSuccess ? "Pagina carregada no navegador interno." : $"Falha de navegacao: {e.WebErrorStatus}",
                url,
                e.IsSuccess ? Color.ForestGreen : Color.Firebrick);
        }

        // DEBUG VISUAL PARA O USUÁRIO SABER ONDE O ROBÔ ESTÁ
        Invoke(new Action(() => {
             tabPageMenuPrata.Text = "Robô: " + (url != null && url.Length > 40 ? url.Substring(0, 40) + "..." : url);
        }));

        if(url != null && url.Contains("loginFornecedorSelecEmpresa.asp"))
        {
             Invoke(new Action(() => {
                 buttonLigarPortal.Text = "Empresa Detectada! Entrando...";
                 buttonLigarPortal.BackColor = Color.LightGreen;
             }));
             // Salto automático para a tela principal (intro.htm) com seleção de CNPJ
             _ = Task.Run(async () => {
                 await Task.Delay(1000);
                 Invoke(new Action(async () => {
                     // Formata o CNPJ tirando caracteres especiais para facilitar a busca no HTML
                     string cleanCnpj = new string(_savedEmpresaCnpj.Where(char.IsDigit).ToArray());
                     
                     string jsSelectCnpj = $@"
                        try {{
                            let targetCnpj = '{cleanCnpj}';
                            if (targetCnpj.length >= 14) {{
                                // O Comprasgov costuma ter uma tag <input type='radio' value='CNPJ'>
                                // Ou o texto do CNPJ próximo ao radio associado.
                                let radios = document.querySelectorAll('input[type=radio]');
                                let selected = false;
                                
                                // Tenta achar o radio cujo value seja o CNPJ
                                for(let r of radios) {{
                                    let val = r.value ? r.value.replace(/\D/g,'') : '';
                                    if(val === targetCnpj || val.includes(targetCnpj)) {{
                                        r.checked = true;
                                        selected = true;
                                        break;
                                    }}
                                }}
                                
                                // Se não achou pelo value, tenta pelo texto próximo
                                if (!selected) {{
                                    let spans = document.querySelectorAll('span, td, div, label');
                                    for(let s of spans) {{
                                        let txt = s.innerText ? s.innerText.replace(/\D/g,'') : '';
                                        if(txt.includes(targetCnpj)) {{
                                            let r = s.closest('td, tr, div, li')?.querySelector('input[type=radio]');
                                            if(r) {{ r.checked = true; selected = true; break; }}
                                        }}
                                    }}
                                }}
                            }}
                            
                            let btns = document.querySelectorAll('button, input[type=button], input[type=submit], a.btn');
                            let clicked = false;
                            for(let b of btns) {{
                                let txt = (b.innerText || b.value || b.textContent || '').toUpperCase();
                                if(txt.includes('ACESSAR') || txt.includes('ENVIAR') || txt.includes('AVANÇAR') || txt.includes('ENTRAR')) {{
                                    b.click(); clicked = true; break;
                                }}
                            }}
                            if(!clicked && document.forms.length > 0) document.forms[0].submit(); 
                            else if (!clicked) window.location.href='https://www.comprasnet.gov.br/intro.htm';
                        }} catch(e) {{
                            if(document.forms && document.forms.length > 0) document.forms[0].submit();
                        }}
                     ";
                     await webView.CoreWebView2.ExecuteScriptAsync(jsSelectCnpj);
                 }));
             });
        }

        if(url != null && url.Contains("intro.htm"))
        {
             Invoke(new Action(() => {
                 buttonLigarPortal.Text = "Logado! Acessando Portal Moderno...";
                 buttonLigarPortal.BackColor = Color.LightGreen;
                 tabControlMain.SelectedTab = tabPageRadar;
             }));

             if (!_hasJumpedToModernComprasProvider) {
                  _hasJumpedToModernComprasProvider = true;
                  LogMonitor("NAV", "Bypass Mágico: Pulando menu legado e acessando o portal moderno do fornecedor.");
                  
                  // Executa no fluxo da UI para evitar deadlocks de COMException
                  _ = TryJumpToModernComprasPortalAsync(url);
             }
        }

        if (url != null && LooksLikeComprasGovPublicLanding(url) && !url.Contains("cnetmobile.estaleiro.serpro.gov.br", StringComparison.OrdinalIgnoreCase))
        {
            Invoke(new Action(() =>
            {
                buttonLigarPortal.Text = "Acessando área segura...";
                buttonLigarPortal.BackColor = Color.LightGreen;
            }));

            if (!_comprasGovSecureSessionEstablished)
            {
                ScheduleComprasGovSecureNavigation("landing-publica", url);
            }
            else
            {
                LogMonitor("COMPRASGOV", $"Página pública detectada após sessão segura. Tentando retomar cnetmobile com a sessão atual. origem={ShortUrlForLog(url)}");
                ScheduleComprasGovSecureNavigation("sessao-segura", url);
            }
        }

        if (url != null && LooksLikeComprasGovSsoPublicBridge(url) && !url.Contains("cnetmobile.estaleiro.serpro.gov.br", StringComparison.OrdinalIgnoreCase))
        {
            Invoke(new Action(() =>
            {
                buttonLigarPortal.Text = "Entrando pelo legado...";
                buttonLigarPortal.BackColor = Color.LightGreen;
            }));

            ScheduleComprasGovSecureNavigation("sso-publico", url);
        }

        if (url != null && (LooksLikeComprasGovUnauthorized(url) || url.Contains("accessDenied.htm", StringComparison.OrdinalIgnoreCase)))
        {
            Invoke(new Action(() =>
            {
                buttonLigarPortal.Text = "Recuperando acesso...";
                buttonLigarPortal.BackColor = Color.LightSalmon;
            }));

            ScheduleComprasGovSecureNavigation("acesso-nao-autorizado", url);
        }

        if (url != null &&
            (url.Contains("dispensa_eletronica.asp", StringComparison.OrdinalIgnoreCase) ||
             url.Contains("main2.asp", StringComparison.OrdinalIgnoreCase) ||
             url.Contains("main.asp", StringComparison.OrdinalIgnoreCase) ||
             url.Contains("intro.htm", StringComparison.OrdinalIgnoreCase)) &&
            !url.Contains("cnetmobile.estaleiro.serpro.gov.br", StringComparison.OrdinalIgnoreCase))
        {
            Invoke(new Action(() => {
                buttonLigarPortal.Text = "Migrando para Portal Moderno...";
                buttonLigarPortal.BackColor = Color.LightGreen;
            }));

            if (!_hasJumpedToModernComprasProvider)
            {
                _hasJumpedToModernComprasProvider = true;
                LogMonitor("NAV", $"Redirecionando do portal legado para o portal moderno a partir de: {url}");
                _ = TryJumpToModernComprasPortalAsync(url);
            }
        }

        // ✅ PORTAL MODERNO CARREGADO — Sucesso total + Interceptador de API
        if(url != null && url.Contains("cnetmobile.estaleiro.serpro.gov.br") && url.Contains("/comprasnet-web/"))
        {
             _comprasGovSecureSessionEstablished = true;
             UpdatePortalSessionStatus("COMPRAS.GOV.BR", "Monitorando", "Portal moderno ativo. Interceptadores de compras e mensagens ligados.", url, Color.LimeGreen);
             // URL com query string? Não normalizar mais — os parametros de contexto de empresa sao necessarios
             // para autorizacao no portal moderno. Apenas logamos a URL.
             LogMonitor("NAV", $"Portal moderno detectado em: {url?.Substring(0, Math.Min(url?.Length ?? 0, 80))}...");

             Invoke(new Action(() => {
                  buttonLigarPortal.Text = "✅ Portal Moderno Ativo!";
                  buttonLigarPortal.BackColor = Color.LimeGreen;
                  tabControlMain.SelectedTab = tabPageRadar;
                  LogMonitor("SUCESSO", "Portal Moderno (cnetmobile) carregado! Ativando escudo Anti-Idle...");
                  if (!_antiIdleTimer.Enabled) _antiIdleTimer.Start();
              }));

             // Após o Angular inicializar (3s), injetar o interceptador de fetch
             _ = Task.Run(async () => {
                 await Task.Delay(3000);
                 Invoke(new Action(async () => {
                     try {
                         string apiInterceptScript = @"
                             (function() {
                                 if (window.__cnet_interceptor_ativo) return 'JA_ATIVO';
                                 window.__cnet_interceptor_ativo = true;
                                 
                                 const _fetch = window.fetch;
                                 window.fetch = async function(...args) {
                                     const resp = await _fetch.apply(this, args);
                                     try {
                                         const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
                                         const opts = args[1] || {};
                                         const headers = opts.headers || {};
                                         
                                         // Capturar Bearer Token e salvar headers para reuso
                                         const auth = headers['Authorization'] || headers['authorization'] || '';
                                         if (auth && auth.startsWith('Bearer ')) {
                                             // Persiste os headers para o fetch manual de participacoes
                                             window.__cnet_last_headers = headers;
                                             if (!window.__cnet_token_capturado) {
                                                 window.__cnet_token_capturado = true;
                                                 window.chrome.webview.postMessage(JSON.stringify({
                                                     type: 'BEARER_TOKEN',
                                                     token: auth.replace('Bearer ', '')
                                                 }));
                                             }
                                         }
                                         
                                         // Capturar resposta das APIs de compras/consultas E da lista mestre de participações
                                         const isParticipacoes = reqUrl.includes('comprasnet-fase-externa/v1/compras/participacoes');
                                         const isConsultas = reqUrl.includes('comprasnet-consultas') || reqUrl.includes('comprasnet-usuario');
                                         if (isParticipacoes || isConsultas) {
                                             const clone = resp.clone();
                                             clone.json().then(data => {
                                                 window.chrome.webview.postMessage(JSON.stringify({
                                                     type: isParticipacoes ? 'PARTICIPACOES_RAW_JSON' : 'API_RESPONSE',
                                                     endpoint: reqUrl,
                                                     data: data
                                                 }));
                                             }).catch(() => {});
                                         }
                                     } catch(e) {}
                                     return resp;
                                 };
                                 return 'INTERCEPTADOR_ATIVADO';
                             })()
                         ";
                         string result = await webView.CoreWebView2.ExecuteScriptAsync(apiInterceptScript);
                         LogMonitor("API", $"Interceptador de fetch: {result}");
                         try { File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] API_INTERCEPTOR -> {result}\n"); } catch {}
                      } catch (Exception ex) {
                          LogMonitor("API", $"Falha no interceptador: {ex.Message}");
                      }

                      // Inicia o Radar Global automaticamente (notificações), sem depender do usuário abrir um chat manualmente.
                      if (!_globalRadarBootStarted)
                      {
                          _globalRadarBootStarted = true;
                          try {
                              string radarRes = await webView.CoreWebView2.ExecuteScriptAsync(@"
                                  (function(){
                                      try {
                                          if (window._startGlobalRadar) window._startGlobalRadar();
                                          if (window._triggerRadarFetch) window._triggerRadarFetch(100);
                                          return 'GLOBAL_RADAR_STARTED';
                                      } catch(e) { return 'GLOBAL_RADAR_ERR'; }
                                  })()
                              ");
                              LogMonitor("RADAR", $"Bootstrap Radar Global: {radarRes}");
                          } catch (Exception ex2) {
                              LogMonitor("RADAR", $"Falha ao iniciar Radar Global: {ex2.Message}");
                          }
                      }

                      // (O fetch da lista de participações agora é interceptado naturalmente logo abaixo)
                  }));
              });
         }

        // Se logou com sucesso no OAuth e caiu no index_govbr, só altera a UI
        if(url != null && url.Contains("index_govbr.asp"))
        {
             Invoke(new Action(() => {
                 buttonLigarPortal.Text = "Confirmando Acesso...";
                 buttonLigarPortal.BackColor = Color.Yellow;
             }));
        }

        // Log de Navegação para Auditoria
        try { File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] NAV -> {url}\n"); } catch {}
        LogMonitor("NAV", $"NavigationCompleted => {url}");

        // MOTOR DE LOGIN GOV.BR - Dispara quando o WebView navega para a página de CPF
        // O campo accountId está no documento principal de sso.acesso.gov.br, não em iframe
        if (url != null && url.Contains("sso.acesso.gov.br") && !string.IsNullOrEmpty(_savedRobotUser))
        {
            // Aguarda o DOM carregar e injeta o motor de digitação
            await Task.Delay(1500);
            await webView.CoreWebView2.ExecuteScriptAsync($@"
                (async function() {{
                    console.log('[ROBO] Página Gov.br detectada. Iniciando motor...');
                    
                    const digitarHumano = async (el, texto) => {{
                        el.focus();
                        el.value = '';
                        el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                        for (let i = 0; i < texto.length; i++) {{
                            let ch = texto[i];
                            el.dispatchEvent(new KeyboardEvent('keydown', {{ key: ch, bubbles: true }}));
                            el.value += ch;
                            el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                            el.dispatchEvent(new KeyboardEvent('keyup', {{ key: ch, bubbles: true }}));
                            await new Promise(r => setTimeout(r, 30 + Math.random() * 40));
                        }}
                        el.dispatchEvent(new Event('change', {{ bubbles: true }}));
                    }};

                    // Monitor do hCaptcha - verifica DOM principal E iframes
                    let captchaMonitorNew = setInterval(() => {{
                        if (window._captchaTriggered) return;
                        
                        // Tenta no DOM principal primeiro
                        let taskGrid = document.querySelector('.task-grid');
                        let promptText = document.querySelector('.prompt-text');
                        
                        // Se não achou, procura nos iframes
                        if (!taskGrid || !promptText) {{
                            for (let f of document.querySelectorAll('iframe')) {{
                                try {{
                                    let fd = f.contentDocument || f.contentWindow.document;
                                    if (!taskGrid) taskGrid = fd.querySelector('.task-grid');
                                    if (!promptText) promptText = fd.querySelector('.prompt-text');
                                }} catch(e) {{ /* iframe cross-origin - ignorar */ }}
                            }}
                        }}
                        
                        if (taskGrid && promptText && !window._captchaTriggered) {{
                            window._captchaTriggered = true;
                            clearInterval(captchaMonitorNew);
                            
                            let instrucao = promptText.innerText.trim();
                            
                            // Extrai as URLs das 9 imagens da grade
                            let urls = [];
                            let rootDoc = taskGrid.ownerDocument;
                            let tasks = rootDoc.querySelectorAll('.task');
                            tasks.forEach(task => {{
                                let imgEl = task.querySelector('.image');
                                if (imgEl) {{
                                    let bg = imgEl.style.background || imgEl.style.backgroundImage || '';
                                    let s = bg.indexOf('https://');
                                    if (s < 0) s = bg.indexOf('http://');
                                    let urlStr = '';
                                    if (s >= 0) {{
                                        let e = bg.length;
                                        let dq = bg.indexOf(String.fromCharCode(34), s);
                                        let sq = bg.indexOf(String.fromCharCode(39), s);
                                        let pa = bg.indexOf(')', s);
                                        if (dq > 0 && dq < e) e = dq;
                                        if (sq > 0 && sq < e) e = sq;
                                        if (pa > 0 && pa < e) e = pa;
                                        urlStr = bg.substring(s, e);
                                    }}
                                    urls.push(urlStr);
                                }} else {{
                                    urls.push('');
                                }}
                            }});
                            
                            window.chrome.webview.postMessage(JSON.stringify({{
                                type: 'captcha_ready_dom',
                                instrucao: instrucao,
                                urls: urls
                            }}));
                        }}
                    }}, 400);

                    // Tenta encontrar os campos por até 20 segundos
                    let tentativas = 0;
                    let intervalo = setInterval(async () => {{
                        tentativas++;
                        if (tentativas > 40) {{ clearInterval(intervalo); return; }}

                        let cpfInput = document.getElementById('accountId');
                        let btnAvancar = document.getElementById('enter-account-id');
                        let pwInput = document.getElementById('password');
                        let btnEntrar = document.getElementById('submit-button');

                        if (cpfInput && !window._cpfPreenchido && !pwInput) {{
                            window._cpfPreenchido = true;
                            await digitarHumano(cpfInput, '{_savedRobotUser}');
                            await new Promise(r => setTimeout(r, 800));
                            if (btnAvancar) btnAvancar.click();
                            
                            // Fallback: tenta ler instrução real antes de submeter
                            setTimeout(() => {{
                                let instrucaoReal = '';
                                try {{
                                    instrucaoReal = document.querySelector('.prompt-text')?.innerText?.trim() || '';
                                    if (!instrucaoReal) {{
                                        for (let f of document.querySelectorAll('iframe')) {{
                                            try {{
                                                instrucaoReal = (f.contentDocument || f.contentWindow.document).querySelector('.prompt-text')?.innerText?.trim() || '';
                                                if (instrucaoReal) break;
                                            }} catch(e) {{}}
                                        }}
                                    }}
                                }} catch(e) {{}}
                                window.chrome.webview.postMessage(JSON.stringify({{ 
                                    type: 'cpf_submitted',
                                }}));
                            }}, 1500);
                        }}

                        if (pwInput && !window._senhaPreenchida) {{
                            window._senhaPreenchida = true;
                            // Não limpa o intervalo caso haja redirecionamentos estranhos, apenas marca a flag
                            await digitarHumano(pwInput, '{_savedRobotPass}');
                            await new Promise(r => setTimeout(r, 800));
                            if (btnEntrar) btnEntrar.click();
                        }}
                        
                        if (window._senhaPreenchida && window._cpfPreenchido) {{
                             clearInterval(intervalo);
                        }}
                    }}, 500);
                }})();
        ");
    }


        // Injeta o ESPIÃO VISUAL GLOBAL que mapeia OS CLIQUES em qualquer página (Diagnóstico)
        if (url != null)
        {
             string spyGlobal = $@"
                (function() {{
                    if (!window._spyInjectedGlobal) {{
                        window._spyInjectedGlobal = true;
                        console.log('🤖 Espião Global Licitacheck Ativado na URL: ' + window.location.href);

                        document.addEventListener('click', function(e) {{
                            try {{
                                let elem = e.target;
                                let info = {{
                                    type: 'click_spy',
                                    tag: elem.tagName,
                                    text: elem.innerText ? elem.innerText.substring(0, 50).trim() : '',
                                    id: elem.id || '',
                                    className: elem.className || '',
                                    url: window.location.href
                                }};
                                window.chrome.webview.postMessage(JSON.stringify(info));
                            }} catch(err) {{}}
                        }}, true);
                    }}
                }})();
             ";
             await webView.CoreWebView2.ExecuteScriptAsync(spyGlobal);
        }

        // Mapeamento específico do Compras.gov (Empresa, Itens, etc)
        if (url != null && (url.Contains("comprasnet.gov.br") || url.Contains("compras.gov.br") || url.Contains("estaleiro.serpro.gov.br")))
        {
             string spyComprasGov = $@"
                (function() {{
                    if (!window._apiInjectedComprasGov) {{
                        window._apiInjectedComprasGov = true;

                        // ESPIAO DE CLIQUES NA TELA
                        document.addEventListener('click', function(e) {{
                            try {{
                                let elem = e.target;
                                let info = {{
                                    type: 'click_spy',
                                    tag: elem.tagName,
                                    text: elem.innerText ? elem.innerText.substring(0, 50).trim() : '',
                                    id: elem.id || '',
                                    className: elem.className || '',
                                    url: window.location.href
                                }};
                                window.chrome.webview.postMessage(JSON.stringify(info));
                            }} catch(err) {{}}
                        }}, true);
                    }}

                    // Motor Híbrido Pula-Catraca (Seleção de Empresa)
                    if(window.cgBypassInterval) clearInterval(window.cgBypassInterval);
                    window.cgBypassInterval = setInterval(() => {{
                        
                        // 1. Verificar Tela Inicial (Entrar com Gov.br) - BUSCA CASE-INSENSITIVE
                        let buttons = Array.from(document.querySelectorAll('button'));
                        let btnGovBr = buttons.find(b => b.innerText && b.innerText.toUpperCase().includes('GOV.BR'));
                        console.log('Busca por Botao GovBr:', btnGovBr ? 'ACHOU' : 'NAO ACHOU');
                        if (btnGovBr) {{ btnGovBr.click(); return; }}

                        // 2. Tela de Seleção do CNPJ após Login
                        let targetCnpj = '{_savedEmpresaCnpj}';
                        let rawCnpjText = targetCnpj.replace(/[^\d]/g, ''); // Apenas números para facilitar o match caso a mascara quebre

                        let labels = Array.from(document.querySelectorAll('label, div, span, p'));
                        for (let label of labels) {{
                            // Checamos se o texto visível desse nó possui o nosso CNPJ alvo
                            if (label.innerText && (label.innerText.includes(targetCnpj) || label.innerText.replace(/[^\d]/g, '').includes(rawCnpjText))) {{
                                
                                // Ache o Radio correspondente e clique na Label e no Radio!
                                let radio = label.parentElement.querySelector('input[type=""radio""]');
                                if (!radio) radio = label.querySelector('input[type=""radio""]');
                                
                                if (radio && !radio.checked) {{
                                    radio.click(); // Marca a bolinha
                                    
                                    // Depois de marcar a bolinha, Acha o botão ""Confirmar""
                                    setTimeout(() => {{
                                        let btns = Array.from(document.querySelectorAll('button'));
                                        let btnConfirmar = btns.find(b => b.innerText && b.innerText.toUpperCase().includes('CONFIRMAR'));
                                        if (btnConfirmar) {{
                                            btnConfirmar.click();
                                            clearInterval(window.cgBypassInterval); // Para o scanner após entrar!
                                        }}
                                    }}, 800);
                                    return; // Executou a injeção com sucesso no clico atual
                                }}
                            }}
                        }}
                    }}, 2000);
                }})();
             ";
             await webView.CoreWebView2.ExecuteScriptAsync(spyComprasGov);
        }

        if (url != null && url.Contains("minhaconta.licitardigital.com.br") && _savedRobotUser != "")
        {
            // Auto-Preenchimento dinâmico de qualquer form de login nativo no novo portal app.licitardigital.com.br
            string loginScript = $@"
                if(window.roboLoginInterval) clearInterval(window.roboLoginInterval);
                window.roboLoginInterval = setInterval(() => {{
                    // O React/Angular pode demorar a montar os inputs
                    let inputs = document.querySelectorAll('input');
                    let userField = null;
                    let passField = null;
                    // Varre os inputs para achar os campos principais e VISÍVEIS
                    inputs.forEach(input => {{
                        // Ignora inputs invisíveis ou desabilitados
                        if (input.disabled || input.offsetWidth === 0 || input.offsetHeight === 0) return;
                        
                        let t = input.type.toLowerCase();
                        let n = (input.name || '').toLowerCase();
                        let id = (input.id || '').toLowerCase();
                        let p = (input.placeholder || '').toLowerCase();
                        
                        if ((t === 'text' || t === 'email' || t === 'number') && userField === null) {{
                            if (n.includes('login') || n.includes('email') || n.includes('cpf') || n.includes('cnpj') || n.includes('user') || id.includes('login') || p.includes('cpf') || p.includes('cnpj') || p.includes('usu')) {{
                                userField = input;
                            }}
                        }}
                        
                        if (t === 'password' && passField === null) {{
                            passField = input;
                        }}
                    }});
                    
                    if (!userField && inputs.length >= 2) {{
                        let possibleUsers = Array.from(inputs).filter(i => i.type !== 'password' && i.type !== 'hidden' && i.type !== 'submit' && i.type !== 'button' && !i.disabled && i.offsetWidth > 0);
                        if (possibleUsers.length > 0) userField = possibleUsers[0];
                    }}

                    // Força o preenchimento burlando a máscara do React
                    const typeVal = (el, val) => {{
                        el.focus();
                        let nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, ""value"").set;
                        if (nativeInputValueSetter) {{ nativeInputValueSetter.call(el, val); }}
                        else {{ el.value = val; }}
                        el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                        el.dispatchEvent(new Event('change', {{ bubbles: true }}));
                    }};
                    
                    const clickSubmit = () => {{
                        let tries = 0;
                        let btnFn = setInterval(() => {{
                            tries++;
                            let btns = document.querySelectorAll('button, a.login100-form-btn, input[type=""submit""]');
                            for (let b of btns) {{
                                let txt = (b.innerText || b.textContent || b.value || '').toLowerCase().trim();
                                let cid = (b.id || '').toLowerCase();
                                let cls = (typeof b.className === 'string' ? b.className : '').toLowerCase();
                                if (txt.includes('entrar') || txt.includes('login') || txt.includes('avançar') || txt.includes('acessar') || b.type === 'submit' || cid.includes('login') || cls.includes('login100-form-btn')) {{
                                    if (!b.disabled) {{ b.click(); }}
                                }}
                            }}
                            if (tries >= 4) clearInterval(btnFn);
                        }}, 500);
                    }};

                    let acted = false;

                    // Avalia e digita Usuário se for a tela dele
                    if (userField && userField.value.replace(/\D/g, '') !== '{_savedRobotUser}'.replace(/\D/g, '') && userField.value !== '{_savedRobotUser}') {{
                        typeVal(userField, '{_savedRobotUser}');
                        clickSubmit();
                        acted = true;
                    }}

                    // Avalia e digita Senha se for a tela dela
                    if (passField && passField.value !== '{_savedRobotPass}') {{
                        typeVal(passField, '{_savedRobotPass}');
                        clickSubmit();
                        acted = true;
                    }}
                    
                    // Se bateu na página final logada fecha o loop
                    if (window.location.href.includes('app.licitardigital.com.br/painel')) {{
                        clearInterval(window.roboLoginInterval);
                    }}
                }}, 1000);
            ";
            await webView.CoreWebView2.ExecuteScriptAsync(loginScript);
        }

        if (url != null && url.Contains("licitardigital.com.br") && !url.Contains("minhaconta") && _savedRobotUser != "")
        {
            string switchScript = $@"
                if(window.roboCompanyInterval) clearInterval(window.roboCompanyInterval);
                window.roboCompanyInterval = setInterval(() => {{
                    
                    let targetName = '{_savedEmpresaRazao}';
                    let targetWord = targetName.split(' ')[0].toUpperCase(); 
                    let targetCnpj = '{_savedEmpresaCnpj}';
                    let rawCnpj = targetCnpj.replace(/[^\d]/g, '');

                    // Se não tiver menu principal, não está logado ainda
                    let hasHeader = document.querySelector('header, .MuiAppBar-root') != null;
                    if (!hasHeader) return; 

                    let allTexts = Array.from(document.querySelectorAll('span, p, h1, div, li')).filter(n => n.offsetWidth > 0 && n.innerText);
                    let correctNodes = allTexts.filter(n => {{
                        let up = n.innerText.toUpperCase();
                        let raw = up.replace(/[^\d]/g, '');
                        return n.children.length < 3 && (up.includes(targetWord) || (rawCnpj.length >= 14 && raw.includes(rawCnpj)));
                    }});

                    let visibleCorrectNodes = correctNodes.filter(n => n.offsetWidth > 0);
                    
                    if (visibleCorrectNodes.length === 0) {{
                        // Empresa Errada. Abre o menu principal dropdown!
                        let headerSpans = Array.from(document.querySelectorAll('header span, .MuiAppBar-root span, .MuiToolbar-root span')).filter(s => s.innerText && s.innerText.length > 8);
                        if (headerSpans.length > 0) {{
                            headerSpans[0].click(); 
                        }} else {{
                            // Fallback para clicar no CNPJ genérico no cabeçalho
                            let cnpjSpans = Array.from(document.querySelectorAll('span')).filter(s => s.innerText && s.innerText.includes('CNPJ'));
                            if (cnpjSpans.length > 0) cnpjSpans[0].click();
                        }}
                    }} else {{
                        // Empresa na tela! Pode ser um item do Dropdown aberto ou já ativada no Header.
                        let dropdownItems = visibleCorrectNodes.filter(n => n.tagName === 'LI' || n.tagName === 'P' || (typeof n.className === 'string' && n.className.includes('MenuItem')));
                        
                        if (dropdownItems.length > 0) {{
                            // Está no dropdown aberto, vamos clicar para efetivar a troca!
                            dropdownItems[dropdownItems.length - 1].click();
                        }} else {{
                            // Já está logada no cabeçalho. Vamos direto buscar o botão de PROPOSTAS!
                            let propostasBtn = Array.from(document.querySelectorAll('span, button, a, div, p, li')).find(node => node.innerText && node.offsetWidth > 0 && (node.innerText.trim().toUpperCase() === 'PROPOSTAS' || node.innerText.trim().toUpperCase() === 'SUAS PROPOSTAS' || node.innerText.trim().toUpperCase() === 'MINHAS PROPOSTAS'));
                            if (propostasBtn && !window._clickedPropostas) {{
                                window._clickedPropostas = true;
                                propostasBtn.click();
                                clearInterval(window.roboCompanyInterval); // Orquestra finalizada
                            }}
                        }}
                    }}
                }}, 2000);
            ";
            await webView.CoreWebView2.ExecuteScriptAsync(switchScript);
        }
    }

    private async void CoreWebView2_WebResourceResponseReceived(object? sender, CoreWebView2WebResourceResponseReceivedEventArgs e)
    {
        try
        {
            string reqUrl = e.Request?.Uri ?? string.Empty;
            CaptureRadarSessionHintsFromUrl(reqUrl);
            if (string.IsNullOrWhiteSpace(reqUrl))
            {
                return;
            }

            bool isParticipacoes = reqUrl.Contains("/comprasnet-fase-externa/v1/compras/participacoes", StringComparison.OrdinalIgnoreCase);
            bool isNotificacoes = reqUrl.Contains("/comprasnet-mensagem/v1/destinatarios/notificacoes", StringComparison.OrdinalIgnoreCase);
            bool isMensagensFeed = reqUrl.Contains("/comprasnet-mensagem/v1/mensagens?", StringComparison.OrdinalIgnoreCase);
            bool isUnreadCount = reqUrl.Contains("/comprasnet-mensagem/v1/mensagens/quantidade-nao-lidas", StringComparison.OrdinalIgnoreCase);
            bool isChat = reqUrl.Contains("/comprasnet-mensagem/v2/chat/", StringComparison.OrdinalIgnoreCase);
            bool isPcpApi = reqUrl.Contains("apipcp.portaldecompraspublicas.com.br/", StringComparison.OrdinalIgnoreCase);
            bool isPcpChat = isPcpApi && reqUrl.Contains("/chat", StringComparison.OrdinalIgnoreCase);
            bool isBllMessages = reqUrl.Contains("bllcompras.com/BatchListParticipant/ParticipantBatchMessage", StringComparison.OrdinalIgnoreCase) ||
                                 reqUrl.Contains("bllcompras.com/BatchList/GetBatchMessageList", StringComparison.OrdinalIgnoreCase) ||
                                 reqUrl.Contains("bllcompras.com/BatchList/GetBatchMessageView", StringComparison.OrdinalIgnoreCase) ||
                                 reqUrl.Contains("bllcompras.com/BatchList/GetProcessMessageView", StringComparison.OrdinalIgnoreCase) ||
                                 reqUrl.Contains("bllcompras.com/BatchList/GetMsgCountDetailedView", StringComparison.OrdinalIgnoreCase) ||
                                 reqUrl.Contains("bllcompras.com/BatchList/GetAllUnreadMessages", StringComparison.OrdinalIgnoreCase);
            bool isBllSignalr = reqUrl.Contains("bllcompras.com/signalr/", StringComparison.OrdinalIgnoreCase);
            bool isBllBatchList = reqUrl.Contains("bllcompras.com/BatchList?", StringComparison.OrdinalIgnoreCase);
            bool isCmgApi = reqUrl.Contains("/servico/procedimentolei14133/", StringComparison.OrdinalIgnoreCase);
            bool isCmgChat = isCmgApi && reqUrl.Contains("/chat/recuperarHistoricoChat", StringComparison.OrdinalIgnoreCase);

            if (!isParticipacoes && !isNotificacoes && !isMensagensFeed && !isUnreadCount && !isChat && !isPcpApi && !isBllMessages && !isBllSignalr && !isBllBatchList && !isCmgApi)
            {
                return;
            }

            var response = e.Response;
            if (response == null)
            {
                return;
            }

            if (response.StatusCode < 200 || response.StatusCode >= 300)
            {
                LogMonitor("NET RESP", $"Endpoint {ShortUrlForLog(reqUrl)} retornou HTTP {response.StatusCode}.");
                return;
            }

            Stream? contentStream = null;
            try
            {
                contentStream = await response.GetContentAsync();
            }
            catch (Exception exStream)
            {
                LogMonitor("NET RESP", $"Falha ao ler resposta de {ShortUrlForLog(reqUrl)}: {exStream.Message}");
                return;
            }

            if (contentStream == null)
            {
                return;
            }

            string body;
            using (contentStream)
            using (var reader = new StreamReader(contentStream))
            {
                body = await reader.ReadToEndAsync();
            }

            if (string.IsNullOrWhiteSpace(body))
            {
                return;
            }

            if (body.TrimStart().StartsWith("<"))
            {
                if (isBllBatchList)
                {
                    HandleAlternatePortalPayload("bll_batchlist_intercept", body, reqUrl, (int)response.StatusCode);
                }
                else if (isBllMessages)
                {
                    HandleAlternatePortalPayload("bll_messages_intercept", body, reqUrl, (int)response.StatusCode);
                }

                if (isParticipacoes)
                {
                    LogMonitor("ERRO API", $"Participacoes respondeu HTML no endpoint real: {ShortUrlForLog(reqUrl)}");
                    ShowLoadingOverlay(false);
                }

                return;
            }

            var fingerprint = BuildPayloadFingerprint(body);

            if (isParticipacoes)
            {
                if (ShouldSkipPayload(ref _lastParticipacoesFingerprint, ref _lastParticipacoesAt, fingerprint, 20))
                {
                    return;
                }

                var headerPageSize = TryParseIntHeader(response.Headers, "page-size");
                var headerPagesCount = TryParseIntHeader(response.Headers, "pages-count");
                LogMonitor("API", $"[RESP] Participacoes real capturada ({body.Length} bytes).");
                ProcessListaMestreParticipacoes(body);
                TryScheduleParticipacoesPaginationSweep(reqUrl, body, headerPageSize, headerPagesCount);
                return;
            }

            if (isNotificacoes)
            {
                if (ShouldSkipPayload(ref _lastNotificacoesFingerprint, ref _lastNotificacoesAt, fingerprint, 15))
                {
                    return;
                }

                LogMonitor("RADAR", $"[RESP] Notificacoes capturadas ({body.Length} bytes).");
                ProcessRadarMessagesPayload("global_notification_intercept", body, reqUrl, false);
                _ = TriggerChatSweepFromRadarAsync("notificacoes", false);
                return;
            }

            if (isMensagensFeed)
            {
                if (ShouldSkipPayload(ref _lastMensagensFeedFingerprint, ref _lastMensagensFeedAt, fingerprint, 12))
                {
                    return;
                }

                LogMonitor("RADAR", $"[RESP] Feed de mensagens capturado ({body.Length} bytes).");
                ProcessRadarMessagesPayload("mensagens_feed_intercept", body, reqUrl, false);
                return;
            }

            if (isUnreadCount)
            {
                if (ShouldSkipPayload(ref _lastUnreadCountFingerprint, ref _lastUnreadCountAt, fingerprint, 15))
                {
                    return;
                }

                var unreadCount = TryExtractUnreadCount(body);
                if (unreadCount.HasValue)
                {
                    LogMonitor("RADAR", $"[RESP] Mensagens nao lidas: {unreadCount.Value}");
                    if (unreadCount.Value > 0)
                    {
                        _ = TriggerChatSweepFromRadarAsync("nao-lidas", true);
                    }
                }
                return;
            }

            if (isPcpApi)
            {
                HandleAlternatePortalPayload(isPcpChat ? "pcp_chat_intercept" : "pcp_api_intercept", body, reqUrl, (int)response.StatusCode);
                return;
            }

            if (isBllMessages || isBllSignalr || isBllBatchList)
            {
                var bllType = isBllMessages ? "bll_messages_intercept" :
                              isBllBatchList ? "bll_batchlist_intercept" :
                              "bll_signalr_intercept";
                HandleAlternatePortalPayload(bllType, body, reqUrl, (int)response.StatusCode);
                return;
            }

            if (isCmgApi)
            {
                HandleAlternatePortalPayload(isCmgChat ? "cmg_chat_intercept" : "cmg_api_intercept", body, reqUrl, (int)response.StatusCode);
                return;
            }

            if (ShouldSkipPayload(ref _lastChatFingerprint, ref _lastChatAt, fingerprint, 10))
            {
                return;
            }

            ProcessRadarMessagesPayload("chat_intercept_gov", body, reqUrl, false);
        }
        catch (Exception ex)
        {
            LogMonitorError("RESP", ex, "Falha ao capturar resposta de API no WebView2.");
        }
    }

    private bool ShouldSkipPayload(ref string lastFingerprint, ref DateTime lastAt, string currentFingerprint, int windowSeconds)
    {
        lock (_responsePayloadLock)
        {
            var now = DateTime.UtcNow;
            if (string.Equals(lastFingerprint, currentFingerprint, StringComparison.Ordinal) &&
                (now - lastAt).TotalSeconds < windowSeconds)
            {
                return true;
            }

            lastFingerprint = currentFingerprint;
            lastAt = now;
            return false;
        }
    }

    private void HandleAlternatePortalPayload(string tipo, string body, string requestUrl, int statusCode)
    {
        if (string.IsNullOrWhiteSpace(body))
        {
            return;
        }

        var fingerprint = BuildPayloadFingerprint(body);
        var shouldSkip = tipo switch
        {
            "pcp_chat_intercept" => ShouldSkipPayload(ref _lastPcpChatFingerprint, ref _lastPcpChatAt, fingerprint, 10),
            "pcp_api_intercept" => ShouldSkipPayload(ref _lastPcpApiFingerprint, ref _lastPcpApiAt, fingerprint, 15),
            "bll_messages_intercept" => ShouldSkipPayload(ref _lastBllMessagesFingerprint, ref _lastBllMessagesAt, fingerprint, 10),
            "bll_signalr_intercept" => ShouldSkipPayload(ref _lastBllSignalrFingerprint, ref _lastBllSignalrAt, fingerprint, 8),
            "bll_dom_list_intercept" => ShouldSkipPayload(ref _lastBllDomListFingerprint, ref _lastBllDomListAt, fingerprint, 15),
            "bll_batchlist_intercept" => ShouldSkipPayload(ref _lastBllBatchListFingerprint, ref _lastBllBatchListAt, fingerprint, 20),
            "cmg_chat_intercept" => ShouldSkipPayload(ref _lastCmgChatFingerprint, ref _lastCmgChatAt, fingerprint, 10),
            "cmg_api_intercept" => ShouldSkipPayload(ref _lastCmgApiFingerprint, ref _lastCmgApiAt, fingerprint, 12),
            _ => false
        };

        if (shouldSkip)
        {
            return;
        }

        var preview = body.Substring(0, Math.Min(180, body.Length)).Replace(Environment.NewLine, " ");
        var portalLabel = tipo.StartsWith("pcp_", StringComparison.OrdinalIgnoreCase) ? "PCP" :
                          tipo.StartsWith("bll_", StringComparison.OrdinalIgnoreCase) ? "BLL" :
                          tipo.StartsWith("cmg_", StringComparison.OrdinalIgnoreCase) ? "CMG" :
                          "PORTAL";

        if (statusCode >= 400)
        {
            LogMonitor(portalLabel, $"{tipo} retornou HTTP {statusCode} em {ShortUrlForLog(requestUrl)}");
        }
        else
        {
            LogMonitor(portalLabel, $"{tipo} capturado ({body.Length} bytes) em {ShortUrlForLog(requestUrl)} | preview={preview}");
        }

        PersistPortalRawPayload(tipo, requestUrl, body);

        try
        {
            if (tipo.StartsWith("pcp_", StringComparison.OrdinalIgnoreCase))
            {
                _nonComprasMonitorOrchestrator.NotifyHeartbeat("PORTAL DE COMPRAS PUBLICAS", requestUrl);
                UpdatePortalSessionStatus("PORTAL DE COMPRAS PUBLICAS", "Coletando", "API do PCP detectada; enviando dados para o Radar.", requestUrl, Color.LimeGreen);
                ProcessPortalComprasPublicasPayload(tipo, body, requestUrl);
            }
            else if (tipo.StartsWith("bll_", StringComparison.OrdinalIgnoreCase))
            {
                _nonComprasMonitorOrchestrator.NotifyHeartbeat("BLL COMPRAS", requestUrl);
                UpdatePortalSessionStatus("BLL COMPRAS", "Coletando", "API/lista da BLL detectada; enviando dados para o Radar.", requestUrl, Color.LimeGreen);
                ProcessPortalBllPayload(tipo, body, requestUrl);
            }
            else if (tipo.StartsWith("cmg_", StringComparison.OrdinalIgnoreCase))
            {
                _nonComprasMonitorOrchestrator.NotifyHeartbeat("COMPRAS MG", requestUrl);
                UpdatePortalSessionStatus("COMPRAS MG", "Coletando", "Histórico do Compras MG detectado; enviando dados para o Radar.", requestUrl, Color.LimeGreen);
                ProcessPortalComprasMgPayload(tipo, body, requestUrl);
            }
        }
        catch (Exception ex)
        {
            if (tipo.StartsWith("pcp_", StringComparison.OrdinalIgnoreCase))
            {
                _nonComprasMonitorOrchestrator.NotifyError("PORTAL DE COMPRAS PUBLICAS", requestUrl, ex.Message);
            }
            else if (tipo.StartsWith("bll_", StringComparison.OrdinalIgnoreCase))
            {
                _nonComprasMonitorOrchestrator.NotifyError("BLL COMPRAS", requestUrl, ex.Message);
            }
            else if (tipo.StartsWith("cmg_", StringComparison.OrdinalIgnoreCase))
            {
                _nonComprasMonitorOrchestrator.NotifyError("COMPRAS MG", requestUrl, ex.Message);
            }

            LogMonitor(portalLabel, $"Falha na normalizacao de {tipo}: {ex.Message}");
        }
    }

    private void PersistPortalRawPayload(string tipo, string requestUrl, string body)
    {
        try
        {
            var baseDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "logs", "portalraw");
            Directory.CreateDirectory(baseDir);

            var safeType = Regex.Replace(tipo, @"[^a-zA-Z0-9_\-]+", "_");
            var ext = body.TrimStart().StartsWith("<", StringComparison.Ordinal) ? "html" :
                      (body.TrimStart().StartsWith("{", StringComparison.Ordinal) || body.TrimStart().StartsWith("[", StringComparison.Ordinal) ? "json" : "txt");
            var filePath = Path.Combine(baseDir, $"{safeType}_latest.{ext}");
            var payload = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {requestUrl}{Environment.NewLine}{body}";
            File.WriteAllText(filePath, payload);
        }
        catch (Exception ex)
        {
            LogMonitor("PORTAL RAW", $"Falha ao persistir dump {tipo}: {ex.Message}");
        }
    }

    private void ProcessPortalComprasPublicasPayload(string tipo, string body, string requestUrl)
    {
        var processIdMatch = Regex.Match(requestUrl, @"/processo/(?<id>\d+)", RegexOptions.IgnoreCase);
        if (!processIdMatch.Success)
        {
            return;
        }

        var processId = processIdMatch.Groups["id"].Value;
        if (string.IsNullOrWhiteSpace(processId))
        {
            return;
        }

        var parsed = JsonNode.Parse(body);
        var mensagens = parsed?["mensagens"] as JsonArray;
        var mensagensImportadas = new List<(string Item, string DataHora, string Remetente, string Texto)>();

        if (mensagens != null)
        {
            foreach (var node in mensagens)
            {
                if (node is not JsonObject obj)
                {
                    continue;
                }

                var texto = PickValue(obj, "texto", "mensagem", "descricao", "conteudo", "message");
                var dataHora = PickValue(obj, "dataHora", "data", "dataMensagem", "createdAt", "criadoEm");
                var remetente = PickValue(obj, "autor", "usuario", "remetente", "nome", "apelido");
                var item = PickValue(obj, "item", "lote", "numeroItem");

                if (string.IsNullOrWhiteSpace(texto))
                {
                    continue;
                }

                mensagensImportadas.Add((
                    string.IsNullOrWhiteSpace(item) ? "-" : item,
                    string.IsNullOrWhiteSpace(dataHora) ? DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss") : dataHora,
                    string.IsNullOrWhiteSpace(remetente) ? "Sistema PCP" : remetente,
                    texto));
            }
        }

        UpsertAlternatePortalCompra(
            auctionId: $"PCP-{processId}",
            identityKey: $"PCP|{processId}",
            comprador: "PCP",
            numeroCompra: processId,
            orgao: "PORTAL DE COMPRAS PUBLICAS",
            tipo: "Pregão",
            portal: "PCP",
            status: mensagensImportadas.Count > 0 ? "Atualizado" : "Monitorando",
            mensagens: mensagensImportadas);
    }

    private void ProcessPortalBllPayload(string tipo, string body, string requestUrl)
    {
        JsonObject? envelope = null;
        JsonObject? proposalContext = null;
        string payloadBody = body;
        string pageUrl = string.Empty;
        try
        {
            envelope = JsonNode.Parse(body) as JsonObject;
            proposalContext = envelope?["proposalContext"] as JsonObject;
            pageUrl = envelope?["pageUrl"]?.ToString() ?? string.Empty;
            var wrappedData = envelope?["data"]?.ToString();
            if (!string.IsNullOrWhiteSpace(wrappedData))
            {
                payloadBody = wrappedData;
            }
        }
        catch
        {
            envelope = null;
            proposalContext = null;
            payloadBody = body;
            pageUrl = string.Empty;
        }

        if (tipo.Equals("bll_dom_list_intercept", StringComparison.OrdinalIgnoreCase))
        {
            ProcessPortalBllDomListPayload(envelope?["rows"] != null ? body : payloadBody, requestUrl);
            return;
        }

        if (tipo.Equals("bll_batchlist_intercept", StringComparison.OrdinalIgnoreCase))
        {
            ProcessPortalBllBatchListHtml(payloadBody, requestUrl);
            return;
        }

        string html = string.Empty;
        JsonNode? parsed = null;
        try
        {
            parsed = JsonNode.Parse(payloadBody);
        }
        catch
        {
            parsed = null;
        }

        if (parsed is JsonObject obj)
        {
            html = obj["html"]?.ToString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(html)) html = obj["data"]?.ToString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(html)) html = obj["Data"]?["html"]?.ToString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(html)) html = obj["Batch"]?["Data"]?["html"]?.ToString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(html)) html = obj["Process"]?["Data"]?["html"]?.ToString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(html)) html = obj["Batch"]?["html"]?.ToString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(html)) html = obj["Process"]?["html"]?.ToString() ?? string.Empty;
        }
        else if (payloadBody.TrimStart().StartsWith("<", StringComparison.Ordinal))
        {
            html = payloadBody;
        }

        if (string.IsNullOrWhiteSpace(html))
        {
            var htmlInlineMatch = Regex.Match(
                payloadBody,
                @"""html""\s*:\s*""(?<html>(?:\\.|[^""])*)""",
                RegexOptions.IgnoreCase | RegexOptions.Singleline);
            if (htmlInlineMatch.Success)
            {
                html = htmlInlineMatch.Groups["html"].Value;
            }
        }

        html = DecodeBllEmbeddedHtml(html);

        if (string.IsNullOrWhiteSpace(html))
        {
            return;
        }

        var loteTitleMatch = Regex.Match(html, @"Mensagens\s*-\s*Lote\s*(?<lote>\d+)", RegexOptions.IgnoreCase);
        var loteCodigo = loteTitleMatch.Success ? loteTitleMatch.Groups["lote"].Value : "1";

        var idBatchMatch = Regex.Match(html, @"id=""idBatch""[^>]*value=""(?<id>[^""]+)""", RegexOptions.IgnoreCase);
        var idProcessMatch = Regex.Match(html, @"id=""idProcess""[^>]*value=""(?<id>[^""]+)""", RegexOptions.IgnoreCase);

        var batchId = idBatchMatch.Success ? idBatchMatch.Groups["id"].Value : BuildPayloadFingerprint(requestUrl).Substring(0, 10);
        var processId = idProcessMatch.Success ? idProcessMatch.Groups["id"].Value : "processo";
        var auctionId = $"BLL-{processId}-{batchId}";
        var identityKey = $"BLL|{processId}|{batchId}";
        var contextNumeroCompra = proposalContext?["numeroCompra"]?.ToString() ?? string.Empty;
        var contextComprador = proposalContext?["comprador"]?.ToString() ?? string.Empty;
        var contextTipo = proposalContext?["tipo"]?.ToString() ?? string.Empty;
        var contextOrgao = proposalContext?["orgao"]?.ToString() ?? string.Empty;
        var requestParam1 = NormalizeUrlParameterValue(ExtractUrlParameter(requestUrl, "param1"));
        if (!string.IsNullOrWhiteSpace(requestParam1) &&
            _bllParamContextCache.TryGetValue(requestParam1, out var cachedContext))
        {
            if (IsPlaceholderPortalValue(contextComprador, "comprador"))
            {
                contextComprador = cachedContext.Comprador;
            }
            if (IsPlaceholderPortalValue(contextNumeroCompra, "numero"))
            {
                contextNumeroCompra = cachedContext.NumeroCompra;
            }
            if (IsPlaceholderPortalValue(contextTipo, "tipo"))
            {
                contextTipo = cachedContext.Tipo;
            }
            if (IsPlaceholderPortalValue(contextOrgao, "orgao"))
            {
                contextOrgao = cachedContext.Orgao;
            }
        }

        var compraContexto = _radarCompras.FirstOrDefault(c =>
            string.Equals(c.Portal, "BLL", StringComparison.OrdinalIgnoreCase) &&
            (!string.IsNullOrWhiteSpace(contextNumeroCompra) &&
             string.Equals(c.NumeroCompra, contextNumeroCompra, StringComparison.OrdinalIgnoreCase)) &&
            (string.IsNullOrWhiteSpace(contextComprador) ||
             c.Comprador.Contains(contextComprador, StringComparison.OrdinalIgnoreCase) ||
             contextComprador.Contains(c.Comprador, StringComparison.OrdinalIgnoreCase)));

        compraContexto ??= ResolveBllManualCompraContext(pageUrl, requestUrl);

        if (compraContexto != null)
        {
            auctionId = compraContexto.AuctionId;
            identityKey = string.IsNullOrWhiteSpace(compraContexto.CompraIdentityKey) ? identityKey : compraContexto.CompraIdentityKey;
        }

        var numeroResolved = !IsPlaceholderPortalValue(contextNumeroCompra, "numero")
            ? contextNumeroCompra
            : (!IsPlaceholderPortalValue(compraContexto?.NumeroCompra ?? string.Empty, "numero")
                ? compraContexto!.NumeroCompra
                : (!string.IsNullOrWhiteSpace(processId) && !processId.Equals("processo", StringComparison.OrdinalIgnoreCase)
                    ? processId
                    : $"Lote {loteCodigo}"));
        var compradorResolved = !IsPlaceholderPortalValue(contextComprador, "comprador")
            ? contextComprador
            : (!IsPlaceholderPortalValue(compraContexto?.Comprador ?? string.Empty, "comprador")
                ? compraContexto!.Comprador
                : "BLL");
        var tipoResolved = !IsPlaceholderPortalValue(contextTipo, "tipo")
            ? contextTipo
            : (!IsPlaceholderPortalValue(compraContexto?.Tipo ?? string.Empty, "tipo")
                ? compraContexto!.Tipo
                : "Pregão");
        var orgaoResolved = !IsPlaceholderPortalValue(contextOrgao, "orgao")
            ? contextOrgao
            : (!IsPlaceholderPortalValue(compraContexto?.Orgao ?? string.Empty, "orgao")
                ? compraContexto!.Orgao
                : (string.IsNullOrWhiteSpace(compradorResolved) ? "BLL COMPRAS" : compradorResolved));

        var mensagens = new List<(string Item, string DataHora, string Remetente, string Texto)>();
        mensagens.AddRange(ParseBllHtmlMessages(html, "MsgBatch", $"Lote {loteCodigo}", true));
        mensagens.AddRange(ParseBllHtmlMessages(html, "MsgProcess", "-", false));

        if (mensagens.Count == 0 &&
            (requestUrl.Contains("GetBatchMessageView", StringComparison.OrdinalIgnoreCase) ||
             requestUrl.Contains("GetBatchMessageList", StringComparison.OrdinalIgnoreCase) ||
             requestUrl.Contains("GetProcessMessageView", StringComparison.OrdinalIgnoreCase)))
        {
            LogMonitor("BLL", $"Payload de mensagens recebido sem linhas normalizadas em {ShortUrlForLog(requestUrl)}");
        }
        else if (mensagens.Count > 0)
        {
            var logCompra = !string.IsNullOrWhiteSpace(compraContexto?.NumeroCompra)
                ? compraContexto.NumeroCompra
                : (contextNumeroCompra ?? string.Empty);
            var logComprador = !string.IsNullOrWhiteSpace(compraContexto?.Comprador)
                ? compraContexto.Comprador
                : (contextComprador ?? string.Empty);
            LogMonitor(
                "BLL",
                $"Mensagens BLL normalizadas: {mensagens.Count} | compra={logCompra} | comprador={logComprador} | origem={ShortUrlForLog(requestUrl)}");
        }

        UpsertAlternatePortalCompra(
            auctionId: auctionId,
            identityKey: identityKey,
            comprador: compradorResolved,
            numeroCompra: numeroResolved,
            orgao: orgaoResolved,
            tipo: tipoResolved,
            portal: "BLL",
            status: mensagens.Count > 0 ? "Atualizado" : "Monitorando",
            mensagens: mensagens);

        if (mensagens.Count > 0 && compraContexto?.IsManual == true && _portalManualMonitorAdvancePending.Add("BLL COMPRAS"))
        {
            if (!string.IsNullOrWhiteSpace(compraContexto.MonitorUrl))
            {
                RegisterManualPortalActivity("BLL COMPRAS", compraContexto.MonitorUrl);
            }
            else
            {
                RegisterManualPortalActivity("BLL COMPRAS", pageUrl);
            }

            _ = Task.Run(async () =>
            {
                try
                {
                    var queueSize = _portalManualMonitorQueues.TryGetValue("BLL COMPRAS", out var queue) ? queue.Count : 1;
                    var delay = ResolveManualAdvanceDelay("BLL COMPRAS", queueSize, hot: true);
                    await Task.Delay(delay);
                    await NavigateManualPortalEntryAsync("BLL COMPRAS", advanceFromCurrent: true, "historico real capturado no BLL");
                }
                finally
                {
                    _portalManualMonitorAdvancePending.Remove("BLL COMPRAS");
                }
            });
        }
    }

    private RadarCompra? ResolveBllManualCompraContext(string pageUrl, string requestUrl)
    {
        var candidates = _radarCompras
            .Where(c => c.IsManual && string.Equals(c.Portal, "BLL COMPRAS", StringComparison.OrdinalIgnoreCase) || c.IsManual && string.Equals(c.Portal, "BLL", StringComparison.OrdinalIgnoreCase))
            .ToList();
        if (candidates.Count == 0)
        {
            return null;
        }

        var normalizedPageUrl = NormalizeRadarMonitorUrl(pageUrl);
        var normalizedRequestUrl = NormalizeRadarMonitorUrl(requestUrl);
        if (!string.IsNullOrWhiteSpace(normalizedPageUrl))
        {
            var byPage = candidates.FirstOrDefault(c =>
                string.Equals(NormalizeRadarMonitorUrl(c.MonitorUrl), normalizedPageUrl, StringComparison.OrdinalIgnoreCase));
            if (byPage != null)
            {
                return byPage;
            }
        }

        if (!string.IsNullOrWhiteSpace(normalizedRequestUrl))
        {
            var byRequest = candidates.FirstOrDefault(c =>
                string.Equals(NormalizeRadarMonitorUrl(c.MonitorUrl), normalizedRequestUrl, StringComparison.OrdinalIgnoreCase));
            if (byRequest != null)
            {
                return byRequest;
            }
        }

        if (_portalManualMonitorCurrentUrls.TryGetValue("BLL COMPRAS", out var currentManualUrl) &&
            !string.IsNullOrWhiteSpace(currentManualUrl))
        {
            var byCurrent = candidates.FirstOrDefault(c =>
                PortalUrlsReferToSameManualTarget("BLL COMPRAS", c.MonitorUrl, currentManualUrl) ||
                UrlParameterMatches(c.MonitorUrl, currentManualUrl, "token") ||
                UrlParameterMatches(c.MonitorUrl, currentManualUrl, "param1"));
            if (byCurrent != null)
            {
                return byCurrent;
            }
        }

        var requestToken = ExtractUrlParameter(requestUrl, "token");
        if (!string.IsNullOrWhiteSpace(requestToken))
        {
            var byToken = candidates.FirstOrDefault(c =>
                string.Equals(ExtractUrlParameter(c.MonitorUrl, "token"), requestToken, StringComparison.Ordinal));
            if (byToken != null)
            {
                return byToken;
            }

            var byTokenNormalized = candidates.FirstOrDefault(c =>
                UrlParameterMatches(c.MonitorUrl, requestUrl, "token"));
            if (byTokenNormalized != null)
            {
                return byTokenNormalized;
            }
        }

        var requestParam1 = ExtractUrlParameter(requestUrl, "param1");
        if (!string.IsNullOrWhiteSpace(requestParam1))
        {
            var byParam1 = candidates.FirstOrDefault(c =>
                string.Equals(ExtractUrlParameter(c.MonitorUrl, "param1"), requestParam1, StringComparison.Ordinal));
            if (byParam1 != null)
            {
                return byParam1;
            }

            var byParam1Normalized = candidates.FirstOrDefault(c =>
                UrlParameterMatches(c.MonitorUrl, requestUrl, "param1") ||
                UrlParameterMatches(c.MonitorUrl, pageUrl, "param1"));
            if (byParam1Normalized != null)
            {
                return byParam1Normalized;
            }
        }

        return ResolveActiveManualCompraContext("BLL COMPRAS", normalizedPageUrl, normalizedRequestUrl);
    }

    private void ApplyBllProcessContextSnapshot(string pageUrl, string comprador, string numeroCompra, string tipoCompra, string orgao)
    {
        var normalizedPageUrl = NormalizeRadarMonitorUrl(pageUrl);
        var resolvedComprador = (comprador ?? string.Empty).Trim();
        var resolvedNumero = (numeroCompra ?? string.Empty).Trim();
        var resolvedTipo = (tipoCompra ?? string.Empty).Trim();
        var resolvedOrgao = (orgao ?? string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(resolvedComprador) && string.IsNullOrWhiteSpace(resolvedNumero))
        {
            return;
        }

        void ApplyOnUi()
        {
            var context = ResolveBllManualCompraContext(normalizedPageUrl, normalizedPageUrl);
            if (context == null)
            {
                return;
            }

            var changed = false;
            var nextComprador = MergePortalFieldValue(context.Comprador, resolvedComprador, "comprador", context.IsManual);
            var nextNumero = MergePortalFieldValue(context.NumeroCompra, resolvedNumero, "numero", context.IsManual);
            var nextTipo = MergePortalFieldValue(context.Tipo, resolvedTipo, "tipo", context.IsManual);
            var nextOrgao = MergePortalFieldValue(context.Orgao, string.IsNullOrWhiteSpace(resolvedOrgao) ? resolvedComprador : resolvedOrgao, "orgao", context.IsManual);

            if (!string.Equals(context.Comprador, nextComprador, StringComparison.Ordinal))
            {
                context.Comprador = nextComprador;
                changed = true;
            }
            if (!string.Equals(context.NumeroCompra, nextNumero, StringComparison.Ordinal))
            {
                context.NumeroCompra = nextNumero;
                changed = true;
            }
            if (!string.Equals(context.Tipo, nextTipo, StringComparison.Ordinal))
            {
                context.Tipo = nextTipo;
                changed = true;
            }
            if (!string.Equals(context.Orgao, nextOrgao, StringComparison.Ordinal))
            {
                context.Orgao = nextOrgao;
                changed = true;
            }

            var param1 = NormalizeUrlParameterValue(ExtractUrlParameter(pageUrl, "param1"));
            if (!string.IsNullOrWhiteSpace(param1))
            {
                _bllParamContextCache[param1] = (
                    Comprador: context.Comprador,
                    NumeroCompra: context.NumeroCompra,
                    Tipo: context.Tipo,
                    Orgao: context.Orgao);
            }

            if (!changed)
            {
                return;
            }

            UpsertRadarCompraGridRow(context);
            UpdateRadarCompraVisual(context);
            _ = PersistRadarComprasStateAsync(new[] { context.AuctionId });
            LogMonitor("BLL", $"Contexto da ProcessView aplicado: compra={context.NumeroCompra} | comprador={context.Comprador} | url={ShortUrlForLog(pageUrl)}");
        }

        if (InvokeRequired)
        {
            BeginInvoke((Action)ApplyOnUi);
            return;
        }

        ApplyOnUi();
    }

    private RadarCompra? ResolveActiveManualCompraContext(string portalName, params string[] urlHints)
    {
        var adapter = ResolvePortalAdapter(portalName);
        var key = adapter?.PortalName ?? portalName;
        if (!_portalManualMonitorQueues.TryGetValue(key, out var queue) || queue.Count == 0)
        {
            return null;
        }

        foreach (var hint in urlHints)
        {
            if (string.IsNullOrWhiteSpace(hint))
            {
                continue;
            }

            var byHint = queue.FirstOrDefault(compra =>
                PortalUrlsReferToSameManualTarget(key, compra.MonitorUrl, hint) ||
                UrlParameterMatches(compra.MonitorUrl, hint, "param1") ||
                UrlParameterMatches(compra.MonitorUrl, hint, "token"));
            if (byHint != null)
            {
                return byHint;
            }
        }

        if (_portalManualMonitorCurrentUrls.TryGetValue(key, out var currentUrl) &&
            !string.IsNullOrWhiteSpace(currentUrl))
        {
            var byCurrent = queue.FirstOrDefault(compra =>
                PortalUrlsReferToSameManualTarget(key, compra.MonitorUrl, currentUrl) ||
                UrlParameterMatches(compra.MonitorUrl, currentUrl, "param1") ||
                UrlParameterMatches(compra.MonitorUrl, currentUrl, "token"));
            if (byCurrent != null)
            {
                return byCurrent;
            }
        }

        if (_portalManualMonitorIndices.TryGetValue(key, out var currentIndex) &&
            currentIndex >= 0 &&
            currentIndex < queue.Count)
        {
            return queue[currentIndex];
        }

        return queue[0];
    }

    private static bool UrlParameterMatches(string leftUrl, string rightUrl, string parameterName)
    {
        var leftRaw = ExtractUrlParameter(leftUrl, parameterName);
        var rightRaw = ExtractUrlParameter(rightUrl, parameterName);
        if (string.IsNullOrWhiteSpace(leftRaw) || string.IsNullOrWhiteSpace(rightRaw))
        {
            return false;
        }

        if (string.Equals(leftRaw, rightRaw, StringComparison.Ordinal))
        {
            return true;
        }

        var leftNormalized = NormalizeUrlParameterValue(leftRaw);
        var rightNormalized = NormalizeUrlParameterValue(rightRaw);
        return !string.IsNullOrWhiteSpace(leftNormalized) &&
               string.Equals(leftNormalized, rightNormalized, StringComparison.Ordinal);
    }

    private static string NormalizeUrlParameterValue(string value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }

        var trimmed = value.Trim();
        try
        {
            trimmed = Uri.UnescapeDataString(trimmed);
        }
        catch
        {
        }

        // Alguns endpoints trazem '+' literal no base64 e outros convertem para espaço.
        return trimmed.Replace(' ', '+');
    }

    private static string ExtractUrlParameter(string url, string parameterName)
    {
        if (string.IsNullOrWhiteSpace(url) || string.IsNullOrWhiteSpace(parameterName))
        {
            return string.Empty;
        }

        try
        {
            var match = Regex.Match(url, $@"(?:\?|&){Regex.Escape(parameterName)}=(?<value>[^&]+)", RegexOptions.IgnoreCase);
            return match.Success ? match.Groups["value"].Value : string.Empty;
        }
        catch
        {
            return string.Empty;
        }
    }

    private void ProcessPortalComprasMgPayload(string tipo, string body, string requestUrl)
    {
        JsonObject? envelope = null;
        string payloadBody = body;
        string pageUrl = string.Empty;

        try
        {
            envelope = JsonNode.Parse(body) as JsonObject;
            pageUrl = envelope?["pageUrl"]?.ToString() ?? string.Empty;
            var wrappedData = envelope?["data"]?.ToString();
            if (!string.IsNullOrWhiteSpace(wrappedData))
            {
                payloadBody = wrappedData;
            }
        }
        catch
        {
            envelope = null;
            payloadBody = body;
            pageUrl = string.Empty;
        }

        var normalizedPageUrl = ResolveComprasMgPageUrl(pageUrl, requestUrl);
        var compraContexto = ResolveComprasMgCompraContext(normalizedPageUrl);

        if (tipo.Equals("cmg_api_intercept", StringComparison.OrdinalIgnoreCase))
        {
            if (!string.IsNullOrWhiteSpace(compraContexto?.AuctionId))
            {
                UpsertAlternatePortalCompra(
                    auctionId: compraContexto.AuctionId,
                    identityKey: string.IsNullOrWhiteSpace(compraContexto.CompraIdentityKey) ? compraContexto.AuctionId : compraContexto.CompraIdentityKey,
                    comprador: compraContexto.Comprador,
                    numeroCompra: compraContexto.NumeroCompra,
                    orgao: compraContexto.Orgao,
                    tipo: compraContexto.Tipo,
                    portal: "COMPRAS MG",
                    status: "Monitorando",
                    mensagens: new List<(string Item, string DataHora, string Remetente, string Texto)>());
            }
            return;
        }

        JsonNode? parsed = null;
        try
        {
            parsed = JsonNode.Parse(payloadBody);
        }
        catch
        {
            parsed = null;
        }

        var dados = parsed?["resultado"]?["dados"] as JsonArray;
        if (dados == null || dados.Count == 0)
        {
            LogMonitor("CMG", $"Histórico do Compras MG sem linhas normalizadas em {ShortUrlForLog(requestUrl)}");
            return;
        }

        var mensagens = new List<(string Item, string DataHora, string Remetente, string Texto)>();
        foreach (var node in dados)
        {
            if (node is not JsonObject obj)
            {
                continue;
            }

            var texto = obj["texto"]?.ToString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(texto))
            {
                continue;
            }

            var dataHora = obj["dataHoraEnvio"]?.ToString() ?? DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss");
            var remetente = obj["remetente"]?["descricao"]?.ToString() ??
                            obj["remetente"]?["id"]?.ToString() ??
                            "Sistema Compras MG";
            var lote = obj["numeroLote"]?.ToString() ?? "-";
            mensagens.Add((string.IsNullOrWhiteSpace(lote) || lote == "0" ? "-" : lote, dataHora, remetente, texto));
        }

        if (mensagens.Count == 0)
        {
            return;
        }

        var fallbackAuctionId = $"CMG-{BuildPayloadFingerprint(normalizedPageUrl + "|" + requestUrl).Substring(0, 12)}";
        var fallbackIdentity = $"CMG|{NormalizeMonitorUrl("COMPRAS MG", normalizedPageUrl)}";
        var numeroCompra = !string.IsNullOrWhiteSpace(compraContexto?.NumeroCompra)
            ? compraContexto.NumeroCompra
            : BuildComprasMgNumeroFromUrl(normalizedPageUrl);
        var comprador = !string.IsNullOrWhiteSpace(compraContexto?.Comprador)
            ? compraContexto.Comprador
            : "COMPRAS MG";

        LogMonitor(
            "CMG",
            $"Mensagens Compras MG normalizadas: {mensagens.Count} | compra={numeroCompra} | comprador={comprador} | origem={ShortUrlForLog(requestUrl)}");

        UpsertAlternatePortalCompra(
            auctionId: compraContexto?.AuctionId ?? fallbackAuctionId,
            identityKey: !string.IsNullOrWhiteSpace(compraContexto?.CompraIdentityKey) ? compraContexto.CompraIdentityKey : fallbackIdentity,
            comprador: comprador,
            numeroCompra: numeroCompra,
            orgao: !string.IsNullOrWhiteSpace(compraContexto?.Orgao) ? compraContexto.Orgao : comprador,
            tipo: !string.IsNullOrWhiteSpace(compraContexto?.Tipo) ? compraContexto.Tipo : "Pregão",
            portal: "COMPRAS MG",
            status: "Atualizado",
            mensagens: mensagens);
    }

    private string ResolveComprasMgPageUrl(string pageUrl, string requestUrl)
    {
        var normalizedPage = NormalizeRadarMonitorUrl(pageUrl);
        if (!string.IsNullOrWhiteSpace(normalizedPage))
        {
            return normalizedPage;
        }

        try
        {
            if (requestUrl.Contains("/servico/procedimentolei14133/", StringComparison.OrdinalIgnoreCase))
            {
                var current = _portalManualMonitorCurrentUrls.TryGetValue("COMPRAS MG", out var currentUrl)
                    ? currentUrl
                    : string.Empty;
                return NormalizeRadarMonitorUrl(current);
            }
        }
        catch
        {
        }

        return NormalizeRadarMonitorUrl(requestUrl);
    }

    private RadarCompra? ResolveComprasMgCompraContext(string pageUrl)
    {
        var normalized = NormalizeRadarMonitorUrl(pageUrl);
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return _radarCompras.FirstOrDefault(c =>
                c.IsManual &&
                string.Equals(c.Portal, "COMPRAS MG", StringComparison.OrdinalIgnoreCase));
        }

        return _radarCompras.FirstOrDefault(c =>
            c.IsManual &&
            string.Equals(c.Portal, "COMPRAS MG", StringComparison.OrdinalIgnoreCase) &&
            string.Equals(NormalizeRadarMonitorUrl(c.MonitorUrl), normalized, StringComparison.OrdinalIgnoreCase));
    }

    private static string BuildComprasMgNumeroFromUrl(string pageUrl)
    {
        if (string.IsNullOrWhiteSpace(pageUrl))
        {
            return "Lei 14.133";
        }

        var match = Regex.Match(
            pageUrl,
            @"/visualizar/(?<ano>\d{4})/(?<numero>\d+)/(?<orgao>\d+)",
            RegexOptions.IgnoreCase);
        if (match.Success)
        {
            return $"{match.Groups["numero"].Value}/{match.Groups["ano"].Value}";
        }

        return pageUrl.Split('/', StringSplitOptions.RemoveEmptyEntries).LastOrDefault() ?? "Lei 14.133";
    }

    private static string NormalizeRadarMonitorUrl(string url)
    {
        return (url ?? string.Empty).Trim().TrimEnd('/');
    }

    private void ProcessPortalBllDomListPayload(string body, string requestUrl)
    {
        if (string.IsNullOrWhiteSpace(requestUrl) ||
            requestUrl.IndexOf("/Proposal/ProposalSearch", StringComparison.OrdinalIgnoreCase) < 0)
        {
            LogMonitor("BLL", $"Lista ignorada fora da página de propostas: {ShortUrlForLog(requestUrl)}");
            return;
        }

        var parsed = JsonNode.Parse(body);
        var rows = parsed?["rows"] as JsonArray;
        if (rows == null || rows.Count == 0)
        {
            return;
        }

        CleanupBllProfileArtifacts();
        CleanupBllHomeNotificationArtifacts();
        var imported = 0;
        foreach (var node in rows)
        {
            if (node is not JsonObject obj)
            {
                continue;
            }

            var headers = (obj["headers"] as JsonArray)?.Select(v => NormalizeHtmlCellText(v?.ToString() ?? string.Empty)).ToList() ?? new List<string>();
            var cells = (obj["cells"] as JsonArray)?.Select(v => NormalizeHtmlCellText(v?.ToString() ?? string.Empty)).ToList() ?? new List<string>();
            if (cells.Count < 2)
            {
                continue;
            }

            var row = BuildBllRowMap(headers, cells);
            var comprador = PickBllRowValue(row, cells, "Promotor", "Comprador", "Órgão", "Orgao", "Entidade", "Município", "Municipio");
            var numeroCompra = PickBllRowValue(row, cells, "Processo", "Edital", "Nº Edital", "N° Edital", "Número", "Numero", "Compra");
            var tipo = NormalizeCompraTipo(PickBllRowValue(row, cells, "Modalidade", "Tipo"));
            var status = PickBllRowValue(row, cells, "Situação", "Situacao", "Status", "Etapa");
            var atualizadaEm = PickBllRowValue(row, cells, "Atualizada em", "Atualizado em", "Disputa", "Fim Propostas", "Início", "Inicio");
            var param1 = obj["param1"]?.ToString() ?? string.Empty;
            var param2 = obj["param2"]?.ToString() ?? string.Empty;
            var action = obj["action"]?.ToString() ?? string.Empty;
            var text = obj["text"]?.ToString() ?? string.Join(" ", cells);
            if (string.IsNullOrWhiteSpace(param1))
            {
                param1 = ExtractUrlParameter(action, "param1");
            }
            if (string.IsNullOrWhiteSpace(param2))
            {
                param2 = ExtractUrlParameter(action, "param2");
            }

            if (IsBllProfileChooserArtifact(headers, cells, text, requestUrl))
            {
                continue;
            }

            if (string.IsNullOrWhiteSpace(comprador))
            {
                comprador = cells.FirstOrDefault(c => !string.IsNullOrWhiteSpace(c)) ?? "BLL";
            }

            if (string.IsNullOrWhiteSpace(numeroCompra))
            {
                numeroCompra = ExtractBllCompraFromText(text);
            }

            if (string.IsNullOrWhiteSpace(numeroCompra))
            {
                numeroCompra = $"BLL-{BuildPayloadFingerprint(text).Substring(0, 8)}";
            }

            var normalizedParam1 = NormalizeUrlParameterValue(param1);
            if (!string.IsNullOrWhiteSpace(normalizedParam1))
            {
                _bllParamContextCache[normalizedParam1] = (
                    Comprador: comprador,
                    NumeroCompra: numeroCompra,
                    Tipo: string.IsNullOrWhiteSpace(tipo) ? "Pregão" : tipo,
                    Orgao: comprador);
            }

            var identitySeed = !string.IsNullOrWhiteSpace(param1) || !string.IsNullOrWhiteSpace(param2)
                ? $"{param1}|{param2}"
                : $"{comprador}|{numeroCompra}|{text}";
            var stableHash = BuildPayloadFingerprint(identitySeed).Split(':').Last();
            var auctionId = $"BLL-{stableHash.Substring(0, 14)}";
            var identityKey = $"BLL|{stableHash}";

            UpsertAlternatePortalCompra(
                auctionId: auctionId,
                identityKey: identityKey,
                comprador: comprador,
                numeroCompra: numeroCompra,
                orgao: comprador,
                tipo: string.IsNullOrWhiteSpace(tipo) ? "Pregão" : tipo,
                portal: "BLL",
                status: string.IsNullOrWhiteSpace(status) ? "Monitorando" : status,
                mensagens: new List<(string Item, string DataHora, string Remetente, string Texto)>());

            var compra = _radarCompras.FirstOrDefault(c => c.AuctionId == auctionId);
            if (compra != null && !string.IsNullOrWhiteSpace(atualizadaEm))
            {
                compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, atualizadaEm);
                UpsertRadarCompraGridRow(compra);
            }

            imported++;
        }

        if (imported > 0)
        {
            LogMonitor("BLL", $"Lista DOM importada: {imported} processo(s) em {ShortUrlForLog(requestUrl)}");
        }
    }

    private bool IsBllProfileChooserArtifact(List<string> headers, List<string> cells, string text, string requestUrl)
    {
        var fullText = string.Join(" | ", new[]
        {
            requestUrl ?? string.Empty,
            string.Join(" | ", headers ?? new List<string>()),
            string.Join(" | ", cells ?? new List<string>()),
            text ?? string.Empty
        }).Trim();

        if (string.IsNullOrWhiteSpace(fullText))
        {
            return false;
        }

        if (fullText.Contains("ProfileChooser", StringComparison.OrdinalIgnoreCase) ||
            fullText.Contains("Escolha de perfil", StringComparison.OrdinalIgnoreCase) ||
            fullText.Contains("Nome do Perfil", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        if (Regex.IsMatch(fullText, @"\bREPRESENTANTE\s+LEGAL\b", RegexOptions.IgnoreCase) ||
            Regex.IsMatch(fullText, @"\bOPERADOR\b", RegexOptions.IgnoreCase))
        {
            return true;
        }

        return false;
    }

    private void CleanupBllDatabaseNoise(string cnpj)
    {
        try
        {
            var cnpjNormalizado = new string((cnpj ?? string.Empty).Where(char.IsDigit).ToArray());
            var invalidIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (var compra in _radarCompras)
            {
                if (!string.Equals(compra.Portal, "BLL", StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                if ((compra.AuctionId ?? string.Empty).StartsWith("BLL-", StringComparison.OrdinalIgnoreCase))
                {
                    invalidIds.Add(compra.AuctionId);
                }
            }

            using var conn = new SqliteConnection($"Data Source={_dbPath}");
            conn.Open();
            using (var query = conn.CreateCommand())
            {
                query.CommandText = @"
                    SELECT auction_id
                    FROM tbl_compras_gov
                    WHERE UPPER(COALESCE(portal, '')) = 'BLL'
                      AND auction_id LIKE 'BLL-%'
                      AND ($cnpj = '' OR cnpj_vinculado = $cnpj);";
                query.Parameters.AddWithValue("$cnpj", cnpjNormalizado);
                using var reader = query.ExecuteReader();
                while (reader.Read())
                {
                    invalidIds.Add(reader.GetString(0));
                }
            }

            if (invalidIds.Count == 0)
            {
                return;
            }

            _radarCompras.RemoveAll(c => invalidIds.Contains(c.AuctionId));
            for (int i = gridRadarCompras.Rows.Count - 1; i >= 0; i--)
            {
                var row = gridRadarCompras.Rows[i];
                var id = row.Cells["colRadCompId"].Value?.ToString() ?? string.Empty;
                if (invalidIds.Contains(id))
                {
                    gridRadarCompras.Rows.RemoveAt(i);
                }
            }

            foreach (var id in invalidIds)
            {
                using (var cmdCompra = conn.CreateCommand())
                {
                    cmdCompra.CommandText = "DELETE FROM tbl_compras_gov WHERE auction_id = $id;";
                    cmdCompra.Parameters.AddWithValue("$id", id);
                    cmdCompra.ExecuteNonQuery();
                }

                using (var cmdMsg = conn.CreateCommand())
                {
                    cmdMsg.CommandText = "DELETE FROM tbl_mensagens_gov WHERE auction_id = $id;";
                    cmdMsg.Parameters.AddWithValue("$id", id);
                    cmdMsg.ExecuteNonQuery();
                }
            }

            LogMonitor("BLL", $"Limpeza de ruído BLL aplicada: {invalidIds.Count} registro(s) removido(s).");
        }
        catch (Exception ex)
        {
            LogMonitor("BLL", $"Falha na limpeza de ruído BLL: {ex.Message}");
        }
    }

    private void CleanupBllProfileArtifacts()
    {
        try
        {
            var invalidIds = _radarCompras
                .Where(c =>
                    string.Equals(c.Portal, "BLL", StringComparison.OrdinalIgnoreCase) &&
                    !string.IsNullOrWhiteSpace(c.Comprador) &&
                    (c.Comprador.Contains("REPRESENTANTE LEGAL", StringComparison.OrdinalIgnoreCase) ||
                     c.Comprador.Contains("OPERADOR ", StringComparison.OrdinalIgnoreCase)) &&
                    !string.IsNullOrWhiteSpace(c.NumeroCompra) &&
                    c.NumeroCompra.StartsWith("BLL-", StringComparison.OrdinalIgnoreCase))
                .Select(c => c.AuctionId)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            if (invalidIds.Count == 0)
            {
                return;
            }

            _radarCompras.RemoveAll(c => invalidIds.Contains(c.AuctionId, StringComparer.OrdinalIgnoreCase));

            for (int i = gridRadarCompras.Rows.Count - 1; i >= 0; i--)
            {
                var row = gridRadarCompras.Rows[i];
                var id = row.Cells["colRadCompId"].Value?.ToString() ?? string.Empty;
                if (invalidIds.Contains(id, StringComparer.OrdinalIgnoreCase))
                {
                    gridRadarCompras.Rows.RemoveAt(i);
                }
            }

            using var conn = new SqliteConnection($"Data Source={_dbPath}");
            conn.Open();
            foreach (var id in invalidIds)
            {
                using (var cmdCompra = conn.CreateCommand())
                {
                    cmdCompra.CommandText = "DELETE FROM tbl_compras_gov WHERE auction_id = $id;";
                    cmdCompra.Parameters.AddWithValue("$id", id);
                    cmdCompra.ExecuteNonQuery();
                }

                using (var cmdMsg = conn.CreateCommand())
                {
                    cmdMsg.CommandText = "DELETE FROM tbl_mensagens_gov WHERE auction_id = $id;";
                    cmdMsg.Parameters.AddWithValue("$id", id);
                    cmdMsg.ExecuteNonQuery();
                }
            }

            LogMonitor("BLL", $"Artefatos de perfil removidos do radar: {invalidIds.Count}");
        }
        catch (Exception ex)
        {
            LogMonitor("BLL", $"Falha limpando artefatos de perfil: {ex.Message}");
        }
    }

    private void CleanupBllHomeNotificationArtifacts()
    {
        try
        {
            static bool LooksLikeHomeNotificationArtifact(RadarCompra compra)
            {
                if (!string.Equals(compra.Portal, "BLL", StringComparison.OrdinalIgnoreCase))
                {
                    return false;
                }

                var comprador = (compra.Comprador ?? string.Empty).Trim();
                var numeroCompra = (compra.NumeroCompra ?? string.Empty).Trim();
                if (string.IsNullOrWhiteSpace(comprador) || string.IsNullOrWhiteSpace(numeroCompra))
                {
                    return false;
                }

                return comprador.Equals(numeroCompra, StringComparison.OrdinalIgnoreCase) ||
                       comprador.StartsWith(numeroCompra + " - ", StringComparison.OrdinalIgnoreCase);
            }

            var invalidIds = _radarCompras
                .Where(LooksLikeHomeNotificationArtifact)
                .Select(c => c.AuctionId)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            if (invalidIds.Count == 0)
            {
                return;
            }

            _radarCompras.RemoveAll(c => invalidIds.Contains(c.AuctionId, StringComparer.OrdinalIgnoreCase));

            for (int i = gridRadarCompras.Rows.Count - 1; i >= 0; i--)
            {
                var row = gridRadarCompras.Rows[i];
                var id = row.Cells["colRadCompId"].Value?.ToString() ?? string.Empty;
                if (invalidIds.Contains(id, StringComparer.OrdinalIgnoreCase))
                {
                    gridRadarCompras.Rows.RemoveAt(i);
                }
            }

            using var conn = new SqliteConnection($"Data Source={_dbPath}");
            conn.Open();
            foreach (var id in invalidIds)
            {
                using (var cmdCompra = conn.CreateCommand())
                {
                    cmdCompra.CommandText = "DELETE FROM tbl_compras_gov WHERE auction_id = $id;";
                    cmdCompra.Parameters.AddWithValue("$id", id);
                    cmdCompra.ExecuteNonQuery();
                }

                using (var cmdMsg = conn.CreateCommand())
                {
                    cmdMsg.CommandText = "DELETE FROM tbl_mensagens_gov WHERE auction_id = $id;";
                    cmdMsg.Parameters.AddWithValue("$id", id);
                    cmdMsg.ExecuteNonQuery();
                }
            }

            LogMonitor("BLL", $"Artefatos da página inicial removidos do radar: {invalidIds.Count}");
        }
        catch (Exception ex)
        {
            LogMonitor("BLL", $"Falha limpando artefatos da página inicial: {ex.Message}");
        }
    }

    private void ProcessPortalBllBatchListHtml(string html, string requestUrl)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return;
        }

        var tableMatch = Regex.Match(
            html,
            @"<table[^>]*(?:id=""tableProposalData""|class=""[^""]*table-data[^""]*"")[^>]*>(?<table>.*?)</table>",
            RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (!tableMatch.Success)
        {
            return;
        }

        var table = tableMatch.Groups["table"].Value;
        var headers = Regex.Matches(table, @"<th[^>]*>(?<cell>.*?)</th>", RegexOptions.IgnoreCase | RegexOptions.Singleline)
            .Cast<Match>()
            .Select(m => NormalizeHtmlCellText(m.Groups["cell"].Value))
            .ToList();

        var rows = new JsonArray();
        foreach (Match rowMatch in Regex.Matches(table, @"<tr[^>]*>(?<row>.*?)</tr>", RegexOptions.IgnoreCase | RegexOptions.Singleline))
        {
            var rowHtml = rowMatch.Groups["row"].Value;
            var cells = Regex.Matches(rowHtml, @"<td[^>]*>(?<cell>.*?)</td>", RegexOptions.IgnoreCase | RegexOptions.Singleline)
                .Cast<Match>()
                .Select(m => NormalizeHtmlCellText(m.Groups["cell"].Value))
                .Where(v => !string.IsNullOrWhiteSpace(v))
                .ToArray();

            if (cells.Length < 2)
            {
                continue;
            }

            var action = Regex.Match(rowHtml, @"onclick=""(?<action>[^""]+)""", RegexOptions.IgnoreCase | RegexOptions.Singleline).Groups["action"].Value;
            var obj = new JsonObject
            {
                ["headers"] = new JsonArray(headers.Select(h => JsonValue.Create(h)).ToArray()),
                ["cells"] = new JsonArray(cells.Select(c => JsonValue.Create(c)).ToArray()),
                ["action"] = System.Net.WebUtility.HtmlDecode(action),
                ["text"] = string.Join(" ", cells)
            };
            rows.Add(obj);
        }

        if (rows.Count == 0)
        {
            return;
        }

        var payload = new JsonObject
        {
            ["rows"] = rows
        }.ToJsonString();
        ProcessPortalBllDomListPayload(payload, requestUrl);
    }

    private static Dictionary<string, string> BuildBllRowMap(IReadOnlyList<string> headers, IReadOnlyList<string> cells)
    {
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < headers.Count && i < cells.Count; i++)
        {
            var header = headers[i];
            if (string.IsNullOrWhiteSpace(header))
            {
                continue;
            }

            map[header] = cells[i];
        }

        return map;
    }

    private static string PickBllRowValue(Dictionary<string, string> row, IReadOnlyList<string> cells, params string[] names)
    {
        foreach (var name in names)
        {
            if (row.TryGetValue(name, out var value) && !string.IsNullOrWhiteSpace(value))
            {
                return value.Trim();
            }
        }

        return string.Empty;
    }

    private static string ExtractBllCompraFromText(string text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return string.Empty;
        }

        var match = Regex.Match(text, @"(?<numero>\d{1,6})\s*/\s*(?<ano>20\d{2})");
        return match.Success ? $"{match.Groups["numero"].Value}/{match.Groups["ano"].Value}" : string.Empty;
    }

    private List<(string Item, string DataHora, string Remetente, string Texto)> ParseBllHtmlMessages(string html, string tbodyId, string defaultItem, bool hasAuthor)
    {
        var result = new List<(string Item, string DataHora, string Remetente, string Texto)>();
        html = DecodeBllEmbeddedHtml(html);
        var tbodyMatch = Regex.Match(
            html,
            $@"<tbody[^>]*\bid\s*=\s*[""']?{Regex.Escape(tbodyId)}[""']?[^>]*>(?<content>.*?)</tbody>",
            RegexOptions.IgnoreCase | RegexOptions.Singleline);

        if (!tbodyMatch.Success)
        {
            var sectionTitle = tbodyId.Equals("MsgBatch", StringComparison.OrdinalIgnoreCase)
                ? "MENSAGENS DO LOTE"
                : "MENSAGENS DO PROCESSO";
            var sectionMatch = Regex.Match(
                html,
                $@"{Regex.Escape(sectionTitle)}.*?<table[^>]*class\s*=\s*[""'][^""']*table-hover[^""']*[""'][^>]*>.*?<tbody[^>]*>(?<content>.*?)</tbody>",
                RegexOptions.IgnoreCase | RegexOptions.Singleline);
            if (!sectionMatch.Success)
            {
                return result;
            }

            tbodyMatch = sectionMatch;
        }

        var tbodyContent = tbodyMatch.Groups["content"].Value;
        foreach (Match rowMatch in Regex.Matches(tbodyContent, @"<tr[^>]*>(?<row>.*?)</tr>", RegexOptions.IgnoreCase | RegexOptions.Singleline))
        {
            var rowHtml = rowMatch.Groups["row"].Value;
            var cells = Regex.Matches(rowHtml, @"<td[^>]*>(?<cell>.*?)</td>", RegexOptions.IgnoreCase | RegexOptions.Singleline)
                .Cast<Match>()
                .Select(m => NormalizeHtmlCellText(m.Groups["cell"].Value))
                .Where(v => !string.IsNullOrWhiteSpace(v))
                .ToList();

            if (cells.Count < 2)
            {
                continue;
            }

            var dataHora = cells[0];
            var remetente = hasAuthor ? (cells.Count >= 3 ? cells[1] : "Sistema BLL") : "Sistema BLL";
            var texto = hasAuthor ? string.Join(" ", cells.Skip(2)) : string.Join(" ", cells.Skip(1));

            if (string.IsNullOrWhiteSpace(texto))
            {
                continue;
            }

            result.Add((defaultItem, dataHora, remetente, texto));
        }

        return result;
    }

    private static string NormalizeHtmlCellText(string html)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return string.Empty;
        }

        var withoutTags = Regex.Replace(html, "<.*?>", " ", RegexOptions.Singleline);
        var decoded = System.Net.WebUtility.HtmlDecode(withoutTags) ?? string.Empty;
        decoded = decoded.Replace("\r", " ").Replace("\n", " ").Replace("\t", " ");
        return Regex.Replace(decoded, @"\s{2,}", " ").Trim();
    }

    private static string DecodeBllEmbeddedHtml(string html)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return string.Empty;
        }

        var decoded = html;
        if (decoded.Contains("\\u003c", StringComparison.OrdinalIgnoreCase) ||
            decoded.Contains("\\u003e", StringComparison.OrdinalIgnoreCase) ||
            decoded.Contains("\\u0026", StringComparison.OrdinalIgnoreCase) ||
            decoded.Contains("\\\"", StringComparison.Ordinal))
        {
            decoded = decoded
                .Replace("\\u003c", "<", StringComparison.OrdinalIgnoreCase)
                .Replace("\\u003e", ">", StringComparison.OrdinalIgnoreCase)
                .Replace("\\u0027", "'", StringComparison.OrdinalIgnoreCase)
                .Replace("\\u0026", "&", StringComparison.OrdinalIgnoreCase)
                .Replace("\\\"", "\"", StringComparison.Ordinal);

            try
            {
                decoded = Regex.Unescape(decoded);
            }
            catch
            {
                // Mantém o texto como veio se alguma sequência não puder ser desempacotada.
            }
        }

        return decoded;
    }

    private static string MergePortalFieldValue(string existing, string incoming, string fieldName, bool isManual)
    {
        var current = (existing ?? string.Empty).Trim();
        var next = (incoming ?? string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(next))
        {
            return current;
        }

        if (string.IsNullOrWhiteSpace(current))
        {
            return next;
        }

        if (string.Equals(current, next, StringComparison.OrdinalIgnoreCase))
        {
            return current;
        }

        if (IsPlaceholderPortalValue(current, fieldName) || (isManual && IsPlaceholderPortalValue(current, fieldName)))
        {
            return next;
        }

        return current;
    }

    private static bool IsPlaceholderPortalValue(string value, string fieldName)
    {
        var normalized = (value ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return true;
        }

        if (fieldName.Equals("numero", StringComparison.OrdinalIgnoreCase))
        {
            return normalized.StartsWith("Manual ", StringComparison.OrdinalIgnoreCase) ||
                   normalized.StartsWith("Lote ", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("-", StringComparison.OrdinalIgnoreCase);
        }

        if (fieldName.Equals("comprador", StringComparison.OrdinalIgnoreCase))
        {
            return normalized.StartsWith("LINK MANUAL", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("BLL", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("PCP", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("COMPRAS MG", StringComparison.OrdinalIgnoreCase);
        }

        if (fieldName.Equals("orgao", StringComparison.OrdinalIgnoreCase))
        {
            return normalized.Equals("Carregando...", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("BLL COMPRAS", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("PORTAL DE COMPRAS PUBLICAS", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("Lei 14.133", StringComparison.OrdinalIgnoreCase);
        }

        if (fieldName.Equals("tipo", StringComparison.OrdinalIgnoreCase))
        {
            return normalized.Equals("Pregão", StringComparison.OrdinalIgnoreCase) ||
                   normalized.Equals("Dispensa", StringComparison.OrdinalIgnoreCase);
        }

        return false;
    }

    private void UpsertAlternatePortalCompra(
        string auctionId,
        string identityKey,
        string comprador,
        string numeroCompra,
        string orgao,
        string tipo,
        string portal,
        string status,
        List<(string Item, string DataHora, string Remetente, string Texto)> mensagens)
    {
        if (string.IsNullOrWhiteSpace(auctionId))
        {
            return;
        }

        Invoke(new Action(() =>
        {
            var compra = _radarCompras.FirstOrDefault(c =>
                string.Equals(c.AuctionId, auctionId, StringComparison.Ordinal) ||
                (!string.IsNullOrWhiteSpace(identityKey) && string.Equals(c.CompraIdentityKey, identityKey, StringComparison.Ordinal)));

            if (compra == null)
            {
                compra = new RadarCompra
                {
                    AuctionId = auctionId,
                    CompraIdentityKey = identityKey,
                    Comprador = comprador,
                    NumeroCompra = numeroCompra,
                    Orgao = orgao,
                    Tipo = tipo,
                    Portal = portal,
                    Status = status
                };
                _radarCompras.Add(compra);
            }
            else
            {
                compra.Comprador = MergePortalFieldValue(compra.Comprador, comprador, "comprador", compra.IsManual);
                compra.NumeroCompra = MergePortalFieldValue(compra.NumeroCompra, numeroCompra, "numero", compra.IsManual);
                compra.Orgao = MergePortalFieldValue(compra.Orgao, orgao, "orgao", compra.IsManual);
                compra.Tipo = MergePortalFieldValue(compra.Tipo, tipo, "tipo", compra.IsManual);
                compra.Portal = portal;
                compra.Status = status;
                if (string.IsNullOrWhiteSpace(compra.CompraIdentityKey))
                {
                    compra.CompraIdentityKey = identityKey;
                }
            }

            var persistMsgs = new List<RadarMensagemPersistRecord>();
            var comprasAtualizadas = new HashSet<string>(StringComparer.Ordinal);
            foreach (var mensagem in mensagens)
            {
                var dedupKey = BuildRadarMessageDedupKey(string.Empty, compra.AuctionId, compra.CompraIdentityKey, mensagem.Item, mensagem.DataHora, mensagem.Remetente, mensagem.Texto);
                var duplicate = FindRadarMessageDuplicate(compra.Mensagens, dedupKey, mensagem.Item, mensagem.Texto, mensagem.DataHora, mensagem.Remetente);
                var novaMensagem = new RadarMensagem
                {
                    Item = ResolveMensagemItem(mensagem.Item, mensagem.Texto),
                    DataHora = mensagem.DataHora,
                    Remetente = mensagem.Remetente,
                    Texto = mensagem.Texto,
                    MessageKey = dedupKey,
                    CitouEmpresa = ContainsCompanyMention(mensagem.Texto)
                };

                if (duplicate != null)
                {
                    MergeRadarMessage(duplicate, novaMensagem);
                    compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, mensagem.DataHora);
                    continue;
                }

                compra.Mensagens.Add(novaMensagem);
                compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, mensagem.DataHora);
                persistMsgs.Add(new RadarMensagemPersistRecord(compra, novaMensagem, ResolveCurrentCnpjForPersistence(compra)));
                comprasAtualizadas.Add(compra.AuctionId);

                if (novaMensagem.CitouEmpresa)
                {
                    compra.Status = "Alerta";
                }
                else if (!string.Equals(compra.Status, "Alerta", StringComparison.Ordinal))
                {
                    compra.Status = status;
                }
            }

            UpsertRadarCompraGridRow(compra);
            UpdateRadarCompraVisual(compra);
            if (mensagens.Count > 0)
            {
                BringCompraToTop(compra);
            }
            EnsureRadarSelectionForVisibleRows();
            if (_compraSelecionada != null)
            {
                AtualizarGridMensagensDetail();
            }

            if (persistMsgs.Count > 0)
            {
                _ = PersistRadarMensagensBatchAsync(persistMsgs);
            }
            if (comprasAtualizadas.Count > 0)
            {
                _ = PersistRadarComprasStateAsync(comprasAtualizadas);
            }
        }));
    }

    private static string BuildPayloadFingerprint(string payload)
    {
        var sample = payload.Length <= 4096
            ? payload
            : payload.Substring(0, 2048) + payload.Substring(payload.Length - 2048, 2048);

        var bytes = Encoding.UTF8.GetBytes(sample);
        var hash = SHA256.HashData(bytes);
        return $"{payload.Length}:{Convert.ToHexString(hash)}";
    }

    private static int? TryExtractUnreadCount(string body)
    {
        if (string.IsNullOrWhiteSpace(body))
        {
            return null;
        }

        var trimmed = body.Trim();
        if (int.TryParse(trimmed, out var asPlainInt))
        {
            return asPlainInt;
        }

        try
        {
            var node = JsonNode.Parse(trimmed);
            if (node == null)
            {
                return null;
            }

            if (node is JsonValue valueNode && int.TryParse(valueNode.ToString(), out var asValue))
            {
                return asValue;
            }

            if (node is JsonObject obj)
            {
                var raw =
                    obj["quantidadeNaoLidas"]?.ToString() ??
                    obj["quantidadeNaoLida"]?.ToString() ??
                    obj["quantidade"]?.ToString() ??
                    obj["total"]?.ToString() ??
                    obj["count"]?.ToString();

                if (int.TryParse(raw, out var asObject))
                {
                    return asObject;
                }
            }
        }
        catch
        {
            // Ignora payloads inesperados.
        }

        return null;
    }

    private async Task TriggerChatSweepFromRadarAsync(string reason, bool force, string? specificAuctionId = null)
    {
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => _ = TriggerChatSweepFromRadarAsync(reason, force, specificAuctionId)));
            return;
        }

        if (webView.CoreWebView2 == null || !_hasJumpedToModernComprasProvider)
        {
            return;
        }

        List<string> targetAuctionIds;
        int totalAuctionIds;
        var now = DateTime.UtcNow;

        lock (_chatSweepStateLock)
        {
            if (_chatSweepRunning)
            {
                return;
            }

            if (!force && (now - _lastChatSweepAt).TotalSeconds < 20)
            {
                return;
            }

            _chatSweepRunning = true;
            _lastChatSweepAt = now;
        }

        try
        {
            if (!string.IsNullOrWhiteSpace(specificAuctionId))
            {
                targetAuctionIds = new List<string> { specificAuctionId.Trim() };
                totalAuctionIds = 1;
            }
            else
            {
                var allAuctionIds = _radarCompras
                    .Select(compra => compra.AuctionId)
                    .Where(id => !string.IsNullOrWhiteSpace(id))
                    .Distinct(StringComparer.Ordinal)
                    .ToList();

                totalAuctionIds = allAuctionIds.Count;
                if (totalAuctionIds == 0)
                {
                    return;
                }

                const int batchSize = 1;
                if (_chatSweepCursor >= totalAuctionIds)
                {
                    _chatSweepCursor = 0;
                }

                targetAuctionIds = new List<string>();
                for (var i = 0; i < Math.Min(batchSize, totalAuctionIds); i++)
                {
                    var idx = (_chatSweepCursor + i) % totalAuctionIds;
                    targetAuctionIds.Add(allAuctionIds[idx]);
                }

                _chatSweepCursor = (_chatSweepCursor + targetAuctionIds.Count) % totalAuctionIds;

                if (!_historicoBootstrapExecutado)
                {
                    LogMonitor("RADAR", $"Bootstrap inicial de historico em modo suave: {targetAuctionIds.Count}/{totalAuctionIds} compra(s) por ciclo.");
                }
            }

            var idsJson = JsonSerializer.Serialize(targetAuctionIds);
            var captchaHintJson = JsonSerializer.Serialize(_cnetCaptchaHint ?? string.Empty);
            var participanteHintJson = JsonSerializer.Serialize(_cnetParticipanteHint ?? string.Empty);
            var bearerTokenJson = JsonSerializer.Serialize(_cnetBearerToken ?? string.Empty);
            var bootstrapMode = string.IsNullOrWhiteSpace(specificAuctionId) && !_historicoBootstrapExecutado;
            var maxPagesPerAuction = !string.IsNullOrWhiteSpace(specificAuctionId) ? 8 : (bootstrapMode ? 1 : 2);
            var maxItemPagesPerAuction = !string.IsNullOrWhiteSpace(specificAuctionId) ? 6 : (bootstrapMode ? 1 : 1);
            var maxItemsToProbe = !string.IsNullOrWhiteSpace(specificAuctionId) ? 6 : (bootstrapMode ? 2 : 2);
            var forceItemProbe = !string.IsNullOrWhiteSpace(specificAuctionId);
            var maxPagesJson = JsonSerializer.Serialize(maxPagesPerAuction);
            var maxItemPagesJson = JsonSerializer.Serialize(maxItemPagesPerAuction);
            var maxItemsJson = JsonSerializer.Serialize(maxItemsToProbe);
            var forceItemProbeJson = JsonSerializer.Serialize(forceItemProbe);
            var script = $@"
                (async function() {{
                    const ids = {idsJson};
                    const captchaHint = {captchaHintJson};
                    const participanteHint = {participanteHintJson};
                    const bearerToken = {bearerTokenJson};
                    const maxPagesPerAuction = {maxPagesJson};
                    const maxItemPagesPerAuction = {maxItemPagesJson};
                    const maxItemsToProbe = {maxItemsJson};
                    const forceItemProbe = {forceItemProbeJson};
                    const resultados = [];
                    const parseArray = (txt) => {{
                        try {{
                            const parsed = JSON.parse(txt);
                            if (Array.isArray(parsed)) return parsed;
                            if (Array.isArray(parsed?.content)) return parsed.content;
                            if (Array.isArray(parsed?.data)) return parsed.data;
                            if (Array.isArray(parsed?.items)) return parsed.items;
                            if (Array.isArray(parsed?.mensagens)) return parsed.mensagens;
                            if (Array.isArray(parsed?.notificacoes)) return parsed.notificacoes;
                            if (Array.isArray(parsed?.resultado?.content)) return parsed.resultado.content;
                            if (Array.isArray(parsed?.resultado?.data)) return parsed.resultado.data;
                            if (Array.isArray(parsed?.resultado?.mensagens)) return parsed.resultado.mensagens;
                        }} catch (_e) {{
                        }}
                        return [];
                    }};

                    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

                    const extractItems = (arr) => {{
                        const set = new Set();
                        for (const obj of arr) {{
                            if (!obj || typeof obj !== 'object') continue;
                            const raw =
                                obj.item ??
                                obj.numeroItem ??
                                obj.itemCompra ??
                                obj.itemLicitacao ??
                                obj?.compra?.item ??
                                obj?.compra?.numeroItem ??
                                obj?.mensagem?.item ??
                                obj?.mensagem?.numeroItem;
                            if (raw === undefined || raw === null) continue;
                            const digits = String(raw).replace(/\D+/g, '');
                            if (digits) set.add(digits);
                        }}
                        return Array.from(set).slice(0, maxItemsToProbe);
                    }};

                    for (const auctionId of ids) {{
                        try {{
                            const captchaValor = window._radarState?.lastCaptcha || captchaHint || '';
                            // Importante: sem identificadorParticipante para não filtrar apenas mensagens direcionadas.
                            const participante = '';
                            const captcha = captchaValor
                                ? '&captcha=' + encodeURIComponent(captchaValor)
                                : '';
                            const headers = {{
                                'Accept': 'application/json'
                            }};
                            if (bearerToken) {{
                                headers['Authorization'] = 'Bearer ' + bearerToken;
                            }}
                            const processCapturedItems = new Set();
                            let captured = 0;
                            let pages = 0;
                            let status = 200;
                            let fallbackTriggered = false;
                            let rateLimited = false;

                            for (let page = 0; page < maxPagesPerAuction; page++) {{
                                const pollUrl = `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-mensagem/v2/chat/${{encodeURIComponent(auctionId)}}?size=100&page=${{page}}&legadoAsp=false${{participante}}${{captcha}}`;
                                const response = await fetch(pollUrl, {{ credentials: 'include', headers }});
                                const text = await response.text();
                                status = response.status;
                                const arr = parseArray(text);
                                const count = Array.isArray(arr) ? arr.length : 0;
                                captured += count;
                                pages++;
                                if (window.chrome && window.chrome.webview) {{
                                    window.chrome.webview.postMessage(JSON.stringify({{
                                        type: 'chat_intercept_gov',
                                        url: pollUrl,
                                        data: text,
                                        status: response.status,
                                        isHeartbeat: page > 0,
                                        source: 'chat_sweep'
                                    }}));
                                }}

                                for (const itemNo of extractItems(arr)) {{
                                    processCapturedItems.add(itemNo);
                                }}

                                if (response.status === 429) {{
                                    rateLimited = true;
                                    break;
                                }}

                                if (response.status >= 400 || count === 0) {{
                                    break;
                                }}
                                await sleep(420);
                            }}

                            if (!rateLimited && (status >= 400 || captured === 0 || forceItemProbe)) {{
                                fallbackTriggered = true;
                                const itemList = processCapturedItems.size > 0
                                    ? Array.from(processCapturedItems)
                                    : Array.from({{ length: maxItemsToProbe }}, (_v, i) => String(i + 1));

                                for (const itemNo of itemList) {{
                                    for (let page = 0; page < maxItemPagesPerAuction; page++) {{
                                        const fallbackUrl = `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-mensagem/v2/chat/${{encodeURIComponent(auctionId)}}/itens/${{encodeURIComponent(itemNo)}}?size=80&page=${{page}}&incluirMensagensCompra=true${{participante}}${{captcha}}`;
                                        const response = await fetch(fallbackUrl, {{ credentials: 'include', headers }});
                                        const text = await response.text();
                                        status = response.status;
                                        const arr = parseArray(text);
                                        const count = Array.isArray(arr) ? arr.length : 0;
                                        captured += count;
                                        pages++;
                                        if (window.chrome && window.chrome.webview) {{
                                            window.chrome.webview.postMessage(JSON.stringify({{
                                                type: 'chat_intercept_gov',
                                                url: fallbackUrl,
                                                data: text,
                                                status: response.status,
                                                isHeartbeat: page > 0,
                                                source: 'chat_item_sweep'
                                            }}));
                                        }}

                                        if (response.status === 429) {{
                                            rateLimited = true;
                                            break;
                                        }}

                                        if (response.status >= 400 || count === 0) {{
                                            break;
                                        }}
                                        await sleep(520);
                                    }}

                                    if (rateLimited) {{
                                        break;
                                    }}
                                }}
                            }}

                            resultados.push({{
                                auctionId,
                                status,
                                captured,
                                pages,
                                fallbackTriggered,
                                rateLimited,
                                hasCaptcha: !!captchaValor,
                                hasParticipanteHint: !!(window._radarState?.lastParticipante || participanteHint || ''),
                                hasBearer: !!bearerToken
                            }});
                        }} catch (error) {{
                            resultados.push({{ auctionId, status: 0, error: String(error) }});
                        }}
                        await sleep(950);
                    }}
                    return JSON.stringify(resultados);
                }})()
            ";

            var sweepResultRaw = await webView.CoreWebView2.ExecuteScriptAsync(script);
            var sweepResult = DecodeExecuteScriptResult(sweepResultRaw);
            var firstItem = targetAuctionIds.FirstOrDefault() ?? "(nenhum)";
            var hasCaptchaHint = !string.IsNullOrWhiteSpace(_cnetCaptchaHint) ? "ok" : "vazio";
            var participanteHint = string.IsNullOrWhiteSpace(_cnetParticipanteHint) ? "vazio" : _cnetParticipanteHint;
            var bearerHint = !string.IsNullOrWhiteSpace(_cnetBearerToken) ? "ok" : "vazio";
            LogMonitor("RADAR", $"Varredura de chat ({reason}) executada | lote={targetAuctionIds.Count}/{totalAuctionIds} | primeiro={firstItem} | captchaHint={hasCaptchaHint} | participanteHint={participanteHint} | bearerHint={bearerHint} | retorno={ShortUrlForLog(sweepResult)}");

            if (!_historicoBootstrapExecutado && string.IsNullOrWhiteSpace(specificAuctionId))
            {
                _historicoBootstrapExecutado = true;
                LogMonitor("RADAR", "Bootstrap inicial concluido. Entrando no modo sniper (1 compra por vez).");
            }

            if (bootstrapMode)
            {
                _ = TriggerMensagensFeedSweepAsync($"bootstrap-{reason}", true, 60);
            }

            if (ShouldFallbackToMensagensFeed(sweepResult))
            {
                _ = TriggerMensagensFeedSweepAsync($"fallback-{reason}", force, bootstrapMode ? 60 : null);
            }
        }
        catch (Exception ex)
        {
            LogMonitor("ERRO MSG", $"Falha na varredura ativa de chat ({reason}): {ex.Message}");
        }
        finally
        {
            lock (_chatSweepStateLock)
            {
                _chatSweepRunning = false;
            }
        }
    }

    private static bool ShouldFallbackToMensagensFeed(string sweepResult)
    {
        if (string.IsNullOrWhiteSpace(sweepResult))
        {
            return true;
        }

        try
        {
            var node = JsonNode.Parse(sweepResult);
            if (node is not JsonArray arr || arr.Count == 0)
            {
                return true;
            }

            var hasPayload = false;
            foreach (var it in arr)
            {
                if (it is not JsonObject obj)
                {
                    continue;
                }

                var captured = 0;
                _ = int.TryParse(obj["captured"]?.ToString(), out captured);
                if (captured > 0)
                {
                    hasPayload = true;
                    break;
                }

                var size = 0;
                _ = int.TryParse(obj["size"]?.ToString(), out size);
                if (size > 2)
                {
                    hasPayload = true;
                    break;
                }
            }

            return !hasPayload;
        }
        catch
        {
            return true;
        }
    }

    private async Task TriggerMensagensFeedSweepAsync(string reason, bool force, int? maxBatchesOverride = null)
    {
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => _ = TriggerMensagensFeedSweepAsync(reason, force, maxBatchesOverride)));
            return;
        }

        if (webView.CoreWebView2 == null || !_hasJumpedToModernComprasProvider)
        {
            return;
        }

        var now = DateTime.UtcNow;
        if (!force && (now - _lastMensagensFeedSweepAt).TotalSeconds < 45)
        {
            return;
        }
        _lastMensagensFeedSweepAt = now;

        try
        {
            var bearerTokenJson = JsonSerializer.Serialize(_cnetBearerToken ?? string.Empty);
            var maxBatches = maxBatchesOverride ?? (force ? 12 : 3);
            var script = $@"
                (async function() {{
                    const bearerToken = {bearerTokenJson};
                    const headers = {{ 'Accept': 'application/json' }};
                    if (bearerToken) {{
                        headers['Authorization'] = 'Bearer ' + bearerToken;
                    }}

                    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
                    const batches = [];
                    let dataHoraCursor = '';
                    const maxBatches = {maxBatches};

                    for (let i = 0; i < maxBatches; i++) {{
                        let url = 'https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-mensagem/v1/mensagens?size=40&page=0';
                        if (dataHoraCursor) {{
                            url += '&dataHoraMenorQue=' + encodeURIComponent(dataHoraCursor);
                        }}

                        let response;
                        let text = '';
                        try {{
                            response = await fetch(url, {{ credentials: 'include', headers }});
                            text = await response.text();
                        }} catch (err) {{
                            batches.push({{ status: 0, size: 0, count: 0, oldest: '', url, error: String(err) }});
                            break;
                        }}

                        let count = 0;
                        let oldest = '';
                        try {{
                            const parsed = JSON.parse(text);
                            const arr = Array.isArray(parsed)
                                ? parsed
                                : (parsed?.content || parsed?.data || parsed?.items || parsed?.resultado?.content || parsed?.resultado?.data || []);
                            if (Array.isArray(arr)) {{
                                count = arr.length;
                                if (count > 0) {{
                                    const last = arr[arr.length - 1] || {{}};
                                    oldest = String(last?.dataHora || last?.dataMensagem || last?.data || last?.notificacao?.dataHora || '');
                                }}
                            }}
                        }} catch (_parseErr) {{
                        }}

                        if (window.chrome && window.chrome.webview) {{
                            window.chrome.webview.postMessage(JSON.stringify({{
                                type: 'mensagens_feed_intercept',
                                url: url,
                                data: text,
                                status: response.status,
                                source: 'mensagens_feed',
                                isHeartbeat: i > 0
                            }}));
                        }}

                        batches.push({{ status: response.status, size: text ? text.length : 0, count, oldest, url }});

                        if (response.status >= 400 || count === 0 || !oldest) {{
                            break;
                        }}

                        dataHoraCursor = oldest;
                        await sleep(160);
                    }}

                    return JSON.stringify(batches);
                }})()
            ";

            var raw = await webView.CoreWebView2.ExecuteScriptAsync(script);
            var decoded = DecodeExecuteScriptResult(raw);
            LogMonitor("RADAR", $"Sweep mensagens-feed ({reason}) executado | retorno={ShortUrlForLog(decoded)}");
        }
        catch (Exception ex)
        {
            LogMonitor("ERRO MSG", $"Falha no sweep mensagens-feed ({reason}): {ex.Message}");
        }
    }

    private static string ShortUrlForLog(string url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return "(url vazia)";
        }

        return url.Length <= 180 ? url : url.Substring(0, 180) + "...";
    }

    private static Dictionary<string, string> ParseUrlQuery(string url)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return result;
        }

        var query = uri.Query;
        if (string.IsNullOrWhiteSpace(query))
        {
            return result;
        }

        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var idx = pair.IndexOf('=');
            if (idx <= 0)
            {
                continue;
            }

            var key = Uri.UnescapeDataString(pair.Substring(0, idx));
            var value = Uri.UnescapeDataString(pair.Substring(idx + 1));
            if (!string.IsNullOrWhiteSpace(key))
            {
                result[key] = value;
            }
        }

        return result;
    }

    private static int ParseQueryInt(Dictionary<string, string> query, string key, int fallback)
    {
        if (query.TryGetValue(key, out var raw) && int.TryParse(raw, out var parsed))
        {
            return parsed;
        }

        return fallback;
    }

    private void CaptureRadarSessionHintsFromUrl(string url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return;
        }

        var query = ParseUrlQuery(url);
        var changed = false;

        if (query.TryGetValue("captcha", out var captcha) && !string.IsNullOrWhiteSpace(captcha))
        {
            if (!string.Equals(_cnetCaptchaHint, captcha, StringComparison.Ordinal))
            {
                _cnetCaptchaHint = captcha;
                changed = true;
            }
        }

        if (query.TryGetValue("identificadorParticipante", out var participante) && !string.IsNullOrWhiteSpace(participante))
        {
            if (!string.Equals(_cnetParticipanteHint, participante, StringComparison.Ordinal))
            {
                _cnetParticipanteHint = participante;
                changed = true;
            }
        }

        if (changed)
        {
            LogMonitor("SNIFFER", $"Hints de sessao atualizados | captcha={(!string.IsNullOrWhiteSpace(_cnetCaptchaHint) ? "ok" : "vazio")} | participante={(!string.IsNullOrWhiteSpace(_cnetParticipanteHint) ? _cnetParticipanteHint : "vazio")}");
        }
    }

    private static int CountParticipacoesInPayload(string json)
    {
        try
        {
            var parsed = JsonNode.Parse(json);
            var arr = ExtractParticipacoesArray(parsed);
            return arr?.Count ?? 0;
        }
        catch
        {
            return 0;
        }
    }

    private static int? TryParseIntHeader(CoreWebView2HttpResponseHeaders headers, string name)
    {
        foreach (var header in headers)
        {
            if (string.Equals(header.Key, name, StringComparison.OrdinalIgnoreCase) &&
                int.TryParse(header.Value, out var value))
            {
                return value;
            }
        }

        return null;
    }

    private static string DecodeExecuteScriptResult(string rawResult)
    {
        if (string.IsNullOrWhiteSpace(rawResult))
        {
            return string.Empty;
        }

        try
        {
            var decoded = JsonSerializer.Deserialize<string>(rawResult);
            if (!string.IsNullOrWhiteSpace(decoded))
            {
                return decoded;
            }
        }
        catch
        {
            // O WebView2 em alguns cenários retorna objeto/array JSON cru.
        }

        return rawResult;
    }

    private bool TryBeginParticipacoesPaginationSweep()
    {
        lock (_participacoesPaginationLock)
        {
            var now = DateTime.Now;
            if (_participacoesPaginationRunning)
            {
                return false;
            }

            if ((now - _lastParticipacoesPaginationAt).TotalSeconds < 90)
            {
                return false;
            }

            _participacoesPaginationRunning = true;
            _lastParticipacoesPaginationAt = now;
            return true;
        }
    }

    private void EndParticipacoesPaginationSweep()
    {
        lock (_participacoesPaginationLock)
        {
            _participacoesPaginationRunning = false;
        }
    }

    private void TryScheduleParticipacoesPaginationSweep(string seedUrl, string seedBody, int? headerPageSize, int? headerPagesCount)
    {
        try
        {
            if (webView.CoreWebView2 == null)
            {
                return;
            }

            var query = ParseUrlQuery(seedUrl);
            var page = ParseQueryInt(query, "pagina", 0);
            var pageSize = Math.Max(1, headerPageSize ?? ParseQueryInt(query, "tamanhoPagina", 10));
            var pagesCount = Math.Max(1, headerPagesCount ?? 1);
            var filtro = query.TryGetValue("filtro", out var f) ? f : string.Empty;
            var count = CountParticipacoesInPayload(seedBody);

            if (page != 0 || count < pageSize)
            {
                return;
            }

            if (!TryBeginParticipacoesPaginationSweep())
            {
                return;
            }

            var sweepSteps = Math.Min(Math.Max(pagesCount - 1, 1), 24);
            LogMonitor("LISTA MESTRE", $"Paginacao detectada no endpoint de participacoes (pagina=0, tamanho={pageSize}, filtro={filtro}, itens={count}, paginas={pagesCount}). Buscando paginas adicionais via UI...");
            _ = SweepParticipacoesPagesViaUiAsync(sweepSteps);
        }
        catch (Exception ex)
        {
            LogMonitor("LISTA MESTRE", $"Falha ao agendar varredura de paginas: {ex.Message}");
        }
    }

    private async Task SweepParticipacoesPagesViaUiAsync(int maxSteps)
    {
        try
        {
            if (webView.CoreWebView2 == null)
            {
                return;
            }

            var safeMaxSteps = Math.Max(1, maxSteps);

            string script = $@"
                (async function() {{
                    const maxSteps = {safeMaxSteps};
                    const result = {{ clicked: 0, returnedFirst: false, notes: [] }};
                    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

                    const isDisabled = (el) => {{
                        if (!el) return true;
                        if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return true;
                        const cls = el.className || '';
                        return String(cls).includes('p-disabled') || String(cls).includes('disabled');
                    }};

                    const findButton = (mode) => {{
                        const candidates = mode === 'next'
                            ? [
                                'button.p-paginator-next',
                                '.p-paginator-next',
                                'button[aria-label*=""Próxima""]',
                                'button[aria-label*=""Proxima""]',
                                'button[aria-label*=""Next""]'
                              ]
                            : [
                                'button.p-paginator-first',
                                '.p-paginator-first',
                                'button[aria-label*=""Primeira""]',
                                'button[aria-label*=""First""]'
                              ];

                        for (const selector of candidates) {{
                            const el = document.querySelector(selector);
                            if (el) return el.closest('button') || el;
                        }}

                        const textFallback = Array.from(document.querySelectorAll('button, a')).find((el) => {{
                            const txt = (el.textContent || '').trim().toLowerCase();
                            if (mode === 'next') {{
                                return (txt === '>' || txt === '›' || txt === '»' || txt.includes('próx') || txt.includes('proxim') || txt.includes('next'));
                            }}
                            return (txt === '<<' || txt === '«' || txt.includes('primeir') || txt.includes('first'));
                        }});
                        return textFallback || null;
                    }};

                    for (let attempt = 0; attempt < 20; attempt++) {{
                        const nextBtn = findButton('next');
                        if (nextBtn) break;
                        await sleep(180);
                    }}

                    for (let i = 0; i < maxSteps; i++) {{
                        const nextBtn = findButton('next');
                        if (!nextBtn) {{
                            result.notes.push('next_not_found_' + i);
                            break;
                        }}
                        if (isDisabled(nextBtn)) {{
                            result.notes.push('next_disabled_' + i);
                            break;
                        }}

                        nextBtn.click();
                        result.clicked++;
                        await sleep(1300);
                    }}

                    const firstBtn = findButton('first');
                    if (firstBtn && !isDisabled(firstBtn) && result.clicked > 0) {{
                        firstBtn.click();
                        result.returnedFirst = true;
                    }}

                    return JSON.stringify(result);
                }})()
            ";

            var rawResult = await webView.CoreWebView2.ExecuteScriptAsync(script);
            var decodedResult = DecodeExecuteScriptResult(rawResult);
            LogMonitor("LISTA MESTRE", $"Varredura de paginacao via UI concluida: {ShortUrlForLog(decodedResult)}");
        }
        catch (Exception ex)
        {
            LogMonitor("LISTA MESTRE", $"Erro na varredura de paginacao: {ex.Message}");
        }
        finally
        {
            EndParticipacoesPaginationSweep();
        }
    }

    private void CoreWebView2_WebResourceRequested(object sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        string reqUrl = e.Request.Uri;
        CaptureRadarSessionHintsFromUrl(reqUrl);

        if (reqUrl.Contains("bllcompras.com/Home/Login", StringComparison.OrdinalIgnoreCase))
        {
            var query = ParseUrlQuery(reqUrl);
            query.TryGetValue("email", out var email);
            query.TryGetValue("password", out var passwordEncoded);
            query.TryGetValue("token", out var token);
            query.TryGetValue("RememberMe", out var rememberMe);

            string maskedEmail = string.IsNullOrWhiteSpace(email)
                ? "(vazio)"
                : email.Length <= 4
                    ? new string('*', email.Length)
                    : $"{email.Substring(0, Math.Min(3, email.Length))}***{email.Substring(Math.Max(0, email.Length - 8))}";

            string passwordInfo = string.IsNullOrWhiteSpace(passwordEncoded)
                ? "password=(ausente)"
                : $"password.len={passwordEncoded.Length}, password.prefix={passwordEncoded.Substring(0, Math.Min(6, passwordEncoded.Length))}";

            string tokenInfo = string.IsNullOrWhiteSpace(token)
                ? "token=(ausente)"
                : $"token.len={token.Length}, token.prefix={token.Substring(0, Math.Min(12, token.Length))}";

            LogMonitor("BLL LOGIN", $"Request detectado | email={maskedEmail} | {passwordInfo} | {tokenInfo} | remember={rememberMe}");
        }
        
        // Loga TODAS as chamadas de API do portal Angular para descobrir os endpoints reais
        if (reqUrl.Contains("serpro.gov.br") || reqUrl.Contains("comprasnet.gov.br")) {
            bool isStaticFile = reqUrl.EndsWith(".js") || reqUrl.EndsWith(".css") || 
                                reqUrl.EndsWith(".png") || reqUrl.EndsWith(".ico") || 
                                reqUrl.EndsWith(".woff") || reqUrl.EndsWith(".woff2") || 
                                reqUrl.EndsWith(".svg") || reqUrl.EndsWith(".map") ||
                                reqUrl.Contains("/assets/") || reqUrl.Contains("/static/");
            if (!isStaticFile) {
                LogMonitor("NET", $"{reqUrl}");
            }
        }

        foreach (var header in e.Request.Headers)
        {
            if (header.Key.Equals("Authorization", StringComparison.OrdinalIgnoreCase))
            {
                string token = header.Value.Replace("Bearer ", "").Trim();
                LogMonitor("SNIFFER", $"Header Authorization detectado! Final: {token.Substring(Math.Max(0, token.Length - 5))}");

                if (token != _cnetBearerToken && !string.IsNullOrEmpty(token) && header.Value.Contains("Bearer"))
                {
                    _cnetBearerToken = token;
                    LogMonitor("SNIFFER", "✅ TOKEN JWT CAPTURADO COM SUCESSO!");
                    // Não sincronizamos por HttpClient aqui: endpoints do Compras.gov dependem de sessão/cookies/captcha
                    // e fora do WebView costumam retornar HTML. O Radar é alimentado pelos interceptadores (fetch/XHR)
                    // e pelo Radar Global (notificações).
                }
            }
        }
    }

    private async Task SincronizarRadarViaApiAsync(string token)
    {
        try {
            LogMonitor("API", "Disparando chamada direta ao endpoint de participações...");
            using (var client = new HttpClient())
            {
                client.DefaultRequestHeaders.Add("Authorization", $"Bearer {token}");
                client.DefaultRequestHeaders.Add("Accept", "application/json");
                client.DefaultRequestHeaders.Add("Origin", "https://cnetmobile.estaleiro.serpro.gov.br");
                client.DefaultRequestHeaders.Add("Referer", "https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras");

                // Endpoint correto para a lista de participações do fornecedor logado
                string url = "https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/comprasnet-consultas/v1/fornecedor/compras/participacoes";
                
                var response = await client.GetAsync(url);
                LogMonitor("API", $"Status HTTP participações: {(int)response.StatusCode} {response.StatusCode}");
                
                if (response.IsSuccessStatusCode)
                {
                    string json = await response.Content.ReadAsStringAsync();
                    File.WriteAllText("api_participacoes_dump.json", json);
                    LogMonitor("API", $"Dump salvo ({json.Length} bytes). Processando...");
                    // Envia direto para o parser de lista mestre (estrutura correta)
                    ProcessListaMestreParticipacoes(json);
                }
                else {
                    string body = await response.Content.ReadAsStringAsync();
                    bool isHtml = body.TrimStart().StartsWith("<");
                    LogMonitor("API", $"Falha na API ({response.StatusCode}). Resposta é HTML={isHtml}. Corpo: {body.Substring(0, Math.Min(200, body.Length))}");
                }
            }
        } catch (Exception ex) {
            LogMonitor("API", $"Erro na Sincronização de participações: {ex.Message}");
        }
    }

    // Adaptador de JSON de API para o processador de mensagens existente
    private string JSON_DE_API(string data) {
        if (string.IsNullOrWhiteSpace(data) || data.TrimStart().StartsWith("<")) {
            return "{}"; // Evita a quebra do parser do C# se o Gov retornar HTML de Captcha no HttpClient Nativo
        }
        return JsonSerializer.Serialize(new { type = "API_RESPONSE", endpoint = "internal_sniffer", data = JsonNode.Parse(data) });
    }

    private void CoreWebView2_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        ProcessarMensagem(e.WebMessageAsJson);
    }

    private void ProcessarMensagem(string jsonRaw)
    {
        try {
            if (jsonRaw.StartsWith("\"")) {
                jsonRaw = System.Text.Json.JsonSerializer.Deserialize<string>(jsonRaw) ?? jsonRaw;
            }

            var root = JsonNode.Parse(jsonRaw);
            if (root == null) return;
            string tipo = root["type"]?.ToString() ?? "";

            if (tipo == "portal_session_ready")
            {
                var portal = root["portal"]?.ToString() ?? "PORTAL";
                var url = root["url"]?.ToString() ?? string.Empty;
                LogMonitor(portal, $"Sessao isolada pronta para interceptacao. URL={ShortUrlForLog(url)}");
                UpdatePortalSessionStatus(portal, "Pronto", "Script de monitoramento carregado na sessão isolada.", url, Color.DarkGoldenrod);
                ShowLoadingOverlay(false);
                _ = HandleManualPortalSessionEventAsync(portal, url, string.Empty);
                return;
            }

            if (tipo == "portal_login_fields_detected")
            {
                var portal = root["portal"]?.ToString() ?? "PORTAL";
                var url = root["url"]?.ToString() ?? string.Empty;
                var detail = root["detail"]?.ToString() ?? "Campos de usuário/senha detectados e preenchidos quando possível.";
                LogMonitor(portal, $"Evento de login: {detail}. URL={ShortUrlForLog(url)}");
                UpdatePortalSessionStatus(portal, "Login", detail, url, Color.DodgerBlue);
                ShowLoadingOverlay(false);
                _ = HandleManualPortalSessionEventAsync(portal, url, detail);
                return;
            }

            if (tipo == "bll_process_context")
            {
                var pageUrl = root["url"]?.ToString() ?? string.Empty;
                var comprador = root["comprador"]?.ToString() ?? string.Empty;
                var numeroCompra = root["numeroCompra"]?.ToString() ?? string.Empty;
                var tipoCompra = root["tipo"]?.ToString() ?? string.Empty;
                var orgao = root["orgao"]?.ToString() ?? string.Empty;
                ApplyBllProcessContextSnapshot(pageUrl, comprador, numeroCompra, tipoCompra, orgao);
                return;
            }

            if (tipo == "portal_native_click_request")
            {
                var portal = root["portal"]?.ToString() ?? "PORTAL";
                var kind = root["kind"]?.ToString() ?? "click";
                var detail = root["detail"]?.ToString() ?? string.Empty;
                var x = root["x"]?.GetValue<int>() ?? 0;
                var y = root["y"]?.GetValue<int>() ?? 0;
                LogMonitor(portal, $"Clique nativo solicitado: kind={kind} x={x} y={y} {detail}".Trim());
                _ = SimularCliqueCDPPortalAsync(portal, x, y);
                return;
            }

            if (tipo == "portal_captcha_status")
            {
                var portal = root["portal"]?.ToString() ?? "PORTAL";
                var url = root["url"]?.ToString() ?? string.Empty;
                var detail = root["detail"]?.ToString() ?? "Captcha detectado.";
                LogRobo($"[PORTAL-CAPTCHA] {portal} | {detail} | {ShortUrlForLog(url)}");
                UpdatePortalSessionStatus(portal, "Captcha", detail, url, Color.DarkOrange);
                _nonComprasMonitorOrchestrator.NotifyAttention(portal, url, detail);
                return;
            }

            if (tipo == "portal_hcaptcha_detected")
            {
                var portal = root["portal"]?.ToString() ?? "PORTAL";
                var x = root["x"]?.GetValue<int>() ?? 0;
                var y = root["y"]?.GetValue<int>() ?? 0;
                var instrucao = root["instrucao"]?.ToString() ?? string.Empty;
                LogRobo($"[PORTAL-CAPTCHA-COORD] {portal} detectado em ({x},{y}) | Instrução: {instrucao}");
                UpdatePortalSessionStatus(portal, "Captcha", "hCaptcha visual detectado; iniciando solver.", root["url"]?.ToString(), Color.DarkOrange);
                var portalBrowser = ResolvePortalAutomationBrowser(portal);
                _ = ResolverHcaptchaPorVisaoAsync(portalBrowser, x, y, instrucao, portal);
                return;
            }

            if (tipo == "BEARER_TOKEN") {
                _cnetBearerToken = root["token"]?.ToString() ?? "";
                LogMonitor("API", "Token Bearer capturado com sucesso!");
                try { File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] TOKEN_CAPTURED -> {_cnetBearerToken.Substring(0, 15)}...\n"); } catch {}
                return;
            }

            // Resposta do fetch JS manual disparado para o endpoint de participações
            if (tipo == "PARTICIPACOES_RAW") {
                string rawTxt = root["data"]?.ToString() ?? "";
                string source = root["source"]?.ToString() ?? "manual_fetch";
                string endpoint = root["endpoint"]?.ToString() ?? "";
                string page = root["page"]?.ToString() ?? "-";
                LogMonitor("API", $"PARTICIPACOES_RAW recebido | source={source} | pagina={page} | bytes={rawTxt.Length} | endpoint={ShortUrlForLog(endpoint)}");
                try { File.WriteAllText("participacoes_raw_dump.txt", rawTxt); } catch {}
                if (rawTxt.StartsWith("ERRO:")) {
                    LogMonitor("ERRO API", $"Fetch JS retornou erro: {rawTxt}");
                } else {
                    var fp = BuildPayloadFingerprint(rawTxt);
                    if (ShouldSkipPayload(ref _lastParticipacoesFingerprint, ref _lastParticipacoesAt, fp, 20))
                    {
                        return;
                    }
                    ProcessListaMestreParticipacoes(rawTxt);
                }
                return;
            }

            // Resposta interceptada da chamada REAL do portal Angular (/comprasnet-fase-externa/v1/compras/participacoes)
            if (tipo == "PARTICIPACOES_RAW_JSON") {
                var dataNode = root["data"];
                if (dataNode != null) {
                    string jsonStr = dataNode.ToJsonString();
                    LogMonitor("API", $"✅ LISTA REAL interceptada do /comprasnet-fase-externa! {jsonStr.Length} bytes.");
                    try { File.WriteAllText("participacoes_real_dump.json", jsonStr); } catch {}
                    var fp = BuildPayloadFingerprint(jsonStr);
                    if (ShouldSkipPayload(ref _lastParticipacoesFingerprint, ref _lastParticipacoesAt, fp, 20))
                    {
                        return;
                    }
                    ProcessListaMestreParticipacoes(jsonStr);
                }
                return;
            }

            // Lista mestre do dashboard interceptada no scriptSpyApi (injetado antes do Angular carregar)
            if (tipo == "PARTICIPACOES_LISTA_MESTRE") {
                string rawData = root["data"]?.ToString() ?? "";
                LogMonitor("API", $"✅ PARTICIPACOES_LISTA_MESTRE interceptada! {rawData.Length} bytes. Preview: {rawData.Substring(0, Math.Min(120, rawData.Length))}");
                try { File.WriteAllText("participacoes_lista_mestre_dump.json", rawData); } catch {}
                var fp = BuildPayloadFingerprint(rawData);
                if (ShouldSkipPayload(ref _lastParticipacoesFingerprint, ref _lastParticipacoesAt, fp, 20))
                {
                    return;
                }
                ProcessListaMestreParticipacoes(rawData);
                return;
            }
            
            if (tipo == "API_RESPONSE") {
                string endpoint = root["endpoint"]?.ToString() ?? "";
                var data = root["data"];
                LogMonitor("API", $"Resposta capturada: {endpoint}");
                
                // Salvar json para análise de estrutura se for novo
                try { 
                    string fileName = $"api_dump_{DateTime.Now:yyyyMMdd_HHmmss}.json";
                    if (endpoint.Contains("participacoes") || endpoint.Contains("compras")) {
                         File.WriteAllText(fileName, data?.ToString() ?? "");
                         LogMonitor("API", $"Dump salvo em {fileName}");
                    }
                } catch {}

                // Tentar processar lista de participações (exemplo de estrutura provável)
                // Se o dado for uma lista de objetos com 'numeroCompra' ou 'identificador'
                if (data is JsonArray arr && arr.Count > 0) {
                    Invoke(new Action(() => {
                        bool updated = false;
                        int ignoradosPorAno = 0;
                        foreach (var item in arr) {
                            string id = item?["identificador"]?.ToString() ?? item?["chaveCompra"]?.ToString() ?? "";
                            if (string.IsNullOrEmpty(id)) continue;
                            string numeroCompra = item?["numeroCompra"]?.ToString() ?? "";
                            string ano = item?["ano"]?.ToString() ?? item?["anoCompra"]?.ToString() ?? "";
                            string uasg = item?["numeroUasg"]?.ToString() ?? item?["uasg"]?.ToString() ?? "";

                            var anoCompra = ResolveCompraAno(ano, numeroCompra, id);
                            if (!IsAnoPermitido(anoCompra))
                            {
                                ignoradosPorAno++;
                                continue;
                            }

                            string identityKey = BuildCompraIdentityKey(uasg, numeroCompra, ano, id, numeroCompra);
                            var existing = _radarCompras.FirstOrDefault(c =>
                                c.AuctionId == id ||
                                (!string.IsNullOrWhiteSpace(identityKey) &&
                                 string.Equals(c.CompraIdentityKey, identityKey, StringComparison.Ordinal)));

                            if (existing == null) {
                                var orgaoApi = ExtractRadarOrgao(item) ?? string.Empty;
                                var compradorApi = ResolveCompradorCode(uasg, id);
                                var orgaoApiResolvido = NormalizeRadarOrgao(orgaoApi);
                                if (string.IsNullOrWhiteSpace(orgaoApiResolvido))
                                {
                                    orgaoApiResolvido = ResolveCompradorOrgaoCached(compradorApi);
                                }
                                var tipoApi = NormalizeCompraTipo(item?["modalidade"]?.ToString() ?? item?["tipo"]?.ToString() ?? "Pregão");
                                var nova = new RadarCompra {
                                    AuctionId = id,
                                    Comprador = compradorApi,
                                    NumeroCompra = FormatCompraCodigoDisplay(numeroCompra, ano, id),
                                    Orgao = string.IsNullOrWhiteSpace(orgaoApiResolvido) ? orgaoApi : orgaoApiResolvido,
                                    Status = "Atualizado",
                                    Tipo = tipoApi,
                                    Portal = "CN",
                                    CompraIdentityKey = identityKey
                                };
                                _radarCompras.Add(nova);
                                RememberCompradorOrgao(nova.Comprador, nova.Orgao);
                                EnqueueCompradorOrgaoApiLookup(nova.Comprador);
                                UpsertRadarCompraGridRow(nova);
                                updated = true;
                            } else {
                                if (string.IsNullOrWhiteSpace(existing.CompraIdentityKey) && !string.IsNullOrWhiteSpace(identityKey)) {
                                    existing.CompraIdentityKey = identityKey;
                                }
                                existing.NumeroCompra = FormatCompraCodigoDisplay(numeroCompra, ano, id);
                                existing.Tipo = NormalizeCompraTipo(item?["modalidade"]?.ToString() ?? item?["tipo"]?.ToString() ?? existing.Tipo);
                                existing.Portal = "CN";
                                var orgaoApi = ExtractRadarOrgao(item);
                                if (!string.IsNullOrWhiteSpace(orgaoApi))
                                {
                                    existing.Orgao = orgaoApi;
                                    RememberCompradorOrgao(existing.Comprador, existing.Orgao);
                                }
                                else
                                {
                                    EnqueueCompradorOrgaoApiLookup(existing.Comprador);
                                }
                                UpsertRadarCompraGridRow(existing);
                            }
                        }
                        if (updated) LogMonitor("RADAR", $"Lista de participações atualizada via API! ignoradas por ano={ignoradosPorAno}");
                    }));
                }
                return;
            }

            if (tipo == "click_spy") {
                string tag = root["tag"]?.ToString() ?? "";
                string txt = root["text"]?.ToString() ?? "";
                string cl = root["className"]?.ToString() ?? "";
                
                string logLine = $"[{DateTime.Now:HH:mm:ss}] CLICK -> Tag:{tag} | Text:{txt} | Class:{cl}\n";
                System.IO.File.AppendAllText("cli_spy_log.txt", logLine);
            }

            if(tipo == "login_error_detected") {
                Invoke(new Action(() => {
                    _autoPortalBootstrapStarted = false;
                    _pendingAutoPortalBootstrap = false;
                    LogMonitor("PORTAL", "Portal devolveu evento de login invalido.");
                    MessageBox.Show("CREDENCIAIS INVÁLIDAS NO PORTAL DO GOVERNO! O Licitar Digital recusou sua senha. Por favor, vá na aba Cadastros e Edite a Senha.", "Erro Fatal Oculto", MessageBoxButtons.OK, MessageBoxIcon.Stop);
                    buttonLigarPortal.Text = "Selecionar";
                    buttonLigarPortal.Enabled = true;
                    buttonLigarPortal.BackColor = SystemColors.Control;
                }));
                return;
            }

            if (tipo == "request_credentials_and_type") {
                // O navegador achou o campo accountId e pediu os dados.
                // Vamos injetar o script de digitação com a senha/user carregados no C#
                InjectTypingScript();
            }


            if (tipo == "cpf_submitted") {
                string instrucaoRecebida = root["instrucao"]?.ToString() ?? "";
                LogRobo($"[CAPTCHA] CPF submetido! Instrução recebida: '{instrucaoRecebida}'. Timer de 8s...");
                Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: aguardando captcha..."));
                var captchaTimer = new System.Windows.Forms.Timer();
                captchaTimer.Interval = 8000;
                captchaTimer.Tick += async (s, e) => {
                    captchaTimer.Stop();
                    captchaTimer.Dispose();
                    LogRobo("[CAPTCHA] Timer disparou! Iniciando Sniper Visual...");
                    Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: resolvendo captcha..."));
                    try {
                        await ResolverHcaptchaPorVisaoAsync(0, 0, instrucaoRecebida);
                    } catch (Exception ex) {
                        LogRobo($"[CAPTCHA] ERRO no Sniper: {ex.Message}");
                    }
                };
                captchaTimer.Start();
            }




            if (tipo == "captcha_ready_dom") {
                // O JS extraiu a instrução e as URLs das 9 imagens diretamente do DOM
                string instrucao = root["instrucao"]?.ToString() ?? "Selecione as imagens solicitadas";
                var urlsNode = root["urls"]?.AsArray();
                var imageUrls = new List<string>();
                if (urlsNode != null)
                    foreach (var u in urlsNode)
                        imageUrls.Add(u?.ToString() ?? "");

                LogRobo($"[CAPTCHA-DOM] Detectado! Instrução: '{instrucao}' | {imageUrls.Count} imagens");
                Invoke(new Action(() => tabPageMenuPrata.Text = "Robô: captcha DOM detectado!"));

                _ = ResolverHcaptchaViaDomAsync(instrucao, imageUrls);
            }

            // Fallback: handler antigo por coordenadas (caso DOM falhe)
            if (tipo == "hcaptcha_detected") {
                int x = root["x"]?.GetValue<int>() ?? 0;
                int y = root["y"]?.GetValue<int>() ?? 0;
                string instrucao = root["instrucao"]?.ToString() ?? "";
                LogRobo($"[CAPTCHA-COORD] Detectado em ({x},{y}) | Instrução: {instrucao}");
                _ = ResolverHcaptchaPorVisaoAsync(x, y, instrucao);
            }



            if (tipo == "network_spy") {
                string spyUrl = root["url"]?.ToString() ?? "";
                string spyMethod = root["method"]?.ToString() ?? "";
                string bodySize = root["bodySize"]?.ToString() ?? "0";
                string logLine = $"[{DateTime.Now:HH:mm:ss}] NET -> {spyMethod} {spyUrl} | Size:{bodySize}\n";
                try { System.IO.File.AppendAllText("cli_spy_log.txt", logLine); } catch {}
            }

            if (tipo == "lots_intercept") {
                string innerData = root["data"]?.ToString() ?? "";
                if (!string.IsNullOrEmpty(innerData)) {
                    var lotsData = JsonNode.Parse(innerData);
                    var lotsArray = lotsData?["data"]?.AsArray();
                    
                    if (lotsArray != null) {
                        Invoke(new Action(() => {
                            gridDisputas.Rows.Clear();
                            foreach (var lot in lotsArray) {
                                string item = lot["item"]?.ToString() ?? "";
                                string desc = lot["lotDescription"]?.ToString() ?? "";
                                string status = lot["status"]?.ToString() ?? "";
                                
                                // Tratamento estético pro inglês do servidor
                                if(status == "negotiation_finished") status = "Encerrado";
                                else if(status == "bidding") status = "Em Disputa";

                                // colDispItem, colDispObjeto, colDispMelhor, colDispMinha, colDispValorMinimo, colDispDescontoMin, colDispDescontoMax, colDispIntervaloMin, colDispStatus
                                gridDisputas.Rows.Add(item, desc, "R$ 0,00", "R$ 0,00", "0,00", "0,01", "0,00", "0,00", status);
                            }
                            tabControlMain.SelectedTab = tabPageRadar;
                        }));
                    }
                }
            }

            if (tipo == "lots_intercept_gov") {
                string innerData = root["data"]?.ToString() ?? "";
                string requestUrl = root["url"]?.ToString() ?? "";

                if (!string.IsNullOrEmpty(innerData)) {
                    // Armazena no arquivo local apenas por segurança / log de auditoria
                    try {
                        string logData = $"\n\n================ {DateTime.Now:HH:mm:ss} - URL: {requestUrl} ================\n{innerData}";
                        System.IO.File.AppendAllText("comprasgov_lots.json", logData);
                    } catch {}

                    Invoke(new Action(() => {
                        lblRadarStatus.Text = "📡 RADAR: ATIVO (Monitorando Disputa e Chat)";
                        lblRadarStatus.ForeColor = Color.Green;
                    }));

                    try {
                        // Verifica se este intercepto é da LISTA MESTRE (Dashboard 114 itens)
                        if (requestUrl.Contains("/participacoes")) {
                            ProcessListaMestreParticipacoes(innerData);
                        } else {
                            ProcessComprasGovLotPayload(requestUrl, innerData);
                        }

                        Invoke(new Action(() => {
                            if (gridRadarCompras.Rows.Count > 0 || gridDisputas.Rows.Count > 0) {
                                tabControlMain.SelectedTab = tabPageRadar;
                            }
                        }));
                    } catch(Exception) { }
                }
            }

            if (tipo == "pcp_chat_intercept" || tipo == "pcp_api_intercept" ||
                tipo == "bll_messages_intercept" || tipo == "bll_signalr_intercept" ||
                tipo == "bll_dom_list_intercept" || tipo == "bll_batchlist_intercept" ||
                tipo == "cmg_chat_intercept" || tipo == "cmg_api_intercept")
            {
                string innerData = root["data"]?.ToString() ?? "";
                string requestUrl = root["url"]?.ToString() ?? "";
                if (tipo.StartsWith("bll_", StringComparison.OrdinalIgnoreCase) ||
                    tipo.StartsWith("cmg_", StringComparison.OrdinalIgnoreCase))
                {
                    innerData = root.ToJsonString();
                }
                int statusCode = 0;
                _ = int.TryParse(root["status"]?.ToString(), out statusCode);
                HandleAlternatePortalPayload(tipo, innerData, requestUrl, statusCode);
                return;
            }

            if (tipo == "bll_message_probe")
            {
                var probeUrl = root["url"]?.ToString() ?? string.Empty;
                var index = root["index"]?.ToString() ?? "-";
                var total = root["total"]?.ToString() ?? "-";
                LogMonitor("BLL", $"Varredura de mensagens em andamento: item {index}/{total}.");
                QueueBllManualProbeAdvance(probeUrl);
                return;
            }
            
            if (tipo == "interval_spy") {
                string itemHtml = root["item"]?.ToString() ?? "";
                string intervaloExtracted = root["intervalo"]?.ToString() ?? "";

                Invoke(new Action(() => UpdateIntervalFromSpy(itemHtml, intervaloExtracted)));
            }
            
            if (tipo == "post_spy") {
                string spyUrl = root["url"]?.ToString() ?? "";
                string spyMethod = root["method"]?.ToString() ?? "";
                string spyBody = root["body"]?.ToString() ?? "";
                
                string logLine = $"\n\n[{DateTime.Now:HH:mm:ss}] MÍSSIL (LANCE) CAPTURADO -> {spyMethod} {spyUrl}\nPAYLOAD: {spyBody}\n";
                try { System.IO.File.AppendAllText("compra_post_spy.txt", logLine); } catch {}
            }
            
            if (tipo == "global_notification_intercept" || tipo == "chat_intercept_gov" || tipo == "mensagens_feed_intercept") {
                string innerData = root["data"]?.ToString() ?? "";
                string requestUrl = root["url"]?.ToString() ?? "";
                int statusCode = 0;
                _ = int.TryParse(root["status"]?.ToString(), out statusCode);
                bool isHeartbeat = root["isHeartbeat"]?.GetValue<bool>() ?? false;

                if (!string.IsNullOrWhiteSpace(innerData))
                {
                    var fingerprint = BuildPayloadFingerprint(innerData);
                    var shouldSkip = tipo switch
                    {
                        "chat_intercept_gov" => ShouldSkipPayload(ref _lastChatFingerprint, ref _lastChatAt, fingerprint, 10),
                        "mensagens_feed_intercept" => ShouldSkipPayload(ref _lastMensagensFeedFingerprint, ref _lastMensagensFeedAt, fingerprint, 12),
                        "global_notification_intercept" => ShouldSkipPayload(ref _lastNotificacoesFingerprint, ref _lastNotificacoesAt, fingerprint, 12),
                        _ => false
                    };

                    if (shouldSkip)
                    {
                        return;
                    }
                }

                if ((tipo == "chat_intercept_gov" || tipo == "mensagens_feed_intercept") && statusCode >= 400)
                {
                    LogMonitor("RADAR", $"{tipo} retornou HTTP {statusCode} em {ShortUrlForLog(requestUrl)}");
                }
                else if (tipo == "chat_intercept_gov" || tipo == "mensagens_feed_intercept")
                {
                    LogMonitor("RADAR", $"{tipo} interceptado via WebMessage ({innerData.Length} bytes) em {ShortUrlForLog(requestUrl)}");
                }
                ProcessRadarMessagesPayload(tipo, innerData, requestUrl, isHeartbeat);
            }
        }
        catch(Exception ex) { LogMonitorError("WEBMSG", ex, "Erro ao processar mensagem recebida do WebView2."); }
    }

    private void ProcessRadarMessagesPayload(string tipo, string innerData, string requestUrl, bool isHeartbeat)
    {
        if (string.IsNullOrWhiteSpace(innerData))
        {
            return;
        }

        try
        {
            var jsonNode = JsonNode.Parse(innerData);
            var itemsArray = ExtractRadarMessageArray(jsonNode);

            if (itemsArray == null)
            {
                var preview = innerData.Length <= 180 ? innerData : innerData.Substring(0, 180) + "...";
                LogMonitor("RADAR", $"Payload de mensagens sem array processavel. tipo={tipo} url={ShortUrlForLog(requestUrl)} preview={preview}");
                return;
            }

            if (IsCategoriaNotificacaoPayload(itemsArray))
            {
                LogMonitor("RADAR", $"Payload de categorias recebido (sem mensagens). tipo={tipo} url={ShortUrlForLog(requestUrl)}");
                _ = TriggerChatSweepFromRadarAsync("categorias", false);
                return;
            }

            Invoke(new Action(() =>
            {
                var mensagensInseridas = 0;
                var ignoradasPorAno = 0;
                var mensagensParaPersistir = new List<RadarMensagemPersistRecord>();
                var comprasAtualizadas = new HashSet<string>(StringComparer.Ordinal);

                foreach (var msgItem in itemsArray)
                {
                    JsonObject? msgObj = msgItem as JsonObject;
                    if (msgObj == null)
                    {
                        var asText = msgItem?.ToString() ?? string.Empty;
                        if (!string.IsNullOrWhiteSpace(asText) && asText.TrimStart().StartsWith("{"))
                        {
                            msgObj = JsonNode.Parse(asText) as JsonObject;
                        }
                    }

                    if (msgObj != null && msgObj["notificacao"] is JsonObject notifObj)
                    {
                        msgObj = notifObj;
                    }

                    if (msgObj != null && msgObj["mensagem"] is JsonObject mensagemObj)
                    {
                        msgObj = mensagemObj;
                    }

                    if (msgObj == null)
                    {
                        continue;
                    }

                    string texto = PickValue(msgObj, "texto", "mensagem", "descricao", "conteudo", "mensagemNotificacao", "corpo");
                    if (string.IsNullOrWhiteSpace(texto) && msgObj["mensagem"] is JsonObject mensagemInner)
                    {
                        texto = PickValue(mensagemInner, "texto", "mensagem", "descricao", "conteudo");
                    }

                    string dataHora = PickValue(msgObj, "dataHora", "dataMensagem", "data", "dataCriacao", "dataInclusao");
                    string remetente = PickValue(msgObj, "identificadorRemetente", "remetente", "origem", "nomeRemetente", "usuarioRemetente");
                    if (string.IsNullOrWhiteSpace(remetente))
                    {
                        remetente = "Sistema";
                    }

                    string auctionId = PickValue(msgObj, "identificadorCompra", "auctionId", "idCompra", "chaveCompra");
                    string numeroCompraMsg = PickValue(msgObj, "numeroCompra", "numeroLicitacao", "compra");
                    string anoCompraMsg = PickValue(msgObj, "ano", "anoCompra", "exercicio");
                    string uasgCompraMsg = PickValue(msgObj, "numeroUasg", "uasg", "codigoUasg");
                    string itemMensagem = PickValue(msgObj, "item", "numeroItem", "itemCompra", "itemLicitacao");
                    string messageId = PickValue(msgObj, "id", "identificador", "identificadorMensagem", "mensagemId", "idMensagem", "uuid", "chave");

                    if (string.IsNullOrWhiteSpace(texto) && string.IsNullOrWhiteSpace(auctionId) && string.IsNullOrWhiteSpace(numeroCompraMsg))
                    {
                        continue;
                    }

                    if (msgObj["compra"] is JsonObject compraObj)
                    {
                        auctionId = string.IsNullOrWhiteSpace(auctionId) ? PickValue(compraObj, "identificadorCompra", "idCompra", "chaveCompra") : auctionId;
                        numeroCompraMsg = string.IsNullOrWhiteSpace(numeroCompraMsg) ? PickValue(compraObj, "numero", "numeroCompra") : numeroCompraMsg;
                        anoCompraMsg = string.IsNullOrWhiteSpace(anoCompraMsg) ? PickValue(compraObj, "ano", "anoCompra", "exercicio") : anoCompraMsg;
                        uasgCompraMsg = string.IsNullOrWhiteSpace(uasgCompraMsg) ? PickValue(compraObj, "numeroUasg", "uasg", "codigoUasg") : uasgCompraMsg;
                        itemMensagem = string.IsNullOrWhiteSpace(itemMensagem) ? PickValue(compraObj, "item", "numeroItem", "itemCompra", "itemLicitacao") : itemMensagem;
                    }

                    if (string.IsNullOrWhiteSpace(messageId) && msgObj["mensagem"] is JsonObject mensagemInnerObj)
                    {
                        messageId = PickValue(mensagemInnerObj, "id", "identificador", "identificadorMensagem", "mensagemId", "idMensagem", "uuid", "chave");
                    }

                    if (string.IsNullOrEmpty(auctionId))
                    {
                        var match = Regex.Match(requestUrl, @"/chat/([^/?]+)");
                        if (match.Success)
                        {
                            auctionId = match.Groups[1].Value;
                        }
                    }

                    string identityKey = BuildCompraIdentityKey(uasgCompraMsg, numeroCompraMsg, anoCompraMsg, auctionId, numeroCompraMsg);
                    int? anoCompra = ResolveCompraAno(anoCompraMsg, numeroCompraMsg, auctionId);

                    var compra = _radarCompras.FirstOrDefault(c =>
                        (!string.IsNullOrWhiteSpace(auctionId) && string.Equals(c.AuctionId, auctionId, StringComparison.Ordinal)) ||
                        (!string.IsNullOrWhiteSpace(identityKey) && string.Equals(c.CompraIdentityKey, identityKey, StringComparison.Ordinal)));

                    if (compra == null && !IsAnoPermitido(anoCompra))
                    {
                        ignoradasPorAno++;
                        continue;
                    }

                    if (compra == null)
                    {
                        if (string.IsNullOrWhiteSpace(auctionId) && string.IsNullOrWhiteSpace(identityKey))
                        {
                            continue;
                        }

                        var numeroLinha = string.IsNullOrWhiteSpace(numeroCompraMsg) ? auctionId : numeroCompraMsg;
                        var auctionIdFinal = string.IsNullOrWhiteSpace(auctionId) ? identityKey : auctionId;

                        compra = new RadarCompra
                        {
                            AuctionId = auctionIdFinal,
                            Comprador = ResolveCompradorCode(uasgCompraMsg, auctionIdFinal),
                            NumeroCompra = FormatCompraCodigoDisplay(string.IsNullOrWhiteSpace(numeroCompraMsg) ? numeroLinha : numeroCompraMsg, anoCompraMsg, auctionIdFinal),
                            Orgao = "Carregando...",
                            Status = "Novo",
                            Tipo = "Pregão",
                            Portal = "CN",
                            CompraIdentityKey = identityKey
                        };
                        _radarCompras.Add(compra);
                        EnqueueCompradorOrgaoApiLookup(compra.Comprador);
                        UpsertRadarCompraGridRow(compra);
                    }
                    else if (string.IsNullOrWhiteSpace(compra.CompraIdentityKey) && !string.IsNullOrWhiteSpace(identityKey))
                    {
                        compra.CompraIdentityKey = identityKey;
                    }

                    if (!string.IsNullOrWhiteSpace(numeroCompraMsg))
                    {
                        compra.NumeroCompra = FormatCompraCodigoDisplay(numeroCompraMsg, anoCompraMsg, compra.AuctionId);
                    }

                    if (!string.IsNullOrWhiteSpace(uasgCompraMsg))
                    {
                        compra.Comprador = ResolveCompradorCode(uasgCompraMsg, compra.AuctionId);
                    }

                    var orgaoMensagem = ExtractRadarOrgao(msgObj);
                    if (!string.IsNullOrWhiteSpace(orgaoMensagem) &&
                        (string.IsNullOrWhiteSpace(NormalizeRadarOrgao(compra.Orgao)) || compra.Orgao == "Carregando..."))
                    {
                        compra.Orgao = orgaoMensagem;
                        RememberCompradorOrgao(compra.Comprador, compra.Orgao);
                    }
                    else
                    {
                        EnqueueCompradorOrgaoApiLookup(compra.Comprador);
                    }

                    compra.Portal = string.IsNullOrWhiteSpace(compra.Portal) ? "CN" : compra.Portal;
                    compra.Tipo = string.IsNullOrWhiteSpace(compra.Tipo) ? "Pregão" : compra.Tipo;

                    if (string.IsNullOrWhiteSpace(dataHora))
                    {
                        dataHora = DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss");
                    }

                    var dedupKey = BuildRadarMessageDedupKey(
                        messageId,
                        compra.AuctionId ?? string.Empty,
                        compra.CompraIdentityKey ?? string.Empty,
                        itemMensagem,
                        dataHora,
                        remetente,
                        texto);

                    var novaMensagem = new RadarMensagem
                    {
                        Item = ResolveMensagemItem(itemMensagem, texto),
                        DataHora = dataHora,
                        Remetente = remetente,
                        Texto = texto,
                        MessageKey = dedupKey
                    };
                    bool citouEmpresa = ContainsCompanyMention(texto);
                    novaMensagem.CitouEmpresa = citouEmpresa;

                    var duplicate = FindRadarMessageDuplicate(compra.Mensagens, dedupKey, itemMensagem, texto, dataHora, remetente);
                    if (duplicate != null)
                    {
                        if (MergeRadarMessage(duplicate, novaMensagem))
                        {
                            compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, dataHora);
                            UpdateRadarCompraVisual(compra);
                        }
                        continue;
                    }

                    compra.Mensagens.Add(novaMensagem);
                    compra.UltimaLeitura = PickMostRecentDateValue(compra.UltimaLeitura, dataHora);
                    mensagensInseridas++;
                    mensagensParaPersistir.Add(new RadarMensagemPersistRecord(compra, novaMensagem, ResolveCurrentCnpjForPersistence(compra)));
                    comprasAtualizadas.Add(compra.AuctionId);
                    BringCompraToTop(compra);

                    if (citouEmpresa)
                    {
                        compra.Status = "Alerta";
                        if (_chkRadarSom == null || _chkRadarSom.Checked)
                        {
                            System.Media.SystemSounds.Exclamation.Play();
                        }
                    }
                    else if (!string.Equals(compra.Status, "Alerta", StringComparison.Ordinal))
                    {
                        compra.Status = "Atualizado";
                    }

                    UpdateRadarCompraVisual(compra);
                }

                EnsureRadarSelectionForVisibleRows();
                if (_compraSelecionada != null)
                {
                    AtualizarGridMensagensDetail();
                }

                if (mensagensInseridas > 0 || !isHeartbeat)
                {
                    _totalMensagensScanned++;
                    lblRadarStatus.Text = $"📡 RADAR GLOBAL: PULSANDO ({_totalMensagensScanned} lidas | {DateTime.Now:HH:mm:ss})";
                    lblRadarStatus.ForeColor = Color.DarkGreen;
                }

                if (ignoradasPorAno > 0)
                {
                    LogMonitor("RADAR", $"Mensagens ignoradas por recorte de ano (<{MinAnoMonitoramento}): {ignoradasPorAno}");
                }

                if (mensagensParaPersistir.Count > 0)
                {
                    _ = PersistRadarMensagensBatchAsync(mensagensParaPersistir);
                }

                if (comprasAtualizadas.Count > 0)
                {
                    _ = PersistRadarComprasStateAsync(comprasAtualizadas);
                }

                ShowLoadingOverlay(false);
            }));
        }
        catch (Exception ex)
        {
            var preview = innerData.Length <= 220 ? innerData : innerData.Substring(0, 220) + "...";
            LogMonitor("ERRO MSG", $"Falha ao processar mensagens ({tipo}): {ex.Message} | Preview: {preview}");
        }
    }

    private static JsonArray? ExtractRadarMessageArray(JsonNode? parsed)
    {
        if (parsed == null)
        {
            return null;
        }

        if (parsed is JsonArray directArray)
        {
            return directArray;
        }

        if (parsed is not JsonObject obj)
        {
            return null;
        }

        return obj["content"] as JsonArray
               ?? obj["data"] as JsonArray
               ?? obj["items"] as JsonArray
               ?? obj["mensagens"] as JsonArray
               ?? obj["notificacoes"] as JsonArray
               ?? obj["resultado"] as JsonArray
               ?? (obj["resultado"] as JsonObject)?["content"] as JsonArray
               ?? (obj["resultado"] as JsonObject)?["data"] as JsonArray
               ?? (obj["resultado"] as JsonObject)?["mensagens"] as JsonArray;
    }

    private void BringCompraToTop(RadarCompra compra)
    {
        var idx = _radarCompras.FindIndex(c => string.Equals(c.AuctionId, compra.AuctionId, StringComparison.Ordinal));
        if (idx > 0)
        {
            _radarCompras.RemoveAt(idx);
            _radarCompras.Insert(0, compra);
        }

        var row = gridRadarCompras.Rows.Cast<DataGridViewRow>()
            .FirstOrDefault(r => string.Equals(r.Cells["colRadCompId"].Value?.ToString(), compra.AuctionId, StringComparison.Ordinal));
        if (row == null)
        {
            return;
        }

        var rowIndex = row.Index;
        if (rowIndex <= 0)
        {
            return;
        }

        var values = row.Cells.Cast<DataGridViewCell>().Select(c => c.Value).ToArray();
        gridRadarCompras.Rows.RemoveAt(rowIndex);
        gridRadarCompras.Rows.Insert(0, values);
        UpdateRadarCompraVisual(compra);
    }

    private static bool IsCategoriaNotificacaoPayload(JsonArray itemsArray)
    {
        if (itemsArray.Count == 0)
        {
            return false;
        }

        var amostra = itemsArray.Take(4).ToList();
        var categorias = 0;

        foreach (var item in amostra)
        {
            if (item is not JsonObject obj)
            {
                continue;
            }

            var temChaveCategoria = obj["chave"] != null &&
                                    obj["descricao"] != null &&
                                    (obj["selecionado"] != null || obj["somenteLeitura"] != null);
            var temCamposDeMensagem = obj["texto"] != null ||
                                      obj["mensagem"] != null ||
                                      obj["dataHora"] != null ||
                                      obj["identificadorCompra"] != null ||
                                      obj["compra"] != null;

            if (temChaveCategoria && !temCamposDeMensagem)
            {
                categorias++;
            }
        }

        return categorias == amostra.Count;
    }

    private static JsonArray? ExtractParticipacoesArray(JsonNode? parsed)
    {
        if (parsed == null)
        {
            return null;
        }

        if (parsed is JsonArray directArray)
        {
            return directArray;
        }

        if (parsed is not JsonObject obj)
        {
            return null;
        }

        return obj["content"] as JsonArray
               ?? obj["data"] as JsonArray
               ?? obj["resultado"] as JsonArray
               ?? (obj["resultado"] as JsonObject)?["content"] as JsonArray
               ?? (obj["resultado"] as JsonObject)?["data"] as JsonArray
               ?? obj["items"] as JsonArray
               ?? obj["compras"] as JsonArray
               ?? obj["participacoes"] as JsonArray;
    }

    private static string PickValue(JsonNode? node, params string[] keys)
    {
        if (node == null)
        {
            return string.Empty;
        }

        foreach (var key in keys)
        {
            var value = node[key]?.ToString();
            if (!string.IsNullOrWhiteSpace(value))
            {
                return value.Trim();
            }
        }

        return string.Empty;
    }

    private static int? TryParseAno(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        var match = Regex.Match(raw, @"(?<!\d)(20\d{2})(?!\d)");
        if (!match.Success)
        {
            return null;
        }

        if (!int.TryParse(match.Groups[1].Value, out var ano))
        {
            return null;
        }

        return ano;
    }

    private static int ParseNumero(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return 0;
        }

        var numeroComAnoMatches = Regex.Matches(raw, @"(?<numero>\d{1,7})\s*/\s*20\d{2}");
        if (numeroComAnoMatches.Count > 0)
        {
            var numeroStr = numeroComAnoMatches[^1].Groups["numero"].Value;
            if (int.TryParse(numeroStr.TrimStart('0'), out var numeroComAno))
            {
                return numeroComAno;
            }

            if (int.TryParse(numeroStr, out numeroComAno))
            {
                return numeroComAno;
            }
        }

        var digits = new string(raw.Where(char.IsDigit).ToArray());
        if (string.IsNullOrWhiteSpace(digits))
        {
            return 0;
        }

        if (!int.TryParse(digits.TrimStart('0'), out var numero))
        {
            int.TryParse(digits, out numero);
        }

        return numero;
    }

    private static string BuildIdentityKeyFromDisplay(string? displayCompra)
    {
        if (string.IsNullOrWhiteSpace(displayCompra))
        {
            return string.Empty;
        }

        var matchFull = Regex.Match(displayCompra, @"(?<uasg>\d{5,7})\D+(?<numero>\d{1,6})\s*/\s*(?<ano>20\d{2})");
        if (matchFull.Success)
        {
            var uasg = matchFull.Groups["uasg"].Value;
            var numero = ParseNumero(matchFull.Groups["numero"].Value);
            var ano = matchFull.Groups["ano"].Value;
            return $"U{uasg}|N{numero}|A{ano}";
        }

        var matchNumAno = Regex.Match(displayCompra, @"(?<numero>\d{1,6})\s*/\s*(?<ano>20\d{2})");
        if (matchNumAno.Success)
        {
            var numero = ParseNumero(matchNumAno.Groups["numero"].Value);
            var ano = matchNumAno.Groups["ano"].Value;
            return $"N{numero}|A{ano}";
        }

        return string.Empty;
    }

    private static string BuildIdentityKeyFromAuctionId(string? auctionId)
    {
        if (string.IsNullOrWhiteSpace(auctionId))
        {
            return string.Empty;
        }

        var digits = new string(auctionId.Where(char.IsDigit).ToArray());
        if (digits.Length < 10)
        {
            return string.Empty;
        }

        if (!int.TryParse(digits[^4..], out var ano) || ano < 2000 || ano > 2099)
        {
            return string.Empty;
        }

        var core = digits[..^4];
        if (core.Length >= 7)
        {
            var uasg = core[..6];

            var numeroComModalidade = core[6..];
            if (numeroComModalidade.Length > 1)
            {
                var numeroSemModalidade = ParseNumero(numeroComModalidade[1..]);
                if (numeroSemModalidade > 0)
                {
                    return $"U{uasg}|N{numeroSemModalidade}|A{ano}";
                }
            }

            var numeroDireto = ParseNumero(numeroComModalidade);
            if (numeroDireto > 0)
            {
                return $"U{uasg}|N{numeroDireto}|A{ano}";
            }
        }

        var numeroFallback = ParseNumero(core);
        return numeroFallback > 0 ? $"N{numeroFallback}|A{ano}" : string.Empty;
    }

    private static string BuildCompraIdentityKey(string? uasg, string? numeroCompra, string? ano, string? auctionId, string? displayCompra)
    {
        var anoFinal = TryParseAno(ano?.Trim()) ?? TryParseAno(numeroCompra) ?? TryParseAno(displayCompra);
        var numeroFinal = ParseNumero(numeroCompra);
        var uasgFinal = new string((uasg ?? string.Empty).Where(char.IsDigit).ToArray());

        if (anoFinal.HasValue && numeroFinal > 0 && !string.IsNullOrWhiteSpace(uasgFinal))
        {
            return $"U{uasgFinal}|N{numeroFinal}|A{anoFinal.Value}";
        }

        if (anoFinal.HasValue && numeroFinal > 0)
        {
            return $"N{numeroFinal}|A{anoFinal.Value}";
        }

        var fromDisplay = BuildIdentityKeyFromDisplay(displayCompra);
        if (!string.IsNullOrWhiteSpace(fromDisplay))
        {
            return fromDisplay;
        }

        return BuildIdentityKeyFromAuctionId(auctionId);
    }

    private static int? ResolveCompraAno(string? ano, string? numeroDisplay, string? auctionId)
    {
        return TryParseAno(ano) ?? TryParseAno(numeroDisplay) ?? TryParseAno(auctionId);
    }

    private static bool IsAnoPermitido(int? ano)
    {
        return !ano.HasValue || ano.Value >= MinAnoMonitoramento;
    }

    private void ProcessListaMestreParticipacoes(string json)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(json) || json.TrimStart().StartsWith("<"))
            {
                LogMonitor("ERRO API", "Tentativa de coleta retornou HTML em vez de JSON. Possível bloqueio do gov ou Captcha pendente.");
                Invoke(new Action(() =>
                {
                    if (_uiStatusLabel != null)
                    {
                        _uiStatusLabel.Text = "Status: Aguardando Sincronização (Bloqueio Govt/Captcha)...";
                        _uiStatusLabel.ForeColor = Color.OrangeRed;
                    }
                    ShowLoadingOverlay(false);
                }));
                return;
            }

            var parsed = JsonNode.Parse(json);
            var arr = ExtractParticipacoesArray(parsed);
            if (arr == null)
            {
                LogMonitor("ERRO API", "Payload de participações sem lista reconhecida.");
                Invoke(new Action(() => ShowLoadingOverlay(false)));
                return;
            }

            var processedCount = 0;
            var ignoredByYear = 0;
            var ignoredYearSamples = new List<string>();

            foreach (var node in arr)
            {
                if (node == null)
                {
                    continue;
                }

                var compraNode = node["compra"] ?? node["dadosCompra"] ?? node["compraDto"] ?? node;
                string numUasg = PickValue(compraNode, "numeroUasg", "uasg", "codigoUasg", "identificadorUasg");
                string numCompra = PickValue(
                    compraNode,
                    "numero",
                    "numeroCompra",
                    "compraNumero",
                    "numeroLicitacao",
                    "numeroControleCompra",
                    "numeroControle",
                    "numeroCompraExibicao",
                    "numeroInstrumentoConvocatorio");
                string ano = PickValue(
                    compraNode,
                    "ano",
                    "anoCompra",
                    "exercicio",
                    "anoExercicio",
                    "anoLicitacao",
                    "anoNumeroCompra");
                string modalidadeCode = PickValue(compraNode, "modalidade", "codigoModalidade", "idModalidade", "tipoCompra");
                string orgao = ExtractRadarOrgao(compraNode);

                if (string.IsNullOrWhiteSpace(numUasg))
                {
                    numUasg = PickValue(node, "numeroUasg", "uasg", "codigoUasg", "identificadorUasg");
                }
                if (string.IsNullOrWhiteSpace(numCompra))
                {
                    numCompra = PickValue(
                        node,
                        "numero",
                        "numeroCompra",
                        "compraNumero",
                        "numeroLicitacao",
                        "numeroControleCompra",
                        "numeroControle",
                        "numeroCompraExibicao",
                        "numeroInstrumentoConvocatorio");
                }
                if (string.IsNullOrWhiteSpace(ano))
                {
                    ano = PickValue(node, "ano", "anoCompra", "exercicio", "anoExercicio", "anoLicitacao", "anoNumeroCompra");
                }
                if (string.IsNullOrWhiteSpace(orgao))
                {
                    orgao = ExtractRadarOrgao(node);
                }

                string auctionId = PickValue(node, "identificadorCompra", "auctionId", "idCompra", "chaveCompra");
                if (string.IsNullOrWhiteSpace(auctionId))
                {
                    auctionId = PickValue(compraNode, "identificadorCompra", "idCompra", "chaveCompra");
                }

                if (string.IsNullOrWhiteSpace(auctionId) && !string.IsNullOrWhiteSpace(numUasg) && !string.IsNullOrWhiteSpace(numCompra) && !string.IsNullOrWhiteSpace(ano))
                {
                    var modalidadeSegura = string.IsNullOrWhiteSpace(modalidadeCode) ? "5" : modalidadeCode;
                    auctionId = $"{numUasg}{modalidadeSegura}{numCompra.PadLeft(5, '0')}{ano}";
                }

                if (string.IsNullOrWhiteSpace(auctionId))
                {
                    continue;
                }

                if (string.IsNullOrWhiteSpace(ano))
                {
                    ano = TryParseAno(numCompra)?.ToString() ?? string.Empty;
                }

                string compraCodigo = string.IsNullOrWhiteSpace(numCompra) ? ExtractCompraCodigo(auctionId) : numCompra;
                string compradorCodigo = ResolveCompradorCode(numUasg, auctionId);
                string displayCompra = FormatCompraCodigoDisplay(compraCodigo, ano, auctionId);
                var orgaoNormalizado = NormalizeRadarOrgao(orgao);
                if (string.IsNullOrWhiteSpace(orgaoNormalizado))
                {
                    orgaoNormalizado = ResolveCompradorOrgaoCached(compradorCodigo);
                }
                if (string.IsNullOrWhiteSpace(orgaoNormalizado))
                {
                    orgaoNormalizado = _radarCompras
                        .Where(c =>
                            string.Equals((c.Comprador ?? string.Empty).Trim(), compradorCodigo, StringComparison.OrdinalIgnoreCase) &&
                            !string.IsNullOrWhiteSpace(NormalizeRadarOrgao(c.Orgao)))
                        .Select(c => c.Orgao)
                        .FirstOrDefault() ?? string.Empty;
                }

                var anoCompra = ResolveCompraAno(ano, numCompra, auctionId);
                if (!IsAnoPermitido(anoCompra))
                {
                    ignoredByYear++;
                    if (ignoredYearSamples.Count < 3)
                    {
                        ignoredYearSamples.Add($"id={auctionId} | compra={numCompra} | anoCampo={ano} | anoResolvido={(anoCompra.HasValue ? anoCompra.Value.ToString() : "null")}");
                    }
                    continue;
                }

                string modalidadeStr = NormalizeCompraTipo(modalidadeCode);

                string identityKey = BuildCompraIdentityKey(numUasg, numCompra, ano, auctionId, displayCompra);
                var existing = _radarCompras.FirstOrDefault(c =>
                    c.AuctionId == auctionId ||
                    (!string.IsNullOrWhiteSpace(identityKey) &&
                     string.Equals(c.CompraIdentityKey, identityKey, StringComparison.Ordinal)));
                if (existing == null)
                {
                    existing = new RadarCompra
                    {
                        AuctionId = auctionId,
                        Comprador = compradorCodigo,
                        NumeroCompra = displayCompra,
                        Orgao = string.IsNullOrWhiteSpace(orgaoNormalizado) ? "Carregando..." : orgaoNormalizado,
                        Status = "Em Andamento",
                        Tipo = modalidadeStr,
                        Portal = "CN",
                        CompraIdentityKey = identityKey
                    };
                    _radarCompras.Add(existing);
                }
                else
                {
                    if (!string.IsNullOrWhiteSpace(displayCompra) && !string.Equals(existing.NumeroCompra, displayCompra, StringComparison.Ordinal))
                    {
                        existing.NumeroCompra = displayCompra;
                    }

                    if (!string.IsNullOrWhiteSpace(compradorCodigo))
                    {
                        existing.Comprador = compradorCodigo;
                    }

                    if (!string.IsNullOrWhiteSpace(orgaoNormalizado) && (string.IsNullOrWhiteSpace(existing.Orgao) || existing.Orgao == "Carregando..."))
                    {
                        existing.Orgao = orgaoNormalizado;
                    }

                    existing.Tipo = modalidadeStr;
                    existing.Portal = "CN";

                    if (string.IsNullOrWhiteSpace(existing.CompraIdentityKey) && !string.IsNullOrWhiteSpace(identityKey))
                    {
                        existing.CompraIdentityKey = identityKey;
                    }
                }

                RememberCompradorOrgao(existing.Comprador, existing.Orgao);
                var orgaoPersistencia = string.IsNullOrWhiteSpace(orgaoNormalizado) ? existing.Orgao : orgaoNormalizado;
                var auctionIdPersist = existing.AuctionId;
                Task.Run(() =>
                {
                    try
                    {
                        using (var conn = new SqliteConnection($"Data Source={_dbPath}"))
                        {
                            conn.Open();
                            var cmd = conn.CreateCommand();
                            cmd.CommandText = @"
                                INSERT OR REPLACE INTO tbl_compras_gov (
                                    auction_id,
                                    comprador,
                                    numero_compra,
                                    compra_codigo,
                                    orgao,
                                    status,
                                    modalidade,
                                    portal,
                                    ultima_leitura,
                                    compra_identity_key,
                                    cnpj_vinculado
                                )
                                VALUES ($id, $comprador, $num, $codigo, $orgao, $status, $mod, $portal, $ultimaLeitura, $identity, $cnpj)
                            ";
                            cmd.Parameters.AddWithValue("$id", auctionIdPersist);
                            cmd.Parameters.AddWithValue("$comprador", existing.Comprador);
                            cmd.Parameters.AddWithValue("$num", displayCompra);
                            cmd.Parameters.AddWithValue("$codigo", ExtractCompraCodigoOnly(displayCompra));
                            cmd.Parameters.AddWithValue("$orgao", orgaoPersistencia);
                            cmd.Parameters.AddWithValue("$status", string.IsNullOrWhiteSpace(existing.Status) ? "Em Andamento" : existing.Status);
                            cmd.Parameters.AddWithValue("$mod", modalidadeStr);
                            cmd.Parameters.AddWithValue("$portal", "CN");
                            cmd.Parameters.AddWithValue("$ultimaLeitura", existing.UltimaLeitura);
                            cmd.Parameters.AddWithValue("$identity", existing.CompraIdentityKey);
                            cmd.Parameters.AddWithValue("$cnpj", _cnpjSelecionado);
                            cmd.ExecuteNonQuery();
                        }
                    }
                    catch { }
                });

                Invoke(new Action(() =>
                {
                    var row = gridRadarCompras.Rows.Cast<DataGridViewRow>()
                        .FirstOrDefault(r => r.Cells["colRadCompId"].Value?.ToString() == auctionIdPersist);

                    if (row == null)
                    {
                        UpsertRadarCompraGridRow(existing);
                    }
                    else
                    {
                        UpsertRadarCompraGridRow(existing);
                    }
                }));

                processedCount++;
            }

            LogMonitor("LISTA MESTRE", $"Participacoes processadas: {processedCount} | total em memoria: {_radarCompras.Count} | ignoradas por ano: {ignoredByYear}");
            if (ignoredYearSamples.Count > 0)
            {
                LogMonitor("LISTA MESTRE", $"Amostra ignoradas por ano: {string.Join(" || ", ignoredYearSamples)}");
            }
            Invoke(new Action(() =>
            {
                ApplyRadarCompraFilter();
                EnsureRadarSelectionForVisibleRows();
                RefreshRadarHighlights();
                ShowLoadingOverlay(false);
                if (processedCount == 0 && ignoredByYear > 0 && _radarCompras.Count == 0)
                {
                    SetRadarOverlay(
                        "Sem compras no recorte",
                        $"Nao encontramos compras a partir de {MinAnoMonitoramento}. Se precisar, ajuste o recorte para incluir historico.",
                        false);
                }
            }));
            if (!_historicoBootstrapExecutado)
            {
                _ = TriggerChatSweepFromRadarAsync("lista-mestre-bootstrap", true);
                _ = TriggerMensagensFeedSweepAsync("lista-mestre-bootstrap", true);
            }
            else
            {
                _ = TriggerMensagensFeedSweepAsync("lista-mestre-incremental", false);
            }
        }
        catch (Exception e)
        {
            LogMonitor("ERRO JSON", "ProcessListaMestreParticipacoes:" + e.Message);
            Invoke(new Action(() => ShowLoadingOverlay(false)));
        }
    }

    private void CoreWebView2_NewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        // Se for o popup chato de aviso do SICAF no Comprasnet, nós simplesmente bloqueamos (Cancelamos a abertura)
        if (e.Uri != null && e.Uri.Contains("comprasnet.gov.br") && e.Uri.Contains("popup"))
        {
            e.Handled = true;
            return;
        }

        // Para outras telas que abrem em nova janela (como editais), redirecionamos pra tela principal do robô
        e.Handled = true;
        webView.CoreWebView2.Navigate(e.Uri);
    }

    private async void InjectTypingScript()
    {
        if (string.IsNullOrEmpty(_savedRobotUser)) return;

        // Feedback visual no terminal/log
        Console.WriteLine($"[ROBOT] Injetando Script de Digitação para: {_savedRobotUser}");

        string script = $@"
            (async function() {{
                console.log('🤖 MOTOR DE DIGITAÇÃO ATIVADO PARA: {_savedRobotUser}');
                
                const isVisible = (el) => {{
                    if (!el) return false;
                    const style = window.getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden') return false;
                    const rect = el.getBoundingClientRect();
                    return (rect.width > 0 && rect.height > 0);
                }};

                const digitarHumano = async (elemento, texto) => {{
                    for (let i = 0; i < texto.length; i++) {{
                        elemento.focus();
                        let char = texto[i];
                        
                        // Eventos de teclado completos para enganar scripts de detecção
                        elemento.dispatchEvent(new KeyboardEvent('keydown', {{ key: char, bubbles: true }}));
                        elemento.value += char;
                        elemento.dispatchEvent(new Event('input', {{ bubbles: true }}));
                        elemento.dispatchEvent(new Event('change', {{ bubbles: true }}));
                        elemento.dispatchEvent(new KeyboardEvent('keyup', {{ key: char, bubbles: true }}));
                        
                        await new Promise(r => setTimeout(r, 10 + Math.random() * 30));
                    }}
                }};

                let isProcessing = false;
                let stepCpf = false;
                let stepSenha = false;

                if (window.typingInterval) clearInterval(window.typingInterval);
                window.typingInterval = setInterval(async function() {{
                    if (isProcessing) return;
                    isProcessing = true;
                    try {{
                        let inputCpf = document.getElementById('accountId') ||
                                       document.getElementById('username') ||
                                       document.querySelector('input[name=""username""], input[name=""email""], input[name=""login""], input[type=""email""], input[placeholder*=""CPF""], input[placeholder*=""CNPJ""], input[placeholder*=""Usu""]');
                        let btnAvancar = document.getElementById('enter-account-id') ||
                                         document.getElementById('next-button') ||
                                         document.getElementById('kc-login') ||
                                         Array.from(document.querySelectorAll('button, input[type=""submit""]')).find(b => {{
                                            let txt = (b.innerText || b.value || '').toUpperCase();
                                            return txt.includes('CONTINUAR') || txt.includes('ENTRAR') || txt.includes('LOGIN') || txt.includes('ACESSAR');
                                         }});
                        
                        let inputSenha = document.getElementById('password') || document.querySelector('input[type=""password""]');
                        let btnEntrar = document.getElementById('login') ||
                                        document.getElementById('submit-button') ||
                                        document.getElementById('kc-login') ||
                                        Array.from(document.querySelectorAll('button, input[type=""submit""]')).find(b => {{
                                            let txt = (b.innerText || b.value || '').toUpperCase();
                                            return txt.includes('ENTRAR') || txt.includes('LOGIN') || txt.includes('ACESSAR') || txt.includes('CONTINUAR');
                                        }});

                        if (!stepCpf && inputCpf && isVisible(inputCpf) && (inputCpf.value === '' || inputCpf.value.length < 11)) {{
                            stepCpf = true; 
                            inputCpf.focus();
                            inputCpf.value = '';
                            await digitarHumano(inputCpf, '{_savedRobotUser}');
                            setTimeout(() => {{ if(btnAvancar) btnAvancar.click(); }}, 600);
                        }}

                        if (!stepSenha && inputSenha && isVisible(inputSenha) && inputSenha.value === '') {{
                            stepSenha = true; 
                            inputSenha.focus();
                            await digitarHumano(inputSenha, '{_savedRobotPass}');
                            setTimeout(() => {{ if(btnEntrar) btnEntrar.click(); }}, 1000); 
                        }}
                    }} catch(e) {{}}
                    finally {{ isProcessing = false; }}
                }}, 800);
            }})();
        ";
        await webView.CoreWebView2.ExecuteScriptAsync(script);
    }

    private void LogRobo(string msg)
    {
        try { System.IO.File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] {msg}\n"); } catch {}
        LogMonitor("ROBO", msg);
    }

    private async Task ResolverHcaptchaViaDomAsync(string instrucao, List<string> imageUrls)
    {
        await ResolverHcaptchaViaDomAsync(webView, instrucao, imageUrls, "COMPRAS.GOV.BR");
    }

    private async Task ResolverHcaptchaViaDomAsync(WebView2? targetBrowser, string instrucao, List<string> imageUrls, string portalLabel)
    {
        try
        {
            if (targetBrowser?.CoreWebView2 == null)
            {
                LogRobo($"[DOM-SOLVER] Browser indisponível para {portalLabel}.");
                return;
            }

            LogRobo($"[DOM-SOLVER] Iniciando em {portalLabel}. Instrução: '{instrucao}' | URLs: {imageUrls.Count}");
            UpdateRobotStatusText("Robô: baixando imagens...");

            // 1. Baixa as 9 imagens e converte para base64 (para enviar ao Gemini)
            using var httpClient = new System.Net.Http.HttpClient();
            httpClient.Timeout = TimeSpan.FromSeconds(15);

            // Monta um grid visual: concatena as imagens lado a lado via HTML canvas para o Gemini ver a grade
            // Por ora, usa a primeira imagem válida + instrução para cada análise
            // Melhor: baixa todas e cria um base64 de cada uma para comparação
            
            var imageBase64List = new List<string>();
            for (int i = 0; i < Math.Min(imageUrls.Count, 9); i++)
            {
                var url = imageUrls[i];
                if (string.IsNullOrEmpty(url)) { imageBase64List.Add(""); continue; }
                try
                {
                    var bytes = await httpClient.GetByteArrayAsync(url);
                    imageBase64List.Add(Convert.ToBase64String(bytes));
                    LogRobo($"[DOM-SOLVER] Imagem {i+1} baixada ({bytes.Length} bytes)");
                }
                catch (Exception ex)
                {
                    LogRobo($"[DOM-SOLVER] Erro baixando imagem {i+1}: {ex.Message}");
                    imageBase64List.Add("");
                }
            }

            // 2. Cria um collage 3x3 via screenshot para mandar ao Gemini
            // Usa screenshot da tela completa (mais confiável que montar manualmente)
            LogRobo("[DOM-SOLVER] Capturando screenshot para análise do Gemini...");
            var captureParams = new JsonObject { ["format"] = "png", ["fromSurface"] = true };
            string devToolsResult = await targetBrowser.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", captureParams.ToJsonString());
            var resultObj = JsonNode.Parse(devToolsResult);
            string base64Screen = resultObj?["data"]?.ToString() ?? "";

            if (string.IsNullOrEmpty(base64Screen))
            {
                LogRobo("[DOM-SOLVER] Screenshot falhou! Abortando.");
                return;
            }

            LogRobo($"[DOM-SOLVER] Screenshot OK. Enviando ao Gemini com instrução: '{instrucao}'");
            UpdateRobotStatusText("Robô: IA analisando captcha...");

            // 3. Envia ao Gemini/OpenRouter com a instrução real
            var _geminiLocal = new GeminiService();
            List<int> indices = await _geminiLocal.AnalisarDesafioAsync(base64Screen, instrucao, _authEmail, _authPass);

            if (indices == null || indices.Count == 0)
            {
                LogRobo("[DOM-SOLVER] IA não retornou índices. Captcha não resolvido.");
                UpdateRobotStatusText("Robô: captcha falhou");
                return;
            }

            LogRobo($"[DOM-SOLVER] IA selecionou imagens: [{string.Join(", ", indices)}]");
            UpdateRobotStatusText($"Robô: clicando {indices.Count} imagens via DOM...");

            // 4. Clica nos elementos corretos pelo aria-label (sem coordenadas!)
            await Task.Delay(300);
            foreach (int idx in indices)
            {
                string clickScript = $@"
                    (function() {{
                        let tasks = document.querySelectorAll('.task');
                        let target = tasks[{idx - 1}];
                        if (target) {{
                            target.click();
                            return 'clicked_' + {idx};
                        }}
                        // Fallback: por aria-label
                        let byLabel = document.querySelector('[aria-label=""Imagem do desafio {idx}""]');
                        if (byLabel) {{ byLabel.click(); return 'clicked_label_{idx}'; }}
                        return 'not_found_{idx}';
                    }})()
                ";
                string clickResult = await targetBrowser.CoreWebView2.ExecuteScriptAsync(clickScript);
                LogRobo($"[DOM-SOLVER] Clique {idx}: {clickResult}");
                await Task.Delay(new Random().Next(400, 800));
            }

            // 5. Clica no botão "Avançar"
            await Task.Delay(600);
            string avancarScript = @"
                (function() {
                    // Procura o botão Avançar/Verificar
                    let btns = document.querySelectorAll('button');
                    for (let b of btns) {
                        let txt = (b.innerText || b.textContent || '').toLowerCase();
                        if (txt.includes('avan') || txt.includes('verif') || txt.includes('next')) {
                            b.click(); return 'ok_' + txt;
                        }
                    }
                    // Fallback: procura por classe
                    let btn = document.querySelector('.button-submit, [class*=verify], .submit-button');
                    if (btn) { btn.click(); return 'ok_class'; }
                    return 'not_found';
                })()
            ";
            string avancarResult = await targetBrowser.CoreWebView2.ExecuteScriptAsync(avancarScript);
            LogRobo($"[DOM-SOLVER] Botão Avançar: {avancarResult}");

            if (avancarResult.Contains("not_found"))
            {
                // Último fallback: CDP click na posição conhecida
                LogRobo("[DOM-SOLVER] Botão não encontrado via JS, usando CDP click (388, 590)");
                await SimularCliqueCDPAsync(targetBrowser, 388, 590);
            }

            LogRobo("[DOM-SOLVER] Captcha submetido com sucesso!");
            UpdateRobotStatusText("Robô: captcha enviado!");
        }
        catch (Exception ex)
        {
            LogRobo($"[DOM-SOLVER] EXCEÇÃO: {ex.GetType().Name} - {ex.Message}");
        }
    }

    private async Task ResolverHcaptchaPorVisaoAsync(int frameX, int frameY, string instrucaoTexto = "")
    {
        await ResolverHcaptchaPorVisaoAsync(webView, frameX, frameY, instrucaoTexto, "COMPRAS.GOV.BR");
    }

    private async Task ResolverHcaptchaPorVisaoAsync(WebView2? targetBrowser, int frameX, int frameY, string instrucaoTexto, string portalLabel)
    {
        if (targetBrowser?.CoreWebView2 == null)
        {
            LogRobo($"[SNIPER] Browser indisponível para {portalLabel}.");
            return;
        }

        for (int fase = 1; fase <= 15; fase++)
        {
            try
            {
                LogRobo($"[SNIPER] Iniciando Fase {fase}...");
            // Aguarda o captcha renderizar completamente
            await Task.Delay(1000);

            LogRobo("[SNIPER] Tirando screenshot da tela inteira...");
            // 1. Tira screenshot da tela INTEIRA
            var captureParams = new JsonObject {
                ["format"] = "png",
                ["fromSurface"] = true
            };
            string devToolsResult = await targetBrowser.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", captureParams.ToJsonString());
            var resultObj = JsonNode.Parse(devToolsResult);
            string base64Image = resultObj?["data"]?.ToString() ?? "";

            if (string.IsNullOrEmpty(base64Image)) { LogRobo("[SNIPER] Screenshot vazio! Abortando."); return; }
            LogRobo($"[SNIPER] Screenshot capturado ({base64Image.Length} chars). Buscando instrução...");

            // 2. Busca a instrução real do captcha na página
            string getInstrucaoScript = @"
                (function() {
                    try {
                        // Tenta pegar o texto do desafio diretamente 
                        let selectors = ['.prompt-text', '.challenge-prompt', '[class*=challenge] h2', '[class*=captcha] h2', '.task-image-wrapper + div h2', '#challenge-instructions'];
                        for(let s of selectors) {
                            let el = document.querySelector(s);
                            if(el && el.innerText.trim()) return el.innerText.trim();
                        }
                        // Tenta via iframes
                        for(let f of document.querySelectorAll('iframe')) {
                            try {
                                for(let s of ['.prompt-text', 'h2', '#challenge-instructions']) {
                                    let el = f.contentDocument?.querySelector(s);
                                    if(el && el.innerText.trim()) return el.innerText.trim();
                                }
                            } catch(e) {}
                        }
                    } catch(e) {}
                    return '';
                })()
            ";
            string instrucaoRaw = await webView.CoreWebView2.ExecuteScriptAsync(getInstrucaoScript);
            // Remove aspas da string JSON retornada
            string instrucao = instrucaoRaw.Trim('"').Replace("\\n", " ").Replace("\\", "");
            if (string.IsNullOrEmpty(instrucao)) instrucao = instrucaoTexto;
            // Se continuar vazia, NÃO injetamos texto genérico. O GeminiService já tem um prompt 
            // pedindo para a IA ler o texto no topo do widget caso a instrução venha vazia.

            LogRobo($"[SNIPER] Instrução a enviar: '{(string.IsNullOrEmpty(instrucao) ? "DELEGAR_LEITURA_VISUAL" : instrucao)}'. Enviando para IA...");
            UpdateRobotStatusText("Robô: IA analisando captcha...");

            // 3. Pede para o Gemini Analisar a imagem COMPLETA + instrução real
            List<int> indices = await _gemini.AnalisarDesafioAsync(base64Image, instrucao, _authEmail, _authPass);

            if (indices == null || indices.Count == 0) {
                LogRobo("[SNIPER] IA não retornou índices. Captcha não resolvido.");
                UpdateRobotStatusText("Robô: captcha falhou");
                return;
            }

            LogRobo($"[SNIPER] IA selecionou imagens: [{string.Join(", ", indices)}]. Clicando...");
            UpdateRobotStatusText($"Robô: clicando {indices.Count} imagens (Fase {fase})...");

            // 4. Calcula a posição EXATA do iframe do hCaptcha dinamicamente na tela (a cada fase, pois ele pode piscar e mover)
            int startX = 77, startY = 177, step = 116; // fallbacks
            double frameL = 0, frameT = 0, frameW = 400, frameH = 600;
            try
            {
                string getIframeRectScript = @"
                    (function() {
                        let iframes = document.querySelectorAll('iframe');
                        for(let i=0; i<iframes.length; i++) {
                            let f = iframes[i];
                            // O hCaptcha challenge geralmente tem src com 'bframe' ou título 'Main content of the hCaptcha'
                            // Pegamos o que tem largura considerável para evitar trackers ocultos
                            if((f.src && (f.src.includes('bframe') || f.src.includes('hcaptcha'))) || f.title.toLowerCase().includes('hcaptcha')) {
                                let rect = f.getBoundingClientRect();
                                if(rect.width > 200 && rect.height > 200) {
                                    return JSON.stringify({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
                                }
                            }
                        }
                        
                        // Fallback se estivermos num segundo nivel
                        let g = document.querySelector('.task-grid')?.ownerDocument?.defaultView?.frameElement;
                        if(g) {
                            let rect = g.getBoundingClientRect();
                            return JSON.stringify({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
                        }
                        return '';
                    })()
                ";
                string jsonRect = await targetBrowser.CoreWebView2.ExecuteScriptAsync(getIframeRectScript);
                jsonRect = jsonRect.Trim('"').Replace("\\", "");
                if (!string.IsNullOrEmpty(jsonRect) && jsonRect != "null")
                {
                    var rect = JsonNode.Parse(jsonRect);
                    frameL = rect?["x"]?.GetValue<double>() ?? 0;
                    frameT = rect?["y"]?.GetValue<double>() ?? 0;
                    frameW = rect?["w"]?.GetValue<double>() ?? 400;
                    frameH = rect?["h"]?.GetValue<double>() ?? 600;
                    
                    LogRobo($"[SNIPER] Fase {fase} | Iframe dinâmico: X:{frameL}, Y:{frameT}, L:{frameW}, A:{frameH}");

                    // hCaptcha layout: margem lateral de ~4% (15px), cabeçalho de ~100px, 3 colunas de 30% da largura original (116px).
                    // Para larguras adaptativas, step = iframeWidth / 3.4
                    step = (int)(frameW / 3.4);
                    startX = (int)frameL + (int)(frameW * 0.05); // margem esquerda
                    startY = (int)frameT + 105; // pula o cabeçalho azul
                }
                else
                {
                    LogRobo($"[SNIPER] Fase {fase} | JS não achou iframe do hCaptcha. Usando fallbacks...");
                    if (frameX != 0 || frameY != 0) { startX = frameX + 15; startY = frameY + 105; step = 116; }
                }
            }
            catch (Exception ex) { LogRobo($"[SNIPER] Fase {fase} | Erro extraindo Iframe rect: {ex.Message}"); }

            foreach (int index in indices)
            {
                int row = (index - 1) / 3;
                int col = (index - 1) % 3;
                int clickX = startX + (col * step) + (step / 2);
                int clickY = startY + (row * step) + (step / 2);

                Console.WriteLine($"[SNIPER] Clicando célula {index} em ({clickX},{clickY})");
                await SimularCliqueCDPAsync(targetBrowser, clickX, clickY);
                await Task.Delay(new Random().Next(300, 700));
            }

            // 5. Sempre clica Avançar via CDP porque o hCaptcha via JS bloqueia cross-origin e shadow DOM.
            int clickAvancarX = (int)(frameL + frameW - 70);
            int clickAvancarY = (int)(frameT + frameH - 45);

            if (clickAvancarX < 50 || clickAvancarY < 50) { 
                clickAvancarX = 388; clickAvancarY = 590; 
            } // default extremo se o rect falhou

            LogRobo($"[SNIPER] Clicando botão Avançar CDP em ({clickAvancarX},{clickAvancarY})...");
            await SimularCliqueCDPAsync(targetBrowser, clickAvancarX, clickAvancarY);

            LogRobo($"[SNIPER] Fase {fase} resolvida! Aguardando resultado da página...");
            
            // Aguardar a animação do Gov.br girar ou atualizar o iframe do hCaptcha
            await Task.Delay(4000); 

            // Verifica se a tela grande do captcha continua aberta na tela (fase 2)
            string checkEndScript = @"
                (function() {
                    let iframes = document.querySelectorAll('iframe');
                    for(let i=0; i<iframes.length; i++) {
                        let f = iframes[i];
                        if((f.src && (f.src.includes('bframe') || f.src.includes('hcaptcha'))) || f.title.toLowerCase().includes('hcaptcha')) {
                            let rect = f.getBoundingClientRect();
                            if(f.style.visibility !== 'hidden' && f.style.opacity !== '0' && rect.height > 200 && rect.width > 200) {
                                return 'mais_fase';
                            }
                        }
                    }
                    // Se não tem iframe grande vísivel = sucesso/fechado
                    return 'acabou';
                })()
            ";
            string endStatus = (await targetBrowser.CoreWebView2.ExecuteScriptAsync(checkEndScript))?.Replace("\"", "");
            if (endStatus == "acabou")
            {
                LogRobo("[SNIPER] Captcha finalizado com sucesso!");
                UpdateRobotStatusText("Robô: captcha enviado!");
                break; // Sai do loop de fases
            }
            else
            {
                LogRobo($"[SNIPER] Captcha exigindo mais 1 fase. Nova fase {fase + 1} em andamento...");
            }
        }
        catch (Exception ex)
        {
            LogRobo($"[SNIPER] EXCEÇÃO Fase {fase}: {ex.GetType().Name} - {ex.Message}");
            break;
        }
        } // fecha o FOR
    } // fecha o método

    private async Task SimularCliqueCDP(int x, int y)
    {
        await SimularCliqueCDPAsync(webView, x, y);
    }

    private async Task SimularCliqueCDPAsync(WebView2? targetBrowser, int x, int y)
    {
        if (targetBrowser?.CoreWebView2 == null) return;

        // Simula MouseDown
        var mouseDownParams = new JsonObject {
            ["type"] = "mousePressed",
            ["x"] = x,
            ["y"] = y,
            ["button"] = "left",
            ["clickCount"] = 1
        };
        await targetBrowser.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", mouseDownParams.ToJsonString());

        // Pequeno delay humano
        await Task.Delay(new Random().Next(50, 150));

        // Simula MouseUp
        var mouseUpParams = new JsonObject {
            ["type"] = "mouseReleased",
            ["x"] = x,
            ["y"] = y,
            ["button"] = "left",
            ["clickCount"] = 1
        };
        await targetBrowser.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", mouseUpParams.ToJsonString());
    }

    private void UpdateRobotStatusText(string text)
    {
        if (InvokeRequired)
        {
            BeginInvoke(new Action<string>(UpdateRobotStatusText), text);
            return;
        }

        tabPageMenuPrata.Text = text;
    }

    private WebView2? ResolvePortalAutomationBrowser(string portalName)
    {
        if (string.Equals(portalName, "COMPRAS.GOV.BR", StringComparison.OrdinalIgnoreCase))
        {
            return webView;
        }

        var adapter = ResolvePortalAdapter(portalName);
        var key = adapter?.PortalName ?? portalName;
        return _portalBrowsers.TryGetValue(key, out var browser) ? browser : null;
    }

    private sealed class RadarMensagemPersistRecord
    {
        public RadarMensagemPersistRecord(RadarCompra compra, RadarMensagem mensagem, string cnpjVinculado)
        {
            AuctionId = compra.AuctionId ?? string.Empty;
            CompraIdentityKey = compra.CompraIdentityKey ?? string.Empty;
            Item = mensagem.Item ?? string.Empty;
            DataHora = mensagem.DataHora ?? string.Empty;
            Remetente = mensagem.Remetente ?? "Sistema";
            Texto = mensagem.Texto ?? string.Empty;
            MessageHash = mensagem.MessageKey ?? string.Empty;
            Lida = mensagem.Lida;
            CitouEmpresa = mensagem.CitouEmpresa;
            CnpjVinculado = cnpjVinculado ?? string.Empty;
        }

        public string AuctionId { get; }
        public string CompraIdentityKey { get; }
        public string Item { get; }
        public string DataHora { get; }
        public string Remetente { get; }
        public string Texto { get; }
        public string MessageHash { get; }
        public bool Lida { get; }
        public bool CitouEmpresa { get; }
        public string CnpjVinculado { get; }
    }
}

public class RadarCompra
{
    public string AuctionId { get; set; } = "";
    public string CompraIdentityKey { get; set; } = "";
    public string Comprador { get; set; } = "";
    public string NumeroCompra { get; set; } = "";
    public string Orgao { get; set; } = "";
    public string Tipo { get; set; } = "Pregão";
    public string Portal { get; set; } = "CN";
    public string UltimaLeitura { get; set; } = "";
    public string Status { get; set; } = "Ativo";
    public bool IsManual { get; set; } = false;
    public string ManualEntryId { get; set; } = "";
    public string MonitorUrl { get; set; } = "";
    public string Itens { get; set; } = "";
    public List<RadarMensagem> Mensagens { get; set; } = new List<RadarMensagem>();
}

public class RadarMensagem
{
    public string Item { get; set; } = "";
    public string DataHora { get; set; } = "";
    public string Remetente { get; set; } = "";
    public string Texto { get; set; } = "";
    public string MessageKey { get; set; } = "";
    public bool Lida { get; set; } = false;
    public bool CitouEmpresa { get; set; } = false;
}
