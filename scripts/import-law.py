"""Pretvara stranicu zakona (advokat-prnjavorac.com, naslovi članova klase "apx-zk-clan") u data/raw/<id>.txt.

    python3 -I scripts/import-law.py stranica.html data/raw/<id>.txt

Uzima samo tekst propisa. Sažetak, komentari, česta pitanja i povezani propisi su autorski rad kancelarije i ne prenose se.
"""
import html
import re
import sys

HEAD = re.compile(r'<h[2-5][^>]*class="[^"]*apx-zk-clan[^"]*"[^>]*?(?:id="([^"]*)")?[^>]*>(.*?)</h[2-5]>', re.S)
SPAN = r'<span class="apx-zk-{}">(.*?)</span>'


def clean(s: str) -> str:
    s = re.sub(r'<(script|style)\b.*?</\1>', '', s, flags=re.S | re.I)
    # tabele: ćelije u istom redu
    s = re.sub(r'</t[dh]>\s*', ' | ', s, flags=re.I)
    s = re.sub(r'<(?:br|/p|/div|/li|/tr|/h\d|/table)[^>]*>', '\n', s, flags=re.I)
    s = html.unescape(re.sub(r'<[^>]+>', '', s)).replace('\xa0', ' ')
    lines = [re.sub(r'[ \t]+', ' ', x).strip(' |') for x in s.split('\n')]
    return '\n'.join(x for x in lines if x)


def convert(page: str) -> tuple[str, list[str]]:
    heads = list(HEAD.finditer(page))
    out, seen, notes = [], set(), []
    for i, m in enumerate(heads):
        inner = m.group(2)
        num = re.search(SPAN.format('broj'), inner, re.S)
        name = re.search(SPAN.format('naziv'), inner, re.S)
        no = re.search(r'(\d+)\.?\s*([a-zčćšžđ]?)\b', clean(num.group(1) if num else inner))
        if not no:
            notes.append(f'naslov bez broja: {clean(inner)[:60]}')
            continue
        n = no.group(1) + no.group(2)
        if n in seen:  # samostalni članovi zakona o izmjenama ponavljaju brojeve: kraj osnovnog teksta
            notes.append(f'ponovljen član {n}: kraj osnovnog teksta')
            break
        seen.add(n)
        end = heads[i + 1].start() if i + 1 < len(heads) else len(page)
        # Naslov glave/odjeljka (h2) ili kraj sekcije prekida tekst člana.
        cut = re.search(r'<h[1-4]\b|</section>|</article>|<footer|<nav\b', page[m.end():end])
        body = clean(page[m.end():m.end() + cut.start()] if cut else page[m.end():end])
        title = clean(name.group(1)) if name else ''
        out.append(f'Član {n}.\n' + (f'({title.strip("()")})\n' if title else '') + body)
    return '\n\n'.join(out) + '\n', notes


if __name__ == '__main__':
    text, notes = convert(open(sys.argv[1], encoding='utf-8').read())
    nums = re.findall(r'(?m)^Član (\d+)([a-zčćšžđ]?)\.$', text)
    base = [int(a) for a, b in nums if not b]
    missing = [n for n in range(1, max(base, default=0) + 1) if n not in base]
    print(f'{sys.argv[2]}: {len(nums)} članova, {len(text) // 1024} KB; nedostaju: {missing or "nijedan"}', *notes[:4], sep='\n   ')
    open(sys.argv[2], 'w', encoding='utf-8').write(text)
