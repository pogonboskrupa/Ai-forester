import { stem, words } from './stem';

/** Riječi koje ljudi koriste umjesto izraza iz propisa. Svaka grupa je jedan pojam; riječ može biti u više grupa. */
const GROUPS: readonly string[] = [
  'plata placa zarada', 'prevoz prijevoz transport prevoziti', 'radnik zaposlenik uposlenik zaposleni', 'trupac oblovina balvan klada',
  'ogrev ogrjevno ogrjev', 'kazna globa kaznjava kazniti kaznom', 'lugar cuvar', 'penzija mirovina', 'otkaz otpustiti razrijesen otpustanje',
  'jelka jelke', 'vatra lozenje paljenje loziti', 'pasa ispasa pasarenje stoka ovce koze', 'motorka pila pilama', 'potok rijeka vodotok vodotoka povrsinska vodno',
  'auto vozilo kamion traktor motor motornim', 'tender nabavka nabavci nabavke', 'ugovor sporazum', 'firma preduzece drustvo pravno', 'sumarija podruznica',
  'porijeklo podrijetlo porijekla', 'sjeci sjeca sjece posjeci', 'cetinar cetinara smrca smrce jela bor', 'vrijeme vremena sezona', 'zastara zastarijeva zastarjelost zastariti zastarjeti', 'potpisati potpisivanje potpisivanja', 'kora koranje okoriti guliti guljenje', 'ukradeno krada kradeno krivicnog', 'put putevi cesta cestu ceste',
  'baznu gsm bazne', 'zatvor zatvorom', 'koncesija koncesije', 'kupac kupovina kupiti kupi', 'prodaja prodavati prodaje', 'sef rukovodilac direktor', 'nocu nocni', 'zalba zaliti zali zalbe',
  'opasan opasna opasno opasnost opasni', 'posao posla poslovi poslova', 'pretezak preopterecen pretovaren prekoracenje prekoracenjem tezina tezinu opterecenje opterecenja', 'smanjuje umanjuje smanjenje', 'ranije prijevremeni prijevremena prijevremenog', 'pocinje pocetka pocetak', 'vrsta nacin vrste nacina', 'lagerovati lagerovanje skladistiti skladistenje stovariste',
  'zenka krmaca', 'lov lovna lovi lovi loviti lova', 'sirina sirok siroka', 'evidencija registar', 'medvjed medved', 'pecat zig cekic', 'napraviti izraditi izradivati', 'saditi posaditi', 'prikljucak prikljuciti spaja', 'EUDR deforestacija deforestacijom', 'sedmicno nedjeljno',
  // šume
  'lugar cuvar', 'trupac oblovina balvan klada', 'ovce koze goveda krave stoka pasa pasarenje', 'autom vozilo vozila motornih kretanje saobracaj voznja voziti', 'prodati prodaja promet otudenje kupoprodaja',
  'sadnica sadnice sadni sadnog rasadnik', 'zivotinja zivotinje divljac divljaci', 'odstrel odstrijeliti odstrjel ubiti lov', 'oboriti obaranje obara obarati rusenje', 'krcenje krciti iskrciti', 'posumiti posumljavanje', 'grana granje ovrsci',
  'zapaliti pozar gori vatra', 'pcele pcelinjak kosnice', 'gljive bobice ljekovito nedrvni sporedni', 'smece otpad odlaganje', 'granica meda granicni medni', 'uzurpacija bespravno prisvajanje zauzimanje',
  // rad
  'pripada pravo stice ostvaruje ostvariti',
  'podizvodac podugovaranje podugovarac podugovor', 'bolovanje bolest bolestan privremena sprijecenost', 'porodiljsko porodilja trudnica porodaj materinstvo', 'odmor godisnji', 'slobodan odsustvo dopust', 'plata minimalac najniza',
  'mobing uznemiravanje zlostavljanje', 'sef poslodavac firma', 'dijete djeteta djece', 'pola polovina polovinu', 'povreda ozljeda nesreca nezgoda', 'kaciga oprema sredstva', 'ljekarski pregled zdravstveni', 'nocu nocni nocna',
  // postupak
  'pokazati predociti uvid predocenje',
  'staviti unijeti unosenje unositi', 'oznaciti oznacene obiljeziti obiljezene obiljezavanje', 'sastoji sadrzi obuhvata',
  'rociste pretres rasprava saslusanje', 'dodem pojaviti pojavi pojavljivanje izostanak', 'sluzbenik sluzbena osoba', 'zalba zaliti prigovor pritužba', 'sud sudski tuzba tuziti', 'rjesenje odluka', 'molba zahtjev', 'dostava dostavljanje urucenje', 'punomoc punomocnik opunomocenik zastupnik',
  'opsti opci opsta opca opstom opcom opste opce', 'uopste uopce', 'krivicno kazneno', 'uslov uvjet uslovi uvjeti', 'opstina opcina opcinski opstinski', 'porez pdv', 'dug dugovi dugova potrazivanje', 'kompenzacija prebijanje', 'raskid raskinuti otkazati', 'jamstvo garancija garantni', 'avans predujam kapara',
  'sadrzaj sadrzavati sadrzi pisati navesti', 'korak radnje tok', 'postaviti imenovati imenuje imenovanje', 'odrediti odreduje utvrditi utvrduje', 'nadoknada naknada odsteta', 'steta stetu osteceni',
  // evropska i hrvatska pravna terminologija
  'sigurnost bezbjednost', 'hemijski kemijski', 'opasnost ugrozenost rizik',
];

const BY_STEM = new Map<string, Set<string>>();
for (const group of GROUPS) {
  const stems = words(group).map(stem);
  for (const s of stems) BY_STEM.set(s, new Set([...(BY_STEM.get(s) ?? []), ...stems]));
}

/** Srodni izrazi za osnovu riječi, bez nje same. */
export const relatedStems = (s: string): readonly string[] => [...(BY_STEM.get(s) ?? [])].filter((x) => x !== s);
