import type { InvitationContent, Lang, LocalizedText, Occasion, Region } from './schema';

/** Resolve localized content: requested language → default language → any value. */
export function tx(value: LocalizedText | undefined, lang: Lang, fallback: Lang = 'en'): string {
	if (value == null) return '';
	if (typeof value === 'string') return value;
	return value[lang] ?? value[fallback] ?? Object.values(value).find(Boolean) ?? '';
}

/** An explicit link takes precedence. Otherwise use the first browser preference the host offers. */
export function guestLanguage(
	{ available, default: fallback }: InvitationContent['languages'],
	requested: string | null,
	preferred: readonly string[]
): Lang {
	if (requested !== null) return available.find((lang) => lang === requested) ?? fallback;

	for (const tag of preferred) {
		const primary = tag.toLowerCase().split('-')[0];
		const match = available.find((lang) => lang === primary);
		if (match) return match;
	}
	return fallback;
}

/** Template interface strings. Missing languages fall back to English. */
export const UI = {
	openInvitation: { en: 'Open invitation', hi: 'निमंत्रण खोलें', te: 'ఆహ్వానం తెరవండి', es: 'Abrir invitación' },
	tapToOpen: { en: 'Tap to open', hi: 'खोलने के लिए टैप करें', te: 'తెరవడానికి నొక్కండి', es: 'Toca para abrir' },
	youAreInvited: { en: 'You are invited to the wedding of', hi: 'आप सादर आमंत्रित हैं', te: 'మీకు సాదర ఆహ్వానం', es: 'Te invitamos a la boda de' },
	youAreInvitedEngagement: {
		en: 'You are invited to the engagement of',
		hi: 'आप सगाई समारोह में सादर आमंत्रित हैं',
		te: 'నిశ్చితార్థ వేడుకకు మీకు సాదర ఆహ్వానం',
		es: 'Te invitamos a la celebración del compromiso de'
	},
	youAreInvitedBirthday: { en: "You're invited to celebrate", es: 'Ven a celebrar el cumpleaños de' },
	youAreInvitedBabyShower: { en: 'Please join us for a baby shower honoring', es: 'Acompáñanos al baby shower de' },
	youAreInvitedBridalShower: { en: 'Please join us for a bridal shower honoring', es: 'Acompáñanos a la despedida de soltera de' },
	youAreInvitedGraduation: { en: 'Join us to celebrate the graduation of', es: 'Ven a celebrar la graduación de' },
	youAreInvitedCelebration: { en: 'You are invited to celebrate', hi: 'आप सादर आमंत्रित हैं', te: 'మీకు సాదర ఆహ్వానం', es: 'Te invitamos a celebrar con' },
	families: { en: 'The Families', hi: 'परिवार', te: 'కుటుంబాలు', es: 'Las familias' },
	withBlessings: { en: 'With the blessings of', hi: 'के आशीर्वाद से', te: 'ఆశీస్సులతో', es: 'Con la bendición de' },
	celebratedPeople: {
		en: "Who we're celebrating",
		hi: 'जिनके लिए यह जश्न है',
		te: 'ఈ వేడుక ఎవరి కోసం',
		es: 'A quién celebramos'
	},
	theCouple: { en: 'The Couple', hi: 'वर-वधू', te: 'వధూవరులు', es: 'La pareja' },
	ourStory: { en: 'Our Story', hi: 'हमारी कहानी', te: 'మా కథ', es: 'Nuestra historia' },
	countdown: { en: 'Counting down to', hi: 'शुभ घड़ी तक', te: 'శుభ ముహూర్తానికి', es: 'Cuenta regresiva' },
	days: { en: 'Days', hi: 'दिन', te: 'రోజులు', es: 'Días' },
	hours: { en: 'Hours', hi: 'घंटे', te: 'గంటలు', es: 'Horas' },
	minutes: { en: 'Minutes', hi: 'मिनट', te: 'నిమిషాలు', es: 'Minutos' },
	seconds: { en: 'Seconds', hi: 'सेकंड', te: 'సెకన్లు', es: 'Segundos' },
	itsToday: { en: 'Today is the day', hi: 'आज वह शुभ दिन है', te: 'ఈరోజే ఆ శుభదినం', es: '¡Hoy es el gran día!' },
	celebrated: { en: 'Thank you for celebrating with us', hi: 'हमारे साथ उत्सव मनाने के लिए धन्यवाद', te: 'మాతో కలిసి వేడుక జరుపుకున్నందుకు ధన్యవాదాలు', es: 'Gracias por celebrar con nosotros' },
	programme: { en: 'The Celebrations', hi: 'समारोह', te: 'వేడుకలు', es: 'Las celebraciones' },
	scene: { en: 'Scene', hi: 'दृश्य', te: 'దృశ్యం', es: 'Escena' },
	dressCode: { en: 'Dress code', hi: 'परिधान', te: 'వస్త్రధారణ', es: 'Código de vestimenta' },
	yourTime: { en: 'your time', hi: 'आपके स्थानीय समय में', te: 'మీ స్థానిక సమయం', es: 'tu hora local' },
	directions: { en: 'Directions', hi: 'रास्ता देखें', te: 'దారి చూడండి', es: 'Cómo llegar' },
	addToCalendar: { en: 'Add to calendar', hi: 'कैलेंडर में जोड़ें', te: 'క్యాలెండర్‌లో చేర్చండి', es: 'Agregar al calendario' },
	googleCalendar: { en: 'Google Calendar', hi: 'Google कैलेंडर', te: 'Google క్యాలెండర్', es: 'Calendario de Google' },
	appleCalendar: { en: 'Apple / Outlook (.ics)', hi: 'Apple / Outlook (.ics)', te: 'Apple / Outlook (.ics)', es: 'Apple / Outlook (.ics)' },
	gallery: { en: 'Moments', hi: 'यादें', te: 'జ్ఞాపకాలు', es: 'Momentos' },
	viewPhoto: { en: 'View photo', hi: 'फ़ोटो देखें', te: 'ఫోటో చూడండి', es: 'Ver foto' },
	previous: { en: 'Previous', hi: 'पिछला', te: 'మునుపటి', es: 'Anterior' },
	next: { en: 'Next', hi: 'अगला', te: 'తదుపరి', es: 'Siguiente' },
	rsvp: { en: 'RSVP', hi: 'उत्तर दें', te: 'స్పందించండి', es: 'Confirmar asistencia' },
	rsvpBy: { en: 'Kindly respond by', hi: 'कृपया उत्तर दें', te: 'దయచేసి స్పందించండి', es: 'Responde a más tardar el' },
	rsvpTitle: { en: 'Will you join us?', hi: 'क्या आप शामिल होंगे?', te: 'మీరు వస్తారా?', es: '¿Nos acompañas?' },
	rsvpName: { en: 'Your name', hi: 'आपका नाम', te: 'మీ పేరు', es: 'Tu nombre' },
	rsvpPhone: { en: 'Phone number', hi: 'फ़ोन नंबर', te: 'ఫోన్ నంబర్', es: 'Número de teléfono' },
	rsvpPhoneHint: {
		en: 'This identifies your reply. To change it later, use this phone or browser.',
		hi: 'इसी से आपका जवाब पहचाना जाता है। बाद में बदलने के लिए इसी फ़ोन या ब्राउज़र का उपयोग करें।',
		te: 'దీనితో మీ స్పందనను గుర్తిస్తాం. తర్వాత మార్చడానికి ఇదే ఫోన్ లేదా బ్రౌజర్ ఉపయోగించండి.',
		es: 'Usamos este número para identificar tu respuesta. Si quieres cambiarla más adelante, usa el mismo teléfono o navegador.'
	},
	rsvpComing: { en: 'Coming', hi: 'आ रहे हैं', te: 'వస్తున్నాం', es: 'Sí, asistiré' },
	rsvpNotComing: { en: "Can't come", hi: 'नहीं आ पाएंगे', te: 'రాలేము', es: 'No podré asistir' },
	rsvpHowMany: { en: 'How many of you?', hi: 'कितने लोग?', te: 'ఎంత మంది?', es: '¿Cuántas personas asistirán?' },
	rsvpFewer: { en: 'One fewer', hi: 'एक कम', te: 'ఒకరు తక్కువ', es: 'Quitar una persona' },
	rsvpMore: { en: 'One more', hi: 'एक और', te: 'ఒకరు ఎక్కువ', es: 'Agregar una persona' },
	rsvpMeal: { en: 'Meal preference', hi: 'भोजन की पसंद', te: 'భోజనం', es: 'Preferencia de comida' },
	rsvpNoPreference: { en: 'No preference', hi: 'कोई पसंद नहीं', te: 'ప్రత్యేకంగా ఏమీ లేదు', es: 'Sin preferencia' },
	rsvpMessage: { en: 'A message (optional)', hi: 'संदेश (वैकल्पिक)', te: 'సందేశం (ఐచ్ఛికం)', es: 'Mensaje (opcional)' },
	rsvpPrivacy: {
		en: 'We share your name, phone number, attendance, headcount and any meal choice or message with the host to plan the event. We remove replies 180 days after the last event.',
		hi: 'कार्यक्रम की तैयारी के लिए हम आपका नाम, फ़ोन नंबर, उपस्थिति, आने वाले लोगों की संख्या और भोजन की पसंद या संदेश, यदि दिए हों, आयोजक के साथ साझा करते हैं। अंतिम कार्यक्रम के 180 दिन बाद हम जवाब हटा देते हैं।',
		te: 'కార్యక్రమ ఏర్పాట్ల కోసం మీ పేరు, ఫోన్ నంబర్, హాజరు వివరాలు, హాజరయ్యేవారి సంఖ్య, మీరు ఇచ్చిన భోజన ఎంపిక లేదా సందేశాన్ని నిర్వాహకులకు అందిస్తాము. చివరి కార్యక్రమం జరిగిన 180 రోజుల తర్వాత సమాధానాలను తొలగిస్తాము.',
		es: 'Compartimos tu nombre, teléfono, asistencia, número de asistentes y, si los indicas, tu elección de comida y mensaje con la persona anfitriona para que pueda planificar el evento. Eliminamos las respuestas 180 días después del último evento.'
	},
	rsvpPrivacyLink: {
		en: 'Privacy notice (opens in a new tab)',
		hi: 'गोपनीयता सूचना (नए टैब में खुलेगी)',
		te: 'గోప్యతా ప్రకటన (కొత్త ట్యాబ్‌లో తెరుచుకుంటుంది)',
		es: 'Aviso de privacidad (se abre en una pestaña nueva)'
	},
	rsvpSend: { en: 'Send reply', hi: 'जवाब भेजें', te: 'స్పందన పంపండి', es: 'Enviar respuesta' },
	rsvpUpdate: { en: 'Update reply', hi: 'जवाब बदलें', te: 'స్పందన మార్చండి', es: 'Actualizar respuesta' },
	rsvpSending: { en: 'Sending…', hi: 'भेजा जा रहा है…', te: 'పంపుతున్నాం…', es: 'Enviando…' },
	rsvpThanks: { en: 'Thank you! Your reply is saved.', hi: 'धन्यवाद! आपका जवाब सहेज लिया गया है।', te: 'ధన్యవాదాలు! మీ స్పందన నమోదైంది.', es: '¡Gracias! Guardamos tu respuesta.' },
	rsvpClosed: { en: 'Replies are closed.', hi: 'जवाब देने का समय समाप्त हो गया है।', te: 'స్పందనల గడువు ముగిసింది.', es: 'Ya se cerró el plazo para responder.' },
	rsvpSample: {
		en: "This is a sample invitation, so replies aren't saved.",
		hi: 'यह एक नमूना निमंत्रण है, इसलिए जवाब सहेजे नहीं जाते।',
		te: 'ఇది నమూనా ఆహ్వానం, కాబట్టి స్పందనలు నమోదు కావు.',
		es: 'Esta es una invitación de muestra. Las respuestas no se guardan.'
	},
	rsvpPreview: {
		en: 'Guests can reply here once the invitation is published.',
		hi: 'निमंत्रण प्रकाशित होने के बाद मेहमान यहाँ जवाब दे सकेंगे।',
		te: 'ఆహ్వానం ప్రచురించిన తర్వాత అతిథులు ఇక్కడ స్పందించవచ్చు.',
		es: 'Los invitados podrán responder aquí cuando publiques la invitación.'
	},
	rsvpError: { en: 'Something went wrong. Please try again.', hi: 'कुछ गड़बड़ हो गई। कृपया फिर से कोशिश करें।', te: 'ఏదో పొరపాటు జరిగింది. దయచేసి మళ్ళీ ప్రయత్నించండి.', es: 'Algo salió mal. Inténtalo de nuevo.' },
	rsvpErrorName: { en: 'Please write your name.', hi: 'कृपया अपना नाम लिखें।', te: 'దయచేసి మీ పేరు రాయండి.', es: 'Escribe tu nombre.' },
	rsvpErrorPhone: {
		en: 'Please enter a valid phone number (add the country code if it is not Indian).',
		hi: 'कृपया सही फ़ोन नंबर डालें (भारत के बाहर का हो तो देश का कोड जोड़ें)।',
		te: 'దయచేసి సరైన ఫోన్ నంబర్ ఇవ్వండి (భారతదేశం బయటిదైతే దేశ కోడ్ చేర్చండి).',
		es: 'Ingresa un número de teléfono válido. Si no es de la India, incluye el código del país.'
	},
	rsvpErrorPhoneRegion: {
		en: 'The invitation was updated. Refresh the page or start your number with a country code like +1 or +91.',
		hi: 'निमंत्रण अपडेट हो गया है। पेज रीफ़्रेश करें या अपना नंबर +1 या +91 जैसे देश कोड से शुरू करें।',
		te: 'ఆహ్వానం నవీకరించబడింది. పేజీని రిఫ్రెష్ చేయండి లేదా మీ నంబర్‌ను +1 లేదా +91 వంటి దేశ కోడ్‌తో ప్రారంభించండి.',
		es: 'La invitación se actualizó. Recarga la página o escribe tu número con un código de país, como +1 o +91.'
	},
	rsvpErrorPhoneCountry: {
		en: 'If you already replied, use your original browser or ask the hosts for help. For a first reply, start your number with a country code like +1 or +91.',
		hi: 'अगर आप पहले जवाब दे चुके हैं, तो उसी ब्राउज़र का इस्तेमाल करें या मेज़बानों से मदद माँगें। पहली बार जवाब दे रहे हैं तो अपना नंबर +1 या +91 जैसे देश कोड से शुरू करें।',
		te: 'మీరు ఇప్పటికే స్పందించి ఉంటే, అదే బ్రౌజర్‌ను ఉపయోగించండి లేదా ఆతిథ్యుల సహాయం అడగండి. మొదటిసారి స్పందిస్తుంటే, మీ నంబర్‌ను +1 లేదా +91 వంటి దేశ కోడ్‌తో ప్రారంభించండి.',
		es: 'Si ya respondiste, usa el mismo navegador o pide ayuda a los anfitriones. Si es tu primera respuesta, empieza el número con un código de país, como +1 o +91.'
	},
	rsvpErrorAnswer: { en: 'Please answer for each function.', hi: 'कृपया हर समारोह के लिए जवाब दें।', te: 'దయచేసి ప్రతి వేడుకకు స్పందించండి.', es: 'Indica si asistirás a cada evento.' },
	rsvpErrorTaken: {
		en: 'This number has already replied. To change that reply, use the phone or browser you replied from, or ask the hosts to remove it so you can answer again.',
		hi: 'इस नंबर से पहले ही जवाब दिया जा चुका है। उसे बदलने के लिए उसी फ़ोन या ब्राउज़र का उपयोग करें जिससे जवाब दिया था, या मेज़बानों से कहें कि वे उसे हटा दें ताकि आप फिर से जवाब दे सकें।',
		te: 'ఈ నంబర్‌తో ఇప్పటికే స్పందన వచ్చింది. దాన్ని మార్చడానికి మీరు స్పందించిన ఫోన్ లేదా బ్రౌజర్‌నే ఉపయోగించండి, లేదా మళ్ళీ స్పందించేందుకు దాన్ని తొలగించమని ఆతిథ్యులను అడగండి.',
		es: 'Ya recibimos una respuesta con este número. Para cambiarla, usa el mismo teléfono o navegador, o pide a los anfitriones que la borren para que puedas responder de nuevo.'
	},
	rsvpErrorFull: {
		en: "This invitation isn't taking more replies. Please contact the hosts.",
		hi: 'यह निमंत्रण अब और जवाब नहीं ले रहा है। कृपया मेज़बानों से संपर्क करें।',
		te: 'ఈ ఆహ్వానం ఇక స్పందనలు తీసుకోవడం లేదు. దయచేసి ఆతిథ్యులను సంప్రదించండి.',
		es: 'Esta invitación ya no acepta más respuestas. Ponte en contacto con los anfitriones.'
	},
	rsvpErrorMeal: { en: 'Please choose a meal from the list.', hi: 'कृपया सूची में से भोजन चुनें।', te: 'దయచేసి జాబితాలోని భోజనాన్ని ఎంచుకోండి.', es: 'Elige una opción de la lista.' },
	rsvpErrorUnavailable: {
		en: "Replies aren't available right now. Please try again later.",
		hi: 'अभी जवाब नहीं दिए जा सकते। कृपया थोड़ी देर बाद कोशिश करें।',
		te: 'ప్రస్తుతం స్పందించలేరు. కొద్దిసేపటి తర్వాత ప్రయత్నించండి.',
		es: 'Por el momento no podemos recibir respuestas. Inténtalo más tarde.'
	},
	rsvpErrorCheck: { en: 'Please complete the check and try again.', hi: 'कृपया जाँच पूरी करें और फिर से कोशिश करें।', te: 'దయచేసి తనిఖీ పూర్తి చేసి మళ్ళీ ప్రయత్నించండి.', es: 'Completa la verificación e inténtalo de nuevo.' },
	rsvpErrorPaused: { en: 'Replies are paused for a few minutes while we move. Please try again shortly.', hi: 'स्थानांतरण के कारण जवाब कुछ मिनटों के लिए रुके हैं। कृपया थोड़ी देर बाद फिर से कोशिश करें।', te: 'మార్పు జరుగుతున్నందున స్పందనలు కొన్ని నిమిషాలు ఆగాయి. కొద్దిసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి.', es: 'Las respuestas están en pausa unos minutos mientras trasladamos el servicio. Inténtalo de nuevo en unos minutos.' },
	rsvpErrorBusy: { en: 'Too many replies from this network. Please try again in a while.', hi: 'इस नेटवर्क से बहुत सारे जवाब आए हैं। कृपया थोड़ी देर बाद कोशिश करें।', te: 'ఈ నెట్‌వర్క్ నుండి చాలా స్పందనలు వచ్చాయి. కొద్దిసేపటి తర్వాత ప్రయత్నించండి.', es: 'Hemos recibido demasiadas respuestas desde esta red. Inténtalo más tarde.' },
	rsvpManage: { en: 'Manage your RSVP', hi: 'अपना जवाब प्रबंधित करें', te: 'మీ స్పందనను నిర్వహించండి', es: 'Gestiona tu respuesta' },
	rsvpRemove: { en: 'Remove my RSVP', hi: 'मेरा जवाब हटाएँ', te: 'నా స్పందనను తొలగించండి', es: 'Eliminar mi respuesta' },
	rsvpRemoveConfirm: {
		en: 'Removing your reply deletes it from the guest list and updates the headcount.',
		hi: 'जवाब हटाने पर वह अतिथि सूची से हट जाएगा और मेहमानों की गिनती बदल जाएगी।',
		te: 'మీ స్పందనను తొలగిస్తే అది అతిథుల జాబితా నుండి తీసివేయబడుతుంది. అతిథుల సంఖ్య కూడా మారుతుంది.',
		es: 'Al eliminar tu respuesta, se quitará de la lista y se actualizará el número de invitados.'
	},
	rsvpRemoved: { en: 'Your RSVP was removed.', hi: 'आपका जवाब हटा दिया गया है।', te: 'మీ స్పందన తొలగించబడింది.', es: 'Se eliminó tu respuesta.' },
	rsvpNoDeviceReply: {
		en: 'There is no reply linked to this browser. To remove a reply sent elsewhere, use the original browser or ask the person who sent you the invitation to remove it.',
		hi: 'इस ब्राउज़र से कोई जवाब जुड़ा नहीं है। कहीं और से भेजा जवाब हटाने के लिए उसी ब्राउज़र का इस्तेमाल करें या निमंत्रण भेजने वाले से कहें।',
		te: 'ఈ బ్రౌజర్‌కు ఏ స్పందనా లింక్ అయి లేదు. వేరే చోట పంపిన స్పందనను తొలగించడానికి ఆ బ్రౌజర్‌ను వాడండి లేదా ఆహ్వానం పంపిన వారిని అడగండి.',
		es: 'No hay ninguna respuesta vinculada a este navegador. Para eliminar una respuesta enviada desde otro lugar, abre el navegador original o pídele a la persona que te invitó que la elimine.'
	},
	rsvpErrorChanged: {
		en: 'This reply changed or was removed. Reload the invitation before trying again.',
		hi: 'यह जवाब बदल गया है या हटा दिया गया है। फिर से कोशिश करने से पहले निमंत्रण दोबारा खोलें।',
		te: 'ఈ స్పందన మారింది లేదా తొలగించబడింది. మళ్లీ ప్రయత్నించే ముందు ఆహ్వానాన్ని రీలోడ్ చేయండి.',
		es: 'Esta respuesta cambió o se eliminó. Recarga la invitación antes de volver a intentarlo.'
	},
	rsvpInvitationBack: { en: 'Back to the invitation', hi: 'निमंत्रण पर वापस जाएँ', te: 'ఆహ్వానానికి తిరిగి వెళ్ళండి', es: 'Volver a la invitación' },
	contact: { en: 'For any help', hi: 'सहायता के लिए', te: 'సహాయం కోసం', es: 'Si necesitas ayuda' },
	thankYou: { en: 'With love', hi: 'सप्रेम', te: 'ప్రేమతో', es: 'Con cariño' },
	music: { en: 'Music', hi: 'संगीत', te: 'సంగీతం', es: 'Música' },
	musicOn: { en: 'Pause music', hi: 'संगीत रोकें', te: 'సంగీతం ఆపండి', es: 'Pausar música' },
	musicOff: { en: 'Play music', hi: 'संगीत चलाएं', te: 'సంగీతం ప్లే చేయండి', es: 'Reproducir música' },
	language: { en: 'Language', hi: 'भाषा', te: 'భాష', es: 'Idioma' },
	scroll: { en: 'Scroll', hi: 'नीचे देखें', te: 'కిందికి', es: 'Desliza hacia abajo' },
	close: { en: 'Close', hi: 'बंद करें', te: 'మూసివేయి', es: 'Cerrar' },
	birthdayWithoutName: { en: "You're invited to a birthday celebration", es: 'Te invitamos a una fiesta de cumpleaños' },
	babyShowerWithoutName: { en: 'Please join us for a baby shower', es: 'Acompáñanos a un baby shower' },
	bridalShowerWithoutName: { en: 'Please join us for a bridal shower', es: 'Acompáñanos a una despedida de soltera' },
	graduationWithoutName: { en: 'Join us for a graduation celebration', es: 'Acompáñanos a celebrar una graduación' },
	and: { en: 'and', es: 'y' },
	madeWith: { en: 'Made with DearGather', es: 'Creado con DearGather' },
	celebrationWithoutName: { en: 'You are invited to celebrate', hi: 'आप सादर आमंत्रित हैं', te: 'మీకు సాదర ఆహ్వానం', es: 'Te invitamos a celebrar' }
} satisfies Record<string, Partial<Record<Lang, string>> & { en: string; es: string }>;

