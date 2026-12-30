import type { StallKind } from './city.ts';
import { RULES } from './constants.ts';

export type PersonalityId = 'jaldi' | 'neend' | 'pinky' | 'molbhav' | 'chacha' | 'bhukkad';

/**
 * When a passenger speaks. `special` is each personality's signature moment:
 * jaldi: the clock is nearly out · neend: fell into deep sleep · pinky: thrill meter full ·
 * molbhav: agrees to pay the full meter · chacha: changes the destination · bhukkad: got a snack.
 */
export type LineMoment = 'greet' | 'mid' | 'happy' | 'upset' | 'bump' | 'arriveGood' | 'arriveBad' | 'special';

/** Stalls where Bhukkad Bhai can get a snack. */
export const FOOD_STALL_KINDS: readonly StallKind[] = ['chai', 'samosa', 'fruit'];

export interface Personality {
  id: PersonalityId;
  name: string;
  title: string;
  /** What the HUD meter shows for this passenger. */
  meterLabel: string;
  /** One-line hint shown at pickup. */
  hint: string;
  /** Short advice for the start screen's passenger list. */
  tip: string;
  color: string;
  lines: Record<LineMoment, string[]>;
}

/**
 * All dialogue is original, family-friendly Hinglish written for this game.
 * No gaali, no film quotes, no jokes at any community's expense.
 */
