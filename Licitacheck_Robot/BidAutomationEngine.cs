using System;
using System.Drawing;
using System.Globalization;
using System.Linq;

namespace Licitacheck_Robot;

public enum BidDiscountMode
{
    Value,
    Percent
}

public enum BidRecommendationState
{
    Waiting,
    Ready,
    Leading,
    Blocked,
    Stale,
    Closed
}

public sealed class ComprasGovLotSnapshot
{
    public string AuctionId { get; set; } = "";
    public string ItemNumber { get; set; } = "";
    public string Description { get; set; } = "";
    public string Phase { get; set; } = "";
    public string Situation { get; set; } = "";
    public string PortalStatusLabel { get; set; } = "";
    public string LastSourceUrl { get; set; } = "";
    public double BestBid { get; set; }
    public double MyBid { get; set; }
    public double EstimatedUnitValue { get; set; }
    public double MinimumInterval { get; set; }
    public double Quantity { get; set; }
    public int ParticipantCount { get; set; }
    public bool HasMyBidData { get; set; }
    public DateTime LastSeenAt { get; set; } = DateTime.Now;

    public string Key => $"{AuctionId}:{ItemNumber}";
    public bool IsOpenForBids => string.Equals(Phase, "E", StringComparison.OrdinalIgnoreCase);
}

public sealed class BidOperatorConfig
{
    public double ValueFloor { get; set; }
    public double MinDiscount { get; set; }
    public double MaxDiscount { get; set; }
    public double IntervalOverride { get; set; }
}

public sealed class BidEngineOptions
{
    public BidDiscountMode DiscountMode { get; set; } = BidDiscountMode.Value;
    public int DecimalPlaces { get; set; } = 4;
    public bool Armed { get; set; }
}

public sealed class BidRecommendation
{
    public BidRecommendationState State { get; set; }
    public string Summary { get; set; } = "";
    public double? SuggestedBid { get; set; }
    public Color RowBackColor { get; set; } = Color.White;
    public Color RowForeColor { get; set; } = Color.Black;
}

public static class BidAutomationEngine
{
    private static readonly CultureInfo PtBr = new("pt-BR");

    public static BidRecommendation Evaluate(
        ComprasGovLotSnapshot snapshot,
        BidOperatorConfig config,
        BidEngineOptions options)
    {
        if (DateTime.Now - snapshot.LastSeenAt > TimeSpan.FromSeconds(45))
        {
            return Create(BidRecommendationState.Stale, "Sem pulso recente", Color.LemonChiffon);
        }

        if (!snapshot.IsOpenForBids)
        {
            var summary = string.IsNullOrWhiteSpace(snapshot.PortalStatusLabel)
                ? "Fora da disputa"
                : snapshot.PortalStatusLabel;
            return Create(BidRecommendationState.Closed, summary, Color.Gainsboro);
        }

        if (snapshot.BestBid <= 0)
        {
            return Create(BidRecommendationState.Waiting, "Aguardando melhor lance", Color.LemonChiffon);
        }

        if (config.ValueFloor <= 0)
        {
            return Create(BidRecommendationState.Waiting, "Defina o valor minimo", Color.LemonChiffon);
        }

        if (snapshot.BestBid <= config.ValueFloor)
        {
            return Create(BidRecommendationState.Blocked, "Mercado ja bateu no piso", Color.MistyRose);
        }

        if (snapshot.HasMyBidData && NearlyEqual(snapshot.MyBid, snapshot.BestBid, options.DecimalPlaces))
        {
            return Create(BidRecommendationState.Leading, "Voce esta liderando", Color.Honeydew);
        }

        var interval = config.IntervalOverride > 0
            ? config.IntervalOverride
            : snapshot.MinimumInterval;

        interval = Math.Max(interval, Math.Pow(10, -options.DecimalPlaces));

        var minDelta = Math.Max(interval, ConvertDiscount(config.MinDiscount, snapshot.BestBid, options.DiscountMode));
        var maxDelta = ConvertDiscount(config.MaxDiscount, snapshot.BestBid, options.DiscountMode);

        if (maxDelta > 0 && maxDelta < minDelta)
        {
            return Create(BidRecommendationState.Blocked, "Desconto max menor que o minimo", Color.MistyRose);
        }

        var chosenDelta = minDelta;
        if (maxDelta > 0)
        {
            chosenDelta = Math.Min(chosenDelta, maxDelta);
            chosenDelta = Math.Max(chosenDelta, interval);
        }

        var nextBid = RoundDown(snapshot.BestBid - chosenDelta, options.DecimalPlaces);
        if (nextBid < config.ValueFloor)
        {
            nextBid = RoundDown(config.ValueFloor, options.DecimalPlaces);
        }

        if (nextBid >= snapshot.BestBid)
        {
            return Create(BidRecommendationState.Blocked, "Intervalo invalido para baixar", Color.MistyRose);
        }

        if (snapshot.HasMyBidData && snapshot.MyBid > 0 && snapshot.MyBid <= nextBid)
        {
            return Create(BidRecommendationState.Waiting, "Seu lance ja esta posicionado", Color.LemonChiffon);
        }

        var prefix = options.Armed ? "Armado" : "Previa";
        var resumo = $"{prefix}: {FormatCurrency(nextBid, options.DecimalPlaces)}";
        return Create(BidRecommendationState.Ready, resumo, Color.Honeydew, nextBid);
    }

