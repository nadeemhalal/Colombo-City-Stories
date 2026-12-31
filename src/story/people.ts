import { ACC, HAIR, HEAD, LOWER, TOP } from '../people/models';
import type { Look } from '../people/looks';
import { read } from '../game/wallet';

// Everyone and everything here is invented for the story.

export interface Contact { id: string; name: string; role: string; number: string; color: string; /** not in the list until they have been in touch */ hidden?: boolean; /** what they say to a photo */ photo?: string }
export const CONTACTS: Contact[] = [
  { id: 'police', name: 'Police emergency', role: 'Any time, day or night', number: '119', color: '#27477d' },
  { id: 'ambulance', name: 'Ambulance', role: 'Suwa Seriya, free, day or night', number: '1990', color: '#1c9a56' },
  { id: 'dilani', name: 'Inspector Dilani', role: 'Dilani Jayasuriya, Colombo police', number: '000 555 0119', color: '#6a5a34', hidden: true, photo: 'Is this evidence? If not, please keep this line free.' },
  { id: 'amma', name: 'Amma', role: 'Home, Maradana', number: '000 555 0101', color: '#a8425a', photo: 'Very nice putha. You look thin.' },
  { id: 'grace', name: 'Grace ♥', role: 'Your wife, in the US', number: '000 555 0133', color: '#7a4a9a', photo: 'I’m saving this one. You look tired. You look like you.' },
  { id: 'nilu', name: 'Nilu', role: 'Nilu Fernando, garage in Maradana', number: '000 555 0144', color: '#2f7a5a', photo: 'Ha! Saved. I’m using that against you one day.' },
  { id: 'farook', name: 'Farook Nana', role: 'Trader, Pettah', number: '000 555 0162', color: '#9a6a24', photo: 'Good picture. I know a man who would frame it. Fair price.' },
  { id: 'selvam', name: 'Captain Selvam', role: 'Fisherman, retired', number: '000 555 0178', color: '#2a6a8a', photo: 'My phone shows it very small. I am sure it is good.' },
  { id: 'unknown', name: 'Unknown number', role: 'No name', number: 'Withheld', color: '#3a3d44', hidden: true },
];
export const contact = (id: string): Contact => CONTACTS.find((c) => c.id === id) ?? { id, name: id.slice(1), role: 'Not in your contacts', number: id.slice(1), color: '#555a63' };

/** messages Midan can send any time, and what comes back */
export const SMALL_TALK: Record<string, [string, string][]> = {
  amma: [['I’m eating properly, Amma.', 'You said that from America also. Come home early, I’m making polos.'], ['How are you sleeping?', 'I leave the lamp on under Ruwan’s photo. Don’t tell the neighbours.'], ['What did the doctor say?', 'He says operation, I say paracetamol. Don’t you worry about money for me.'], ['Lock the door tonight.', 'Why are you saying that? Midan? What has happened?']],
  grace: [['I’m safe. I miss you.', 'I keep setting the alarm for your shift. I can’t make myself turn it off.'], ['I’ll find a way back.', 'I know you will. Just don’t do anything you couldn’t tell me about.'], ['How are you holding up?', 'Working. Sleeping on your side of the bed. Ask me again tomorrow.']],
  nilu: [['Did Ruwan say anything to you?', 'Only that he wanted to stop. He never said stop what. I should have asked.'], ['Is my tuk-tuk ready?', 'It moves, it stops, it makes a noise in between. So yes.'], ['Thank you. For everything.', 'Don’t get soft. Bring short eats.']],
  farook: [['Heard anything in Pettah?', 'I hear everything in Pettah. Some of it I pay to forget.'], ['Who runs the lane now?', 'Not on the phone, son. Never that question on the phone.']],
  selvam: [['How’s the sea today, Captain?', 'Flat on top. That tells you nothing.'], ['You were there when they found him.', 'I was. Come and see me one day, and bring no one with you.']],
  dilani: [['Any news?', 'When there is, you’ll hear it from me and nobody else. Remember that.']],
};

