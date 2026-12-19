// Text of the Privacy Policy and Terms of Service pages, in English, Hindi and Gujarati.
// No imports. DRAFT WORDING: needs legal review, and a native-speaker check of Hindi and Gujarati, before launch.
// Section order and count must match across languages (checked by lib/consent.selfcheck.js).

export const POLICY_TITLES = {
  privacy: { en: "Privacy Policy", hi: "गोपनीयता नीति", gu: "ગોપનીયતા નીતિ" },
  terms: { en: "Terms of Service", hi: "सेवा की शर्तें", gu: "સેવાની શરતો" }
};

export const PRIVACY = {
  en: [
    { heading: "What we collect", body: "When you register as a donor: your name, email, mobile number, emergency contact number, date of birth, age, gender, weight, blood group and location. After donations: the date and place of each donation. Optionally, if you agree: health readings and camp preferences." },
    { heading: "Why we use it", body: "To run the blood donor service: to show you to blood banks and hospitals that need your blood group, to contact you about blood requests and donations, to work out when you can donate again, and to keep a record of your donations." },
    { heading: "Who can see it", body: "Blood banks and hospitals can see your name and contact details so they can ask you to donate. Every time one of them views or contacts you, BloodBond records it in an access log that you can read in your dashboard. We do not sell your information and we do not accept payment for blood." },
    { heading: "Your choices", body: "You can give or withdraw each optional consent in your dashboard at any time. The consent to use your personal information is needed to be a donor. Withdrawing it means you are asking us to delete your data." },
    { heading: "Your rights", body: "You can ask to see, correct or delete your information, and withdraw consent at any time, using the grievance contact below." },
    { heading: "How long we keep it", body: "We keep your information while you are a donor. When you ask for deletion, we delete it unless the law requires us to keep it. The access log keeps only ids and the name of the organisation, not your contact details." },
    { heading: "Security", body: "Access is limited to signed-in blood banks and hospitals. The access log is append-only and protected so that any change to it can be detected. If there is a data breach that affects you, we will tell you and the Data Protection Board as the law requires." },
    { heading: "Children", body: "BloodBond donors are adults (18 or older). We do not knowingly collect donor information from children." },
    { heading: "Grievance contact", body: "For any question or complaint about your information, contact the person named below." },
    { heading: "Changes", body: "If we change this policy we will update the version shown on this page and ask for your consent again where needed." }
  ],
  hi: [
    { heading: "हम क्या जानकारी लेते हैं", body: "रक्तदाता के रूप में पंजीकरण करते समय: आपका नाम, ईमेल, मोबाइल नंबर, आपातकालीन संपर्क नंबर, जन्म तिथि, आयु, लिंग, वज़न, रक्त समूह और स्थान। दान के बाद: हर दान की तारीख और स्थान। यदि आप सहमत हों तो: स्वास्थ्य रीडिंग और शिविर की पसंद।" },
    { heading: "हम इसका उपयोग क्यों करते हैं", body: "रक्तदाता सेवा चलाने के लिए: आपके रक्त समूह की ज़रूरत वाले ब्लड बैंकों और अस्पतालों को आपको दिखाने के लिए, रक्त अनुरोधों और दान के बारे में आपसे संपर्क करने के लिए, यह तय करने के लिए कि आप दोबारा कब रक्तदान कर सकते हैं, और आपके दान का रिकॉर्ड रखने के लिए।" },
    { heading: "इसे कौन देख सकता है", body: "ब्लड बैंक और अस्पताल आपका नाम और संपर्क विवरण देख सकते हैं ताकि वे आपसे रक्तदान का अनुरोध कर सकें। जब भी उनमें से कोई आपको देखता या आपसे संपर्क करता है, ब्लडबॉन्ड उसे एक एक्सेस लॉग में दर्ज करता है जिसे आप अपने डैशबोर्ड में पढ़ सकते हैं। हम आपकी जानकारी नहीं बेचते और रक्त के लिए कोई भुगतान स्वीकार नहीं करते।" },
    { heading: "आपके विकल्प", body: "आप अपने डैशबोर्ड में हर वैकल्पिक सहमति कभी भी दे या वापस ले सकते हैं। रक्तदाता बनने के लिए आपकी व्यक्तिगत जानकारी के उपयोग की सहमति ज़रूरी है। इसे वापस लेने का अर्थ है कि आप हमसे अपना डेटा हटाने का अनुरोध कर रहे हैं।" },
    { heading: "आपके अधिकार", body: "आप नीचे दिए शिकायत संपर्क के ज़रिए अपनी जानकारी देखने, सुधारने या हटाने का अनुरोध कर सकते हैं, और कभी भी सहमति वापस ले सकते हैं।" },
    { heading: "हम इसे कब तक रखते हैं", body: "जब तक आप रक्तदाता हैं हम आपकी जानकारी रखते हैं। जब आप हटाने का अनुरोध करते हैं, तो कानून द्वारा रखना आवश्यक न हो तो हम उसे हटा देते हैं। एक्सेस लॉग में केवल आईडी और संस्था का नाम रहता है, आपका संपर्क विवरण नहीं।" },
    { heading: "सुरक्षा", body: "पहुँच केवल लॉग-इन किए हुए ब्लड बैंकों और अस्पतालों तक सीमित है। एक्सेस लॉग केवल जोड़ा जा सकता है और इस तरह सुरक्षित है कि उसमें किसी भी बदलाव का पता चल जाए। यदि कोई डेटा उल्लंघन आपको प्रभावित करता है, तो हम कानून के अनुसार आपको और डेटा संरक्षण बोर्ड को बताएँगे।" },
    { heading: "बच्चे", body: "ब्लडबॉन्ड के रक्तदाता वयस्क (18 वर्ष या अधिक) हैं। हम जानबूझकर बच्चों से रक्तदाता जानकारी नहीं लेते।" },
    { heading: "शिकायत संपर्क", body: "अपनी जानकारी के बारे में किसी भी प्रश्न या शिकायत के लिए नीचे दिए व्यक्ति से संपर्क करें।" },
    { heading: "बदलाव", body: "यदि हम इस नीति में बदलाव करते हैं तो इस पृष्ठ पर दिखाया गया संस्करण अपडेट करेंगे और ज़रूरत होने पर आपसे दोबारा सहमति माँगेंगे।" }
  ],
  gu: [
    { heading: "અમે શું માહિતી લઈએ છીએ", body: "રક્તદાતા તરીકે નોંધણી કરતી વખતે: તમારું નામ, ઇમેઇલ, મોબાઇલ નંબર, કટોકટી સંપર્ક નંબર, જન્મ તારીખ, ઉંમર, લિંગ, વજન, રક્ત જૂથ અને સ્થાન. દાન પછી: દરેક દાનની તારીખ અને સ્થળ. જો તમે સંમત થાઓ તો: આરોગ્ય રીડિંગ અને શિબિરની પસંદગી." },
    { heading: "અમે તેનો ઉપયોગ શા માટે કરીએ છીએ", body: "રક્તદાતા સેવા ચલાવવા માટે: તમારા રક્ત જૂથની જરૂર હોય તેવી બ્લડ બેંકો અને હોસ્પિટલોને તમને બતાવવા માટે, રક્ત વિનંતીઓ અને દાન અંગે તમારો સંપર્ક કરવા માટે, તમે ફરી ક્યારે રક્તદાન કરી શકો તે નક્કી કરવા માટે, અને તમારા દાનનો રેકોર્ડ રાખવા માટે." },
    { heading: "તેને કોણ જોઈ શકે", body: "બ્લડ બેંકો અને હોસ્પિટલો તમારું નામ અને સંપર્ક વિગતો જોઈ શકે છે જેથી તેઓ તમને રક્તદાન માટે કહી શકે. જ્યારે પણ તેમાંથી કોઈ તમને જુએ કે તમારો સંપર્ક કરે, ત્યારે બ્લડબોન્ડ તેને એક્સેસ લૉગમાં નોંધે છે, જે તમે તમારા ડેશબોર્ડમાં વાંચી શકો છો. અમે તમારી માહિતી વેચતા નથી અને રક્ત માટે કોઈ ચુકવણી સ્વીકારતા નથી." },
    { heading: "તમારી પસંદગીઓ", body: "તમે તમારા ડેશબોર્ડમાં દરેક વૈકલ્પિક સંમતિ ગમે ત્યારે આપી કે પાછી ખેંચી શકો છો. રક્તદાતા બનવા માટે તમારી અંગત માહિતીના ઉપયોગની સંમતિ જરૂરી છે. તેને પાછી ખેંચવાનો અર્થ એ છે કે તમે અમને તમારો ડેટા કાઢી નાખવા કહી રહ્યા છો." },
    { heading: "તમારા અધિકારો", body: "તમે નીચેના ફરિયાદ સંપર્ક દ્વારા તમારી માહિતી જોવા, સુધારવા કે કાઢી નાખવાની વિનંતી કરી શકો છો, અને ગમે ત્યારે સંમતિ પાછી ખેંચી શકો છો." },
    { heading: "અમે તેને કેટલો સમય રાખીએ છીએ", body: "તમે રક્તદાતા હો ત્યાં સુધી અમે તમારી માહિતી રાખીએ છીએ. જ્યારે તમે કાઢી નાખવાની વિનંતી કરો, ત્યારે કાયદા દ્વારા રાખવી જરૂરી ન હોય તો અમે તેને કાઢી નાખીએ છીએ. એક્સેસ લૉગમાં ફક્ત આઈડી અને સંસ્થાનું નામ રહે છે, તમારી સંપર્ક વિગતો નહીં." },
    { heading: "સુરક્ષા", body: "પ્રવેશ ફક્ત લૉગ-ઇન થયેલી બ્લડ બેંકો અને હોસ્પિટલો સુધી મર્યાદિત છે. એક્સેસ લૉગમાં ફક્ત ઉમેરી શકાય છે અને તે એવી રીતે સુરક્ષિત છે કે તેમાં કોઈપણ ફેરફાર પકડાઈ જાય. જો ડેટા ભંગ તમને અસર કરે, તો અમે કાયદા મુજબ તમને અને ડેટા પ્રોટેક્શન બોર્ડને જણાવીશું." },
    { heading: "બાળકો", body: "બ્લડબોન્ડના રક્તદાતા પુખ્ત (18 વર્ષ કે તેથી વધુ) છે. અમે જાણીને બાળકો પાસેથી રક્તદાતા માહિતી લેતા નથી." },
    { heading: "ફરિયાદ સંપર્ક", body: "તમારી માહિતી અંગે કોઈપણ પ્રશ્ન કે ફરિયાદ માટે નીચે જણાવેલ વ્યક્તિનો સંપર્ક કરો." },
    { heading: "ફેરફારો", body: "જો અમે આ નીતિમાં ફેરફાર કરીએ, તો આ પાના પર બતાવેલ આવૃત્તિ અપડેટ કરીશું અને જરૂર પડે ત્યારે ફરી સંમતિ માંગીશું." }
  ]
};

