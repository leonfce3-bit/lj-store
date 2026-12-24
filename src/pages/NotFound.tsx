import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Compass, Search, ShoppingBag } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="page notfound-page">
      <div className="container narrow">
        <div className="empty-state empty-state--large notfound">
          <span className="notfound__code" aria-hidden="true">404</span>
          <div className="empty-state__icon"><Compass size={34} /></div>
          <span className="eyebrow">Seite nicht gefunden</span>
          <h1>Diese Seite hat sich wohl verlaufen.</h1>
          <p>Die angeforderte Adresse existiert nicht oder wurde verschoben. Kehre zurück zum Shop und entdecke digitale Codes sowie premium Gaming-Peripherie.</p>
          <div className="empty-state__actions">
            <Link to="/" className="btn btn--primary btn--lg"><ArrowLeft size={17} /> Zur Startseite</Link>
            <Link to="/shop" className="btn btn--ghost btn--lg"><ShoppingBag size={17} /> Zum Shop <ArrowRight size={17} /></Link>
          </div>
          <div className="notfound__links">
            <Link to="/shop?type=digital">Digitale Produkte</Link>
            <Link to="/account?tab=orders">Meine Bestellungen</Link>
            <Link to="/cart">Warenkorb</Link>
            <Link to="/login"><Search size={14} /> Konto & Support</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
