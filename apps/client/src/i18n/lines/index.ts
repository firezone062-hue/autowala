import { PERSONALITIES, type LineMoment, type PersonalityId } from '@autowala/shared';
import type { Lang } from '../lang.ts';
import { LINES_BN } from './bn.ts';
import { LINES_EN } from './en.ts';
import { LINES_HI } from './hi.ts';
import type { PassengerLines } from './types.ts';

/** Hinglish has no entry: it is what the server sends. */
export const LINES: Partial<Record<Lang, PassengerLines>> = { en: LINES_EN, hi: LINES_HI, bn: LINES_BN };

/**
 * A passenger line in the player's language. The server sends the Hinglish line it picked;
 * the same position in the same pool holds that line in every other language.
 * A line the client does not know (a newer server, say) is shown as it arrived.
 */
export function localLine(lang: Lang, personality: PersonalityId, moment: LineMoment, text: string): string {
  const local = LINES[lang];
  if (!local) return text;
  const at = PERSONALITIES[personality].lines[moment].indexOf(text);
  return (at >= 0 && local[personality][moment][at]) || text;
}
