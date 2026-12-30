import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * Synchronised room state. Fast-changing transforms are not here: they travel
 * in snapshot messages so remote autos can be interpolated against a server timestamp.
 */
export const Player = schema(
  {
    nid: t.uint8(),
    name: t.string(),
    auto: t.string().default('classic'),
    connected: t.boolean().default(true),

    coins: t.uint32().default(0),
    xp: t.uint32().default(0),
    rides: t.uint16().default(0),
    starsTotal: t.uint16().default(0),

    // Current ride. All of it is written by the server only.
    mActive: t.boolean().default(false),
    mPersonality: t.string().default(''),
    mDestX: t.float32().default(0),
    mDestZ: t.float32().default(0),
    mDestLabel: t.string().default(''),
    mFare: t.uint16().default(0),
    mSatisfaction: t.uint8().default(0),
    mMeter: t.uint8().default(0),
    mTimeLeft: t.int16().default(0),
    /** Bhukkad Bhai: snacks eaten. Confused Chacha: destination changes so far. Otherwise 0. */
    mCount: t.uint8().default(0),

    // Convoy: whether this auto is inside the group right now, and what the convoy has paid it.
    cIn: t.boolean().default(false),
    cCoins: t.uint16().default(0),
  },
  'Player',
);
export type Player = SchemaType<typeof Player>;

export const Waiting = schema(
  {
    id: t.string(),
    personality: t.string(),
    x: t.float32(),
    z: t.float32(),
    face: t.uint8(),
    label: t.string(),
  },
  'Waiting',
);
export type Waiting = SchemaType<typeof Waiting>;

export const MastiState = schema(
  {
    code: t.string().default(''),
    district: t.string().default('Purana Bazaar'),
    isPrivate: t.boolean().default(false),
    /** nid of the player who may start a convoy and, in a private room, remove players. */
    hostNid: t.uint8().default(0),

    /** '' (free drive), 'countdown' or 'on'. */
    convoy: t.string().default(''),
    cCount: t.uint8().default(0),
    cMetres: t.uint32().default(0),
    /** Bit n is set once photo spot n has been taken in this convoy. */
    cPhotos: t.uint8().default(0),
    cGroup: t.uint8().default(0),
    players: t.map(Player),
    waiting: t.map(Waiting),
  },
  'MastiState',
);
export type MastiState = SchemaType<typeof MastiState>;
