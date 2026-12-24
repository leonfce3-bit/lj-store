import crypto from 'node:crypto';
import { config } from './config.js';
import { all, get, run, tx } from './db.js';
import { hashPassword } from './auth.js';
import { allocateLicensesForOrder } from './orders.js';
import { nowIso, slugify } from './util.js';

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function keySegment(length = 4) {
  let out = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  return out;
}

function makeLicenseCode(prefix) {
  return `${prefix}-${keySegment()}-${keySegment()}-${keySegment()}`;
}

const CATEGORIES = [
  {
    slug: 'streaming',
    name: 'Streaming & Entertainment',
    description: 'Offizielle Geschenkkarten und Abo-Codes für Streaming, Gaming und digitale Dienste. Sofort nach Zahlungseingang in deinem Konto.',
    image: '/images/categories/streaming.svg',
    accent: '#4f8cff',
    sortOrder: 1,
    subcategories: [
      { slug: 'netflix', name: 'Netflix', sortOrder: 1 },
      { slug: 'weitere-streaming', name: 'Weitere Streaming-Dienste', sortOrder: 2 },
      { slug: 'digitale-abos', name: 'Digitale Abonnements', sortOrder: 3 },
    ],
  },
  {
    slug: 'gaming',
    name: 'Gaming Peripherals',
    description: 'Keyboards, Mäuse, Mousepads und Zubehör, die dein Setup auf das nächste Level heben. Kuratiert, auf Lager und schnell geliefert.',
    image: '/images/categories/gaming.svg',
    accent: '#38bdf8',
    sortOrder: 2,
    subcategories: [
      { slug: 'gaming-keyboards', name: 'Gaming Keyboards', sortOrder: 1 },
      { slug: 'gaming-maeuse', name: 'Gaming Mäuse', sortOrder: 2 },
      { slug: 'mousepads', name: 'Mousepads', sortOrder: 3 },
      { slug: 'gaming-zubehoer', name: 'Gaming Zubehör', sortOrder: 4 },
    ],
  },
];

