import { invitationContentSchema, type Design, type InvitationContentInput } from '#lib/invitation/schema.ts';

/**
 * Demo invitations used before the database exists, and as template previews.
 * The couple, families and venues are fictional.
 */
const meeraKarthik: InvitationContentInput = {
	occasion: 'wedding',
	languages: { default: 'en', available: ['en', 'te'] },
	timezone: 'Asia/Kolkata',
	hosts: {
		partner1: {
			name: { en: 'Meera', te: 'మీరా' },
			parents: {
				en: 'Daughter of Smt. Sujatha & Sri. Venkat',
				te: 'శ్రీమతి సుజాత & శ్రీ వెంకట్ గారి కుమార్తె'
			},
			bio: {
				en: 'A paediatrician with a Carnatic singer’s voice and an unbeaten record at family antakshari.',
				te: 'కర్ణాటక సంగీత గాత్రం ఉన్న పిల్లల డాక్టర్, కుటుంబ అంత్యాక్షరిలో ఓటమి ఎరుగనిది.'
			},
			photo: { src: '/seed/bride.jpg', alt: 'Meera', focal: { x: 50, y: 30 } }
		},
		partner2: {
			name: { en: 'Karthik', te: 'కార్తీక్' },
			parents: {
				en: 'Son of Smt. Padmaja & Sri. Ravindra',
				te: 'శ్రీమతి పద్మజ & శ్రీ రవీంద్ర గారి కుమారుడు'
			},
			bio: {
				en: 'An architect who sketches on every napkin within reach, and the first to start the dancing at any family function.',
				te: 'చేతికి దొరికిన ప్రతి కాగితంపై బొమ్మలు గీసే ఆర్కిటెక్ట్, ఏ ఫంక్షన్‌లోనైనా ముందు డ్యాన్స్ మొదలుపెట్టేది తనే.'
			},
			photo: { src: '/seed/groom.jpg', alt: 'Karthik', focal: { x: 50, y: 30 } }
		},
		monogram: 'M & K'
	},
	invocation: { kind: 'ganesha', text: { en: '|| Sri Ganeshaya Namaha ||', te: '|| శ్రీ గణేశాయ నమః ||' } },
	gateLine: {
		en: 'The families of Meera and Karthik request the pleasure of your company',
		te: 'మీరా, కార్తీక్‌ల కుటుంబాలు మిమ్మల్ని సాదరంగా ఆహ్వానిస్తున్నాయి'
	},
	headline: { en: 'Meera & Karthik', te: 'మీరా & కార్తీక్' },
	welcome: {
		en: 'Two families, one celebration. We would love for you to be there as we begin our forever.',
		te: 'రెండు కుటుంబాలు, ఒకే వేడుక. మా కొత్త జీవితానికి శ్రీకారం చుడుతున్న ఈ శుభవేళ మీరు తప్పక రావాలి.'
	},
	cover: { src: '/seed/couple-hero.jpg', alt: 'Meera and Karthik', focal: { x: 50, y: 40 } },
	families: {
		blessings: {
			en: 'Sri. Raghava & Smt. Kamala · Late Sri. Narasimha & Smt. Annapurna',
			te: 'శ్రీ రాఘవ & శ్రీమతి కమల · కీ.శే. శ్రీ నరసింహ & శ్రీమతి అన్నపూర్ణ'
		},
		invitedBy: {
			en: 'With love from both families',
			te: 'ఇరు కుటుంబాల ప్రేమతో'
		}
	},
	story: [
		{
			when: { en: 'Monsoon 2021', te: 'వర్షాకాలం 2021' },
			title: { en: 'A borrowed umbrella', te: 'అరువు గొడుగు' },
			body: {
				en: 'A sudden downpour outside a Banjara Hills bookshop, one umbrella, two strangers, and a walk that took far longer than it needed to.',
				te: 'బంజారాహిల్స్‌లోని ఓ పుస్తకాల షాపు బయట కుండపోత వర్షం, ఒకే గొడుగు, ఇద్దరు అపరిచితులు, అవసరానికి మించి సాగిన ఓ నడక.'
			}
		},
		{
			when: { en: 'Winter 2023', te: 'శీతాకాలం 2023' },
			title: { en: 'The families meet', te: 'కుటుంబాల కలయిక' },
			body: {
				en: 'Over filter coffee and a very long lunch, both mothers discovered they had already chosen the same muhurtham.',
				te: 'ఫిల్టర్ కాఫీ, సుదీర్ఘ భోజనం మధ్య, ఇద్దరు అమ్మలూ ఒకే ముహూర్తం ఎంచుకున్నారని తెలిసింది.'
			}
		},
		{
			when: { en: 'Diwali 2025', te: 'దీపావళి 2025' },
			title: { en: 'A question under the diyas', te: 'దీపాల వెలుగులో ఓ ప్రశ్న' },
			body: {
				en: 'On the terrace, surrounded by a hundred lamps, Meera asked. Karthik said yes before she finished the sentence.',
				te: 'వంద దీపాల మధ్య మేడపై మీరా అడిగింది. వాక్యం పూర్తికాకముందే కార్తీక్ ఒప్పుకున్నాడు.'
			}
		}
	],
	events: [
		{
			id: 'haldi',
			kind: 'haldi',
			name: { en: 'Haldi & Pellikuthuru', te: 'పసుపు & పెళ్లికూతురు' },
			date: '2027-02-12',
			start: '10:00',
			end: '13:00',
			description: {
				en: 'Turmeric, laughter and marigolds in the courtyard.',
				te: 'పసుపు, నవ్వులు, బంతిపూల మధ్య ముంగిట్లో వేడుక.'
			},
			dressCode: { en: 'Shades of yellow', te: 'పసుపు రంగు దుస్తులు' },
			venueId: 'home'
		},
		{
			id: 'sangeet',
			kind: 'sangeet',
			name: { en: 'Mehendi & Sangeet', te: 'మెహందీ & సంగీత్' },
			date: '2027-02-12',
			start: '18:30',
			end: '23:00',
			description: {
				en: 'An evening of henna, music and both families trying to out-dance each other.',
				te: 'గోరింటాకు, సంగీతం, రెండు కుటుంబాల డ్యాన్స్ పోటీతో ఓ సాయంత్రం.'
			},
			dressCode: { en: 'Festive & colourful', te: 'రంగురంగుల పండుగ దుస్తులు' },
			venueId: 'lawns'
		},
		{
			id: 'wedding',
			kind: 'wedding',
			main: true,
			name: { en: 'Wedding · Muhurtham', te: 'వివాహ ముహూర్తం' },
			date: '2027-02-13',
			start: '09:42',
			end: '12:30',
			description: {
				en: 'Jeelakarra-bellam at 9:42 AM, followed by lunch.',
				te: 'ఉదయం 9:42కి జీలకర్ర-బెల్లం, తర్వాత భోజనం.'
			},
			dressCode: { en: 'Traditional', te: 'సంప్రదాయ దుస్తులు' },
			venueId: 'convention'
		},
		{
			id: 'reception',
			kind: 'reception',
			name: { en: 'Reception', te: 'విందు' },
			date: '2027-02-14',
			start: '19:00',
			end: '22:30',
			description: {
				en: 'Dinner, music and a very long photo line.',
				te: 'విందు, సంగీతం, ఫోటోల కోసం పెద్ద క్యూ.'
			},
			dressCode: { en: 'Evening formal', te: 'సాయంత్రపు ఫార్మల్' },
			venueId: 'convention'
		}
	],
	venues: [
		{
			id: 'home',
			name: { en: 'Meera’s family home', te: 'మీరా కుటుంబ నివాసం' },
			address: { en: 'Road No. 12, Banjara Hills, Hyderabad', te: 'రోడ్ నం. 12, బంజారాహిల్స్, హైదరాబాద్' },
			mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Banjara+Hills+Road+No+12+Hyderabad'
		},
		{
			id: 'lawns',
			name: { en: 'Moonlight Lawns', te: 'మూన్‌లైట్ లాన్స్' },
			address: { en: 'Gachibowli, Hyderabad', te: 'గచ్చిబౌలి, హైదరాబాద్' },
			mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Gachibowli+Hyderabad',
			notes: { en: 'Valet parking available', te: 'వాలెట్ పార్కింగ్ ఉంది' }
		},
		{
			id: 'convention',
			name: { en: 'Sri Lakshmi Convention Hall', te: 'శ్రీ లక్ష్మి కన్వెన్షన్ హాల్' },
			address: { en: 'Kondapur, Hyderabad', te: 'కొండాపూర్, హైదరాబాద్' },
			mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Kondapur+Hyderabad',
			notes: { en: 'Parking at the venue', te: 'వేదిక వద్ద పార్కింగ్ ఉంది' }
		}
	],
	gallery: [1, 2, 3, 4, 5, 6].map((n) => ({ src: `/seed/gallery-${n}.jpg`, alt: '' })),
	music: { src: '/seed/music.mp3', title: 'Raga Kiravani (veena)', credit: 'L Ramakrishnan, CC0' },
	closing: {
		quote: {
			en: 'Wherever you are in the world, your blessings will find us.',
			te: 'మీరు ప్రపంచంలో ఎక్కడ ఉన్నా, మీ ఆశీస్సులు మమ్మల్ని చేరుతాయి.'
		},
		signoff: { en: 'Meera & Karthik', te: 'మీరా & కార్తీక్' }
	},
	rsvp: {
		enabled: true,
		deadline: '2027-01-31',
		allowPlusOnes: true,
		maxPlusOnes: 4,
		mealOptions: ['Vegetarian', 'Non-vegetarian', 'Jain']
	},
	contacts: [
		{ name: 'Sujatha', role: 'Meera’s mother', phone: '+91 90000 00001' },
		{ name: 'Ravindra', role: 'Karthik’s father', phone: '+91 90000 00002' }
	]
};