export const TERMS = {
  en: [
    { heading: "Using BloodBond", body: "BloodBond connects people who need blood with donors, blood banks and hospitals. By registering or using it you agree to these terms." },
    { heading: "Be truthful", body: "Give correct information when you register, when you request blood, and when you update your details. Do not make false or repeated emergency requests." },
    { heading: "Blood is not for sale", body: "Blood is never sold or bought through BloodBond. Do not ask for or offer money or gifts in return for blood or for donating. Any charge is paid only to the blood centre, within the limits the law allows." },
    { heading: "Not medical advice", body: "Information in BloodBond, including eligibility checks and forecasts, only supports decisions. Doctors and blood centre staff make every clinical decision, including whether you can donate and whether a patient can receive blood." },
    { heading: "Donors", body: "Donating is voluntary. You can stop at any time. The blood centre's doctor decides on the day whether you can donate. Allow the recovery time between donations." },
    { heading: "Blood banks and hospitals", body: "Banks and hospitals must keep their stock and request details accurate, use donor contact details only to ask for donations, and follow the rules that apply to them." },
    { heading: "No guarantee", body: "We work to keep BloodBond available, but we cannot promise that blood or a donor will be available for every request." },
    { heading: "Your information", body: "How we use your information is explained in the Privacy Policy." },
    { heading: "Changes and contact", body: "We may update these terms and will show the new version on this page. For questions, contact the person named below." }
  ],
  hi: [
    { heading: "ब्लडबॉन्ड का उपयोग", body: "ब्लडबॉन्ड रक्त की ज़रूरत वाले लोगों को रक्तदाताओं, ब्लड बैंकों और अस्पतालों से जोड़ता है। पंजीकरण या उपयोग करके आप इन शर्तों से सहमत होते हैं।" },
    { heading: "सच बताएँ", body: "पंजीकरण करते समय, रक्त माँगते समय और अपना विवरण बदलते समय सही जानकारी दें। झूठे या बार-बार आपातकालीन अनुरोध न करें।" },
    { heading: "रक्त बिक्री के लिए नहीं है", body: "ब्लडबॉन्ड के ज़रिए रक्त कभी बेचा या खरीदा नहीं जाता। रक्त या रक्तदान के बदले पैसे या उपहार न माँगें और न दें। कोई भी शुल्क केवल ब्लड सेंटर को, कानून द्वारा अनुमत सीमा में, दिया जाता है।" },
    { heading: "चिकित्सा सलाह नहीं", body: "ब्लडबॉन्ड की जानकारी, जिसमें पात्रता जाँच और पूर्वानुमान शामिल हैं, केवल निर्णय में सहायता करती है। हर चिकित्सकीय निर्णय डॉक्टर और ब्लड सेंटर का स्टाफ लेता है, जिसमें यह भी शामिल है कि आप रक्तदान कर सकते हैं या नहीं और कोई मरीज़ रक्त ले सकता है या नहीं।" },
    { heading: "रक्तदाता", body: "रक्तदान स्वैच्छिक है। आप कभी भी रुक सकते हैं। उस दिन आप रक्तदान कर सकते हैं या नहीं, यह ब्लड सेंटर का डॉक्टर तय करता है। दो दान के बीच आराम का समय अवश्य रखें।" },
    { heading: "ब्लड बैंक और अस्पताल", body: "बैंकों और अस्पतालों को अपना स्टॉक और अनुरोध का विवरण सही रखना होगा, रक्तदाताओं का संपर्क विवरण केवल रक्तदान माँगने के लिए उपयोग करना होगा, और अपने ऊपर लागू नियमों का पालन करना होगा।" },
    { heading: "कोई गारंटी नहीं", body: "हम ब्लडबॉन्ड को उपलब्ध रखने का प्रयास करते हैं, लेकिन यह वादा नहीं कर सकते कि हर अनुरोध के लिए रक्त या रक्तदाता उपलब्ध होगा।" },
    { heading: "आपकी जानकारी", body: "हम आपकी जानकारी का उपयोग कैसे करते हैं, यह गोपनीयता नीति में बताया गया है।" },
    { heading: "बदलाव और संपर्क", body: "हम इन शर्तों को अपडेट कर सकते हैं और नया संस्करण इस पृष्ठ पर दिखाएँगे। प्रश्नों के लिए नीचे दिए व्यक्ति से संपर्क करें।" }
  ],
  gu: [
    { heading: "બ્લડબોન્ડનો ઉપયોગ", body: "બ્લડબોન્ડ રક્તની જરૂર હોય તેવા લોકોને રક્તદાતાઓ, બ્લડ બેંકો અને હોસ્પિટલો સાથે જોડે છે. નોંધણી કરીને કે વાપરીને તમે આ શરતો સાથે સંમત થાઓ છો." },
    { heading: "સાચું કહો", body: "નોંધણી કરતી વખતે, રક્ત માંગતી વખતે અને તમારી વિગતો બદલતી વખતે સાચી માહિતી આપો. ખોટી કે વારંવાર કટોકટી વિનંતીઓ ન કરો." },
    { heading: "રક્ત વેચાણ માટે નથી", body: "બ્લડબોન્ડ દ્વારા રક્ત ક્યારેય વેચાતું કે ખરીદાતું નથી. રક્ત કે રક્તદાનના બદલામાં પૈસા કે ભેટ માંગો નહીં કે આપો નહીં. કોઈપણ ચાર્જ ફક્ત બ્લડ સેન્ટરને, કાયદાએ મંજૂર કરેલી મર્યાદામાં, ચૂકવવામાં આવે છે." },
    { heading: "તબીબી સલાહ નથી", body: "બ્લડબોન્ડની માહિતી, જેમાં પાત્રતા તપાસ અને અનુમાનોનો સમાવેશ થાય છે, ફક્ત નિર્ણયમાં મદદ કરે છે. દરેક તબીબી નિર્ણય ડૉક્ટર અને બ્લડ સેન્ટરનો સ્ટાફ લે છે, જેમાં તમે રક્તદાન કરી શકો કે નહીં અને દર્દી રક્ત મેળવી શકે કે નહીં તેનો પણ સમાવેશ થાય છે." },
    { heading: "રક્તદાતાઓ", body: "રક્તદાન સ્વૈચ્છિક છે. તમે ગમે ત્યારે અટકી શકો છો. તે દિવસે તમે રક્તદાન કરી શકો કે નહીં તે બ્લડ સેન્ટરના ડૉક્ટર નક્કી કરે છે. બે દાન વચ્ચે આરામનો સમય જરૂર રાખો." },
    { heading: "બ્લડ બેંકો અને હોસ્પિટલો", body: "બેંકો અને હોસ્પિટલોએ પોતાનો સ્ટોક અને વિનંતીની વિગતો સાચી રાખવી, રક્તદાતાઓની સંપર્ક વિગતો ફક્ત રક્તદાન માટે કહેવા વાપરવી, અને તેમને લાગુ પડતા નિયમોનું પાલન કરવું." },
    { heading: "કોઈ ખાતરી નથી", body: "અમે બ્લડબોન્ડ ઉપલબ્ધ રાખવા પ્રયત્ન કરીએ છીએ, પરંતુ દરેક વિનંતી માટે રક્ત કે રક્તદાતા ઉપલબ્ધ હશે તેવું વચન આપી શકતા નથી." },
    { heading: "તમારી માહિતી", body: "અમે તમારી માહિતી કેવી રીતે વાપરીએ છીએ તે ગોપનીયતા નીતિમાં સમજાવ્યું છે." },
    { heading: "ફેરફારો અને સંપર્ક", body: "અમે આ શરતો અપડેટ કરી શકીએ છીએ અને નવી આવૃત્તિ આ પાના પર બતાવીશું. પ્રશ્નો માટે નીચે જણાવેલ વ્યક્તિનો સંપર્ક કરો." }
  ]
};
