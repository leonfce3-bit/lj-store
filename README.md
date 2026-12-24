# LJ Store – Digital Goods & Gaming Gear

Vollständiger E-Commerce-Shop (deutschsprachig, Dark-Mode-first) für **digitale Geschenkkarten, Abonnements und Gaming-Peripherie** – mit Krypto-Checkout (BTC, LTC, USDT), QR-basierter Cross-Device-Zahlungssynchronisation, Kundenkonto, Rechnungs-/Versandverwaltung und Admin-Dashboard.

> **Wichtig:** Im Standardmodus (`PAYMENT_MODE=demo`) werden **keine echten Zahlungen** verarbeitet. Weitere Hinweise zu Demo-Grenzen und Recht findest du unten.

---

## 1. Schnellstart

Voraussetzungen:

- **Node.js ≥ 22.5** (getestet mit Node 26.15; nutzt das eingebaute Modul `node:sqlite`)
- npm (unter Windows/PowerShell ggf. `npm.cmd` statt `npm` verwenden, falls die Skriptausführung blockiert ist)

```powershell
npm install

# Entwicklung (Vite auf Port 5173 + API auf Port 3000)
npm run dev            # → http://localhost:5173

# Produktion (gebautes Frontend + API über einen Port)
npm run build
npm start              # → http://localhost:3000
```

- Beim ersten Start wird `data/lj-store.db` automatisch angelegt und mit **20 Produkten, 2 Kategorien, 7 Unterkategorien, Demo-Konten, Lizenzcodes und 6 Beispielbestellungen** befüllt.
- Der Server serviert im Produktionsmodus (`npm start`) das gebaute Frontend aus `dist/` inklusive SPA-Fallback für alle Routen.
- `npm run dev` proxied `/api` und `/ws` von Vite an `http://localhost:3000`.

### Öffentlich hosten

**Sofort online (ohne Konto, Cloudflare Quick Tunnel):**

```powershell
npm run build
npm run host
```

Startet den Shop im Produktionsmodus (`NODE_ENV=production`, `TRUST_PROXY=true`, `COOKIE_SECURE=true`, `DEV_MAIL_LINKS=true`, `APP_URL=<tunnel-url>`) und veröffentlicht ihn unter einer zufälligen `https://….trycloudflare.com`-Adresse. Die URL erscheint im Terminal und wird in `.host/public-url.txt` gespeichert; `cloudflared` lädt das Skript bei Bedarf automatisch nach `.tools/`. Die Verbindung bleibt nur bestehen, solange der Prozess läuft und der PC eingeschaltet ist – gedacht für Demo, Tests und Vorführungen, nicht für Dauerbetrieb.

**Dauerhaft online (Render + 26einkauf.com):**

- `render.yaml` ist als Render-Blueprint vorbereitet: Web-Service `lj-store` auf `0.5c-512mb` (entspricht Starter, nötig für Disk), Region Frankfurt, Node 24, Build `npm ci && npm run build`, Start `npm start`, Healthcheck `/api/health`, persistente 1-GB-Disk unter `/data` (SQLite-Datenbank + Outbox), `APP_URL=https://26einkauf.com` und Custom Domain `26einkauf.com` (inkl. `www`-Weiterleitung).
- Projekt zu GitHub pushen und in Render unter „New → Blueprint“ mit dem Repository verbinden (oder `render blueprints create` + `render blueprints approve`). Render legt Service, Disk und Custom Domain automatisch an.
- DNS der Domain auf Render zeigen:
  - **Cloudflare DNS:** zwei CNAME-Einträge `@` und `www` → `lj-store.onrender.com`, Proxy zunächst **DNS only** (grau), SSL/TLS-Modus **Full**. Keine AAAA-Einträge anlegen.
  - **Andere Anbieter:** A-Record `@` → `216.24.57.1` und CNAME `www` → `lj-store.onrender.com`.
- `ADMIN_PASSWORD` generiert Render automatisch (im Dashboard unter Environment ablesbar); Secrets (`STRIPE_*`, `DISCORD_WEBHOOK_URL`) dort eintragen. `.env` wird nicht eingecheckt.
- Ohne SMTP bleibt `DEV_MAIL_LINKS=true`, damit Verifizierungs-/Reset-Links in der Oberfläche erscheinen (Demo). Für echte Zahlungen `PAYMENT_MODE=live` sowie NOWPayments-/Stripe-Zugangsdaten setzen.

### Demo-Zugänge

