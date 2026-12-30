import { CONVOY, PERSONALITIES, PHOTO_SPOTS, RULES } from '@autowala/shared';
import type { Game } from '../game/Game.ts';
import { useT, type Strings } from '../i18n/index.ts';
import { useGame, type MissionView } from '../store.ts';
import { Minimap } from './Minimap.tsx';

function Stars({ n }: { n: number }) {
  const t = useT().hud;
  return (
    <span className="stars" aria-label={t.stars(n)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= n ? 'star star-on' : 'star'}>
          ★
        </span>
      ))}
    </span>
  );
}

type Tone = 'good' | 'warn' | 'bad';

function Bar({ label, value, tone, text }: { label: string; value: number; tone: Tone; text?: string }) {
  return (
    <div className="bar">
      <div className="bar-head">
        <span>{label}</span>
        <span>{text ?? `${Math.round(value)}%`}</span>
      </div>
      <div className="bar-track">
        <div className={`bar-fill bar-${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

const tone = (v: number): Tone => (v >= 60 ? 'good' : v >= 35 ? 'warn' : 'bad');

function ConvoyCard() {
  const convoy = useGame((s) => s.convoy);
  const t = useT().hud;
  if (!convoy) return null;
  if (convoy.phase === 'countdown') {
    return (
      <section className="card" aria-label={t.convoy}>
        <p className="card-kicker">{t.convoySoon}</p>
        <p className="card-line">{t.convoySoonLine}</p>
      </section>
    );
  }
  const into = convoy.metres % CONVOY.bonusEvery;
  const photos = PHOTO_SPOTS.filter((s) => (convoy.photos & (1 << s.id)) !== 0).length;
  const apart = convoy.gap < 0 ? t.nobodyElse : t.apart(convoy.gap);
  return (
    <section className={convoy.together ? 'card card-convoy' : 'card card-convoy card-apart'} aria-label={t.convoy}>
      <p className="card-kicker">{t.convoy}</p>
      <p className="card-name" role="status">
        {convoy.together ? t.together(convoy.groupSize) : t.apartTitle}
      </p>
      <p className="card-line">{convoy.together ? t.keepTogether : apart}</p>
      <Bar label={t.nextBonus} value={convoy.together ? into : 0} tone={convoy.together ? 'good' : 'bad'} text={convoy.together ? `${CONVOY.bonusEvery - into} m` : t.bonusPaused} />
      <p className="card-foot">
        <span>{t.convoyEarned(convoy.coins)}</span>
        <span>{t.photos(photos, PHOTO_SPOTS.length)}</span>
      </p>
    </section>
  );
}

function Countdown() {
  const convoy = useGame((s) => s.convoy);
  const t = useT().hud;
  if (convoy?.phase !== 'countdown' || convoy.count <= 0) return null;
  return (
    <div className="countdown" key={convoy.count} role="status" aria-label={t.countdown(convoy.count)}>
      {convoy.count}
    </div>
  );
}

function PhotoFlash() {
  const at = useGame((s) => s.photoFlash);
  if (!at) return null;
  return <div className="flash" key={at} aria-hidden="true" />;
}

/**
 * How the second bar reads for each passenger. The number always comes from the server;
 * only its meaning differs: a countdown, an offer in rupees, patience, or hunger (where high is bad).
 */
function meterView(m: MissionView, t: Strings['hud']): { tone: Tone; text?: string; note?: string } {
  switch (m.personality) {
    case 'jaldi': {
      const secs = Math.max(0, m.timeLeft);
      return { tone: tone(m.meter), text: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` };
    }
    case 'molbhav': {
      // He pays this share of the meter fare. Anything under 70% is a poor deal for the driver.
      const offer = Math.round((m.fare * m.meter) / 100);
      return { tone: m.meter >= 90 ? 'good' : m.meter >= 70 ? 'warn' : 'bad', text: `₹${offer} / ₹${m.fare}` };
    }
    case 'chacha':
      return { tone: tone(m.meter), note: m.count > 0 ? t.destChanged(m.count) : undefined };
    case 'bhukkad':
      // Hunger: a full bar is the bad end, so the colours are flipped.
      return { tone: tone(100 - m.meter), note: t.snacks(m.count, RULES.maxSnacks) };
    default:
      return { tone: tone(m.meter) };
  }
}

function PassengerCard() {
  const mission = useGame((s) => s.mission);
  const waitingCount = useGame((s) => s.waitingCount);
  const convoy = useGame((s) => s.convoy);
  const all = useT();
  const t = all.hud;
  // During a convoy the passenger stand is closed, so an empty auto has nothing to say here.
  if (!mission && convoy) return null;
  if (!mission) {
    return (
      <section className="card card-empty" aria-label={t.passenger}>
        <p className="card-kicker">{t.empty}</p>
        <p className="card-line">{waitingCount > 0 ? t.waiting(waitingCount) : t.comingSoon}</p>
      </section>
    );
  }
  const p = all.passengers[mission.personality];
  const meter = meterView(mission, t);
  return (
    <section className="card" aria-label={t.passenger}>
      <div className="card-top">
        <span className="dot dot-lg" style={{ background: PERSONALITIES[mission.personality].color }} />
        <div>
          <p className="card-name">{p.name}</p>
          <p className="card-kicker">{p.title}</p>
        </div>
      </div>
      <p className="card-dest">
        <span>{t.destination}</span>
        {all.place(mission.destLabel)}
      </p>
      <Bar label={t.happiness} value={mission.satisfaction} tone={tone(mission.satisfaction)} />
      <Bar label={p.meter} value={mission.meter} tone={meter.tone} text={meter.text} />
      {meter.note && <p className="card-note">{meter.note}</p>}
    </section>
  );
}

