import type { Metadata, Viewport } from 'next';
import { Manrope } from 'next/font/google';
import { OrderStatusView } from './OrderStatusView';

// Strona zamówienia na odbiór — link przychodzi SMS-em i po złożeniu zamówienia. Token jest jedynym kluczem, więc bez indeksowania.
const manrope = Manrope({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700', '800'], variable: '--font-manrope' });

export const metadata: Metadata = { title: 'Twoje zamówienie | Spoot', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#fdf5ec' };

export default function OrderPage({ params }: { params: { token: string } }) {
  return (
    <main className={manrope.variable} style={{ minHeight: '100vh', background: '#fdf5ec', color: '#03271a' }}>
      <OrderStatusView token={params.token} />
    </main>
  );
}