| Rolle | E-Mail | Passwort |
|---|---|---|
| Admin | `admin@lj-store.de` | `Admin123!` |
| Kunde | `kunde@lj-store.de` | `Kunde123!` |

Die beiden Demo-Buttons auf der Login-Seite erscheinen nur bei Zugriff über `localhost` oder ein lokales Netzwerk (z. B. `192.168.x.x`). Über öffentliche Domains, Reverse-Proxys oder Tunnel werden die Demo-Zugangsdaten bewusst **nicht** über `/api/config` ausgeliefert.

### Datenbank zurücksetzen

```powershell
# Server vorher stoppen!
npm run reset-db       # löscht data/lj-store.db* und data/outbox/*.html
npm start              # legt beim Start frische Demo-Daten an
```

---

## 2. Funktionen

### Storefront

- **Startseite** mit Hero, Trust-Elementen, Kategoriekarten, beliebten Produkten, Digital/Physical-Vorteilspanels, 4-Schritte-Kaufprozess, Krypto-Zahlungsbanner, FAQ und CTA.
- **Shop** (`/shop`) mit Kategorie- und Unterkategorie-Filter, Typ-Filter (Digital/Physisch), Preisspannenfilter, Suche, Sortierung und mobiler Filterleiste; alle Filter als URL-Parameter teilbar.
- **Produktseite** (`/product/:slug`): Bildergalerie mit Vorschaubildern, Variantenauswahl, Mengenwahl, Lager-/Verfügbarkeitsanzeige, Preis mit Streichpreis-Rabatt, Warenkorb- und „Jetzt mit Krypto kaufen“-Button, Beschreibung, Specs, Liefer-/Rückgabehinweise, Bestelldetails und verwandte Produkte.
- **Digitale Produkte** zeigen Lizenz-/Einlösehinweise statt Versand; **physische Produkte** zeigen Versandkosten, Lieferzeit und Bestand.
- **Warenkorb-Drawer** und Warenkorbseite (`/cart`) mit Mengensteuerung, Fortschrittsanzeige bis zum kostenlosen Versand (ab 50 €) und Session-Persistenz über `localStorage`.
- Vollständig responsiv (Desktop, Tablet, Smartphone), Barrierefreiheit u. a. über Fokus-Styles, ARIA-Labels, `prefers-reduced-motion`.

### Checkout & Zahlung

- **Checkout** (`/checkout`) erfasst E-Mail, Vorname, Nachname, Straße + Hausnummer, PLZ, Stadt, Land (und optional Telefon). Für rein digitale Bestellungen ist keine Adresse nötig; bei physischen Artikeln wird die vollständige Lieferadresse serverseitig erzwungen.
- **Zahlart:** Kreditkarte (Visa, Mastercard, American Express – Kartenformular mit Karteninhaber, Kartennummer, Ablaufdatum und CVC; Abbuchung über Stripe Payment Intent, im Demo-Modus simuliert) sowie Bitcoin (BTC), Litecoin (LTC), Tether USD (USDT, Standardnetzwerk TRON TRC-20, konfigurierbar). EUR-Umrechnungskurse werden live über CoinGecko geladen (mit Fallback-Kursen) und der finale Krypto-Betrag wird serverseitig fixiert.
- **Zahlungsseite** (`/pay/:sessionId?token=…`): QR-Code (Wallet-App-kompatibel), Zahlungsadresse, exakter Betrag, Kopier-Buttons, Countdown, Fortschrittsanzeige (Zahlung ausstehend → Bestätigung → Freigeschaltet), Netzwerk-Hinweis, Live-Sync-Status und Bestellübersicht.
- **Cross-Device-Sync:** Die Zahlungssitzung ist serverseitig an ein zufälliges Sitzungstoken gebunden (nicht an IP oder Gerät). Der QR-Code auf dem PC verlinkt auf die mobile Zahlungsseite; Statusänderungen werden per WebSocket (`/ws?session=…&token=…`) an alle verbundenen Geräte gepusht, zusätzlich pollt die Seite alle 8 Sekunden als Fallback. Wird der Shop am PC über `localhost` geöffnet, ersetzt der Server die Loopback-Adresse im QR-Code durch die LAN-IP, sodass ein Smartphone im selben WLAN die Seite direkt öffnen kann.
- **Nach Zahlungseingang** werden digitale Lizenz-/Geschenkcodes aus dem Bestand zugewiesen und sofort angezeigt (sowie in Konto und E-Mail); physische Bestellungen wechseln auf „In Bearbeitung“ und werden nach Versand durch den Admin als „Versendet“ mit Tracking übernommen.
- **Schutzmechanismen:** serverseitige Preisberechnung (Client-Preise werden ignoriert), Lagerreservierung beim Anlegen der Sitzung mit Freigabe bei Ablauf/Storno, Schutz vor Doppelzahlung/Doppelzuweisung von Codes (transaktionale Updates), Deduplizierung von Zahlungsereignissen (Event-IDs), Ablauf von Sitzungen per Worker, Rate-Limits, Same-Origin-Schutz für schreibende API-Aufrufe, Session-Cookies (`httpOnly`, `SameSite=Lax`).

