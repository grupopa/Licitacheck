/**
 * Script para sincronizar o catálogo CATMAT/CATSER do Compras.gov.br
 * Executar: npx tsx scripts/sync-catalog.ts
 */

import { Prisma } from "@prisma/client";
import { prisma } from "../server/infra/database/db";

const COMPRAS_API_URL = "https://dadosabertos.compras.gov.br";
const TIMEOUT_MS = 15_000;

interface CatalogMaterialApiItem {
  codigoItem: number;
  codigoGrupo?: number | null;
  nomeGrupo?: string | null;
  codigoClasse?: number | null;
  nomeClasse?: string | null;
  codigoPdm?: number | null;
  nomePdm?: string | null;
  descricaoItem: string;
  statusItem?: boolean | null;
  itemSustentavel?: boolean | null;
  codigo_ncm?: string | null;
  descricao_ncm?: string | null;
  dataHoraAtualizacao?: string | null;
}

interface CatalogServiceApiItem {
  codigoServico: number;
  nomeServico: string;
  codigoSecao?: number | null;
  nomeSecao?: string | null;
  codigoDivisao?: number | null;
  nomeDivisao?: string | null;
  codigoGrupo?: number | null;
  nomeGrupo?: string | null;
  codigoClasse?: number | null;
  nomeClasse?: string | null;
  codigoSubclasse?: number | null;
  nomeSubclasse?: string | null;
  codigoCpc?: number | null;
  exclusivoCentralCompras?: boolean | null;
  statusServico?: boolean | null;
  dataHoraAtualizacao?: string | null;
}

interface CatalogApiResponse<T> {
  resultado?: T[];
  totalRegistros?: number;
  paginasRestantes?: number;
}

function normalizeCatalogText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

