#!/usr/bin/env node
/**
 * generate-pwa-icons.mjs
 * Gera todos os ícones PWA do LicitaCheck usando @napi-rs/canvas.
 * Executar: node scripts/generate-pwa-icons.mjs
 */

import { createCanvas } from "@napi-rs/canvas";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, "../public/icons");

const SIZES = [72, 96, 128, 144, 152, 192, 384, 512];
const BRAND_COLOR = "#2563EB"; // blue-600
const ACCENT_COLOR = "#22C55E"; // green-500
const DARK_BLUE = "#1E40AF"; // blue-800

function drawIcon(ctx, size) {
  const s = size / 512;

  // Background
  ctx.fillStyle = BRAND_COLOR;
  ctx.beginPath();
  ctx.roundRect(0, 0, 512 * s, 512 * s, 64 * s);
  ctx.fill();

  // White document lines
  ctx.fillStyle = "white";
  ctx.beginPath();
  ctx.roundRect(80 * s, 100 * s, 352 * s, 36 * s, 8 * s);
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(80 * s, 165 * s, 280 * s, 28 * s, 6 * s);
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(80 * s, 218 * s, 320 * s, 28 * s, 6 * s);
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(80 * s, 271 * s, 240 * s, 28 * s, 6 * s);
  ctx.fill();

  // Green checkmark circle
  ctx.fillStyle = ACCENT_COLOR;
  ctx.beginPath();
  ctx.arc(420 * s, 140 * s, 50 * s, 0, Math.PI * 2);
  ctx.fill();

  // Checkmark
  ctx.strokeStyle = "white";
  ctx.lineWidth = 8 * s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(400 * s, 140 * s);
  ctx.lineTo(415 * s, 155 * s);
  ctx.lineTo(440 * s, 125 * s);
  ctx.stroke();

  // Dark blue button at bottom
  ctx.fillStyle = DARK_BLUE;
  ctx.beginPath();
  ctx.roundRect(80 * s, 380 * s, 352 * s, 60 * s, 12 * s);
  ctx.fill();
}

async function generateIcons() {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  for (const size of SIZES) {
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext("2d");
    drawIcon(ctx, size);

    const buffer = canvas.toBuffer("image/png");
    const outputPath = join(OUTPUT_DIR, `icon-${size}x${size}.png`);
    writeFileSync(outputPath, buffer);
    console.log(`Generated: icon-${size}x${size}.png`);
  }

  // Generate shortcut icons (96x96)
  const shortcutSizes = [96, 96];
  for (const iconName of ["search", "star", "calendar"]) {
    const canvas = createCanvas(96, 96);
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = BRAND_COLOR;
    ctx.beginPath();
    ctx.roundRect(0, 0, 96, 96, 16);
    ctx.fill();

    ctx.fillStyle = "white";
    ctx.font = `bold ${40}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const emoji = iconName === "search" ? "🔍" : iconName === "star" ? "⭐" : "📅";
    ctx.fillText(emoji, 48, 48);

    const buffer = canvas.toBuffer("image/png");
    writeFileSync(join(OUTPUT_DIR, `${iconName}.png`), buffer);
    console.log(`Generated: ${iconName}.png`);
  }

  // Generate screenshots (placeholder - real screenshots need manual capture)
  for (const name of ["dashboard", "mobile"]) {
    const width = name === "dashboard" ? 1280 : 390;
    const height = name === "dashboard" ? 720 : 844;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#1a1a2e";
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "white";
    ctx.font = `bold ${Math.round(width * 0.04)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LicitaCheck", width / 2, height / 2);

    const buffer = canvas.toBuffer("image/png");
    writeFileSync(join(OUTPUT_DIR, "../screenshots", `${name}.png`), buffer);
    console.log(`Generated: screenshots/${name}.png`);
  }

  console.log("\n✅ All PWA icons generated successfully!");
}

generateIcons().catch(console.error);
