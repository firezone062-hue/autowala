import { useGame } from '../store.ts';
import { bn } from './bn.ts';
import { en, type Strings } from './en.ts';
import { hi } from './hi.ts';
import { hinglish } from './hinglish.ts';
import type { Lang } from './lang.ts';

export type { Strings } from './en.ts';
export { DEFAULT_LANG, LANGS, LANG_IDS, type Lang } from './lang.ts';

export const STRINGS: Record<Lang, Strings> = { en, hinglish, hi, bn };

/** The interface text in the player's language. Components re-render when the language changes. */
export function useT(): Strings {
  return STRINGS[useGame((s) => s.lang)];
}

/** The same, for code outside React (the game engine, error messages). */
export function tr(): Strings {
  return STRINGS[useGame.getState().lang];
}