    public static string FormatCurrency(double value, int decimalPlaces)
    {
        return value.ToString($"C{decimalPlaces}", PtBr);
    }

    public static string FormatEditorNumber(double value, int decimalPlaces)
    {
        if (value <= 0)
        {
            return "";
        }

        return value.ToString($"N{decimalPlaces}", PtBr);
    }

    public static bool TryParseEditorNumber(string? raw, out double value)
    {
        value = 0;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return false;
        }

        var cleaned = new string(raw
            .Trim()
            .Where(c => char.IsDigit(c) || c == ',' || c == '.' || c == '-')
            .ToArray());

        if (string.IsNullOrWhiteSpace(cleaned))
        {
            return false;
        }

        var lastComma = cleaned.LastIndexOf(',');
        var lastDot = cleaned.LastIndexOf('.');

        if (lastComma >= 0 && lastDot >= 0)
        {
            if (lastComma > lastDot)
            {
                cleaned = cleaned.Replace(".", "");
                cleaned = cleaned.Replace(",", ".");
            }
            else
            {
                cleaned = cleaned.Replace(",", "");
            }
        }
        else if (lastComma >= 0)
        {
            cleaned = ReplaceLast(cleaned, ',', '.');
            cleaned = cleaned.Replace(",", "");
        }
        else if (cleaned.Count(c => c == '.') > 1)
        {
            cleaned = ReplaceLast(cleaned, '.', '#');
            cleaned = cleaned.Replace(".", "");
            cleaned = cleaned.Replace('#', '.');
        }

        return double.TryParse(
            cleaned,
            NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign,
            CultureInfo.InvariantCulture,
            out value);
    }

    public static double RoundDown(double value, int decimalPlaces)
    {
        var factor = Math.Pow(10, decimalPlaces);
        return Math.Floor(value * factor) / factor;
    }

    private static double ConvertDiscount(double configuredValue, double bestBid, BidDiscountMode mode)
    {
        if (configuredValue <= 0)
        {
            return 0;
        }

        return mode == BidDiscountMode.Percent
            ? bestBid * (configuredValue / 100d)
            : configuredValue;
    }

    private static bool NearlyEqual(double a, double b, int decimalPlaces)
    {
        var tolerance = Math.Pow(10, -decimalPlaces);
        return Math.Abs(a - b) <= tolerance;
    }

    private static BidRecommendation Create(
        BidRecommendationState state,
        string summary,
        Color backColor,
        double? suggestedBid = null)
    {
        return new BidRecommendation
        {
            State = state,
            Summary = summary,
            SuggestedBid = suggestedBid,
            RowBackColor = backColor,
            RowForeColor = Color.Black,
        };
    }

    private static string ReplaceLast(string input, char oldChar, char newChar)
    {
        var idx = input.LastIndexOf(oldChar);
        if (idx < 0)
        {
            return input;
        }

        var chars = input.ToCharArray();
        chars[idx] = newChar;
        return new string(chars);
    }
}
