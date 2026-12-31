import type { Landmark } from '../types';
import { MANOJ_OUTFITS, MAYOR_OUTFITS, type Kind } from '../people/looks';
import type { Line, Reply } from './talk';
import { STORIES, type Story, type StoryBook } from './stories';

/** who the player is talking to */
export interface Persona { id: number; kind: Kind; fem: boolean; special?: 'manoj' | 'mayor' | 'amma' | 'grace' }
export interface World {
  hour: number; x: number; z: number; night: boolean;
  book: StoryBook;
  /** a landmark the player hasn't found yet, near here */
  unseen(): Landmark | null;
  /** put the yellow beam there */
  lead(x: number, z: number, label: string): void;
  jobs(): void;
  told(s: Story): void;
  /** what Manoj is wearing, and changing it */
  outfit: number;
  wear(n: number): void;
  /** and the mayor */
  saree: number;
  drape(n: number): void;
}

const FIRST: Record<'m' | 'f' | 'mv' | 'fv' | 'h', string[]> = {
  m: ['Nuwan', 'Kasun', 'Ruwan', 'Suresh', 'Farhan', 'Dinesh', 'Chaminda', 'Pradeep', 'Rizwan', 'Kumar', 'Lahiru', 'Roshan', 'Ashan', 'Vimal', 'Imran', 'Tharindu', 'Sanjeewa', 'Marlon'],
  f: ['Nadeesha', 'Dilini', 'Priya', 'Shalini', 'Ishara', 'Tharushi', 'Kavitha', 'Sanduni', 'Menaka', 'Yamuna', 'Anoma', 'Shanthi', 'Hiruni', 'Dulani', 'Meera', 'Charmaine'],
  h: ['Fathima', 'Zainab', 'Ayesha', 'Nusrath', 'Rifka', 'Shifa'],
  mv: ['Tom', 'Lukas', 'Pierre', 'Arjun', 'James', 'Marco', 'Kenji'], fv: ['Emma', 'Sofia', 'Anna', 'Claire', 'Mei', 'Olga', 'Isha'],
};
export const nameOf = (p: Persona) => {
  if (p.special) return p.special === 'manoj' ? 'Manoj' : p.special === 'amma' ? 'Amma' : p.special === 'grace' ? 'Grace' : 'Mayor Vraîe';
  const l = FIRST[p.kind === 'hijabi' ? 'h' : p.kind === 'tourist' ? (p.fem ? 'fv' : 'mv') : p.fem ? 'f' : 'm'];
  return (p.kind === 'police' ? 'Constable ' : p.kind === 'medic' ? (p.fem ? 'Nurse ' : 'Doctor ') : '') + l[(p.id * 7 + 3) % l.length];
};