async function fetchPage<T>(
  endpoint: string,
  page: number,
  pageSize: number
): Promise<CatalogApiResponse<T>> {
  const url = `${COMPRAS_API_URL}${endpoint}?pagina=${page}&tamanhoPagina=${pageSize}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return (await response.json()) as CatalogApiResponse<T>;
  } catch (error) {
    clearTimeout(timeout);
    throw error;
  }
}

async function upsertMaterial(item: CatalogMaterialApiItem) {
  const normalizedSearchText = normalizeCatalogText(
    [item.codigoItem, item.descricaoItem, item.nomeGrupo, item.nomeClasse, item.nomePdm]
      .filter(Boolean)
      .join(" ")
  );

  await prisma.catalogMaterial.upsert({
    where: { code: item.codigoItem },
    update: {
      description: item.descricaoItem,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      pdmCode: item.codigoPdm ?? null,
      pdmName: item.nomePdm ?? null,
      status: item.statusItem ?? null,
      sustainable: item.itemSustentavel ?? null,
      ncmCode: item.codigo_ncm ?? null,
      ncmDescription: item.descricao_ncm ?? null,
      normalizedSearchText,
      rawData: item as unknown as Prisma.InputJsonValue,
      sourceUpdatedAt: item.dataHoraAtualizacao ? new Date(item.dataHoraAtualizacao) : null,
    },
    create: {
      code: item.codigoItem,
      description: item.descricaoItem,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      pdmCode: item.codigoPdm ?? null,
      pdmName: item.nomePdm ?? null,
      status: item.statusItem ?? null,
      sustainable: item.itemSustentavel ?? null,
      ncmCode: item.codigo_ncm ?? null,
      ncmDescription: item.descricao_ncm ?? null,
      normalizedSearchText,
      rawData: item as unknown as Prisma.InputJsonValue,
      sourceUpdatedAt: item.dataHoraAtualizacao ? new Date(item.dataHoraAtualizacao) : null,
    },
  });
}

async function upsertServiceItem(item: CatalogServiceApiItem) {
  const normalizedSearchText = normalizeCatalogText(
    [
      item.codigoServico,
      item.nomeServico,
      item.nomeGrupo,
      item.nomeClasse,
      item.nomeSubclasse,
      item.nomeSecao,
      item.nomeDivisao,
    ]
      .filter(Boolean)
      .join(" ")
  );

  await prisma.catalogServiceItem.upsert({
    where: { code: item.codigoServico },
    update: {
      name: item.nomeServico,
      sectionCode: item.codigoSecao ?? null,
      sectionName: item.nomeSecao ?? null,
      divisionCode: item.codigoDivisao ?? null,
      divisionName: item.nomeDivisao ?? null,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      subclassCode: item.codigoSubclasse ?? null,
      subclassName: item.nomeSubclasse ?? null,
      cpcCode: item.codigoCpc ?? null,
      centralPurchasingOnly: item.exclusivoCentralCompras ?? null,
      status: item.statusServico ?? null,
      normalizedSearchText,
      rawData: item as unknown as Prisma.InputJsonValue,
      sourceUpdatedAt: item.dataHoraAtualizacao ? new Date(item.dataHoraAtualizacao) : null,
    },
    create: {
      code: item.codigoServico,
      name: item.nomeServico,
      sectionCode: item.codigoSecao ?? null,
      sectionName: item.nomeSecao ?? null,
      divisionCode: item.codigoDivisao ?? null,
      divisionName: item.nomeDivisao ?? null,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      subclassCode: item.codigoSubclasse ?? null,
      subclassName: item.nomeSubclasse ?? null,
      cpcCode: item.codigoCpc ?? null,
      centralPurchasingOnly: item.exclusivoCentralCompras ?? null,
      status: item.statusServico ?? null,
      normalizedSearchText,
      rawData: item as unknown as Prisma.InputJsonValue,
      sourceUpdatedAt: item.dataHoraAtualizacao ? new Date(item.dataHoraAtualizacao) : null,
    },
  });
}

async function syncCatalogType(type: "CATMAT" | "CATSER", options: {
  startPage?: number;
  pages?: number;
  pageSize?: number;
  delay?: number;
}) {
  const startPage = options.startPage ?? 1;
  const maxPages = options.pages ?? 10;
  const pageSize = options.pageSize ?? 500;
  const delay = options.delay ?? 500;

  const endpoint = type === "CATMAT"
    ? "/modulo-material/4_consultarItemMaterial"
    : "/modulo-servico/6_consultarItemServico";

  console.log(`\n📦 Sincronizando ${type}...`);
  console.log(`   Páginas: ${startPage} a ${startPage + maxPages - 1}`);
  console.log(`   Tamanho página: ${pageSize}`);

  let totalSaved = 0;
  let pagesSynced = 0;

  for (let page = startPage; page < startPage + maxPages; page++) {
    try {
      const response = await fetchPage(
        endpoint,
        page,
        pageSize
      );

      const items = response.resultado ?? [];
      if (items.length === 0) {
        console.log(`   ✅ Página ${page}: sem registros`);
        break;
      }

      for (const item of items) {
        if (type === "CATMAT") {
          await upsertMaterial(item as CatalogMaterialApiItem);
        } else {
          await upsertServiceItem(item as CatalogServiceApiItem);
        }
        totalSaved++;
      }

      pagesSynced++;
      const progress = ((page - startPage + 1) / maxPages * 100).toFixed(1);
      console.log(`   📄 Página ${page}: ${items.length} registros (${progress}% completo, ${totalSaved} salvos)`);

      // Respeita rate limit
      if (delay > 0 && page < startPage + maxPages - 1) {
        await new Promise(r => setTimeout(r, delay));
      }

      // Para se não há mais páginas
      if ((response.paginasRestantes ?? 0) <= 0) {
        console.log(`   🏁 Última página atingida`);
        break;
      }
    } catch (error) {
      console.error(`   ❌ Erro na página ${page}:`, error instanceof Error ? error.message : error);
      // Continua para próxima página após erro
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  console.log(`\n✅ ${type} sync concluído:`);
  console.log(`   Páginas sincronizadas: ${pagesSynced}`);
  console.log(`   Registros salvos: ${totalSaved}`);

  return { type, pagesSynced, totalSaved };
}

async function main() {
  console.log("🚀 Iniciando sync do catálogo CATMAT/CATSER...\n");

  const args = process.argv.slice(2);
  const type = args[0] as "CATMAT" | "CATSER" | "all" | undefined;
  const startPage = parseInt(args[1] ?? "1");
  const pages = parseInt(args[2] ?? "10");

  if (type === "CATMAT" || type === "CATSER") {
    await syncCatalogType(type, { startPage, pages, pageSize: 500, delay: 500 });
  } else {
    // Sync ambos - materiais primeiro (são mais comuns)
    await syncCatalogType("CATMAT", { startPage, pages, pageSize: 500, delay: 500 });
    await syncCatalogType("CATSER", { startPage, pages: Math.min(pages, 5), pageSize: 500, delay: 500 });
  }

  // Mostra contagem final
  const matCount = await prisma.catalogMaterial.count();
  const serCount = await prisma.catalogServiceItem.count();
  console.log(`\n📊 Banco de catálogo:`);
  console.log(`   CATMAT: ${matCount} registros`);
  console.log(`   CATSER: ${serCount} registros`);

  await prisma.$disconnect();
}

main().catch(console.error);
