using System;
using System.Collections.Generic;
using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Licitacheck_Robot;

internal sealed class MonitorJobRepository
{
    private readonly string _dbPath;

    public MonitorJobRepository(string dbPath)
    {
        _dbPath = dbPath;
    }

    public void EnsureSchema()
    {
        using var conn = OpenConnection();

        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN status TEXT DEFAULT 'pending';");
        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN origem TEXT DEFAULT 'LOCAL';");
        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN payload_json TEXT DEFAULT '';");
        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN assigned_agent TEXT DEFAULT '';");
        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN last_checked_at TEXT DEFAULT '';");
        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN last_event_at TEXT DEFAULT '';");
        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN last_error TEXT DEFAULT '';");
        TryAlter(conn, "ALTER TABLE tbl_compras_monitoradas ADD COLUMN atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP;");

        NormalizeLegacyRows(conn);
    }

    public List<MonitorJob> LoadActiveNonComprasJobs(string? cnpj = null, bool includeComprasGov = false)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            SELECT
                id,
                COALESCE(cnpj, ''),
                COALESCE(portal, ''),
                COALESCE(tipo, 'Pregão'),
                COALESCE(codigo, ''),
                COALESCE(compra, ''),
                COALESCE(comprador, ''),
                COALESCE(itens, ''),
                COALESCE(monitor_url, ''),
                COALESCE(ativo, 1),
                COALESCE(status, 'pending'),
                COALESCE(origem, 'LOCAL'),
                COALESCE(payload_json, ''),
                COALESCE(assigned_agent, ''),
                COALESCE(last_checked_at, ''),
                COALESCE(last_event_at, ''),
                COALESCE(last_error, ''),
                COALESCE(criado_em, ''),
                COALESCE(atualizado_em, '')
            FROM tbl_compras_monitoradas
            WHERE COALESCE(ativo, 1) = 1
              AND (
                    $includeComprasGov = 1
                    OR (
                        UPPER(TRIM(COALESCE(portal, ''))) <> 'COMPRAS.GOV.BR'
                        AND UPPER(TRIM(COALESCE(portal, ''))) <> 'COMPRAS GOV'
                        AND UPPER(TRIM(COALESCE(portal, ''))) <> 'COMPRASNET'
                    )
                  )
              AND ($cnpj = '' OR COALESCE(cnpj, '') = $cnpj)
            ORDER BY portal, compra, codigo, id;
        ";
        cmd.Parameters.AddWithValue("$cnpj", cnpj ?? string.Empty);
        cmd.Parameters.AddWithValue("$includeComprasGov", includeComprasGov ? 1 : 0);

