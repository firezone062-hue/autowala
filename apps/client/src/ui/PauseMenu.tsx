import { useEffect, useRef } from 'react';
import type { Game } from '../game/Game.ts';
import { useT, type Strings } from '../i18n/index.ts';
import { landingUrl } from '../net/room.ts';
import { AUDIO_BUSES, useGame, type Quality } from '../store.ts';

const QUALITY: Quality[] = ['low', 'medium', 'high', 'ultra'];

const KEYS: [string, keyof Strings['pause']['keys']][] = [
  ['W / ↑', 'gas'],
  ['S / ↓', 'brake'],
  ['A D / ← →', 'steer'],
  ['Space', 'handbrake'],
  ['H', 'horn'],
  ['L', 'light'],
  ['C', 'camera'],
  ['V', 'lookBack'],
  ['R', 'reset'],
  ['T', 'room'],
  ['M', 'mute'],
  ['Esc / P', 'pause'],
];

export function PauseMenu({ game }: { game: Game }) {
  const quality = useGame((s) => s.quality);
  const volume = useGame((s) => s.volume);
  // The volume groups under the master slider. Reaction clips get one only when there are any.
  const memePack = useGame((s) => s.memePack);
  const buses = AUDIO_BUSES.filter((b) => b !== 'meme' || memePack);
  const volumes = useGame((s) => s.volumes);
  const muted = useGame((s) => s.muted);
  const cameraMode = useGame((s) => s.cameraMode);
  const backend = useGame((s) => s.backend);
  const fps = useGame((s) => s.fps);
  const renderScale = useGame((s) => s.renderScale);
  const players = useGame((s) => s.players);
  const setQuality = useGame((s) => s.setQuality);
  const setVolume = useGame((s) => s.setVolume);
  const setBusVolume = useGame((s) => s.setBusVolume);
  const set = useGame((s) => s.set);
  const all = useT();
  const t = all.pause;
  const resumeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => resumeRef.current?.focus(), []);

  const resume = () => set({ paused: false });
  // Camera and reset are ignored by the game while paused, so resume first.
  const resumeThen = (action: 'camera' | 'reset') => () => {
    set({ paused: false });
    game.input.fire(action);
  };

  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div className="scrim">
      <div className="sheet sheet-pause" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <header className="sheet-head">
          <h2 id="pause-title">{t.title}</h2>
          <p>{t.sub}</p>
        </header>

        {/* Only this part scrolls on a short screen; the buttons below it never leave the sheet. */}
        <div className="sheet-body">
          <div className="sheet-cols sheet-cols-3">
            <div className="sheet-col">
              <h3>{t.graphics}</h3>
              <div className="options" role="radiogroup" aria-label={t.graphicsAria}>
                {QUALITY.map((q) => (
                  <button key={q} role="radio" data-quality={q} aria-checked={q === quality} className={q === quality ? 'option option-on' : 'option'} onClick={() => setQuality(q)}>
                    <strong>{all.quality[q].label}</strong>
                    <span>{all.quality[q].note}</span>
                  </button>
                ))}
              </div>
              <p className="fine">
                {backend} · {fps} fps · {t.renderScale} {Math.round(renderScale * 100)}%
              </p>

              <h3>{t.inRoom}</h3>
              <ul className="roster roster-plain">
                {players.map((p) => (
                  <li key={p.nid} className={p.me ? 'roster-me' : undefined}>
                    <span>
                      {p.name}
                      {p.me ? ` (${t.you})` : ''}
                      {p.host ? ` · ${t.host}` : ''}
                      {p.connected ? '' : ` — ${t.reconnecting}`}
                    </span>
                    <span>₹{p.coins}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="sheet-col">
              <h3>{t.sound}</h3>
              <div className="volume">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label={t.master}
                  aria-valuetext={pct(volume)}
                />
                <span>{pct(volume)}</span>
                <button className="chip" data-action="mute" aria-pressed={muted} onClick={() => game.input.fire('mute')}>
                  {muted ? t.unmute : t.mute}
                </button>
              </div>
              {/* Each group sits under the master slider above: its level is a share of that one. */}
              <div className="buses" role="group" aria-label={t.busesAria}>
                {buses.map((b) => (
                  <label key={b} className="bus" data-bus={b}>
                    <span className="bus-head">
                      <span className="bus-name">{t.buses[b]}</span>
                      <span className="bus-pct">{pct(volumes[b])}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={volumes[b]}
                      onChange={(e) => setBusVolume(b, Number(e.target.value))}
                      aria-label={t.buses[b]}
                      aria-valuetext={pct(volumes[b])}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="sheet-col">
              <h3>{t.controls}</h3>
              <dl className="keylist">
                {KEYS.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{t.keys[v]}</dd>
                  </div>
                ))}
              </dl>
              <h3>{t.auto}</h3>
              <div className="row">
                <button className="chip" data-action="camera" onClick={resumeThen('camera')}>
                  {t.camera(t.cameraModes[cameraMode] ?? cameraMode)}
                </button>
                <button className="chip" data-action="reset" onClick={resumeThen('reset')}>
                  {t.putBack}
                </button>
              </div>
            </div>
          </div>
        </div>

        <footer className="sheet-foot">
          <button className="btn btn-quiet" data-action="quit" onClick={() => void game.quit().then(() => location.replace(landingUrl()))}>
            {t.quit}
          </button>
          <button ref={resumeRef} className="btn btn-primary" data-action="resume" onClick={resume}>
            {t.resume}
          </button>
        </footer>
      </div>
    </div>
  );
}