const PRODUCTS = [
  // ───────────────────────── Streaming & Entertainment ─────────────────────────
  {
    slug: 'netflix-geschenkkarte',
    name: 'Netflix Geschenkkarte',
    brand: 'Netflix',
    category: 'streaming',
    subcategory: 'netflix',
    type: 'digital',
    shortDescription: 'Netflix Guthaben als digitaler Geschenkcode – flexibel aufladen und ohne Abo-Bindung streamen.',
    description:
      'Mit der Netflix Geschenkkarte lädst du dein eigenes Netflix-Konto unkompliziert auf – ganz ohne Bank- oder Kreditkartendaten weiterzugeben.\n\nDer Geschenkcode wird dir nach bestätigter Zahlung sofort in deinem Kundenkonto und per E-Mail angezeigt. Einfach im Netflix-Konto unter „Guthaben einlösen“ eingeben und weiterschauen. Ideal als Geschenk oder für alle, die ihre Streaming-Kosten flexibel im Blick behalten möchten.\n\nDu erwirbst einen offiziellen Aktivierungscode für ein eigenes Netflix-Konto. Es handelt sich nicht um einen geteilten Account – deine Zugangsdaten bleiben jederzeit bei dir.',
    priceCents: 1500,
    compareAtCents: null,
    sku: 'LJ-NF-GIFT',
    image: '/images/products/netflix-card.svg',
    badge: 'Bestseller',
    rating: 4.9,
    reviewCount: 214,
    soldCount: 1840,
    featured: 1,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Gültig für Netflix-Konten in Deutschland. Einlösbar über „Guthaben einlösen“ im Netflix-Konto. Kein Bargeldersatz, nicht erstattungsfähig.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Geschenkcode' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Einlösung', value: 'Netflix-Konto (DE)' },
      { label: 'Region', value: 'Deutschland' },
      { label: 'Gültigkeit', value: '24 Monate ab Kauf' },
    ],
    variantLabel: 'Wert',
    variants: [
      { id: '15', label: '15 €', priceDeltaCents: 0 },
      { id: '25', label: '25 €', priceDeltaCents: 1000 },
      { id: '50', label: '50 €', priceDeltaCents: 3500 },
      { id: '100', label: '100 €', priceDeltaCents: 8500 },
    ],
    keyPrefix: 'NF-GIFT',
  },
  {
    slug: 'netflix-premium-geschenk-abo',
    name: 'Netflix Premium Geschenk-Abo',
    brand: 'Netflix',
    category: 'streaming',
    subcategory: 'netflix',
    type: 'digital',
    shortDescription: 'Netflix Premium für 1, 3 oder 6 Monate als Aktivierungscode für dein eigenes Konto.',
    description:
      'Verschenke Kinoabende en masse: Das Netflix Premium Geschenk-Abo schaltet dein eigenes Netflix-Konto für den gewählten Zeitraum in den Premium-Tarif mit 4K UHD und HDR.\n\nNach erfolgreicher Zahlung erhältst du einen Aktivierungscode, den du direkt in deinem Netflix-Konto einlöst. Der Code ist an kein Gerät gebunden und funktioniert auf Smart-TV, Smartphone, Tablet und Laptop.\n\nHinweis: Es wird kein fertiger Account mit Zugangsdaten verkauft. Du verwendest dein eigenes, rechtmäßig erworbenes Netflix-Konto und löst lediglich das Guthaben ein.',
    priceCents: 1999,
    compareAtCents: 2199,
    sku: 'LJ-NF-ABO',
    image: '/images/products/netflix-abo.svg',
    badge: 'Neu',
    rating: 4.8,
    reviewCount: 64,
    soldCount: 420,
    featured: 0,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Aktivierungscode für ein bestehendes Netflix-Konto in Deutschland. Tarifabhängige Einschränkungen möglich. Kein Account-Verkauf.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Aktivierungscode' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Auflösung', value: 'Bis zu 4K UHD + HDR' },
      { label: 'Region', value: 'Deutschland' },
      { label: 'Einlösung', value: 'Eigenes Netflix-Konto' },
    ],
    variantLabel: 'Laufzeit',
    variants: [
      { id: '1m', label: '1 Monat', priceDeltaCents: 0 },
      { id: '3m', label: '3 Monate', priceDeltaCents: 3500 },
      { id: '6m', label: '6 Monate', priceDeltaCents: 7500 },
    ],
    keyPrefix: 'NF-ABO',
  },
  {
    slug: 'spotify-premium-geschenkkarte',
    name: 'Spotify Premium Geschenkkarte',
    brand: 'Spotify',
    category: 'streaming',
    subcategory: 'weitere-streaming',
    type: 'digital',
    shortDescription: 'Werbefreies Musikstreaming inklusive Offline-Modus – als digitaler Geschenkcode für 3, 6 oder 12 Monate.',
    description:
      'Mehr Musik, keine Werbung: Mit der Spotify Premium Geschenkkarte streamst du Millionen Songs in hoher Qualität, lädst Playlists für unterwegs herunter und überspringst so viele Titel, wie du möchtest.\n\nDer Code wird nach Zahlungseingang sofort freigeschaltet und kann in deinem Spotify-Konto oder direkt beim Abschluss eines Premium-Abos eingelöst werden. Perfekt für dich selbst oder als Geschenk für Musikfans.\n\nFür die Einlösung benötigst du ein Spotify-Konto. Bereits laufende Premium-Abos können sich je nach Region und Kontostatus verlängern.',
    priceCents: 3299,
    compareAtCents: null,
    sku: 'LJ-SPOT-GIFT',
    image: '/images/products/spotify-card.svg',
    badge: 'Beliebt',
    rating: 4.8,
    reviewCount: 156,
    soldCount: 960,
    featured: 1,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Digitale Geschenkkarte für Spotify Premium. Einlösbar für Konten in Deutschland. Nicht für bestehende Familien- oder Duo-Tarife als Ersatz verwendbar.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Geschenkcode' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Enthalten', value: 'Premium, werbefrei, Offline-Modus' },
      { label: 'Region', value: 'Deutschland' },
      { label: 'Einlösung', value: 'Spotify-Konto' },
    ],
    variantLabel: 'Laufzeit',
    variants: [
      { id: '3m', label: '3 Monate', priceDeltaCents: 0 },
      { id: '6m', label: '6 Monate', priceDeltaCents: 2700 },
      { id: '12m', label: '12 Monate', priceDeltaCents: 7700 },
    ],
    keyPrefix: 'SPOT-PREM',
  },
  {
    slug: 'disney-plus-geschenkkarte',
    name: 'Disney+ Geschenkkarte',
    brand: 'Disney+',
    category: 'streaming',
    subcategory: 'weitere-streaming',
    type: 'digital',
    shortDescription: 'Disney, Pixar, Marvel, Star Wars und National Geographic – als digitaler Geschenkcode.',
    description:
      'Mit der Disney+ Geschenkkarte holst du dir Geschichten für die ganze Familie auf den Bildschirm: Klassiker aus dem Disney-Archiv, Marvel-Blockbuster, Star-Wars-Serien und Dokumentationen von National Geographic.\n\nDer Geschenkcode wird nach bestätigter Zahlung sofort bereitgestellt und lässt sich in deinem Disney+-Konto einlösen. Du kannst ihn auch wunderbar verschenken – ganz ohne Versandkosten.\n\nDie Einlösung erfolgt in einem Disney+-Konto für die Region Deutschland. Das Angebot kann je nach aktuellem Katalog variieren.',
    priceCents: 2999,
    compareAtCents: null,
    sku: 'LJ-DIS-GIFT',
    image: '/images/products/disney-card.svg',
    badge: '',
    rating: 4.7,
    reviewCount: 82,
    soldCount: 510,
    featured: 0,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Digitaler Geschenkcode für Disney+ in Deutschland. Einlösung im Disney+-Konto erforderlich. Nicht mit anderen Rabattaktionen kombinierbar.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Geschenkcode' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Inhalte', value: 'Disney, Pixar, Marvel, Star Wars u. a.' },
      { label: 'Region', value: 'Deutschland' },
      { label: 'Einlösung', value: 'Disney+-Konto' },
    ],
    variantLabel: 'Laufzeit',
    variants: [
      { id: '3m', label: '3 Monate', priceDeltaCents: 0 },
      { id: '6m', label: '6 Monate', priceDeltaCents: 2700 },
      { id: '12m', label: '12 Monate', priceDeltaCents: 7800 },
    ],
    keyPrefix: 'DIS-GIFT',
  },
  {
    slug: 'youtube-premium-geschenkkarte',
    name: 'YouTube Premium Geschenkkarte',
    brand: 'YouTube',
    category: 'streaming',
    subcategory: 'weitere-streaming',
    type: 'digital',
    shortDescription: 'Videos ohne Werbung, Hintergrundwiedergabe und YouTube Music – digitaler Geschenkcode.',
    description:
      'YouTube Premium macht dein YouTube-Erlebnis unterbrechungsfrei: Videos laufen ohne Werbeanzeigen, du kannst sie herunterladen und auch bei gesperrtem Bildschirm weiterhören. YouTube Music ist ebenfalls enthalten.\n\nDer Geschenkcode wird nach Zahlungseingang sofort in deinem Kundenkonto angezeigt und per E-Mail zugestellt. Einfach im YouTube-Konto unter „Mitgliedschaften“ einlösen – fertig.\n\nDie Einlösung setzt ein Google-Konto voraus. Je nach Kontoregion können Abweichungen beim Leistungsumfang bestehen.',
    priceCents: 3599,
    compareAtCents: null,
    sku: 'LJ-YT-PREM',
    image: '/images/products/youtube-card.svg',
    badge: '',
    rating: 4.7,
    reviewCount: 48,
    soldCount: 295,
    featured: 0,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Digitaler Geschenkcode für YouTube Premium. Einlösung mit Google-Konto in Deutschland. Kein Ersatz für laufende Mitgliedschaften ohne Kulanz des Anbieters.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Geschenkcode' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Enthalten', value: 'YouTube Premium & YouTube Music' },
      { label: 'Region', value: 'Deutschland' },
      { label: 'Einlösung', value: 'Google-Konto' },
    ],
    variantLabel: 'Laufzeit',
    variants: [
      { id: '3m', label: '3 Monate', priceDeltaCents: 0 },
      { id: '6m', label: '6 Monate', priceDeltaCents: 3200 },
      { id: '12m', label: '12 Monate', priceDeltaCents: 9600 },
    ],
    keyPrefix: 'YT-PREM',
  },
  {
    slug: 'xbox-game-pass-ultimate',
    name: 'Xbox Game Pass Ultimate',
    brand: 'Xbox',
    category: 'streaming',
    subcategory: 'digitale-abos',
    type: 'digital',
    shortDescription: 'Hunderte Spiele auf Konsole, PC und im Cloud Gaming – als digitaler Abo-Code.',
    description:
      'Xbox Game Pass Ultimate öffnet dir die Tür zu hunderten Spielen: Neue Releases am Erscheinungstag, Klassiker aus über 20 Jahren Gaming-Geschichte und EA Play – spielbar auf Konsole, PC, Smartphone und Tablet.\n\nDein Code wird nach bestätigter Zahlung sofort ausgegeben und per E-Mail zugestellt. Einlösbar über redeem.microsoft.com mit deinem Microsoft-Konto.\n\nDas Abo ist für neue und bestehende Game-Pass-Mitglieder geeignet und verlängert sich nicht automatisch – du bestimmst selbst, ob du danach verlängerst.',
    priceCents: 1999,
    compareAtCents: 2199,
    sku: 'LJ-XGPU-ABO',
    image: '/images/products/gamepass-card.svg',
    badge: 'Bestseller',
    rating: 4.8,
    reviewCount: 118,
    soldCount: 780,
    featured: 1,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Digitaler Code für Xbox Game Pass Ultimate. Einlösung über redeem.microsoft.com. Für Konten in Deutschland; ggf. Zahlungsmittel zur Verifizierung erforderlich.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Abo-Code' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Plattformen', value: 'Xbox, PC, Cloud Gaming' },
      { label: 'Region', value: 'Deutschland' },
      { label: 'Einlösung', value: 'redeem.microsoft.com' },
    ],
    variantLabel: 'Laufzeit',
    variants: [
      { id: '1m', label: '1 Monat', priceDeltaCents: 0 },
      { id: '3m', label: '3 Monate', priceDeltaCents: 3800 },
    ],
    keyPrefix: 'XGPU',
  },
  {
    slug: 'playstation-plus-extra',
    name: 'PlayStation Plus Extra',
    brand: 'PlayStation',
    category: 'streaming',
    subcategory: 'digitale-abos',
    type: 'digital',
    shortDescription: 'Online-Multiplayer plus der Spielekatalog mit hunderten PS4- und PS5-Titeln.',
    description:
      'PlayStation Plus Extra verbindet Online-Multiplayer mit einem ständig wachsenden Katalog aus hunderten PS4- und PS5-Spielen. Lade dir Titel aus dem Spielekatalog herunter und spiele sie, solange sie im Katalog verfügbar sind.\n\nDer Code wird nach Zahlungseingang sofort bereitgestellt. Einfach im PlayStation Store auf deiner Konsole oder im Web einlösen. Monats- und Jahresoptionen stehen zur Auswahl.\n\nEin PlayStation Network-Konto für die Region Deutschland wird benötigt. Der Spielekatalog kann sich im Laufe der Zeit ändern.',
    priceCents: 3999,
    compareAtCents: null,
    sku: 'LJ-PS-PLUS',
    image: '/images/products/psplus-card.svg',
    badge: '',
    rating: 4.7,
    reviewCount: 73,
    soldCount: 365,
    featured: 0,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Digitaler Code für PlayStation Plus Extra. Einlösung im PlayStation Store mit PSN-Konto (Region Deutschland). Kein Code für Essential- oder Premium-Tarif.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Abo-Code' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Enthalten', value: 'Online-Multiplayer + Spielekatalog' },
      { label: 'Region', value: 'Deutschland' },
      { label: 'Einlösung', value: 'PlayStation Store' },
    ],
    variantLabel: 'Laufzeit',
    variants: [
      { id: '3m', label: '3 Monate', priceDeltaCents: 0 },
      { id: '12m', label: '12 Monate', priceDeltaCents: 7500 },
    ],
    keyPrefix: 'PS-PLUS',
  },
  {
    slug: 'nintendo-switch-online-erweiterungspaket',
    name: 'Nintendo Switch Online + Erweiterungspaket',
    brand: 'Nintendo',
    category: 'streaming',
    subcategory: 'digitale-abos',
    type: 'digital',
    shortDescription: 'Online spielen, Retrozocker und Erweiterungspaket – als Einzel- oder Familienmitgliedschaft.',
    description:
      'Mit Nintendo Switch Online + Erweiterungspaket spielst du online gegen Freunde und Fans weltweit, sicherst deine Spielstände in der Cloud und erhältst Zugriff auf ausgewählte N64-, Game-Boy-Advance- und Mega-Drive-Klassiker.\n\nWähle zwischen der Einzelmitgliedschaft oder dem Familienpaket für bis zu acht Nintendo-Konten. Dein Code wird nach bestätigter Zahlung sofort zugestellt und im Nintendo eShop eingelöst.\n\nDie Mitgliedschaft verlängert sich nicht automatisch. Ein Nintendo-Konto für die Region Europa wird vorausgesetzt.',
    priceCents: 3999,
    compareAtCents: null,
    sku: 'LJ-NSO-EXP',
    image: '/images/products/nso-card.svg',
    badge: '',
    rating: 4.8,
    reviewCount: 39,
    soldCount: 214,
    featured: 0,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: 'Digitaler Code für Nintendo Switch Online + Erweiterungspaket (12 Monate). Einlösung im Nintendo eShop (Europa). Familienpaket für bis zu 8 Konten.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Mitgliedschaftscode' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Laufzeit', value: '12 Monate' },
      { label: 'Region', value: 'Europa' },
      { label: 'Einlösung', value: 'Nintendo eShop' },
    ],
    variantLabel: 'Mitgliedschaft',
    variants: [
      { id: 'single', label: 'Einzelmitgliedschaft', priceDeltaCents: 0 },
      { id: 'family', label: 'Familienpaket (bis 8 Konten)', priceDeltaCents: 3000 },
    ],
    keyPrefix: 'NSO-EXP',
  },
  {
    slug: 'microsoft-365-family',
    name: 'Microsoft 365 Family – 12 Monate',
    brand: 'Microsoft',
    category: 'streaming',
    subcategory: 'digitale-abos',
    type: 'digital',
    shortDescription: 'Word, Excel, PowerPoint, Outlook und 1 TB OneDrive für bis zu sechs Personen.',
    description:
      'Microsoft 365 Family bringt die Office-Apps auf all deine Geräte: Word, Excel, PowerPoint und Outlook in der Vollversion für PC, Mac, Tablet und Smartphone – für bis zu sechs Personen mit jeweils 1 TB OneDrive-Speicher.\n\nDein Aktivierungscode wird nach Zahlungseingang sofort zugestellt und über dein Microsoft-Konto unter account.microsoft.com/services eingelöst. Die Laufzeit beträgt 12 Monate ab Einlösung.\n\nIdeal für Familien, WGs oder alle, die ihre Dokumente, Fotos und Projekte sicher in der Cloud verwalten möchten.',
    priceCents: 6999,
    compareAtCents: 9900,
    sku: 'LJ-M365-FAM',
    image: '/images/products/m365-card.svg',
    badge: '−29 %',
    rating: 4.8,
    reviewCount: 57,
    soldCount: 310,
    featured: 0,
    deliveryNote: 'Sofort nach Zahlungseingang',
    licenseNote: '12-Monats-Abo für Microsoft 365 Family. Einmalige Zahlung, keine automatische Verlängerung. Einlösung mit Microsoft-Konto.',
    specs: [
      { label: 'Produktart', value: 'Digitaler Lizenzschlüssel' },
      { label: 'Lieferung', value: 'Sofort per E-Mail & Kundenkonto' },
      { label: 'Nutzer', value: 'Bis zu 6 Personen' },
      { label: 'Speicher', value: '1 TB OneDrive pro Person' },
      { label: 'Laufzeit', value: '12 Monate' },
    ],
    variantLabel: '',
    variants: [],
    keyPrefix: 'M365-FAM',
  },

  // ───────────────────────── Gaming Keyboards ─────────────────────────
  {
    slug: 'aurora-k75-pro',
    name: 'Aurora K75 Pro',
    brand: 'LJ Labs',
    category: 'gaming',
    subcategory: 'gaming-keyboards',
    type: 'physical',
    shortDescription: '75-%-Custom-Keyboard mit Gasket-Mount, Aluminium-Chassis und hot-swapbaren Switches.',
    description:
      'Die Aurora K75 Pro ist unser Allrounder für alle, die mehr aus ihrem Setup herausholen wollen. Das CNC-gefräste Aluminium-Chassis sitzt auf einem Gasket-Mount und dämpft jeden Tastendruck angenehm weich – ohne dabei an Präzision zu verlieren.\n\nHot-swapbare Sockets erlauben dir, die Switches jederzeit zu wechseln, ganz ohne Löten. Onboard-Speicher für drei Profile, ein hochwertiger Drehregler und eine kompakte 75-%-Anordnung mit Pfeiltasten machen sie zur idealen Basis für Gaming und Produktivität.\n\nLieferumfang: Aurora K75 Pro, USB-C-Kabel, Keycap-Puller, 2,4-GHz-Dongle. Deine Auswahl beim Switch bestimmt das Tippgefühl: Linear für schnelle, direkte Eingaben, Taktil für spürbaren Druckpunkt oder Silent für maximale Ruhe.',
    priceCents: 14990,
    compareAtCents: 17990,
    sku: 'LJ-KB-AUR75',
    stock: 0,
    image: '/images/products/keyboard-aurora.svg',
    badge: 'Bestseller',
    rating: 4.9,
    reviewCount: 128,
    soldCount: 840,
    featured: 1,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Layout', value: '75 % · DE ISO' },
      { label: 'Mount', value: 'Gasket Mount' },
      { label: 'Gehäuse', value: 'CNC-Aluminium, eloxiert' },
      { label: 'Verbindung', value: 'USB-C, 2,4 GHz, Bluetooth 5.3' },
      { label: 'Akku', value: '4.000 mAh' },
      { label: 'Besonderheit', value: 'Hot-Swap, Drehregler, 3 Profile' },
    ],
    variantLabel: 'Switch',
    variants: [
      { id: 'linear', label: 'Linear', priceDeltaCents: 0, stock: 8 },
      { id: 'tactile', label: 'Taktil', priceDeltaCents: 0, stock: 6 },
      { id: 'silent', label: 'Silent', priceDeltaCents: 0, stock: 4 },
    ],
  },
  {
    slug: 'vortex-tkl-elite',
    name: 'Vortex TKL Elite',
    brand: 'Kestrel',
    category: 'gaming',
    subcategory: 'gaming-keyboards',
    type: 'physical',
    shortDescription: 'Turnierfähiges Tenkeyless-Keyboard mit schnellem Auslösepunkt und robustem Aluminium-Top.',
    description:
      'Die Vortex TKL Elite wurde für kompetitives Spielen entwickelt. Die Tenkeyless-Bauform schafft Platz für präzise Mausbewegungen, während die Aluminium-Oberschale für Stabilität sorgt.\n\nDie abgestimmten Linearschalter lösen früh und gleichmäßig aus. Eine feine Per-Key-Beleuchtung in Eisblau setzt dezente Akzente – ohne dich im Dunkeln im Stich zu lassen. Die abnehmbare USB-C-Buchse macht sie zum idealen Begleiter für LAN-Partys.\n\nErhältlich in Schwarz oder Weiß, jeweils mit deutschem ISO-Layout.',
    priceCents: 12990,
    compareAtCents: null,
    sku: 'LJ-KB-VTX80',
    stock: 0,
    image: '/images/products/keyboard-vortex.svg',
    badge: '',
    rating: 4.8,
    reviewCount: 86,
    soldCount: 512,
    featured: 0,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Layout', value: 'TKL · DE ISO' },
      { label: 'Schalter', value: 'Kestrel Speed Linear' },
      { label: 'Gehäuse', value: 'Aluminium-Top, Kunststoff-Bottom' },
      { label: 'Verbindung', value: 'USB-C, abnehmbar' },
      { label: 'Beleuchtung', value: 'Per-Key, Eisblau' },
      { label: 'Extras', value: 'Onboard-Speicher, N-Key-Rollover' },
    ],
    variantLabel: 'Farbe',
    variants: [
      { id: 'black', label: 'Schwarz', priceDeltaCents: 0, stock: 9 },
      { id: 'white', label: 'Weiß', priceDeltaCents: 0, stock: 5 },
    ],
  },
  {
    slug: 'nebula-60-he',
    name: 'Nebula 60 HE',
    brand: 'LJ Labs',
    category: 'gaming',
    subcategory: 'gaming-keyboards',
    type: 'physical',
    shortDescription: '60-%-Hall-Effect-Keyboard mit Rapid Trigger, einstellbarem Auslöseweg und 8.000-Hz-Polling.',
    description:
      'Die Nebula 60 HE setzt auf magnetische Hall-Effect-Switches statt klassischer Federn. Dadurch kannst du den Auslösepunkt jedes einzelnen Keys digital einstellen – und mit Rapid Trigger sofort reagieren, sobald du die Taste loslässt.\n\nMit 8.000 Hz Polling Rate, anpassbaren Dead Zones und einem kompakten 60-%-Layout ist sie für Valorant, CS2 und alles gemacht, wo Millisekunden zählen. Das solide Aluminium-Chassis bleibt dabei angenehm leicht.\n\nDie Konfiguration erfolgt bequem über die Web-App im Browser – ganz ohne zusätzliche Software. Lieferumfang: Keyboard, USB-C-Kabel, Keycap-Puller, Kurzanleitung.',
    priceCents: 16990,
    compareAtCents: 18990,
    sku: 'LJ-KB-NEB60',
    stock: 0,
    image: '/images/products/keyboard-nebula.svg',
    badge: 'Neu',
    rating: 4.9,
    reviewCount: 42,
    soldCount: 231,
    featured: 1,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Layout', value: '60 % · DE ISO' },
      { label: 'Switches', value: 'Magnetisch, Hall-Effect' },
      { label: 'Polling', value: '8.000 Hz' },
      { label: 'Auslösung', value: '0,1–4,0 mm einstellbar' },
      { label: 'Features', value: 'Rapid Trigger, Web-App, 5 Profile' },
      { label: 'Verbindung', value: 'USB-C' },
    ],
    variantLabel: 'Ausführung',
    variants: [
      { id: 'black', label: 'Magnetic Black', priceDeltaCents: 0, stock: 6 },
      { id: 'white', label: 'Magnetic White', priceDeltaCents: 0, stock: 3 },
    ],
  },

  // ───────────────────────── Gaming Mäuse ─────────────────────────
  {
    slug: 'phantom-x2-wireless',
    name: 'Phantom X2 Wireless',
    brand: 'Nyx',
    category: 'gaming',
    subcategory: 'gaming-maeuse',
    type: 'physical',
    shortDescription: 'Ultraleichte symmetrische Funkmaus mit 8.000-Hz-Sensor und bis zu 90 Stunden Akku.',
    description:
      'Die Phantom X2 Wireless ist auf reine Performance getrimmt: 58 Gramm leicht, symmetrisch geformt und mit einem optischen Sensor ausgestattet, der sich bis auf 30.000 DPI einstellen lässt.\n\nDank 8.000-Hz-Polling über den mitgelieferten 2,4-GHz-Empfänger reagiert jede Bewegung spürbar direkter als bei klassischen 1.000-Hz-Mäusen. Die PTFE-Gleiter sorgen für ein geschmeidiges Gefühl auf Stoff- und Hybridpads.\n\nDer Akku hält bei normaler Nutzung bis zu 90 Stunden und lässt sich per USB-C schnell nachladen. Wähle zwischen Schwarz und Weiß.',
    priceCents: 9990,
    compareAtCents: 11990,
    sku: 'LJ-MS-PHX2',
    stock: 0,
    image: '/images/products/mouse-phantom.svg',
    badge: 'Bestseller',
    rating: 4.8,
    reviewCount: 203,
    soldCount: 1120,
    featured: 1,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Gewicht', value: '58 g' },
      { label: 'Sensor', value: 'Optisch, bis 30.000 DPI' },
      { label: 'Polling', value: 'bis 8.000 Hz (2,4 GHz)' },
      { label: 'Tasten', value: '6 programmierbar' },
      { label: 'Akku', value: 'bis 90 Stunden, USB-C' },
      { label: 'Gleiter', value: 'PTFE, abgerundet' },
    ],
    variantLabel: 'Farbe',
    variants: [
      { id: 'black', label: 'Black', priceDeltaCents: 0, stock: 20 },
      { id: 'white', label: 'White', priceDeltaCents: 0, stock: 12 },
    ],
  },
  {
    slug: 'titan-mmo-pro',
    name: 'Titan MMO Pro',
    brand: 'Nyx',
    category: 'gaming',
    subcategory: 'gaming-maeuse',
    type: 'physical',
    shortDescription: 'Ergonomische MMO-Maus mit 16 programmierbaren Tasten und Daumenauflage.',
    description:
      'Die Titan MMO Pro gibt dir alle Fähigkeiten direkt unter den Daumen. Zwölf seitliche Tasten sind in einem ergonomischen 4×3-Raster angeordnet und lassen sich frei belegen – für Rotationen, Makros oder Shortcuts.\n\nDie ausladende Daumenauflage und die gummierte Oberfläche geben auch in langen Sessions sicheren Halt. Ein präziser 26.000-DPI-Sensor, Onboard-Speicher für fünf Profile und eine dritte Scrollrad-Achse runden das Paket ab.\n\nVerbunden wird per USB-C oder 2,4-GHz-Funk. Die Akkulaufzeit liegt bei bis zu 70 Stunden.',
    priceCents: 8990,
    compareAtCents: null,
    sku: 'LJ-MS-TTNMMO',
    stock: 15,
    image: '/images/products/mouse-titan.svg',
    badge: '',
    rating: 4.7,
    reviewCount: 74,
    soldCount: 328,
    featured: 0,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Gewicht', value: '112 g' },
      { label: 'Sensor', value: 'Optisch, bis 26.000 DPI' },
      { label: 'Tasten', value: '16 programmierbar' },
      { label: 'Verbindung', value: 'USB-C, 2,4 GHz' },
      { label: 'Akku', value: 'bis 70 Stunden' },
      { label: 'Extras', value: '5 Onboard-Profile, 4-Wege-Scrollrad' },
    ],
    variantLabel: '',
    variants: [],
  },
  {
    slug: 'vector-8k-tournament',
    name: 'Vector 8K Tournament',
    brand: 'Kestrel',
    category: 'gaming',
    subcategory: 'gaming-maeuse',
    type: 'physical',
    shortDescription: 'Leichte Esports-Maus mit 8.000-Hz-Funk, 55 Gramm und optimierter Klickmechanik.',
    description:
      'Die Vector 8K Tournament ist für Spieler gemacht, die jedes Detail ihres Inputs ernst nehmen. Mit nur 55 Gramm, einer grifffreundlichen Low-Profile-Form und optischen Switches für 8.000-Hz-Abfragen gehört sie zur schnellen Liga.\n\nDie vorgespannten Haupttasten lösen knackig und ohne spürbares Pre-Travel aus. Der Sensor liefert saubere Tracking-Werte bis 32.000 DPI, und die Wireless-Latenz bleibt dank eigenem 8K-Empfänger minimal.\n\nIm Lieferumfang enthalten: Maus, 8K-Empfänger, USB-C-Paracord, Ersatz-PTFE-Gleiter und Transportbeutel.',
    priceCents: 7990,
    compareAtCents: null,
    sku: 'LJ-MS-VEC8K',
    stock: 21,
    image: '/images/products/mouse-vector.svg',
    badge: 'Esports',
    rating: 4.8,
    reviewCount: 59,
    soldCount: 287,
    featured: 0,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Gewicht', value: '55 g' },
      { label: 'Sensor', value: 'Optisch, bis 32.000 DPI' },
      { label: 'Switches', value: 'Optisch, 8.000 Hz' },
      { label: 'Polling', value: 'bis 8.000 Hz' },
      { label: 'Akku', value: 'bis 80 Stunden, USB-C' },
      { label: 'Lieferumfang', value: '8K-Dongle, Paracord, Ersatz-Gleiter' },
    ],
    variantLabel: '',
    variants: [],
  },

  // ───────────────────────── Mousepads ─────────────────────────
  {
    slug: 'midnight-grid-deskmat-xl',
    name: 'Midnight Grid Deskmat XL',
    brand: 'Vanta',
    category: 'gaming',
    subcategory: 'mousepads',
    type: 'physical',
    shortDescription: 'Großes Stoff-Deskmat mit feiner Mikrowebung, gesteppten Kanten und rutschfester Gummibasis.',
    description:
      'Das Midnight Grid Deskmat verwandelt deinen Schreibtisch in eine aufgeräumte Spielwiese. Die feine Mikrowebung bietet eine ausgewogene Balance aus Tempo und Kontrolle – ideal für präzise Flicks und kontrollierte Micro-Adjustments.\n\nDie gesteppten Kanten verhindern ein Ausfransen, während die 4 mm starke Naturkautschukbasis zuverlässig auf jedem Untergrund haftet. Die dezente Midnight-Grid-Grafik fügt sich in dunkle Setups ein, ohne unruhig zu wirken.\n\nErhältlich in 900 × 400 mm und 1200 × 600 mm – gewaschen, gefaltet nur zum Transport, gerollt geliefert.',
    priceCents: 3490,
    compareAtCents: null,
    sku: 'LJ-MP-MDGXL',
    stock: 0,
    image: '/images/products/pad-midnight.svg',
    badge: 'Bestseller',
    rating: 4.9,
    reviewCount: 94,
    soldCount: 640,
    featured: 1,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Material', value: 'Mikrogewebe, 4 mm Naturkautschuk' },
      { label: 'Oberfläche', value: 'Balanced – Tempo & Kontrolle' },
      { label: 'Kanten', value: 'Gestepter Anti-Fray-Rand' },
      { label: 'Größen', value: '900 × 400 mm / 1200 × 600 mm' },
      { label: 'Pflege', value: 'Handwäsche, lufttrocknen' },
    ],
    variantLabel: 'Größe',
    variants: [
      { id: '900x400', label: '900 × 400 mm', priceDeltaCents: 0, stock: 24 },
      { id: '1200x600', label: '1200 × 600 mm', priceDeltaCents: 1000, stock: 16 },
    ],
  },
  {
    slug: 'control-pro-esports-pad',
    name: 'Control Pro Esports Pad',
    brand: 'Vanta',
    category: 'gaming',
    subcategory: 'mousepads',
    type: 'physical',
    shortDescription: 'Taktiles Esports-Mauspad mit hoher Stoppkraft für präzise Aiming-Sessions.',
    description:
      'Das Control Pro Esports Pad richtet sich an Spieler, die maximale Kontrolle über jede Bewegung wollen. Die dicht gewebte Oberfläche erzeugt mehr Reibung und damit kürzere Bremswege – perfekt für taktische Shooter und präzises Tracking.\n\nDie 3,5 mm starke Basis dämpft Unebenheiten und bleibt dank rutschfester Unterseite an Ort und Stelle. Die gesteppten Kanten sind flach verarbeitet, damit dein Handgelenk nicht hängen bleibt.\n\nWähle zwischen L (450 × 400 mm) und XL (490 × 420 mm) – beide passen bequem auf gängige Schreibtische.',
    priceCents: 2490,
    compareAtCents: null,
    sku: 'LJ-MP-CTRLPRO',
    stock: 0,
    image: '/images/products/pad-control.svg',
    badge: '',
    rating: 4.8,
    reviewCount: 67,
    soldCount: 410,
    featured: 0,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Material', value: 'Kontrollgewebe, 3,5 mm Naturkautschuk' },
      { label: 'Oberfläche', value: 'Control – hohe Stoppkraft' },
      { label: 'Kanten', value: 'Flach gesteppt' },
      { label: 'Größen', value: 'L 450 × 400 mm / XL 490 × 420 mm' },
      { label: 'Pflege', value: 'Handwäsche, lufttrocknen' },
    ],
    variantLabel: 'Größe',
    variants: [
      { id: 'l', label: 'L · 450 × 400 mm', priceDeltaCents: 0, stock: 28 },
      { id: 'xl', label: 'XL · 490 × 420 mm', priceDeltaCents: 400, stock: 18 },
    ],
  },

  // ───────────────────────── Gaming Zubehör ─────────────────────────
  {
    slug: 'aero-wireless-pro-headset',
    name: 'Aero Wireless Pro Headset',
    brand: 'Auralis',
    category: 'gaming',
    subcategory: 'gaming-zubehoer',
    type: 'physical',
    shortDescription: 'Kabelloses Over-Ear-Headset mit 50-mm-Treibern, KI-Rauschfilter-Mikrofon und 60 Stunden Akku.',
    description:
      'Das Aero Wireless Pro liefert druckvollen Klang und klare Kommunikation – ohne störendes Kabel. Die 50-mm-Treiber sind auf ein ausgewogenes Klangbild mit präsenten Mitten abgestimmt, damit du Schritte ebenso deutlich hörst wie explosive Effekte.\n\nDas abnehmbare Mikrofon nutzt einen KI-gestützten Rauschfilter, der Hintergrundgeräusche wie Tastaturanschläge oder Lüfter reduziert. Über USB-C, 2,4-GHz-Funk oder Bluetooth 5.3 verbindest du das Headset flexibel mit PC, Konsole oder Smartphone.\n\nDie weichen Memory-Foam-Ohrpolster und der samtige Kopfbügel sorgen für langen Tragekomfort. Mit einer Akkuladung kommst du bis zu 60 Stunden aus.',
    priceCents: 14990,
    compareAtCents: 16990,
    sku: 'LJ-ZB-AERO',
    stock: 0,
    image: '/images/products/headset-aero.svg',
    badge: 'Bestseller',
    rating: 4.8,
    reviewCount: 112,
    soldCount: 520,
    featured: 1,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Treiber', value: '50 mm, Neodym' },
      { label: 'Mikrofon', value: 'Abnehmbar, KI-Rauschfilter' },
      { label: 'Verbindung', value: 'USB-C, 2,4 GHz, Bluetooth 5.3' },
      { label: 'Akku', value: 'bis 60 Stunden' },
      { label: 'Gewicht', value: '318 g' },
      { label: 'Kompatibilität', value: 'PC, PS5, Switch, Mobile' },
    ],
    variantLabel: 'Farbe',
    variants: [
      { id: 'black', label: 'Midnight Black', priceDeltaCents: 0, stock: 11 },
      { id: 'white', label: 'Arctic White', priceDeltaCents: 0, stock: 6 },
    ],
  },
  {
    slug: 'glide-pro-controller',
    name: 'Glide Pro Controller',
    brand: 'Kestrel',
    category: 'gaming',
    subcategory: 'gaming-zubehoer',
    type: 'physical',
    shortDescription: 'Profi-Controller mit Hall-Effect-Sticks, Trigger-Stops und drei Verbindungsmodi.',
    description:
      'Der Glide Pro Controller ist für präzises Spielen über lange Sessions gebaut. Hall-Effect-Sticks und -Trigger verzichten auf Potentiometer und sind damit immun gegen Stick-Drift.\n\nVier Rückseitentasten und ein einstellbarer Trigger-Weg geben dir den entscheidenden Vorteil in kompetitiven Titeln. Über Bluetooth, 2,4-GHz-Dongle oder USB-C verbindest du ihn mit PC, Switch, Android und Raspberry Pi.\n\nDer integrierte 1.200-mAh-Akku reicht für bis zu 25 Stunden Spielzeit. Im Lieferumfang enthalten sind USB-C-Kabel, 2,4-GHz-Empfänger, Stick-Kappen und Transporttasche.',
    priceCents: 6990,
    compareAtCents: null,
    sku: 'LJ-ZB-GLIDE',
    stock: 24,
    image: '/images/products/controller-glide.svg',
    badge: 'Neu',
    rating: 4.7,
    reviewCount: 38,
    soldCount: 190,
    featured: 0,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Sticks', value: 'Hall-Effect, driftfrei' },
      { label: 'Trigger', value: 'Hall-Effect, Trigger-Stops' },
      { label: 'Zusatztasten', value: '4 Rückseitentasten' },
      { label: 'Verbindung', value: 'USB-C, 2,4 GHz, Bluetooth' },
      { label: 'Akku', value: '1.200 mAh, bis 25 Stunden' },
      { label: 'Kompatibilität', value: 'PC, Switch, Android' },
    ],
    variantLabel: '',
    variants: [],
  },
  {
    slug: 'flux-coiled-usb-c-cable',
    name: 'Flux Coiled USB-C Cable',
    brand: 'LJ Labs',
    category: 'gaming',
    subcategory: 'gaming-zubehoer',
    type: 'physical',
    shortDescription: 'Aviatik-Spiral-Kabel mit USB-C auf USB-A, geflochten und in drei Farben erhältlich.',
    description:
      'Das Flux Coiled Cable bringt Ordnung auf deinen Tisch und sieht dabei richtig gut aus. Die Aviatik-Spiralisierung federt Bewegungen ab, ohne dass das Kabel unschön über die Tischkante hängt.\n\nDie doppelt geflochtene Nylon-Ummantelung ist strapazierfähig und angenehm flexibel. Vergoldete Kontakte und eine hochwertige Zugentlastung sorgen für langlebige Verbindungen – egal, ob du das Kabel für Tastatur, Maus oder als Ladekabel nutzt.\n\nErhältlich in Schwarz, Blau und Weiß. Gesamtlänge: ca. 1,8 m (Spirale ca. 25 cm, nicht gedehnt).',
    priceCents: 2990,
    compareAtCents: null,
    sku: 'LJ-ZB-FLUX',
    stock: 0,
    image: '/images/products/cable-flux.svg',
    badge: '',
    rating: 4.9,
    reviewCount: 51,
    soldCount: 360,
    featured: 0,
    deliveryNote: 'Auf Lager · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Anschlüsse', value: 'USB-C auf USB-A' },
      { label: 'Länge', value: 'ca. 1,8 m (Spirale ca. 25 cm)' },
      { label: 'Ummantelung', value: 'Doppelt geflochtenes Nylon' },
      { label: 'Kontakte', value: 'Vergoldet' },
      { label: 'Farben', value: 'Schwarz, Blau, Weiß' },
      { label: 'Datenrate', value: 'USB 2.0, 480 Mbit/s' },
    ],
    variantLabel: 'Farbe',
    variants: [
      { id: 'black', label: 'Black', priceDeltaCents: 0, stock: 25 },
      { id: 'blue', label: 'Blue', priceDeltaCents: 0, stock: 20 },
      { id: 'white', label: 'White', priceDeltaCents: 0, stock: 15 },
    ],
  },
];

