/** The languages the game can be shown in. English is the default. */
export type Lang = 'en' | 'hinglish' | 'hi' | 'bn';

export const DEFAULT_LANG: Lang = 'en';

/** In the order the picker shows them. `label` is the language's own name; `tag` goes on <html lang>. */
export const LANGS: readonly { id: Lang; label: string; tag: string }[] = [
  { id: 'en', label: 'English', tag: 'en' },
  { id: 'hinglish', label: 'Hinglish', tag: 'hi-Latn' },
  { id: 'hi', label: 'हिन्दी', tag: 'hi' },
  { id: 'bn', label: 'বাংলা', tag: 'bn' },
];

export const LANG_IDS: readonly Lang[] = LANGS.map((l) => l.id);
