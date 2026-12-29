import { read, store } from '../game/wallet';

/** A true story about the city, told a page at a time. (x, z): the place it belongs to. */
export interface Story { id: string; title: string; where: string; x: number; z: number; pages: string[]; by?: 'manoj' | 'mayor' }

// Checked against published sources where possible (see README, which lists what was not confirmed).
export const STORIES: Story[] = [
  // ---- Manoj, at Galle Face
  { id: 'ladies', by: 'manoj', title: 'For the ladies and children', where: 'Galle Face Green', x: 216, z: 1142, pages: [
    'This lawn we’re standing on? A governor called Sir Henry Ward laid out the walk here in the 1850s. It was finished in 1859.',
    'There’s an old stone where he asks the governors after him to look after it, for the ladies and children of Colombo.',
    'More than 160 years later: kites, isso vadai, couples hiding under umbrellas. I’d say they listened to him.'] },
  { id: 'kuttan', by: 'manoj', title: 'The doorman who stayed 72 years', where: 'Galle Face Hotel', x: 352, z: 1620, pages: [
    'See the old hotel at the south end of the Green? Mr. Kuttan started there in 1942, as a waiter. He’d come over from Kerala looking for work.',
    'He became the doorman: white uniform, big silver moustache, palms together for every single guest. Kings, film stars, backpackers, all the same.',
    'He was still working there when he passed away in 2014, aged 94. Seventy-two years at one hotel. I can’t even finish one video in a day.'] },
  { id: 'lighthouse', by: 'manoj', title: 'The clock that became a lighthouse', where: 'Chatham Street, Fort', x: 0, z: 0, pages: [
    'In Fort there’s a clock tower standing in the middle of the road. It was finished in 1857, and the design is credited to Emily Ward, the governor’s wife.',
    'The clock came from Dent, the same London firm that made the one we call Big Ben.',
    'Then somebody noticed it was the tallest thing around and put a light on top for the ships. By 1952 the new buildings hid it, so it went back to just telling the time.'] },
  { id: 'raid', by: 'manoj', title: 'Fighter planes at the racecourse', where: 'Colombo Racecourse', x: 2232, z: 3281, pages: [
    'You know the Racecourse, where everybody goes for coffee? In 1942 it was a secret airfield. They ran a landing strip straight across the horse track.',
    'On Easter Sunday that year, Japanese planes came to bomb Colombo. It seems they had no idea the strip was there.',
    'Hurricanes took off from the racecourse to meet them, and many never came back. Next time you’re there with an iced coffee, look at how long and flat the ground is.'] },
  // ---- the mayor, in the Town Hall
  { id: 'townhall', by: 'mayor', title: 'A hall for a growing city', where: 'Colombo Town Hall', x: 2286, z: 2126, pages: [
    'Welcome to the Town Hall. The first stone was laid in May 1924, by the mayor of the day, Thomas Reid.',
    'The old hall was in Pettah, and the city had outgrown it. There was a competition for the design, and S. J. Edwards won it. The doors opened in 1928.',
    'The spot was suggested by Patrick Geddes, a town planner who believed a city should be planned around how people live. That’s why the front door looks at a park and not at another building.'] },
  { id: 'garden', by: 'mayor', title: 'The Garden City of the East', where: 'Cinnamon Gardens', x: 2100, z: 2368, pages: [
    'Everything around this building was once planted with cinnamon. That’s where the name Cinnamon Gardens comes from.',
    'In 1921 Patrick Geddes drew up a plan for Colombo: wide roads, big shade trees, parks people could walk to. He imagined a Garden City of the East.',
    'Not all of it was built, but the trees over these streets are part of that idea. Somebody planted them knowing they’d never sit in the shade.'] },
  { id: 'park', by: 'mayor', title: 'The park with two names', where: 'Viharamahadevi Park', x: 2100, z: 2368, pages: [
    'The park across the road was called Victoria Park, after the British queen.',
    'After independence it was renamed for a queen of our own: Viharamahadevi, the mother of King Dutugemunu.',
    'The legend says she offered herself to the sea to save her people, and the waves carried her safely to shore. It’s a good thing to remember on the way to the swings.'] },
  // ---- told by people in the street
  { id: 'name', title: 'Where the name comes from', where: 'Colombo Harbour', x: 700, z: -500, pages: [
    'Why “Colombo”? Nobody agrees! Some say Kola-amba-thota: the harbour with the leafy mango tree.',
    'Robert Knox, an Englishman held in Kandy for nearly twenty years, also wrote that it was named after a tree called Ambo. One that gave leaves but no fruit.',
    'The Portuguese wrote it down as Colombo, and that was that. A whole city, maybe named after a mango tree with no mangoes.'] },
  { id: 'crocodiles', title: 'Crocodiles in the Beira', where: 'Kompannavidiya', x: 1125, z: 1500, pages: [
    'Kompannavidiya was called Slave Island in English for a long, long time. It’s a hard story. Enslaved people from Africa were kept there under the Dutch, with the lake on almost every side.',
    'They say crocodiles were put in the Beira to stop anyone swimming away.',
    'These days people prefer Kompannavidiya, “Company Street”. But the old name shouldn’t be forgotten. Somebody’s grandmother’s grandmother lived it.'] },
  { id: 'caiman', title: 'The gate of the crocodile', where: 'Kayman’s Gate, Pettah', x: 1401, z: -406, pages: [
    'There’s an old bell tower in Pettah with traffic all around it: Kayman’s Gate. “Kaaiman” is Dutch for crocodile.',
    'The bell itself is said to be older than the tower. It came from a Portuguese church in Kotte, and the Dutch hung it here.',
    'They rang it at night: gates closed, lamps out. Try telling Pettah to be quiet now!'] },
  { id: 'wolves', title: 'The valley with no wolves', where: 'Wolvendaal Church', x: 1791, z: -808, pages: [
    'Wolvendaal means “valley of the wolves” in Dutch. But Sri Lanka has no wolves!',
    'It was marsh and scrub in those days, and jackals used to howl there at night. The story goes that the Dutch heard them and thought: wolves.',
    'So the church they finished there in 1757 is named after an animal that never set foot in it.'] },
  { id: 'redmosque', title: 'The red and white landmark', where: 'Red Mosque, Pettah', x: 974.9, z: -404.6, pages: [
    'The Red Mosque in Pettah, Jami Ul-Alfar, was finished in 1909 by the Indian Muslim traders of the area.',
    'People say sailors coming in to the harbour looked for its red and white stripes to know they had reached Colombo.',
    'Domes, arches, a clock tower, and every bit of it striped or chequered. Photographers come from all over the world. We just walk past it to buy cloth.'] },
  { id: 'trams', title: 'When Colombo had trams', where: 'Pettah and Borella', x: 1250, z: -390, pages: [
    'My grandfather went to work by tram. Yes, here! Electric trams ran in Colombo from 1899 until 1960.',
    'One line went from Fort to Grandpass, another past the railway station to Borella.',
    'They say bits of the old rail still show through the road near the Old Town Hall. Look down when you cross. Actually no, look at the buses first.'] },
  { id: 'olcott', title: 'The colonel outside the station', where: 'Fort Railway Station', x: 803.7, z: 95.4, pages: [
    'The statue outside Fort Station, with the beard? That’s Henry Steel Olcott. An American, a colonel from their Civil War.',
    'He came here in 1880, became a Buddhist, and helped start Buddhist schools across the island. Some of the biggest schools in Colombo go back to that.',
    'So every morning, thousands of people running for the train go past a colonel from New Jersey.'] },
  { id: 'vel', title: 'The silver chariot', where: 'Galle Road, Bambalapitiya', x: 1619, z: 4851, pages: [
    'If you’re here for Vel, don’t even think of driving. The chariot goes all the way from the kovil in Pettah to the one in Bambalapitiya, and the city has done this since 1874.',
    'There’s drumming, flowers, coconuts smashed on the road, and people of every religion standing on Galle Road to watch.',
    'My mother used to lift me up to see it. Now I lift my own.'] },
  { id: 'lotus', title: 'The lotus over the lake', where: 'Lotus Tower', x: 1712, z: 852, pages: [
    'The Lotus Tower is about 350 metres tall. When it opened in 2019, it was the first thing in Colombo you could see from everywhere.',
    'The lotus is for purity: it grows from the mud and comes up clean. The bud at the top is made like one that’s about to open.',
    'I use it to find my way home. If the tower’s on the wrong side, I’m on the wrong bus.'] },
];

const KEY = 'seeColombo.stories';
/** the stories the player has been told, kept in the browser */
export class StoryBook {
  readonly heard: Set<string>;
  constructor() { let a: unknown; try { a = JSON.parse(read(KEY) ?? '[]'); } catch { a = []; } this.heard = new Set(Array.isArray(a) ? a : []); }
  /** true the first time */
  add(id: string) {
    if (this.heard.has(id)) return false;
    this.heard.add(id);
    store(KEY, JSON.stringify([...this.heard]));
    return true;
  }
  /** something from round here that hasn't been told yet, or an old favourite */
  pick(x: number, z: number, not?: string): Story {
    const d = (s: Story) => Math.hypot(s.x - x, s.z - z), all = STORIES.filter((s) => !s.by && s.id !== not);
    const fresh = all.filter((s) => !this.heard.has(s.id));
    return (fresh.length ? fresh : all).sort((a, b) => d(a) - d(b))[0];
  }
}
