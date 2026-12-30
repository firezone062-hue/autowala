import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineRoom, defineServer, matchMaker } from 'colyseus';
import { NET, ROOM_NAME, isInviteCode, normalizeInviteCode, type RoomInfo } from '@autowala/shared';
import { MastiRoom } from './rooms/MastiRoom.ts';

const port = Number(process.env.PORT ?? NET.defaultPort);
const here = dirname(fileURLToPath(import.meta.url));
const clientDist = resolve(here, '../../client/dist');

// Invite codes are short, so looking them up is rate-limited per address to make guessing slow.
const LOOKUPS_PER_MINUTE = 40;
const lookups = new Map<string, { count: number; windowStart: number }>();
function lookupAllowed(ip: string): boolean {
  const now = Date.now();
  if (lookups.size > 5000) for (const [k, v] of lookups) if (now - v.windowStart > 60_000) lookups.delete(k);
  const entry = lookups.get(ip);
  if (!entry || now - entry.windowStart > 60_000) {
    lookups.set(ip, { count: 1, windowStart: now });
    return true;
  }
  return ++entry.count <= LOOKUPS_PER_MINUTE;
}

const server = defineServer({
  rooms: { [ROOM_NAME]: defineRoom(MastiRoom) },
  greet: false,
  express: async (app) => {
    // Behind a reverse proxy every request seems to come from the proxy. TRUST_PROXY=1 makes
    // the lookup limit below count the visitor's own address (from X-Forwarded-For) instead.
    if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
    app.get('/health', (_req, res) => {
      res.json({ ok: true, game: 'auto-wala' });
    });
    // Lets the landing screen say "room not found" or "room full" before the game is loaded.
    app.get('/api/rooms/:code', async (req, res) => {
      res.set('Access-Control-Allow-Origin', '*');
      res.set('Cache-Control', 'no-store');
      if (!lookupAllowed(req.ip ?? '')) {
        res.status(429).json({ error: 'too many lookups' });
        return;
      }
      const code = normalizeInviteCode(String(req.params.code ?? ''));
      const room = isInviteCode(code) ? (await matchMaker.query({ roomId: code, name: ROOM_NAME }))[0] : undefined;
      const info: RoomInfo = room
        ? { exists: true, players: room.clients, max: room.maxClients, private: !!room.private, full: room.clients >= room.maxClients }
        : { exists: false, players: 0, max: NET.maxPlayers, private: false, full: false };
      res.json(info);
    });
    // After `npm run build`, the same process also serves the game itself.
    if (existsSync(clientDist)) {
      const express = (await import('express')).default;
      app.use(
        express.static(clientDist, {
          maxAge: '1h',
          // The page itself is always asked for again, so a new build reaches every player at once.
          // Its scripts and styles have a new name in every build and can be kept.
          setHeaders: (res, file) => {
            if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
          },
        }),
      );
    }
  },
});

await server.listen(port);
console.log(`[auto-wala] server listening on http://localhost:${port}`);
