'use strict';

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

// ═══════════════════════════════════════════════════════
// CONFIGURAÇÃO - ajuste conforme necessário
// ═══════════════════════════════════════════════════════

const CONFIG = {
    OUTPUT_DIR: path.join(__dirname, 'cache'),
    OUTPUT_FILE: 'pncp-cache.json',
    OUTPUT_PATH: process.env.PRECARGA_CACHE_PATH || null,  // env override for cron endpoint compat
    JANELA_DIAS: 30,
    TAM_PAGINA: 50,
    DELAY_MS: 1200,
    MODALIDADES: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    UFS: ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT',
          'PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'],
    MAX_RETRIES: 5,
    TIMEOUT_MS: 60000,
    CACHE_MAX_AGE_DAYS: 6,
    BLOQUEAR_POS_JULGAMENTO: true,
    BLOQUEAR_SEM_PRAZO: true,
    BLOQUEAR_DATA_PASSADA: true,
    // Controle de concorrência para detalhes (itens/arquivos/metadados)
    CONCORRENCIA_DETALHES: 5,
    DELAY_BETWEEN_BATCHES_MS: 2000,
};

// ═══════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════

const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 10 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 10 });

function formatarData(dt) {
    const d = dt instanceof Date ? dt : new Date(dt);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}${m}${dd}`;
}

function normalizarCNPJ(valor) {
    const raw = String(valor || '').toUpperCase().trim();
    if (!raw) return '';
    const compact = raw.replace(/[^0-9A-Z]/g, '');
    if (!compact) return '';
    if (/^\d+$/.test(compact)) return compact.padStart(14, '0').slice(-14);
    if (compact.length === 14) return compact;
    if (compact.length > 14) return compact.slice(-14);
    return compact;
}

function extrairNumero(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
    const texto = String(valor).trim();
    if (!texto) return null;
    const normalizado = texto.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    const n = Number.parseFloat(normalizado);
    return Number.isFinite(n) ? n : null;
}

function statusPosJulgamento(situacaoTexto) {
    const termos = ['HOMOLOG','ADJUDIC','ENCERRAD','CONCLUID','FINALIZAD',
                    'JULGAD','RESULTADO','FRACASSAD','DESERT','ANULAD','REVOGAD','CANCELAD'];
    const texto = String(situacaoTexto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    return termos.find(t => texto.includes(t)) || null;
}

function tentarRequisicao(url, timeoutMs, maxTent, tent, delayMin, delayMax, jitter) {
    return new Promise((resolve) => {
        if (tent >= maxTent) {
            return resolve({ ok: false, status: 0, body: null, erro: 'MAX_RETRIES' });
        }
        const proto = url.startsWith('https') ? https : http;
        const agent = url.startsWith('https') ? httpsAgent : httpAgent;
        const req = proto.request(url, {
            method: 'GET',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                'Accept': 'application/json',
                'Accept-Encoding': 'gzip, deflate',
                'Connection': 'keep-alive'
            },
            agent,
            timeout: timeoutMs
        }, (res) => {
            const status = res.statusCode || 0;
            if (status === 429 || status === 503 || status === 502) {
                res.resume();
                return resolve({ ok: false, status, body: null, erro: `HTTP_${status}` });
            }
            if (status === 400 || status === 404) {
                res.resume();
                return resolve({ ok: false, status, body: null, erro: `HTTP_${status}` });
            }
            if (status < 200 || status >= 300) {
                res.resume();
                return resolve({ ok: false, status, body: null, erro: `HTTP_${status}` });
            }
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const raw = Buffer.concat(chunks);
                try {
                    const body = JSON.parse(raw.toString('utf8'));
                    resolve({ ok: true, status: 200, body });
                } catch (e) {
                    resolve({ ok: false, status: 0, body: null, erro: 'PARSE_ERROR' });
                }
            });
            res.on('error', () => { res.resume(); resolve({ ok: false, status: 0, body: null, erro: 'STREAM_ERR' }); });
        });
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 0, body: null, erro: 'TIMEOUT' }); });
        req.on('error', (e) => { resolve({ ok: false, status: 0, body: null, erro: e.code || 'REQ_ERR' }); });
        req.end();
    }).then(result => {
        if (result.ok) return result;
        const tentAtual = tent + 1;
        let espera = Math.min(delayMin * Math.pow(2, tentAtual - 1), delayMax);
        if (jitter) espera *= 0.5 + Math.random() * 0.5;
        if (result.status === 429 || result.status === 503) {
            espera = Math.max(espera, 3000);
        }
        return new Promise(r => setTimeout(r, Math.round(espera)))
            .then(() => tentarRequisicao(url, timeoutMs, maxTent, tentAtual, delayMin, delayMax, jitter));
    });
}

function fetchJSON(url, timeoutMs) {
    const maxT = Math.min(timeoutMs || CONFIG.TIMEOUT_MS, 120000);
    const retries = maxT > 90000 ? 5 : CONFIG.MAX_RETRIES;
    return tentarRequisicao(url, maxT, retries, 0, 1500, 20000, true);
}

function mapearItem(raw) {
    const cnpj = normalizarCNPJ(raw.orgaoEntidade?.cnpj || raw.orgaoCnpj || '');
    const ano = String(raw.anoCompra || raw.ano || '').replace(/\D/g, '');
    const seq = String(raw.sequencialCompra || raw.numeroSequencial || '').replace(/\D/g, '');
    if (!cnpj || !ano || !seq) return null;

    const seqRota = String(seq).replace(/^0+/, '') || '0';
    let dataFim = '';
    const rawFim = raw.dataEncerramentoProposta || raw.dataFimRecebimentoProposta
        || raw.dataFimRecebimentoPropostaOuLances || raw.dataEncerramento || raw.dataFim || '';
    if (rawFim) {
        const m = String(rawFim).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) dataFim = `${m[3]}/${m[2]}/${m[1]}`;
    }

    return {
        link: `/editais/${cnpj}/${ano}/${seqRota}`,
        cnpj, ano, seq: seqRota,
        titulo: `Edital ${seqRota}/${ano}`,
        objeto: String(raw.objetoCompra || raw.descricaoObjeto || '').replace(/\s+/g, ' ').trim(),
        orgao: String(raw.orgaoEntidade?.razaoSocial || raw.nomeOrgao || '').replace(/\s+/g, ' ').trim(),
        local: [String(raw.unidadeOrgao?.municipioNome || raw.municipio || '').trim(),
                String(raw.unidadeOrgao?.ufSigla || raw.uf || '').toUpperCase().trim()].filter(Boolean).join('/'),
        modalidade: String(raw.modalidadeNome || raw.modalidade || '').replace(/\s+/g, ' ').trim(),
        dataFimCard: dataFim,
        searchMeta: {
            id: String(raw.numeroControlePNCP || '').trim(),
            tipo_documento: 'edital',
            orgao_nome: String(raw.orgaoEntidade?.razaoSocial || raw.nomeOrgao || '').trim(),
            situacao_compra_nome: String(raw.situacaoCompraNome || raw.situacaoNome || '').trim(),
            valor_total_estimado: extrairNumero(raw.valorTotalEstimado ?? raw.valor_total_estimado),
            valor_total_homologado: extrairNumero(raw.valorTotalHomologado ?? raw.valor_total_homologado),
            data_publicacao_pncp: String(raw.dataPublicacaoPncp || '').trim(),
            origem_api: 'OFICIAL'
        }
    };
}

function avaliarItem(item) {
    if (!item) return false;
    if (CONFIG.BLOQUEAR_POS_JULGAMENTO) {
        const situacao = item.searchMeta?.situacao_compra_nome || '';
        if (statusPosJulgamento(situacao)) return false;
        if (item.searchMeta?.valor_total_homologado > 0) return false;
    }
    return true;
}

// ═══════════════════════════════════════════════════════
// BUSCA DE DETALHES (metadados, itens, arquivos)
// ═══════════════════════════════════════════════════════

const urlCache = new Map();

async function buscarMetadados(item) {
    const { cnpj, ano, seq } = item;
    const chave = `${cnpj}/${ano}/${seq}`;
    if (urlCache.has(chave + '_meta')) return urlCache.get(chave + '_meta');

    const seqPad = String(seq).padStart(6, '0');
    const urls = [
        `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${seq}`,
        `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${seqPad}`
    ];
    for (const url of urls) {
        const res = await fetchJSON(url, 15000);
        if (!res.ok) continue;
        const meta = {
            dataEncerramentoProposta: res.body?.dataEncerramentoProposta || '',
            dataAberturaProposta: res.body?.dataAberturaProposta || '',
            valorTotalEstimado: extrairNumero(res.body?.valorTotalEstimado),
            valorTotalHomologado: extrairNumero(res.body?.valorTotalHomologado),
            situacaoCompra: res.body?.situacaoCompraNome || '',
            modalidadeNome: res.body?.modalidadeNome || '',
            modoDisputa: res.body?.modoDisputaNome || '',
            srp: res.body?.srp === true,
        };
        urlCache.set(chave + '_meta', meta);
        return meta;
    }
    urlCache.set(chave + '_meta', {});
    return {};
}

async function buscarItens(item) {
    const { cnpj, ano, seq } = item;
    const chave = `${cnpj}/${ano}/${seq}`;
    if (urlCache.has(chave + '_itens')) return urlCache.get(chave + '_itens');

    const seqPad = String(seq).padStart(6, '0');
    const urls = [
        `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${seq}/itens`,
        `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${seqPad}/itens`
    ];
    for (const url of urls) {
        const res = await fetchJSON(url, 15000);
        if (!res.ok) continue;
        const lista = Array.isArray(res.body) ? res.body
            : Array.isArray(res.body?.data) ? res.body.data
            : [];
        const itens = lista.map((it, idx) => ({
            numero: it.numeroItem || it.numero || String(idx + 1),
            descricao: (it.descricao || it.nome || '').replace(/\s+/g, ' ').trim(),
            unidade: it.unidadeMedida || it.unidade || '',
            quantidade: extrairNumero(it.quantidade),
            valorUnitario: extrairNumero(it.valorUnitarioEstimado || it.valorUnitario),
            valorTotal: extrairNumero(it.valorTotal || it.valorTotalItem),
        })).filter(i => i.descricao);
        if (itens.length > 0) {
            urlCache.set(chave + '_itens', itens);
            return itens;
        }
    }
    urlCache.set(chave + '_itens', []);
    return [];
}

async function buscarArquivos(item) {
    const { cnpj, ano, seq } = item;
    const chave = `${cnpj}/${ano}/${seq}`;
    if (urlCache.has(chave + '_arquivos')) return urlCache.get(chave + '_arquivos');

    const seqPad = String(seq).padStart(6, '0');
    const urls = [
        `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${seq}/arquivos`,
        `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${seqPad}/arquivos`,
        `https://pncp.gov.br/pncp-api/v1/orgaos/${cnpj}/compras/${ano}/${seq}/arquivos`,
        `https://pncp.gov.br/pncp-api/v1/orgaos/${cnpj}/compras/${ano}/${seqPad}/arquivos`
    ];
    for (const url of urls) {
        const res = await fetchJSON(url, 15000);
        if (!res.ok) continue;
        const lista = Array.isArray(res.body) ? res.body
            : Array.isArray(res.body?.data) ? res.body.data
            : [];
        if (lista.length === 0) continue;
        const baseUrl = url.replace(/\/arquivos.*$/, '/arquivos');
        const arquivos = lista.map(a => {
            const id = a.sequencial || a.id || a.numero || '';
            const nome = a.nome || a.nomeArquivo || a.titulo || `arquivo_${id}`;
            const tipo = a.tipo?.descricao || a.tipo?.nome || a.classificacao || 'Documento';
            const urlArq = a.url || a.link || (id ? `${baseUrl}/${id}` : '');
            return urlArq ? { url: urlArq, nome, tipo } : null;
        }).filter(Boolean);
        if (arquivos.length > 0) {
            urlCache.set(chave + '_arquivos', arquivos);
            return arquivos;
        }
    }
    urlCache.set(chave + '_arquivos', []);
    return [];
}

