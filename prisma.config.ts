import { config as loadEnv } from "dotenv";

import { defineConfig, env } from "prisma/config";

loadEnv();

if (!process.env.DATABASE_URL && process.env.NODE_ENV !== "production") {
  loadEnv({ path: ".env.example" });
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    seed: "tsx prisma/seed.ts"
  },
  engine: "classic",
  datasource: {
    url: env("DATABASE_URL")
  }
});
