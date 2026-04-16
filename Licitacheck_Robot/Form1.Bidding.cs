using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace Licitacheck_Robot;

public partial class Form1
{
    private readonly Dictionary<string, ComprasGovLotSnapshot> _comprasGovLotSnapshots = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, BidOperatorConfig> _comprasGovLotConfigs = new(StringComparer.OrdinalIgnoreCase);
    private readonly System.Windows.Forms.Timer _bidAutomationTimer = new() { Interval = 2500 };
    private bool _bidEngineArmed;
    private string _currentComprasGovAuctionId = "";

    private readonly Dictionary<string, DataGridView> _auctionGrids = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _armedAuctions = new();

    private void InitializeBidAutomation()
    {
        _bidAutomationTimer.Tick += BidAutomationTimer_Tick;
        // The default gridDisputas from Designer will be hidden or removed
        if (tabControlMain.TabPages.Contains(tabPageDisputa)) {
            tabControlMain.TabPages.Remove(tabPageDisputa);
        }
    }

    private void ToggleAuctionBidding(string auctionId, Button btnStart)
    {
        if (_armedAuctions.Contains(auctionId))
        {
            _armedAuctions.Remove(auctionId);
            btnStart.Text = "Iniciar Lances";
            btnStart.BackColor = Color.Firebrick;
        }
        else
        {
            _armedAuctions.Add(auctionId);
            btnStart.Text = "Parar Lances";
            btnStart.BackColor = Color.DarkGreen;
            _bidAutomationTimer.Start();
        }
        UpdateBidEngineButtonUi();
    }