async function enriquecerComDetalhes(itens, onProgress) {
    const total = itens.length;
    console.log(`\n📦 Enriquecendo ${total} editais com detalhes (itens, arquivos, valores)...`);
    console.log(`   Concorrência: ${CONFIG.CONCORRENCIA_DETALHES} paralelos`);
    console.log(`   Isso pode levar bastante tempo (${Math.ceil(total / CONFIG.CONCORRENCIA_DETALHES * 3 / 60)} min estimados)\n`);

    let concluidos = 0;
    const lotes = [];
    for (let i = 0; i < total; i += CONFIG.CONCORRENCIA_DETALHES) {
        lotes.push(itens.slice(i, i + CONFIG.CONCORRENCIA_DETALHES));
    }

    for (const lote of lotes) {
        const resultados = await Promise.allSettled(
            lote.map(async (item) => {
                const [meta, itensLista, arquivos] = await Promise.all([
                    buscarMetadados(item),
                    buscarItens(item),
                    buscarArquivos(item),
                ]);
                return { meta, itens: itensLista, arquivos };
            })
        );
        for (const [idx, resultado] of resultados.entries()) {
            if (resultado.status === 'fulfilled') {
                itens[lote[idx].indice || lote[idx]._indice || (itens.indexOf(lote[idx]))].detalhes = resultado.value;
            }
        }
        concluidos += lote.length;
        if (onProgress) onProgress(concluidos, total);
        console.log(`   📊 Progresso: ${concluidos}/${total} editais enriquecidos`);
        await new Promise(r => setTimeout(r, CONFIG.DELAY_BETWEEN_BATCHES_MS));
    }
    console.log(`\n✅ Enriquecimento concluído: ${concluidos} editais`);
}

