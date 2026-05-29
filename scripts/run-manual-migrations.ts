#!/usr/bin/env tsx
/**
 * Roda as manual-migrations pendentes usando a conexão Prisma existente.
 * Uso: npx tsx scripts/run-manual-migrations.ts
 *
 * Requer DATABASE_PUBLIC_URL (URL externa do Railway) ou DATABASE_URL.
 * No Railway: Settings → Postgres → DATABASE_PUBLIC_URL
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// Railway injeta DATABASE_URL com host interno (só funciona dentro da rede Railway).
// DATABASE_PUBLIC_URL usa o proxy externo e funciona de qualquer lugar.
const dbUrl = process.env.DATABASE_PUBLIC_URL ?? process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("Erro: defina DATABASE_PUBLIC_URL ou DATABASE_URL antes de rodar.");
  process.exit(1);
}
process.env.DATABASE_URL = dbUrl;

const prisma = new PrismaClient();

const MIGRATIONS_DIR = path.join(process.cwd(), "prisma", "manual-migrations");

// Lista aqui quais migrations rodar (em ordem)
const PENDING = [
  "014_radar_index_meta.sql",
  "001_gin_trgm_radar_search.sql",
  "015_radar_item_catalog_indexes.sql",
];

async function main() {
  console.log("Conectando ao banco...");
  await prisma.$connect();

  for (const filename of PENDING) {
    const filepath = path.join(MIGRATIONS_DIR, filename);

    if (!fs.existsSync(filepath)) {
      console.warn(`  [SKIP] ${filename} — arquivo não encontrado`);
      continue;
    }

    const sql = fs.readFileSync(filepath, "utf-8");

    // Remove comentários e linhas vazias para logging limpo
    const preview = sql
      .split("\n")
      .filter((l) => l.trim() && !l.trim().startsWith("--"))
      .slice(0, 3)
      .join(" ")
      .slice(0, 120);

    console.log(`\n▶ Rodando ${filename}...`);
    console.log(`  ${preview}...`);

    try {
      // CREATE INDEX CONCURRENTLY não pode rodar dentro de transaction,
      // então executamos statement por statement fora de transação.
      const statements = sql
        .split(";")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.startsWith("--"));

      for (const stmt of statements) {
        await prisma.$executeRawUnsafe(stmt + ";");
      }

      console.log(`  ✓ ${filename} concluído`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      // "already exists" é ok — migration idempotente
      if (msg.includes("already exists")) {
        console.log(`  ✓ ${filename} — já aplicado (ignorando)`);
      } else {
        console.error(`  ✗ Erro em ${filename}:`, msg);
        process.exit(1);
      }
    }
  }

  console.log("\n✅ Migrations concluídas.");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
