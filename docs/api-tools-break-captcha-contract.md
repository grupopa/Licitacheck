# Contrato do Endpoint POST /api/tools/break-captcha

## Fallback operacional (Monitor)
- Endpoint alternativo: POST /api/monitoring-v2/break-captcha
- Mesmo contrato e mesma resposta de /api/tools/break-captcha
- Recomendado para clientes monitor enquanto houver indisponibilidade no namespace /api/tools

## Objetivo
Resolver captcha a partir de imagem enviada pelo cliente monitorado.

## Content-Type aceitos
- application/json
- multipart/form-data

## Campos obrigatorios
- email: string (e-mail valido)
- password: string (nao vazio)
- imagem:
  - JSON: imageBase64 (string base64 com ou sem prefixo data:image/...;base64,)
  - Multipart: imageBase64 (texto) **ou** arquivo em imageFile, image, captchaImage ou file

## Campos opcionais
- instruction: string

## Limites
- Tamanho maximo de imagem: 5 MB
- MIME aceito para arquivo multipart: prefixo image/

## Exemplos

### JSON
```json
{
  "email": "usuario@empresa.com",
  "password": "senha",
  "imageBase64": "data:image/png;base64,iVBORw0KGgoAAA...",
  "instruction": "Clique em todos os itens ao ar livre"
}
```

### Multipart (arquivo)
- email: usuario@empresa.com
- password: senha
- instruction: Clique em todos os itens ao ar livre
- imageFile: <arquivo png/jpg>

### Multipart (base64 em texto)
- email: usuario@empresa.com
- password: senha
- imageBase64: iVBORw0KGgoAAA...

## Erros esperados
- 400 VALIDATION_ERROR: payload invalido, JSON invalido, multipart sem imagem, mime invalido
- 401 Unauthorized: credenciais invalidas ou e-mail nao verificado
- 413 VALIDATION_ERROR: imagem acima do limite
- 415 VALIDATION_ERROR: content-type nao suportado
- 500 INTERNAL_SERVER_ERROR: falha inesperada no backend