export const PERSONALITIES: Record<PersonalityId, Personality> = {
  jaldi: {
    id: 'jaldi',
    name: 'Jaldi Wale Bhaiya',
    title: 'Hamesha late',
    meterLabel: 'Time',
    hint: 'Time khatam hone se pehle pahunchao!',
    tip: 'Ghadi se pehle pahunchao.',
    color: '#e8452c',
    lines: {
      greet: [
        'Bhaiya, jaldi chalo! Train chhoot jayegi!',
        'Chalo chalo chalo! Meeting paanch minute mein hai!',
        'Meter baad mein, pehle gaadi bhagao!',
        'Aaj late hua toh boss chai nahi pilayega!',
        'Baithte hi late ho gaya main. Chalo, bhagao!',
        'Interview hai aaj! Dus minute mein pahuncha do!',
        'Alarm ne dhokha de diya. Ab aap hi sahara ho!',
        'Baatein raste mein, pehle gaadi nikalo!',
      ],
      mid: [
        'Signal ko bolo main late hoon!',
        'Thoda aur tez, bhaiya... bas thoda sa!',
        'Yeh shortcut hai ya picnic ka rasta?',
        'Ghadi dekho, ghadi! Woh bhi bhaag rahi hai!',
        'Kitna door hai? Nahi, mat batao. Bas chalo!',
        'Boss ka phone aa raha hai. Main nahi uthaunga!',
        'Meri ghadi tez hai ya yeh auto dheema?',
        'Late hone ka record aaj nahi todna mujhe!',
      ],
      happy: [
        'Haan! Aise hi chalao, bilkul rocket!',
        'Waah, aaj toh time bhi peeche reh gaya!',
        'Shabaash! Ghadi bhi sharma gayi!',
        'Aise chale toh chai peene ka time bhi bachega!',
        'Bas yahi raftaar! Rukna mat!',
        'Aaj pehli baar main time se aage hoon!',
        'Bhaiya, aap toh ghadi ke dushman nikle!',
        'Kya baat! Sadak khaali, dil halka!',
      ],
      upset: [
        'Arre ruk kyun gaye? Chai baad mein!',
        'Itna dheere toh meri dadi chalti hai... woh bhi paidal!',
        'Ruk gaye? Meri ghadi toh nahi ruki!',
        'Bhaiya, brake se dosti baad mein karna!',
        'Yeh auto hai ya bailgaadi? Chalo na!',
        'Har second ginn raha hoon main. Jaldi!',
        'Kachhua bhi overtake kar gaya, dekha?',
        'Itne mein toh main daud ke pahunch jaata!',
      ],
      bump: [
        'Arre arre! Jaldi bola tha, udna nahi!',
        'Sambhal ke! File gir gayi meri!',
        'Oho! Tiffin ka dhakkan khul gaya!',
        'Takkar ka time nahi hai mere paas!',
        'Tie tedhi ho gayi! Koi nahi, bhagao!',
        'Dhadaam! Ab late bhi, aur baal bhi kharab!',
      ],
      arriveGood: [
        'Waah, time se pehle! Aap toh pilot ho!',
        'Pahunch gaye! Boss ko bolunga aaj main first aaya!',
        'Kamaal! Kal bhi aap hi aana, bhaiya!',
        'Do minute pehle! Aaj chai meri taraf se!',
        'Ghadi haar gayi, hum jeet gaye!',
        'Itni jaldi? Ab office mein baith ke kya karun?',
        'Aapka number de do, roz late hota hoon!',
        'Zabardast! Aaj boss bhi hairaan hoga!',
      ],
      arriveBad: [
        'Late ho gaya... ab bahana sochna padega.',
        'Train toh gayi. Agli baar thoda pankh laga lena.',
        'Meeting khatam, samose bhi khatam. Sab gaya.',
        'Boss ka chehra soch ke hi darr lag raha hai.',
        'Ghadi jeet gayi aaj. Kal dekh lenge.',
        'Agli baar paanch minute pehle niklunga. Shayad.',
      ],
      special: [
        'Bhaiya, time khatam hone wala hai!',
        'Bas kuch second bache hain! Udao, udao!',
        'Ghadi laal ho gayi! Bhaiya, please!',
        'Tik-tik-tik! Mera dil bhi tik-tik kar raha hai!',
        'Ab nahi pahunche toh kabhi nahi! Bhagao!',
        'Aakhri minute! Poori taakat laga do!',
      ],
    },
  },
  neend: {
    id: 'neend',
    name: 'Neend Kumar',
    title: 'Raat bhar jaaga',
    meterLabel: 'Neend',
    hint: 'Aaram se chalao. Horn aur jhatke mana hai!',
    tip: 'Jhatka ya horn — neend toot jayegi.',
    color: '#4a78d6',
    lines: {
      greet: [
        'Bas pahunchne par utha dena...',
        'Bhaiya, dheere chalana. Aankh lag rahi hai...',
        'Raat bhar match dekha. Ab thodi neend...',
        'Jhatka mat dena, sapna toot jayega.',
        'Aaj auto hi mera bistar hai. Shubh raatri...',
        'Uaaah... jamhai pe jamhai. Aaram se chalna.',
        'Horn mat bajana, bas. Baaki sab aapka.',
        'Lori nahi chahiye, bas smooth chalao.',
      ],
      mid: [
        'Zzz... mummy, paanch minute aur...',
        'Zzz... ek plate aur jalebi...',
        'Zzz... khrrr... zzz...',
        'Hmm... auto jhoola jaisa hai... zzz...',
        'Zzz... sir, homework kal pakka...',
        'Zzz... razai mat kheencho...',
        'Mmm... chhutti hai aaj... zzz...',
        'Zzz... alarm band karo koi...',
      ],
      happy: [
        'Zzz... kitni smooth sawari hai...',
        'Mmm... badal pe so raha hoon...',
        'Zzz... naav chal rahi hai... lehrein...',
        'Mmm... jhoole pe hoon... dheere dheere...',
        'Zzz... rui ka gadda... waah...',
        'Hmm... thandi hawa... achha sapna... zzz...',
        'Zzz... yeh driver best hai... zzz...',
        'Mmm... makkhan jaisi sadak... zzz...',
      ],
      upset: [
        'Arre! Kaun hai? Kya hua? Oh... so raha tha.',
        'Horn! Mera sapna! Jalebi haath mein thi!',
        'Bhaiya, neend mein jhatka? Dil dhak se ho gaya!',
        'Haan? Station aa gaya? Nahi? Phir kyun uthaya?',
        'Oye! Sapne mein prize mil raha tha mujhe!',
        'Brake aise? Meri neend seat se gir gayi!',
        'Pee-pee band karo! Kaan mein ghanti baj gayi!',
        'Abhi toh aankh lagi thi... phir khul gayi.',
      ],
      bump: [
        'Aaah! Bhukamp aaya kya?',
        'Uff! Takiya hota toh achha hota!',
        'Hain? Bistar se gir gaya kya main?',
        'Dhadaam! Sapna beech mein hi kat gaya!',
        'Oho! Chappal ud ke aage pahunch gayi!',
        'Kya hila? Main hila ya duniya hili?',
      ],
      arriveGood: [
        'Pahunch gaye? Sapne mein bhi auto hi tha.',
        'Waah, poori neend ho gayi. Yeh lo, tip bhi!',
        'Itni achhi neend toh ghar pe bhi nahi aati!',
        'Aa gaye? Paanch minute aur so loon yahin?',
        'Aapka auto toh chalta-phirta bistar hai!',
        'Ek bhi jhatka nahi! Sapna poora dekha maine.',
        'Taaza ho gaya main. Shukriya, bhaiya!',
        'Kal raat bhi jaagunga, kal bhi aap hi aana!',
      ],
      arriveBad: [
        'Ek jhapki bhi nahi mili... aankhen laal hain.',
        'Neend adhoori reh gayi. Ab office mein soyunga.',
        'Sapna shuru hi nahi hua, safar khatam.',
        'Itne jhatke? Yeh auto tha ya jhunjhuna?',
        'Kaan mein abhi bhi horn baj raha hai...',
        'Jamhai le le ke thak gaya, neend nahi aayi.',
      ],
      special: [
        'Khrrr... zzz... khrrr...',
        'Khrrrr... phewww... khrrrr...',
        'Zzz... haan mummy, doodh pee liya... khrrr...',
        'Khrrr... main udd raha hoon... zzz...',
        'Zzzzz... takiya wapas do... khrrr...',
        'Phewww... zzz... kal chhutti hai... khrrr...',
      ],
    },
  },
  pinky: {
    id: 'pinky',
    name: 'Full Speed Pinky',
    title: 'Speed ki deewani',
    meterLabel: 'Masti',
    hint: 'Tez chalao, par takkar mat maarna!',
    tip: 'Tez chalao, mazaa dilao.',
    color: '#e84a9c',
    lines: {
      greet: [
        'Bhaiya, aaj toh full speed mein chalo!',
        'Yeh auto hai ya rocket? Dikhao zara!',
        'Jhoola jhoolna hai! Chalo chalo!',
        'Meter down, masti on! Bhagao!',
        'Seat kas ke pakad li maine! Ab udao!',
        'Aaj mood hai udne ka! Taiyaar ho?',
        'Sabse tez auto aapka hai na? Sabit karo!',
        'Ready, steady... arre chalo bhi!',
      ],
      mid: [
        'Yahoo! Ek baar aur horn bajao!',
        'Aur tez! Baal udne chahiye!',
        'Woh taxi ko peeche chhodo, bhaiya!',
        'Wheee! Mela wala jhoola yaad aa gaya!',
        'Tez mod pe pet mein gudgudi hoti hai!',
        'Dupatta jhanda ban gaya! Dekho dekho!',
        'Race lagayein us scooter se? Please please!',
        'Meri choti hawa mein naach rahi hai!',
      ],
      happy: [
        'Yahoooo! Yeh hui na baat!',
        'Hawa se baatein! Mazaa aa gaya!',
        'Wooohooo! Pet mein titliyan ud rahi hain!',
        'Aur! Aur! Aise hi! Rukna nahi!',
        'Hawa gaalon ko gudgudi kar rahi hai!',
        'Bhaiya number one! Speed number one!',
        'Udd rahe hain hum! Zameen kahan gayi?',
        'Hahaha! Sab peeche, hum aage!',
      ],
      upset: [
        'Itna dheere? Cycle wale aage nikal gaye!',
        'Bhaiya, so gaye kya? Accelerator dabao!',
        'Bore ho gayi main. Jamhai aa rahi hai!',
        'Chalo na! Ghonghe se race haar jayenge!',
        'Yeh speed hai? Paidal wale haath hila rahe hain!',
        'Masti ka meter zero pe aa gaya, bhaiya!',
        'Itne dheere mein toh hawa bhi nahi lagti!',
        'Kya yaar, jhoola ruk gaya beech mein!',
      ],
      bump: [
        'Oho! Speed haan, dhakka nahi!',
        'Arre! Meri chocolate gir gayi!',
        'Oops! Yeh wala jhatka list mein nahi tha!',
        'Hairband ud gaya! Pakdo pakdo!',
        'Takkar? Nahi nahi, mujhe sirf speed chahiye!',
        'Uff! Poore baal bikhar gaye mere!',
      ],
      arriveGood: [
        'Dobara! Dobara! Kal bhi aap hi aana!',
        'Best ride ever! Paanch star pakke!',
        'Mazaa aa gaya! Sabko bataungi aapke baare mein!',
        'Wow! Mele ke jhoole fail hain iske aage!',
        'Itni jaldi khatam? Ek chakkar aur, please!',
        'Aaj ka din ban gaya! Thank you, bhaiya!',
        'Baal uljhe, dil khush! Full paisa vasool!',
        'Aap toh speed ke raja ho! Phir milenge!',
      ],
      arriveBad: [
        'Bas? Itni boring ride? Hmph.',
        'Agli baar thoda josh laana, bhaiya.',
        'Isse tez toh mera jhoola chalta hai.',
        'Ek bhi wheee nahi nikla mere munh se.',
        'Ride thi ya intezaar? Samajh nahi aaya.',
        'Mazaa kam, dhakke zyada. Dil nahi bhara.',
      ],
      special: [
        'Yeh hui na full speed!',
        'Yahoooooo! Masti meter phat gaya!',
        'Best! Day! Ever! Rukna mat, bhaiya!',
        'Main udd rahi hoon! Koi photo kheencho!',
        'Hahaha! Itni khushi sambhal nahi rahi!',
        'Full masti! Dil dhol baja raha hai!',
      ],
    },
  },
  molbhav: {
    id: 'molbhav',
    name: 'Mol-Bhav Master',
    title: 'Har cheez mein discount',
    meterLabel: 'Bhaav',
    hint: 'Aaram se chalao, toh poora meter dega. Jhatke par bhaav girta hai!',
    tip: 'Smooth chalao, tabhi poora kiraya.',
    color: '#c98a1b',
    lines: {
      greet: [
        'Meter se nahi, thoda kam mein chalo!',
        'Meter ka aadhe se thoda zyada. Bas, final!',
        'Itna kiraya? Aadhe se thoda upar, bas!',
        'Roz ka customer hoon, discount toh banta hai!',
        'Pehle bhaav bolo, phir baithunga. Achha, baith gaya.',
        'Meter tez bhaagta hai aapka. Main kam dunga!',
        'Thok mein sawari karta hoon, rate kam lagao!',
        'Achhe customer ko chhoot milti hai. Main achha hoon!',
      ],
      mid: [
        'Itna smooth chalaoge toh tip deni padegi...',
        'Sabzi wale se dhaniya free leta hoon main!',
        'Pichhle auto wale ne toh chhoot bhi di thi!',
        'Meter itna tez kyun ghoom raha hai, bhaiya?',
        'Mol-bhav kala hai, aur main kalakaar!',
        'Chillar hai na aapke paas? Mere paas nahi hai.',
        'Dukaan wale mujhe dekh ke shutter gira dete hain!',
        'Hawa free hai na? Ya uska bhi meter hai?',
      ],
      happy: [
        'Achha chalate ho. Thoda aur de dunga.',
        'Theek hai, paanch rupaye badha diye. Bas!',
        'Smooth hai... chalo, bhaav thoda badha deta hoon.',
        'Hmm, bura nahi. Bhaav thoda upar gaya.',
        'Aise hi chalao, jeb dheere dheere khul rahi hai.',
        'Dil nahi maanta, par thoda aur dunga.',
        'Achha baba, das rupaye aur. Ab mat maangna!',
        'Mera bhaav badh raha hai, yeh roz nahi hota!',
      ],
      upset: [
        'Aise chalaoge toh aadha hi dunga!',
        'Ek aur jhatka, aur das rupaye kam!',
        'Brake pe brake? Bhaav gir raha hai, dekh lo!',
        'Hisaab likh raha hoon. Har jhatka minus mein!',
        'Itna hilaoge toh chillar mein niptaunga!',
        'Offer wapas le loon kya? Sambhal ke chalao!',
        'Meri jeb ki zip band ho rahi hai, bhaiya!',
        'Sawari hai ya jhoola? Paise kat-te ja rahe hain!',
      ],
      bump: [
        'Arre! Is jhatke ke paise kaatunga!',
        'Takkar! Ab toh pakka discount banta hai!',
        'Oho! Mera batua seat ke neeche gaya!',
        'Dhakka free mein mila? Phir kiraya bhi kam!',
        'Sikke bikhar gaye! Ginne mein time lagega!',
        'Yeh takkar bill mein jodun ya ghataun?',
      ],
      arriveGood: [
        'Theek hai, theek hai, yeh lo. Chillar rakh lo.',
        'Yeh lo poore paise. Deal achhi rahi!',
        'Aaj pehli baar poora de ke bhi khush hoon!',
        'Sasta nahi tha, par sawari badhiya thi!',
        'Kya sauda tha! Dono ka fayda. Yeh lo!',
        'Paisa vasool ride. Rasid mat dena, bharosa hai!',
        'Lo ji, gin lo. Ek rupaya zyada hi hoga!',
        'Aap jeete, meri jeb haari. Par mazaa aaya!',
      ],
      arriveBad: [
        'Itne jhatke? Itna hi milega.',
        'Jhatke gine maine. Utne paise kam!',
        'Yeh lo aadha. Baaki brake kha gaya.',
        'Ride kachchi thi, toh paise bhi kachche.',
        'Takkar ka discount khud kaat liya maine.',
        'Smooth chalate toh poora deta. Sach mein!',
      ],
      special: [
        'Chalo, poora meter dunga. Khush?',
        'Haar gaya main! Poora meter, ek paisa kam nahi!',
        'Itni smooth ride? Theek hai, meter jeet gaya!',
        'Zindagi mein pehli baar: poora kiraya dunga!',
        'Bas bas, maan gaya! Jo meter bole, wahi!',
        'Mera record toota. Poore paise pakke!',
      ],
    },
  },
  chacha: {
    id: 'chacha',
    name: 'Confused Chacha',
    title: 'Pata bhool gaye',
    meterLabel: 'Sabr',
    hint: 'Manzil badal sakti hai. Shaanti se naye raste par mudo.',
    tip: 'Manzil badlegi. Ghabrao mat, mud jao.',
    color: '#7a9a3a',
    lines: {
      greet: [
        'Bhaiya, yeh road kahan jaata hai?',
        'Beta, pata is parchi pe tha... parchi kahan gayi?',
        'Chalo beta! Kahan? Woh raste mein batata hoon.',
        'Neeli building ke paas jaana hai. Ya peeli thi?',
        'Namaste beta! Pehle chalo, pata mil hi jayega.',
        'Bade ped wali gali mein jaana hai. Shayad.',
        'Chashma mil jaye toh pata padh ke batata hoon!',
        'Auto khaali hai? Badhiya! Jaana... kahan tha?',
      ],
      mid: [
        'Shayad yahin kahin tha... ya shayad nahi.',
        'Yeh dukaan pehle yahan nahi thi. Ya thi?',
        'Chashma kahan gaya? Oh, sir pe hi toh hai!',
        'Sab galiyan ek jaisi lagti hain mujhe, beta.',
        'Pata jeb mein tha... par kaunsi jeb mein?',
        'Us mod pe ek kutta baitha tha. Wahi nishaani hai!',
        'Naksha ulta pakda tha maine. Ab samjha!',
        'Ghar se nikla toh pata tha. Raste mein kho gaya!',
      ],
      happy: [
        'Haan haan, yahi rasta lag raha hai!',
        'Yeh ped pehchana! Sahi ja rahe hain, beta!',
        'Bilkul theek! Yeh gali jaani-pehchaani hai.',
        'Waah beta, aapko toh mujhse zyada pata hai!',
        'Haan, yahi wala mod tha! Shabaash!',
        'Ab samajh aaya, isi taraf toh hai!',
        'Sahi disha! Dil keh raha hai, paas hi hain.',
        'Yeh khamba dekha hai maine. Chalte raho!',
      ],
      upset: [
        'Arre, hum toh ulti taraf ja rahe hain!',
        'Beta, yeh rasta toh anjaana lag raha hai.',
        'Nahi nahi, idhar nahi! Udhar tha shayad!',
        'Hum door ja rahe hain, aisa lag raha hai.',
        'Yeh ilaaka toh maine kabhi dekha hi nahi!',
        'Ghoom ke wapas chalein? Galat taraf aa gaye.',
        'Mera sabr chhota ho raha hai, beta. Mud jao!',
        'Ruko ruko, manzil toh peeche reh gayi!',
      ],
      bump: [
        'Oho! Chashma hil gaya!',
        'Arre! Chashma naak se fisal gaya!',
        'Uff! Parchi haath se ud gayi!',
        'Sambhal ke, beta! Topi tedhi ho gayi.',
        'Arre baap re! Thaila ulat gaya saara!',
        'Hain? Kya takraya? Chashma dhoondhne do!',
      ],
      arriveGood: [
        'Yahi toh tha! Shayad.',
        'Pahunch gaye! Dekha, mujhe pata tha. Thoda thoda.',
        'Yahi hai, yahi hai! Jeete raho, beta!',
        'Itna ghumaya maine, phir bhi muskura rahe ho!',
        'Arre waah, darwaza bhi wahi hai! Shukriya!',
        'Aap na hote toh main abhi bhi dhoondh raha hota!',
        'Sahi jagah! Aur chashma bhi mil gaya, jeb mein tha!',
        'Bade sabr wale ho, beta. Khush raho!',
      ],
      arriveBad: [
        'Pahunch toh gaye... par sir ghoom gaya.',
        'Itne chakkar! Ab yeh jagah bhi ajeeb lag rahi hai.',
        'Aa toh gaye, par sabr raste mein hi gir gaya.',
        'Agli baar naksha saath laaunga. Pakka.',
        'Poora sheher ghoom liya, tab jaake pahunche!',
        'Rasta lamba ho gaya. Galti aadhi meri, aadhi aapki!',
      ],
      special: [
        'Arre ruko! Wahan nahi, kahin aur jaana tha!',
        'Beta, maaf karna! Pata toh doosra tha!',
        'Oho, parchi mil gayi! Jagah alag likhi hai!',
        'Ek minute! Woh nahi, doosri wali jagah thi!',
        'Chashma lagaya toh dikha: pata galat padha tha!',
        'Arre haan! Wahan toh kal jaana tha. Aaj kahin aur!',
      ],
    },
  },
  bhukkad: {
    id: 'bhukkad',
    name: 'Bhukkad Bhai',
    title: 'Hamesha bhookh',
    meterLabel: 'Bhookh',
    hint: 'Raste mein chai, samosa ya phal ke thele par roko!',
    tip: 'Raste mein khaane ke thele par roko.',
    color: '#e07b1f',
    lines: {
      greet: [
        'Raste mein ek samosa shop rok dena!',
        'Chalo! Par raste mein nashta zaroori hai!',
        'Nashta kiya tha, par woh ek ghanta pehle tha!',
        'Kahin chai ka thela dikhe toh bata dena!',
        'Khaali pet safar nahi hota mujhse, bhaiya!',
        'Manzil baad mein, pehle kuch chatpata!',
        'Phal wala dikhe toh rokna, kela lena hai!',
        'Meter ke saath meri bhookh bhi chalu ho gayi!',
      ],
      mid: [
        'Khushboo aa rahi hai... wahi rok do!',
        'Samosa gol kyun nahi hota? Sochne wali baat hai.',
        'Chai ke bina din adhoora, samose ke bina shaam!',
        'Woh dekho, thela! Nahi? Mujhe laga thela hai.',
        'Naak keh rahi hai, paas mein kuch tal raha hai!',
        'Hari chutney ya laal? Dono! Sawaal hi galat hai.',
        'Tiffin laya tha, par woh ghar pe hi kha liya.',
        'Adrak wali chai ki yaad aa rahi hai, bhaiya...',
      ],
      happy: [
        'Pet khush toh main khush!',
        'Waah, thele ki taraf! Aap dil ki baat samajhte ho!',
        'Sahi ja rahe ho! Khushboo paas aa rahi hai!',
        'Bhaiya, aap toh mere pet ke dost nikle!',
        'Mazaa aa raha hai! Bas ek chai aur ho jaye.',
        'Aise driver ko toh main samosa khilaunga!',
        'Achhi sawari aur achha khaana, aur kya chahiye!',
        'Swaad aa gaya safar mein! Chalte raho!',
      ],
      upset: [
        'Pet mein chuhe daud rahe hain, bhaiya!',
        'Arre! Thela nikal gaya! Peeche dekho, peeche!',
        'Samose ki dukaan chhod di? Yeh kya kiya!',
        'Pet se awaazein aa rahi hain. Suna aapne?',
        'Chai! Chai! Bas ek cup, bhaiya, rok do!',
        'Ab toh seat bhi samosa dikh rahi hai mujhe!',
        'Itni bhookh mein rasta bhi lamba lagta hai!',
        'Woh phal wala haath hila raha tha! Ruke kyun nahi?',
      ],
      bump: [
        'Arre! Meri chutney gir jaati!',
        'Oho! Jeb wali toffee uchhal gayi!',
        'Sambhal ke! Chai hoti toh chhalak jaati!',
        'Arre arre! Namkeen ka packet khul gaya!',
        'Uff! Kela pichak gaya thaile mein!',
        'Takkar se pet nahi bharta, bhaiya!',
      ],
      arriveGood: [
        'Pet bhi khush, main bhi khush!',
        'Khaana bhi mila, manzil bhi! Aap kamaal ho!',
        'Nashta andar, main bahar. Shukriya, bhaiya!',
        'Aisi sawari roz mile, chai ke saath!',
        'Paanch star! Ek star chutney ke liye alag se!',
        'Agli baar bhi wahi thela, wahi auto!',
        'Mann bhar gaya, pet bhi. Yeh lo, inaam!',
        'Swaad yaad rahega, aur aap bhi!',
      ],
      arriveBad: [
        'Bina khaaye pahuncha diya? Dil toot gaya.',
        'Pahunch gaya, par pet abhi bhi raste mein hai.',
        'Ek chai bhi nahi? Yeh safar feeka raha.',
        'Itne thele nikle, ek pe bhi nahi roka!',
        'Ab yahan khaana dhoondhna padega. Hmph.',
        'Bhookha aaya, bhookha utra. Yaad rakhunga!',
      ],
      special: [
        'Waah! Garma-garam! Chalo ab.',
        'Aaha! Pehla niwala sabse meetha hota hai!',
        'Mil gaya! Ab duniya achhi lag rahi hai!',
        'Chatkara! Bhaiya, aap bhi chakh lo thoda!',
        'Pet ne taali bajayi! Ab chalo aaram se.',
        'Kya swaad hai! Rokne ka shukriya, bhaiya!',
      ],
    },
  },
};

export const PERSONALITY_IDS = Object.keys(PERSONALITIES) as PersonalityId[];

/** Fare from the shortest route length, in coins. */
export function fareFor(routeLength: number): number {
  return Math.round(RULES.baseFare + (routeLength / 100) * RULES.farePer100m);
}

/** Tip is fare x (satisfaction - 50) / 100 when satisfaction is above 50. */
export function tipFor(fare: number, satisfaction: number): number {
  return satisfaction > 50 ? Math.round((fare * (satisfaction - 50)) / 100) : 0;
}

/** 1 to 5 stars in steps of 20 satisfaction. */
export function starsFor(satisfaction: number): number {
  return Math.max(1, Math.min(5, Math.ceil(satisfaction / 20)));
}

export function xpFor(stars: number): number {
  return stars * 10;
}

/** Seconds allowed for an impatient passenger: an average of 25 km/h plus a short grace period. */
export function timeLimitFor(routeLength: number): number {
  return Math.round(routeLength / (25 / 3.6) + 12);
}

export function clampSatisfaction(v: number): number {
  return Math.max(0, Math.min(100, v));
}