/** small talk: an opening, then [what you can answer, what they say to that] */
type Chat = [string, [string, string], [string, string]];
const CHAT: Record<Kind, Chat[]> = {
  police: [
    ['Three complaints this morning. Two were about a rooster. The same rooster.', ['Did you catch it?', 'It has a good lawyer.'], ['And the third?', 'The rooster’s owner. About the other two.']],
    ['I stand here eight hours and people ask me one thing: where is the bus stop?', ['Where is it?', 'You’re doing it now also. Behind you, sir.'], ['Thank you for your work', 'You’re the first today. Go safely.']],
    ['If you see something wrong, ring 119. Don’t be a hero. Heroes make a lot of paperwork.', ['I’ll remember that', 'Good. One, one, nine. My son could say it before he could say “Thaththa”.'], ['I drive carefully', 'Everybody tells me that. Usually beside a dented car.']],
  ],
  medic: [
    ['A man came in with a fish hook in his thumb. The fish was still on it.', ['What did you do?', 'Took out the hook. He took the fish. Fair is fair.'], ['Is he all right?', 'He asked if we had any lime.']],
    ['Drink water. I say it forty times a day. Colombo will dry you like a papadam.', ['I’ll drink some now', 'Good. King coconut also counts.'], ['Forty times?', 'Forty-one now.']],
    ['One, nine, nine, zero. It’s free, day or night, and we come. Tell your family the number.', ['I will', 'That’s the best thing you’ll do today.'], ['How fast?', 'It depends on who is parked on the corner.']],
  ],
  office: [
    ['I’ve been in meetings since eight. One of them was about having fewer meetings.', ['Did it work?', 'We’re meeting again on Thursday to find out.'], ['Quit and sell kottu', 'Don’t tempt me. My kottu is better than my spreadsheets.']],
    ['Two hours from Kottawa this morning. Two hours! I could have flown to India.', ['Try the train', 'The train is faster, but then you have to be brave. You’ve seen the doors.'], ['Move closer?', 'On my salary? I could afford a parking space. For one evening.']],
    ['Have you eaten? There’s a rice and curry place behind the bank. Six curries. I’m going back for the dhal alone.', ['Tell me where', 'Follow the people walking quickly at 12.15. That’s the secret.'], ['I had lunch', 'Lunch is not a meal, it’s a commitment. Have another one.']],
  ],
  casual: [
    ['Did you see the match? Don’t tell me the score. Actually, tell me. No, don’t.', ['We won', 'I knew it! I didn’t watch, so we won. I can never watch again.'], ['We lost', 'Aiyo. It’s because I watched the first over. My fault.']],
    ['I’m waiting for a friend. He said “on the way”. So he’s still in the shower.', ['Call him', 'I did. I could hear the water.'], ['How long now?', 'Forty minutes. In Colombo that’s early.']],
    ['Best isso vadai is at Galle Face. The ones with the prawns on top. Don’t wear a white shirt.', ['I’m going now', 'Good. Ask for extra onion and lime.'], ['Too spicy for me', 'Then you’re doing it right. The crying is part of it.']],
  ],
  sarong: [
    ['Hot, no? It’ll rain by evening. My knee says so, and my knee is better than the news.', ['I’ll get an umbrella', 'Take two. You’ll lose one on the bus.'], ['The sky is clear!', 'The sky lies. The knee doesn’t.']],
    ['I’ve sold king coconut on this side of town for thirty years. I can tell a ripe one by the sound.', ['How does it sound?', 'Tok, tok. If it goes tuk, that’s a three-wheeler.'], ['Thirty years!', 'Same corner, same knife. Only the price has changed.']],
    ['Everybody’s running, running. Where to? The sea is that way, and it isn’t going anywhere.', ['You’re right', 'Sit five minutes. Have a plain tea. Then run.'], ['I’m late', 'You were late before you met me, putha.']],
  ],
  saree: [
    ['I’m going to the market before the good mangoes finish. Karuthakolomban, the small ones. Nothing else is a mango.', ['Which stall?', 'The one where they let you smell first. If they don’t let you smell, walk away.'], ['I like the big ones', 'Then you like looking at mangoes, not eating them.']],
    ['My son says he’ll call on Sunday. Which Sunday, he didn’t say.', ['He’s just busy', 'I know. I’m making lamprais this week, so he’ll suddenly be free.'], ['Call your mother: noted', 'Good child. Do it today, not on Sunday.']],
    ['Six yards of saree, one bus, one free seat. Every morning is an adventure.', ['Do you win?', 'Always. I have very good elbows.'], ['Take a tuk-tuk', 'With this traffic? The bus conductor sings. Tuk-tuk has no singing.']],
  ],
  dress: [
    ['I’m choosing a cake for my sister. Ribbon cake or love cake? This is dividing the family.', ['Love cake', 'Correct. I’ll tell them a stranger decided it.'], ['Ribbon cake', 'Brave. My grandmother would like a word with you.']],
    ['I walked from the park. The big trees make you forget there’s a city round them.', ['It’s peaceful', 'Until the school vans come at half past one. Then run.'], ['Which park?', 'Viharamahadevi, opposite the Town Hall. Go early in the morning.']],
    ['Somebody just asked me the way to the Lotus Tower. I pointed up.', ['Fair enough', 'They still went the wrong way.'], ['Have you been up?', 'Once. I found my own roof. My washing was out in the rain.']],
  ],
  hijabi: [
    ['I’m off to Pettah for fabric. Main Street, First Cross, Second Cross. You go in for one metre and come out with ten.', ['Any tips?', 'Smile, ask the price, then look at the next shop. The price comes down by itself.'], ['Sounds tiring', 'It’s my exercise. Better than a gym, and I get curtains.']],
    ['My aunt’s watalappan is the best in Colombo. She won’t give the recipe. She says “some jaggery” and smiles.', ['How much jaggery?', '“Some.” I told you. We’ve been trying for years.'], ['I need to try it', 'Come at Eid. Nobody leaves our house hungry. It isn’t allowed.']],
    ['I study in the library near here. It’s the only place in Colombo without horns.', ['What do you study?', 'Civil engineering. One day I’ll fix that junction. You know the one.'], ['Good luck', 'Thank you! Exams don’t care about the heat, sadly.']],
  ],
  genz: [
    ['Bro, is there a plug point anywhere? I’m on two percent. This is an emergency.', ['Try the mall', 'Legend. Fourth floor, food court, behind the plant. I know the one.'], ['Look at the city instead', 'Okay, that’s actually deep. I’d post it, but, two percent.']],
    ['We’re going thrifting, then kottu, then somebody’s rooftop. No plan. That is the plan.', ['Sounds perfect', 'It always rains by the rooftop part.'], ['Be home by ten', 'You sound exactly like my amma. Did she send you?']],
    ['I’m trying to start a band. We have three drummers and nobody who can sing.', ['Three drummers?!', 'It’s Sri Lanka. Everyone is a drummer. Give them a table.'], ['I can sing', 'You’re in. Practice is Saturday. Bring a drummer.']],
  ],
  tourist: [
    ['Hi! I crossed the road by myself today. I just walked slowly and believed in it.', ['That’s how it’s done', 'A lady held my arm for the second half. I think she was seventy.'], ['Use the zebra crossing', 'I did! I think it’s a decoration.']],
    ['I ordered “not spicy” and I can’t feel my face. It was wonderful.', ['Drink some thambili', 'The orange coconut? I’ve had four. I love it here.'], ['Next time say “no chilli”', 'I did! He said “no chilli”, and then he smiled.']],
    ['Everybody asks where I’m from and if I’ve had tea. I’ve had eleven teas since breakfast.', ['Have a twelfth', 'You know, I think I will.'], ['Where are you from?', 'Far away. But a man in Pettah has a cousin there, of course.']],
  ],
  elder: [
    ['When I was small you could see the harbour from here. Now I see somebody’s gym.', ['What was it like?', 'Quieter. Slower. We complained then, too.'], ['Do you miss it?', 'I miss my knees more.']],
    ['I walk every day at this time. The doctor said twenty minutes. I do forty, so that I can have a sweet afterwards.', ['Does he know?', 'He knows about the walking.'], ['Which sweet?', 'Kavum. Don’t tell my daughter.']],
    ['You young people never look up. The best part of an old building is always above the shop sign.', ['I’ll look up', 'Good. But not while you’re crossing.'], ['Any favourite?', 'Chatham Street. Stand near the clock tower and turn round slowly.']],
  ],
};

