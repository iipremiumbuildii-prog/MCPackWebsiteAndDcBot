// Draws the welcome card PNG (@napi-rs/canvas: prebuilt binaries, no build tools; nothing is downloaded but the
// member's avatar). Two looks:
//   - the owner's template, discord-bot/assets/welcome-bg.png (1100x500 PREMIUM SKYGEN art with a blank circle):
//     the avatar is drawn INSIDE the circle (clipped to its inner radius, so the template's gold ring stays on
//     top) and the display name small in white under the logo (auto-shrunk to fit);
//   - without that file, a generated PREMIUM SKYGEN banner with the same layout (dark navy, block pattern, pixel
//     stars, gold/purple accents, "WELCOME", the name, "MEMBER #N", the avatar circle with a gold ring).
// Headings use the pixel font (renders on hosts without fonts); the display name uses system fonts when there
// are any (emoji, accents), else the pixel font too.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import { drawPixelText, pixelTextWidth } from "./pixel-font.js";
import { cleanChatText } from "./format.js";

export const CARD_W = 1100;
export const CARD_H = 500;
export const DEFAULT_CIRCLE = Object.freeze({ x: 800, y: 250, r: 166 });
export const DEFAULT_NAME_SPOT = Object.freeze({ x: 290, y: 440, width: 380 });
export const BG_PATH = fileURLToPath(new URL("../../assets/welcome-bg.png", import.meta.url));
export const BRAND = Object.freeze({ gold: "#F5B301", ring: "#F5C542", purple: "#8B5CF6", navy: "#0F1631", circle: "#1B2550", sky: "#9AD7FF" });
const AVATAR_MAX_BYTES = 4 * 1024 * 1024;
const AVATAR_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
// text fonts first, then emoji fonts so a name like "Alex ✨" doesn't show a box (whichever the host has)
const NAME_FONT = '"Segoe UI", "Noto Sans", "DejaVu Sans", "Arial", "Segoe UI Emoji", "Noto Color Emoji", "Apple Color Emoji", sans-serif';

let bgCache = { path: null, mtimeMs: 0, image: null };

/** The owner's template image, or null when the file isn't there (re-read when the file changes). */
export async function loadBackground(path = BG_PATH) {
  let stat;
  try {
    stat = fs.statSync(path);
  } catch {
    return null;
  }
  if (bgCache.path === path && bgCache.mtimeMs === stat.mtimeMs) return bgCache.image;
  const image = await loadImage(fs.readFileSync(path));
  bgCache = { path, mtimeMs: stat.mtimeMs, image };
  return image;
}

