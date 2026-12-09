'use client';

import { createBrowserClient } from '@supabase/ssr';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LoyaltyCardDesign, LoyaltyTier } from '@/lib/owner-loyalty';
import { useSelectedPlaceId } from '@/components/owner/VenueContext';

export type OwnerVenueRow = {
  id: string;
  place_id: string;
  loyalty_enabled: boolean | null;
  loyalty_tiers: LoyaltyTier[] | null;
  loyalty_card_design: LoyaltyCardDesign | null;
  wallet_card_enabled: boolean | null;
  consent_gift: string | null;
};

export type OwnerPlace = { name: string; category: string | null; district: string | null; image_url: string | null; slug: string | null };

export function useSupabase() {
  return useMemo(
    () => createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    ),
    []
  );
}

/** Wybrany lokal zalogowanego właściciela po stronie przeglądarki (dostęp sprawdził już layout). */
export function useOwnerVenue() {
  const supabase = useSupabase();
  const placeId = useSelectedPlaceId();
  const [userId, setUserId] = useState<string | null>(null);
  const [venue, setVenue] = useState<OwnerVenueRow | null>(null);
  const [place, setPlace] = useState<OwnerPlace | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      const { data: vd } = await supabase
        .from('venue_details')
        .select('id, place_id, loyalty_enabled, loyalty_tiers, loyalty_card_design, wallet_card_enabled, consent_gift')
        .eq('owner_id', user.id)
        .eq('place_id', placeId)
        .maybeSingle();
      setVenue(vd as OwnerVenueRow | null);
      if (!vd) { setPlace(null); return; } // brak lokalu — nie zostawiaj starego
      const { data: p } = await supabase.from('places').select('name, category, district, image_url, slug').eq('id', vd.place_id).maybeSingle();
      setPlace(p as OwnerPlace | null);
    } finally {
      setLoading(false);
    }
  }, [supabase, placeId]);

  useEffect(() => { reload(); }, [reload]);

  return { supabase, userId, venue, place, loading, reload };
}
