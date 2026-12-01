import type { Lang, LocalizedText, Occasion, Region } from './schema';

/** Resolve localized content: requested language → default language → any value. */
export function tx(value: LocalizedText | undefined, lang: Lang, fallback: Lang = 'en'): string {
	if (value == null) return '';
	if (typeof value === 'string') return value;
	return value[lang] ?? value[fallback] ?? Object.values(value).find(Boolean) ?? '';
}

/** Template interface strings. Missing languages fall back to English. */
const UI = {
	openInvitation: { en: 'Open invitation', hi: 'निमंत्रण खोलें', te: 'ఆహ్వానం తెరవండి' },
	tapToOpen: { en: 'Tap to open', hi: 'खोलने के लिए टैप करें', te: 'తెరవడానికి నొక్కండి' },
	youAreInvited: { en: 'You are invited to the wedding of', hi: 'आप सादर आमंत्रित हैं', te: 'మీకు సాదర ఆహ్వానం' },
	youAreInvitedEngagement: {
		en: 'You are invited to the engagement of',
		hi: 'आप सगाई समारोह में सादर आमंत्रित हैं',
		te: 'నిశ్చితార్థ వేడుకకు మీకు సాదర ఆహ్వానం'
	},
	youAreInvitedBirthday: { en: "You're invited to celebrate" },
	youAreInvitedBabyShower: { en: 'Please join us for a baby shower honoring' },
	youAreInvitedBridalShower: { en: 'Please join us for a bridal shower honoring' },
	youAreInvitedGraduation: { en: 'Join us to celebrate the graduation of' },
	youAreInvitedCelebration: { en: 'You are invited to celebrate', hi: 'आप सादर आमंत्रित हैं', te: 'మీకు సాదర ఆహ్వానం' },
	families: { en: 'The Families', hi: 'परिवार', te: 'కుటుంబాలు' },
	withBlessings: { en: 'With the blessings of', hi: 'के आशीर्वाद से', te: 'ఆశీస్సులతో' },
	celebratedPeople: {
		en: "Who we're celebrating",
		hi: 'जिनके लिए यह जश्न है',
		te: 'ఈ వేడుక ఎవరి కోసం'
	},
	theCouple: { en: 'The Couple', hi: 'वर-वधू', te: 'వధూవరులు' },
	ourStory: { en: 'Our Story', hi: 'हमारी कहानी', te: 'మా కథ' },
	countdown: { en: 'Counting down to', hi: 'शुभ घड़ी तक', te: 'శుభ ముహూర్తానికి' },
	days: { en: 'Days', hi: 'दिन', te: 'రోజులు' },
	hours: { en: 'Hours', hi: 'घंटे', te: 'గంటలు' },
	minutes: { en: 'Minutes', hi: 'मिनट', te: 'నిమిషాలు' },
	seconds: { en: 'Seconds', hi: 'सेकंड', te: 'సెకన్లు' },
	itsToday: { en: 'Today is the day', hi: 'आज वह शुभ दिन है', te: 'ఈరోజే ఆ శుభదినం' },
	celebrated: { en: 'Thank you for celebrating with us', hi: 'हमारे साथ उत्सव मनाने के लिए धन्यवाद', te: 'మాతో కలిసి వేడుక జరుపుకున్నందుకు ధన్యవాదాలు' },
	programme: { en: 'The Celebrations', hi: 'समारोह', te: 'వేడుకలు' },
	scene: { en: 'Scene', hi: 'दृश्य', te: 'దృశ్యం' },
	dressCode: { en: 'Dress code', hi: 'परिधान', te: 'వస్త్రధారణ' },
	yourTime: { en: 'your time', hi: 'आपके स्थानीय समय में', te: 'మీ స్థానిక సమయం' },
	directions: { en: 'Directions', hi: 'रास्ता देखें', te: 'దారి చూడండి' },
	addToCalendar: { en: 'Add to calendar', hi: 'कैलेंडर में जोड़ें', te: 'క్యాలెండర్‌లో చేర్చండి' },
	googleCalendar: { en: 'Google Calendar', hi: 'Google कैलेंडर', te: 'Google క్యాలెండర్' },
	appleCalendar: { en: 'Apple / Outlook (.ics)', hi: 'Apple / Outlook (.ics)', te: 'Apple / Outlook (.ics)' },
	gallery: { en: 'Moments', hi: 'यादें', te: 'జ్ఞాపకాలు' },
	viewPhoto: { en: 'View photo', hi: 'फ़ोटो देखें', te: 'ఫోటో చూడండి' },
	previous: { en: 'Previous', hi: 'पिछला', te: 'మునుపటి' },
	next: { en: 'Next', hi: 'अगला', te: 'తదుపరి' },
	rsvp: { en: 'RSVP', hi: 'उत्तर दें', te: 'స్పందించండి' },
	rsvpBy: { en: 'Kindly respond by', hi: 'कृपया उत्तर दें', te: 'దయచేసి స్పందించండి' },
	rsvpTitle: { en: 'Will you join us?', hi: 'क्या आप शामिल होंगे?', te: 'మీరు వస్తారా?' },
	rsvpName: { en: 'Your name', hi: 'आपका नाम', te: 'మీ పేరు' },
	rsvpPhone: { en: 'Phone number', hi: 'फ़ोन नंबर', te: 'ఫోన్ నంబర్' },
	rsvpPhoneHint: {
		en: 'This identifies your reply. To change it later, use this phone or browser.',
		hi: 'इसी से आपका जवाब पहचाना जाता है। बाद में बदलने के लिए इसी फ़ोन या ब्राउज़र का उपयोग करें।',
		te: 'దీనితో మీ స్పందనను గుర్తిస్తాం. తర్వాత మార్చడానికి ఇదే ఫోన్ లేదా బ్రౌజర్ ఉపయోగించండి.'
	},
	rsvpComing: { en: 'Coming', hi: 'आ रहे हैं', te: 'వస్తున్నాం' },
	rsvpNotComing: { en: "Can't come", hi: 'नहीं आ पाएंगे', te: 'రాలేము' },
	rsvpHowMany: { en: 'How many of you?', hi: 'कितने लोग?', te: 'ఎంత మంది?' },
	rsvpFewer: { en: 'One fewer', hi: 'एक कम', te: 'ఒకరు తక్కువ' },
	rsvpMore: { en: 'One more', hi: 'एक और', te: 'ఒకరు ఎక్కువ' },
	rsvpMeal: { en: 'Meal preference', hi: 'भोजन की पसंद', te: 'భోజనం' },
	rsvpNoPreference: { en: 'No preference', hi: 'कोई पसंद नहीं', te: 'ప్రత్యేకంగా ఏమీ లేదు' },
	rsvpMessage: { en: 'A message (optional)', hi: 'संदेश (वैकल्पिक)', te: 'సందేశం (ఐచ్ఛికం)' },
	rsvpSend: { en: 'Send reply', hi: 'जवाब भेजें', te: 'స్పందన పంపండి' },
	rsvpUpdate: { en: 'Update reply', hi: 'जवाब बदलें', te: 'స్పందన మార్చండి' },
	rsvpSending: { en: 'Sending…', hi: 'भेजा जा रहा है…', te: 'పంపుతున్నాం…' },
	rsvpThanks: { en: 'Thank you! Your reply is saved.', hi: 'धन्यवाद! आपका जवाब सहेज लिया गया है।', te: 'ధన్యవాదాలు! మీ స్పందన నమోదైంది.' },
	rsvpClosed: { en: 'Replies are closed.', hi: 'जवाब देने का समय समाप्त हो गया है।', te: 'స్పందనల గడువు ముగిసింది.' },
	rsvpSample: {
		en: "This is a sample invitation, so replies aren't saved.",
		hi: 'यह एक नमूना निमंत्रण है, इसलिए जवाब सहेजे नहीं जाते।',
		te: 'ఇది నమూనా ఆహ్వానం, కాబట్టి స్పందనలు నమోదు కావు.'
	},
	rsvpPreview: {
		en: 'Guests can reply here once the invitation is published.',
		hi: 'निमंत्रण प्रकाशित होने के बाद मेहमान यहाँ जवाब दे सकेंगे।',
		te: 'ఆహ్వానం ప్రచురించిన తర్వాత అతిథులు ఇక్కడ స్పందించవచ్చు.'
	},
	rsvpError: { en: 'Something went wrong. Please try again.', hi: 'कुछ गड़बड़ हो गई। कृपया फिर से कोशिश करें।', te: 'ఏదో పొరపాటు జరిగింది. దయచేసి మళ్ళీ ప్రయత్నించండి.' },
	rsvpErrorName: { en: 'Please write your name.', hi: 'कृपया अपना नाम लिखें।', te: 'దయచేసి మీ పేరు రాయండి.' },
	rsvpErrorPhone: {
		en: 'Please enter a valid phone number (add the country code if it is not Indian).',
		hi: 'कृपया सही फ़ोन नंबर डालें (भारत के बाहर का हो तो देश का कोड जोड़ें)।',
		te: 'దయచేసి సరైన ఫోన్ నంబర్ ఇవ్వండి (భారతదేశం బయటిదైతే దేశ కోడ్ చేర్చండి).'
	},
	rsvpErrorPhoneRegion: {
		en: 'The invitation was updated. Refresh the page or start your number with a country code like +1 or +91.',
		hi: 'निमंत्रण अपडेट हो गया है। पेज रीफ़्रेश करें या अपना नंबर +1 या +91 जैसे देश कोड से शुरू करें।',
		te: 'ఆహ్వానం నవీకరించబడింది. పేజీని రిఫ్రెష్ చేయండి లేదా మీ నంబర్‌ను +1 లేదా +91 వంటి దేశ కోడ్‌తో ప్రారంభించండి.'
	},
	rsvpErrorPhoneCountry: {
		en: 'If you already replied, use your original browser or ask the hosts for help. For a first reply, start your number with a country code like +1 or +91.',
		hi: 'अगर आप पहले जवाब दे चुके हैं, तो उसी ब्राउज़र का इस्तेमाल करें या मेज़बानों से मदद माँगें। पहली बार जवाब दे रहे हैं तो अपना नंबर +1 या +91 जैसे देश कोड से शुरू करें।',
		te: 'మీరు ఇప్పటికే స్పందించి ఉంటే, అదే బ్రౌజర్‌ను ఉపయోగించండి లేదా ఆతిథ్యుల సహాయం అడగండి. మొదటిసారి స్పందిస్తుంటే, మీ నంబర్‌ను +1 లేదా +91 వంటి దేశ కోడ్‌తో ప్రారంభించండి.'
	},
	rsvpErrorAnswer: { en: 'Please answer for each function.', hi: 'कृपया हर समारोह के लिए जवाब दें।', te: 'దయచేసి ప్రతి వేడుకకు స్పందించండి.' },
	rsvpErrorTaken: {
		en: 'This number has already replied. To change that reply, use the phone or browser you replied from, or ask the hosts to remove it so you can answer again.',
		hi: 'इस नंबर से पहले ही जवाब दिया जा चुका है। उसे बदलने के लिए उसी फ़ोन या ब्राउज़र का उपयोग करें जिससे जवाब दिया था, या मेज़बानों से कहें कि वे उसे हटा दें ताकि आप फिर से जवाब दे सकें।',
		te: 'ఈ నంబర్‌తో ఇప్పటికే స్పందన వచ్చింది. దాన్ని మార్చడానికి మీరు స్పందించిన ఫోన్ లేదా బ్రౌజర్‌నే ఉపయోగించండి, లేదా మళ్ళీ స్పందించేందుకు దాన్ని తొలగించమని ఆతిథ్యులను అడగండి.'
	},
	rsvpErrorFull: {
		en: "This invitation isn't taking more replies. Please contact the hosts.",
		hi: 'यह निमंत्रण अब और जवाब नहीं ले रहा है। कृपया मेज़बानों से संपर्क करें।',
		te: 'ఈ ఆహ్వానం ఇక స్పందనలు తీసుకోవడం లేదు. దయచేసి ఆతిథ్యులను సంప్రదించండి.'
	},
	rsvpErrorMeal: { en: 'Please choose a meal from the list.', hi: 'कृपया सूची में से भोजन चुनें।', te: 'దయచేసి జాబితాలోని భోజనాన్ని ఎంచుకోండి.' },
	rsvpErrorUnavailable: {
		en: "Replies aren't available right now. Please try again later.",
		hi: 'अभी जवाब नहीं दिए जा सकते। कृपया थोड़ी देर बाद कोशिश करें।',
		te: 'ప్రస్తుతం స్పందించలేరు. కొద్దిసేపటి తర్వాత ప్రయత్నించండి.'
	},
	rsvpErrorCheck: { en: 'Please complete the check and try again.', hi: 'कृपया जाँच पूरी करें और फिर से कोशिश करें।', te: 'దయచేసి తనిఖీ పూర్తి చేసి మళ్ళీ ప్రయత్నించండి.' },
	rsvpErrorPaused: { en: 'Replies are paused for a few minutes while we move. Please try again shortly.', hi: 'स्थानांतरण के कारण जवाब कुछ मिनटों के लिए रुके हैं। कृपया थोड़ी देर बाद फिर से कोशिश करें।', te: 'మార్పు జరుగుతున్నందున స్పందనలు కొన్ని నిమిషాలు ఆగాయి. కొద్దిసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి.' },
	rsvpErrorBusy: { en: 'Too many replies from this network. Please try again in a while.', hi: 'इस नेटवर्क से बहुत सारे जवाब आए हैं। कृपया थोड़ी देर बाद कोशिश करें।', te: 'ఈ నెట్‌వర్క్ నుండి చాలా స్పందనలు వచ్చాయి. కొద్దిసేపటి తర్వాత ప్రయత్నించండి.' },
	contact: { en: 'For any help', hi: 'सहायता के लिए', te: 'సహాయం కోసం' },
	thankYou: { en: 'With love', hi: 'सप्रेम', te: 'ప్రేమతో' },
	music: { en: 'Music', hi: 'संगीत', te: 'సంగీతం' },
	musicOn: { en: 'Pause music', hi: 'संगीत रोकें', te: 'సంగీతం ఆపండి' },
	musicOff: { en: 'Play music', hi: 'संगीत चलाएं', te: 'సంగీతం ప్లే చేయండి' },
	language: { en: 'Language', hi: 'भाषा', te: 'భాష' },
	scroll: { en: 'Scroll', hi: 'नीचे देखें', te: 'కిందికి' },
	close: { en: 'Close', hi: 'बंद करें', te: 'మూసివేయి' }
} satisfies Record<string, Partial<Record<Lang, string>> & { en: string }>;

