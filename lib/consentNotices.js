// Consent purposes, notice texts and screen labels in English, Hindi and Gujarati.
// No imports, so lib/consent.selfcheck.js runs on plain node.
// DRAFT WORDING: needs legal review, and a native-speaker check of the Hindi and Gujarati, before launch.

/** Change this whenever any notice text changes. Each consent record stores the version the donor saw. */
export const NOTICE_VERSION = "2026-12-v1";

export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "gu", label: "ગુજરાતી" }
];

/** `required` purposes must be granted to register as a donor. The rest are always optional. */
export const PURPOSES = {
  personal_data: { required: true },
  health_card: { required: false },
  camp_invites: { required: false },
  analytics: { required: false }
};

export const PURPOSE_IDS = Object.keys(PURPOSES);

export const NOTICES = {
  personal_data: {
    en: {
      title: "Use of my personal information",
      text: "BloodBond will store and use my name, contact details, age, weight, blood group and location to run the blood donor service: to show me to blood banks and hospitals that need my blood group, to contact me about blood requests and donations, and to keep a record of my donations. Blood banks and hospitals may see my contact details, and every time they do, it is recorded and I can see it. I can withdraw this consent at any time. Withdrawing it means I am asking for my data to be deleted."
    },
    hi: {
      title: "मेरी व्यक्तिगत जानकारी का उपयोग",
      text: "ब्लडबॉन्ड रक्तदाता सेवा चलाने के लिए मेरा नाम, संपर्क विवरण, आयु, वज़न, रक्त समूह और स्थान सहेजेगा और उपयोग करेगा: मेरे रक्त समूह की ज़रूरत वाले ब्लड बैंकों और अस्पतालों को मुझे दिखाने के लिए, रक्त अनुरोधों और दान के बारे में मुझसे संपर्क करने के लिए, और मेरे दान का रिकॉर्ड रखने के लिए। ब्लड बैंक और अस्पताल मेरा संपर्क विवरण देख सकते हैं, और जब भी वे देखते हैं तो उसका रिकॉर्ड बनता है और मैं उसे देख सकता/सकती हूँ। मैं कभी भी यह सहमति वापस ले सकता/सकती हूँ। सहमति वापस लेने का अर्थ है कि मैं अपना डेटा हटाने का अनुरोध कर रहा/रही हूँ।"
    },
    gu: {
      title: "મારી અંગત માહિતીનો ઉપયોગ",
      text: "બ્લડબોન્ડ રક્તદાતા સેવા ચલાવવા માટે મારું નામ, સંપર્ક વિગતો, ઉંમર, વજન, રક્ત જૂથ અને સ્થાન સાચવશે અને વાપરશે: મારા રક્ત જૂથની જરૂર હોય તેવી બ્લડ બેંકો અને હોસ્પિટલોને મને બતાવવા માટે, રક્ત વિનંતીઓ અને દાન અંગે મારો સંપર્ક કરવા માટે, અને મારા દાનનો રેકોર્ડ રાખવા માટે. બ્લડ બેંકો અને હોસ્પિટલો મારી સંપર્ક વિગતો જોઈ શકે છે, અને જ્યારે પણ તેઓ જુએ છે ત્યારે તેની નોંધ થાય છે અને હું તે જોઈ શકું છું. હું ગમે ત્યારે આ સંમતિ પાછી ખેંચી શકું છું. સંમતિ પાછી ખેંચવાનો અર્થ એ છે કે હું મારો ડેટા કાઢી નાખવાની વિનંતી કરું છું."
    }
  },
  health_card: {
    en: {
      title: "Keeping my health readings",
      text: "BloodBond may keep the health readings taken when I donate (haemoglobin, blood pressure, pulse and weight) so I can see them on my donor health card. Only I and the blood centre where I donated can see them. Test results that need counselling are never shown in the app."
    },
    hi: {
      title: "मेरी स्वास्थ्य रीडिंग सहेजना",
      text: "रक्तदान के समय ली गई मेरी स्वास्थ्य रीडिंग (हीमोग्लोबिन, रक्तचाप, नाड़ी और वज़न) ब्लडबॉन्ड सहेज सकता है ताकि मैं उन्हें अपने रक्तदाता स्वास्थ्य कार्ड पर देख सकूँ। इन्हें केवल मैं और जिस ब्लड सेंटर में मैंने रक्तदान किया वही देख सकते हैं। जिन जाँच परिणामों में परामर्श की ज़रूरत होती है, उन्हें ऐप में कभी नहीं दिखाया जाता।"
    },
    gu: {
      title: "મારા આરોગ્ય રીડિંગ સાચવવા",
      text: "રક્તદાન સમયે લેવાયેલા મારા આરોગ્ય રીડિંગ (હિમોગ્લોબિન, બ્લડ પ્રેશર, નાડી અને વજન) બ્લડબોન્ડ સાચવી શકે છે, જેથી હું તે મારા રક્તદાતા આરોગ્ય કાર્ડ પર જોઈ શકું. તે ફક્ત હું અને જે બ્લડ સેન્ટરમાં મેં રક્તદાન કર્યું તે જ જોઈ શકે છે. જે પરીક્ષણ પરિણામોમાં પરામર્શની જરૂર હોય તે એપમાં ક્યારેય બતાવવામાં આવતા નથી."
    }
  },
  camp_invites: {
    en: {
      title: "Blood donation camp invitations",
      text: "BloodBond may use my contact details to invite me to blood donation camps near me and to remind me about a slot I booked. I can say no and still use everything else."
    },
    hi: {
      title: "रक्तदान शिविर के निमंत्रण",
      text: "ब्लडबॉन्ड मेरे पास के रक्तदान शिविरों में मुझे आमंत्रित करने और मेरे बुक किए स्लॉट की याद दिलाने के लिए मेरा संपर्क विवरण उपयोग कर सकता है। मैं मना कर सकता/सकती हूँ और बाकी सब कुछ फिर भी उपयोग कर सकता/सकती हूँ।"
    },
    gu: {
      title: "રક્તદાન શિબિરના આમંત્રણ",
      text: "બ્લડબોન્ડ મારી નજીકના રક્તદાન શિબિરોમાં મને આમંત્રણ આપવા અને મેં બુક કરેલા સ્લોટની યાદ અપાવવા માટે મારી સંપર્ક વિગતો વાપરી શકે છે. હું ના પાડી શકું છું અને બાકી બધું હજુ પણ વાપરી શકું છું."
    }
  },
  analytics: {
    en: {
      title: "Anonymous statistics",
      text: "BloodBond may use my information in anonymous statistics, for example how many donors there are in a district, to plan camps and understand shortages. These figures never name me or show my contact details."
    },
    hi: {
      title: "गुमनाम आँकड़े",
      text: "ब्लडबॉन्ड शिविर की योजना बनाने और कमी को समझने के लिए मेरी जानकारी का उपयोग गुमनाम आँकड़ों में कर सकता है, जैसे किसी ज़िले में कितने रक्तदाता हैं। इन आँकड़ों में मेरा नाम या संपर्क विवरण कभी नहीं दिखता।"
    },
    gu: {
      title: "અનામી આંકડા",
      text: "શિબિરોનું આયોજન કરવા અને અછત સમજવા માટે બ્લડબોન્ડ મારી માહિતીનો ઉપયોગ અનામી આંકડાઓમાં કરી શકે છે, જેમ કે કોઈ જિલ્લામાં કેટલા રક્તદાતા છે. આ આંકડાઓમાં મારું નામ કે સંપર્ક વિગતો ક્યારેય દેખાતી નથી."
    }
  }
};