// ═══════════════════════════════════════════════════════
// PRÉ-CARGA PRINCIPAL
// ═══════════════════════════════════════════════════════

async function preCarregarPncp(opcoes = {}) {
    const incluirDetalhes = opcoes.incluirDetalhes !== false;
    const hoje = new Date();
    const dataFim = formatarData(hoje);
    const dataIni = formatarData(new Date(hoje.getTime() - CONFIG.JANELA_DIAS * 86400000));

    console.log(`\n${'='.repeat(60)}`);
    console.log(`🏛️ PRÉ-CARGA PNCP`);
    console.log(`   Janela: ${dataIni} - ${dataFim}`);
    console.log(`   UFs: ${CONFIG.UFS.length}`);
    console.log(`   Modalidades: [${CONFIG.MODALIDADES.join(',')}]`);
    console.log(`   Tam página: ${CONFIG.TAM_PAGINA}`);
    console.log(`   Delay: ${CONFIG.DELAY_MS}ms`);
    console.log(`   Incluir detalhes: ${incluirDetalhes ? 'SIM (itens, arquivos, valores)' : 'NÃO'}`);
    console.log(`${'='.repeat(60)}\n`);

    const todos = [];
    const vistos = new Set();
    let paginas = 0;
    let erros = 0;

    for (const uf of CONFIG.UFS) {
        for (const mod of CONFIG.MODALIDADES) {
            let pagina = 1, totalPag = null;
            let erros429Consecutivos = 0;

            while (true) {
                // Use 'proposta' endpoint for open opportunities (accepting proposals)
                // instead of 'publicacao' which returns ALL published items including closed
                const url = `https://pncp.gov.br/api/consulta/v1/contratacoes/proposta?dataFinal=${dataFim}&codigoModalidadeContratacao=${mod}&uf=${uf}&pagina=${pagina}&tamanhoPagina=${CONFIG.TAM_PAGINA}`;

                const res = await fetchJSON(url, CONFIG.TIMEOUT_MS);
                if (!res.ok) {
                    if (res.status === 400) break;
                    if (res.erro === 'MAX_RETRIES') { erros++; break; }
                    if (res.status === 429) {
                        erros429Consecutivos++;
                        const espera = Math.min(erros429Consecutivos * 10000, 60000);
                        console.log(`   ⏳ 429 — aguardando ${Math.round(espera/1000)}s (x${erros429Consecutivos})...`);
                        await new Promise(r => setTimeout(r, espera));
                        continue;
                    }
                    erros429Consecutivos = 0;
                    erros++;
                    break;
                }
                erros429Consecutivos = 0;

                const dados = Array.isArray(res.body?.data) ? res.body.data : [];
                if (totalPag === null) totalPag = Number.parseInt(res.body?.totalPaginas, 10) || 1;

                let novos = 0;
                for (const raw of dados) {
                    const item = mapearItem(raw);
                    if (!item) continue;
                    if (!avaliarItem(item)) continue;
                    const chave = `${item.cnpj}/${item.ano}/${item.seq}`;
                    if (vistos.has(chave)) continue;
                    vistos.add(chave);
                    todos.push(item);
                    novos++;
                }
                paginas++;
                process.stdout.write(`   \r📄 UF=${uf} mod=${mod} pag=${pagina}/${totalPag} +${novos} | total=${todos.length}`);
                if (dados.length < CONFIG.TAM_PAGINA || pagina >= totalPag) break;
                pagina++;
                await new Promise(r => setTimeout(r, CONFIG.DELAY_MS));
            }
            console.log(`\n   💾 [Buffer] ${todos.length} editais | UF=${uf}`);
            await new Promise(r => setTimeout(r, CONFIG.DELAY_MS));
        }
        await new Promise(r => setTimeout(r, CONFIG.DELAY_MS * 2));
    }

    console.log(`\n\n✅ LISTAGEM CONCLUÍDA: ${todos.length} editais únicos em ${paginas} páginas.`);

    if (incluirDetalhes && todos.length > 0) {
        await enriquecerComDetalhes(todos, (c, t) => {});
    }

    salvarCache(todos, { paginasFetched: paginas, erros });

    return { total: todos.length, paginas, detalhes: incluirDetalhes };
}

