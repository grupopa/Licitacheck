# CLAUDE.md — Licitacheck

## 🎯 Objetivo

O Licitacheck é um sistema SaaS para análise de licitações públicas.

O sistema deve:

- Extrair dados de editais
- Identificar riscos e exigências
- Avaliar viabilidade
- Recomendar participação

## 🧠 Regra Principal

SEM TEXTO BRUTO CONFIÁVEL → NÃO EXISTE ANÁLISE

A IA NÃO lê PDF.
A IA só atua após a extração do texto.

## 🏗️ Pipeline Obrigatório

PDF → TEXTO BRUTO → EXTRAÇÃO → DECISÃO

NUNCA:

PDF → IA → decisão

## 📄 Camada de PDF

Local:
server/services/pdf-text/

Regras:

- Usar pdfjs-dist (principal)
- Usar pdftotext (fallback)
- OCR apenas se necessário
- Aplicar normalize('NFKC')
- Validar magic bytes (%PDF)
- Detectar HTML/XML inválido

Bloqueio obrigatório:

Se texto inválido:

- NÃO continuar
- NÃO chamar IA
- NÃO gerar análise

## 📌 Regra final

Na dúvida:

→ ANALISAR
→ NÃO DESCARTAR