        return ReadJobs(cmd);
    }

    public List<MonitorJob> LoadJobsByPortal(string portal, string? cnpj = null)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            SELECT
                id,
                COALESCE(cnpj, ''),
                COALESCE(portal, ''),
                COALESCE(tipo, 'Pregão'),
                COALESCE(codigo, ''),
                COALESCE(compra, ''),
                COALESCE(comprador, ''),
                COALESCE(itens, ''),
                COALESCE(monitor_url, ''),
                COALESCE(ativo, 1),
                COALESCE(status, 'pending'),
                COALESCE(origem, 'LOCAL'),
                COALESCE(payload_json, ''),
                COALESCE(assigned_agent, ''),
                COALESCE(last_checked_at, ''),
                COALESCE(last_event_at, ''),
                COALESCE(last_error, ''),
                COALESCE(criado_em, ''),
                COALESCE(atualizado_em, '')
            FROM tbl_compras_monitoradas
            WHERE COALESCE(ativo, 1) = 1
              AND UPPER(TRIM(COALESCE(portal, ''))) = UPPER($portal)
              AND ($cnpj = '' OR COALESCE(cnpj, '') = $cnpj)
            ORDER BY compra, codigo, id;
        ";
        cmd.Parameters.AddWithValue("$portal", portal ?? string.Empty);
        cmd.Parameters.AddWithValue("$cnpj", cnpj ?? string.Empty);

        return ReadJobs(cmd);
    }

    public long SaveJob(MonitorJob job)
    {
        using var conn = OpenConnection();
        EnsureSchema();

        using var cmd = conn.CreateCommand();
        if (job.Id <= 0)
        {
            cmd.CommandText = @"
                INSERT INTO tbl_compras_monitoradas (
                    cnpj, portal, tipo, codigo, compra, comprador, itens, monitor_url, ativo,
                    status, origem, payload_json, assigned_agent, last_checked_at, last_event_at,
                    last_error, atualizado_em
                )
                VALUES (
                    $cnpj, $portal, $tipo, $codigo, $compra, $comprador, $itens, $monitorUrl, $ativo,
                    $status, $origem, $payloadJson, $assignedAgent, $lastCheckedAt, $lastEventAt,
                    $lastError, CURRENT_TIMESTAMP
                );
                SELECT last_insert_rowid();
            ";
        }
        else
        {
            cmd.CommandText = @"
                UPDATE tbl_compras_monitoradas
                SET cnpj = $cnpj,
                    portal = $portal,
                    tipo = $tipo,
                    codigo = $codigo,
                    compra = $compra,
                    comprador = $comprador,
                    itens = $itens,
                    monitor_url = $monitorUrl,
                    ativo = $ativo,
                    status = $status,
                    origem = $origem,
                    payload_json = $payloadJson,
                    assigned_agent = $assignedAgent,
                    last_checked_at = $lastCheckedAt,
                    last_event_at = $lastEventAt,
                    last_error = $lastError,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = $id;
                SELECT $id;
            ";
            cmd.Parameters.AddWithValue("$id", job.Id);
        }

        BindJob(cmd, job);
        var result = cmd.ExecuteScalar();
        job.Id = Convert.ToInt64(result, CultureInfo.InvariantCulture);
        return job.Id;
    }

    public void UpdateJobStatus(long jobId, string status, string? assignedAgent = null)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE tbl_compras_monitoradas
            SET status = $status,
                assigned_agent = COALESCE($assignedAgent, assigned_agent),
                atualizado_em = CURRENT_TIMESTAMP
            WHERE id = $id;
        ";
        cmd.Parameters.AddWithValue("$id", jobId);
        cmd.Parameters.AddWithValue("$status", status ?? "pending");
        cmd.Parameters.AddWithValue("$assignedAgent", (object?)assignedAgent ?? DBNull.Value);
        cmd.ExecuteNonQuery();
    }

    public void UpdateJobHeartbeat(long jobId, string assignedAgent)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE tbl_compras_monitoradas
            SET assigned_agent = $assignedAgent,
                last_checked_at = CURRENT_TIMESTAMP,
                atualizado_em = CURRENT_TIMESTAMP
            WHERE id = $id;
        ";
        cmd.Parameters.AddWithValue("$id", jobId);
        cmd.Parameters.AddWithValue("$assignedAgent", assignedAgent ?? string.Empty);
        cmd.ExecuteNonQuery();
    }

    public void UpdateJobLastCheck(long jobId)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE tbl_compras_monitoradas
            SET last_checked_at = CURRENT_TIMESTAMP,
                atualizado_em = CURRENT_TIMESTAMP
            WHERE id = $id;
        ";
        cmd.Parameters.AddWithValue("$id", jobId);
        cmd.ExecuteNonQuery();
    }

    public void UpdateJobLastEvent(long jobId)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE tbl_compras_monitoradas
            SET last_event_at = CURRENT_TIMESTAMP,
                atualizado_em = CURRENT_TIMESTAMP
            WHERE id = $id;
        ";
        cmd.Parameters.AddWithValue("$id", jobId);
        cmd.ExecuteNonQuery();
    }

    public void UpdateJobError(long jobId, string error)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE tbl_compras_monitoradas
            SET last_error = $error,
                status = 'error',
                atualizado_em = CURRENT_TIMESTAMP
            WHERE id = $id;
        ";
        cmd.Parameters.AddWithValue("$id", jobId);
        cmd.Parameters.AddWithValue("$error", error ?? string.Empty);
        cmd.ExecuteNonQuery();
    }

    public void NormalizeLegacyRows()
    {
        using var conn = OpenConnection();
        NormalizeLegacyRows(conn);
    }

    internal static string NormalizePortalKey(string? portal)
    {
        return (portal ?? string.Empty)
            .Trim()
            .ToUpperInvariant()
            .Replace("Á", "A")
            .Replace("Ã", "A")
            .Replace("Â", "A")
            .Replace("É", "E")
            .Replace("Ê", "E")
            .Replace("Í", "I")
            .Replace("Ó", "O")
            .Replace("Ô", "O")
            .Replace("Õ", "O")
            .Replace("Ú", "U")
            .Replace("Ç", "C");
    }

    private SqliteConnection OpenConnection()
    {
        var conn = new SqliteConnection($"Data Source={_dbPath}");
        conn.Open();
        return conn;
    }

    private static void TryAlter(SqliteConnection conn, string sql)
    {
        try
        {
            using var cmd = conn.CreateCommand();
            cmd.CommandText = sql;
            cmd.ExecuteNonQuery();
        }
        catch
        {
        }
    }

    private static void NormalizeLegacyRows(SqliteConnection conn)
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE tbl_compras_monitoradas
            SET status = CASE
                    WHEN TRIM(COALESCE(status, '')) = '' THEN 'pending'
                    ELSE status
                END,
                origem = CASE
                    WHEN TRIM(COALESCE(origem, '')) = '' THEN 'LOCAL'
                    ELSE origem
                END,
                payload_json = COALESCE(payload_json, ''),
                assigned_agent = COALESCE(assigned_agent, ''),
                last_checked_at = COALESCE(last_checked_at, ''),
                last_event_at = COALESCE(last_event_at, ''),
                last_error = COALESCE(last_error, ''),
                atualizado_em = CASE
                    WHEN TRIM(COALESCE(atualizado_em, '')) = '' THEN COALESCE(criado_em, CURRENT_TIMESTAMP)
                    ELSE atualizado_em
                END
            WHERE 1 = 1;
        ";
        cmd.ExecuteNonQuery();
    }

    private static void BindJob(SqliteCommand cmd, MonitorJob job)
    {
        cmd.Parameters.AddWithValue("$cnpj", job.Cnpj ?? string.Empty);
        cmd.Parameters.AddWithValue("$portal", job.Portal ?? string.Empty);
        cmd.Parameters.AddWithValue("$tipo", string.IsNullOrWhiteSpace(job.Tipo) ? "Pregão" : job.Tipo);
        cmd.Parameters.AddWithValue("$codigo", job.Codigo ?? string.Empty);
        cmd.Parameters.AddWithValue("$compra", job.Compra ?? string.Empty);
        cmd.Parameters.AddWithValue("$comprador", job.Comprador ?? string.Empty);
        cmd.Parameters.AddWithValue("$itens", job.Itens ?? string.Empty);
        cmd.Parameters.AddWithValue("$monitorUrl", job.MonitorUrl ?? string.Empty);
        cmd.Parameters.AddWithValue("$ativo", job.Ativo ? 1 : 0);
        cmd.Parameters.AddWithValue("$status", string.IsNullOrWhiteSpace(job.Status) ? "pending" : job.Status);
        cmd.Parameters.AddWithValue("$origem", string.IsNullOrWhiteSpace(job.Origem) ? "LOCAL" : job.Origem);
        cmd.Parameters.AddWithValue("$payloadJson", job.PayloadJson ?? string.Empty);
        cmd.Parameters.AddWithValue("$assignedAgent", job.AssignedAgent ?? string.Empty);
        cmd.Parameters.AddWithValue("$lastCheckedAt", job.LastCheckedAt ?? string.Empty);
        cmd.Parameters.AddWithValue("$lastEventAt", job.LastEventAt ?? string.Empty);
        cmd.Parameters.AddWithValue("$lastError", job.LastError ?? string.Empty);
    }

    private static List<MonitorJob> ReadJobs(SqliteCommand cmd)
    {
        var jobs = new List<MonitorJob>();
        using var reader = cmd.ExecuteReader();
        while (reader.Read())
        {
            jobs.Add(new MonitorJob
            {
                Id = reader.GetInt64(0),
                Cnpj = reader.GetString(1),
                Portal = reader.GetString(2),
                Tipo = reader.GetString(3),
                Codigo = reader.GetString(4),
                Compra = reader.GetString(5),
                Comprador = reader.GetString(6),
                Itens = reader.GetString(7),
                MonitorUrl = reader.GetString(8),
                Ativo = reader.GetInt64(9) != 0,
                Status = reader.GetString(10),
                Origem = reader.GetString(11),
                PayloadJson = reader.GetString(12),
                AssignedAgent = reader.GetString(13),
                LastCheckedAt = reader.GetString(14),
                LastEventAt = reader.GetString(15),
                LastError = reader.GetString(16),
                CriadoEm = reader.GetString(17),
                AtualizadoEm = reader.GetString(18)
            });
        }

        return jobs;
    }
}