const HELLO: Record<Kind, string[]> = {
  police: ['Yes, sir? Everything all right?', 'Ayubowan. Need any help?', 'Keep to the pavement, please. Yes, tell me.'], medic: ['Hello. Are you hurt, or only looking?', 'Yes? Sit down if you feel faint.'],
  office: ['Hello. Quick one, I’m on my break.', 'Yes? You look lost. Or I do.'], casual: ['Hey, how’s it going?', 'Hello, hello!', 'Ayubowan!'], sarong: ['Ah, hello, putha.', 'Come, come. Kohomada?'],
  saree: ['Ayubowan, child.', 'Vanakkam! Yes, tell me.', 'Hello, dear.'], dress: ['Hi there!', 'Hello! Lovely day to be out.'], hijabi: ['Hello! Salaam.', 'Hi! Can I help you?'], genz: ['Yo!', 'Hey, what’s up?', 'Machan! Do I know you?'],
  tourist: ['Hi! Do you live here?', 'Oh, hello! Everyone’s so friendly.'], elder: ['Ah, hello, my child.', 'Good to see somebody stop and talk.'],
};
const LATE = ['You’re out late too, ah?', 'Hello. Quiet at this hour, no? I like it.', 'Can’t sleep either?'];
const BYE = ['Bye', 'I should go', 'See you around'];