function Bubble() {
  const bubble = useGame((s) => s.bubble);
  const names = useT().passengers;
  if (!bubble) return null;
  return (
    <div className={`bubble bubble-${bubble.mood}`} key={bubble.until} role="status">
      <span className="bubble-who" style={{ color: PERSONALITIES[bubble.personality].color }}>
        {names[bubble.personality].name}
      </span>
      {bubble.text}
    </div>
  );
}

function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <p className="toast-title">{t.title}</p>
          {t.stars !== undefined && <Stars n={t.stars} />}
          {t.lines.map((line, i) => (
            <p key={i} className="toast-line">
              {line}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

function Hint() {
  const hint = useGame((s) => s.hint);
  const hold = useGame((s) => s.hold);
  if (!hint) return null;
  return (
    <div className="hint" role="status">
      <span>{hint}</span>
      {hold > 0 && (
        <span className="hint-track">
          <span className="hint-fill" style={{ width: `${Math.round(hold * 100)}%` }} />
        </span>
      )}
    </div>
  );
}

function Meter() {
  const speed = useGame((s) => Math.round(s.speedKmh));
  const reversing = useGame((s) => s.reversing);
  const lights = useGame((s) => s.lights);
  const mission = useGame((s) => s.mission);
  const t = useT().hud;
  return (
    <section className="meter" aria-label={t.meter}>
      <div className="meter-cell">
        <span className="meter-label">{reversing ? t.reverse : t.speed}</span>
        <span className="meter-num">{String(speed).padStart(2, '0')}</span>
        <span className="meter-unit">km/h</span>
      </div>
      <div className="meter-cell meter-fare">
        <span className="meter-label">{mission ? t.meterDown : t.meterUp}</span>
        <span className={mission ? 'meter-num meter-num-on' : 'meter-num meter-num-off'}>{mission ? `₹${mission.fare}` : '₹--'}</span>
        <span className="meter-unit">{mission ? t.fare : t.vacant}</span>
      </div>
      <span className={lights ? 'lamp lamp-on' : 'lamp'} title={t.lampTitle}>
        {t.lamp}
      </span>
    </section>
  );
}

export function Hud({ game }: { game: Game }) {
  const coins = useGame((s) => s.coins);
  const rides = useGame((s) => s.rides);
  const rating = useGame((s) => s.rating);
  const street = useGame((s) => s.street);
  const district = useGame((s) => s.district);
  const players = useGame((s) => s.players);
  const muted = useGame((s) => s.muted);
  const code = useGame((s) => s.code);
  const inConvoy = useGame((s) => s.convoy?.phase === 'on');
  const set = useGame((s) => s.set);
  const all = useT();
  const t = all.hud;

  return (
    <div className="hud">
      <div className="hud-tl">
        <section className="purse" aria-label={t.earnings}>
          <p className="purse-coins">₹{coins}</p>
          <p className="purse-sub">{rides > 0 ? t.purse(rides, rating.toFixed(1)) : t.noRides}</p>
        </section>
        <PassengerCard />
        <ConvoyCard />
      </div>

      <div className="hud-tc">
        <p className="street">
          {all.place(street || district)}
          {street && <span>{all.place(district)}</span>}
        </p>
        <Hint />
        <Toasts />
      </div>

      <div className="hud-tr">
        <div className="hud-buttons">
          <button className="icon-btn icon-btn-room" onClick={() => set({ roomOpen: true })} aria-label={t.roomAria(code)}>
            {t.room} <span>{code}</span>
          </button>
          <button className="icon-btn icon-btn-mute" onClick={() => game.input.fire('mute')} aria-label={muted ? t.unmute : t.mute} aria-pressed={muted}>
            {muted ? t.soundOff : t.sound}
          </button>
          <button className="icon-btn icon-btn-pause" onClick={() => set({ paused: true })} aria-label={t.pauseAria}>
            {t.pause}
          </button>
        </div>
        <Minimap game={game} />
        {players.length > 1 && (
          <ul className="roster" aria-label={t.roster}>
            {players.map((p) => (
              <li key={p.nid} className={p.me ? 'roster-me' : undefined}>
                <span>
                  {p.name}
                  {p.host ? ` · ${t.host}` : ''}
                  {p.connected ? '' : ' …'}
                  {inConvoy && p.connected && !p.together ? ` · ${t.far}` : ''}
                </span>
                <span>₹{p.coins}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Countdown />
      <PhotoFlash />

      <div className="hud-bc">
        <Bubble />
        <Meter />
      </div>
    </div>
  );
}
