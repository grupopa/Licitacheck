using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace Licitacheck_Robot;

public class GeminiService
{
    private static readonly string SaaSBaseUrl;
    private readonly HttpClient _httpClient;

    static GeminiService()
    {
        SaaSBaseUrl = LoadSaaSBaseUrl();
    }

    private static string LoadSaaSBaseUrl()
    {
        try
        {
            var baseDir = AppContext.BaseDirectory;
            var candidates = new[]
            {
                Path.Combine(baseDir, "appsettings.json"),
                Path.Combine(Directory.GetCurrentDirectory(), "appsettings.json")
            };

            foreach (var path in candidates)
            {
                if (!File.Exists(path)) continue;

                var json = File.ReadAllText(path);
                var root = JsonNode.Parse(json);
                var saas = root?["SaaS"];
                var url = saas?["ApiBaseUrl"]?.GetValue<string>()?.Trim();
                if (!string.IsNullOrEmpty(url)) return url;
            }
        }
        catch { }

        return "https://app.licitacheck.com.br";
    }

    public GeminiService()
    {
        _httpClient = new HttpClient();
        _httpClient.Timeout = TimeSpan.FromSeconds(60);
    }

    private void LogIA(string msg)
    {
        try { System.IO.File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] {msg}\n"); } catch {}
    }

    /// <summary>
    /// Envia a imagem e credenciais para o backend SaaS processar o Captcha de forma segura na nuvem usando a chave protegida.
    /// </summary>
    public async Task<List<int>> AnalisarDesafioAsync(string base64Image, string instrucao, string userEmail, string userPass)
    {
        LogIA($"[IA-PROXY] Submetendo imagem (Tamanho: {base64Image.Length}) instrucao: '{instrucao}' para plataforma nuvem...");

        try
        {
            var requestBody = new
            {
                email = userEmail,
                password = userPass,
                imageBase64 = base64Image,
                instruction = instrucao
            };

            var jsonRequest = JsonSerializer.Serialize(requestBody);
            var content = new StringContent(jsonRequest, Encoding.UTF8, "application/json");
            
            var proxyUrl = $"{SaaSBaseUrl.TrimEnd('/')}/api/tools/break-captcha";
            var response = await _httpClient.PostAsync(proxyUrl, content);
            var responseString = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
            {
                LogIA($"[IA-PROXY] Erro na nuvem ({response.StatusCode}): {responseString}");
                try { File.WriteAllText(@"d:\buscacnpj\ia_error_debug.txt", $"STATUS: {response.StatusCode}\nBODY: {responseString}"); } catch {}
                return new List<int>();
            }

            // O backend deve retornar { ok: true, indexes: [x,y,z] }
            using var doc = JsonDocument.Parse(responseString);
            var root = doc.RootElement;
            
            if (root.TryGetProperty("indexes", out var indexesElement) && indexesElement.ValueKind == JsonValueKind.Array)
            {
                var result = new List<int>();
                foreach (var index in indexesElement.EnumerateArray())
                {
                    if (index.TryGetInt32(out int val))
                        result.Add(val);
                }
                
                LogIA($"[IA-PROXY] Índices identificados pela nuvem: {string.Join(", ", result)}");
                return result;
            }
            
            LogIA("[IA-PROXY] Formato de resposta inesperado do servidor.");
            return new List<int>();
        }
        catch (Exception ex)
        {
            LogIA($"[IA-PROXY] Falha de comunicação com o servidor: {ex.Message}");
            return new List<int>();
        }
    }
}