const go = (text: string, to?: Reply['to']): Reply => ({ text, to });

/** a story page by page, then `after` */
export function tell(s: Story, w: World, after: () => Line | null, last = 'What a story'): Line {
  const page = (i: number): Line => {
    if (i === s.pages.length - 1) w.told(s);
    return { say: s.pages[i], replies: i + 1 < s.pages.length ? [go('Go on', () => page(i + 1))] : [go(last, after)] };
  };
  return page(0);
}

/** a different turn of phrase each time the same person is asked again */
const met = new Map<number, number>();

export function conversation(p: Persona, w: World): Line {
  if (p.special === 'manoj') return manoj(w);
  if (p.special === 'mayor') return mayor(w);
  const n = met.get(p.id) ?? 0, mix = p.id * 5 + n;
  met.set(p.id, n + 1);
  const hi = HELLO[p.kind];
  return hub(p, w, n ? 'You again! Hello, hello.' : w.night && (w.hour > 22 || w.hour < 5) ? LATE[mix % LATE.length] : hi[mix % hi.length], new Set(), mix);
}

function hub(p: Persona, w: World, say: string, used: Set<string>, mix: number): Line {
  const back = (s: string) => () => hub(p, w, s, used, mix + 1);
  const r: Reply[] = [];
  if (!used.has('chat')) r.push(go('How’s your day?', () => {
    used.add('chat');
    const c = CHAT[p.kind][mix % CHAT[p.kind].length];
    return { say: c[0], replies: [go(c[1][0], back(c[1][1])), go(c[2][0], back(c[2][1]))] };
  }));
  // visitors don't know the old stories, they collect them too
  if (!used.has('story')) r.push(go('Do you know a story about Colombo?', () => {
    used.add('story');
    if (p.kind === 'tourist') return { say: 'I only got here on Tuesday! But a man with a selfie stick at Galle Face told me a great one. And they say the mayor knows a few.', replies: [go('Thanks, I’ll ask them', back('Tell me if you hear a good one!'))] };
    return tell(w.book.pick(w.x, w.z), w, back('You have to know where you live, no?'));
  }));
  if (!used.has('way')) r.push(go('What should I see near here?', () => {
    used.add('way');
    const l = w.unseen();
    if (!l) return { say: 'You’ve been everywhere already! You should be telling me.', replies: [go('Ha, maybe', back('Come, tell me your favourite, then.'))] };
    return { say: `Have you been to ${l.n}? ${l.info}`, replies: [go('Show me the way', () => { w.lead(l.x, l.z, l.n); return back('Follow the yellow light. Go carefully!')(); }), go('Maybe later', back('It’s been there a long time. It’ll wait.'))] };
  }));
  else if (p.kind !== 'tourist' && !used.has('work')) r.push(go('Do you know of any work?', () => {
    used.add('work');
    return { say: ['They always need bus drivers. Fish sells well too, if you have the patience.', 'Drive a tuk-tuk, catch fish, take a bus out. This city pays people who turn up.'][mix % 2], replies: [go('Show me the jobs', () => { w.jobs(); return null; }), go('Not today', back('Good. Rest is also work.'))] };
  }));
  r.push(go(BYE[mix % BYE.length]));
  return { say, replies: r };
}

/** the stories one of the two of them tells, untold ones first, two at a time */
function tales(by: 'manoj' | 'mayor', w: World, after: () => Line): Reply[] {
  const mine = STORIES.filter((s) => s.by === by), fresh = mine.filter((s) => !w.book.heard.has(s.id)), again = mine.filter((s) => w.book.heard.has(s.id));
  return [...fresh, ...again].slice(0, 2).map((s) => go(`${w.book.heard.has(s.id) ? 'Again: ' : ''}${s.title}`, () => tell(s, w, after)));
}

