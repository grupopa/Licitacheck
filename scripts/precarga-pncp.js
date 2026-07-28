/**
 * precarga-pncp.js
 *
 * Pre-carrega cache da API PNCP (publicacao) dos ultimos N dias,
 * por UF e modalidade. Salva em /tmp/pncp-cache.json para o
 * radar-index-sync ler e upsert no banco.
 *
 * Adaptado de scheduler-precarga-pncp.js do projeto licitacoes-ai-lab.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const PNCP_BASE = 'https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao';
const PAGE_SIZE = 50;
const UFS = [
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT',
  'PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'
];
const MODALIDADES = [6, 8];
const DIAS_JANELA = parseInt(process.env.PRECARGA_DIAS_JANELA || '30', 10);
const DELAY_MS = parseInt(process.env.PRECARGA_DELAY_MS || '800', 10);
const MAX_PAGES_PER_UF_MOD = parseInt(process.env.PRECARGA_MAX_PAGES || '250', 10);
const CACHE_PATH = process.env.PRECARGA_CACHE_PATH || '/tmp/pncp-cache.json';

function formatDate(d) {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}${m}${day}`;
}

async function fetchPage(uf, modalityId, startDate, endDate, page) {
  const url = `${PNCP_BASE}?dataFinal=${endDate}&pagina=${page}&tamanhoPagina=${PAGE_SIZE}&codigoModalidadeContratacao=${modalityId}&dataInicial=${startDate}&uf=${uf}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'LicitaCheck/2.0 (precarga)', Accept: 'application/json' },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (res.status === 429) {
        console.log(`[precarga] 429 rate limit UF=${uf} mod=${modalityId} page=${page} - aguardando 30s`);
        await new Promise(r => setTimeout(r, 30000));
        continue;
      }
      if (!res.ok) {
        console.log(`[precarga] HTTP ${res.status} UF=${uf} mod=${modalityId} page=${page}`);
        return null;
      }
      return await res.json();
    } catch (err) {
      console.log(`[precarga] Erro tentativa ${attempt} UF=${uf} mod=${modalityId} page=${page}: ${err.message}`);
      if (attempt === 3) return null;
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  return null;
}

async function main() {
  const inicio = Date.now();
  const hoje = new Date();
  const inicioDate = new Date(hoje);
  inicioDate.setDate(inicioDate.getDate() - DIAS_JANELA);
  const endDate = formatDate(hoje);
  const startDate = formatDate(inicioDate);

  const todosItens = [];
  let paginasFetched = 0;
  let erros = 0;

  console.log(`[precarga] Janela: ${startDate} a ${endDate} (${DIAS_JANELA} dias)`);
  console.log(`[precarga] UFs: ${UFS.length}, Modalidades: ${MODALIDADES.join(',')}`);

  for (const uf of UFS) {
    for (const mod of MODALIDADES) {
      let page = 1;
      while (page <= MAX_PAGES_PER_UF_MOD) {
        const resp = await fetchPage(uf, mod, startDate, endDate, page);
        if (!resp) { erros++; break; }
        const data = resp.data || [];
        if (data.length === 0) break;

        for (const item of data) {
          todosItens.push({
            numeroControlePncp: item.numeroControlePNCP,
            dataPublicacaoPncp: item.dataPublicacaoPncp,
            dataAberturaProposta: item.dataAberturaProposta,
            dataEncerramentoProposta: item.dataEncerramentoProposta,
            uf: item.unidadeOrgao?.ufSigla || uf,
            city: item.unidadeOrgao?.municipioNome || null,
            modalidadeId: item.modalidadeId,
            modalidadeNome: item.modalidadeNome,
            objetoCompra: item.objetoCompra,
            orgaoCnpj: item.orgaoEntidade?.cnpj,
            orgaoRazaoSocial: item.orgaoEntidade?.razaoSocial,
            valorTotalEstimado: item.valorTotalEstimado,
            situacaoCompraId: item.situacaoCompraId,
            situacaoCompraNome: item.situacaoCompraNome,
            srp: item.srp,
            linkSistemaOrigem: item.linkSistemaOrigem
          });
        }
        paginasFetched++;
        if (data.length < PAGE_SIZE) break;
        page++;
        await new Promise(r => setTimeout(r, DELAY_MS));
      }
      await new Promise(r => setTimeout(r, 200));
    }
    console.log(`[precarga] UF ${uf} ok (${todosItens.length} itens total)`);
  }

  const duracao = ((Date.now() - inicio) / 1000).toFixed(1);
  const cache = {
    capturedAt: new Date().toISOString(),
    startDate,
    endDate,
    totalItens: todosItens.length,
    paginasFetched,
    erros,
    itens: todosItens
  };

  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache), 'utf8');
  console.log(`[precarga] CONCLUIDO em ${duracao}s`);
  console.log(`[precarga] ${todosItens.length} itens, ${paginasFetched} paginas, ${erros} erros`);
  console.log(`[precarga] Salvo em: ${CACHE_PATH}`);
}

main().catch(err => {
  console.error('[precarga] FATAL:', err);
  process.exit(1);
});
