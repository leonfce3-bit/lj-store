#!/usr/bin/env node
/**
 * Öffentliches Hosting per Cloudflare Quick Tunnel.
 *
 * Startet den LJ-Store im Produktionsmodus (gebautes Frontend aus dist/ + API)
 * und veröffentlicht ihn über einen kostenlosen, sofort erreichbaren
 * https://<zufall>.trycloudflare.com-Endpunkt – ohne Konto oder Domain.
 *
 *   npm run host
 *
 * Hinweis: Quick Tunnels sind für Demo/Test gedacht; die URL lebt nur solange
 * dieser Prozess (und der PC) läuft. Für dauerhaftes Hosting siehe render.yaml.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toolsDir = path.join(rootDir, '.tools');
const hostDir = path.join(rootDir, '.host');
const port = Number(process.env.PORT || 3000);
const cloudflaredBin = path.join(toolsDir, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');

fs.mkdirSync(toolsDir, { recursive: true });
fs.mkdirSync(hostDir, { recursive: true });

function log(msg) {
  console.log(`[host ${new Date().toLocaleTimeString('de-DE')}] ${msg}`);
}

function cloudflaredDownloadUrl() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  if (process.platform === 'win32') return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-${arch}.exe`;
  if (process.platform === 'darwin') return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-${arch}.tgz`;
  return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`;
}

async function ensureCloudflared() {
  if (fs.existsSync(cloudflaredBin)) return;
  log('cloudflared nicht gefunden – lade Binary von GitHub herunter …');
  const res = await fetch(cloudflaredDownloadUrl(), { redirect: 'follow' });
  if (!res.ok) throw new Error(`Download fehlgeschlagen: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(cloudflaredBin, buf);
  if (process.platform !== 'win32') fs.chmodSync(cloudflaredBin, 0o755);
  log(`cloudflared gespeichert (${(buf.length / 1024 / 1024).toFixed(1)} MB)`);
}

if (!fs.existsSync(path.join(rootDir, 'dist', 'index.html'))) {
  console.error('dist/index.html fehlt. Bitte zuerst "npm run build" ausführen.');
  process.exit(1);
}

await ensureCloudflared();

let serverProc = null;
let tunnelProc = null;
let publicUrl = '';
let stopping = false;

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of [serverProc, tunnelProc]) {
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }
  }
  setTimeout(() => process.exit(code), 300).unref();
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => shutdown(0));

function startServer(url) {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    HOST: process.env.HOST || '0.0.0.0',
    PORT: String(port),
    APP_URL: url,
    TRUST_PROXY: 'true',
    COOKIE_SECURE: 'true',
    DEV_MAIL_LINKS: 'true',
  };
  serverProc = spawn(process.execPath, [path.join(rootDir, 'server', 'index.js')], {
    cwd: rootDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout.on('data', (chunk) => process.stdout.write(chunk));
  serverProc.stderr.on('data', (chunk) => process.stderr.write(chunk));
  serverProc.on('exit', (code) => {
    log(`Server beendet (Code ${code}).`);
    shutdown(code ?? 1);
  });
}

async function main() {
  log(`Starte Cloudflare-Tunnel zu http://127.0.0.1:${port} …`);
  tunnelProc = spawn(
    cloudflaredBin,
    ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate', '--logfile', path.join(hostDir, 'cloudflared.log'), '--loglevel', 'info'],
    { cwd: rootDir, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let serverStarted = false;
  const urlPattern = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

  // cloudflared schreibt die öffentliche URL in eine Box auf stderr.
  let buffer = '';
  tunnelProc.stderr.on('data', (chunk) => {
    buffer += chunk.toString();
    const text = chunk.toString();
    if (!publicUrl) {
      const match = buffer.match(urlPattern);
      if (match) {
        publicUrl = match[0];
        fs.writeFileSync(path.join(hostDir, 'public-url.txt'), publicUrl + '\n');
        log('══════════════════════════════════════════════════════════════');
        log(`  Öffentliche URL:  ${publicUrl}`);
        log('══════════════════════════════════════════════════════════════');
        if (!serverStarted) {
          serverStarted = true;
          startServer(publicUrl);
        }
      }
      // keep buffer bounded while waiting for URL
      if (buffer.length > 20000) buffer = buffer.slice(-20000);
    }
    if (/ERR|error|failed/i.test(text) && !/level=info/i.test(text) && !publicUrl) {
      process.stderr.write(text);
    }
  });

  tunnelProc.on('exit', (code) => {
    if (!stopping) {
      log(`Cloudflare-Tunnel beendet (Code ${code}).`);
      shutdown(code ?? 1);
    }
  });

  const timeout = setTimeout(() => {
    if (!publicUrl) {
      log('Timeout: Cloudflare hat keine öffentliche URL geliefert. Siehe .host/cloudflared.log');
      shutdown(1);
    }
  }, 60_000);
  timeout.unref();
}

await main();
