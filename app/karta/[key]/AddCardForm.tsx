'use client';

import { createBrowserClient } from '@supabase/ssr';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { browserStorage, rememberCard, storedCardId, walletPassUrl } from '@/lib/wallet-card';

const GREEN = '#164938';
const INK2 = '#1e3028';
const DANGER = '#b3261e';
const MANROPE = 'var(--font-manrope), sans-serif';

type Props = { placeId: string; placeName: string; gift: string | null };

export default function AddCardForm({ placeId, placeName, gift }: Props) {
  const supabase = useMemo(
    () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!),
    [],
  );
  const router = useRouter();
  // localStorage i userAgent są tylko w przeglądarce: do tego czasu nic nie pokazujemy, żeby przycisk nie skakał.
  const [ready, setReady] = useState(false);
  const [ios, setIos] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent));
    setSecret(storedCardId(browserStorage(), placeId));
    setReady(true);
  }, [placeId]);

  async function create() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc('create_guest_card', { p_place_id: placeId, p_messages_consent: consent });
    if (error || typeof data !== 'string') {
      setBusy(false);
      setError(`Nie udało się zapisać karty: ${error?.message ?? 'brak odpowiedzi'}`);
      return;
    }
    rememberCard(placeId, data);
    if (ios) {
      // Druga próba ma pobrać tę samą kartę, a nie zakładać nowej — stąd secret w stanie.
      setSecret(data);
      setFresh(true);
      setBusy(false);
      location.href = walletPassUrl(data);
    } else {
      router.push(`/k/${data}`);
    }
  }

  if (!ready) return <div style={{ minHeight: 140 }} />;

  // ponytail: zwykły przycisk zamiast oficjalnej plakietki Apple — wróci <img src="/wallet/dodaj-do-apple-wallet.svg">, gdy plik z licencji Apple trafi do public/wallet.
  const badge = (
    <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, padding: '0 24px', borderRadius: 999, background: GREEN, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>
      {busy ? 'Przygotowuję kartę…' : 'Dodaj do Apple Wallet'}
    </span>
  );
  const cardLink = secret && (
    <Link href={`/k/${secret}`} style={{ padding: '12px 0', fontFamily: MANROPE, fontWeight: 700, fontSize: 14, color: GREEN, textDecoration: 'underline' }}>
      Twoja karta na stronie
    </Link>
  );

  if (secret) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        {!fresh && <p style={{ margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 16 }}>Masz już tę kartę</p>}
        {ios && <a href={walletPassUrl(secret)} style={{ display: 'inline-flex', marginTop: 4 }}>{badge}</a>}
        {cardLink}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer', fontSize: 15, lineHeight: '22px' }}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            style={{ width: 22, height: 22, margin: 0, flexShrink: 0, accentColor: GREEN }}
          />
          <span>
            Chcę dostawać wiadomości od {placeName}
            {gift && <strong style={{ display: 'block', fontFamily: MANROPE, color: GREEN }}>W prezencie: {gift} przy następnej wizycie</strong>}
          </span>
        </label>
        <p style={{ margin: '0 0 0 34px', fontSize: 13, lineHeight: '18px', color: INK2 }}>
          Lokal może wysłać najwyżej jedną wiadomość na dobę. Zgodę wycofasz w każdej chwili na stronie swojej karty.{' '}
          <Link href="/polityka-prywatnosci" style={{ color: GREEN, textDecoration: 'underline' }}>Polityka prywatności</Link>
        </p>
      </div>

      {ios ? (
        <button
          type="button"
          onClick={create}
          disabled={busy}
          aria-busy={busy}
          style={{ alignSelf: 'center', padding: 0, opacity: busy ? 0.6 : 1 }}
        >
          {badge}
        </button>
      ) : (
        <button
          type="button"
          onClick={create}
          disabled={busy}
          style={{ minHeight: 48, borderRadius: 999, background: GREEN, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 15, opacity: busy ? 0.6 : 1 }}
        >
          {busy ? 'Zapisuję…' : 'Zapisz kartę'}
        </button>
      )}

      {error && <p role="alert" style={{ margin: 0, fontSize: 14, color: DANGER }}>{error}</p>}
    </div>
  );
}
