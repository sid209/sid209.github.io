'use strict';

const CATEGORIES = ['India', 'Politics', 'World', 'Business', 'Technology', 'Entertainment', 'Sports', 'Viral'];

const RULES = [
  {
    category: 'Sports',
    patterns: [
      /sport/, /football/, /cricket/, /boxing/, /athletics/, /tennis/, /rugby/, /golf/,
      /nba|nfl|f1 |formula|formula-1/, /soccer/, /hockey/, /cycling/, /basketball/, /baseball/,
      /championship|premier league|super league|world cup|grand slam|olympic|t20|ipl\b/,
      // Hindi / Marathi (Devanagari)
      /खेल/, /क्रिकेट/, /फुटबॉल/, /हॉकी/, /टेनिस/, /कुश्ती/, /ओलंपिक/, /बॉक्सिंग/, /आईपीएल/, /कबड्डी/, /एथलेटिक्स/,
      /खेळ/, /कबड्डी/,
      // Gujarati
      /ક્રિકેટ/, /રમત/, /ફૂટબોલ/, /હોકી/, /ઑલિમ્પિક/,
      // Tamil
      /கிரிக்கெட்/, /விளையாட்டு/, /கால்பந்து/, /ஹாக்கி/, /ஒலிம்பிக்/,
      // Telugu
      /క్రికెట్/, /క్రీడ/, /ఫుట్‌బాల్/, /హాకీ/, /ఒలింపిక్/,
      // Bengali
      /ক্রিকেট/, /খেলা/, /ফুটবল/, /হকি/, /অলিম্পিক/,
      // Odia
      /କ୍ରିକେଟ୍/, /ଖେଳ/, /ଫୁଟବଲ୍/, /ହକି/, /ଅଲିମ୍ପିକ୍/,
      // Kannada
      /ಕ್ರಿಕೆಟ್/, /ಕ್ರೀಡೆ/, /ಫುಟ್‌ಬಾಲ್/, /ಹಾಕಿ/, /ಒಲಿಂಪಿಕ್/,
    ],
  },
  {
    category: 'India',
    patterns: [
      /\bindia\b/, /\bindian\b/, /west bengal/, /delhi/, /mumbai/, /bengal/, /kolkata/, /chennai/,
      /hyderabad/, /bangalore/, /pune/, /noida/, /asansol/, /bhilai/, /bjp/, /bhartiya/,
      /modi/, /narendra/, /rahul/, /mamata/, /tamil/, /gujarat/, /maharashtra/, /bihar/, /kerala/,
      /india's/, /rajasthan/, /uttar/, /delhi ncr/, /srinagar/, /jammu/, /kargil/, /delhi/,
      /sri lanka/, /bangladesh/, /west bengal/, /karnataka/, /telangana/, /assam/, /gujarat/,
      // Hindi / Marathi (Devanagari)
      /भारत/, /दिल्ली/, /मुंबई/, /कोलकाता/, /चेन्नई/, /बेंगलुरु/, /पश्चिम बंगाल/, /उत्तर प्रदेश/, /बिहार/, /गुजरात/, /महाराष्ट्र/, /कश्मीर/, /पंजाब/,
      /महाराष्ट्र/, /पुणे/, /नागपूर/, /ठाणे/,
      // Gujarati
      /ભારત/, /દિલ્હી/, /મુંબઈ/, /ગુજરાત/, /અમદાવાદ/, /સુરત/, /વડોદરા/,
      // Tamil
      /இந்தியா/, /டெல்லி/, /மும்பை/, /தமிழ்நாடு/, /சென்னை/, /பெங்களூரு/, /கேரளா/,
      // Telugu
      /భారత/, /ఢిల్లీ/, /ముంబై/, /తెలంగాణ/, /హైదరాబాద్/, /ఆంధ్ర/, /విజయవాడ/,
      // Bengali
      /ভারত/, /দিল্লি/, /কলকাতা/, /মুম্বাই/, /পশ্চিমবঙ্গ/, /বাংলাদেশ/,
      // Odia
      /ଭାରତ/, /ଦିଲ୍ଲୀ/, /ଓଡ଼ିଶା/, /ଭୁବନେଶ୍ୱର/, /ମୁମ୍ବାଇ/,
      // Kannada
      /ಭಾರತ/, /ದೆಹಲಿ/, /ಬೆಂಗಳೂರು/, /ಕರ್ನಾಟಕ/, /ಮುಂಬೈ/, /ಮೈಸೂರು/,
    ],
  },
  {
    category: 'Business',
    patterns: [
      /\bbusiness\b/, /\bmarket/, /\bstock/, /\beconom/, /\btrade/, /\bbank/, /finance/,
      /inflation/, /\boil\b/, /\bgld\b/, /currency/, /\bcrypto/, /\bstartup/, /investment/,
      /nasdaq|sensex|dow\b/, /\bprofit/, /\brevenue/, /\byield/, /\bmerger/, /acquisition/,
      /\bcompany\b/, /wall street/, /per cent/, /\bprofits\b/, /\bstake/, /\bloans\b/, /\btax/,
      // Hindi / Marathi (Devanagari)
      /कारोबार/, /व्यापार/, /बाजार/, /शेयर/, /अर्थव्यवस्था/, /मुद्रास्फीति/, /निवेश/, /ट्रेड डील/, /टैरिफ/, /रुपये/, /डॉलर/, /बजट/,
      /व्यवसाय/, /शेअर/, /गुंतवणूक/, /अर्थसंकल्प/,
      // Gujarati
      /વ્યાપાર/, /બજાર/, /શેર/, /અર્થવ્યવસ્થા/, /રોકાણ/, /રૂપિયા/,
      // Tamil
      /வணிகம்/, /சந்தை/, /பங்கு/, /பொருளாதாரம்/, /முதலீடு/, /ரூபாய்/,
      // Telugu
      /వ్యాపార/, /మార్కెట్/, /స్టాక్/, /ఆర్థిక/, /పెట్టుబడి/, /రూపాయి/,
      // Bengali
      /ব্যবসা/, /বাজার/, /শেয়ার/, /অর্থনীতি/, /বিনিয়োগ/, /রুপি/,
      // Odia
      /ବ୍ୟବସାୟ/, /ବଜାର/, /ଅର୍ଥନୀତି/, /ବିନିଯୋଗ/, /ଟଙ୍କା/,
      // Kannada
      /ವ್ಯಾಪಾರ/, /ಮಾರುಕಟ್ಟೆ/, /ಷೇರು/, /ಆರ್ಥಿಕ/, /ಹೂಡಿಕೆ/, /ರೂಪಾಯಿ/,
    ],
  },
  {
    category: 'Technology',
    patterns: [
      /\bai\b/, /artificial intelligence/, /\btech/, /technology/, /software/, /\bchip/,
      /data centre/, /computer/, /gadget/, /cyber/, /security breach/, /robot/, /\bspace/,
      /satellite/, /\btesla\b/, /\bmeta\b/, /\bepsilon\b/, /openai|chatgpt|gemini|claude/i,
      /\bapple\b/, /\bgoogle\b/, /microsoft/, /\bnvidia\b/, /\bphone\b/, /app store/, /ai chips/,
      /\binternet\b/, /\bweb\b/, /video game/, /\bdrones\b/, /\bquantum\b/, /\b5g\b/,
      // Hindi / Marathi (Devanagari)
      /तकनीक/, /टेक्नोलॉजी/, /कृत्रिम बुद्धिमत्ता/, /स्मार्टफोन/, /इंटरनेट/, /साइबर/, /कंप्यूटर/, /मोबाइल ऐप/, /वीडियो गेम/,
      /तंत्रज्ञान/, /कृत्रिम बुद्धिमत्ता/, /स्मार्टफोन/, /इंटरनेट/,
      // Gujarati
      /ટેકનોલોજી/, /સ્માર્ટફોન/, /ઇન્ટરનેટ/, /કૃત્રિમ બુદ્ધિ/, /કમ્પ્યુટર/,
      // Tamil
      /தொழில்நுட்பம்/, /ஸ்மார்ட்போன்/, /இணையம்/, /செயற்கை நுண்ணறிவு/, /கணினி/,
      // Telugu
      /టెక్నాలజీ/, /స్మార్ట్‌ఫోన్/, /ఇంటర్నెట్/, /కృత్రిమ మేధస్సు/, /కంప్యూటర్/,
      // Bengali
      /প্রযুক্তি/, /স্মার্টফোন/, /ইন্টারনেট/, /কৃত্রিম বুদ্ধিমত্তা/, /কম্পিউটার/,
      // Odia
      /ପ୍ରଯୁକ୍ତି/, /ସ୍ମାର୍ଟଫୋନ୍/, /ଇଣ୍ଟରନେଟ୍/, /କମ୍ପ୍ୟୁଟର/,
      // Kannada
      /ತಂತ್ರಜ್ಞಾನ/, /ಸ್ಮಾರ್ಟ್‌ಫೋನ್/, /ಇಂಟರ್ನೆಟ್/, /ಕೃತಕ ಬುದ್ಧಿಮತ್ತೆ/, /ಕಂಪ್ಯೂಟರ್/,
    ],
  },
  {
    category: 'Entertainment',
    patterns: [
      /\bfilm/, /movie/, /cinema/, /bollywood/, /\btv\b/, /television/, /\btv\b/, /\bconcert/,
      /album/, /\bmusic/, /singer/, /\bsong/, /\bactor/, /actress/, /\bactors\b/, /celebrity/,
      /box office/, /grammy/, /theatre/, /\bpoetry/, /\bbook\b/, /exhibition/, 
      /\bstar\b/, /discs/, /presenter/, /presenters/, /chart/, /dance/, /fashion/, /opera/,
      /gallery/, /award show/, /comedy/, /stand-up/, /headliner/, /streaming/, /museum/,
      /\bflix\b/i, /\bsongs\b/, /cinema\b/, /\bmovies\b/, /\bsongs\b/,
      // Hindi / Marathi (Devanagari)
      /मनोरंजन/, /फिल्म/, /बॉलीवुड/, /अभिनेता/, /अभिनेत्री/, /गाना/, /संगीत/, /वेब सीरीज/, /टीवी शो/, /अवार्ड/,
      /चित्रपट/, /बॉलिवूड/, /अभिनेता/, /अभिनेत्री/, /गाणं/, /संगीत/,
      // Gujarati
      /મનોરંજન/, /ફિલ્મ/, /સિનેમા/, /બોલિવૂડ/, /ગીત/, /સંગીત/,
      // Tamil
      /பொழுதுபோக்கு/, /திரைப்படம்/, /சினிமா/, /கோலிவுட்/, /நடிகர்/, /பாடல்/,
      // Telugu
      /వినోదం/, /సినిమా/, /టాలీవుడ్/, /నటుడు/, /పాట/, /సంగీతం/,
      // Bengali
      /বিনোদন/, /সিনেমা/, /বলিউড/, /টালিউড/, /অভিনেতা/, /গান/,
      // Odia
      /ମନୋରଞ୍ଜନ/, /ସିନେମା/, /ଓଲିଉଡ୍/, /ଅଭିନେତା/, /ଗୀତ/,
      // Kannada
      /ಮನರಂಜನೆ/, /ಸಿನಿಮಾ/, /ಚಲನಚಿತ್ರ/, /ಸ್ಯಾಂಡಲ್ವುಡ್/, /ನಟ/, /ಹಾಡು/,
    ],
  },
  {
    category: 'Politics',
    patterns: [
      /\bpolitical/, /\bparliament/, /\bgovernment/, /\belection/, /\bpolicy\b/, /\bminister/,
      /\bregime\b/, /\bpresident/, /\bprime minister/, /\bcabinet/, /\bg20\b/, /\bsummit\b/,
      /\bwar\b/, /\bconflict\b/, /\bdiplomat/, /\bpasssport/, /\bimmigration/, /\bsoldier/, /\barmy\b/,
      /\bcourt\b/, /\blaw\b/, /\blegal/, /\bviolence/, /\bceasefire\b/, /\bcrash\b/,
      /\bprotest/, /\bcourt\b/, /\blaw\b/,
      // Hindi / Marathi (Devanagari)
      /राजनीति/, /सरकार/, /चुनाव/, /संसद/, /मंत्री/, /राष्ट्रपति/, /विपक्ष/, /गठबंधन/, /विधानसभा/, /लोकसभा/, /नीति/,
      /राजकारण/, /निवडणूक/, /मंत्री/, /विधानसभा/, /लोकसभा/,
      // Gujarati
      /રાજકારણ/, /સરકાર/, /ચૂંટણી/, /સંસદ/, /મંત્રી/, /વિધાનસભા/,
      // Tamil
      /அரசியல்/, /தேர்தல்/, /அரசு/, /மந்திரி/, /நாடாளுமன்றம்/, /சட்டமன்றம்/,
      // Telugu
      /రాజకీయ/, /ఎన్నిక/, /ప్రభుత్వ/, /మంత్రి/, /పార్లమెంట్/, /అసెంబ్లీ/,
      // Bengali
      /রাজনীতি/, /নির্বাচন/, /সরকার/, /মন্ত্রী/, /সংসদ/, /বিধানসভা/,
      // Odia
      /ରାଜନୀତି/, /ନିର୍ବାଚନ/, /ସରକାର/, /ମନ୍ତ୍ରୀ/, /ବିଧାନସଭା/,
      // Kannada
      /ರಾಜಕೀಯ/, /ಚುನಾವಣೆ/, /ಸರ್ಕಾರ/, /ಮಂತ್ರಿ/, /ವಿಧಾನಸಭೆ/, /ಸಂಸತ್ತು/,
    ],
  },
  // Weakest signal last: "viral" should not override a specific topic, but
  // viral-topic blogs fall back to this category via their feed default.
  {
    category: 'Viral',
    patterns: [
      /\bviral\b/, /goes viral/, /\bmeme/, /\btrending\b/, /internet reacts/, /hilarious/,
      /\bprank/, /tiktok/, /instagram reel/, /\breddit\b/, /you won't believe/, /heartwarming/,
      /\badorable\b/, /cat video/, /dog video/, /watch: /, /caught on camera/, /social media/,
      // Hindi / Marathi (Devanagari)
      /वायरल/, /मीम/, /मजेदार/, /ट्रेंडिंग/, /व्हायरल/,
      // Gujarati
      /વાયરલ/, /મીમ/,
      // Tamil
      /வைரல்/, /மீம்/,
      // Telugu
      /వైరల్/, /మీమ్/,
      // Bengali
      /ভাইরাল/, /মিম/,
      // Odia
      /ଭାଇରାଲ/, /ମିମ୍/,
      // Kannada
      /ವೈರಲ್/, /ಮೀಮ್/,
    ],
  },
];

/** Strip URLs/odd tokens for keyword matching. */
function normalize(text) {
  return String(text || '').toLowerCase();
}

function classify({ title = '', description = '', sourceDefault = 'World', url = '' }) {
  const text = normalize(`${title} ${description}`);
  const urlLower = normalize(url);

  for (const rule of RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.test(text)) return rule.category;
    }
  }

  // Sports/business/tech feeds dominate their namespace — use default
  if (['Sports', 'Business', 'Technology'].includes(sourceDefault)) return sourceDefault;
  if (/\/sport\//.test(urlLower)) return 'Sports';
  if (/\/business\//.test(urlLower)) return 'Business';
  if (/\/technology\//.test(urlLower)) return 'Technology';
  return sourceDefault || 'World';
}

/** Also classify India-ish stories even when the feed says World (BBC World items). */
function classifyindia(title, description, sourceUrl) {
  const text = normalize(`${title} ${description}`);
  const indiaPatterns = RULES.find((r) => r.category === 'India').patterns;
  return indiaPatterns.some((p) => p.test(text));
}

module.exports = { CATEGORIES, classify, classifyindia, RULES };
