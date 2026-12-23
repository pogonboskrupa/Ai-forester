/**
 * Izmjene Zakona o šumama USK (16/16 i 12/17) ugrađene su u prečišćeni tekst i više nisu zasebni propisi.
 * Interni akti, stari razgovori i oznake i dalje citiraju njihove članove, pa ih vodimo na član koji mijenjaju.
 */
const IZ16 = 'usk-zakon-izmjene-dopune-2016';
const IZ17 = 'usk-zakon-izmjena-2017';
const ZOS = 'usk-zakon-o-sumama';

const PAIRS: readonly (readonly [string, string])[] = [
  [`${IZ16}#1`, '26'], [`${IZ16}#2`, '27'], [`${IZ16}#3`, '41'], [`${IZ16}#4`, '44'],
  [`${IZ16}#5`, '49'], [`${IZ16}#6`, '50'], [`${IZ16}#7`, '64'], [`${IZ16}#8`, '65'],
  [`${IZ16}#9`, '66'], [`${IZ16}#10`, '69'], [`${IZ16}#11`, '70'], [`${IZ16}#12`, '91a'],
  [`${IZ17}#1`, '10'], [`${IZ17}#2`, '91a'],
];

export const MOVED: Readonly<Record<string, string>> = Object.fromEntries(PAIRS.map(([old, no]) => [old, `${ZOS}#${no}`]));

export const currentId = (id: string): string => MOVED[id] ?? id;