    private void gridPregoes_CellDoubleClick(object sender, DataGridViewCellEventArgs e)
    {
        if (e.RowIndex < 0) return;
        var id = gridPregoes.Rows[e.RowIndex].Cells["colPregId"].Value?.ToString();
        var orgao = gridPregoes.Rows[e.RowIndex].Cells["colPregOrgao"].Value?.ToString() ?? "";

        if (string.IsNullOrEmpty(id)) return;

        string tabName = $"tabDisputa_{id.Replace("/", "_")}";
        foreach (TabPage t in tabControlMain.TabPages)
        {
            if (t.Name == tabName)
            {
                tabControlMain.SelectedTab = t;
                return;
            }
        }

        TabPage newTab = new TabPage();
        newTab.Name = tabName;
        newTab.Text = $"Pregão {id}";

        DataGridView newGrid = new DataGridView();
        newGrid.AllowUserToAddRows = false;
        newGrid.AllowUserToDeleteRows = false;
        newGrid.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.AutoSize;
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispItem", HeaderText = "Item", Width = 50, ReadOnly = true });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispObjeto", HeaderText = "Descrição", Width = 200, ReadOnly = true });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispMelhor", HeaderText = "Melhor Lance", Width = 110, ReadOnly = true });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispMinha", HeaderText = "Meu Lance", Width = 110, ReadOnly = true });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispValorMinimo", HeaderText = "Valor Mínimo", Width = 110 });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispDescontoMin", HeaderText = "Desconto Min.", Width = 105 });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispDescontoMax", HeaderText = "Desconto Máx.", Width = 105 });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispIntervaloMin", HeaderText = "Intervalo Min.", Width = 105 });
        newGrid.Columns.Add(new DataGridViewTextBoxColumn() { Name = "colDispStatus", HeaderText = "Situação", Width = 280, ReadOnly = true });
        
        newGrid.Dock = DockStyle.Fill;
        newGrid.SelectionMode = DataGridViewSelectionMode.FullRowSelect;
        newGrid.MultiSelect = false;
        newGrid.CellEndEdit += gridDisputas_CellEndEdit;
        newGrid.Tag = id; // Store exact auctionId in Tag

        _auctionGrids[id] = newGrid;
        newTab.Controls.Add(newGrid);

        Button btnStart = new Button() { Text = "Iniciar Lances", BackColor = Color.Firebrick, ForeColor = Color.White, Width = 120, Height = 30, Top = 5, Left = 5 };
        btnStart.Click += (s, ev) => ToggleAuctionBidding(id, btnStart);

        Panel pnl = new Panel() { Dock = DockStyle.Top, Height = 40, BackColor = Color.LightGray };
        pnl.Controls.Add(btnStart);

        newTab.Controls.Add(pnl);
        newGrid.BringToFront(); 

        tabControlMain.TabPages.Add(newTab);
        tabControlMain.SelectedTab = newTab;

        RefreshDisputaGridFromSnapshots();
    }

    private void BidAutomationTimer_Tick(object? sender, EventArgs e)
    {
        RefreshDisputaGridFromSnapshots();
    }

    private void gridDisputas_CellEndEdit(object? sender, DataGridViewCellEventArgs e)
    {
        if (sender is DataGridView grid) {
            CaptureDisputaGridConfigsFromUi(grid);
        }
        RefreshDisputaGridFromSnapshots();
    }

    private void UpdateBidEngineButtonUi()
    {
        // Handled directly inside ToggleAuctionBidding per tab now
    }

    private void ProcessComprasGovLotPayload(string requestUrl, string payload)
    {
        if (string.IsNullOrWhiteSpace(payload))
        {
            return;
        }

        JsonNode? parsedPayload;
        try
        {
            parsedPayload = JsonNode.Parse(payload);
        }
        catch
        {
            return;
        }

        var lotsArray = parsedPayload?.AsArray();
        if (lotsArray == null)
        {
            return;
        }

        var auctionId = ExtractAuctionIdFromUrl(requestUrl);
        var routeKind = ClassifyComprasGovRoute(requestUrl);

        if ((routeKind == ComprasGovRouteKind.MainItems || routeKind == ComprasGovRouteKind.ParticipationItems) &&
            !string.IsNullOrWhiteSpace(auctionId))
        {
            SetCurrentAuction(auctionId);
        }

        var changed = false;
        foreach (var lotNode in lotsArray.OfType<JsonObject>())
        {
            changed |= UpsertComprasGovSnapshot(lotNode, auctionId, requestUrl);
        }

        if (changed)
        {
            RefreshDisputaGridFromSnapshots();
        }
    }

    private void UpdateIntervalFromSpy(string itemNumber, string intervaloText)
    {
        if (string.IsNullOrWhiteSpace(itemNumber))
        {
            return;
        }

        var key = BuildLotKey(_currentComprasGovAuctionId, itemNumber);
        if (!_comprasGovLotSnapshots.TryGetValue(key, out var snapshot))
        {
            return;
        }

        if (BidAutomationEngine.TryParseEditorNumber(intervaloText, out var intervalValue) && intervalValue > 0)
        {
            snapshot.MinimumInterval = intervalValue;
            EnsureDefaultConfig(snapshot);
            RefreshDisputaGridFromSnapshots();
        }
    }

    private void ProcessComprasGovAuctionsPayload(string requestUrl, string payload)
    {
        try {
            var json = JsonNode.Parse(payload);
            var array = json?["content"]?.AsArray() ?? json?.AsArray();
            if (array == null) return;
            
            foreach (var item in array.OfType<JsonObject>()) {
                string nrUasg = item["codigoUasg"]?.ToString() ?? item["uasg"]?.ToString() ?? "";
                string nrPregao = item["numero"]?.ToString() ?? item["numeroCompra"]?.ToString() ?? "";
                string idStr = string.IsNullOrEmpty(nrUasg) ? nrPregao : $"{nrUasg}/{nrPregao}";
                
                string portalId = item["id"]?.ToString() ?? item["numeroControle"]?.ToString() ?? idStr;
                string orgao = item["nomeOrgao"]?.ToString() ?? item["orgao"]?.ToString() ?? "";
                string sit = item["situacao"]?.ToString() ?? item["fase"]?.ToString() ?? "";
                string dataAb = item["dataAbertura"]?.ToString() ?? item["dataInicio"]?.ToString() ?? "";
                
                bool found = false;
                foreach (DataGridViewRow row in gridPregoes.Rows) {
                    if (row.Cells["colPregId"].Value?.ToString() == portalId) {
                        row.Cells["colPregSit"].Value = sit;
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    gridPregoes.Rows.Add("COMPRAS.GOV.BR", portalId, orgao, dataAb, sit);
                }
            }
        } catch { }
    }

    private void RefreshDisputaGridFromSnapshots()
    {
        foreach (var kvp in _auctionGrids)
        {
            var auctionId = kvp.Key;
            var grid = kvp.Value;
            
            if (grid.IsCurrentCellInEditMode) continue;
            CaptureDisputaGridConfigsFromUi(grid);

            var bidOptions = GetBidEngineOptions(auctionId);
            var rows = _comprasGovLotSnapshots.Values
                .Where(s => s.AuctionId == auctionId)
                .OrderBy(s => ParseItemOrdering(s.ItemNumber))
                .ThenBy(s => s.ItemNumber)
                .ToList();

            grid.Rows.Clear();

            foreach (var snapshot in rows)
            {
                var config = GetOrCreateConfig(snapshot);
                var recommendation = BidAutomationEngine.Evaluate(snapshot, config, bidOptions);
                var statusText = string.IsNullOrWhiteSpace(snapshot.PortalStatusLabel)
                    ? recommendation.Summary
                    : $"{snapshot.PortalStatusLabel} | {recommendation.Summary}";

                var rowIndex = grid.Rows.Add(
                    snapshot.ItemNumber,
                    snapshot.Description,
                    snapshot.BestBid > 0 ? BidAutomationEngine.FormatCurrency(snapshot.BestBid, bidOptions.DecimalPlaces) : "",
                    snapshot.HasMyBidData ? BidAutomationEngine.FormatCurrency(snapshot.MyBid, bidOptions.DecimalPlaces) : "",
                    BidAutomationEngine.FormatEditorNumber(config.ValueFloor, bidOptions.DecimalPlaces),
                    BidAutomationEngine.FormatEditorNumber(config.MinDiscount, bidOptions.DecimalPlaces),
                    BidAutomationEngine.FormatEditorNumber(config.MaxDiscount, bidOptions.DecimalPlaces),
                    BidAutomationEngine.FormatEditorNumber(config.IntervalOverride > 0 ? config.IntervalOverride : snapshot.MinimumInterval, bidOptions.DecimalPlaces),
                    statusText);

                var row = grid.Rows[rowIndex];
                row.Tag = snapshot.Key;
                row.DefaultCellStyle.BackColor = recommendation.RowBackColor;
                row.DefaultCellStyle.ForeColor = recommendation.RowForeColor;
            }
        }
    }

    private void CaptureDisputaGridConfigsFromUi(DataGridView grid)
    {
        string auctionId = grid.Tag?.ToString() ?? "";
        foreach (DataGridViewRow row in grid.Rows)
        {
            var key = row.Tag?.ToString();
            if (string.IsNullOrWhiteSpace(key))
            {
                var itemNumber = row.Cells["colDispItem"].Value?.ToString() ?? "";
                key = BuildLotKey(auctionId, itemNumber);
            }

            if (string.IsNullOrWhiteSpace(key))
            {
                continue;
            }

            _comprasGovLotConfigs[key] = new BidOperatorConfig
            {
                ValueFloor = ParseGridCellNumber(row, grid.Columns["colDispValorMinimo"].Index),
                MinDiscount = ParseGridCellNumber(row, grid.Columns["colDispDescontoMin"].Index),
                MaxDiscount = ParseGridCellNumber(row, grid.Columns["colDispDescontoMax"].Index),
                IntervalOverride = ParseGridCellNumber(row, grid.Columns["colDispIntervaloMin"].Index),
            };
        }
    }

    private BidOperatorConfig GetOrCreateConfig(ComprasGovLotSnapshot snapshot)
    {
        if (_comprasGovLotConfigs.TryGetValue(snapshot.Key, out var config))
        {
            return config;
        }

        config = new BidOperatorConfig();
        _comprasGovLotConfigs[snapshot.Key] = config;
        EnsureDefaultConfig(snapshot);
        return _comprasGovLotConfigs[snapshot.Key];
    }

    private void EnsureDefaultConfig(ComprasGovLotSnapshot snapshot)
    {
        if (!_comprasGovLotConfigs.TryGetValue(snapshot.Key, out var config))
        {
            config = new BidOperatorConfig();
            _comprasGovLotConfigs[snapshot.Key] = config;
        }

        if (config.MinDiscount <= 0)
        {
            config.MinDiscount = snapshot.MinimumInterval > 0 ? snapshot.MinimumInterval : 0.01;
        }

        if (config.IntervalOverride <= 0 && snapshot.MinimumInterval > 0)
        {
            config.IntervalOverride = snapshot.MinimumInterval;
        }
    }

    private bool UpsertComprasGovSnapshot(JsonObject lot, string auctionId, string requestUrl)
    {
        var itemNumber =
            lot["numero"]?.ToString() ??
            lot["numeroItem"]?.ToString() ??
            lot["item"]?.ToString() ??
            "";

        if (string.IsNullOrWhiteSpace(itemNumber))
        {
            return false;
        }

        var key = BuildLotKey(auctionId, itemNumber);
        if (!_comprasGovLotSnapshots.TryGetValue(key, out var snapshot))
        {
            snapshot = new ComprasGovLotSnapshot
            {
                AuctionId = auctionId,
                ItemNumber = itemNumber,
            };
            _comprasGovLotSnapshots[key] = snapshot;
        }

        snapshot.Description =
            lot["descricao"]?.ToString() ??
            lot["lotDescription"]?.ToString() ??
            snapshot.Description;

        snapshot.Phase = lot["fase"]?.ToString() ?? snapshot.Phase;
        snapshot.Situation = lot["situacao"]?.ToString() ?? snapshot.Situation;
        snapshot.PortalStatusLabel = FormatPortalStatus(snapshot.Phase, snapshot.Situation);
        snapshot.LastSourceUrl = requestUrl;
        snapshot.LastSeenAt = DateTime.Now;

        snapshot.BestBid = PreferPositive(snapshot.BestBid, ReadJsonNumber(lot["melhorValorUnitario"]));
        snapshot.EstimatedUnitValue = PreferPositive(snapshot.EstimatedUnitValue, ReadJsonNumber(lot["valorEstimadoUnitario"]));
        snapshot.EstimatedUnitValue = PreferPositive(snapshot.EstimatedUnitValue, ReadJsonNumber(lot["valorEstimado"]));
        snapshot.MinimumInterval = PreferPositive(snapshot.MinimumInterval, ReadJsonNumber(lot["intervaloMinimoEntreLances"]));
        snapshot.MinimumInterval = PreferPositive(snapshot.MinimumInterval, ReadJsonNumber(lot["valorIntervaloMinimoLances"]));
        snapshot.MinimumInterval = PreferPositive(snapshot.MinimumInterval, ReadJsonNumber(lot["bidAmountDifference"]));
        snapshot.Quantity = PreferPositive(snapshot.Quantity, ReadJsonNumber(lot["quantidadeSolicitada"]));

        var participantCount = (int)(ReadJsonNumber(lot["qtdeParticipantes"]) ?? 0);
        if (participantCount > 0)
        {
            snapshot.ParticipantCount = participantCount;
        }

        var propostaItem = lot["propostaItem"] as JsonObject;
        if (propostaItem != null)
        {
            snapshot.Quantity = PreferPositive(snapshot.Quantity, ReadJsonNumber(propostaItem["quantidadeOfertada"]));

            var myBid =
                ReadJsonNumber(propostaItem["valores"]?["valorPropostaInicialOuLances"]?["valorCalculado"]?["valorUnitario"]) ??
                ReadJsonNumber(propostaItem["valores"]?["valorPropostaInicialOuLances"]?["valorInformado"]) ??
                ReadJsonNumber(propostaItem["valores"]?["valorPropostaInicial"]?["valorCalculado"]?["valorUnitario"]) ??
                ReadJsonNumber(propostaItem["valores"]?["valorPropostaInicial"]?["valorInformado"]);

            if (myBid.HasValue && myBid.Value > 0)
            {
                snapshot.MyBid = myBid.Value;
                snapshot.HasMyBidData = true;
            }
        }

        EnsureDefaultConfig(snapshot);
        return true;
    }

    private BidEngineOptions GetBidEngineOptions(string auctionId)
    {
        return new BidEngineOptions
        {
            Armed = _armedAuctions.Contains(auctionId),
            DiscountMode = BidDiscountMode.Percent, // Or retrieve from custom per GUI control if needed
            DecimalPlaces = 4,
        };
    }

    private void SetCurrentAuction(string auctionId)
    {
        if (string.Equals(_currentComprasGovAuctionId, auctionId, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        _currentComprasGovAuctionId = auctionId;
    }

    private static string BuildLotKey(string auctionId, string itemNumber)
    {
        return $"{auctionId}:{itemNumber}";
    }

    private static string ExtractAuctionIdFromUrl(string requestUrl)
    {
        if (string.IsNullOrWhiteSpace(requestUrl))
        {
            return "";
        }

        var match = Regex.Match(requestUrl, @"/compras/([^/?]+)/", RegexOptions.IgnoreCase);
        return match.Success ? match.Groups[1].Value : "";
    }

    private static ComprasGovRouteKind ClassifyComprasGovRoute(string requestUrl)
    {
        if (requestUrl.Contains("/propostas-iniciais", StringComparison.OrdinalIgnoreCase))
        {
            return ComprasGovRouteKind.InitialProposals;
        }

        if (requestUrl.Contains("/participacoes/", StringComparison.OrdinalIgnoreCase) &&
            requestUrl.Contains("/propostas", StringComparison.OrdinalIgnoreCase))
        {
            return ComprasGovRouteKind.ParticipationItems;
        }

        if (requestUrl.Contains("/itens", StringComparison.OrdinalIgnoreCase))
        {
            return ComprasGovRouteKind.MainItems;
        }

        return ComprasGovRouteKind.Unknown;
    }

    private static string FormatPortalStatus(string phase, string situation)
    {
        if (string.Equals(phase, "E", StringComparison.OrdinalIgnoreCase))
        {
            return "Em disputa";
        }

        if (string.Equals(phase, "H", StringComparison.OrdinalIgnoreCase))
        {
            return "Homologado";
        }

        if (string.Equals(phase, "A", StringComparison.OrdinalIgnoreCase))
        {
            return "Aberto";
        }

        return $"Fase {phase} / Sit. {situation}".Trim();
    }

    private static double ParseGridCellNumber(DataGridViewRow row, int cellIndex)
    {
        var raw = row.Cells[cellIndex].Value?.ToString();
        return BidAutomationEngine.TryParseEditorNumber(raw, out var value) ? value : 0;
    }

    private static double? ReadJsonNumber(JsonNode? node)
    {
        if (node == null)
        {
            return null;
        }

        return BidAutomationEngine.TryParseEditorNumber(node.ToString(), out var value)
            ? value
            : null;
    }

    private static double PreferPositive(double currentValue, double? candidate)
    {
        if (candidate.HasValue && candidate.Value > 0)
        {
            return candidate.Value;
        }

        return currentValue;
    }

    private static int ParseItemOrdering(string itemNumber)
    {
        return int.TryParse(itemNumber, out var numeric) ? numeric : int.MaxValue;
    }
}

internal enum ComprasGovRouteKind
{
    Unknown,
    MainItems,
    ParticipationItems,
    InitialProposals,
}