const averyJordan: InvitationContentInput = {
	occasion: 'wedding',
	region: 'US',
	languages: { default: 'en', available: ['en'] },
	timezone: 'America/Chicago',
	hosts: {
		partner1: { name: 'Avery' },
		partner2: { name: 'Jordan' }
	},
	gateLine: 'Please join us for our wedding weekend.',
	welcome: "We can't wait to celebrate with you in Chicago. Join us for dinner on Friday and the wedding on Saturday.",
	cover: {
		src: '/seed/us-wedding-reception.jpg',
		alt: 'White flowers and greenery above a reception table',
		focal: { x: 58, y: 50 }
	},
	events: [
		{
			id: 'rehearsal-dinner',
			kind: 'rehearsal-dinner',
			name: 'Rehearsal dinner',
			date: '2027-06-11',
			start: '18:00',
			end: '20:00',
			description: 'Dinner and a toast to start the weekend.',
			dressCode: 'Dressy casual',
			venueId: 'loft'
		},
		{
			id: 'ceremony',
			kind: 'ceremony',
			name: 'Ceremony',
			main: true,
			date: '2027-06-12',
			start: '16:30',
			end: '17:00',
			dressCode: 'Cocktail attire',
			venueId: 'glasshouse'
		},
		{
			id: 'cocktail-hour',
			kind: 'cocktail-hour',
			name: 'Cocktail hour',
			date: '2027-06-12',
			start: '17:00',
			end: '18:00',
			description: 'Drinks and small bites while we take photos.',
			venueId: 'glasshouse'
		},
		{
			id: 'reception',
			kind: 'reception',
			name: 'Reception',
			date: '2027-06-12',
			start: '18:00',
			end: '22:00',
			description: 'Dinner, toasts and dancing.',
			venueId: 'glasshouse'
		}
	],
	venues: [
		{ id: 'loft', name: 'Hearth Sample Loft', address: '101 Example Quay, Chicago, IL 60601', city: 'Chicago' },
		{ id: 'glasshouse', name: 'Lantern Example Glasshouse', address: '202 Sample Lane, Chicago, IL 60601', city: 'Chicago' }
	],
	closing: { signoff: 'Avery & Jordan' },
	rsvp: {
		enabled: true,
		deadline: '2027-05-28',
		allowPlusOnes: true,
		maxPlusOnes: 1,
		mealOptions: ['Chicken', 'Fish', 'Vegetarian']
	},
	contacts: [
		{ name: 'Avery', role: 'Weekend details', phone: '+1 (312) 555-0112' },
		{ name: 'Jordan', role: 'RSVP questions', phone: '+1 (312) 555-0168' }
	]
};

