import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  ChevronRight,
  Clock,
  Headphones,
  KeyRound,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
  Wallet,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatEUR } from '../lib/format';
import { useConfig } from '../context/ConfigContext';
import type { Product } from '../types';
import { ProductCard } from '../components/ProductCard';
import { CoinBadge, SectionHeading } from '../components/UI';

const FAQS = [
  {
    q: 'Wie erhalte ich digitale Produkte nach dem Kauf?',
    a: 'Sobald deine Krypto-Zahlung bestätigt wurde, werden deine Lizenz- bzw. Geschenkcodes automatisch freigeschaltet. Du findest sie direkt auf der Zahlungsseite und jederzeit in deinem Kundenkonto unter „Bestellungen“. Zusätzlich senden wir dir eine Bestätigungs-E-Mail.',
  },
  {
    q: 'Welche Kryptowährungen werden unterstützt?',
    a: 'Du kannst mit Bitcoin (BTC), Litecoin (LTC) und Tether USD (USDT) bezahlen. Der EUR-Gegenwert wird live in den jeweiligen Krypto-Betrag umgerechnet und ist für die Dauer der Zahlungssitzung fest reserviert.',
  },
  {
    q: 'Kann ich die Zahlung am PC starten und am Smartphone abschließen?',
    a: 'Ja. Die Zahlungssitzung ist serverseitig an deine Bestellung gebunden. Auf dem Desktop scannst du den QR-Code mit dem Smartphone und öffnest so dieselbe Zahlungsseite. Sobald die Zahlung bestätigt ist, aktualisiert sich dein Bildschirm automatisch in Echtzeit.',
  },
  {
    q: 'Was passiert, wenn ich nicht rechtzeitig bezahle?',
    a: 'Jede Zahlungssitzung ist zeitlich begrenzt. Läuft sie ab, wird die Bestellung storniert und reservierter Warenbestand automatisch freigegeben. Du kannst dann einfach eine neue Bestellung aufgeben.',
  },
  {
    q: 'Werden Konten oder Passwörter für Streaming-Dienste geteilt?',
    a: 'Nein. Wir bieten ausschließlich offizielle Geschenkkarten, Gutschein- und Lizenzcodes an. Es werden keine Konten, Zugangsdaten oder Passwörter geteilt oder weitergegeben. Die Einlösung erfolgt eigenständig über die offiziellen Kanäle der jeweiligen Anbieter.',
  },
  {
    q: 'Wie lange dauert der Versand bei Gaming-Peripherie?',
    a: 'Physische Produkte werden innerhalb von 1–3 Werktagen nach Zahlungseingang versendet. Ab einem Bestellwert von 50 € ist der Versand kostenlos, darunter berechnen wir 4,95 €. Sobald dein Paket unterwegs ist, erhältst du eine Versandbestätigung mit Trackingnummer.',
  },
];

