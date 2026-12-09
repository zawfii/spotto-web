'use client';

import { createBrowserClient } from '@supabase/ssr';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { rememberCard, walletPassUrl } from '@/lib/wallet-card';

const DANGER = '#b3261e';

type Props = { placeId: string; placeName: string; secret: string; consent: boolean; giftOffer: string | null };

export default function CardClient({ placeId, placeName, secret, consent, giftOffer }: Props) {
  const supabase = useMemo(
    () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!),
    [],
  );
  const router = useRouter();
  const [ios, setIos] = useState(false);
  const [on, setOn] = useState(consent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Wejście z linku (np. z odwrotu karty w Wallet) też zapamiętuje kartę: /karta pokaże „Masz już tę kartę”.
  useEffect(() => {
    rememberCard(placeId, secret);
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent));
  }, [placeId, secret]);

  async function toggle(next: boolean) {
    setOn(next);
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('set_guest_card_consent', { p_guest_secret: secret, p_consent: next });
    setBusy(false);
    if (error) {
      setOn(!next);
      setError(`Nie udało się zapisać zmiany: ${error.message}`);
      return;
    }
    // Push do Wallet: karta dostaje (albo traci) pole wiadomości od razu, więc pierwsza wiadomość lokalu
    // zmieni istniejące pole i da powiadomienie. Zgoda już zapisana, więc błąd tylko w konsoli.
    supabase.functions.invoke('guest-pass/refresh', { body: { secret } }).then(({ error }) => {
      if (error) console.warn('Nie udało się odświeżyć karty w Wallet:', error.message);
    });
    router.refresh(); // ostatnia wiadomość pokazuje się tylko przy zgodzie
  }

  return (
    <div className="flex flex-col gap-4">
      {ios && (
        <a href={walletPassUrl(secret)} className="self-center">
          {/* ponytail: tekst zamiast oficjalnej plakietki Apple, dopóki nie ma public/wallet/dodaj-do-apple-wallet.svg */}
          <span className="inline-flex min-h-12 items-center rounded-full px-6 font-display text-[15px] font-bold text-white" style={{ background: '#164938' }}>
            Dodaj do Apple Wallet
          </span>
        </a>
      )}

      <label className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-2xl bg-spoot-card px-4 py-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-display text-[15px] font-bold">Wiadomości od {placeName}</span>
          {giftOffer && <span className="font-display text-[13px] font-bold leading-[18px] text-spoot-green">W prezencie: {giftOffer} przy następnej wizycie</span>}
          <span className="text-[13px] leading-[18px] text-spoot-ink2">Najwyżej jedna na dobę. Możesz to zmienić w każdej chwili.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative h-7 w-12 shrink-0 rounded-full bg-spoot-ink2/60 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-spoot-green peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-spoot-green peer-focus-visible:ring-offset-2 peer-disabled:opacity-60 motion-reduce:transition-none motion-reduce:after:transition-none"
        />
      </label>

      {error && <p role="alert" className="text-sm" style={{ color: DANGER }}>{error}</p>}
    </div>
  );
}
