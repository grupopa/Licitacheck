using System;

namespace Licitacheck_Robot;

internal sealed class MonitorJob
{
    public long Id { get; set; }
    public string Cnpj { get; set; } = string.Empty;
    public string Portal { get; set; } = string.Empty;
    public string Tipo { get; set; } = "Pregão";
    public string Codigo { get; set; } = string.Empty;
    public string Compra { get; set; } = string.Empty;
    public string Comprador { get; set; } = string.Empty;
    public string Itens { get; set; } = string.Empty;
    public string MonitorUrl { get; set; } = string.Empty;
    public bool Ativo { get; set; } = true;
    public string Status { get; set; } = "pending";
    public string Origem { get; set; } = "LOCAL";
    public string PayloadJson { get; set; } = string.Empty;
    public string AssignedAgent { get; set; } = string.Empty;
    public string LastCheckedAt { get; set; } = string.Empty;
    public string LastEventAt { get; set; } = string.Empty;
    public string LastError { get; set; } = string.Empty;
    public string CriadoEm { get; set; } = string.Empty;
    public string AtualizadoEm { get; set; } = string.Empty;

    public bool IsComprasGov =>
        string.Equals(MonitorJobRepository.NormalizePortalKey(Portal), "COMPRAS.GOV.BR", StringComparison.Ordinal);
}
