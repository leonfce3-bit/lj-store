import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, MailCheck, ShieldCheck, Sparkles, UserRound, Zap } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useConfig } from '../context/ConfigContext';
import { useToast } from '../context/ToastContext';
import { ErrorBox, Notice, Spinner } from '../components/UI';
import type { User } from '../types';

function AuthShell({ title, subtitle, children, asideTitle, asideText }: { title: string; subtitle: string; children: ReactNode; asideTitle: string; asideText: string }) {
  return (
    <div className="page auth-page">
      <div className="container">
        <div className="auth-layout">
          <div className="auth-card">
            <span className="eyebrow"><Lock size={13} /> Kundenbereich</span>
            <h1>{title}</h1>
            <p className="auth-card__sub">{subtitle}</p>
            {children}
          </div>
          <aside className="auth-aside">
            <div className="auth-aside__glow" />
            <span className="eyebrow"><Sparkles size={13} /> LJ Store Konto</span>
            <h2>{asideTitle}</h2>
            <p>{asideText}</p>
            <ul className="check-list">
              <li><CheckCircle2 size={17} /> Alle Bestellungen & Rechnungen einsehen</li>
              <li><CheckCircle2 size={17} /> Digitale Codes jederzeit abrufen</li>
              <li><CheckCircle2 size={17} /> Versandstatus & Tracking verfolgen</li>
              <li><CheckCircle2 size={17} /> Lieferadresse sicher hinterlegen</li>
            </ul>
            <div className="auth-aside__art" aria-hidden="true">
              <img src="/images/products/keyboard-nebula.svg" alt="" />
              <img src="/images/products/netflix-card.svg" alt="" />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function PasswordField({ value, onChange, placeholder, autoComplete = 'current-password', label = 'Passwort', id }: { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string; label?: string; id: string }) {
  const [show, setShow] = useState(false);
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <div className="password-wrap">
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || '••••••••'} autoComplete={autoComplete} required minLength={8} />
        <button type="button" className="password-toggle" onClick={() => setShow((v) => !v)} aria-label={show ? 'Passwort verbergen' : 'Passwort anzeigen'} tabIndex={-1}>
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </label>
  );
}

/* ───────────────────────────── Login ───────────────────────────── */

