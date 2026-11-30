// @effect-diagnostics nodeBuiltinImport:off - Build configuration needs icon files before Expo/Vite initialize.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeZlib from "node:zlib";
import type { Plugin } from "vite-plus";
import { encodePngIco, WINDOWS_ICON_SIZES } from "./icon-export.ts";

function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (0xedb88320 & -(value & 1));
  }
  return (value ^ 0xffffffff) >>> 0;
}

function chunk(kind: string, data: Buffer): Buffer {
  const name = Buffer.from(kind, "ascii");
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([header, name, data, checksum]);
}

/** Original geometric fork glyph. No upstream or provider brand artwork is used. */
function forkIconPng(size: number, monochrome = false): Buffer {
  const pixels = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const stem = u >= 0.3 && u <= 0.4 && v >= 0.25 && v <= 0.8;
      const branch = u >= 0.35 && u <= 0.7 && v >= 0.45 && v <= 0.55;
      const tip = u >= 0.6 && u <= 0.7 && v >= 0.25 && v <= 0.55;
      const mark = stem || branch || tip;
      const offset = y * (1 + size * 4) + 1 + x * 4;
      pixels.set(
        mark ? [226, 232, 240, 255] : monochrome ? [0, 0, 0, 0] : [15, 23, 42, 255],
        offset,
      );
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", NodeZlib.deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function ensureForkBrandAssets(checkOnly = false): void {
  const directory = NodeURL.fileURLToPath(new URL("../../assets/fork/", import.meta.url));
  if (!checkOnly) NodeFS.mkdirSync(directory, { recursive: true });
  const write = (name: string, bytes: Buffer) => {
    const target = NodePath.join(directory, name);
    if (NodeFS.existsSync(target) && NodeFS.readFileSync(target).equals(bytes)) return;
    if (checkOnly) throw new Error(`Fork icon is missing or stale: ${name}`);
    NodeFS.writeFileSync(target, bytes);
  };
  for (const size of [16, 32, 180, 192, 256, 512, 1024]) {
    write(`icon-${size}.png`, forkIconPng(size));
  }
  write("icon-monochrome.png", forkIconPng(96, true));
  write(
    "icon.ico",
    encodePngIco(WINDOWS_ICON_SIZES.map((size) => ({ size, contents: forkIconPng(size) }))),
  );
}

/** Override inherited public-directory icons in both development and final web output. */
export function forkBrandAssetsPlugin(): Plugin {
  ensureForkBrandAssets();
  const directory = NodeURL.fileURLToPath(new URL("../../assets/fork/", import.meta.url));
  const files: Readonly<Record<string, string>> = {
    "favicon.ico": "icon.ico",
    "favicon-16x16.png": "icon-16.png",
    "favicon-32x32.png": "icon-32.png",
    "apple-touch-icon.png": "icon-180.png",
    "icon-192x192.png": "icon-192.png",
    "icon-512x512.png": "icon-512.png",
  };
  return {
    name: "t3-fork:brand-assets",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = request.url?.split("?", 1)[0]?.replace(/^\//, "") ?? "";
        const source = files[name];
        if (!source) return next();
        response.setHeader("Content-Type", name.endsWith(".ico") ? "image/x-icon" : "image/png");
        response.end(NodeFS.readFileSync(NodePath.join(directory, source)));
      });
    },
    writeBundle(options) {
      if (!options.dir) throw new Error("Fork web icons require a build output directory.");
      for (const [name, source] of Object.entries(files)) {
        NodeFS.copyFileSync(NodePath.join(directory, source), NodePath.join(options.dir, name));
      }
    },
  };
}
