import { useEffect, useRef, useState } from 'react';
import { CONVOY, NET, PHOTO_SPOTS, convoyBonus } from '@autowala/shared';
import type { Game } from '../game/Game.ts';
import { useT } from '../i18n/index.ts';
import { inviteLink } from '../net/room.ts';
import { useGame } from '../store.ts';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The room's invite code, who is in it, and the convoy controls. Opened with T or the Room button. */
export function RoomSheet({ game }: { game: Game }) {
  const code = useGame((s) => s.code);
  const isPrivate = useGame((s) => s.isPrivate);
  const players = useGame((s) => s.players);
  const myNid = useGame((s) => s.myNid);
  const hostNid = useGame((s) => s.hostNid);
  const convoy = useGame((s) => s.convoy);
  const set = useGame((s) => s.set);
  const t = useT().room;
  const [copied, setCopied] = useState<'no' | 'yes' | 'manual'>('no');
  const [confirming, setConfirming] = useState(0);
  const copyRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);

  const link = inviteLink(code);
  const amHost = myNid === hostNid;
  const host = players.find((p) => p.host);
  const connected = players.filter((p) => p.connected).length;
  const photosDone = PHOTO_SPOTS.filter((s) => convoy && (convoy.photos & (1 << s.id)) !== 0).length;

  useEffect(() => copyRef.current?.focus(), []);

  useEffect(() => {
    if (copied !== 'yes') return;
    const timer = window.setTimeout(() => setCopied('no'), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // The browser refused clipboard access: show the link selected, ready for a manual copy.
  useEffect(() => {
    if (copied === 'manual') linkRef.current?.select();
  }, [copied]);

  // A removal has to be confirmed with a second press within a few seconds.
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(0), 3500);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const copy = () => void copyText(link).then((ok) => setCopied(ok ? 'yes' : 'manual'));
  const remove = (nid: number) => {
    if (confirming !== nid) return setConfirming(nid);
    setConfirming(0);
    game.kick(nid);
  };

  return (
    <div className="scrim">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="room-title">
        <div className="invite">
          <div>
            <p className="invite-kicker" id="room-title">
              {isPrivate ? t.private : t.open} · {t.inviteCode}
            </p>
            <p className="plate" aria-label={t.codeAria(code.split('').join(' '))}>
              {code}
            </p>
          </div>
          <div className="invite-side">
            <p>{isPrivate ? t.privateText(NET.maxPlayers) : t.openText}</p>
            <button ref={copyRef} className="btn btn-primary" data-copied={copied === 'yes'} onClick={copy}>
              {copied === 'yes' ? t.copied : t.copy}
            </button>
            {copied === 'manual' && (
              <label className="invite-manual">
                {t.manual}
                <input ref={linkRef} readOnly value={link} onFocus={(e) => e.target.select()} />
              </label>
            )}
          </div>
        </div>

        <div className="sheet-cols">
          <div className="sheet-col">
            <h3>{t.drivers(players.length, NET.maxPlayers)}</h3>
            <ul className="people">
              {players.map((p) => (
                <li key={p.nid}>
                  <span className="people-name">
                    {p.name}
                    {p.me && <span className="tag">{t.you}</span>}
                    {p.host && <span className="tag tag-host">{t.host}</span>}
                    {!p.connected && <span className="tag tag-warn">{t.reconnecting}</span>}
                  </span>
                  <span className="people-coins">₹{p.coins}</span>
                  {amHost && isPrivate && !p.me && (
                    <button className={confirming === p.nid ? 'chip chip-danger' : 'chip'} onClick={() => remove(p.nid)} aria-label={t.removeAria(p.name)}>
                      {confirming === p.nid ? t.confirmRemove : t.remove}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {players.length === 1 && <p className="fine-text">{t.alone}</p>}
          </div>

          <div className="sheet-col">
            <h3>{t.convoy}</h3>
            {convoy ? (
              <>
                <dl className="stats">
                  <div>
                    <dt>{t.drivenTogether}</dt>
                    <dd>{convoy.metres} m</dd>
                  </div>
                  <div>
                    <dt>{t.inGroup}</dt>
                    <dd>{t.autos(convoy.groupSize, connected)}</dd>
                  </div>
                  <div>
                    <dt>{t.groupPhoto}</dt>
                    <dd>
                      {photosDone}/{PHOTO_SPOTS.length}
                    </dd>
                  </div>
                  <div>
                    <dt>{t.yourEarnings}</dt>
                    <dd>₹{convoy.coins}</dd>
                  </div>
                </dl>
                {amHost ? (
                  <button className="btn btn-line" data-action="end-convoy" onClick={() => game.endConvoy()}>
                    {t.end}
                  </button>
                ) : (
                  <p className="fine-text">{t.hostEnds(host?.name ?? '')}</p>
                )}
              </>
            ) : (
              <>
                <p>
                  {t.pitch({
                    link: CONVOY.linkDistance,
                    every: CONVOY.bonusEvery,
                    two: convoyBonus(2),
                    eight: convoyBonus(NET.maxPlayers),
                    spots: PHOTO_SPOTS.length,
                    photo: CONVOY.photoCoins,
                  })}
                </p>
                <p className="fine-text">{t.noRides}</p>
                {amHost ? (
                  <>
                    <button className="btn btn-line" data-action="start-convoy" onClick={() => game.startConvoy()} disabled={connected < CONVOY.minPlayers}>
                      {t.start}
                    </button>
                    {connected < CONVOY.minPlayers && <p className="fine-text">{t.needTwo}</p>}
                  </>
                ) : (
                  <p className="fine-text">{t.hostStarts(host?.name ?? '')}</p>
                )}
              </>
            )}
          </div>
        </div>

        <footer className="sheet-foot sheet-foot-end">
          <button className="btn btn-line" data-action="close" onClick={() => set({ roomOpen: false })}>
            {t.back}
          </button>
        </footer>
      </div>
    </div>
  );
}
