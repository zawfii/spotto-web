import type { MetadataRoute } from 'next';
import { supabase } from '@/lib/supabase';

const BASE = 'https://spootme.pl';

// Strona główna to landing na www (repo spoot-landing, własna mapa). Z 43k stron /place/… tylko te ze slugiem
// (places.slug, wpisywany ręcznie lokalom promowanym w Google) — reszta to głównie dane z Google.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Włączona strona lokalu wpisuje swój adres do places.website_uri (trigger place_site_link).
  const [{ data }, { data: promoted }] = await Promise.all([
    supabase.from('places').select('website_uri').like('website_uri', `${BASE}/%`),
    supabase.from('places').select('slug').not('slug', 'is', null),
  ]);
  const sites = (data ?? [])
    .map((p) => p.website_uri as string)
    .filter((url) => url !== `${BASE}/bistropokazowe`); // demo z /dla-restauracji

  return ['/dla-restauracji', '/dla-restauracji/en', '/regulamin', '/polityka-prywatnosci']
    .map((path) => BASE + path)
    .concat(sites, (promoted ?? []).map((p) => `${BASE}/place/${p.slug}/menu`))
    .map((url) => ({ url }));
}
