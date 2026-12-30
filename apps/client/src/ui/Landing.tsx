import { useEffect, useState, type FormEvent } from 'react';
import { CODE_LENGTH, NET, PERSONALITIES, PERSONALITY_IDS, normalizeInviteCode } from '@autowala/shared';
import { LANGS, useT } from '../i18n/index.ts';
import { inviteFromUrl, lookupRoom, type RoomLookup, type RoomTarget } from '../net/room.ts';
import { useGame, type Phase, type Quality } from '../store.ts';

const QUALITIES: Quality[] = ['low', 'medium', 'high', 'ultra'];

type Where = RoomTarget['kind'];

const WHERE: Where[] = ['public', 'create', 'join'];

/** Accepts a typed code or a whole pasted invite link. */
function readCode(raw: string): string {
  const fromLink = /room=([^&#\s]+)/i.exec(raw);
  return normalizeInviteCode(fromLink ? fromLink[1] : raw);
}

type Check = { state: 'idle' } | { state: 'checking' } | { state: 'done'; result: RoomLookup };

function CodeStatus({ check, short }: { check: Check; short: boolean }) {
  const t = useT().landing;
  if (short) return <p className="code-note">{t.codeShort(CODE_LENGTH)}</p>;
  if (check.state !== 'done') return <p className="code-note">{t.codeChecking}</p>;
  if (!check.result.ok) return <p className="code-note">{t.codeUnknown}</p>;
  const { info } = check.result;
  if (!info.exists) return <p className="code-note code-bad">{t.codeMissing}</p>;
  if (info.full) return <p className="code-note code-bad">{t.codeFull(info.players, info.max)}</p>;
  return <p className="code-note code-good">{t.codeFound(info.players, info.max)}</p>;
}

/** The language picker. Each language is named in its own script, so it can be found from any other. */
function LanguagePicker({ disabled }: { disabled: boolean }) {
  const lang = useGame((s) => s.lang);
  const setLang = useGame((s) => s.setLang);
  const t = useT().landing;
  return (
    <div className="lang" role="radiogroup" aria-label={t.language}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" role="radio" data-lang={l.id} aria-checked={l.id === lang} lang={l.tag} className={l.id === lang ? 'chip chip-on' : 'chip'} disabled={disabled} onClick={() => setLang(l.id)}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

interface Props {
  phase: Phase;
  loadingText: string;
  error: string;
  onStart: (name: string, target: RoomTarget) => void;
}

export function Landing({ phase, loadingText, error, onStart }: Props) {
  const saved = useGame((s) => s.name);
  const quality = useGame((s) => s.quality);
  const setQuality = useGame((s) => s.setQuality);
  const all = useT();
  const t = all.landing;
  const [name, setName] = useState(saved);
  const [invited] = useState(inviteFromUrl);
  const [where, setWhere] = useState<Where>(invited ? 'join' : 'public');
  const [code, setCode] = useState(invited);
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  const busy = phase === 'loading';
  const short = code.length < CODE_LENGTH;

  // Ask the server about a complete code, so a wrong one is caught before the game loads.
  useEffect(() => {
    if (where !== 'join' || short) {
      setCheck({ state: 'idle' });
      return;
    }
    setCheck({ state: 'checking' });
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      void lookupRoom(code, abort.signal).then((result) => {
        if (!abort.signal.aborted) setCheck({ state: 'done', result });
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [where, code, short]);

  const known = check.state === 'done' && check.result.ok ? check.result.info : null;
  const blocked = where === 'join' && (short || check.state === 'checking' || (known !== null && (!known.exists || known.full)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || blocked) return;
    const target: RoomTarget = where === 'join' ? { kind: 'join', code } : { kind: where };
    onStart(name.trim().slice(0, 16) || 'Auto Wala', target);
  };

  return (
    <main className="landing">
      <div className="landing-board">
        <LanguagePicker disabled={busy} />
        <header className="mast">
          <p className="mast-kicker">{t.kicker}</p>
          <h1 className="mast-title">
            Auto <span>Wala</span>
          </h1>
          <p className="mast-tag">{t.tag}</p>
        </header>

        <form className="start" onSubmit={submit}>
          {invited && <p className="start-invite">{t.invited(invited)}</p>}
          <label htmlFor="driver-name">{t.name}</label>
          <input
            id="driver-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={16}
            placeholder="Auto Wala"
            autoComplete="nickname"
            disabled={busy}
          />

          <fieldset className="where" disabled={busy}>
            <legend>{t.whereLegend}</legend>
            <div className="where-options" role="radiogroup" aria-label={t.whereLegend}>
              {WHERE.map((w) => (
                <button key={w} type="button" role="radio" data-where={w} aria-checked={w === where} className={w === where ? 'option option-on' : 'option'} onClick={() => setWhere(w)}>
                  <strong>{t.where[w].label}</strong>
                  <span>{t.where[w].note}</span>
                </button>
              ))}
            </div>
            {where === 'join' && (
              <div className="code-entry">
                <label htmlFor="room-code">{t.codeLabel}</label>
                <input
                  id="room-code"
                  className="code-input"
                  value={code}
                  onChange={(e) => setCode(readCode(e.target.value))}
                  placeholder={'•'.repeat(CODE_LENGTH)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  inputMode="text"
                  aria-describedby="room-code-status"
                />
                <div id="room-code-status" aria-live="polite">
                  <CodeStatus check={check} short={short} />
                </div>
              </div>
            )}
            {where === 'create' && <p className="code-note code-note-extra">{t.createNote(NET.maxPlayers)}</p>}
          </fieldset>

          <button className="btn btn-primary btn-big start-go" type="submit" disabled={busy || blocked}>
            {busy ? t.wait : phase === 'error' ? t.retry : t.where[where].go}
          </button>
          {busy && (
            <p className="start-status" role="status">
              <span className="spinner" aria-hidden="true" />
              {loadingText}
            </p>
          )}
          {phase === 'error' && (
            <p className="start-error" role="alert">
              {error}
            </p>
          )}
          <fieldset className="quality" disabled={busy}>
            <legend>{t.graphics}</legend>
            {QUALITIES.map((q) => (
              <button key={q} type="button" data-quality={q} className={q === quality ? 'chip chip-on' : 'chip'} aria-pressed={q === quality} onClick={() => setQuality(q)}>
                {all.quality[q].label}
              </button>
            ))}
          </fieldset>
        </form>

        <section className="brief" aria-label={t.howTo}>
          <div className="brief-col">
            <h2>{t.jobTitle}</h2>
            <p>{t.job}</p>
            <dl className="keys">
              <div>
                <dt>W A S D</dt>
                <dd>{t.keys.drive}</dd>
              </div>
              <div>
                <dt>Space</dt>
                <dd>{t.keys.handbrake}</dd>
              </div>
              <div>
                <dt>H</dt>
                <dd>{t.keys.horn}</dd>
              </div>
              <div>
                <dt>C</dt>
                <dd>{t.keys.camera}</dd>
              </div>
              <div>
                <dt>R</dt>
                <dd>{t.keys.reset}</dd>
              </div>
            </dl>
          </div>
          <div className="brief-col">
            <h2>{t.passengersTitle}</h2>
            <ul className="sawari">
              {PERSONALITY_IDS.map((id) => {
                const p = all.passengers[id];
                return (
                  <li key={id}>
                    <span className="dot" style={{ background: PERSONALITIES[id].color }} />
                    <div>
                      <strong>{p.name}</strong>
                      <span>{p.tip}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <footer className="landing-foot">{t.foot(NET.maxPlayers)}</footer>
      </div>
    </main>
  );
}
