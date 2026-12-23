import type { LawInfo } from '../types';
import { Icon } from './Icon';

/** Red u spisku propisa: nivo u svojoj koloni, naslov, glasnik. */
export function LawRow({ l, onOpen }: { l: LawInfo; onOpen: () => void }) {
  return (
    <button class="law-row" onClick={onOpen}>
      <span class={`lvl lvl-${l.level}`}>{l.level}</span>
      <span class="law-row-text">
        <strong>{l.title}</strong>
        <small>{[l.gazette, l.articleCount ? `${l.articleCount} članova` : '', l.custom ? 'dodano iz PDF-a' : ''].filter(Boolean).join(' · ')}</small>
      </span>
      <Icon name="chevron" size={16} />
    </button>
  );
}