export interface StoredInvitation {
	slug: string;
	title: string;
	noindex?: true;
	design: Design;
	content: ReturnType<typeof invitationContentSchema.parse>;
}

export const SEED_INVITATIONS: StoredInvitation[] = [
	{
		slug: 'sample-meera-weds-karthik',
		title: 'Meera & Karthik',
		// Ivory & plum: plum doors open onto an ivory page.
		design: {
			template: 'cinematic',
			animations: 'full',
			theme: { colors: { background: '#f8f2e9', text: '#2e1229', accent: '#6e2a5f', surface: '#fffaf3' } }
		},
		content: invitationContentSchema.parse(meeraKarthik)
	},
	{
		slug: 'sample-meera-weds-karthik-floral',
		title: 'Meera & Karthik',
		design: { template: 'floral', palette: 'blush', animations: 'full' },
		content: invitationContentSchema.parse(meeraKarthik)
	},
	{
		slug: 'sample-meera-weds-karthik-traditional',
		title: 'Meera & Karthik',
		design: { template: 'traditional', palette: 'kumkum', animations: 'full' },
		content: invitationContentSchema.parse(meeraKarthik)
	},
	{
		slug: 'sample-meera-weds-karthik-minimal',
		title: 'Meera & Karthik',
		design: { template: 'minimal', palette: 'paper', animations: 'full' },
		content: invitationContentSchema.parse(meeraKarthik)
	},
	{
		slug: 'sample-avery-and-jordan',
		title: 'Avery & Jordan',
		noindex: true,
		design: { template: 'minimal', palette: 'paper', animations: 'full' },
		content: invitationContentSchema.parse(averyJordan)
	}
];

export function findSeedInvitation(slug: string): StoredInvitation | undefined {
	return SEED_INVITATIONS.find((i) => i.slug === slug);
}

/**
 * Earlier sample slugs. They stay reserved, so no invitation can take them, and the sample page
 * redirects them to the current sample. Sample slugs start with `sample-`, so they
 * don't take a slug (`<name>-weds-<name>`) that a real couple's invitation may already have.
 */
const LEGACY_SAMPLE_SLUGS: Record<string, string> = {
	'karthik-weds-meera': 'sample-meera-weds-karthik',
	'karthik-weds-meera-floral': 'sample-meera-weds-karthik-floral',
	'karthik-weds-meera-traditional': 'sample-meera-weds-karthik-traditional',
	'karthik-weds-meera-minimal': 'sample-meera-weds-karthik-minimal'
};

/** The current sample slug for an earlier one, else undefined. */
export function legacySampleSlug(slug: string): string | undefined {
	return Object.hasOwn(LEGACY_SAMPLE_SLUGS, slug) ? LEGACY_SAMPLE_SLUGS[slug] : undefined;
}