### Zahlungsmodi

| | `demo` (Standard) | `live` |
|---|---|---|
| Anbieter | eingebaute Simulation | NOWPayments (`/v1/payment`) |
| Adressen | deterministisch erzeugte Demo-Adressen (keine echten Wallets!) | echte `pay_address` von NOWPayments |
| Bestätigung | Button „Demo-Zahlung simulieren“ → Bestätigungen werden simuliert → nach `DEMO_CONFIRM_SECONDS` automatisch „bezahlt“ | NOWPayments-IPN an `/api/webhooks/nowpayments` mit HMAC-SHA512-Signaturprüfung |
| Voraussetzungen | keine | `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`, `APP_URL` |
| Eignung | Entwicklung, Tests, Demonstration | produktiver Einsatz (nicht in dieser Umgebung Ende-zu-Ende getestet, da keine echten Zugangsdaten hinterlegt sind) |

Im Live-Modus gibt der Server beim Start eine Warnung aus, wenn Pflichtwerte fehlen. Ohne konfiguriertes IPN-Secret antwortet der Webhook mit `503 WEBHOOK_NOT_CONFIGURED`, bei ungültiger Signatur mit `401`.

### Kundenkonto

- Registrierung mit E-Mail-Verifizierung, Login/Logout, Passwort vergessen/zurücksetzen.
- Kontoübersicht (`/account`) mit Statistiken, Bestellhistorie, freigeschalteten Codes, Sendungsverfolgung (Versanddienstleister + Trackingnummer), Adressdaten und Passwortwechsel (meldet andere Sitzungen ab).
- Ohne SMTP-Konfiguration (und außerhalb von `NODE_ENV=production`) werden Verifizierungs- und Reset-Links direkt in der Oberfläche angeboten; E-Mail-Inhalte landen zusätzlich als HTML-Dateien in `data/outbox/`.

### Admin-Dashboard (`/admin`)

Geschützter Bereich (nur Rolle `admin`), eigenständiges Layout mit Sidebar (mobil horizontale Tabs):

- **Dashboard:** Umsatz, Ø Bestellwert, Kundenkonten, offene Zahlungen, Umsatzdiagramm (SVG, 7/14/30/90 Tage), Top-Produkte, Umsatz nach Kryptowährung, Bestandswarnungen (≤ 5 Stück), letzte Bestellungen, Schnellzugriffe.
- **Produkte:** Anlegen/Bearbeiten/Löschen, Preise und Streichpreise, Kategorien/Unterkategorien, Typ, Sichtbarkeit, Empfehlung, Bild/Galerie, Specs, Varianten inkl. Aufpreisen und Beständen, Lizenzcode-Verwaltung (hinzufügen, Bestand, zuletzt angelegte Codes).
- **Bestellungen:** Suche und Filter, Detailansicht mit Kunden-, Adress-, Zahlungs- und Artikelinformationen, Zahlungssitzungen und Ereignisprotokoll, Statuswechsel für den Versand (Versanddienstleister + Trackingnummer erforderlich für „Versendet“), Storno mit Lagerfreigabe; digitale Bestellungen sind von Versandaktionen ausgenommen.
- **Kunden:** Übersicht, Detailansicht mit Bestellungen und Umsatz, Sperren/Entsperren, Rollenwechsel (Schutz vor Selbstsperre bzw. Selbst-Downgrade), Passwortwechsel führt zum Widerruf anderer Sitzungen.
- **Kategorien:** Kategorien und Unterkategorien pflegen; Kategorien mit Produkten können nicht gelöscht werden.

---

## 3. Konfiguration (`.env`)

`.env.example` nach `.env` kopieren und anpassen. Ohne `.env` läuft alles im Demo-Modus.