// ═══════════════════════════════════════════════════════
// Funções de exportação para uso on-demand pelo Radar
// ═══════════════════════════════════════════════════════

async function buscarDetalhes(item) {
    const [meta, itensLista, arquivos] = await Promise.all([
        buscarMetadados(item),
        buscarItens(item),
        buscarArquivos(item),
    ]);
    return { meta, itens: itensLista, arquivos };
}

// ═══════════════════════════════════════════════════════
// SALVAR CACHE (formato compatível com cron endpoint)
// ═══════════════════════════════════════════════════════

function mapItemParaCron(item) {
    const localParts = (item.local || '').split('/');
    const uf = localParts.length > 1 ? localParts[1].trim().toUpperCase() : null;
    const city = localParts.length > 0 ? localParts[0].trim() : null;

    const objetoCompra = item.objeto || null;
    const queryTextNormalized = objetoCompra
        ? objetoCompra.normalize('NFKC').toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim()
        : null;

    let dataEncerramentoProposta = null;
    let dataAberturaProposta = null;
    let valorTotalEstimado = null;
    let srp = null;

    // detalhes opcionais (enriquecimento)
    if (item.detalhes?.meta) {
        const m = item.detalhes.meta;
        if (m.dataEncerramentoProposta) dataEncerramentoProposta = m.dataEncerramentoProposta;
        if (m.dataAberturaProposta) dataAberturaProposta = m.dataAberturaProposta;
        if (m.valorTotalEstimado != null && Number.isFinite(m.valorTotalEstimado)) valorTotalEstimado = m.valorTotalEstimado;
        if (m.srp != null) srp = m.srp;
    }

    // fallback 1: usar valor_total_estimado copiado da listagem PNCP
    if (valorTotalEstimado == null && Number.isFinite(item.searchMeta?.valor_total_estimado)) {
        valorTotalEstimado = item.searchMeta.valor_total_estimado;
    }

    // fallback 2: usar valor_total_homologado quando estimado não foi retornado
    if (valorTotalEstimado == null && item.searchMeta?.valor_total_homologado != null) {
        valorTotalEstimado = item.searchMeta.valor_total_homologado;
    }

    return {
        numeroControlePncp: item.searchMeta?.id || '',
        dataPublicacaoPncp: item.searchMeta?.data_publicacao_pncp || null,
        dataAberturaProposta,
        dataEncerramentoProposta,
        uf,
        city,
        modalidadeId: null,
        modalidadeNome: item.modalidade || null,
        objetoCompra,
        queryTextNormalized,
        orgaoCnpj: (item.cnpj || '').replace(/\D/g, '') || null,
        orgaoRazaoSocial: item.orgao || null,
        valorTotalEstimado,
        situacaoCompraId: null,
        situacaoCompraNome: item.searchMeta?.situacao_compra_nome || null,
        srp,
        linkSistemaOrigem: null,
    };
}