export type UiKey = keyof typeof UI;

// The only regional copy overrides are in the RSVP form.
const RSVP_US: Partial<Record<UiKey, Partial<Record<Lang, string>> & { en: string }>> = {
	rsvpErrorAnswer: { en: 'Please answer for each event.' },
	rsvpErrorPhone: {
		en: "Please enter a valid phone number (add the country code if it isn't a US number).",
		hi: 'कृपया सही फ़ोन नंबर डालें (अगर नंबर अमेरिका का नहीं है, तो देश का कोड जोड़ें)।',
		te: 'దయచేసి సరైన ఫోన్ నంబర్ ఇవ్వండి (అది అమెరికా నంబర్ కాకపోతే దేశ కోడ్ చేర్చండి).',
		es: 'Ingresa un número de teléfono válido. Si no es de Estados Unidos, incluye el código del país.'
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

const occasionCopyWithoutName: Partial<Record<Occasion, UiKey>> = {
	birthday: 'birthdayWithoutName',
	'baby-shower': 'babyShowerWithoutName',
	'bridal-shower': 'bridalShowerWithoutName',
	graduation: 'graduationWithoutName'
};

export function occasionHeadingWithoutName(occasion: Occasion, lang: Lang): string | undefined {
	const key = occasionCopyWithoutName[occasion];
	return key ? ui(key, lang) : undefined;
}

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

/** BCP 47 tag for Intl formatting. Spanish uses US formatting for US invitations. */
export function locale(lang: Lang, region: Region = 'IN'): string {
	if (lang === 'es') return region === 'US' ? 'es-US' : 'es';
	return `${lang}-${lang === 'en' ? region : 'IN'}`;
}
