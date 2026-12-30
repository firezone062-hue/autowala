import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from './audio/AudioEngine.ts';
import { preloadIgnition } from './audio/ignition.ts';
import type { Game } from './game/Game.ts';
import { tr, useT } from './i18n/index.ts';
import { landingUrl, showRoomInUrl, type RoomTarget } from './net/room.ts';
import { AUDIO_BUSES, useGame } from './store.ts';
import { Hud } from './ui/Hud.tsx';
import { Landing } from './ui/Landing.tsx';
import { PauseMenu } from './ui/PauseMenu.tsx';
import { RoomSheet } from './ui/RoomSheet.tsx';
import { TouchControls } from './ui/TouchControls.tsx';
import { holdUpright } from './ui/upright.ts';

// The 3D engine and physics are a few megabytes. They download in the background while the
// player reads the landing screen, so the page itself appears at once.
const loadEngine = () => {
  const p = import('./game/Game.ts');
  p.catch(() => undefined);
  return p;
};
let engine = loadEngine();
// So is the start-up sound: it has to be there the moment the start button is pressed.
void preloadIgnition();

function friendlyError(err: unknown): string {
  // A refused join carries its reason; it is matched by name so this file need not load the network code.
  const t = tr().error;
  const join = err as { name?: string; reason?: string; roomCode?: string };
  if (join?.name === 'JoinError') {
    const code = join.roomCode ?? '';
    if (join.reason === 'full') return t.roomFull(code);
    if (join.reason === 'removed') return t.removed(code);
    return t.roomGone(code);
  }
  const text = err instanceof Error ? err.message : String(err);
  if (/WebGL|WebGPU|context|adapter/i.test(text)) return t.graphics(text);
  if (/fetch|network|connect|socket|ECONN|welcome|seat|timed? ?out/i.test(text)) return t.server(text);
  return text;
}

export function App() {
  const phase = useGame((s) => s.phase);
  const paused = useGame((s) => s.paused);
  const roomOpen = useGame((s) => s.roomOpen);
  const net = useGame((s) => s.net);
  const loadingText = useGame((s) => s.loadingText);
  const error = useGame((s) => s.error);
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  // A failed start can leave the canvas bound to a dead graphics context, so every attempt gets a new one.
  const [attempt, setAttempt] = useState(0);

  const begin = useCallback(async (name: string, target: RoomTarget) => {
    const canvas = canvasRef.current;
    if (!canvas || gameRef.current) return;
    const { set } = useGame.getState();
    set({ phase: 'loading', loadingText: tr().loading.key, error: '', name });
    try {
      localStorage.setItem('aw.name', name);
    } catch {
      /* private mode */
    }
    // Sound has to be unlocked inside the click itself, before anything is awaited.
    const audio = new AudioEngine();
    audio.start();
    // The same goes for full screen: on a phone the game opens full screen and stays upright.
    void holdUpright();
    // The saved volumes apply to the start-up sound too, so they are set before the game exists.
    const saved = useGame.getState();
    audio.setVolume(saved.volume);
    for (const bus of AUDIO_BUSES) audio.setBusVolume(bus, saved.volumes[bus]);
    audio.ignition();
    // The optional local pack of reaction clips. Nearly always there is none, and nothing changes.
    void audio.loadMemes(`${import.meta.env.BASE_URL}memes/`).then((n) => useGame.getState().set({ memePack: n > 0 }));
    try {
      const { Game } = await engine;
      const game = await Game.create(canvas, name, target, audio, (text) => useGame.getState().set({ loadingText: text }));
      gameRef.current = game;
      game.start();
      audio.handOver();
      const { code, isPrivate, toast } = useGame.getState();
      // A private room stays in the address bar, so a reload or a dropped connection offers it again.
      showRoomInUrl(isPrivate || target.kind === 'create' ? code : null);
      // A new private room opens on its invite code: sharing it is the first thing to do.
      set({ phase: 'playing', net: 'online', paused: false, roomOpen: target.kind === 'create' });
      if (target.kind === 'join') toast({ kind: 'info', title: tr().net.joinedTitle(code), lines: [tr().net.joinedLine] }, 4500);
    } catch (err) {
      // A refused join (room gone, full, removed) is an ordinary answer, not a fault worth logging.
      if ((err as { name?: string })?.name !== 'JoinError') console.error(err);
      audio.dispose();
      engine = loadEngine(); // if the download itself failed, the next attempt fetches it again
      set({ phase: 'error', error: friendlyError(err) });
      setAttempt((n) => n + 1);
    }
  }, []);

  useEffect(
    () => () => {
      gameRef.current?.dispose();
      gameRef.current = null;
    },
    [],
  );

  // Settings changed from the pause menu reach the running game here.
  useEffect(
    () =>
      useGame.subscribe((s, prev) => {
        const game = gameRef.current;
        if (!game) return;
        if (s.quality !== prev.quality) game.applyQuality();
        if (s.volume !== prev.volume) game.setVolume(s.volume);
        if (s.volumes !== prev.volumes) for (const bus of AUDIO_BUSES) if (s.volumes[bus] !== prev.volumes[bus]) game.setBusVolume(bus, s.volumes[bus]);
      }),
    [],
  );

  const playing = phase === 'playing';
  return (
    <div className="app">
      <canvas key={attempt} ref={canvasRef} className={playing ? 'stage' : 'stage stage-idle'} />
      {playing && gameRef.current && (
        <>
          <Hud game={gameRef.current} />
          <TouchControls game={gameRef.current} />
          {paused && <PauseMenu game={gameRef.current} />}
          {roomOpen && !paused && net !== 'removed' && <RoomSheet game={gameRef.current} />}
          {net === 'reconnecting' && (
            <div className="net-banner" role="status">
              {t.net.reconnecting}
            </div>
          )}
          {net === 'removed' && (
            <div className="scrim">
              <div className="sheet sheet-narrow" role="alertdialog" aria-labelledby="removed-title">
                <h2 id="removed-title">{t.net.removedTitle}</h2>
                <p>{t.net.removedText}</p>
                <button className="btn btn-primary" onClick={() => location.replace(landingUrl())}>
                  {t.net.ok}
                </button>
              </div>
            </div>
          )}
          {net === 'offline' && (
            <div className="scrim">
              <div className="sheet sheet-narrow" role="alertdialog" aria-labelledby="lost-title">
                <h2 id="lost-title">{t.net.lostTitle}</h2>
                <p>{t.net.lostText}</p>
                <button className="btn btn-primary" onClick={() => location.reload()}>
                  {t.net.restart}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {!playing && <Landing phase={phase} loadingText={loadingText} error={error} onStart={begin} />}
    </div>
  );
}
