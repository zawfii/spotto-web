import { PlaceView, type PlacePageProps } from './PlaceView';

export { generateMetadata, viewport } from './PlaceView';

export default function PlacePage({ params }: PlacePageProps) {
  return <PlaceView params={params} />;
}
