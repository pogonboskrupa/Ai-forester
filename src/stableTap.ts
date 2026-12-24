const FIELD = 'textarea, .home-search input';
const CONTROL = 'button, a, summary, [role="radio"]';

/**
 * Dok se kuca, donja navigacija je skrivena. Dodir na dugme prvo oduzme fokus polju, navigacija se vrati,
 * sadržaj se pomjeri ispod prsta i klik se izgubi. Zato polje zadržava fokus do klika, a otpušta ga poslije.
 */
export function installStableTap(doc: Document = document): void {
  const field = (): HTMLElement | null => (doc.activeElement?.matches(FIELD) ? (doc.activeElement as HTMLElement) : null);
  const control = (e: Event): Element | null => (e.target instanceof Element ? e.target.closest(CONTROL) : null);
  doc.addEventListener('mousedown', (e) => {
    if (field() && control(e)) e.preventDefault();
  });
  doc.addEventListener('click', (e) => {
    const c = control(e);
    if (c && !c.closest('.home-search, .composer')) field()?.blur();
  });
}
