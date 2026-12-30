import { PERSONALITIES, PERSONALITY_IDS, type PersonalityId } from '@autowala/shared';
import type { Strings } from './en.ts';

/** Hinglish: Hindi in Roman letters, the language the game was first written in. */
export const hinglish: Strings = {
  place: (label) => label,

  quality: {
    low: { label: 'Halka', note: 'Parchhai band, kam door tak' },
    medium: { label: 'Theek-thaak', note: 'Halki parchhai' },
    high: { label: 'Badhiya', note: 'Poori parchhai' },
    ultra: { label: 'Zabardast', note: 'Sabse tez parchhai, sabse door tak' },
  },

  // The passengers' Hinglish wording lives with their dialogue in the shared package.
  passengers: Object.fromEntries(
    PERSONALITY_IDS.map((id) => {
      const p = PERSONALITIES[id];
      return [id, { name: p.name, title: p.title, meter: p.meterLabel, hint: p.hint, tip: p.tip }];
    }),
  ) as Record<PersonalityId, { name: string; title: string; meter: string; hint: string; tip: string }>,

  note: (n) => {
    switch (n.id) {
      case 'early':
        return 'Time se pehle pahunchaya!';
      case 'onTime':
        return 'Bilkul time pe!';
      case 'late':
        return `${n.seconds} second late.`;
      case 'sleptThrough':
        return 'Ek baar bhi neend nahi tooti!';
      case 'woke':
        return `Neend ${n.times} baar tooti.`;
      case 'thrill':
        return 'Full masti ride!';
      case 'okFun':
        return 'Theek-thaak masti.';
      case 'dull':
        return 'Ride thodi boring thi.';
      case 'fullMeter':
        return 'Poora meter mila!';
      case 'haggled':
        return `Meter ₹${n.meter} tha, ₹${n.paid} mein maan gaye.`;
      case 'lostPatience':
        return 'Chacha ka sabr toot gaya.';
      case 'rerouted':
        return `Manzil ${n.times} baar badli. Aap shaant rahe!`;
      case 'noReroute':
        return 'Is baar manzil nahi badli!';
      case 'noSnack':
        return 'Raste mein kuch khilaya nahi.';
      case 'oneSnack':
        return 'Ek snack mil gaya!';
      case 'twoSnacks':
        return 'Do-do snack! Dil jeet liya.';
    }
  },

  landing: {
    kicker: 'Masti Nagar · Purana Bazaar',
    tag: 'Meter Down, Masti On!',
    language: 'Bhasha',
    invited: (code) => `Aapko room ${code} mein bulaya gaya hai.`,
    name: 'Driver ka naam',
    whereLegend: 'Kahan chalana hai?',
    where: {
      public: { label: 'Khula bazaar', note: 'Jo bhi online hai, unke saath', go: 'Chalo!' },
      create: { label: 'Apna room', note: 'Private. Dost code se aayenge', go: 'Room banao' },
      join: { label: 'Dost ka room', note: 'Invite code daalo', go: 'Room mein chalo' },
    },
    codeLabel: 'Room ka code',
    codeShort: (letters) => `${letters} akshar ka code. Dost ke game mein “Room” dabane par dikhta hai.`,
    codeChecking: 'Room dhoondh rahe hain…',
    codeUnknown: 'Abhi pooch nahi paaye ki room hai ya nahi. Phir bhi chal kar dekh sakte ho.',
    codeMissing: 'Is code ka koi room nahi hai. Code dobara dekho.',
    codeFull: (players, max) => `Yeh room bhar gaya hai (${players}/${max}).`,
    codeFound: (players, max) => `Room mil gaya · ${players}/${max} driver andar`,
    createNote: (max) => `Aapko ek code milega. Jiske paas code hai, wahi aa sakta hai — ${max} driver tak.`,
    wait: 'Ruko…',
    retry: 'Phir se chalo',
    graphics: 'Graphics',
    howTo: 'Kaise khelna hai',
    jobTitle: 'Kaam',
    job: 'Footpath par haath hilati sawari ke bagal mein auto roko. Chamakti manzil tak pahunchao. Sawari khush, toh tip pakki.',
    keys: { drive: 'chalao', handbrake: 'handbrake', horn: 'horn', camera: 'camera', reset: 'sadak par wapas' },
    passengersTitle: 'Aaj ki sawari',
    foot: (max) => `Har room mein ${max} driver tak. Kamai aur fare server tay karta hai.`,
  },

  loading: {
    key: 'Chabi ghuma rahe hain…',
    engine: 'Engine garam ho raha hai…',
    city: 'Purana Bazaar saj raha hai…',
    server: 'Server se jud rahe hain…',
    meter: 'Meter down…',
  },

  error: {
    roomFull: (code) => `Room ${code} bhar gaya hai. Dost se kaho ek aur room banaye.`,
    removed: (code) => `Host ne aapko room ${code} se hataya tha, isliye wapas nahi ja sakte.`,
    roomGone: (code) => `Room ${code} ab nahi hai. Shayad sab chale gaye. Code dobara dekho ya naya room banao.`,
    graphics: (detail) => `Is browser mein 3D graphics shuru nahi ho paaya. (${detail})`,
    server: (detail) => `Game server tak nahi pahunch paaye. Server chal raha hai? (${detail})`,
  },

  net: {
    reconnecting: 'Network gaya… wapas jud rahe hain',
    removedTitle: 'Room se hata diye gaye',
    removedText: 'Host ne aapko is private room se nikaal diya. Aap khule bazaar mein chala sakte hain ya apna room bana sakte hain.',
    ok: 'Theek hai',
    lostTitle: 'Connection toot gaya',
    lostText: 'Server se rishta toot gaya aur wapas nahi jud paaya. Is prototype mein kamai sirf ek session tak rehti hai, isliye naya safar shuru karna hoga.',
    restart: 'Dobara shuru karo',
    joinedTitle: (code) => `Room ${code} mein aa gaye`,
    joinedLine: 'Doston ke auto naksha par neele bindu hain.',
  },

  hud: {
    stars: (n) => `${n} mein se 5 sitare`,
    convoy: 'Convoy',
    convoySoon: 'Convoy banne wala hai',
    convoySoonLine: 'Ek doosre ke paas aa jao. Ginti chal rahi hai.',
    nobodyElse: 'Koi aur auto naksha par nahi hai',
    apart: (metres) => `Toli se door ho · sabse paas wala ${metres} m`,
    together: (autos) => `${autos} auto saath`,
    apartTitle: 'Toli se alag',
    keepTogether: 'Aise hi saath chalte raho.',
    nextBonus: 'Agla bonus',
    bonusPaused: 'ruka hai',
    convoyEarned: (coins) => `₹${coins} convoy kamai`,
    photos: (done, all) => `Photo ${done}/${all}`,
    countdown: (seconds) => `Convoy ${seconds} second mein`,
    destChanged: (n) => `Manzil ${n} baar badli`,
    snacks: (done, max) => `Snack ${done}/${max}`,
    passenger: 'Sawari',
    empty: 'Auto khaali hai',
    waiting: (n) => `${n} sawari intezaar mein. Map par rangeen bindu dekho.`,
    comingSoon: 'Sawari aane wali hai…',
    destination: 'Manzil',
    happiness: 'Khushi',
    meter: 'Meter',
    speed: 'Speed',
    reverse: 'Reverse',
    meterDown: 'Meter down',
    meterUp: 'Meter up',
    fare: 'fare',
    vacant: 'khaali',
    lamp: 'Batti',
    lampTitle: 'Headlight (L)',
    earnings: 'Kamai',
    purse: (rides, rating) => `${rides} sawari · ${rating}★`,
    noRides: 'Pehli sawari baaki hai',
    room: 'Room',
    roomAria: (code) => `Room ${code}: dost bulao, convoy (T)`,
    sound: 'Awaaz',
    soundOff: 'Awaaz band',
    mute: 'Awaaz band karo',
    unmute: 'Awaaz chalu karo',
    pause: 'Ruko',
    pauseAria: 'Ruko (pause)',
    roster: 'Is room ke driver',
    map: 'Naksha',
    host: 'host',
    far: 'door',
  },

  game: {
    pickupTitle: (name) => `${name} baith gaye!`,
    dest: (label) => `Manzil: ${label}`,
    fare: (fare) => `Fare: ₹${fare}`,
    dropGreat: 'Shabaash, Auto Wala!',
    dropOk: 'Sawari pahunch gayi',
    dropBad: 'Sawari naraaz hai…',
    fareTip: (fare, tip) => `Fare ₹${fare}  +  Tip ₹${tip}`,
    wokeTitle: 'Neend toot gayi!',
    wokeLine: 'Aaram se chalao, horn mat bajao.',
    rerouteTitle: 'Manzil badal gayi!',
    newDest: (label) => `Nayi manzil: ${label}`,
    newFare: (fare) => `Naya fare: ₹${fare}`,
    snack: { chai: 'Chai mil gayi!', samosa: 'Samosa mil gaya!', fruit: 'Taaze phal mil gaye!', other: 'Snack mil gaya!' },
    snackFull: 'Pet bhar gaya. Ab seedha manzil!',
    snackMore: 'Bhookh kam hui. Ek aur thela dikhe toh roko.',
    resetTitle: 'Wapas sadak par',
    resetLine: 'Server ne auto ko sadak par rakh diya.',
    convoySoon: 'Convoy banne wala hai',
    calledBy: (name) => `${name} ne sabko bulaya hai.`,
    calledByHost: 'Host ne sabko bulaya hai.',
    convoyOn: 'Convoy chalu!',
    convoyStay: (metres) => `${metres} m ke andar saath chalo.`,
    convoyEvery: (metres) => `Har ${metres} m par sabko bonus.`,
    photoTitle: 'Group photo!',
    photoAll: (coins) => `Sabko +₹${coins}`,
    photoMissedTitle: 'Photo ho gayi',
    photoMissed: (label) => `Toli ne ${label} par photo le li. Aap saath nahi the.`,
    convoyOver: 'Convoy khatam',
    convoyTotal: (coins) => `Convoy kamai: ₹${coins}`,
    convoySummary: (metres, done, all) => `${metres} m saath chale · ${done}/${all} photo`,
    convoyAlone: 'Baaki sab chale gaye, isliye convoy ruk gaya.',
    convoyBack: 'Sawari phir se footpath par hain.',
    joined: (name) => `${name} aa gaye`,
    joinedLine: 'Ek aur auto bazaar mein.',
    left: (name) => `${name} chale gaye`,
    removed: (name) => `${name} ko hataya gaya`,
    removedLine: 'Host ne room se nikaal diya.',
    youHost: 'Ab aap host hain',
    youHostLine: 'Convoy ab aap shuru kar sakte hain.',
    newHost: (name) => `${name} ab host hain`,
    deniedTitle: 'Nahi ho paaya',
    denied: {
      'not-host': 'Yeh sirf host kar sakta hai.',
      'not-private': 'Khule room se kisi ko hataya nahi ja sakta.',
      'need-two': 'Convoy ke liye kam se kam do auto chahiye.',
      'bad-target': 'Woh driver ab room mein nahi hai.',
    },
    hint: {
      dropStopped: 'Sawari utar rahi hai…',
      dropHere: 'Manzil aa gayi! Gaadi roko.',
      snackStopped: 'Bhukkad Bhai snack le rahe hain…',
      snackHere: 'Khaane ka thela! Yahan roko.',
      photoWait: 'Photo spot! Poori toli ke rukne ka intezaar…',
      photoHere: 'Photo spot! Yahin gaadi roko.',
      pickupStopped: 'Sawari baith rahi hai…',
      pickupHere: 'Sawari ke paas gaadi roko!',
      pickupNear: 'Sawari paas mein hai. Dheere chalo aur bagal mein roko.',
    },
    photoSign: (label) => `Photo: ${label}`,
    reconnecting: (name) => `${name} (wapas jud raha hai…)`,
  },

  pause: {
    title: 'Chai break',
    sub: 'Bazaar chalta rahega — yeh online room hai, traffic nahi rukta.',
    graphics: 'Graphics',
    graphicsAria: 'Graphics quality',
    renderScale: 'render scale',
    inRoom: 'Is room mein',
    you: 'aap',
    host: 'host',
    reconnecting: 'wapas jud raha hai',
    sound: 'Awaaz',
    master: 'Poori awaaz',
    unmute: 'Chalu karo',
    mute: 'Band karo',
    busesAria: 'Alag-alag awaaz',
    buses: { vehicle: 'Gaadi', effects: 'Takkar aur sikke', ambience: 'Bazaar ka mahaul', voice: 'Sawari ki awaaz', meme: 'Meme awaaz' },
    controls: 'Controls',
    keys: {
      gas: 'Race',
      brake: 'Brake, phir reverse',
      steer: 'Mudna',
      handbrake: 'Handbrake',
      horn: 'Horn',
      light: 'Batti',
      camera: 'Camera badlo',
      lookBack: 'Peeche dekho',
      reset: 'Sadak par wapas',
      room: 'Room: dost bulao, convoy',
      mute: 'Awaaz band / chalu',
      pause: 'Ruko',
    },
    auto: 'Auto',
    camera: (mode) => `Camera: ${mode}`,
    cameraModes: { chase: 'Peeche se', close: 'Paas se', driver: 'Driver ki seat' },
    putBack: 'Sadak par wapas rakho',
    quit: 'Khel chhodo',
    resume: 'Wapas chalo',
  },

  room: {
    private: 'Private room',
    open: 'Khula room',
    inviteCode: 'invite code',
    codeAria: (spaced) => `Invite code ${spaced}`,
    privateText: (max) => `Yeh code doston ko bhejo. Bina code koi nahi aa sakta. ${max} driver tak.`,
    openText: 'Is code se dost isi room mein aa sakte hain. Yeh khula room hai, isliye anjaan driver bhi aa sakte hain.',
    copy: 'Invite link copy karo',
    copied: 'Link copy ho gaya!',
    manual: 'Copy nahi ho paaya. Yeh link khud copy kar lo:',
    drivers: (n, max) => `Driver (${n}/${max})`,
    you: 'aap',
    host: 'host',
    reconnecting: 'wapas jud raha hai',
    removeAria: (name) => `${name} ko room se hatao`,
    remove: 'Hatao',
    confirmRemove: 'Pakka hatao?',
    alone: 'Abhi aap akele hain. Link bhejo, dost yahin dikhenge.',
    convoy: 'Convoy',
    drivenTogether: 'Saath chale',
    inGroup: 'Toli mein',
    autos: (n, all) => `${n}/${all} auto`,
    groupPhoto: 'Group photo',
    yourEarnings: 'Aapki convoy kamai',
    end: 'Convoy khatam karo',
    hostEnds: (host) => `Convoy host khatam karta hai${host ? `: ${host}` : ''}.`,
    pitch: (p) =>
      `Saath chalo, saath kamao. ${p.link} m ke andar rehkar har ${p.every} m par sabko bonus (do auto: ₹${p.two}, aath auto: ₹${p.eight}). Naksha par ${p.spots} photo spot hain: poori toli wahan ruke toh sabko ₹${p.photo}.`,
    noRides: 'Convoy ke dauraan sawari nahi milti.',
    start: 'Convoy shuru karo',
    needTwo: 'Kam se kam do auto chahiye. Pehle dost ko bulao.',
    hostStarts: (host) => `Convoy host shuru karta hai${host ? `: ${host}` : ''}.`,
    back: 'Wapas chalo',
  },

  touch: {
    camera: 'Camera',
    light: 'Batti',
    reset: 'Reset',
    left: 'Baayein mudo',
    right: 'Daayein mudo',
    horn: 'Horn',
    handbrakeAria: 'Handbrake',
    handbrake: 'Hand',
    brakeAria: 'Brake aur reverse',
    brake: 'Brake',
    gasAria: 'Race do',
    gas: 'Race',
  },
};
