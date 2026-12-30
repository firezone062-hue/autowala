import type { Strings } from './en.ts';

/** Place names as the game spells them, written in Devanagari. A name not listed here stays as it is. */
export const PLACES_HI: Record<string, string> = {
  'Masti Nagar': 'मस्ती नगर',
  'Purana Bazaar': 'पुराना बाज़ार',
  'Ghanta Ghar': 'घंटा घर',
  'Nadi Kinara': 'नदी किनारा',
  'Ghanta Ghar Road': 'घंटा घर रोड',
  'Chai Patti Lane': 'चाय पट्टी लेन',
  'Mishti Gali': 'मिष्टी गली',
  'Station Road': 'स्टेशन रोड',
  'Nadi Kinara Road': 'नदी किनारा रोड',
  'Tram Line Road': 'ट्राम लाइन रोड',
  'Dhobi Lane': 'धोबी लेन',
  'Kitab Bazaar Road': 'किताब बाज़ार रोड',
  'Pashchim Road': 'पश्चिम रोड',
  'Purab Road': 'पूरब रोड',
  'Chor Gali': 'चोर गली',
  'Billi Gali': 'बिल्ली गली',
  'Sharma Ji Chai Corner': 'शर्मा जी चाय कॉर्नर',
  'Cha-O-Adda': 'चा-ओ-अड्डा',
  'Kulhad Junction': 'कुल्हड़ जंक्शन',
  'Garam Samosa Wala': 'गरम समोसा वाला',
  'Bhola Kachori Bhandar': 'भोला कचौड़ी भंडार',
  'Chatpata Chaat Point': 'चटपटा चाट पॉइंट',
  'Taaza Phal Thela': 'ताज़ा फल ठेला',
  'Mausami Juice Centre': 'मौसमी जूस सेंटर',
  'Banarasi Paan Palace': 'बनारसी पान पैलेस',
  'Meetha Paan Ghar': 'मीठा पान घर',
  'Boi Ghar': 'बोई घर',
  'Purani Kitab Dukaan': 'पुरानी किताब दुकान',
};

