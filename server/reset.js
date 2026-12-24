import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Deliberately does not import db.js so the SQLite files are not opened/locked.
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(rootDir, 'data');

if (!fs.existsSync(dataDir)) {
  console.log('Keine Datenbank vorhanden – beim nächsten Start wird automatisch neu geseedet.');
  process.exit(0);
}

let removed = 0;
for (const name of fs.readdirSync(dataDir)) {
  if (name.startsWith('lj-store.db')) {
    fs.rmSync(path.join(dataDir, name), { force: true });
    removed++;
  }
}
const outbox = path.join(dataDir, 'outbox');
if (fs.existsSync(outbox)) {
  for (const name of fs.readdirSync(outbox)) {
    if (name.endsWith('.html')) fs.rmSync(path.join(outbox, name), { force: true });
  }
}
console.log(`Datenbank zurückgesetzt (${removed} Datei(en)). Beim nächsten Start werden Demo-Daten neu angelegt.`);