export type UiKey = keyof typeof UI;

// The only regional copy overrides are in the RSVP form.
const RSVP_US: Partial<Record<UiKey, Partial<Record<Lang, string>> & { en: string }>> = {
	rsvpErrorAnswer: { en: 'Please answer for each event.' },
	rsvpErrorPhone: {
		en: "Please enter a valid phone number (add the country code if it isn't a US number).",
		hi: 'कृपया सही फ़ोन नंबर डालें (अगर नंबर अमेरिका का नहीं है, तो देश का कोड जोड़ें)।',
		te: 'దయచేసి సరైన ఫోన్ నంబర్ ఇవ్వండి (అది అమెరికా నంబర్ కాకపోతే దేశ కోడ్ చేర్చండి).'
	}
};

export function ui(key: UiKey, lang: Lang, region: Region = 'IN'): string {
	const entry: Partial<Record<Lang, string>> & { en: string } = UI[key];
	const regional = region === 'US' ? RSVP_US[key] : undefined;
	return regional?.[lang] ?? entry[lang] ?? regional?.en ?? entry.en;
}

export const OCCASION_LABELS = {
	wedding: 'Wedding',
	engagement: 'Engagement',
	birthday: 'Birthday',
	'baby-shower': 'Baby shower',
	'bridal-shower': 'Bridal shower',
	graduation: 'Graduation',
	celebration: 'Other celebration'
} satisfies Record<Occasion, string>;

export const OCCASION_HEADINGS_WITHOUT_NAME: Partial<Record<Occasion, string>> = {
	birthday: "You're invited to a birthday celebration",
	'baby-shower': 'Please join us for a baby shower',
	'bridal-shower': 'Please join us for a bridal shower',
	graduation: 'Join us for a graduation celebration'
};

const occasionCopy = {
	wedding: 'youAreInvited',
	engagement: 'youAreInvitedEngagement',
	birthday: 'youAreInvitedBirthday',
	'baby-shower': 'youAreInvitedBabyShower',
	'bridal-shower': 'youAreInvitedBridalShower',
	graduation: 'youAreInvitedGraduation',
	celebration: 'youAreInvitedCelebration'
} satisfies Record<Occasion, UiKey>;

export function occasionHeading(occasion: Occasion, lang: Lang): string {
	return ui(occasionCopy[occasion], lang);
}

/** BCP 47 tag for Intl formatting. Only English varies by region. */
export function locale(lang: Lang, region: Region = 'IN'): string {
	return `${lang}-${lang === 'en' ? region : 'IN'}`;
}