| Variable | Standard | Bedeutung |
|---|---|---|
| `NODE_ENV` | `development` | `production` aktiviert CSP und deaktiviert Dev-Mail-Links ohne SMTP |
| `HOST` / `PORT` | `0.0.0.0` / `3000` | Bind-Adresse und Port des Node-Servers |
| `APP_URL` | – | Öffentliche URL; im Live-Modus Pflicht (für Rückruf-URLs/QR-Links) |
| `DATA_DIR` | `./data` | Ablage für SQLite-Datenbank und E-Mail-Outbox |
| `PAYMENT_MODE` | `demo` | `demo` oder `live` |
| `PAYMENT_TTL_MINUTES` | `20` | Gültigkeit einer Zahlungssitzung (min. 5) |
| `DEMO_CONFIRM_SECONDS` | `8` | Simulationsdauer bis zur automatischen Freischaltung (min. 3) |
| `NOWPAYMENTS_API_KEY` | – | API-Key für Live-Zahlungen |
| `NOWPAYMENTS_IPN_SECRET` | – | Secret zur Prüfung der IPN-Signatur |
| `STRIPE_PUBLISHABLE_KEY` | – | Publishable Key für das Kartenformular (Stripe.js) |
| `STRIPE_SECRET_KEY` | – | Secret Key für Live-Kreditkartenzahlungen (Stripe Payment Intent) |
| `STRIPE_WEBHOOK_SECRET` | – | Signatur-Secret des Webhooks `/api/webhooks/stripe` |
| `DISCORD_WEBHOOK_URL` | – | Discord-Kanal-Webhook; sendet bei jeder bezahlten Bestellung Bestellnummer, ID, Artikel und Lieferadresse |
| `USDT_NETWORK` | `usdttrc20` | `usdttrc20`, `usdteth`, `usdtbsc`, `usdtmatic`, `usdtsol` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | – | SMTP-Zugang für echten Mailversand |
| `MAIL_FROM` | `LJ Store <no-reply@lj-store.de>` | Absenderadresse |
| `DEV_MAIL_LINKS` | automatisch | `true` erzwingt Dev-Links (Verifizierung/Reset) in Antworten |
| `COOKIE_SECURE` | `false` | `true` bei ausschließlich HTTPS |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@lj-store.de` / `Admin123!` | Initialer Admin-Account beim ersten Seed |
| `TRUST_PROXY` | `false` | `true` hinter Reverse-Proxy (nutzt `X-Forwarded-*`) |
| `SET_CSP` | `false` | `true` aktiviert die CSP auch außerhalb von `NODE_ENV=production` |

---

## 4. Projektstruktur

```
├─ server/                  Express-API + WebSocket + SQLite
│  ├─ index.js              Server-Start, Security-Header, Static/SPA-Fallback, Worker
│  ├─ config.js             Umgebungsvariablen & Konstanten (Währungen, Versand, TTL)
│  ├─ db.js                 Schema (node:sqlite)
│  ├─ seed.js / reset.js    Demo-Daten / Zurücksetzen
│  ├─ auth.js               scrypt-Passwort-Hashing, Session-Cookies, Same-Origin-Guard
│  ├─ mailer.js             SMTP / Outbox-HTML / Dev-Links
│  ├─ inventory.js          Varianten, Bestand, Lagerreservierung, Lizenzcodes
│  ├─ orders.js             Bestellserialisierung, Statuslogik
│  ├─ payments.js           Kurse, Demo- & NOWPayments-Anbindung, Worker, Webhook-Prüfung
│  ├─ realtime.js           WebSocket-Server mit Token-Autorisierung
│  ├─ rateLimit.js          In-Memory-Rate-Limits
│  └─ routes/               auth, account, admin, catalog, checkout, webhook
├─ src/                     React 19 + TypeScript + Vite
│  ├─ pages/                Home, Shop, Product, Cart, Checkout, Payment, Auth, Account, Admin (+ admin/)
│  ├─ components/           UI, Layout (Header/Drawer/Footer), Modal, ProductCard
│  ├─ context/              Config, Auth, Cart, Toast
│  ├─ lib/                  API-Client, Formatierung
│  └─ styles/               modulare CSS-Schichten (base, layout, home, shop, product, cart, payment, auth-account, admin)
├─ public/images/           selbst erzeugte SVG-Produktbilder & Kategorie-Artworks
├─ scripts/
│  ├─ generate-assets.mjs   erzeugt alle SVG-Artworks neu
│  ├─ host-public.mjs       startet Server + Cloudflare-Quick-Tunnel (npm run host)
│  └─ smoke-test.mjs        End-to-End-API-/WebSocket-Test
├─ render.yaml              Render-Blueprint für dauerhaftes Hosting
└─ data/                    SQLite-DB, Outbox (zur Laufzeit erzeugt, nicht eingecheckt)
```

### Seitenrouten

`/` · `/shop` · `/product/:slug` · `/cart` · `/checkout` · `/pay/:sessionId` · `/login` · `/register` · `/verify-email` · `/forgot-password` · `/reset-password` · `/account` · `/admin` (mit `?tab=dashboard|products|orders|customers|categories`) · 404-Seite

### Wichtige API-Endpunkte

- `GET /api/config`, `GET /api/categories`, `GET /api/products`, `GET /api/products/:slug`, `GET /api/rates`
- `POST /api/checkout/sessions` → Bestellung + Zahlungssitzung (`sessionId`, `token`, `mobileUrl`)
- `GET /api/payment-sessions/:id?token=…`, `POST /api/payment-sessions/:id/demo/confirm` (nur Demo-Modus)
- `POST /api/webhooks/nowpayments`, `POST /api/webhooks/stripe` (Raw-Body, Signaturprüfung)
- `WS /ws?session=…&token=…` → `payment:update`-Events
- `/api/auth/*`, `/api/account/*`, `/api/admin/*`

---

## 5. Tests & Qualitätssicherung

```powershell
# Server im Demo-Modus starten (am besten mit frischer DB)
npm start
# In einem zweiten Terminal:
node scripts/smoke-test.mjs
```

Der Smoke-Test prüft u. a. Katalog, Registrierung/Verifizierung/Passwort-Reset, Checkout-Validierung, digitale und physische Demo-Zahlungen inkl. WebSocket-Updates, Lizenzcode-Zuweisung, Versand-Update, Webhook-Schutz und Admin-Funktionen. **Achtung:** Der Test erzeugt echte Daten in der Datenbank – danach `npm run reset-db` ausführen und den Server neu starten.

Zusätzlich wurden die Oberflächen im kopflosen Edge (Desktop 1440 px, Mobil 390 px) durchgespielt: Login, Warenkorb-Drawer, Checkout, Demo-Zahlung inkl. bezahlter Ansicht, Konto, alle Admin-Tabs inkl. Modale, Registrierung/Verifizierung und Passwort-vergessen – ohne Konsolenfehler und ohne horizontales Überlaufen.

Assets neu erzeugen (optional, alle Bilder sind bereits enthalten):

```powershell
node scripts/generate-assets.mjs
```

---

## 6. Demo-Grenzen & rechtliche Hinweise

- **Keine echten Zahlungen im Demo-Modus.** Demo-Adressen sind keine kontrollierten Wallets; Zahlungen und Bestätigungen werden ausschließlich simuliert. Im Live-Modus erfolgt die Abwicklung über NOWPayments; eine echte Live-Transaktion wurde hier mangels Zugangsdaten nicht durchgeführt.
- **Produktdaten und Marken sind Demo-Inhalte.** Alle genannten Marken und Produktnamen (z. B. Netflix, Spotify, Xbox, PlayStation, Nintendo, Microsoft) sind Eigentum ihrer jeweiligen Inhaber und werden nur zur Beschreibung verwendet. Es besteht keine Partnerschaft oder Autorisierung durch diese Unternehmen.
- **Nur rechtmäßig weiterveräußerbare Waren.** Digitale Produkte werden als Geschenkkarten-, Gutschein- oder Lizenzcodes ohne Account- oder Passwortweitergabe beschrieben. Für einen echten gewerblichen Betrieb müssen eigene Lieferantenverträge bzw. autorisierte Bezugsquellen sowie die rechtlichen Rahmenbedingungen (u. a. Impressum, Datenschutzerklärung, Widerrufsrecht bei digitalen Inhalten, Verbraucherschutz, Steuern, Jugendschutz) eigenständig geprüft und umgesetzt werden.
- **Rechtstexte fehlen.** Es sind bewusst keine fertigen AGB-/Datenschutz-/Impressumsseiten hinterlegt; die Hinweise im Footer und an den Formularen sind Demo-Texte und ersetzen keine Rechtsberatung.
- **E-Mail-Versand.** Ohne SMTP werden Nachrichten nur in `data/outbox/` abgelegt und Links im UI angezeigt. Für den Produktivbetrieb SMTP konfigurieren und `NODE_ENV=production` setzen.
- **Sicherheit.** Vor einem öffentlichen Deployment: starke Admin-Zugangsdaten setzen, HTTPS erzwingen (`COOKIE_SECURE=true`, Reverse-Proxy mit `TRUST_PROXY=true`), Backups für `data/` einrichten und die Demo-Konten entfernen bzw. Passwörter ändern.