/** Screen labels. Every key must exist in every language (checked by consent.selfcheck.js). */
export const UI_TEXT = {
  en: {
    panelTitle: "Your consent",
    panelIntro: "You choose what BloodBond may do with your information. You can change this at any time.",
    language: "Language",
    required: "Required",
    optional: "Optional",
    granted: "Given",
    notGiven: "Not given",
    withdrawn: "Withdrawn",
    give: "Give consent",
    withdraw: "Withdraw",
    saving: "Saving...",
    version: "Notice version",
    withdrawBaseWarning: "Withdrawing this means you are asking us to delete your data. Continue?",
    erasureRequested: "Your request to delete your data is recorded. Please contact the grievance contact below to follow it up.",
    grievance: "Grievance contact",
    grievanceUnset: "Contact details will be published here.",
    agreePrefix: "I agree to the ",
    terms: "Terms of Service",
    and: " and ",
    privacy: "Privacy Policy",
    agreeSuffix: ", and I consent to BloodBond using my personal information to run the donor service.",
    agreeRequired: "You must agree to continue.",
    bannerTitle: "Please review how we use your information",
    bannerText: "We added a privacy notice. Please review it and give your consent.",
    bannerButton: "Review now",
    accessTitle: "Who accessed my details",
    accessEmpty: "No one has accessed your details yet.",
    accessViewed: "viewed your contact details",
    accessContacted: "contacted you",
    accessConsent: "consent change",
    loadError: "Could not load. Please try again."
  },
  hi: {
    panelTitle: "आपकी सहमति",
    panelIntro: "आप तय करते हैं कि ब्लडबॉन्ड आपकी जानकारी के साथ क्या कर सकता है। आप इसे कभी भी बदल सकते हैं।",
    language: "भाषा",
    required: "आवश्यक",
    optional: "वैकल्पिक",
    granted: "दी गई",
    notGiven: "नहीं दी गई",
    withdrawn: "वापस ली गई",
    give: "सहमति दें",
    withdraw: "वापस लें",
    saving: "सहेजा जा रहा है...",
    version: "नोटिस संस्करण",
    withdrawBaseWarning: "इसे वापस लेने का अर्थ है कि आप हमसे अपना डेटा हटाने का अनुरोध कर रहे हैं। जारी रखें?",
    erasureRequested: "आपका डेटा हटाने का अनुरोध दर्ज हो गया है। कृपया आगे की जानकारी के लिए नीचे दिए शिकायत संपर्क से बात करें।",
    grievance: "शिकायत संपर्क",
    grievanceUnset: "संपर्क विवरण यहाँ प्रकाशित किया जाएगा।",
    agreePrefix: "मैं ",
    terms: "सेवा की शर्तों",
    and: " और ",
    privacy: "गोपनीयता नीति",
    agreeSuffix: " से सहमत हूँ, और मैं रक्तदाता सेवा चलाने के लिए ब्लडबॉन्ड द्वारा मेरी व्यक्तिगत जानकारी के उपयोग की सहमति देता/देती हूँ।",
    agreeRequired: "आगे बढ़ने के लिए आपको सहमत होना होगा।",
    bannerTitle: "कृपया देखें कि हम आपकी जानकारी का उपयोग कैसे करते हैं",
    bannerText: "हमने एक गोपनीयता नोटिस जोड़ा है। कृपया इसे देखें और अपनी सहमति दें।",
    bannerButton: "अभी देखें",
    accessTitle: "मेरा विवरण किसने देखा",
    accessEmpty: "अभी तक किसी ने आपका विवरण नहीं देखा है।",
    accessViewed: "ने आपका संपर्क विवरण देखा",
    accessContacted: "ने आपसे संपर्क किया",
    accessConsent: "सहमति में बदलाव",
    loadError: "लोड नहीं हो सका। कृपया फिर से प्रयास करें।"
  },
  gu: {
    panelTitle: "તમારી સંમતિ",
    panelIntro: "તમારી માહિતી સાથે બ્લડબોન્ડ શું કરી શકે તે તમે નક્કી કરો છો. તમે તે ગમે ત્યારે બદલી શકો છો.",
    language: "ભાષા",
    required: "જરૂરી",
    optional: "વૈકલ્પિક",
    granted: "આપેલી",
    notGiven: "આપેલી નથી",
    withdrawn: "પાછી ખેંચેલી",
    give: "સંમતિ આપો",
    withdraw: "પાછી ખેંચો",
    saving: "સાચવી રહ્યા છીએ...",
    version: "નોટિસ આવૃત્તિ",
    withdrawBaseWarning: "આ પાછી ખેંચવાનો અર્થ એ છે કે તમે અમને તમારો ડેટા કાઢી નાખવા કહી રહ્યા છો. ચાલુ રાખો?",
    erasureRequested: "તમારો ડેટા કાઢી નાખવાની વિનંતી નોંધાઈ ગઈ છે. આગળની માહિતી માટે કૃપા કરી નીચેના ફરિયાદ સંપર્કનો સંપર્ક કરો.",
    grievance: "ફરિયાદ સંપર્ક",
    grievanceUnset: "સંપર્ક વિગતો અહીં પ્રકાશિત કરવામાં આવશે.",
    agreePrefix: "હું ",
    terms: "સેવાની શરતો",
    and: " અને ",
    privacy: "ગોપનીયતા નીતિ",
    agreeSuffix: " સાથે સંમત છું, અને રક્તદાતા સેવા ચલાવવા માટે બ્લડબોન્ડ મારી અંગત માહિતી વાપરે તેની હું સંમતિ આપું છું.",
    agreeRequired: "આગળ વધવા માટે તમારે સંમત થવું પડશે.",
    bannerTitle: "કૃપા કરી જુઓ કે અમે તમારી માહિતી કેવી રીતે વાપરીએ છીએ",
    bannerText: "અમે ગોપનીયતા નોટિસ ઉમેરી છે. કૃપા કરી તે જુઓ અને તમારી સંમતિ આપો.",
    bannerButton: "હમણાં જુઓ",
    accessTitle: "મારી વિગતો કોણે જોઈ",
    accessEmpty: "હજુ સુધી કોઈએ તમારી વિગતો જોઈ નથી.",
    accessViewed: "એ તમારી સંપર્ક વિગતો જોઈ",
    accessContacted: "એ તમારો સંપર્ક કર્યો",
    accessConsent: "સંમતિમાં ફેરફાર",
    loadError: "લોડ થઈ શક્યું નહીં. કૃપા કરી ફરી પ્રયાસ કરો."
  }
};

export function normaliseLanguage(code) {
  return LANGUAGES.some((l) => l.code === code) ? code : "en";
}

export function noticeFor(purpose, language) {
  const byLang = NOTICES[purpose];
  if (!byLang) return null;
  return byLang[normaliseLanguage(language)];
}

export function isPurpose(value) {
  return PURPOSE_IDS.includes(value);
}