function galleryFor(image) {
  if (!image) return [];
  const base = image.replace(/\.svg$/, '');
  return [image, `${base}-detail.svg`, `${base}-detail2.svg`];
}

function insertProductTx(p) {
  const cat = get('SELECT id FROM categories WHERE slug = ?', [p.category]);
  const sub = get('SELECT id FROM subcategories WHERE category_id = ? AND slug = ?', [cat.id, p.subcategory]);
  const now = nowIso();
  const variants = (p.variants || []).map((v) => ({
    id: v.id,
    label: v.label,
    priceDeltaCents: v.priceDeltaCents || 0,
    ...(p.type === 'physical' ? { stock: Number(v.stock || 0) } : {}),
  }));
  const baseStock = p.type === 'physical' ? (variants.length ? 0 : Number(p.stock || 0)) : 0;
  const info = run(
    `INSERT INTO products
      (slug, name, brand, category_id, subcategory_id, type, short_description, description, price_cents, compare_at_cents, sku, stock, image, gallery, badge, rating, review_count, sold_count, featured, active, delivery_note, license_note, specs, variant_label, variants, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
    [
      p.slug,
      p.name,
      p.brand || '',
      cat.id,
      sub ? sub.id : null,
      p.type,
      p.shortDescription || '',
      p.description || '',
      p.priceCents,
      p.compareAtCents ?? null,
      p.sku,
      baseStock,
      p.image,
      JSON.stringify(galleryFor(p.image)),
      p.badge || '',
      p.rating || 4.8,
      p.reviewCount || 0,
      p.soldCount || 0,
      p.featured ? 1 : 0,
      p.deliveryNote || '',
      p.licenseNote || '',
      JSON.stringify(p.specs || []),
      p.variantLabel || '',
      JSON.stringify(variants),
      now,
      now,
    ],
  );
  const productId = Number(info.lastInsertRowid);
  if (p.type === 'digital') {
    const seen = new Set();
    for (let i = 0; i < 35; i++) {
      let code = makeLicenseCode(p.keyPrefix || 'LJ');
      while (seen.has(code) || get('SELECT id FROM license_keys WHERE code = ?', [code])) code = makeLicenseCode(p.keyPrefix || 'LJ');
      seen.add(code);
      run('INSERT INTO license_keys (product_id, code, created_at) VALUES (?, ?, ?)', [productId, code, now]);
    }
  }
  return productId;
}

async function seedUsers() {
  const now = nowIso();
  const adminHash = await hashPassword(config.adminPassword);
  run(
    `INSERT INTO users (email, password_hash, first_name, last_name, street, house_number, postal_code, city, country, role, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DE', 'admin', 1, ?, ?)`,
    [config.adminEmail, adminHash, 'Lena', 'Jäger', 'Kanalstraße', '12', '10115', 'Berlin', now, now],
  );
  const customerHash = await hashPassword(config.demoCustomerPassword);
  run(
    `INSERT INTO users (email, password_hash, first_name, last_name, street, house_number, postal_code, city, country, role, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DE', 'customer', 1, ?, ?)`,
    [config.demoCustomerEmail, customerHash, 'Max', 'Mustermann', 'Musterweg', '27', '50667', 'Köln', now, now],
  );
}

function daysAgoIso(days, hours = 0) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000 - hours * 60 * 60 * 1000).toISOString();
}

