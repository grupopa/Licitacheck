using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.Sqlite;

namespace Licitacheck_Robot;

internal sealed class MonitorEventPersistenceService
{
    private readonly string _dbPath;

    public MonitorEventPersistenceService(string dbPath)
    {
        _dbPath = dbPath;
    }

    public IReadOnlyList<MonitorEvent> PersistRadarCompatibleEvents(MonitorJob job, IReadOnlyList<MonitorEvent> events)
    {
        if (job == null || events.Count == 0)
        {
            return Array.Empty<MonitorEvent>();
        }

        var persisted = new List<MonitorEvent>();
        using var conn = new SqliteConnection($"Data Source={_dbPath}");
        conn.Open();
        using var tx = conn.BeginTransaction();
        foreach (var monitorEvent in events)
        {
            if (string.IsNullOrWhiteSpace(monitorEvent.Texto))
            {
                continue;
            }

            var hash = string.IsNullOrWhiteSpace(monitorEvent.EventHash)
                ? BuildEventHash(job, monitorEvent)
                : monitorEvent.EventHash;

            using var cmd = conn.CreateCommand();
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
                VALUES ($auctionId, $identityKey, $item, $dataHora, $remetente, $texto, 0, $citouEmpresa, $cnpj, $hash);
            ";
            cmd.Parameters.AddWithValue("$auctionId", string.IsNullOrWhiteSpace(monitorEvent.AuctionId) ? BuildFallbackAuctionId(job) : monitorEvent.AuctionId);
            cmd.Parameters.AddWithValue("$identityKey", string.IsNullOrWhiteSpace(monitorEvent.CompraIdentityKey) ? BuildFallbackIdentityKey(job) : monitorEvent.CompraIdentityKey);
            cmd.Parameters.AddWithValue("$item", monitorEvent.Item ?? string.Empty);
            cmd.Parameters.AddWithValue("$dataHora", monitorEvent.DataHora ?? string.Empty);
            cmd.Parameters.AddWithValue("$remetente", string.IsNullOrWhiteSpace(monitorEvent.Remetente) ? "Sistema" : monitorEvent.Remetente);
            cmd.Parameters.AddWithValue("$texto", monitorEvent.Texto ?? string.Empty);
            cmd.Parameters.AddWithValue("$citouEmpresa", monitorEvent.CitouEmpresa ? 1 : 0);
            cmd.Parameters.AddWithValue("$cnpj", job.Cnpj ?? string.Empty);
            cmd.Parameters.AddWithValue("$hash", hash);
            var affected = cmd.ExecuteNonQuery();
            if (affected > 0)
            {
                monitorEvent.EventHash = hash;
                persisted.Add(monitorEvent);
            }
        }

        tx.Commit();
        return persisted;
    }

    private static string BuildFallbackAuctionId(MonitorJob job)
    {
        return $"MANUAL|{job.Portal}|{job.Id}";
    }

    private static string BuildFallbackIdentityKey(MonitorJob job)
    {
        return $"MANUAL|{job.Portal}|{job.Id}";
    }

    private static string BuildEventHash(MonitorJob job, MonitorEvent monitorEvent)
    {
        var payload = string.Join("|",
            job.Cnpj ?? string.Empty,
            monitorEvent.AuctionId ?? BuildFallbackAuctionId(job),
            monitorEvent.CompraIdentityKey ?? BuildFallbackIdentityKey(job),
            monitorEvent.Item ?? string.Empty,
            monitorEvent.DataHora ?? string.Empty,
            monitorEvent.Remetente ?? string.Empty,
            monitorEvent.Texto ?? string.Empty);

        var bytes = Encoding.UTF8.GetBytes(payload);
        var hash = SHA256.HashData(bytes);
        return Convert.ToHexString(hash);
    }
}
