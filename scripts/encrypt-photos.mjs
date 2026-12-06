#!/usr/bin/env node
// 照片加密工具：把明文照片转成只能被应用解密的 .enc 文件
//
// 用法：
//   node scripts/encrypt-photos.mjs <输入目录> <输出目录>
//   node scripts/encrypt-photos.mjs ./photos ./photos-enc
//
// 产物格式：[12 字节 IV][AES-256-GCM 密文]
// 直接访问这些文件只会拿到二进制乱码，必须由前端用同一口令派生的密钥解密。
//
// 注意：口令硬编码在前端 app.js 的 PHOTO_PASSPHRASE 里，两边必须一致。
// 它挡的是「复制链接直接下载」，不是抵御逆向。

import fs from "node:fs";
import path from "node:path";

// 与前端 app.js 中的常量保持一致
export const PHOTO_PASSPHRASE = "rollcall-photo-2029";
export const PHOTO_SALT = "rollcall-photo-salt-v1";
const PBKDF2_ITERATIONS = 150000;
const IV_BYTES = 12;

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function deriveKey() {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(PHOTO_PASSPHRASE),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: enc.encode(PHOTO_SALT), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
}

async function encryptBuffer(plain, key) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return Buffer.concat([Buffer.from(iv), Buffer.from(cipher)]);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (IMAGE_EXT.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

async function main() {
  const [srcArg, dstArg] = process.argv.slice(2);
  if (!srcArg || !dstArg) {
    console.error("用法: node scripts/encrypt-photos.mjs <输入目录> <输出目录>");
    process.exit(1);
  }
  const srcDir = path.resolve(srcArg);
  const dstDir = path.resolve(dstArg);
  if (!fs.existsSync(srcDir)) {
    console.error(`输入目录不存在: ${srcDir}`);
    process.exit(1);
  }

  const key = await deriveKey();
  const files = walk(srcDir);
  if (!files.length) {
    console.error(`在 ${srcDir} 下没有找到图片`);
    process.exit(1);
  }

  let totalIn = 0;
  let totalOut = 0;
  const started = Date.now();

  for (const file of files) {
    const rel = path.relative(srcDir, file);
    const target = path.join(dstDir, `${rel}.enc`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const plain = fs.readFileSync(file);
    const encrypted = await encryptBuffer(plain, key);
    fs.writeFileSync(target, encrypted);
    totalIn += plain.length;
    totalOut += encrypted.length;
    console.log(`  ${rel}  ${(plain.length / 1024).toFixed(0)}KB → ${(encrypted.length / 1024).toFixed(0)}KB`);
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log("");
  console.log(`完成 ${files.length} 张，用时 ${seconds}s`);
  console.log(`总体积 ${(totalIn / 1048576).toFixed(2)}MB → ${(totalOut / 1048576).toFixed(2)}MB`);
  console.log(`输出目录: ${dstDir}`);
  console.log("");
  console.log("把输出目录里的 .enc 文件按原相对路径上传到素材库即可（例如 photos/2/熊大.jpg.enc）");
  console.log(`密钥指纹: ${toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(PHOTO_PASSPHRASE))).slice(0, 16)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