function seedSampleOrders() {
  const admin = get('SELECT id FROM users WHERE role = ? ORDER BY id LIMIT 1', ['admin']);
  const customer = get('SELECT id FROM users WHERE email = ?', [config.demoCustomerEmail]);
  const shippingCents = config.shippingCents;
  const samples = [
    {
      user: customer,
      email: config.demoCustomerEmail,
      firstName: 'Max',
      lastName: 'Mustermann',
      days: 1,
      payment: 'BTC',
      fulfillment: 'processing',
      carrier: '',
      tracking: '',
      items: [
        { slug: 'aurora-k75-pro', variantId: 'linear', quantity: 1 },
        { slug: 'midnight-grid-deskmat-xl', variantId: '900x400', quantity: 1 },
      ],
    },
    {
      user: customer,
      email: config.demoCustomerEmail,
      firstName: 'Max',
      lastName: 'Mustermann',
      days: 3,
      payment: 'USDT',
      fulfillment: 'delivered',
      carrier: '',
      tracking: '',
      items: [{ slug: 'netflix-geschenkkarte', variantId: '25', quantity: 1 }],
    },
    {
      user: null,
      email: 'sophie.klein@example.de',
      firstName: 'Sophie',
      lastName: 'Klein',
      street: 'Lindenallee',
      houseNumber: '8',
      postalCode: '20095',
      city: 'Hamburg',
      days: 5,
      payment: 'LTC',
      fulfillment: 'shipped',
      carrier: 'DHL',
      tracking: '00340434161094042557',
      items: [
        { slug: 'phantom-x2-wireless', variantId: 'black', quantity: 1 },
        { slug: 'flux-coiled-usb-c-cable', variantId: 'blue', quantity: 2 },
      ],
    },
    {
      user: null,
      email: 'jonas.weber@example.de',
      firstName: 'Jonas',
      lastName: 'Weber',
      street: 'Technikpark',
      houseNumber: '4a',
      postalCode: '80339',
      city: 'München',
      days: 7,
      payment: 'BTC',
      fulfillment: 'delivered',
      carrier: '',
      tracking: '',
      items: [{ slug: 'xbox-game-pass-ultimate', variantId: '3m', quantity: 1 }],
    },
    {
      user: null,
      email: 'mira.schulz@example.de',
      firstName: 'Mira',
      lastName: 'Schulz',
      street: 'Am Stadtgarten',
      houseNumber: '15',
      postalCode: '50667',
      city: 'Köln',
      days: 9,
      payment: 'USDT',
      fulfillment: 'delivered',
      carrier: 'DHL',
      tracking: '00340434161094011223',
      items: [
        { slug: 'aero-wireless-pro-headset', variantId: 'black', quantity: 1 },
        { slug: 'control-pro-esports-pad', variantId: 'xl', quantity: 1 },
      ],
    },
    {
      user: null,
      email: 'tobias.brandt@example.de',
      firstName: 'Tobias',
      lastName: 'Brandt',
      street: 'Hafenstraße',
      houseNumber: '31',
      postalCode: '28217',
      city: 'Bremen',
      days: 12,
      payment: 'LTC',
      fulfillment: 'delivered',
      carrier: 'DPD',
      tracking: '01234567891234567',
      items: [{ slug: 'vector-8k-tournament', variantId: '', quantity: 1 }],
    },
  ];

  for (const sample of samples) {
    const createdAt = daysAgoIso(sample.days, 2);
    const paidAt = daysAgoIso(sample.days, 1);
    const lines = [];
    let subtotal = 0;
    for (const line of sample.items) {
      const product = get('SELECT * FROM products WHERE slug = ?', [line.slug]);
      if (!product) continue;
      const variants = JSON.parse(product.variants || '[]');
      const variant = line.variantId ? variants.find((v) => v.id === line.variantId) : null;
      const unit = Number(product.price_cents) + Number(variant?.priceDeltaCents || 0);
      const total = unit * line.quantity;
      subtotal += total;
      lines.push({
        product,
        variant,
        quantity: line.quantity,
        unit,
        total,
        variantStockMode: product.type === 'physical' && variant ? 1 : 0,
        variantLabel: variant ? `${product.variant_label || 'Variante'}: ${variant.label}` : '',
      });
    }
    const hasPhysical = lines.some((l) => l.product.type === 'physical');
    const shipping = hasPhysical && subtotal < config.freeShippingThresholdCents ? shippingCents : 0;
    const total = subtotal + shipping;
    const orderInfo = run(
      `INSERT INTO orders
        (user_id, email, first_name, last_name, street, house_number, postal_code, city, country, subtotal_cents, shipping_cents, total_cents, currency, payment_method, payment_status, fulfillment_status, stock_reserved, tracking_carrier, tracking_number, created_at, updated_at, paid_at, shipped_at, delivered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DE', ?, ?, ?, 'EUR', ?, 'paid', ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sample.user ? sample.user.id : null,
        sample.email,
        sample.firstName,
        sample.lastName,
        sample.street || 'Musterweg',
        sample.houseNumber || '27',
        sample.postalCode || '50667',
        sample.city || 'Köln',
        subtotal,
        shipping,
        total,
        sample.payment,
        sample.fulfillment,
        sample.carrier || '',
        sample.tracking || '',
        createdAt,
        paidAt,
        paidAt,
        sample.fulfillment === 'shipped' || sample.fulfillment === 'delivered' ? daysAgoIso(sample.days, 0) : null,
        sample.fulfillment === 'delivered' ? daysAgoIso(sample.days, 0) : null,
      ],
    );
    const orderId = Number(orderInfo.lastInsertRowid);
    const year = new Date(createdAt).getFullYear();
    const orderNumber = `LJ-${year}-${String(orderId).padStart(6, '0')}`;
    run('UPDATE orders SET order_number = ? WHERE id = ?', [orderNumber, orderId]);
    for (const l of lines) {
      run(
        `INSERT INTO order_items
          (order_id, product_id, product_name, product_slug, product_image, product_type, variant_id, variant_label, variant_stock_mode, sku, unit_price_cents, quantity, line_total_cents, license_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          l.product.id,
          l.product.name,
          l.product.slug,
          l.product.image,
          l.product.type,
          l.variant ? l.variant.id : '',
          l.variantLabel,
          l.variantStockMode,
          l.product.sku,
          l.unit,
          l.quantity,
          l.total,
          l.product.license_note || '',
        ],
      );
    }
    allocateLicensesForOrder(orderId);
    // Sample orders are historical; their stock was already reflected in the seeded stock numbers.
  }
}

export async function seedDatabase() {
  tx(() => {
    for (const cat of CATEGORIES) {
      const info = run(
        'INSERT INTO categories (slug, name, description, image, accent, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
        [cat.slug, cat.name, cat.description, cat.image, cat.accent, cat.sortOrder],
      );
      const catId = Number(info.lastInsertRowid);
      for (const sub of cat.subcategories) {
        run('INSERT INTO subcategories (category_id, slug, name, sort_order) VALUES (?, ?, ?, ?)', [catId, sub.slug, sub.name, sub.sortOrder]);
      }
    }
  });
  await seedUsers();
  tx(() => {
    for (const product of PRODUCTS) insertProductTx(product);
  });
  tx(() => {
    seedSampleOrders();
  });
  console.log(`[seed] ${PRODUCTS.length} Produkte, ${CATEGORIES.length} Kategorien und Demo-Bestellungen wurden angelegt.`);
}
