// Tu prowadzi link „Menu” z wizytówki Google i kod QR ze stolika: ta sama strona lokalu co /place/[id],
// ale w trybie karty — bez samoczynnego okienka z apką (wychodzi dopiero po „Zapisz”) i bez mapy.
// Osobny adres zostaje, bo AASA wyklucza /place/*/menu: iPhone z apką zostaje w przeglądarce.
import { PlaceView, type PlacePageProps } from '../PlaceView';

export { generateMetadata, viewport } from '../PlaceView';

export default function MenuPage({ params }: PlacePageProps) {
  return <PlaceView params={params} menuFirst />;
}
