import type { Strings } from './en.ts';

/** Place names as the game spells them, written in Bengali script. A name not listed here stays as it is. */
export const PLACES_BN: Record<string, string> = {
  'Masti Nagar': 'মস্তি নগর',
  'Purana Bazaar': 'পুরানা বাজার',
  'Ghanta Ghar': 'ঘণ্টা ঘর',
  'Nadi Kinara': 'নদী কিনারা',
  'Ghanta Ghar Road': 'ঘণ্টা ঘর রোড',
  'Chai Patti Lane': 'চা পট্টি লেন',
  'Mishti Gali': 'মিষ্টি গলি',
  'Station Road': 'স্টেশন রোড',
  'Nadi Kinara Road': 'নদী কিনারা রোড',
  'Tram Line Road': 'ট্রাম লাইন রোড',
  'Dhobi Lane': 'ধোপি লেন',
  'Kitab Bazaar Road': 'কিতাব বাজার রোড',
  'Pashchim Road': 'পশ্চিম রোড',
  'Purab Road': 'পূরব রোড',
  'Chor Gali': 'চোর গলি',
  'Billi Gali': 'বিল্লি গলি',
  'Sharma Ji Chai Corner': 'শর্মা জি চা কর্নার',
  'Cha-O-Adda': 'চা-ও-আড্ডা',
  'Kulhad Junction': 'কুলহড় জংশন',
  'Garam Samosa Wala': 'গরম সিঙাড়া ওয়ালা',
  'Bhola Kachori Bhandar': 'ভোলা কচুরি ভাণ্ডার',
  'Chatpata Chaat Point': 'চটপটা চাট পয়েন্ট',
  'Taaza Phal Thela': 'তাজা ফল ঠেলা',
  'Mausami Juice Centre': 'মৌসুমি জুস সেন্টার',
  'Banarasi Paan Palace': 'বেনারসি পান প্যালেস',
  'Meetha Paan Ghar': 'মিঠা পান ঘর',
  'Boi Ghar': 'বই ঘর',
  'Purani Kitab Dukaan': 'পুরানি কিতাব দোকান',
};

