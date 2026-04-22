# ARCHITECTURE.md — Licitacheck

## 📊 Visão Geral

Sistema dividido em camadas:

1. Ingestão
2. Documentos
3. Extração de Texto
4. Extração Estruturada
5. Inteligência

## 🔄 Fluxo

PNCP/API
↓
Listagem
↓
Detalhes
↓
Anexos
↓
Download PDF
↓
Validação (%PDF)
↓
Extração (pdfjs)
↓
Fallback (poppler)
↓
OCR (se necessário)
↓
Persistência
↓
Extração Estruturada
↓
Decision Engine
↓
UI

## 🧠 Regra Final

Se falhar qualquer etapa:

→ PARAR
→ LOGAR
→ NÃO INVENTAR RESULTADO