/** Hindi, in Devanagari. */
export const hi: Strings = {
  // A destination reads "stall, road": each part is looked up on its own.
  place: (label) =>
    label
      .split(', ')
      .map((part) => PLACES_HI[part] ?? part)
      .join(', '),

  quality: {
    low: { label: 'हल्का', note: 'परछाईं बंद, कम दूर तक' },
    medium: { label: 'ठीक-ठाक', note: 'हल्की परछाईं' },
    high: { label: 'बढ़िया', note: 'पूरी परछाईं' },
    ultra: { label: 'ज़बरदस्त', note: 'सबसे साफ़ परछाईं, सबसे दूर तक' },
  },

  passengers: {
    jaldi: { name: 'जल्दी वाले भैया', title: 'हमेशा लेट', meter: 'समय', hint: 'समय ख़त्म होने से पहले पहुँचाओ!', tip: 'घड़ी से पहले पहुँचाओ।' },
    neend: { name: 'नींद कुमार', title: 'रात भर जागा', meter: 'नींद', hint: 'आराम से चलाओ। हॉर्न और झटके मना हैं!', tip: 'झटका या हॉर्न — नींद टूट जाएगी।' },
    pinky: { name: 'फ़ुल स्पीड पिंकी', title: 'स्पीड की दीवानी', meter: 'मस्ती', hint: 'तेज़ चलाओ, पर टक्कर मत मारना!', tip: 'तेज़ चलाओ, मज़ा दिलाओ।' },
    molbhav: { name: 'मोल-भाव मास्टर', title: 'हर चीज़ में डिस्काउंट', meter: 'भाव', hint: 'आराम से चलाओ, तो पूरा मीटर देगा। झटके पर भाव गिरता है!', tip: 'स्मूद चलाओ, तभी पूरा किराया।' },
    chacha: { name: 'कन्फ़्यूज़्ड चाचा', title: 'पता भूल गए', meter: 'सब्र', hint: 'मंज़िल बदल सकती है। शांति से नए रास्ते पर मुड़ो।', tip: 'मंज़िल बदलेगी। घबराओ मत, मुड़ जाओ।' },
    bhukkad: { name: 'भुक्खड़ भाई', title: 'हमेशा भूख', meter: 'भूख', hint: 'रास्ते में चाय, समोसा या फल के ठेले पर रोको!', tip: 'रास्ते में खाने के ठेले पर रोको।' },
  },

  note: (n) => {
    switch (n.id) {
      case 'early':
        return 'समय से पहले पहुँचाया!';
      case 'onTime':
        return 'बिल्कुल समय पर!';
      case 'late':
        return `${n.seconds} सेकंड लेट।`;
      case 'sleptThrough':
        return 'एक बार भी नींद नहीं टूटी!';
      case 'woke':
        return `नींद ${n.times} बार टूटी।`;
      case 'thrill':
        return 'फ़ुल मस्ती राइड!';
      case 'okFun':
        return 'ठीक-ठाक मस्ती।';
      case 'dull':
        return 'राइड थोड़ी बोरिंग थी।';
      case 'fullMeter':
        return 'पूरा मीटर मिला!';
      case 'haggled':
        return `मीटर ₹${n.meter} था, ₹${n.paid} में मान गए।`;
      case 'lostPatience':
        return 'चाचा का सब्र टूट गया।';
      case 'rerouted':
        return `मंज़िल ${n.times} बार बदली। आप शांत रहे!`;
      case 'noReroute':
        return 'इस बार मंज़िल नहीं बदली!';
      case 'noSnack':
        return 'रास्ते में कुछ खिलाया नहीं।';
      case 'oneSnack':
        return 'एक स्नैक मिल गया!';
      case 'twoSnacks':
        return 'दो-दो स्नैक! दिल जीत लिया।';
    }
  },

  landing: {
    kicker: 'मस्ती नगर · पुराना बाज़ार',
    tag: 'मीटर डाउन, मस्ती ऑन!',
    language: 'भाषा',
    invited: (code) => `आपको रूम ${code} में बुलाया गया है।`,
    name: 'ड्राइवर का नाम',
    whereLegend: 'कहाँ चलाना है?',
    where: {
      public: { label: 'खुला बाज़ार', note: 'जो भी ऑनलाइन है, उनके साथ', go: 'चलो!' },
      create: { label: 'अपना रूम', note: 'प्राइवेट। दोस्त कोड से आएँगे', go: 'रूम बनाओ' },
      join: { label: 'दोस्त का रूम', note: 'इनवाइट कोड डालो', go: 'रूम में चलो' },
    },
    codeLabel: 'रूम का कोड',
    codeShort: (letters) => `${letters} अक्षर का कोड। दोस्त के गेम में “रूम” दबाने पर दिखता है।`,
    codeChecking: 'रूम ढूँढ रहे हैं…',
    codeUnknown: 'अभी पूछ नहीं पाए कि रूम है या नहीं। फिर भी चलकर देख सकते हो।',
    codeMissing: 'इस कोड का कोई रूम नहीं है। कोड दोबारा देखो।',
    codeFull: (players, max) => `यह रूम भर गया है (${players}/${max})।`,
    codeFound: (players, max) => `रूम मिल गया · ${players}/${max} ड्राइवर अंदर`,
    createNote: (max) => `आपको एक कोड मिलेगा। जिसके पास कोड है, वही आ सकता है — ${max} ड्राइवर तक।`,
    wait: 'रुको…',
    retry: 'फिर से चलो',
    graphics: 'ग्राफ़िक्स',
    howTo: 'कैसे खेलना है',
    jobTitle: 'काम',
    job: 'फ़ुटपाथ पर हाथ हिलाती सवारी के बगल में ऑटो रोको। चमकती मंज़िल तक पहुँचाओ। सवारी ख़ुश, तो टिप पक्की।',
    keys: { drive: 'चलाओ', handbrake: 'हैंडब्रेक', horn: 'हॉर्न', camera: 'कैमरा', reset: 'सड़क पर वापस' },
    passengersTitle: 'आज की सवारी',
    foot: (max) => `हर रूम में ${max} ड्राइवर तक। कमाई और किराया सर्वर तय करता है।`,
  },

  loading: {
    key: 'चाबी घुमा रहे हैं…',
    engine: 'इंजन गरम हो रहा है…',
    city: 'पुराना बाज़ार सज रहा है…',
    server: 'सर्वर से जुड़ रहे हैं…',
    meter: 'मीटर डाउन…',
  },

  error: {
    roomFull: (code) => `रूम ${code} भर गया है। दोस्त से कहो एक और रूम बनाए।`,
    removed: (code) => `होस्ट ने आपको रूम ${code} से हटाया था, इसलिए वापस नहीं जा सकते।`,
    roomGone: (code) => `रूम ${code} अब नहीं है। शायद सब चले गए। कोड दोबारा देखो या नया रूम बनाओ।`,
    graphics: (detail) => `इस ब्राउज़र में 3D ग्राफ़िक्स शुरू नहीं हो पाया। (${detail})`,
    server: (detail) => `गेम सर्वर तक नहीं पहुँच पाए। सर्वर चल रहा है? (${detail})`,
  },

  net: {
    reconnecting: 'नेटवर्क गया… वापस जुड़ रहे हैं',
    removedTitle: 'रूम से हटा दिए गए',
    removedText: 'होस्ट ने आपको इस प्राइवेट रूम से निकाल दिया। आप खुले बाज़ार में चला सकते हैं या अपना रूम बना सकते हैं।',
    ok: 'ठीक है',
    lostTitle: 'कनेक्शन टूट गया',
    lostText: 'सर्वर से कनेक्शन टूट गया और वापस नहीं जुड़ पाया। इस प्रोटोटाइप में कमाई सिर्फ़ एक सेशन तक रहती है, इसलिए नया सफ़र शुरू करना होगा।',
    restart: 'दोबारा शुरू करो',
    joinedTitle: (code) => `रूम ${code} में आ गए`,
    joinedLine: 'दोस्तों के ऑटो नक़्शे पर नीले बिंदु हैं।',
  },

  hud: {
    stars: (n) => `5 में से ${n} सितारे`,
    convoy: 'काफ़िला',
    convoySoon: 'काफ़िला बनने वाला है',
    convoySoonLine: 'एक-दूसरे के पास आ जाओ। गिनती चल रही है।',
    nobodyElse: 'कोई और ऑटो नक़्शे पर नहीं है',
    apart: (metres) => `टोली से दूर हो · सबसे पास वाला ${metres} m`,
    together: (autos) => `${autos} ऑटो साथ`,
    apartTitle: 'टोली से अलग',
    keepTogether: 'ऐसे ही साथ चलते रहो।',
    nextBonus: 'अगला बोनस',
    bonusPaused: 'रुका है',
    convoyEarned: (coins) => `₹${coins} काफ़िला कमाई`,
    photos: (done, all) => `फ़ोटो ${done}/${all}`,
    countdown: (seconds) => `काफ़िला ${seconds} सेकंड में`,
    destChanged: (n) => `मंज़िल ${n} बार बदली`,
    snacks: (done, max) => `स्नैक ${done}/${max}`,
    passenger: 'सवारी',
    empty: 'ऑटो ख़ाली है',
    waiting: (n) => `${n} सवारी इंतज़ार में। नक़्शे पर रंगीन बिंदु देखो।`,
    comingSoon: 'सवारी आने वाली है…',
    destination: 'मंज़िल',
    happiness: 'ख़ुशी',
    meter: 'मीटर',
    speed: 'स्पीड',
    reverse: 'रिवर्स',
    meterDown: 'मीटर डाउन',
    meterUp: 'मीटर अप',
    fare: 'किराया',
    vacant: 'ख़ाली',
    lamp: 'बत्ती',
    lampTitle: 'हेडलाइट (L)',
    earnings: 'कमाई',
    purse: (rides, rating) => `${rides} सवारी · ${rating}★`,
    noRides: 'पहली सवारी बाक़ी है',
    room: 'रूम',
    roomAria: (code) => `रूम ${code}: दोस्त बुलाओ, काफ़िला (T)`,
    sound: 'आवाज़',
    soundOff: 'आवाज़ बंद',
    mute: 'आवाज़ बंद करो',
    unmute: 'आवाज़ चालू करो',
    pause: 'रुको',
    pauseAria: 'रुको (पॉज़)',
    roster: 'इस रूम के ड्राइवर',
    map: 'नक़्शा',
    host: 'होस्ट',
    far: 'दूर',
  },

  game: {
    pickupTitle: (name) => `${name} बैठ गए!`,
    dest: (label) => `मंज़िल: ${label}`,
    fare: (fare) => `किराया: ₹${fare}`,
    dropGreat: 'शाबाश, ऑटो वाला!',
    dropOk: 'सवारी पहुँच गई',
    dropBad: 'सवारी नाराज़ है…',
    fareTip: (fare, tip) => `किराया ₹${fare}  +  टिप ₹${tip}`,
    wokeTitle: 'नींद टूट गई!',
    wokeLine: 'आराम से चलाओ, हॉर्न मत बजाओ।',
    rerouteTitle: 'मंज़िल बदल गई!',
    newDest: (label) => `नई मंज़िल: ${label}`,
    newFare: (fare) => `नया किराया: ₹${fare}`,
    snack: { chai: 'चाय मिल गई!', samosa: 'समोसा मिल गया!', fruit: 'ताज़े फल मिल गए!', other: 'स्नैक मिल गया!' },
    snackFull: 'पेट भर गया। अब सीधा मंज़िल!',
    snackMore: 'भूख कम हुई। एक और ठेला दिखे तो रोको।',
    resetTitle: 'वापस सड़क पर',
    resetLine: 'सर्वर ने ऑटो को सड़क पर रख दिया।',
    convoySoon: 'काफ़िला बनने वाला है',
    calledBy: (name) => `${name} ने सबको बुलाया है।`,
    calledByHost: 'होस्ट ने सबको बुलाया है।',
    convoyOn: 'काफ़िला चालू!',
    convoyStay: (metres) => `${metres} m के अंदर साथ चलो।`,
    convoyEvery: (metres) => `हर ${metres} m पर सबको बोनस।`,
    photoTitle: 'ग्रुप फ़ोटो!',
    photoAll: (coins) => `सबको +₹${coins}`,
    photoMissedTitle: 'फ़ोटो हो गई',
    photoMissed: (label) => `टोली ने ${label} पर फ़ोटो ले ली। आप साथ नहीं थे।`,
    convoyOver: 'काफ़िला ख़त्म',
    convoyTotal: (coins) => `काफ़िला कमाई: ₹${coins}`,
    convoySummary: (metres, done, all) => `${metres} m साथ चले · ${done}/${all} फ़ोटो`,
    convoyAlone: 'बाक़ी सब चले गए, इसलिए काफ़िला रुक गया।',
    convoyBack: 'सवारी फिर से फ़ुटपाथ पर हैं।',
    joined: (name) => `${name} आ गए`,
    joinedLine: 'एक और ऑटो बाज़ार में।',
    left: (name) => `${name} चले गए`,
    removed: (name) => `${name} को हटाया गया`,
    removedLine: 'होस्ट ने रूम से निकाल दिया।',
    youHost: 'अब आप होस्ट हैं',
    youHostLine: 'काफ़िला अब आप शुरू कर सकते हैं।',
    newHost: (name) => `${name} अब होस्ट हैं`,
    deniedTitle: 'नहीं हो पाया',
    denied: {
      'not-host': 'यह सिर्फ़ होस्ट कर सकता है।',
      'not-private': 'खुले रूम से किसी को हटाया नहीं जा सकता।',
      'need-two': 'काफ़िले के लिए कम से कम दो ऑटो चाहिए।',
      'bad-target': 'वह ड्राइवर अब रूम में नहीं है।',
    },
    hint: {
      dropStopped: 'सवारी उतर रही है…',
      dropHere: 'मंज़िल आ गई! गाड़ी रोको।',
      snackStopped: 'भुक्खड़ भाई स्नैक ले रहे हैं…',
      snackHere: 'खाने का ठेला! यहाँ रोको।',
      photoWait: 'फ़ोटो स्पॉट! पूरी टोली के रुकने का इंतज़ार…',
      photoHere: 'फ़ोटो स्पॉट! यहीं गाड़ी रोको।',
      pickupStopped: 'सवारी बैठ रही है…',
      pickupHere: 'सवारी के पास गाड़ी रोको!',
      pickupNear: 'सवारी पास में है। धीरे चलो और बगल में रोको।',
    },
    photoSign: (label) => `फ़ोटो: ${label}`,
    reconnecting: (name) => `${name} (वापस जुड़ रहा है…)`,
  },

  pause: {
    title: 'चाय ब्रेक',
    sub: 'बाज़ार चलता रहेगा — यह ऑनलाइन रूम है, ट्रैफ़िक नहीं रुकता।',
    graphics: 'ग्राफ़िक्स',
    graphicsAria: 'ग्राफ़िक्स क्वालिटी',
    renderScale: 'रेंडर स्केल',
    inRoom: 'इस रूम में',
    you: 'आप',
    host: 'होस्ट',
    reconnecting: 'वापस जुड़ रहा है',
    sound: 'आवाज़',
    master: 'पूरी आवाज़',
    unmute: 'चालू करो',
    mute: 'बंद करो',
    busesAria: 'अलग-अलग आवाज़',
    buses: { vehicle: 'गाड़ी', effects: 'टक्कर और सिक्के', ambience: 'बाज़ार का माहौल', voice: 'सवारी की आवाज़', meme: 'मीम की आवाज़' },
    controls: 'कंट्रोल',
    keys: {
      gas: 'रेस',
      brake: 'ब्रेक, फिर रिवर्स',
      steer: 'मुड़ना',
      handbrake: 'हैंडब्रेक',
      horn: 'हॉर्न',
      light: 'बत्ती',
      camera: 'कैमरा बदलो',
      lookBack: 'पीछे देखो',
      reset: 'सड़क पर वापस',
      room: 'रूम: दोस्त बुलाओ, काफ़िला',
      mute: 'आवाज़ बंद / चालू',
      pause: 'रुको',
    },
    auto: 'ऑटो',
    camera: (mode) => `कैमरा: ${mode}`,
    cameraModes: { chase: 'पीछे से', close: 'पास से', driver: 'ड्राइवर की सीट' },
    putBack: 'सड़क पर वापस रखो',
    quit: 'खेल छोड़ो',
    resume: 'वापस चलो',
  },

  room: {
    private: 'प्राइवेट रूम',
    open: 'खुला रूम',
    inviteCode: 'इनवाइट कोड',
    codeAria: (spaced) => `इनवाइट कोड ${spaced}`,
    privateText: (max) => `यह कोड दोस्तों को भेजो। बिना कोड कोई नहीं आ सकता। ${max} ड्राइवर तक।`,
    openText: 'इस कोड से दोस्त इसी रूम में आ सकते हैं। यह खुला रूम है, इसलिए अनजान ड्राइवर भी आ सकते हैं।',
    copy: 'इनवाइट लिंक कॉपी करो',
    copied: 'लिंक कॉपी हो गया!',
    manual: 'कॉपी नहीं हो पाया। यह लिंक ख़ुद कॉपी कर लो:',
    drivers: (n, max) => `ड्राइवर (${n}/${max})`,
    you: 'आप',
    host: 'होस्ट',
    reconnecting: 'वापस जुड़ रहा है',
    removeAria: (name) => `${name} को रूम से हटाओ`,
    remove: 'हटाओ',
    confirmRemove: 'पक्का हटाओ?',
    alone: 'अभी आप अकेले हैं। लिंक भेजो, दोस्त यहीं दिखेंगे।',
    convoy: 'काफ़िला',
    drivenTogether: 'साथ चले',
    inGroup: 'टोली में',
    autos: (n, all) => `${n}/${all} ऑटो`,
    groupPhoto: 'ग्रुप फ़ोटो',
    yourEarnings: 'आपकी काफ़िला कमाई',
    end: 'काफ़िला ख़त्म करो',
    hostEnds: (host) => `काफ़िला होस्ट ख़त्म करता है${host ? `: ${host}` : ''}।`,
    pitch: (p) =>
      `साथ चलो, साथ कमाओ। ${p.link} m के अंदर रहकर हर ${p.every} m पर सबको बोनस (दो ऑटो: ₹${p.two}, आठ ऑटो: ₹${p.eight})। नक़्शे पर ${p.spots} फ़ोटो स्पॉट हैं: पूरी टोली वहाँ रुके तो सबको ₹${p.photo}।`,
    noRides: 'काफ़िले के दौरान सवारी नहीं मिलती।',
    start: 'काफ़िला शुरू करो',
    needTwo: 'कम से कम दो ऑटो चाहिए। पहले दोस्त को बुलाओ।',
    hostStarts: (host) => `काफ़िला होस्ट शुरू करता है${host ? `: ${host}` : ''}।`,
    back: 'वापस चलो',
  },

  touch: {
    camera: 'कैमरा',
    light: 'बत्ती',
    reset: 'रीसेट',
    left: 'बाएँ मुड़ो',
    right: 'दाएँ मुड़ो',
    horn: 'हॉर्न',
    handbrakeAria: 'हैंडब्रेक',
    handbrake: 'हैंड',
    brakeAria: 'ब्रेक और रिवर्स',
    brake: 'ब्रेक',
    gasAria: 'रेस दो',
    gas: 'रेस',
  },
};
