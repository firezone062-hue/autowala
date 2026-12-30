import type { DropNote, NoticeMsg, PersonalityId } from '@autowala/shared';
import type { AudioBus } from '../audio/AudioEngine.ts';
import type { Quality } from '../store.ts';

type Denied = Extract<NoticeMsg, { e: 'denied' }>['why'];

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * Every piece of interface text, in English. This object is also the shape the other languages
 * must fill in: `Strings` is its type, so a missing or misnamed entry elsewhere fails the typecheck.
 */
export const en = {
  /** Place names stay as they are painted on the bazaar's signboards. */
  place: (label: string): string => label,

  quality: {
    low: { label: 'Low', note: 'Shadows off, shorter view' },
    medium: { label: 'Medium', note: 'Soft shadows' },
    high: { label: 'High', note: 'Full shadows' },
    ultra: { label: 'Ultra', note: 'Sharpest shadows, longest view' },
  } satisfies Record<Quality, { label: string; note: string }> as Record<Quality, { label: string; note: string }>,

  passengers: {
    jaldi: { name: 'Jaldi Wale Bhaiya', title: 'Always late', meter: 'Time', hint: 'Get there before the time runs out!', tip: 'Arrive before the clock runs out.' },
    neend: { name: 'Neend Kumar', title: 'Up all night', meter: 'Sleep', hint: 'Drive gently. No horn, no jolts!', tip: 'A jolt or the horn wakes him up.' },
    pinky: { name: 'Full Speed Pinky', title: 'Crazy about speed', meter: 'Fun', hint: 'Drive fast, but do not crash!', tip: 'Drive fast, give her a thrill.' },
    molbhav: { name: 'Mol-Bhav Master', title: 'Bargains over everything', meter: 'Offer', hint: 'Drive smoothly and he pays the full meter. Every jolt lowers his offer!', tip: 'Drive smoothly for the full fare.' },
    chacha: { name: 'Confused Chacha', title: 'Forgot the address', meter: 'Patience', hint: 'The destination may change. Calmly turn onto the new route.', tip: 'The destination will change. Stay calm and turn.' },
    bhukkad: { name: 'Bhukkad Bhai', title: 'Always hungry', meter: 'Hunger', hint: 'Stop at a chai, samosa or fruit stall on the way!', tip: 'Stop at a food stall on the way.' },
  } satisfies Record<PersonalityId, unknown> as Record<PersonalityId, { name: string; title: string; meter: string; hint: string; tip: string }>,

  /** The one-line verdict on a finished ride. */
  note: (n: DropNote): string => {
    switch (n.id) {
      case 'early':
        return 'Arrived ahead of time!';
      case 'onTime':
        return 'Right on time!';
      case 'late':
        return `${n.seconds} ${n.seconds === 1 ? 'second' : 'seconds'} late.`;
      case 'sleptThrough':
        return 'He never woke up once!';
      case 'woke':
        return `Woken up ${times(n.times)}.`;
      case 'thrill':
        return 'A full-on thrill ride!';
      case 'okFun':
        return 'A fairly fun ride.';
      case 'dull':
        return 'The ride was a bit boring.';
      case 'fullMeter':
        return 'Paid the full meter!';
      case 'haggled':
        return `The meter said ₹${n.meter}; he settled at ₹${n.paid}.`;
      case 'lostPatience':
        return 'Chacha ran out of patience.';
      case 'rerouted':
        return `Destination changed ${times(n.times)}. You stayed calm!`;
      case 'noReroute':
        return 'The destination did not change this time!';
      case 'noSnack':
        return 'No snack on the way.';
      case 'oneSnack':
        return 'Got one snack!';
      case 'twoSnacks':
        return 'Two snacks! You won his heart.';
    }
  },

  landing: {
    kicker: 'Masti Nagar · Purana Bazaar',
    tag: 'Meter Down, Masti On!',
    language: 'Language',
    invited: (code: string) => `You have been invited to room ${code}.`,
    name: 'Driver name',
    whereLegend: 'Where do you want to drive?',
    where: {
      public: { label: 'Open bazaar', note: 'With whoever is online', go: "Let's go!" },
      create: { label: 'Your own room', note: 'Private. Friends join with a code', go: 'Create room' },
      join: { label: "A friend's room", note: 'Enter an invite code', go: 'Join room' },
    },
    codeLabel: 'Room code',
    codeShort: (letters: number) => `A ${letters}-letter code. Your friend sees it by pressing “Room” in their game.`,
    codeChecking: 'Looking for the room…',
    codeUnknown: 'Could not check whether the room exists. You can still try to join.',
    codeMissing: 'No room has this code. Check the code again.',
    codeFull: (players: number, max: number) => `This room is full (${players}/${max}).`,
    codeFound: (players: number, max: number) => `Room found · ${players}/${max} drivers inside`,
    createNote: (max: number) => `You will get a code. Only people with the code can join — up to ${max} drivers.`,
    wait: 'Wait…',
    retry: 'Try again',
    graphics: 'Graphics',
    howTo: 'How to play',
    jobTitle: 'The job',
    job: 'Stop your auto beside a passenger waving on the footpath. Take them to the glowing destination. A happy passenger means a sure tip.',
    keys: { drive: 'drive', handbrake: 'handbrake', horn: 'horn', camera: 'camera', reset: 'back on the road' },
    passengersTitle: "Today's passengers",
    foot: (max: number) => `Up to ${max} drivers in a room. The server decides earnings and fares.`,
  },

  loading: {
    key: 'Turning the key…',
    engine: 'Warming up the engine…',
    city: 'Setting up Purana Bazaar…',
    server: 'Connecting to the server…',
    meter: 'Meter down…',
  },

  error: {
    roomFull: (code: string) => `Room ${code} is full. Ask your friend to create another room.`,
    removed: (code: string) => `The host removed you from room ${code}, so you cannot go back in.`,
    roomGone: (code: string) => `Room ${code} is no longer there. Maybe everyone left. Check the code or create a new room.`,
    graphics: (detail: string) => `3D graphics could not start in this browser. (${detail})`,
    server: (detail: string) => `Could not reach the game server. Is the server running? (${detail})`,
  },

  net: {
    reconnecting: 'Connection dropped… reconnecting',
    removedTitle: 'Removed from the room',
    removedText: 'The host removed you from this private room. You can drive in the open bazaar or create your own room.',
    ok: 'OK',
    lostTitle: 'Connection lost',
    lostText: 'The connection to the server broke and could not be restored. In this prototype earnings last for one session only, so you will have to start a new trip.',
    restart: 'Start again',
    joinedTitle: (code: string) => `You are in room ${code}`,
    joinedLine: "Your friends' autos are the blue dots on the map.",
  },

  hud: {
    stars: (n: number) => `${n} of 5 stars`,
    convoy: 'Convoy',
    convoySoon: 'Convoy is forming',
    convoySoonLine: 'Get close to each other. The countdown is running.',
    nobodyElse: 'No other auto is on the map',
    apart: (metres: number) => `Away from the group · nearest auto ${metres} m`,
    together: (autos: number) => `${autos} autos together`,
    apartTitle: 'Away from the group',
    keepTogether: 'Keep driving together like this.',
    nextBonus: 'Next bonus',
    bonusPaused: 'paused',
    convoyEarned: (coins: number) => `₹${coins} convoy earnings`,
    photos: (done: number, all: number) => `Photo ${done}/${all}`,
    countdown: (seconds: number) => `Convoy in ${seconds} seconds`,
    destChanged: (n: number) => `Destination changed ${times(n)}`,
    snacks: (done: number, max: number) => `Snack ${done}/${max}`,
    passenger: 'Passenger',
    empty: 'The auto is empty',
    waiting: (n: number) => `${n} ${n === 1 ? 'passenger is' : 'passengers are'} waiting. Look for the coloured dots on the map.`,
    comingSoon: 'A passenger will turn up soon…',
    destination: 'Destination',
    happiness: 'Happiness',
    meter: 'Meter',
    speed: 'Speed',
    reverse: 'Reverse',
    meterDown: 'Meter down',
    meterUp: 'Meter up',
    fare: 'fare',
    vacant: 'empty',
    lamp: 'Light',
    lampTitle: 'Headlight (L)',
    earnings: 'Earnings',
    purse: (rides: number, rating: string) => `${rides} ${rides === 1 ? 'ride' : 'rides'} · ${rating}★`,
    noRides: 'No rides yet',
    room: 'Room',
    roomAria: (code: string) => `Room ${code}: invite friends, convoy (T)`,
    sound: 'Sound',
    soundOff: 'Sound off',
    mute: 'Turn the sound off',
    unmute: 'Turn the sound on',
    pause: 'Pause',
    pauseAria: 'Pause',
    roster: 'Drivers in this room',
    map: 'Map',
    host: 'host',
    far: 'far',
  },

  game: {
    pickupTitle: (name: string) => `${name} is on board!`,
    dest: (label: string) => `Destination: ${label}`,
    fare: (fare: number) => `Fare: ₹${fare}`,
    dropGreat: 'Well done, Auto Wala!',
    dropOk: 'Passenger delivered',
    dropBad: 'The passenger is upset…',
    fareTip: (fare: number, tip: number) => `Fare ₹${fare}  +  Tip ₹${tip}`,
    wokeTitle: 'He woke up!',
    wokeLine: 'Drive gently, and no horn.',
    rerouteTitle: 'Destination changed!',
    newDest: (label: string) => `New destination: ${label}`,
    newFare: (fare: number) => `New fare: ₹${fare}`,
    snack: { chai: 'Got a chai!', samosa: 'Got a samosa!', fruit: 'Got fresh fruit!', other: 'Got a snack!' },
    snackFull: 'Tummy full. Straight to the destination now!',
    snackMore: 'Less hungry now. Stop if you see another food stall.',
    resetTitle: 'Back on the road',
    resetLine: 'The server put your auto back on the road.',
    convoySoon: 'Convoy is forming',
    calledBy: (name: string) => `${name} has called everyone.`,
    calledByHost: 'The host has called everyone.',
    convoyOn: 'Convoy on!',
    convoyStay: (metres: number) => `Stay within ${metres} m of each other.`,
    convoyEvery: (metres: number) => `A bonus for everyone every ${metres} m.`,
    photoTitle: 'Group photo!',
    photoAll: (coins: number) => `+₹${coins} for everyone`,
    photoMissedTitle: 'Photo taken',
    photoMissed: (label: string) => `The group took a photo at ${label}. You were not with them.`,
    convoyOver: 'Convoy over',
    convoyTotal: (coins: number) => `Convoy earnings: ₹${coins}`,
    convoySummary: (metres: number, done: number, all: number) => `${metres} m together · ${done}/${all} photos`,
    convoyAlone: 'Everyone else left, so the convoy stopped.',
    convoyBack: 'Passengers are back on the footpaths.',
    joined: (name: string) => `${name} joined`,
    joinedLine: 'One more auto in the bazaar.',
    left: (name: string) => `${name} left`,
    removed: (name: string) => `${name} was removed`,
    removedLine: 'The host removed them from the room.',
    youHost: 'You are the host now',
    youHostLine: 'You can start a convoy now.',
    newHost: (name: string) => `${name} is the host now`,
    deniedTitle: 'That did not work',
    denied: {
      'not-host': 'Only the host can do this.',
      'not-private': 'Nobody can be removed from an open room.',
      'need-two': 'A convoy needs at least two autos.',
      'bad-target': 'That driver is no longer in the room.',
    } satisfies Record<Denied, string> as Record<Denied, string>,
    hint: {
      dropStopped: 'The passenger is getting off…',
      dropHere: 'You have arrived! Stop the auto.',
      snackStopped: 'Bhukkad Bhai is getting a snack…',
      snackHere: 'A food stall! Stop here.',
      photoWait: 'Photo spot! Waiting for the whole group to stop…',
      photoHere: 'Photo spot! Stop right here.',
      pickupStopped: 'The passenger is getting in…',
      pickupHere: 'Stop next to the passenger!',
      pickupNear: 'A passenger is nearby. Slow down and stop beside them.',
    },
    photoSign: (label: string) => `Photo: ${label}`,
    reconnecting: (name: string) => `${name} (reconnecting…)`,
  },

  pause: {
    title: 'Chai break',
    sub: 'The bazaar carries on — this is an online room, so the traffic does not stop.',
    graphics: 'Graphics',
    graphicsAria: 'Graphics quality',
    renderScale: 'render scale',
    inRoom: 'In this room',
    you: 'you',
    host: 'host',
    reconnecting: 'reconnecting',
    sound: 'Sound',
    master: 'Master volume',
    unmute: 'Turn on',
    mute: 'Turn off',
    busesAria: 'Volume of each kind of sound',
    buses: { vehicle: 'Vehicle', effects: 'Bumps and coins', ambience: 'Bazaar ambience', voice: 'Passenger voices', meme: 'Meme sounds' } satisfies Record<AudioBus, string> as Record<AudioBus, string>,
    controls: 'Controls',
    keys: {
      gas: 'Accelerate',
      brake: 'Brake, then reverse',
      steer: 'Steer',
      handbrake: 'Handbrake',
      horn: 'Horn',
      light: 'Headlight',
      camera: 'Change camera',
      lookBack: 'Look behind',
      reset: 'Back on the road',
      room: 'Room: invite friends, convoy',
      mute: 'Sound off / on',
      pause: 'Pause',
    },
    auto: 'Auto',
    camera: (mode: string) => `Camera: ${mode}`,
    cameraModes: { chase: 'Behind', close: 'Close', driver: "Driver's seat" } as Record<string, string>,
    putBack: 'Put me back on the road',
    quit: 'Quit game',
    resume: 'Back to driving',
  },

  room: {
    private: 'Private room',
    open: 'Open room',
    inviteCode: 'invite code',
    codeAria: (spaced: string) => `Invite code ${spaced}`,
    privateText: (max: number) => `Send this code to your friends. Nobody gets in without it. Up to ${max} drivers.`,
    openText: 'Friends can join this same room with this code. It is an open room, so drivers you do not know can join too.',
    copy: 'Copy invite link',
    copied: 'Link copied!',
    manual: 'Could not copy. Copy this link yourself:',
    drivers: (n: number, max: number) => `Drivers (${n}/${max})`,
    you: 'you',
    host: 'host',
    reconnecting: 'reconnecting',
    removeAria: (name: string) => `Remove ${name} from the room`,
    remove: 'Remove',
    confirmRemove: 'Really remove?',
    alone: 'You are alone for now. Send the link and your friends will show up here.',
    convoy: 'Convoy',
    drivenTogether: 'Driven together',
    inGroup: 'In the group',
    autos: (n: number, all: number) => `${n}/${all} autos`,
    groupPhoto: 'Group photo',
    yourEarnings: 'Your convoy earnings',
    end: 'End convoy',
    hostEnds: (host: string) => (host ? `The host ends the convoy: ${host}.` : 'The host ends the convoy.'),
    pitch: (p: { link: number; every: number; two: number; eight: number; spots: number; photo: number }) =>
      `Drive together, earn together. Stay within ${p.link} m and everyone gets a bonus every ${p.every} m (two autos: ₹${p.two}, eight autos: ₹${p.eight}). The map has ${p.spots} photo spots: when the whole group stops at one, everyone gets ₹${p.photo}.`,
    noRides: 'There are no passengers during a convoy.',
    start: 'Start convoy',
    needTwo: 'You need at least two autos. Invite a friend first.',
    hostStarts: (host: string) => (host ? `The host starts the convoy: ${host}.` : 'The host starts the convoy.'),
    back: 'Back to driving',
  },

  touch: {
    camera: 'Camera',
    light: 'Light',
    reset: 'Reset',
    left: 'Steer left',
    right: 'Steer right',
    horn: 'Horn',
    handbrakeAria: 'Handbrake',
    handbrake: 'Hand',
    brakeAria: 'Brake and reverse',
    brake: 'Brake',
    gasAria: 'Accelerate',
    gas: 'Gas',
  },
};

export type Strings = typeof en;
