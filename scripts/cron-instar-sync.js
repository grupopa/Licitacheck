#!/usr/bin/env node
/**
 * Background worker for Instar Technology sync.
 * Run via: node scripts/cron-instar-sync.js [--dry-run]
 *
 * This script runs outside the Next.js HTTP request lifecycle so it can
 * take as long as needed (~10 min for 490 portals × 1.2s rate limit).
 */

const { spawn } = require("child_process");
const path = require("path");

// Resolve project root
const PROJECT_ROOT = path.resolve(__dirname, "..");

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const startedAt = Date.now();

  console.log(`[instar-sync] Starting${dryRun ? " (DRY RUN)" : ""} at ${new Date().toISOString()}`);
  console.log(`[instar-sync] Project root: ${PROJECT_ROOT}`);

  try {
    // Use tsx to run TypeScript directly (same as `npx tsx`)
    const result = await new Promise((resolve, reject) => {
      const child = spawn(
        "npx",
        [
          "tsx",
          path.join(PROJECT_ROOT, "scripts", "cron-instar-sync-inner.ts"),
          ...(dryRun ? ["--dry-run"] : [])
        ],
        {
          cwd: PROJECT_ROOT,
          env: { ...process.env, NODE_ENV: "production" },
          stdio: "inherit",
        }
      );

      child.on("close", (code) => {
        if (code === 0) {
          resolve({ ok: true, exitCode: code });
        } else {
          resolve({ ok: false, exitCode: code });
        }
      });

      child.on("error", (err) => {
        reject(err);
      });
    });

    const duration = ((Date.now() - startedAt) / 1000).toFixed(0);
    console.log(`[instar-sync] Finished in ${duration}s, exitCode: ${result.exitCode}`);
    process.exit(result.exitCode ?? 0);
  } catch (err) {
    console.error(`[instar-sync] FATAL: ${err.message}`);
    process.exit(1);
  }
}

main();
