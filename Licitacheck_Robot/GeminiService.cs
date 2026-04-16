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
    // Chaves lidas de appsettings.json — nunca hardcode aqui.
    private static readonly string GeminiApiKey;
    private static readonly string GeminiUrl;
    private static readonly string OpenRouterApiKey;
    private const string OpenRouterUrl = "https://openrouter.ai/api/v1/chat/completions";

    static GeminiService()
    {
        var (gemini, openRouter) = LoadApiKeys();
        GeminiApiKey   = gemini;
        OpenRouterApiKey = openRouter;
        GeminiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=" + GeminiApiKey;
    }

    /// <summary>
    /// Lê as chaves de API de appsettings.json localizado junto ao executável.
    /// Se o arquivo não existir ou as chaves estiverem em branco, retorna strings vazias
    /// (o que causará erro 401 na API — mais seguro do que expor a chave no binário).
    /// </summary>
    private static (string Gemini, string OpenRouter) LoadApiKeys()
    {
        try
        {
            // Procura o arquivo primeiro ao lado do .exe, depois no diretório de trabalho
            var baseDir = AppContext.BaseDirectory;
            var candidates = new[]
            {
                Path.Combine(baseDir, "appsettings.json"),
                Path.Combine(Directory.GetCurrentDirectory(), "appsettings.json")
            };

            foreach (var path in candidates)
            {
                if (!File.Exists(path)) continue;

                var json     = File.ReadAllText(path);
                var root     = JsonNode.Parse(json);
                var ai       = root?["AI"];
                var gemini   = ai?["GeminiApiKey"]?.GetValue<string>()?.Trim() ?? string.Empty;
                var openRouter = ai?["OpenRouterApiKey"]?.GetValue<string>()?.Trim() ?? string.Empty;
                return (gemini, openRouter);
            }
        }
        catch (Exception ex)
        {
            try { File.AppendAllText("gemini_config_error.log", $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] Falha ao ler appsettings.json: {ex.Message}{Environment.NewLine}"); } catch { }
        }

        return (string.Empty, string.Empty);
    }

    // Modelos com visão no OpenRouter (slugs oficiais, sem depender de nós gratuitos instáveis)
    private static readonly string[] OpenRouterModels = {
        "google/gemini-2.5-flash",
        "google/gemini-2.5-pro",
        "openrouter/auto"
    };

    private readonly HttpClient _httpClient;

    public GeminiService()
    {
        _httpClient = new HttpClient();
        _httpClient.Timeout = TimeSpan.FromSeconds(60);
    }

    private string MontarPromptCaptcha(string instrucao)
    {
        string promptTexto = string.IsNullOrEmpty(instrucao)
            ? "PASSO 1: A instrução não foi enviada. Você DEVE ler o texto escrito na barra azul/verde no topo do widget do captcha (ex: 'Selecione as imagens com pinguins'). Use essa leitura como sua instrução principal."
            : $"A instrução do desafio é EXATAMENTE esta: \"{instrucao}\"";

        return $@"
Você é um solucionador de hCaptcha. Esta é uma captura de tela do portal Gov.br.

Na imagem, há um widget de hCaptcha sobreposto.
Este widget contém:
  1. Uma barra com texto de instrução no TOPO (geralmente azul ou verde)
  2. Uma GRADE 3x3 de imagens logo abaixo
  3. Botões na parte inferior (Avançar/Verificar)

{promptTexto}

As 9 imagens da grade são numeradas assim (da esquerda para direita, de cima para baixo):
  1 | 2 | 3
  4 | 5 | 6
  7 | 8 | 9

Sua tarefa:
1. Localize a grade 3x3 na imagem
2. Identifique quais das 9 imagens correspondem ao que a instrução pede
3. Retorne SOMENTE um array JSON com os números das imagens corretas

Exemplo de resposta válida: [2, 5, 6, 8]
Não inclua explicações ou texto adicional. Apenas o array JSON exato.
";
    }

    private void LogIA(string msg)
    {
        try { System.IO.File.AppendAllText("cli_spy_log.txt", $"[{DateTime.Now:HH:mm:ss}] {msg}\n"); } catch {}
    }

    private List<int> ExtrairIndices(string aiResponse)
    {
        if (string.IsNullOrEmpty(aiResponse)) return new List<int>();
        aiResponse = aiResponse.Trim();
        if (aiResponse.Contains("[") && aiResponse.Contains("]"))
        {
            int start = aiResponse.IndexOf("[");
            int end = aiResponse.LastIndexOf("]") + 1;
            string jsonArray = aiResponse.Substring(start, end - start);
            try
            {
                var result = JsonSerializer.Deserialize<List<int>>(jsonArray) ?? new List<int>();
                LogIA($"[IA] Índices identificados: {string.Join(", ", result)}");
                return result;
            }
            catch { }
        }
        return new List<int>();
    }

    public async Task<List<int>> AnalisarDesafioAsync(string base64Image, string instrucao)
    {
        // 1. Tenta com Gemini primeiro
        var resultGemini = await TentarComGeminiAsync(base64Image, instrucao);
        if (resultGemini.Count > 0)
            return resultGemini;

        LogIA("[IA] Gemini não retornou resultado. Tentando OpenRouter...");

        // 2. Fallback: tenta modelos gratuitos do OpenRouter
        foreach (var modelo in OpenRouterModels)
        {
            try
            {
                var resultOR = await TentarComOpenRouterAsync(base64Image, instrucao, modelo);
                if (resultOR.Count > 0)
                {
                    LogIA($"[IA] OpenRouter ({modelo}) resolveu com sucesso!");
                    return resultOR;
                }
            }
            catch (Exception ex)
            {
                LogIA($"[IA] OpenRouter ({modelo}) falhou: {ex.Message}");
            }
        }

        LogIA("[IA] Todos os modelos falharam. Nenhum clique efetuado.");
        return new List<int>();
    }

    private async Task<List<int>> TentarComGeminiAsync(string base64Image, string instrucao)
    {
        try
        {
            var prompt = MontarPromptCaptcha(instrucao);

            var requestBody = new
            {
                contents = new[]
                {
                    new
                    {
                        parts = new object[]
                        {
                            new { text = prompt },
                            new { inline_data = new { mime_type = "image/png", data = base64Image } }
                        }
                    }
                },
                generationConfig = new
                {
                    temperature = 0.1,
                    topK = 1,
                    topP = 1,
                    maxOutputTokens = 2048
                }
            };

            var jsonRequest = JsonSerializer.Serialize(requestBody);
            var content = new StringContent(jsonRequest, Encoding.UTF8, "application/json");
            var response = await _httpClient.PostAsync(GeminiUrl, content);
            var responseString = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
            {
                LogIA($"[GEMINI] Erro API: {response.StatusCode} - {responseString.Substring(0, Math.Min(200, responseString.Length))}");
                return new List<int>();
            }

            var root = JsonNode.Parse(responseString);
            string aiResponse = root?["candidates"]?[0]?["content"]?["parts"]?[0]?["text"]?.ToString() ?? "";
            LogIA($"[GEMINI] Resposta RAW: {aiResponse.Replace("\n", " ")}");
            return ExtrairIndices(aiResponse);
        }
        catch (Exception ex)
        {
            LogIA($"[GEMINI] Erro Interno: {ex.Message}");
            return new List<int>();
        }
    }

    private async Task<List<int>> TentarComOpenRouterAsync(string base64Image, string instrucao, string modelo)
    {
        var prompt = MontarPromptCaptcha(instrucao);

        var requestBody = new
        {
            model = modelo,
            messages = new[]
            {
                new
                {
                    role = "user",
                    content = new object[]
                    {
                        new { type = "text", text = prompt },
                        new { type = "image_url", image_url = new { url = $"data:image/png;base64,{base64Image}" } }
                    }
                }
            },
            max_tokens = 150,
            temperature = 0.1
        };

        var jsonRequest = JsonSerializer.Serialize(requestBody);
        var request = new HttpRequestMessage(HttpMethod.Post, OpenRouterUrl);
        request.Headers.Add("Authorization", $"Bearer {OpenRouterApiKey}");
        request.Headers.Add("HTTP-Referer", "https://licitacheck.com.br");
        request.Headers.Add("X-Title", "LicitaCheck Robot");
        request.Content = new StringContent(jsonRequest, Encoding.UTF8, "application/json");

        var response = await _httpClient.SendAsync(request);
        var responseString = await response.Content.ReadAsStringAsync();

        if (!response.IsSuccessStatusCode)
        {
            LogIA($"[OPENROUTER] Erro API ({modelo}): {response.StatusCode} - {responseString.Substring(0, Math.Min(200, responseString.Length))}");
            return new List<int>();
        }

        var root = JsonNode.Parse(responseString);
        string aiResponse = root?["choices"]?[0]?["message"]?["content"]?.ToString() ?? "";
        LogIA($"[OPENROUTER] Resposta RAW ({modelo}): {aiResponse.Replace("\n", " ")}");
        return ExtrairIndices(aiResponse);
    }

    // --- MÉTODOS PARA LOCALIZAÇÃO GENÉRICA (VISÃO PARA SNIPER - NÃO AFETAM O CAPTCHA) ---

    public async Task<System.Drawing.Point?> LocalizarElementoNaTelaAsync(string base64Image, string alvo)
    {
        string prompt = $@"
Esta é uma captura de tela do portal Compras.gov.br.
Sua tarefa é encontrar a localização central do seguinte elemento: '{alvo}'

REGRAS:
1. Analise visualmente a imagem inteira.
2. Identifique o centro exato do elemento '{alvo}'.
3. Retorne as coordenadas em um formato JSON: [X, Y]
4. As coordenadas devem ser Normalizadas de 0 a 1000 (ex: centro da tela = [500, 500]).
5. Retorne SOMENTE o array JSON. Nada mais.

Exemplo: [345, 120]
";

        try {
            var requestBody = new {
                contents = new[] {
                    new {
                        parts = new object[] {
                            new { text = prompt },
                            new { inline_data = new { mime_type = "image/png", data = base64Image } }
                        }
                    }
                }
            };
            var content = new StringContent(JsonSerializer.Serialize(requestBody), Encoding.UTF8, "application/json");
            var response = await _httpClient.PostAsync(GeminiUrl, content);
            if (response.IsSuccessStatusCode) {
                var responseString = await response.Content.ReadAsStringAsync();
                var root = JsonNode.Parse(responseString);
                string text = root?["candidates"]?[0]?["content"]?["parts"]?[0]?["text"]?.ToString() ?? "";
                int start = text.IndexOf("[");
                int end = text.LastIndexOf("]");
                if (start >= 0 && end > start) {
                    var coords = JsonSerializer.Deserialize<List<int>>(text.Substring(start, end - start + 1));
                    if (coords != null && coords.Count == 2) return new System.Drawing.Point(coords[0], coords[1]);
                }
            }
        } catch (Exception ex) {
            LogIA($"[IA] Erro ao localizar '{alvo}': {ex.Message}");
        }
        return null;
    }
}