/** Bangla, in Bengali script. */
export const bn: Strings = {
  // A destination reads "stall, road": each part is looked up on its own.
  place: (label) =>
    label
      .split(', ')
      .map((part) => PLACES_BN[part] ?? part)
      .join(', '),

  quality: {
    low: { label: 'হালকা', note: 'ছায়া বন্ধ, কম দূর পর্যন্ত' },
    medium: { label: 'মোটামুটি', note: 'হালকা ছায়া' },
    high: { label: 'ভালো', note: 'পুরো ছায়া' },
    ultra: { label: 'দুর্দান্ত', note: 'সবচেয়ে স্পষ্ট ছায়া, সবচেয়ে দূর পর্যন্ত' },
  },

  passengers: {
    jaldi: { name: 'জলদি ওয়ালে ভাইয়া', title: 'সবসময় লেট', meter: 'সময়', hint: 'সময় শেষ হওয়ার আগে পৌঁছে দাও!', tip: 'ঘড়ির আগে পৌঁছে দাও।' },
    neend: { name: 'নিঁদ কুমার', title: 'সারা রাত জেগে', meter: 'ঘুম', hint: 'আস্তে চালাও। হর্ন আর ঝাঁকুনি একদম নয়!', tip: 'ঝাঁকুনি বা হর্ন — ঘুম ভেঙে যাবে।' },
    pinky: { name: 'ফুল স্পিড পিঙ্কি', title: 'স্পিডের পাগল', meter: 'মজা', hint: 'জোরে চালাও, কিন্তু ধাক্কা মেরো না!', tip: 'জোরে চালাও, মজা দাও।' },
    molbhav: { name: 'মোল-ভাও মাস্টার', title: 'সবেতেই দরদাম', meter: 'দর', hint: 'আস্তে চালালে পুরো মিটার দেবে। ঝাঁকুনি লাগলেই দর পড়ে!', tip: 'স্মুথ চালাও, তবেই পুরো ভাড়া।' },
    chacha: { name: 'কনফিউজড চাচা', title: 'ঠিকানা ভুলে গেছেন', meter: 'ধৈর্য', hint: 'গন্তব্য বদলাতে পারে। শান্তভাবে নতুন রাস্তায় ঘোরো।', tip: 'গন্তব্য বদলাবে। ঘাবড়িও না, ঘুরে যাও।' },
    bhukkad: { name: 'ভুক্কড় ভাই', title: 'সবসময় খিদে', meter: 'খিদে', hint: 'রাস্তায় চা, সিঙাড়া বা ফলের দোকানে থামাও!', tip: 'রাস্তায় খাবারের দোকানে থামাও।' },
  },

  note: (n) => {
    switch (n.id) {
      case 'early':
        return 'সময়ের আগেই পৌঁছে দিয়েছ!';
      case 'onTime':
        return 'একদম ঠিক সময়ে!';
      case 'late':
        return `${n.seconds} সেকেন্ড লেট।`;
      case 'sleptThrough':
        return 'একবারও ঘুম ভাঙেনি!';
      case 'woke':
        return `ঘুম ${n.times} বার ভেঙেছে।`;
      case 'thrill':
        return 'ফুল মজার রাইড!';
      case 'okFun':
        return 'মোটামুটি মজা।';
      case 'dull':
        return 'রাইডটা একটু বোরিং ছিল।';
      case 'fullMeter':
        return 'পুরো মিটার পেয়েছ!';
      case 'haggled':
        return `মিটার ছিল ₹${n.meter}, ₹${n.paid}-তে রাজি হলেন।`;
      case 'lostPatience':
        return 'চাচার ধৈর্য ভেঙে গেছে।';
      case 'rerouted':
        return `গন্তব্য ${n.times} বার বদলেছে। তুমি শান্ত ছিলে!`;
      case 'noReroute':
        return 'এবার গন্তব্য বদলায়নি!';
      case 'noSnack':
        return 'রাস্তায় কিছুই খাওয়াওনি।';
      case 'oneSnack':
        return 'একটা জলখাবার জুটেছে!';
      case 'twoSnacks':
        return 'দু-দুটো জলখাবার! মন জিতে নিলে।';
    }
  },

  landing: {
    kicker: 'মস্তি নগর · পুরানা বাজার',
    tag: 'মিটার ডাউন, মজা অন!',
    language: 'ভাষা',
    invited: (code) => `তোমাকে রুম ${code}-এ ডাকা হয়েছে।`,
    name: 'ড্রাইভারের নাম',
    whereLegend: 'কোথায় চালাবে?',
    where: {
      public: { label: 'খোলা বাজার', note: 'যারা অনলাইনে আছে, তাদের সঙ্গে', go: 'চলো!' },
      create: { label: 'নিজের রুম', note: 'প্রাইভেট। বন্ধুরা কোড দিয়ে আসবে', go: 'রুম বানাও' },
      join: { label: 'বন্ধুর রুম', note: 'ইনভাইট কোড দাও', go: 'রুমে চলো' },
    },
    codeLabel: 'রুমের কোড',
    codeShort: (letters) => `${letters} অক্ষরের কোড। বন্ধুর গেমে “রুম” টিপলে দেখা যায়।`,
    codeChecking: 'রুম খুঁজছি…',
    codeUnknown: 'রুম আছে কি না এখন জানা গেল না। তবু ঢুকে দেখতে পারো।',
    codeMissing: 'এই কোডের কোনো রুম নেই। কোডটা আবার দেখো।',
    codeFull: (players, max) => `এই রুম ভরে গেছে (${players}/${max})।`,
    codeFound: (players, max) => `রুম পাওয়া গেছে · ভেতরে ${players}/${max} ড্রাইভার`,
    createNote: (max) => `তুমি একটা কোড পাবে। যার কাছে কোড আছে, শুধু সে-ই আসতে পারবে — ${max} জন ড্রাইভার পর্যন্ত।`,
    wait: 'দাঁড়াও…',
    retry: 'আবার চলো',
    graphics: 'গ্রাফিক্স',
    howTo: 'কীভাবে খেলবে',
    jobTitle: 'কাজ',
    job: 'ফুটপাথে হাত নাড়ছে যে যাত্রী, তার পাশে অটো থামাও। জ্বলজ্বলে গন্তব্যে পৌঁছে দাও। যাত্রী খুশি, তো টিপ পাকা।',
    keys: { drive: 'চালাও', handbrake: 'হ্যান্ডব্রেক', horn: 'হর্ন', camera: 'ক্যামেরা', reset: 'রাস্তায় ফেরো' },
    passengersTitle: 'আজকের যাত্রী',
    foot: (max) => `প্রতি রুমে ${max} জন ড্রাইভার পর্যন্ত। রোজগার আর ভাড়া সার্ভার ঠিক করে।`,
  },

  loading: {
    key: 'চাবি ঘোরাচ্ছি…',
    engine: 'ইঞ্জিন গরম হচ্ছে…',
    city: 'পুরানা বাজার সাজছে…',
    server: 'সার্ভারের সঙ্গে জুড়ছি…',
    meter: 'মিটার ডাউন…',
  },

  error: {
    roomFull: (code) => `রুম ${code} ভরে গেছে। বন্ধুকে বলো আর একটা রুম বানাতে।`,
    removed: (code) => `হোস্ট তোমাকে রুম ${code} থেকে সরিয়ে দিয়েছিল, তাই আর ফিরতে পারবে না।`,
    roomGone: (code) => `রুম ${code} আর নেই। হয়তো সবাই চলে গেছে। কোডটা আবার দেখো বা নতুন রুম বানাও।`,
    graphics: (detail) => `এই ব্রাউজারে 3D গ্রাফিক্স চালু করা গেল না। (${detail})`,
    server: (detail) => `গেম সার্ভারে পৌঁছনো গেল না। সার্ভার চলছে তো? (${detail})`,
  },

  net: {
    reconnecting: 'নেটওয়ার্ক চলে গেছে… আবার জুড়ছি',
    removedTitle: 'রুম থেকে সরিয়ে দেওয়া হয়েছে',
    removedText: 'হোস্ট তোমাকে এই প্রাইভেট রুম থেকে বের করে দিয়েছে। তুমি খোলা বাজারে চালাতে পারো বা নিজের রুম বানাতে পারো।',
    ok: 'ঠিক আছে',
    lostTitle: 'কানেকশন কেটে গেছে',
    lostText: 'সার্ভারের সঙ্গে কানেকশন কেটে গেছে, আর জোড়া যায়নি। এই প্রোটোটাইপে রোজগার শুধু এক সেশন থাকে, তাই নতুন করে শুরু করতে হবে।',
    restart: 'আবার শুরু করো',
    joinedTitle: (code) => `রুম ${code}-এ ঢুকে পড়েছ`,
    joinedLine: 'ম্যাপে নীল বিন্দুগুলো বন্ধুদের অটো।',
  },

  hud: {
    stars: (n) => `5-এর মধ্যে ${n} তারা`,
    convoy: 'কনভয়',
    convoySoon: 'কনভয় তৈরি হচ্ছে',
    convoySoonLine: 'একে অপরের কাছে চলে এসো। গোনা চলছে।',
    nobodyElse: 'ম্যাপে আর কোনো অটো নেই',
    apart: (metres) => `দল থেকে দূরে · সবচেয়ে কাছের অটো ${metres} m`,
    together: (autos) => `${autos}টা অটো একসঙ্গে`,
    apartTitle: 'দল থেকে আলাদা',
    keepTogether: 'এভাবেই একসঙ্গে চলতে থাকো।',
    nextBonus: 'পরের বোনাস',
    bonusPaused: 'থেমে আছে',
    convoyEarned: (coins) => `₹${coins} কনভয় রোজগার`,
    photos: (done, all) => `ফটো ${done}/${all}`,
    countdown: (seconds) => `${seconds} সেকেন্ডে কনভয়`,
    destChanged: (n) => `গন্তব্য ${n} বার বদলেছে`,
    snacks: (done, max) => `জলখাবার ${done}/${max}`,
    passenger: 'যাত্রী',
    empty: 'অটো খালি',
    waiting: (n) => `${n} জন যাত্রী অপেক্ষায়। ম্যাপে রঙিন বিন্দু দেখো।`,
    comingSoon: 'যাত্রী আসছে…',
    destination: 'গন্তব্য',
    happiness: 'খুশি',
    meter: 'মিটার',
    speed: 'স্পিড',
    reverse: 'রিভার্স',
    meterDown: 'মিটার ডাউন',
    meterUp: 'মিটার আপ',
    fare: 'ভাড়া',
    vacant: 'খালি',
    lamp: 'বাতি',
    lampTitle: 'হেডলাইট (L)',
    earnings: 'রোজগার',
    purse: (rides, rating) => `${rides} জন যাত্রী · ${rating}★`,
    noRides: 'প্রথম যাত্রী এখনও বাকি',
    room: 'রুম',
    roomAria: (code) => `রুম ${code}: বন্ধু ডাকো, কনভয় (T)`,
    sound: 'আওয়াজ',
    soundOff: 'আওয়াজ বন্ধ',
    mute: 'আওয়াজ বন্ধ করো',
    unmute: 'আওয়াজ চালু করো',
    pause: 'থামো',
    pauseAria: 'থামো (পজ)',
    roster: 'এই রুমের ড্রাইভার',
    map: 'ম্যাপ',
    host: 'হোস্ট',
    far: 'দূরে',
  },

  game: {
    pickupTitle: (name) => `${name} উঠে বসেছেন!`,
    dest: (label) => `গন্তব্য: ${label}`,
    fare: (fare) => `ভাড়া: ₹${fare}`,
    dropGreat: 'সাবাশ, অটো ওয়ালা!',
    dropOk: 'যাত্রী পৌঁছে গেছেন',
    dropBad: 'যাত্রী রেগে আছেন…',
    fareTip: (fare, tip) => `ভাড়া ₹${fare}  +  টিপ ₹${tip}`,
    wokeTitle: 'ঘুম ভেঙে গেল!',
    wokeLine: 'আস্তে চালাও, হর্ন বাজিও না।',
    rerouteTitle: 'গন্তব্য বদলে গেল!',
    newDest: (label) => `নতুন গন্তব্য: ${label}`,
    newFare: (fare) => `নতুন ভাড়া: ₹${fare}`,
    snack: { chai: 'চা পাওয়া গেল!', samosa: 'সিঙাড়া পাওয়া গেল!', fruit: 'তাজা ফল পাওয়া গেল!', other: 'জলখাবার পাওয়া গেল!' },
    snackFull: 'পেট ভরে গেছে। এবার সোজা গন্তব্যে!',
    snackMore: 'খিদে একটু কমল। আর একটা খাবারের দোকান দেখলে থামাও।',
    resetTitle: 'আবার রাস্তায়',
    resetLine: 'সার্ভার অটোটাকে রাস্তায় ফিরিয়ে দিয়েছে।',
    convoySoon: 'কনভয় তৈরি হচ্ছে',
    calledBy: (name) => `${name} সবাইকে ডেকেছে।`,
    calledByHost: 'হোস্ট সবাইকে ডেকেছে।',
    convoyOn: 'কনভয় চালু!',
    convoyStay: (metres) => `${metres} m-এর মধ্যে একসঙ্গে চলো।`,
    convoyEvery: (metres) => `প্রতি ${metres} m-এ সবার বোনাস।`,
    photoTitle: 'গ্রুপ ফটো!',
    photoAll: (coins) => `সবার +₹${coins}`,
    photoMissedTitle: 'ফটো তোলা হয়ে গেছে',
    photoMissed: (label) => `দল ${label}-এ ফটো তুলে নিয়েছে। তুমি সঙ্গে ছিলে না।`,
    convoyOver: 'কনভয় শেষ',
    convoyTotal: (coins) => `কনভয় রোজগার: ₹${coins}`,
    convoySummary: (metres, done, all) => `${metres} m একসঙ্গে · ${done}/${all} ফটো`,
    convoyAlone: 'বাকি সবাই চলে গেছে, তাই কনভয় থেমে গেল।',
    convoyBack: 'যাত্রীরা আবার ফুটপাথে।',
    joined: (name) => `${name} এসেছে`,
    joinedLine: 'বাজারে আরও একটা অটো।',
    left: (name) => `${name} চলে গেছে`,
    removed: (name) => `${name}-কে সরানো হয়েছে`,
    removedLine: 'হোস্ট রুম থেকে বের করে দিয়েছে।',
    youHost: 'এখন তুমি হোস্ট',
    youHostLine: 'এবার তুমি কনভয় শুরু করতে পারো।',
    newHost: (name) => `${name} এখন হোস্ট`,
    deniedTitle: 'হল না',
    denied: {
      'not-host': 'এটা শুধু হোস্ট করতে পারে।',
      'not-private': 'খোলা রুম থেকে কাউকে সরানো যায় না।',
      'need-two': 'কনভয়ের জন্য অন্তত দুটো অটো চাই।',
      'bad-target': 'ওই ড্রাইভার আর রুমে নেই।',
    },
    hint: {
      dropStopped: 'যাত্রী নামছেন…',
      dropHere: 'গন্তব্য এসে গেছে! গাড়ি থামাও।',
      snackStopped: 'ভুক্কড় ভাই জলখাবার নিচ্ছেন…',
      snackHere: 'খাবারের দোকান! এখানে থামাও।',
      photoWait: 'ফটো স্পট! পুরো দল থামার অপেক্ষা…',
      photoHere: 'ফটো স্পট! এখানেই গাড়ি থামাও।',
      pickupStopped: 'যাত্রী উঠছেন…',
      pickupHere: 'যাত্রীর পাশে গাড়ি থামাও!',
      pickupNear: 'যাত্রী কাছেই আছেন। আস্তে চালাও আর পাশে থামাও।',
    },
    photoSign: (label) => `ফটো: ${label}`,
    reconnecting: (name) => `${name} (আবার জুড়ছে…)`,
  },

  pause: {
    title: 'চা ব্রেক',
    sub: 'বাজার চলতেই থাকবে — এটা অনলাইন রুম, ট্র্যাফিক থামে না।',
    graphics: 'গ্রাফিক্স',
    graphicsAria: 'গ্রাফিক্স কোয়ালিটি',
    renderScale: 'রেন্ডার স্কেল',
    inRoom: 'এই রুমে',
    you: 'তুমি',
    host: 'হোস্ট',
    reconnecting: 'আবার জুড়ছে',
    sound: 'আওয়াজ',
    master: 'পুরো আওয়াজ',
    unmute: 'চালু করো',
    mute: 'বন্ধ করো',
    busesAria: 'আলাদা আলাদা আওয়াজ',
    buses: { vehicle: 'গাড়ি', effects: 'ধাক্কা আর কয়েন', ambience: 'বাজারের পরিবেশ', voice: 'যাত্রীর গলা', meme: 'মিমের আওয়াজ' },
    controls: 'কন্ট্রোল',
    keys: {
      gas: 'রেস',
      brake: 'ব্রেক, তারপর রিভার্স',
      steer: 'ঘোরানো',
      handbrake: 'হ্যান্ডব্রেক',
      horn: 'হর্ন',
      light: 'বাতি',
      camera: 'ক্যামেরা বদলাও',
      lookBack: 'পিছনে দেখো',
      reset: 'রাস্তায় ফেরো',
      room: 'রুম: বন্ধু ডাকো, কনভয়',
      mute: 'আওয়াজ বন্ধ / চালু',
      pause: 'থামো',
    },
    auto: 'অটো',
    camera: (mode) => `ক্যামেরা: ${mode}`,
    cameraModes: { chase: 'পিছন থেকে', close: 'কাছ থেকে', driver: 'ড্রাইভারের সিট' },
    putBack: 'রাস্তায় ফিরিয়ে দাও',
    quit: 'খেলা ছাড়ো',
    resume: 'আবার চালাও',
  },

  room: {
    private: 'প্রাইভেট রুম',
    open: 'খোলা রুম',
    inviteCode: 'ইনভাইট কোড',
    codeAria: (spaced) => `ইনভাইট কোড ${spaced}`,
    privateText: (max) => `এই কোড বন্ধুদের পাঠাও। কোড ছাড়া কেউ আসতে পারবে না। ${max} জন ড্রাইভার পর্যন্ত।`,
    openText: 'এই কোড দিয়ে বন্ধুরা এই রুমেই আসতে পারবে। এটা খোলা রুম, তাই অচেনা ড্রাইভারও আসতে পারে।',
    copy: 'ইনভাইট লিংক কপি করো',
    copied: 'লিংক কপি হয়ে গেছে!',
    manual: 'কপি করা গেল না। এই লিংকটা নিজে কপি করে নাও:',
    drivers: (n, max) => `ড্রাইভার (${n}/${max})`,
    you: 'তুমি',
    host: 'হোস্ট',
    reconnecting: 'আবার জুড়ছে',
    removeAria: (name) => `${name}-কে রুম থেকে সরাও`,
    remove: 'সরাও',
    confirmRemove: 'সত্যিই সরাবে?',
    alone: 'এখন তুমি একা। লিংক পাঠাও, বন্ধুরা এখানেই দেখা যাবে।',
    convoy: 'কনভয়',
    drivenTogether: 'একসঙ্গে চলা',
    inGroup: 'দলে',
    autos: (n, all) => `${n}/${all} অটো`,
    groupPhoto: 'গ্রুপ ফটো',
    yourEarnings: 'তোমার কনভয় রোজগার',
    end: 'কনভয় শেষ করো',
    hostEnds: (host) => `কনভয় শেষ করে হোস্ট${host ? `: ${host}` : ''}।`,
    pitch: (p) =>
      `একসঙ্গে চলো, একসঙ্গে রোজগার করো। ${p.link} m-এর মধ্যে থাকলে প্রতি ${p.every} m-এ সবার বোনাস (দুটো অটো: ₹${p.two}, আটটা অটো: ₹${p.eight})। ম্যাপে ${p.spots}টা ফটো স্পট আছে: পুরো দল সেখানে থামলে সবার ₹${p.photo}।`,
    noRides: 'কনভয় চলাকালীন যাত্রী পাওয়া যায় না।',
    start: 'কনভয় শুরু করো',
    needTwo: 'অন্তত দুটো অটো চাই। আগে বন্ধুকে ডাকো।',
    hostStarts: (host) => `কনভয় শুরু করে হোস্ট${host ? `: ${host}` : ''}।`,
    back: 'আবার চালাও',
  },

  touch: {
    camera: 'ক্যামেরা',
    light: 'বাতি',
    reset: 'রিসেট',
    left: 'বাঁদিকে ঘোরো',
    right: 'ডানদিকে ঘোরো',
    horn: 'হর্ন',
    handbrakeAria: 'হ্যান্ডব্রেক',
    handbrake: 'হ্যান্ড',
    brakeAria: 'ব্রেক আর রিভার্স',
    brake: 'ব্রেক',
    gasAria: 'রেস দাও',
    gas: 'রেস',
  },
};