function salvarCache(itens, meta) {
    try {
        // Suporta PRECARGA_CACHE_PATH env var (usado pelo cron endpoint)
        let filePath;
        if (CONFIG.OUTPUT_PATH) {
            filePath = CONFIG.OUTPUT_PATH;
        } else {
            const dir = CONFIG.OUTPUT_DIR;
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            filePath = path.join(dir, CONFIG.OUTPUT_FILE);
        }

        // Mapear itens para formato esperado pelo cron endpoint
        const itensCron = itens.map(mapItemParaCron);

        const payload = {
            capturedAt: new Date().toISOString(),
            totalItens: itensCron.length,
            paginasFetched: meta.paginasFetched || 0,
            erros: meta.erros || 0,
            diasJanela: CONFIG.JANELA_DIAS,
            modalidades: CONFIG.MODALIDADES,
            ufs: CONFIG.UFS.length,
            itens: itensCron,
        };

        // Backup do cache existente
        if (fs.existsSync(filePath)) {
            const bk = filePath + '.backup';
            try { fs.renameSync(filePath, bk); } catch (_) {}
        }

        fs.writeFileSync(filePath, JSON.stringify(payload), 'utf8');
        const stats = fs.statSync(filePath);
        console.log(`\n✅ Cache salvo: ${filePath}`);
        console.log(`   Tamanho: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
        console.log(`   Editais: ${itensCron.length}`);
        return true;
    } catch (e) {
        console.error(`\n❌ Erro ao salvar cache: ${e.message}`);
        return false;
    }
}

// ═══════════════════════════════════════════════════════
// EXECUÇÃO
// ═══════════════════════════════════════════════════════

if (require.main === module) {
    const args = process.argv.slice(2);
    const semDetalhes = args.includes('--rapido') || args.includes('--listing-only');
    const opcoes = { incluirDetalhes: !semDetalhes };

    console.log(`\n🚀 Iniciando pré-carga PNCP (detalhes: ${opcoes.incluirDetalhes ? 'SIM' : 'NÃO'})`);
    console.log(`   Use --rapido para apenas listar sem detalhes\n`);

    preCarregarPncp(opcoes).then(r => {
        console.log(`\n✅ Finalizado: ${r.total} editais`);
        process.exit(0);
    }).catch(e => {
        console.error(`\n❌ Erro fatal: ${e.message}`);
        process.exit(1);
    });
}

module.exports = { preCarregarPncp, buscarDetalhes, buscarMetadados, buscarItens, buscarArquivos };
