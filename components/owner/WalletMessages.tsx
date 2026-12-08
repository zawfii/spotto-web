'use client';

import { useCallback, useEffect, useState } from 'react';
import { pluralPl } from '@/lib/format';
import { useSupabase } from '@/lib/owner-client';
import { Btn, Card, CardTitle, Eyebrow, inputCls } from './ui';

const MAX = 150;
const DAY = 24 * 60 * 60 * 1000;
const cards = (n: number) => `${n} ${pluralPl(n, 'karty', 'kart', 'kart')}`;
const when = (t: string | number) =>
  new Date(t).toLocaleString('pl-PL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' });

type Message = { id: string; body: string; created_at: string };

/** Wiadomość lokalu na karty gości w Wallet (tylko ze zgodą). Limit 1 na 24 h i blokadę powtórki pilnuje baza (send_venue_message). */
export default function WalletMessages({ placeId, consentCount }: { placeId: string; consentCount: number }) {
  const supabase = useSupabase();
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<Message[]>([]);

  const loadHistory = useCallback(async () => {
    const { data } = await supabase
      .from('venue_messages')
      .select('id, body, created_at')
      .eq('place_id', placeId)
      .order('created_at', { ascending: false })
      .limit(5);
    setHistory(data ?? []);
  }, [supabase, placeId]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setStatus(null);
    try {
      const { error } = await supabase.rpc('send_venue_message', { p_place_id: placeId, p_body: body.trim() });
      if (error) { setStatus({ ok: false, text: error.message }); return; }
      setBody('');
      loadHistory();
      const { data, error: pushError } = await supabase.functions.invoke('guest-pass/broadcast', { body: { placeId } });
      setStatus(pushError
        ? { ok: false, text: 'Wiadomość zapisana, ale nie udało się powiadomić kart w Wallet.' }
        : { ok: true, text: `Wysłano do ${cards(data?.cards ?? 0)}` });
    } finally {
      setSending(false);
    }
  }

  const nextAt = history[0] ? Date.parse(history[0].created_at) + DAY : 0;

  return (
    <Card className="flex min-w-0 flex-[1_1_400px] flex-col gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>Wiadomość do gości</CardTitle>
        <p className="text-spoot-ink2">Trafi do {cards(consentCount)} w Wallet (goście, którzy zgodzili się na wiadomości)</p>
      </div>
      <form onSubmit={send} className="flex flex-col gap-2">
        <textarea
          value={body}
          onChange={e => setBody(e.target.value)}
          maxLength={MAX}
          rows={3}
          placeholder="Np. Dziś smash burger na grillu"
          aria-label="Treść wiadomości"
          className={`${inputCls} h-auto resize-none py-2.5`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <span className="grow text-xs text-spoot-ink2">{body.length}/{MAX}</span>
          <Btn type="submit" disabled={sending || !body.trim()}>{sending ? 'Wysyłam…' : 'Wyślij'}</Btn>
        </div>
        {nextAt > Date.now() && <p className="text-xs text-spoot-ink2">Następną wiadomość wyślesz po {when(nextAt)}.</p>}
        {status && (
          <p role={status.ok ? 'status' : 'alert'} className={`font-display text-[13px] font-bold ${status.ok ? '' : 'text-spoot-danger'}`}>{status.text}</p>
        )}
      </form>
      {history.length > 0 && (
        <div className="flex flex-col">
          <Eyebrow className="pb-2">Ostatnie wiadomości</Eyebrow>
          <ul>
            {history.map(m => (
              <li key={m.id} className="flex flex-col gap-0.5 border-t border-spoot-line py-2.5">
                <span className="text-xs text-spoot-ink2">{when(m.created_at)}</span>
                <span className="break-words">{m.body}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