/** Midan's Facebook feed; it knows what has happened in the story */
export const FEED = () => [
  ...(Number(read('seeColombo.story')) >= 1 ? [
    { id: 'f0', by: 'Pettah Traders’ Noticeboard', when: 'Last night', text: 'Police jeep in the lane behind the clock tower, two men taken. Shutters were down before the siren stopped. Nobody saw anything, as usual.', likes: 412, comments: 96, top: 'Somebody finally picked up a phone. Respect.' },
  ] : []),
  { id: 'f1', by: 'Nilu Fernando', when: '2 h', text: 'Three months today. The kettle in the garage is still on his setting. We miss you, Ruwan.', likes: 143, comments: 38, top: 'Midan Dias: Thank you, Nilu.' },
  { id: 'f2', by: 'Colombo Commuters', when: '4 h', text: 'Galle Road is not a road this evening. It is a car park with ambitions.', likes: 1290, comments: 204, top: 'Been at the same traffic light since Tuesday.' },
  { id: 'f3', by: 'Harbour Families Association', when: '1 d', text: 'Another meeting asking why the camera at Gate 4 was “under repair” on the night of the 26th. Another meeting with no answer.', likes: 687, comments: 151, top: 'Under repair every time somebody’s son goes missing.' },
  { id: 'f4', by: 'Lost & Found Maradana', when: '1 d', text: 'Found: one brown dog, very calm, knows how to open a fridge.', likes: 2210, comments: 317, top: 'Not lost. He is on holiday from us.' },
  { id: 'f5', by: 'Farook Traders', when: '2 d', text: 'Umbrellas, padlocks, torches. Rainy season, dark season. We have your size.', likes: 34, comments: 5, top: '' },
];
export const TIKTOKS = [
  { id: 't1', by: '@colombo.after.dark', text: 'Nobody told me the Lotus Tower looks like this from the water 😮 #colombo #night', likes: 48200, art: 'lotus' },
  { id: 't2', by: '@pettah.daily', text: 'POV: you said you’d “just look” in Pettah and now you own four padlocks #pettah', likes: 21700, art: 'pettah' },
  { id: 't3', by: '@metro.window.seat', text: 'Window seat gang. Rate this ride from 1 to “missed my stop” #metrobus', likes: 9340, art: 'metro' },
  { id: 't4', by: '@amma.approved', text: 'Kiribath cut like a professional. If your lines aren’t straight we can’t be friends #kiribath', likes: 77100, art: 'kiribath' },
  { id: 't5', by: '@galleface.sunset', text: 'Day 212 of filming the same sunset. It’s never the same sunset #galleface', likes: 15600, art: 'galleface' },
];

// ---------------------------------------------------------------- how the people of the story look
const man = (l: Partial<Look>): Look => ({ kind: 'casual', lower: LOWER.trousers, top: TOP.tshirt, hair: HAIR.buzz, head: HEAD.none, acc: 0, skin: 0x7c5239, topC: 0x1f1f22, lowerC: 0x2c3e5c, hairC: 0x15110e, accent: 0x1f1f22, shoe: 0x241c18, fem: 0, stoop: 0, height: 1.74, girth: 1.05, speed: 1, ...l });
export const GRACE: Look = man({ kind: 'casual', fem: 1, lower: LOWER.trousers, top: TOP.blouse, topC: 0xb9574a, lowerC: 0x34476b, hair: HAIR.long, hairC: 0x2a1a12, skin: 0xa87452, accent: 0xb9574a, shoe: 0xe6e2da, height: 1.67, girth: 0.98 });
const KHAKI = 0xa8946a, uniform: Partial<Look> = { kind: 'office', top: TOP.shirt, topC: KHAKI, lowerC: 0x8d7a52, shoe: 0x1a1614 };
export const CAST: { id: string; look: Look }[] = [
  { id: 'gamini', look: man({ kind: 'elder', top: TOP.shortShirt, topC: 0xe8e3d6, lowerC: 0x3a3f4a, hair: HAIR.short, hairC: 0x8c8780, acc: ACC.moustache | ACC.watch, skin: 0x8b5d40, height: 1.7, girth: 1.25, shoe: 0x3a2618 }) },
  { id: 'blade', look: man({ acc: ACC.moustache | ACC.beard, height: 1.84, girth: 1.14 }) },
  { id: 'kite', look: man({ top: TOP.hoodie, topC: 0x5a1f24, lowerC: 0x23262c, hair: HAIR.short, acc: ACC.scruff, height: 1.72, girth: 0.95, skin: 0x9a6847 }) },
  { id: 'dilani', look: man({ ...uniform, fem: 1, hair: HAIR.bun, height: 1.66, girth: 1.02, skin: 0x8b5d40 }) },
  { id: 'grace', look: GRACE },
  { id: 'officer1', look: man({ ...uniform, head: HEAD.cap, accent: 0x5a4a2a, acc: ACC.moustache, height: 1.76 }) },
  { id: 'officer2', look: man({ ...uniform, head: HEAD.cap, accent: 0x5a4a2a, height: 1.79, skin: 0x6b4630 }) },
];
