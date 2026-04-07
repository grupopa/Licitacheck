# Licitacheck Compras.gov Session Bridge

Extensão local para capturar automaticamente o token de sessão/captcha usado pelo Compras.gov e entregar para o Licitacheck.

## Instalação (Chrome / Edge)

1. Abra `chrome://extensions` (ou `edge://extensions`).
2. Ative `Modo do desenvolvedor`.
3. Clique em `Carregar sem compactação`.
4. Selecione esta pasta:
   - `extensions/comprasgov-session-bridge`

## Uso

1. No Licitacheck, abra `Monitoramento > Compras.gov`.
2. Clique em `Reconectar` e, no modal, use primeiro `Instalar extensão`.
3. Depois clique em `Abrir login Gov.br`.
4. Faça o login no Compras.gov normalmente.
5. Volte para o Licitacheck e clique em `Capturar sessão automática`.

Se tudo estiver certo, o Licitacheck ativa a conexão e já dispara a varredura em segundo plano.

## Privacidade

- A extensão não captura senha do Gov.br.
- A extensão não captura dados financeiros.
- A extensão captura apenas dados técnicos mínimos de sessão (token e cabeçalhos) para validar o monitoramento do Compras.gov.

## Observação

Se o seu ambiente do Licitacheck estiver em um domínio diferente dos listados no `manifest.json`, adicione esse domínio em `content_scripts.matches`.