export function HomePage() {
  const { categories, config } = useConfig();
  const [featured, setFeatured] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    let alive = true;
    api<{ products: Product[] }>('/products?featured=1')
      .then((data) => {
        if (alive) setFeatured(data.products.slice(0, 8));
      })
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const digitalCount = featured.filter((p) => p.type === 'digital').length;

  return (
    <div className="home">
      {/* Hero */}
      <section className="hero">
        <div className="hero__glow hero__glow--one" />
        <div className="hero__glow hero__glow--two" />
        <div className="container hero__inner">
          <div className="hero__copy">
            <span className="hero__pill"><Sparkles size={14} /> Digital Goods & Premium Gaming Gear</span>
            <h1>
              Digitale Welten.
              <br />
              <span className="grad-text">Greifbare Performance.</span>
            </h1>
            <p className="hero__lead">
              Geschenkkarten und Abonnements als Sofort-Code – oder präzisionsgefertigte Gaming-Peripherie für deinen Setup. Bezahlt in Sekunden mit Bitcoin, Litecoin oder USDT.
            </p>
            <div className="hero__actions">
              <Link to="/shop" className="btn btn--primary btn--lg">Jetzt entdecken <ArrowRight size={18} /></Link>
              <Link to="/shop?type=digital" className="btn btn--ghost btn--lg"><Zap size={17} /> Digitale Codes</Link>
            </div>
            <div className="hero__proof">
              <div><strong>20+</strong><span>kuratierte Produkte</span></div>
              <div><strong>Sofort</strong><span>Codes nach Zahlung</span></div>
              <div><strong>3</strong><span>Kryptowährungen</span></div>
              <div><strong>100 %</strong><span>offizielle Codes</span></div>
            </div>
          </div>

          <div className="hero__visual" aria-hidden="true">
            <div className="hero-stage">
              <div className="hero-stage__ring" />
              <div className="hero-stage__tile hero-stage__tile--keyboard">
                <img src="/images/products/keyboard-aurora.svg" alt="" />
              </div>
              <div className="hero-stage__tile hero-stage__tile--card">
                <img src="/images/products/netflix-card.svg" alt="" />
              </div>
              <div className="hero-stage__tile hero-stage__tile--mouse">
                <img src="/images/products/mouse-phantom.svg" alt="" />
              </div>
              <div className="hero-chip hero-chip--one">
                <span className="hero-chip__icon"><KeyRound size={17} /></span>
                <div><strong>Code freigeschaltet</strong><small>nach Zahlungsbestätigung</small></div>
              </div>
              <div className="hero-chip hero-chip--two">
                <span className="hero-chip__icon hero-chip__icon--green"><ShieldCheck size={17} /></span>
                <div><strong>Krypto-Checkout</strong><small>BTC · LTC · USDT</small></div>
              </div>
              <div className="hero-coins">
                <CoinBadge code="BTC" size="md" color="#f7931a" />
                <CoinBadge code="LTC" size="md" color="#5e9be6" />
                <CoinBadge code="USDT" size="md" color="#26a17b" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="trust-strip">
        <div className="container trust-strip__grid">
          <div className="trust-item"><span><Zap size={19} /></span><div><strong>Sofort-Lieferung</strong><small>Digitale Codes direkt nach Zahlungseingang</small></div></div>
          <div className="trust-item"><span><ShieldCheck size={19} /></span><div><strong>Sicherer Krypto-Checkout</strong><small>Eindeutige Adresse pro Bestellung</small></div></div>
          <div className="trust-item"><span><Smartphone size={19} /></span><div><strong>Cross-Device Payment</strong><small>Am PC starten, am Handy bezahlen</small></div></div>
          <div className="trust-item"><span><Truck size={19} /></span><div><strong>Versand aus Deutschland</strong><small>Kostenlos ab {formatEUR(config?.freeShippingThresholdCents ?? 5000)}</small></div></div>
        </div>
      </section>

      {/* Categories */}
      <section className="section">
        <div className="container">
          <SectionHeading
            eyebrow="Kategorien"
            title="Zwei Welten. Ein Store."
            subtitle="Streaming & Entertainment für deine Freizeit – Gaming Peripherals für dein Setup."
            action={<Link to="/shop" className="text-link">Alle Produkte <ArrowUpRight size={16} /></Link>}
          />
          <div className="category-grid">
            {categories.map((cat, i) => (
              <Link key={cat.id} to={`/shop?category=${cat.slug}`} className={`category-card reveal ${i === 0 ? 'category-card--wide' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>
                <img src={cat.image} alt={cat.name} className="category-card__bg" />
                <div className="category-card__overlay" />
                <div className="category-card__content">
                  <span className="eyebrow">{cat.productCount} Produkte</span>
                  <h3>{cat.name}</h3>
                  <p>{cat.description}</p>
                  <div className="category-card__tags">
                    {cat.subcategories.map((s) => (
                      <span key={s.id} className="tag">{s.name}</span>
                    ))}
                  </div>
                  <span className="btn btn--light btn--sm">Kategorie entdecken <ArrowRight size={16} /></span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured products */}
      <section className="section section--tight">
        <div className="container">
          <SectionHeading
            eyebrow="Handverlesen"
            title="Beliebte Produkte"
            subtitle="Unsere Bestseller und Neuheiten – von Streaming-Codes bis zu mechanischen Keyboards."
            action={<Link to="/shop" className="btn btn--ghost btn--sm">Zum gesamten Shop <ArrowRight size={15} /></Link>}
          />
          {loading ? (
            <div className="loading-row"><span className="spin" /> Produkte werden geladen …</div>
          ) : (
            <div className="product-grid">
              {featured.map((product, i) => (
                <ProductCard key={product.id} product={product} index={i} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Value split */}
      <section className="section">
        <div className="container value-split">
          <div className="value-panel value-panel--digital">
            <div className="value-panel__glow" />
            <span className="eyebrow"><Zap size={13} /> Digital</span>
            <h3>Codes, die keine Wartezeit kennen.</h3>
            <p>Streaming, Gaming-Abos und Produktivität – als offizielle Geschenk- oder Lizenzcodes. Kein Versand, kein Account-Sharing, keine versteckten Bedingungen.</p>
            <ul className="check-list">
              <li><BadgeCheck size={17} /> Automatische Freischaltung nach Zahlungsbestätigung</li>
              <li><BadgeCheck size={17} /> Jederzeit im Kundenkonto abrufbar</li>
              <li><BadgeCheck size={17} /> Eindeutige Codes – jeder Code nur einmal verwendbar</li>
            </ul>
            <Link to="/shop?type=digital" className="btn btn--light">Digitale Produkte ansehen <ArrowRight size={16} /></Link>
            <div className="value-panel__art"><img src="/images/products/gamepass-card.svg" alt="" loading="lazy" /></div>
          </div>
          <div className="value-panel value-panel--physical">
            <div className="value-panel__glow" />
            <span className="eyebrow"><Headphones size={13} /> Physical</span>
            <h3>Peripherie, die man spürt.</h3>
            <p>Mechanische Keyboards, präzise Mäuse, Deskments und Audio – ausgewählt für Performance, Langlebigkeit und ein Setup, das aussieht wie deins.</p>
            <ul className="check-list">
              <li><BadgeCheck size={17} /> Live-Bestandsanzeige & Varianten mit eigenen Preisen</li>
              <li><BadgeCheck size={17} /> Versand mit Tracking, kostenlos ab 50 €</li>
              <li><BadgeCheck size={17} /> Versandbestätigung automatisch per E-Mail</li>
            </ul>
            <Link to="/shop?type=physical" className="btn btn--light">Gaming Gear entdecken <ArrowRight size={16} /></Link>
            <div className="value-panel__art"><img src="/images/products/keyboard-aurora.svg" alt="" loading="lazy" /></div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="section how-section">
        <div className="container">
          <SectionHeading
            eyebrow="So funktioniert's"
            title="Vom Warenkorb zum Code – in vier Schritten"
            subtitle="Sicher, transparent und auf jedem Gerät – egal ob Desktop, Tablet oder Smartphone."
          />
          <div className="steps-grid">
            <div className="step-card reveal">
              <span className="step-card__num">01</span>
              <div className="step-card__icon"><Sparkles size={22} /></div>
              <h4>Produkt wählen</h4>
              <p>Variante, Wert oder Ausführung auswählen und in den Warenkorb legen.</p>
            </div>
            <div className="step-card reveal" style={{ animationDelay: '80ms' }}>
              <span className="step-card__num">02</span>
              <div className="step-card__icon"><Wallet size={22} /></div>
              <h4>Krypto auswählen</h4>
              <p>BTC, LTC oder USDT wählen. Der aktuelle EUR-Kurs wird live umgerechnet.</p>
            </div>
            <div className="step-card reveal" style={{ animationDelay: '160ms' }}>
              <span className="step-card__num">03</span>
              <div className="step-card__icon"><QrCode size={22} /></div>
              <h4>QR scannen & senden</h4>
              <p>Adresse scannen oder am Smartphone öffnen – der Status synchronisiert sich in Echtzeit.</p>
            </div>
            <div className="step-card reveal" style={{ animationDelay: '240ms' }}>
              <span className="step-card__num">04</span>
              <div className="step-card__icon"><BadgeCheck size={22} /></div>
              <h4>Code erhalten</h4>
              <p>Nach Bestätigung werden Codes und Bestelldetails automatisch freigeschaltet.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Payment highlight */}
      <section className="section section--tight">
        <div className="container">
          <div className="payment-banner">
            <div className="payment-banner__copy">
              <span className="eyebrow"><ShieldCheck size={13} /> Krypto-Checkout</span>
              <h2>Bezahlen, wie du willst. <span className="grad-text">Synchron auf jedem Gerät.</span></h2>
              <p>Starte die Zahlung am Desktop und scanne den QR-Code mit deinem Smartphone. Die serverseitige Payment-Session hält Bestellung, Betrag und Status für alle Geräte synchron – in Echtzeit per WebSocket.</p>
              <div className="payment-banner__points">
                <span><Clock size={16} /> 20 Minuten Preisgarantie</span>
                <span><ShieldCheck size={16} /> Eindeutige Adresse je Bestellung</span>
                <span><Smartphone size={16} /> Mobile Payment per QR</span>
              </div>
            </div>
            <div className="payment-banner__coins">
              {[
                { code: 'BTC', name: 'Bitcoin', color: '#f7931a', text: 'Das Original. Weltweit akzeptiert, extrem sicher.' },
                { code: 'LTC', name: 'Litecoin', color: '#5e9be6', text: 'Schnelle Bestätigung mit niedrigen Gebühren.' },
                { code: 'USDT', name: 'Tether USD', color: '#26a17b', text: 'Stabiler Dollar-Wert auf TRON (TRC-20).' },
              ].map((coin) => (
                <div className="coin-row" key={coin.code}>
                  <CoinBadge code={coin.code} size="lg" color={coin.color} />
                  <div><strong>{coin.name}</strong><small>{coin.text}</small></div>
                  <ChevronRight size={17} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="section">
        <div className="container faq-layout">
          <div className="faq-intro">
            <span className="eyebrow">Häufige Fragen</span>
            <h2>Alles, was du vor dem Kauf wissen solltest.</h2>
            <p>Noch eine Frage offen? Schreib uns – wir melden uns so schnell wie möglich.</p>
            <div className="faq-intro__card">
              <ShieldCheck size={22} />
              <div><strong>Offizielle Codes, keine Account-Weitergabe</strong><small>Alle digitalen Produkte werden als Geschenk- oder Lizenzcode geliefert.</small></div>
            </div>
          </div>
          <div className="faq-list">
            {FAQS.map((faq, i) => (
              <div className={`faq-item ${openFaq === i ? 'is-open' : ''}`} key={faq.q}>
                <button type="button" onClick={() => setOpenFaq(openFaq === i ? null : i)} aria-expanded={openFaq === i}>
                  <span>{faq.q}</span>
                  <ChevronRight size={18} />
                </button>
                {openFaq === i && <p>{faq.a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="section section--tight">
        <div className="container">
          <div className="cta-banner">
            <div>
              <h2>Bereit für dein nächstes Upgrade?</h2>
              <p>Digitale Codes sofort. Gaming Gear in 1–3 Werktagen. Bezahlt mit Krypto.</p>
            </div>
            <Link to="/shop" className="btn btn--light btn--lg">Zum Shop <ArrowRight size={18} /></Link>
          </div>
        </div>
      </section>
    </div>
  );
}