/** The member's Discord avatar as PNG bytes, or null (no avatar URL, not Discord's CDN, too big, slow, error). */
export async function fetchAvatar(member, { fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) {
  let url;
  try {
    const opts = { extension: "png", size: 256, forceStatic: true };
    url = member?.displayAvatarURL?.(opts) ?? member?.user?.displayAvatarURL?.(opts);
    const u = new URL(url);
    if (u.protocol !== "https:" || !AVATAR_HOSTS.has(u.hostname)) return null;
    const res = await fetchImpl(u.href, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res?.ok || Number(res.headers?.get?.("content-length") ?? 0) > AVATAR_MAX_BYTES) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length && buf.length <= AVATAR_MAX_BYTES ? buf : null;
  } catch {
    return null;
  }
}

/** Display names as plain one-line text (control / zero-width characters removed), at most 32 characters. */
export function cleanName(name) {
  return [...cleanChatText(name, 64)].slice(0, 32).join("") || "New member";
}

/** A small seeded random generator, so the generated banner looks the same every time. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function drawGeneratedBackground(g, w, h, circle) {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#0B1026");
  sky.addColorStop(1, "#151D44");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // subtle Minecraft-style blocks: a 50 px grid, each block a slightly different shade with a light top edge
  const rand = rng(1234);
  for (let y = 0; y < h; y += 50) {
    for (let x = 0; x < w; x += 50) {
      g.fillStyle = `rgba(139, 92, 246, ${(0.015 + rand() * 0.045).toFixed(3)})`;
      g.fillRect(x + 1, y + 1, 48, 48);
      g.fillStyle = "rgba(255, 255, 255, 0.025)";
      g.fillRect(x + 1, y + 1, 48, 3);
    }
  }
  for (let i = 0; i < 46; i++) {
    const size = rand() < 0.25 ? 6 : 4;
    g.fillStyle = rand() < 0.5 ? "rgba(245, 179, 1, 0.75)" : "rgba(255, 255, 255, 0.7)";
    g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), size, size);
  }
  const glow = g.createRadialGradient(circle.x, circle.y, circle.r * 0.6, circle.x, circle.y, circle.r * 1.6);
  glow.addColorStop(0, "rgba(139, 92, 246, 0.45)");
  glow.addColorStop(1, "rgba(139, 92, 246, 0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  g.fillStyle = BRAND.gold;
  g.fillRect(0, 0, w, 8);
  g.fillStyle = BRAND.purple;
  g.fillRect(0, h - 8, w, 8);
}

/** The avatar (or a placeholder silhouette) clipped to the circle. Returns true when the real avatar was drawn. */
function drawAvatar(g, image, { x, y, r }) {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.closePath();
  g.clip();
  let drawn = false;
  if (image) {
    const side = Math.min(image.width, image.height); // centre crop to a square ("cover")
    g.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, x - r, y - r, r * 2, r * 2);
    drawn = true;
  } else {
    g.fillStyle = BRAND.circle;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.fillStyle = "#33407A";
    g.beginPath();
    g.arc(x, y - r * 0.22, r * 0.36, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(x, y + r * 0.72, r * 0.68, r * 0.52, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  return drawn;
}

/** Centred text on a baseline, shrunk until it fits maxW (system font, or the pixel font without fonts). */
function drawName(g, text, cx, baseline, maxW, startPx) {
  if (GlobalFonts.families.length) {
    let px = startPx;
    for (; px > 12; px -= 2) {
      g.font = `bold ${px}px ${NAME_FONT}`;
      if (g.measureText(text).width <= maxW) break;
    }
    let shown = text;
    while (shown.length > 1 && g.measureText(shown).width > maxW) shown = `${[...shown].slice(0, -2).join("")}…`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = "rgba(0, 0, 0, 0.55)";
    g.fillText(shown, cx + 2, baseline + 2);
    g.fillStyle = "#FFFFFF";
    g.fillText(shown, cx, baseline);
    return;
  }
  let scale = Math.max(1, Math.floor(startPx / 8));
  while (scale > 1 && pixelTextWidth(text, scale) > maxW) scale--;
  drawPixelText(g, text, cx, baseline - 7 * scale, scale, "#FFFFFF", { align: "center", shadow: "rgba(0,0,0,0.55)" });
}

/**
 * -> { png, width, height, template, avatarDrawn }
 * opts: name, memberNumber, avatar (PNG/JPEG bytes or null), background (an Image, null = generated, undefined =
 * load assets/welcome-bg.png), circle { x, y, r } (inner radius), nameSpot { x, y, width }, serverName.
 */
export async function renderWelcomeCard({ name, memberNumber = 0, avatar = null, background, circle = DEFAULT_CIRCLE, nameSpot = DEFAULT_NAME_SPOT, serverName = "PREMIUM SKYGEN" } = {}) {
  const bg = background === undefined ? await loadBackground().catch(() => null) : background;
  const w = bg ? bg.width : CARD_W;
  const h = bg ? bg.height : CARD_H;
  const canvas = createCanvas(w, h);
  const g = canvas.getContext("2d");
  let image = null;
  if (avatar) image = await loadImage(avatar).catch(() => null);
  const display = cleanName(name);

  if (bg) {
    g.drawImage(bg, 0, 0, w, h);
    const avatarDrawn = drawAvatar(g, image, circle);
    drawName(g, display, nameSpot.x, nameSpot.y, nameSpot.width, 34);
    return { png: await canvas.encode("png"), width: w, height: h, template: true, avatarDrawn };
  }

  drawGeneratedBackground(g, w, h, circle);
  drawPixelText(g, serverName.slice(0, 24), 72, 72, 4, BRAND.gold, { shadow: "rgba(0,0,0,0.6)" });
  drawPixelText(g, "WELCOME", 72, 130, 12, BRAND.gold, { shadow: "#5B3A00" });
  drawName(g, display, 72 + 246, 300, 520, 52);
  if (memberNumber > 0) drawPixelText(g, `MEMBER #${memberNumber}`, 72 + 246, 340, 4, BRAND.sky, { align: "center", shadow: "rgba(0,0,0,0.6)" });
  const avatarDrawn = drawAvatar(g, image, circle);
  g.lineWidth = 9;
  g.strokeStyle = BRAND.ring;
  g.beginPath();
  g.arc(circle.x, circle.y, circle.r + 4.5, 0, Math.PI * 2);
  g.stroke();
  return { png: await canvas.encode("png"), width: w, height: h, template: false, avatarDrawn };
}
