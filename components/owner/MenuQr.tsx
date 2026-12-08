import LinkQr from './LinkQr';

type Texts = { title: string; text: string; print: string; file: string };
const MENU_TEXTS: Texts = {
  title: 'Kod QR do menu',
  text: 'Wydrukuj i postaw na stolikach. Goście skanują kod telefonem i widzą Twoją aktualną kartę — zmiany w menu nie wymagają nowego wydruku.',
  print: 'Zeskanuj i zobacz menu',
  file: 'spoot-menu-qr.png',
};

/** Kod QR do wydruku: domyślnie strona lokalu z kartą dań (spootme.pl/place/[id]/menu), albo inny adres z własnym opisem. */
export default function MenuQr({ placeId, url = `https://spootme.pl/place/${placeId}/menu`, texts = MENU_TEXTS }: { placeId: string; url?: string; texts?: Texts }) {
  return <LinkQr url={url} title={texts.title} hint={texts.text} print={texts.print} filename={texts.file} free />;
}