let onAir = false;
function manoj(w: World): Line {
  const hub = (say: string): Line => ({ say, replies: [
    ...tales('manoj', w, () => hub('See? Every corner has one. Which one next?')),
    go('Can I be in your video?', () => {
      onAir = true;
      return { say: 'Of course! Come, stand here, sea behind us. Say: “Colombo, let’s go!”', replies: [
        go('“Colombo, let’s go!”', () => hub('Perfect! First take! Nobody ever gets it on the first take.')),
        go('Wave shyly', () => hub('Ha! That’s even better. The shy ones get the most comments.'))] };
    }),
    go('Where should I go next?', () => {
      const mayor = STORIES.find((s) => s.id === 'townhall')!;
      if (!w.book.heard.has('townhall')) return { say: 'Go to the Town Hall, opposite Viharamahadevi Park, and talk to the mayor. Ask about the building. Seriously, just ask.', replies: [go('Show me the way', () => { w.lead(mayor.x, mayor.z, 'Town Hall: meet the mayor'); return hub('Yellow light, straight there. Tell the mayor I said hi!'); }), go('Maybe later', () => hub('No rush. I’m here all day, chasing the light.'))] };
      const l = w.unseen();
      return l ? { say: `${l.n}! ${l.info}`, replies: [go('Show me the way', () => { w.lead(l.x, l.z, l.n); return hub('Go, go! And film it sideways, please.'); }), go('Maybe later', () => hub('It’ll still be there.'))] } : hub('You’ve seen every place on my list. You should be making the series!');
    }),
    go('Got another outfit?', wardrobe),
    go('I’ll let you film'),
  ] });
  function wardrobe(): Line {
    return { say: 'A creator always packs spares! Which one is best for the camera?', replies: [
      ...MANOJ_OUTFITS.map((o, i) => ({ o, i })).filter(({ i }) => i !== w.outfit).map(({ o, i }) => go(o.name, () => { w.wear(i); w.outfit = i; return hub(o.say); })),
      go('Stay as you are', () => hub('Good. Changing behind a palm tree is not easy.'))] };
  }
  return hub(onAir ? 'My co-star is back! What shall we talk about?' : '…and that’s Galle Face, everybody! Oh, hi! I’m Manoj. I’ve just finished my 100 Days of Colombo series, and people still stop me with stories. Want to hear one?');
}

function mayor(w: World): Line {
  const hub = (say: string): Line => ({ say, replies: [
    ...tales('mayor', w, () => hub('What else would you like to know?')),
    go('What does the council do?', () => ({ say: 'The things you only notice when they stop: rubbish, drains, street lamps, parks, libraries, clinics. If your street is clean, somebody was up at four in the morning.', replies: [go('I never thought of that', () => hub('Say good morning to them. It costs nothing.')), go('It’s a big job', () => hub('It’s a big city. It takes everybody in it.'))] })),
    go('Any advice for a newcomer?', () => ({ say: 'Walk. You can’t know Colombo through a car window. Go from the park to Pettah to the sea in one day, and talk to people on the way.', replies: [go('I will', () => hub('Good. And drink water!')), go('In this heat?', () => hub('Go early, and stay under the trees.'))] })),
    go('What a beautiful saree', () => ({ say: 'Thank you! I keep a few in the office, for long days. Which would you choose?', replies: [
      ...MAYOR_OUTFITS.map((o, i) => ({ o, i })).filter(({ i }) => i !== w.saree).map(({ o, i }) => go(o.name, () => { w.drape(i); w.saree = i; return hub(o.say); })),
      go('This one is perfect', () => hub('Then I’ll keep it on.'))] })),
    go('Thank you, Mayor'),
  ] });
  return hub(w.book.heard.has('townhall') ? 'Welcome back to the Town Hall. What can I tell you?' : 'Ayubowan, and welcome to the Colombo Municipal Council. I’m Vraîe. This building belongs to everyone in the city. Shall I tell you about it?');
}