export function LoginPage() {
  const { login, user, refresh } = useAuth();
  const { config } = useConfig();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const redirectAfter = async (u: User) => {
    const target = searchParams.get('redirect');
    if (target && target.startsWith('/') && !target.startsWith('//')) navigate(target, { replace: true });
    else navigate(u.role === 'admin' ? '/admin' : '/account', { replace: true });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const u = await login(email.trim(), password);
      toast(`Willkommen zurück, ${u.firstName}!`, 'success');
      await redirectAfter(u);
    } catch (err) {
      setError((err as Error).message || 'Anmeldung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (kind: 'customer' | 'admin') => {
    if (!config?.demoAccounts) return;
    const acc = config.demoAccounts[kind];
    setEmail(acc.email);
    setPassword(acc.password);
    setError(null);
    setSubmitting(true);
    try {
      const u = await login(acc.email, acc.password);
      toast(`Demo-${kind === 'admin' ? 'Admin' : 'Kunde'} angemeldet.`, 'success');
      navigate(u.role === 'admin' ? '/admin' : '/account');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (user) {
    return (
      <div className="container page narrow">
        <div className="empty-state empty-state--large">
          <div className="empty-state__icon"><UserRound size={32} /></div>
          <h1>Du bist bereits angemeldet</h1>
          <p>Angemeldet als <strong>{user.email}</strong>.</p>
          <div className="empty-state__actions">
            <Link to={user.role === 'admin' ? '/admin' : '/account'} className="btn btn--primary">Zu meinem Konto <ArrowRight size={16} /></Link>
            <button type="button" className="btn btn--ghost" onClick={() => refresh()}>Status aktualisieren</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthShell title="Willkommen zurück" subtitle="Melde dich an, um Bestellungen, Codes und deine Adressdaten zu verwalten." asideTitle="Dein Setup. Deine Bestellungen. Ein Ort." asideText="Mit einem LJ Store Konto behältst du den Überblick über alle digitalen Codes und physischen Bestellungen – inklusive Versandstatus in Echtzeit.">
      {config?.demoAccounts && (
        <div className="demo-accounts">
          <div className="demo-accounts__title"><Zap size={14} /> Demo-Zugänge</div>
          <div className="demo-accounts__grid">
            <button type="button" className="demo-account" onClick={() => quickLogin('customer')} disabled={submitting}>
              <strong>Demo-Kunde</strong>
              <small>{config.demoAccounts.customer.email}</small>
            </button>
            <button type="button" className="demo-account" onClick={() => quickLogin('admin')} disabled={submitting}>
              <strong>Demo-Admin</strong>
              <small>{config.demoAccounts.admin.email}</small>
            </button>
          </div>
          <p>Ein Klick füllt die Zugangsdaten und meldet dich direkt an.</p>
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit}>
        {error && <ErrorBox message={error} />}
        <label className="field">
          <span>E-Mail-Adresse</span>
          <div className="input-icon"><Mail size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@beispiel.de" autoComplete="email" required /></div>
        </label>
        <PasswordField id="login-password" value={password} onChange={setPassword} label="Passwort" />
        <div className="auth-row">
          <span />
          <Link to="/forgot-password" className="text-link text-link--sm">Passwort vergessen?</Link>
        </div>
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting}>
          {submitting ? <><span className="spin" /> Anmeldung läuft …</> : <>Anmelden <ArrowRight size={18} /></>}
        </button>
      </form>
      <p className="auth-switch">Noch kein Konto? <Link to="/register">Jetzt kostenlos registrieren</Link></p>
    </AuthShell>
  );
}

/* ───────────────────────────── Register ───────────────────────────── */

export function RegisterPage() {
  const { register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', password2: '', accept: false });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const set = (key: keyof typeof form, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password.length < 8) return setError('Das Passwort muss mindestens 8 Zeichen lang sein.');
    if (form.password !== form.password2) return setError('Die Passwörter stimmen nicht überein.');
    if (!form.accept) return setError('Bitte akzeptiere die Hinweise zur Datenverarbeitung und Bestellabwicklung.');
    setSubmitting(true);
    try {
      const data = await register({ email: form.email.trim(), password: form.password, firstName: form.firstName.trim(), lastName: form.lastName.trim() });
      toast('Konto erstellt! Bitte bestätige jetzt deine E-Mail-Adresse.', 'success');
      navigate('/verify-email', { replace: true, state: { email: data.user.email, devVerificationUrl: data.devVerificationUrl, justRegistered: true } });
    } catch (err) {
      setError((err as Error).message || 'Registrierung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Konto erstellen" subtitle="Kostenlos registrieren und Bestellungen, Codes sowie Lieferadressen an einem Ort verwalten." asideTitle="Schneller bestellen. Sicherer nachverfolgen." asideText="Nach der Registrierung bestätigst du deine E-Mail-Adresse und kannst sofort digital einkaufen. Physische Bestellungen werden mit Sendungsverfolgung in deinem Konto dokumentiert.">
      <form className="auth-form" onSubmit={handleSubmit}>
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          <label className="field">
            <span>Vorname *</span>
            <input type="text" value={form.firstName} onChange={(e) => set('firstName', e.target.value)} placeholder="Max" autoComplete="given-name" required />
          </label>
          <label className="field">
            <span>Nachname *</span>
            <input type="text" value={form.lastName} onChange={(e) => set('lastName', e.target.value)} placeholder="Mustermann" autoComplete="family-name" required />
          </label>
        </div>
        <label className="field">
          <span>E-Mail-Adresse *</span>
          <div className="input-icon"><Mail size={16} /><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="name@beispiel.de" autoComplete="email" required /></div>
        </label>
        <div className="form-grid">
          <PasswordField id="reg-password" value={form.password} onChange={(v) => set('password', v)} label="Passwort *" autoComplete="new-password" placeholder="Mind. 8 Zeichen" />
          <PasswordField id="reg-password2" value={form.password2} onChange={(v) => set('password2', v)} label="Passwort wiederholen *" autoComplete="new-password" placeholder="Erneut eingeben" />
        </div>
        <label className="checkbox-row">
          <input type="checkbox" checked={form.accept} onChange={(e) => set('accept', e.target.checked)} />
          <span>Ich bin mindestens 18 Jahre alt und willige in die Verarbeitung meiner Daten zur Konto- und Bestellabwicklung ein. Hinweise zu digitalen Produkten und Widerrufsrecht habe ich zur Kenntnis genommen. *</span>
        </label>
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting}>
          {submitting ? <><span className="spin" /> Konto wird erstellt …</> : <>Konto erstellen <ArrowRight size={18} /></>}
        </button>
      </form>
      <p className="auth-switch">Bereits registriert? <Link to="/login">Jetzt anmelden</Link></p>
    </AuthShell>
  );
}

/* ───────────────────────────── Verify email ───────────────────────────── */

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, refresh } = useAuth();
  const { toast } = useToast();
  const token = searchParams.get('token') || '';
  const state = (location.state || {}) as { email?: string; devVerificationUrl?: string; justRegistered?: boolean };
  const [status, setStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>(token ? 'verifying' : 'idle');
  const [message, setMessage] = useState('');
  const [devLink, setDevLink] = useState<string | null>(state.devVerificationUrl || null);
  const [resending, setResending] = useState(false);
  const attempted = useRef(false);

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    api<{ message: string }>('/auth/verify-email', { method: 'POST', body: { token } })
      .then(async (data) => {
        setStatus('success');
        setMessage(data.message || 'Deine E-Mail-Adresse wurde erfolgreich bestätigt.');
        await refresh();
        toast('E-Mail-Adresse bestätigt.', 'success');
      })
      .catch((err) => {
        setStatus('error');
        setMessage((err as Error).message || 'Bestätigung fehlgeschlagen.');
      });
  }, [token, refresh, toast]);

  const resend = async () => {
    setResending(true);
    try {
      const data = await api<{ message: string; devVerificationUrl?: string }>('/auth/resend-verification', { method: 'POST' });
      toast(data.message, 'success');
      if (data.devVerificationUrl) setDevLink(data.devVerificationUrl);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setResending(false);
    }
  };

  const handleDevConfirm = () => {
    if (!devLink) return;
    try {
      const url = new URL(devLink, window.location.origin);
      navigate(`${url.pathname}${url.search}`);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="page">
      <div className="container narrow auth-status-page">
        <div className="auth-status-card">
          {status === 'verifying' && (
            <>
              <div className="auth-status-card__icon is-blue"><Spinner /></div>
              <span className="eyebrow">E-Mail-Bestätigung</span>
              <h1>Deine E-Mail-Adresse wird bestätigt …</h1>
              <p>Einen Moment bitte, wir prüfen deinen Bestätigungslink.</p>
            </>
          )}
          {status === 'success' && (
            <>
              <div className="auth-status-card__icon is-green"><MailCheck size={34} /></div>
              <span className="eyebrow">Erfolgreich bestätigt</span>
              <h1>Deine E-Mail-Adresse ist bestätigt</h1>
              <p>{message} Du kannst jetzt loslegen und Bestellungen aufgeben.</p>
              {user && !user.emailVerified && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => refresh()}>Kontostatus aktualisieren</button>
              )}
              <div className="empty-state__actions">
                <Link to="/shop" className="btn btn--primary btn--lg">Jetzt einkaufen <ArrowRight size={17} /></Link>
                <Link to="/account" className="btn btn--ghost btn--lg">Mein Konto</Link>
              </div>
            </>
          )}
          {status === 'error' && (
            <>
              <div className="auth-status-card__icon is-red"><AlertTriangle size={32} /></div>
              <span className="eyebrow">Link ungültig</span>
              <h1>Bestätigung nicht möglich</h1>
              <p>{message} Fordere unten einen neuen Bestätigungslink an, falls du angemeldet bist.</p>
              {user && !user.emailVerified && (
                <button type="button" className="btn btn--primary" onClick={resend} disabled={resending}>
                  {resending ? 'Wird gesendet …' : 'Neuen Bestätigungslink anfordern'}
                </button>
              )}
              {devLink && <button type="button" className="btn btn--ghost btn--sm" onClick={handleDevConfirm}>Vorhandenen Demo-Link erneut öffnen</button>}
              {!user && <Link to="/login" className="btn btn--ghost">Zur Anmeldung</Link>}
            </>
          )}
          {status === 'idle' && (
            <>
              <div className="auth-status-card__icon is-blue"><Mail size={32} /></div>
              <span className="eyebrow">Fast geschafft</span>
              <h1>Bitte bestätige deine E-Mail-Adresse</h1>
              <p>
                Wir haben eine Bestätigungs-E-Mail{state.email ? ` an ${state.email}` : user ? ` an ${user.email}` : ''} gesendet. Klicke auf den Link in der E-Mail, um dein Konto zu aktivieren.
                {user?.emailVerified && ' Dein Konto ist bereits bestätigt.'}
              </p>
              {devLink && (
                <Notice tone="info" title="Demo-Modus: E-Mail-Links werden direkt angezeigt">
                  <p>Da kein SMTP-Server konfiguriert ist, findest du die E-Mail zusätzlich unter <code>data/outbox/</code>. Hier geht es direkt weiter:</p>
                  <button type="button" className="btn btn--primary" onClick={handleDevConfirm}><MailCheck size={16} /> E-Mail-Adresse jetzt bestätigen</button>
                </Notice>
              )}
              <div className="empty-state__actions">
                {user && !user.emailVerified && (
                  <button type="button" className="btn btn--ghost" onClick={resend} disabled={resending}>
                    {resending ? 'Wird gesendet …' : 'Bestätigungs-E-Mail erneut senden'}
                  </button>
                )}
                <Link to="/account" className="btn btn--primary">Zum Konto <ArrowRight size={16} /></Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Forgot password ───────────────────────────── */

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const data = await api<{ message: string; devResetUrl?: string }>('/auth/forgot-password', { method: 'POST', body: { email: email.trim() } });
      setDone(data.message);
      if (data.devResetUrl) setDevUrl(data.devResetUrl);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const devPath = devUrl ? `${new URL(devUrl, window.location.origin).pathname}${new URL(devUrl, window.location.origin).search}` : '';

  return (
    <AuthShell title="Passwort zurücksetzen" subtitle="Gib deine E-Mail-Adresse ein. Wir senden dir einen sicheren Link zum Zurücksetzen." asideTitle="Sicher zurück ins Konto." asideText="Der Reset-Link ist 60 Minuten gültig und kann nur einmal verwendet werden. Nach dem Zurücksetzen werden alle bestehenden Sitzungen aus Sicherheitsgründen abgemeldet.">
      {done ? (
        <div className="auth-form">
          <Notice tone="success" title="Prüfe dein Postfach">
            {done}
          </Notice>
          {devUrl && (
            <Notice tone="info" title="Demo-Modus: Link direkt verfügbar">
              <p>Es ist kein SMTP-Server konfiguriert. Der Link wurde in <code>data/outbox/</code> gespeichert und kann hier direkt geöffnet werden.</p>
              <Link to={devPath} className="btn btn--primary btn--sm"><KeyRound size={15} /> Passwort jetzt zurücksetzen</Link>
            </Notice>
          )}
          <Link to="/login" className="btn btn--ghost btn--block">Zurück zur Anmeldung</Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          {error && <ErrorBox message={error} />}
          <label className="field">
            <span>E-Mail-Adresse</span>
            <div className="input-icon"><Mail size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@beispiel.de" autoComplete="email" required /></div>
          </label>
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting}>
            {submitting ? 'Link wird gesendet …' : <>Reset-Link anfordern <ArrowRight size={17} /></>}
          </button>
        </form>
      )}
      <p className="auth-switch">Fällt dir dein Passwort wieder ein? <Link to="/login">Zur Anmeldung</Link></p>
    </AuthShell>
  );
}

/* ───────────────────────────── Reset password ───────────────────────────── */

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) return setError('Der Reset-Link enthält kein gültiges Token.');
    if (password.length < 8) return setError('Das neue Passwort muss mindestens 8 Zeichen lang sein.');
    if (password !== password2) return setError('Die Passwörter stimmen nicht überein.');
    setSubmitting(true);
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, password } });
      setSuccess(true);
      toast('Passwort erfolgreich geändert. Du kannst dich jetzt anmelden.', 'success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Neues Passwort festlegen" subtitle="Wähle ein starkes Passwort mit mindestens 8 Zeichen." asideTitle="Sicherheit zuerst." asideText="Nach dem Speichern werden alle bestehenden Anmeldungen beendet. Melde dich anschließend mit deinem neuen Passwort an.">
      {success ? (
        <div className="auth-form">
          <Notice tone="success" title="Passwort geändert">
            Dein Passwort wurde erfolgreich aktualisiert. Du kannst dich jetzt mit dem neuen Passwort anmelden.
          </Notice>
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={() => navigate('/login', { replace: true })}>Zur Anmeldung <ArrowRight size={17} /></button>
        </div>
      ) : !token ? (
        <div className="auth-form">
          <ErrorBox message="Dieser Link enthält kein gültiges Token. Fordere bitte einen neuen Reset-Link an." />
          <Link to="/forgot-password" className="btn btn--primary btn--block">Neuen Link anfordern</Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          {error && <ErrorBox message={error} />}
          <PasswordField id="reset-password" value={password} onChange={setPassword} label="Neues Passwort" autoComplete="new-password" placeholder="Mind. 8 Zeichen" />
          <PasswordField id="reset-password2" value={password2} onChange={setPassword2} label="Neues Passwort wiederholen" autoComplete="new-password" placeholder="Erneut eingeben" />
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting}>
            {submitting ? 'Wird gespeichert …' : <>Passwort speichern <ArrowRight size={17} /></>}
          </button>
        </form>
      )}
      <p className="auth-switch"><Link to="/login">Zurück zur Anmeldung</Link></p>
    </AuthShell>
  );
}
