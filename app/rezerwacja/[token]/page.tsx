import type { Metadata, Viewport } from 'next';
import { Manrope } from 'next/font/google';
import { ReservationView } from './ReservationView';

// Strona rezerwacji stolika — link dostaje gość po rezerwacji. Token jest jedynym kluczem, więc bez indeksowania.
const manrope = Manrope({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700', '800'], variable: '--font-manrope' });

export const metadata: Metadata = { title: 'Twoja rezerwacja | Spoot', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#fdf5ec' };

export default function ReservationPage({ params }: { params: { token: string } }) {
  return (
    <main className={manrope.variable} style={{ minHeight: '100vh', background: '#fdf5ec', color: '#03271a' }}>
      <ReservationView token={params.token} />
    </main>
  );
}
