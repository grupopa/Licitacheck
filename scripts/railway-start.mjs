import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";
const npxCommand = isWindows ? "npx.cmd" : "npx";
const port = process.env.PORT || "3000";
const shouldPushSchema = process.env.RUN_DB_PUSH_ON_START !== "false";
const shouldBootstrapAdmin =
  Boolean(process.env.ADMIN_BOOTSTRAP_EMAIL?.trim()) &&
  Boolean(process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim());

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: process.env,
      ...options
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} ${args.join(" ")} exited with code ${code ?? "unknown"}`));
    });

    child.on("error", reject);
  });
}

async function pushSchemaWithRetry() {
  const maxAttempts = 10;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      console.log(`[railway-start] Running Prisma db push (attempt ${attempt}/${maxAttempts}).`);
      await run(npxCommand, ["prisma", "db", "push", "--skip-generate"]);
      console.log("[railway-start] Prisma schema is synchronized.");
      return;
    } catch (error) {
      console.error("[railway-start] Prisma db push failed.", error);

      if (attempt === maxAttempts) {
        throw error;
      }

      await delay(4000);
    }
  }
}

async function bootstrapAdminIfConfigured() {
  if (!shouldBootstrapAdmin) {
    console.log("[railway-start] Admin bootstrap skipped because credentials were not provided.");
    return;
  }

  console.log("[railway-start] Bootstrapping admin user from environment variables.");
  await run(npxCommand, ["tsx", "scripts/bootstrap-admin.ts"]);
  console.log("[railway-start] Admin bootstrap completed.");
}

async function main() {
  if (shouldPushSchema) {
    await pushSchemaWithRetry();
  }

  await bootstrapAdminIfConfigured();

  console.log(`[railway-start] Starting Next.js on 0.0.0.0:${port}.`);

  const nextServer = spawn(
    npxCommand,
    ["next", "start", "-H", "0.0.0.0", "-p", port],
    {
      stdio: "inherit",
      env: process.env
    }
  );

  nextServer.on("exit", (code) => {
    process.exit(code ?? 1);
  });

  nextServer.on("error", (error) => {
    console.error("[railway-start] Failed to start Next.js.", error);
    process.exit(1);
  });
}

main().catch((error) => {
  console.error("[railway-start] Fatal startup error.", error);
  process.exit(1);
});
