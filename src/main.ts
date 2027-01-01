import * as THREE from 'three';
import './style.css';
import { countPlay, countStart, countVisit } from './visits';
import { earlySamples } from './world/earlyShaders';
import { unpackCity } from './world/cityFile';
import { fetchTextures } from './world/surfaceTextures';
import { buildFarMask, buildWalkMask, isLand } from './world/landmask';
import { Collision } from './world/collision';
import { buildGround, buildSurfaces } from './world/ground';
import { buildWater } from './world/water';
import { BigWaves, OCEAN_WEST } from './world/bigWaves';
import { SeaLife } from './world/seaLife';
import { buildBuildings } from './world/buildings';
import { cullByDistance, still } from './world/geom';
import { Trees } from './world/trees';
import { ContactShadows } from './world/contactShadows';
import { Beams } from './world/beams';
import { plantStreets } from './world/streetTrees';
import { Weather, wet as damp } from './world/weather';
import { mendRoads, RoadIndex } from './world/roads';
import { PHONE } from './ui/device';
import { watchStrip } from './ui/strip';
import { Sight } from './world/sight';
import { skyUniforms } from './world/clouds';
import { prepareHalts, Stations as Halts } from './world/stations';
import { CityLimits, plantLimits } from './world/cityLimits';
import { Grass, Growth } from './world/greenery';
import { Rides } from './game/ride';
import { softShadows } from './world/softShadows';
import { prepareDecks } from './world/decks';
import { buildKalyani } from './world/kalyani';
import { prepareSeafront } from './world/seafront';
import { buildPortCity } from './world/portCity';
import { buildLandmarks } from './world/landmarks';
import { buildItc, prepareItcSite } from './world/itc';
import { buildTowers, prepareTowerSites } from './world/towers';
import { buildFort, prepareFort } from './world/fort';
import { buildFortOld, prepareFortOld } from './world/fortOld';
import { buildGalleFaceHotel, prepareGalleFaceHotel } from './world/galleFaceHotel';
import { buildMalls, prepareMalls } from './world/malls';
import { Interiors, prepareHotels } from './world/interiors';
import { Airfield, Blast, onStrip, prepareAirfield } from './world/airfield';
import { buildTownHall, prepareTownHall } from './world/townHall';
import { buildRedMosque, MOSQUE, prepareRedMosque } from './world/redMosque';
import { buildMuseum, MUSEUM, onMuseum, prepareMuseum } from './world/museum';
import { buildTheatre, onTheatre, prepareTheatre, THEATRE } from './world/nelumPokuna';
import { buildFortStation, prepareFortStation } from './world/fortStation';
import { Statues, statueAt } from './world/statues';
import { buildTemples, onHolyGround, prepareTemples } from './world/temples';
import { buildIndependenceHall, prepareIndependenceHall } from './world/independenceHall';
import { Environment } from './world/environment';
import { StreetLights } from './world/streetlights';
import { Flights } from './world/flights';
import { Airports } from './world/airports';
import { showFlights } from './world/airportInside';
import { apronLamps, closeBorder, keepOnMap, kept, NORTH, prepareAirports } from './world/airportSite';
import { Post } from './world/post';
import { detectQuality, applyQuality, saveQuality, easeDevice, resetEase, goGentle, cutOff, Spare } from './world/quality';
import { inSteps, LONGEST, stepsFor } from './player/steps';
import { setVehicleNight, VEHICLE_TYPES, loadDetailedVehicles, loadVehicleModels } from './traffic/models';
import { StreetFurniture } from './world/streetFurniture';
import { Input } from './player/input';
import { Character } from './player/character';
import { PlayerController } from './player/controller';
import { Moves, STRIKES } from './player/moves';
import { RiggedCharacter, ROD_HAND, type PlayerFigure } from './player/riggedCharacter';
import { FollowCamera } from './player/camera';
import { renderCityMap } from './ui/mapRender';
import { Minimap } from './ui/minimap';
import { BigMap } from './ui/bigmap';
import { Hud } from './ui/hud';
import { tapAway, waits } from './ui/messages';
import { showHeld } from './ui/held';
import { TouchControls } from './ui/touch';
import { Tilt } from './player/tilt';
import { FirstPerson, Mirrors } from './player/firstPerson';
import { Taxi } from './game/taxi';
import { Beacon, km, Menu, read, rs, store, Wallet, worthOf, type Option } from './game/wallet';
import { secretFor } from './game/secrets';
import { wayOut } from './traffic/outline';
import { Trouble, type Offence } from './game/trouble';
import { Hangar } from './game/hire';
import { Way } from './game/way';
import { Homecoming } from './story/grace';
import { mendLine } from './trains/line';
import { mendBanks } from './world/banks';
import { Emergency, STAFF } from './game/emergency';
import { Health, HealthBars, wardBill } from './game/health';
import { Services } from './world/services';
import { dishesOf, onVenue, prepareVenues, type Spot as VenueSpot, VenueFronts, venueFronts, venues, venueSpots } from './world/venues';
import { PauseMenu } from './ui/pauseMenu';
import { Feedback } from './ui/feedback';
import { SettingsPanel } from './ui/settings';
import { SeaBed, Underwater, waterKind } from './world/underwater';
import { Garage } from './game/garage';
import { Stations, prepareStations } from './game/stations';
import { Skids, Smoke } from './player/smoke';
import { prepareProperty, propertyFronts, PropertyWorld } from './world/property';
import { Estate } from './game/estate';
import { Showrooms, inShowroom, prepareShowrooms, showroomFronts } from './world/showrooms';
import { CIRCUIT, buildCircuit, inPits, prepareCircuit } from './world/circuit';
import { Race } from './game/race';
import { buildOpenRoofs } from './world/openRoofs';
import { Places, preparePlaces, type Place } from './game/places';
import { Entered } from './game/entered';
import { Fishing, type Spot } from './game/fishing';
import { BusJob, LINES } from './game/busJob';
import { TrainJob } from './game/trainJob';
import { RoadGraph } from './traffic/roadGraph';
import { Traffic, HARD_HIT, STOREY, roofOf, trafficShare, type Agent, type Box, type Circle } from './traffic/traffic';
import { getsIn, TukTuk, Vehicle, isElectric } from './player/vehicle';
import { Boat, Fleet, prepareHarbour, SEA, SEA_ROOM } from './player/boat';
import { Aircraft, flownLike, type AircraftKind } from './player/aircraft';
import { setCabinLight } from './player/airliners';
import { Tumble } from './player/tumble';
import { Pedestrians, streetDensity, type Ped } from './people/pedestrians';
import { Aid } from './game/aid';
import { Chaser, struckBy, type Quarry, type World as Streets } from './game/chase';
import { loadPeople } from './people/models';
import { MANOJ_OUTFITS, MAYOR_OUTFITS } from './people/looks';
import { Phone, type Episode } from './ui/phone';
import { CAST, CONTACTS, SMALL_TALK } from './story/people';
import { Body } from './game/body';
import { Workout, TASKS } from './game/workout';
import { OUTFITS } from './player/character';
import { Admirers } from './talk/admirers';
import { Life, OPENING, startOver } from './story/life';
import { Coach } from './story/coach';
import { buildHome, GRACE_DOOR, GRACE_SIT, HOME, HOME_AMMA, HOME_BED, HOME_DOOR, HOME_FLOOR, HOME_NAME, HOME_OUT, HOME_WAKE, onVeranda, prepareHome } from './world/home';
import { answers, Episode1, type Stage } from './story/episode1';
import { EXTRA } from './story/extra';
import { Talk, type Line } from './talk/talk';
import { conversation, nameOf, tell, type World } from './talk/chatter';
import { STORIES, StoryBook, type Story } from './talk/stories';
import { Trains, type Door } from './trains/trains';
import { Sound } from './audio';

const $ = (id: string) => document.getElementById(id)!;
const setLoading = (msg: string, done?: number) => {
  // (gone already when a key was pressed before the first picture was ready)
  if (!$('loading-msg')) return;
  $('loading-msg').textContent = msg;
  if (done !== undefined) $('loading-bar').style.transform = `scaleX(${done})`;
};
class NoGraphics extends Error {}

// yield so the loading text can paint (setTimeout, not rAF, so a hidden tab still loads)
const nextFrame = () => new Promise((r) => setTimeout(r, 16));

const STORAGE_KEY = 'see-colombo:entered';
function loadVisited(): Set<string> {
  // the list from when going past was enough: everybody starts again from none, once
  try { localStorage.removeItem('see-colombo:visited'); } catch { /* storage unavailable */ }
  try { return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')); } catch { return new Set(); }
}
function saveVisited(v: Set<string>) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...v])); } catch { /* storage unavailable */ }
}

/** how deep the engines sound */
const TONE: Record<string, number> = { f1: 1.9, ferrari: 1.35, lamborghini: 1.25, mclaren: 1.2, porsche: 1.1, bugatti: 0.85, mercedes: 0.8, gtr: 0.95, audi: 1.1, bus: 0.6, metrobus: 0.6, van: 0.8, suv: 0.8, moto: 1.15 };
const PLACE_KEY = 'seeColombo.place';
interface Left { x: number; z: number; h: number; m: number; hp?: number; cars: { t: string; own: boolean; c: number; x: number; y?: number; z: number; h: number; f: number; k: number; e: boolean; /** 1 his own, 2 with papers */ m?: number }[] }
/** where he was, what time it was and which vehicles stood where, when the game was last open */
function loadPlace(): Left | null {
  try {
    const p = JSON.parse(read(PLACE_KEY) ?? 'null') as Left | null;
    return p && read('seeColombo.life') && [p.x, p.z, p.h, p.m].every(Number.isFinite) && Array.isArray(p.cars) ? p : null;
  } catch { return null; }
}

async function main() {
  setLoading('Building road networks…', 0.05);
  const download = fetch(`${import.meta.env.BASE_URL}data/city.bin`);
  download.catch(() => { /* told below */ });

  const canvas = $('game') as HTMLCanvasElement;
  // reversed depth keeps far-off surfaces from flickering and lets the GPU skip hidden pixels; three.js
  // falls back to the (much slower) logarithmic depth buffer where the browser lacks it
  let renderer: THREE.WebGLRenderer;
  // after a graphics fault browsers refuse to draw for a while: say so now, not after loading the whole city
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, reversedDepthBuffer: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' }); } catch { throw new NoGraphics(); }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(canvas.clientWidth || 1, canvas.clientHeight || 1, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // asking the driver after each shader whether it went well stops everything until it has answered
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  softShadows();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);
  const env = new Environment(scene, renderer);
  let quality = detectQuality(renderer);
  const post = new Post(renderer, scene, camera, quality === 'low' ? 0 : 4);
  applyQuality(quality, renderer, post, env.sun);
  // the player's tuk-tuk headlight
  const headlight = new THREE.SpotLight(0xfff0d0, 0, 40, 0.5, 0.7, 1.5);
  headlight.position.set(0, 1.05, 1.3);
  headlight.target.position.set(0, 0, 14);
  // always in the scene, dark until you drive: adding a light later makes every material rebuild its shader,
  // which froze the game for seconds on getting in
  scene.add(headlight, headlight.target);
  // while the map is on its way, the graphics chip gets on with the shaders. They depend on the sky's light being there
  env.update(16.5 * 60, 1, new THREE.Vector3());
  post.update(env.night, env.sunDir, env.glow);
  post.render();
  post.warmUp(earlySamples());

  const res = await download;
  if (!res.ok) throw new Error(`Could not load city data (${res.status}). Run "npm run data" first.`);
  const city = unpackCity(await res.arrayBuffer());
  fetchTextures();
  mendLine(city);
  const footbridge = prepareSeafront(city);
  const decks = prepareDecks(city);
  prepareHalts(city);
  prepareItcSite(city);
  prepareTowerSites(city);
  prepareAirfield(city);
  prepareAirports(city);
  prepareCircuit(city);
  prepareHotels(city);
  prepareFort(city);
  prepareFortOld(city);
  prepareMalls(city);
  prepareGalleFaceHotel(city);
  prepareHarbour(city);
  prepareTownHall(city);
  prepareRedMosque(city);
  prepareMuseum(city);
  prepareTheatre(city);
  prepareFortStation(city);
  prepareTemples(city);
  prepareIndependenceHall(city);
  mendBanks(city);
  prepareHome(city);
  const showroomList = prepareShowrooms(city);
  prepareVenues(city);
  prepareProperty(city);
  EXTRA?.prepare(city);
  const fuelList = prepareStations(city);
  const placeList = preparePlaces(city);
  const mended = mendRoads(city);

  setLoading('Filling Beira Lake…', 0.15);
  await nextFrame();
  const mask = buildWalkMask(city, 2.5);
  closeBorder(mask);
  mask.far = buildFarMask(city, PHONE ? 40 : 28);

  setLoading('Raising the skyline…', 0.25);
  await nextFrame();
  const collision = new Collision();
  collision.decks = decks;
  const tarmac = new RoadIndex([...city.roads, CIRCUIT]);
  for (const b of city.buildings) if (!b.model && !b.open) collision.addPolygon(b.p, b.holes, b.h);
  scene.add(buildOpenRoofs(city, collision));
  const places = new Places(placeList, collision), propertyWorld = new PropertyWorld(collision);
  scene.add(propertyWorld.group);
  const services = new Services(venues), venueWalls = new VenueFronts(collision), spots = venueSpots();
  scene.add(places.group, venueWalls.group);
  plantLimits(city, mask);
  const growth = new Growth(city);
  // (after that, as trees in the pavement don't turn a paved street green)
  plantStreets(city, collision, tarmac, mask, [...placeList, ...venueFronts(), ...showroomFronts(), ...propertyFronts()]);
  const ground = buildGround(city, mask);
  const water = buildWater(city, mask);
  const surfaces = buildSurfaces(city, decks), fine = surfaces.getObjectByName('surface-details')!;
  scene.add(water.mesh, water.slope, ground, still(surfaces));
  const buildings = buildBuildings(city);
  buildings.setGoods((ring) => collision.addPolygon(ring, undefined, 1.1));
  scene.add(buildings.group);
  // the shaders of what stands there so far, while the rest is being built
  const saved = loadPlace(), gf = city.landmarks.find((l) => l.id === 'gallefacegreen');
  const startPos = new THREE.Vector3(saved?.x ?? city.home?.x ?? gf?.x ?? 0, 0, saved?.z ?? city.home?.z ?? gf?.z ?? 0);
  void post.warmUp(scene, 0, startPos);

  setLoading('Creating hope…', 0.5);
  await nextFrame();
  const trees = await Trees.load(city, collision, `${import.meta.env.BASE_URL}models/`);
  scene.add(still(trees.far), trees.near);
  const landmarks = buildLandmarks(city, collision);
  const itc = buildItc(city, collision);
  const towers = buildTowers(collision);
  const townHall = buildTownHall(city, collision), redMosque = buildRedMosque(collision), museum = buildMuseum(collision), theatre = buildTheatre(collision), fortStation = buildFortStation(collision), temples = buildTemples(collision), independence = buildIndependenceHall(collision);
  const malls = buildMalls(collision, city.buildings.some((b) => b.n === 'One Galle Face'));
  const fort = buildFort(collision), fortOld = buildFortOld(collision), hotel = buildGalleFaceHotel(collision);
  const home = buildHome(city, collision), beyond = EXTRA?.build(collision);
  if (beyond) scene.add(beyond.group);
  const kalyani = buildKalyani(city, decks, collision);
  const portCity = buildPortCity(city, footbridge, decks, collision, mask);
  const circuit = buildCircuit(collision);
  scene.add(circuit.group);
  const statues = new Statues();
  scene.add(statues.group, landmarks.group, itc.group, towers.group, townHall.group, redMosque.group, museum.group, theatre.group, fortStation.group, temples.group, independence.group, malls.group, fort.group, fortOld.group, hotel.group, home.group, kalyani.group, portCity.group);
  const lamps = new StreetLights(city, mask, collision, decks, tarmac, [...portCity.lights, ...circuit.lights, ...apronLamps()]);
  scene.add(still(lamps.group), still(lamps.wires));
  const contact = new ContactShadows();
  let footLift = 0;
  const beams = new Beams(), weather = new Weather(scene);
  scene.add(contact.mesh, beams.mesh);
  void post.warmUp(scene, 0, startPos);

  setLoading('Drawing your map…', 0.65);
  await nextFrame();
  const visited = loadVisited();
  const cityMap = renderCityMap(city, mask);
  const minimap = new Minimap($('minimap') as HTMLCanvasElement, cityMap.canvas, cityMap.labels, city, visited);
  const bigmap = new BigMap($('bigmap-canvas') as HTMLCanvasElement, cityMap.canvas, city, visited);
  const hud = new Hud(city, visited, () => saveVisited(visited)), entered = new Entered(city, () => interiors.doorways);

  // player
  const input = new Input(canvas);
  const touch = new TouchControls(input), tilt = new Tilt();
  // the rigged model if public/models/player.glb is there, otherwise the built-in shape figure
  setLoading('Dressing Midan…', 0.72);
  const character: PlayerFigure = (await RiggedCharacter.load(`${import.meta.env.BASE_URL}models/player.glb`)) ?? new Character();
  scene.add(character.root);
  try { character.setOutfit(Number(localStorage.getItem('seeColombo.outfit') ?? 0) || 0); } catch { /* storage blocked */ }
  let outfitBannerT = 0;
  const player = new PlayerController(collision, mask);
  player.water = (x, z) => SEA + water.level(x, z);
  const overSea = (x: number, z: number) => (isLand(mask, x, z) ? -Infinity : player.water(x, z));
  const seaBed = new SeaBed(city.bounds, mask, water.shelf), under = new Underwater(scene, seaBed, mask, water.uniforms.uRipple.value);
  scene.add(under.group);
  player.bed = (x, z) => seaBed.depth(x, z);
  water.setDepth(seaBed);
  const bigWaves = new BigWaves(water.uniforms.uRipple.value, water.uniforms), seaLife = new SeaLife();
  scene.add(bigWaves.mesh, seaLife.group);
  seaLife.onSplash = (far, hard) => { if (far < 420) sound.splash(5 * hard * (1 - far / 420)); };
  seaLife.onShark = () => wallet.toast('A shark is going round you! Swim back to the shore, or get onto a boat.', 6);
  seaLife.onBite = () => { sound.splash(4); health.hurt(0.16); wallet.toast('The shark bit you. Get out of the water!', 5); };
  /** how deep the open sea is here; 0 on land and in every other water */
  const openSea = (x: number, z: number) => (waterKind(x, z) !== 'sea' || x > 1400 || isLand(mask, x, z) ? 0 : seaBed.depth(x, z));
  let worthT = 0;
  const moves = new Moves();
  /** how hard he hits */
  const body = new Body(), might = () => body.might;
  // on foot the map ends where the roads do; on the open sea he may go as far as a boat can take him
  const offMap = { x: 1e9, z: 1e9 };
  player.keepIn = (p) => {
    const { x, z } = p, B = city.bounds;
    keepOnMap(p, B);
    if (p.x === x && p.z === z) return;
    const sea = !isLand(mask, x, z) && seaBed.depth(x, z) > 1.2;
    if (sea) { p.x = offMap.x = Math.min(B.maxX - 4, Math.max(OCEAN_WEST, x)); p.z = offMap.z = Math.min(B.maxZ + SEA_ROOM, Math.max(B.minZ - SEA_ROOM, z)); }
    // (the shore beyond the map is as far as he gets, he isn't put down somewhere else)
    else if (Math.hypot(offMap.x - x, offMap.z - z) < 6) { p.x = offMap.x; p.z = offMap.z; }
  };
  const follow = new FollowCamera(camera, collision);
  follow.surface = overSea;

  /** Midan lives at his mother's: every game starts at her door */
  const spawnAt = () => {
    if (city.home) {
      player.teleport(HOME_DOOR.x, HOME_DOOR.z, 0);
      // looking at the house from the street
      player.facing = HOME_OUT + Math.PI; follow.yaw = HOME_OUT;
      return;
    }
    const gf = city.landmarks.find((l) => l.id === 'gallefacegreen');
    const sx = gf ? gf.x : 0, sz = gf ? gf.z : 0;
    player.teleport(sx, sz);
    player.facing = Math.PI; // face north toward Fort
    follow.yaw = 0;
  };

  // traffic and tuk-tuks
  setLoading('Starting the tuk-tuks…', 0.82);
  await nextFrame();
  await Promise.all([loadVehicleModels(`${import.meta.env.BASE_URL}models/`), loadPeople(`${import.meta.env.BASE_URL}models/`), buildings.loadKit(`${import.meta.env.BASE_URL}models/`)]);
  const graph = new RoadGraph(city);
  const traffic = new Traffic(graph, startPos.clone());
  scene.add(traffic.group);
  const peds = new Pedestrians(city, collision, startPos.clone(), gf ? [{ look: MANOJ_OUTFITS[0].look, wardrobe: MANOJ_OUTFITS.map((o) => o.look), x: gf.x - 5, z: gf.z - 11, heading: Math.PI / 2, name: 'manoj' }] : [], [...CAST, ...(EXTRA?.cast ?? []), ...STAFF], (x, z) => isLand(mask, x, z));
  const spare = new Spare();
  const crowdDetail = () => {
    peds.closeUp = (quality === 'high' ? 14 : 6) * [1, 0.7, 0.5][spare.level]; peds.near = [40, 26, 16][spare.level];
    buildings.setLow(quality === 'low' || spare.level > 1); buildings.setSpare(spare.level);
  };
  crowdDetail();
  scene.add(peds.group);
  setLoading('Loading experiences…', 0.88);
  await nextFrame();
  const interiors = new Interiors(city, collision, startPos);
  scene.add(interiors.group);
  // (a phone has only the insides near him: the one he is put down in must be there first)
  if (PHONE) { const put = player.teleport.bind(player); player.teleport = (x, z, y) => { interiors.ensure(x, z); put(x, z, y); }; }
  // (a pause after each big piece lets the browser clear away what it was made from)
  await nextFrame();
  const trains = new Trains(city);
  scene.add(trains.group);
  const furniture = new StreetFurniture(city, graph, collision, tarmac);
  scene.add(furniture.group);
  await nextFrame();
  const halts = new Halts(city, collision, tarmac, mask), limits = new CityLimits(city.bounds, graph, collision);
  scene.add(halts.group, limits.group);
  await nextFrame();
  const grass = new Grass(city, growth, tarmac, collision, mask, (x, z) => inShowroom(x, z) || onVenue(x, z) || onMuseum(x, z) || onTheatre(x, z) || inPits(x, z) || kept(x, z) || onStrip(x, z) || !!EXTRA?.bare(x, z), water.sandy);
  scene.add(grass.mesh);
  void post.warmUp(scene, 0, startPos);
  peds.setSpots([...halts.spots, ...fortStation.spots, ...temples.spots, ...independence.spots]);
  traffic.furniture = furniture;
  const sight = new Sight(collision);
  traffic.sight = peds.sight = sight;
  const bs = city.busStops ?? [];
  for (let i = 0; i < bs.length; i += 3) peds.busStops.push({ x: bs[i], z: bs[i + 1] });
  peds.furniture = furniture;
  const sound = new Sound();
  // ways to earn: taxi fares, fishing, driving a bus or a train
  const wallet = new Wallet(() => sound.cash()), menu = new Menu(), workout = new Workout(wallet);
  scene.add(workout.group);
  const taxi = new Taxi(city, peds, graph, wallet);
  const fishing = new Fishing(wallet, menu, player.water, (n) => sound.splash(n));
  const busJob = new BusJob(city, graph, furniture, peds, wallet, menu, () => sound.ding());
  const trainJob = new TrainJob(trains, wallet, () => sound.ding());
  scene.add(taxi.group, fishing.group, busJob.beacon.mesh);

  const TUK_COLORS = [0xb3201e, 0x1f7a3a, 0x1b4f9c, 0xe0b400, 0x5a1a1a, 0x1c1c1c];
  const parked: Vehicle[] = [];
  const addParked = (x: number, z: number, heading: number) => {
    if (!isLand(mask, x, z) || collision.pointBlocked(x, 0.5, z)) return;
    const tk = new TukTuk(TUK_COLORS[parked.length % TUK_COLORS.length]);
    tk.place(x, z, heading);
    tk.fuel = 0.55 + Math.random() * 0.4;
    parked.push(tk);
    scene.add(tk.group);
  };
  /** where it stands */
  let homeKerb: [number, number, number] | null = null;
  // Nilu's red one, left on the kerb by Midan's home
  if (city.home) {
    let best: [number, number, number] | null = null, bd = 1e9;
    for (const eid of graph.edgesNear(HOME.ox, HOME.oz, 60)) {
      const e = graph.edges[eid], n = graph.nodes[e.a], off = e.w / 2 + 0.4;
      for (let s = 3; s < e.len - 3; s += 1.5) {
        const x = n.x + e.dx * s + e.dz * off, z = n.z + e.dz * s - e.dx * off, u = (x - HOME.ox) * HOME.ux + (z - HOME.oz) * HOME.uz, d = (x - HOME.ox) * HOME.dx + (z - HOME.oz) * HOME.dz;
        // beside the way out of the door, not in it
        if (d > -3.4 || Math.abs(u) < 3 || Math.hypot(u, d) > bd || !isLand(mask, x, z)) continue;
        const p = { x, z }; collision.resolve(p, 1, 0.2);
        if (Math.hypot(p.x - x, p.z - z) < 0.05) { bd = Math.hypot(u, d); best = [x, z, Math.atan2(e.dx, e.dz)]; }
      }
    }
    if (best) addParked(...best);
    homeKerb = best;
  }
  // one on Galle Face Green, pointing somewhere with a clear run
  if (gf) {
    const clearAhead = (x: number, z: number, h: number) => {
      for (let d = 0; d <= 15; d += 1) {
        const p = { x: x + Math.sin(h) * d, z: z + Math.cos(h) * d };
        if (!isLand(mask, p.x, p.z)) return false;
        const p0x = p.x, p0z = p.z;
        collision.resolve(p, 0.9, 0.2);
        if (p.x !== p0x || p.z !== p0z) return false;
      }
      return true;
    };
    let spot: [number, number, number] = [gf.x + 3, gf.z - 1.5, Math.PI];
    search: for (const [ox, oz] of [[3, -1.5], [-3, -1.5], [3, 2], [-3, 2], [5, 0], [-5, 0]])
      for (const h of [Math.PI, 0, Math.PI / 2, -Math.PI / 2])
        if (clearAhead(gf.x + ox, gf.z + oz, h)) { spot = [gf.x + ox, gf.z + oz, h]; break search; }
    addParked(...spot);
  }
  // tuk-tuk stands on the kerb near landmarks
  for (const id of ['gallefacegreen', 'fortstation', 'khanclock', 'redmosque', 'wtc', 'lotus', 'gangaramaya', 'townhall', 'gallefacehotel']) {
    const l = city.landmarks.find((m) => m.id === id);
    if (!l) continue;
    let best = -1, bestD = 200, bestS = 0;
    for (const eid of graph.edgesNear(l.x, l.z, 220)) {
      const e = graph.edges[eid];
      if (e.len < 8) continue;
      const n = graph.nodes[e.a];
      const s = Math.max(3, Math.min(e.len - 3, (l.x - n.x) * e.dx + (l.z - n.z) * e.dz));
      const d = Math.hypot(n.x + e.dx * s - l.x, n.z + e.dz * s - l.z);
      if (d < bestD) { bestD = d; best = eid; bestS = s; }
    }
    if (best < 0) continue;
    const e = graph.edges[best], n = graph.nodes[e.a];
    const off = e.w / 2 + 1.3; // on the kerb, left side
    addParked(n.x + e.dx * bestS + e.dz * off, n.z + e.dz * bestS - e.dx * off, Math.atan2(e.dx, e.dz));
  }
  let driving: Vehicle | null = null;
  // a bus waiting at the start of each line
  const stands: { bus: Vehicle; x: number; z: number; h: number; name: string }[] = [];
  // (posts and trees too, which are too thin to hit by trying single points)
  const clearOf = (x: number, z: number) => { const p = { x, z }; collision.resolve(p, 0.55, 0.2); return p.x === x && p.z === z; };
  for (const line of LINES) {
    const at = busJob.stand(line, (x, z) => isLand(mask, x, z) && !collision.pointBlocked(x, 0.5, z) && clearOf(x, z) && parked.every((v) => Math.hypot(v.pos.x - x, v.pos.z - z) > 9));
    if (!at) { console.warn('No stand for', line.id); continue; }
    const bus = new Vehicle(VEHICLE_TYPES.findIndex((v) => v.name === line.kind), line.kind === 'bus' ? 0xb3201e : 0xffffff);
    bus.place(...at);
    parked.push(bus); scene.add(bus.group);
    stands.push({ bus, x: at[0], z: at[1], h: at[2], name: line.name });
  }
  // the vehicles as they were left: the ones that were always here in their order, then those he took
  if (saved) {
    const own = parked.slice();
    let n = 0;
    for (const c of saved.cars) {
      const t = VEHICLE_TYPES.findIndex((q) => q.name === c.t);
      const y = c.y ? decks.level(c.x, c.z, c.y, 1, 1) : 0;
      if (t < 0 || y === null || (!y && !isLand(mask, c.x, c.z))) continue;
      let v: Vehicle | undefined;
      if (c.own) { v = own[n++]; if (!v || v.type.name !== c.t) continue; }
      else { v = new Vehicle(t, c.c); v.taken = true; v.mine = !!c.m; v.papers = c.m === 2; v.electric = c.e; scene.add(v.group); parked.push(v); }
      v.place(c.x, c.z, c.h, y);
      v.fuel = c.f; v.health = c.k;
    }
  }
  const stations = new Stations(city, fuelList, graph, collision, parked.map((v) => v.pos).concat(gf ? [new THREE.Vector3(gf.x, 0, gf.z)] : []));
  const smoke = new Smoke(), skids = new Skids();
  scene.add(skids.mesh);
  const showrooms = new Showrooms(showroomList, collision, (type, x, z, h) => {
    const t = VEHICLE_TYPES.findIndex((q) => q.name === type), v = new Vehicle(t, VEHICLE_TYPES[t].colors[Math.floor(Math.random() * VEHICLE_TYPES[t].colors.length)]);
    v.place(x, z, h); v.shown = true;
    scene.add(v.group); parked.push(v);
    return v;
  }, (v) => scrap(v));
  scene.add(showrooms.group);
  scene.add(stations.group, smoke.group);
  bigmap.shops = minimap.shops = [...venues, ...places.all, ...stations.all, ...showroomList];
  bigmap.stands = stands;
  let standT = 0;

  // where the player has asked to be led
  const guide = new Beacon(0xffc928);
  scene.add(guide.mesh);
  let goal: { x: number; z: number; label: string } | null = null, goalWay: number[] | null = null, goalT = 0;
  const lead = (x: number, z: number, label: string) => {
    goal = { x, z, label }; guide.put(x, z); goalT = 0;
    goalWay = busJob.guide(player.pos.x, player.pos.z, x, z);
  };
  /** the way to where his passenger is going */
  const fareWay = new Way((x, z, tx, tz) => busJob.guide(x, z, tx, tz));
  const garage = new Garage(stations, wallet, menu, lead, () => sound.ding());
  const arrived = () => { goal = goalWay = null; guide.hide(); };
  /** the marker he has put on the map: he is led there, and to it again after anything that leads elsewhere */
  const PIN_KEY = 'seeColombo.marker', MARKER = 'Your marker';
  const setPin = (p: { x: number; z: number; name: string } | null) => {
    bigmap.pin = minimap.pin = p;
    store(PIN_KEY, p ? JSON.stringify(p) : '');
    if (p) lead(p.x, p.z, MARKER); else if (goal?.label === MARKER) arrived();
  };
  bigmap.onPin = setPin;
  try { const p = JSON.parse(read(PIN_KEY) || 'null'); if (p && isFinite(p.x) && isFinite(p.z)) bigmap.pin = minimap.pin = p; } catch { /* none kept */ }
  const standOf = (kind: string) => stands.filter((s) => s.bus.type.name === kind).sort((a, b) => Math.hypot(a.x - player.pos.x, a.z - player.pos.z) - Math.hypot(b.x - player.pos.x, b.z - player.pos.z))[0];
  const showJobs = () => {
    const p = player.pos, near = (kind: string) => { const s = standOf(kind); return s ? { note: `${s.name}, ${km(Math.hypot(s.x - p.x, s.z - p.z))}`, go: () => lead(s.bus.pos.x, s.bus.pos.z, `${s.name}: your bus`) } : { note: 'none about' }; };
    const shop = places.closest(p.x, p.z, (q) => q.kind !== 'office'), office = places.all.find((q) => q.kind === 'office');
    const go = (q: Place) => () => lead(q.x, q.z, q.name);
    const fish = !fishing.permit && office ? { note: `permit first: Maligawatta, ${km(Math.hypot(office.x - p.x, office.z - p.z))}`, go: go(office) }
      : fishing.holding && shop ? { note: `sell your catch: ${shop.name}`, go: go(shop) } : { note: 'the pier at Galle Face', go: () => lead(150, 1290, 'Fish from the pier') };
    const stop = trains.stops[0]?.map((s) => ({ ...trains.paths[0].at(s.s, { x: 0, z: 0 }), n: s.name })).concat((city.trains?.stations ?? []).filter((s) => /maradana/i.test(s.n))).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const open = (part: Parameters<Coach['has']>[0], ...o: Option[]) => (coach.has(part) ? o : []);
    menu.show('Jobs', coach.has('train') ? 'Pick one and follow the yellow beam.' : 'Pick one and follow the yellow beam. More jobs open as you play.', [
      ...open('fishing', { label: 'Fishing', ...fish }), ...open('bus', { label: 'Metro bus driver', ...near('metrobus') }, { label: 'SLTB bus driver', ...near('bus') }),
      ...open('train', { label: 'Train driver', note: stop ? `front car at ${stop.n}` : '', go: stop && (() => lead(stop.x, stop.z, `${stop.n}: wait for a train, use the front car`)) }),
      { label: 'Tuk-tuk taxi', note: 'drive any tuk-tuk', go: () => { const t = parked.filter((v) => v.type.name === 'tuktuk').sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0]; if (t) lead(t.pos.x, t.pos.z, 'Tuk-tuk'); } },
    ], { x: p.x, z: p.z });
  };

  /** he wants to fish and may not yet: say why, and offer the way there */
  const askPermit = () => {
    const p = player.pos, office = places.all.find((q) => q.kind === 'office');
    menu.show('You need a fishing permit', 'The Department of Fisheries in Maligawatta gives you one with a rod and an icebox. No money? You can pay from your first catch.', [
      ...(office ? [{ label: 'Show me the way', note: km(Math.hypot(office.x - p.x, office.z - p.z)), go: () => lead(office.x, office.z, office.name) }] : []),
    ], { x: p.x, z: p.z });
  };

  // ---------- conversations and the stories people tell ----------
  const talk = new Talk(), book = new StoryBook();
  let facing: { x: number; z: number } | null = null; // who the player is talking to
  // the camera comes round to one side of the two of them, with their faces above the words
  const shot = { pos: new THREE.Vector3(), turn: new THREE.Quaternion(), k: 0 }, eye = new THREE.Object3D();
  const frameTalk = () => {
    if (!facing) return;
    const p = player.pos, dx = facing.x - p.x, dz = facing.z - p.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d, far = camera.aspect < 0.8 ? 3.4 : 2.5;
    let best = -1;
    for (const s of [1, -1]) {
      // as far out as there is room for
      let r = 0.2;
      for (; r < far; r += 0.2) if (collision.pointBlocked(p.x + fz * s * (r + 0.4) - fx * (r + 0.4) * 0.45, p.y + 1.6, p.z - fx * s * (r + 0.4) - fz * (r + 0.4) * 0.45)) break;
      if (r <= best + 0.1) continue;
      best = r;
      shot.pos.set(p.x + fz * s * r - fx * r * 0.45, p.y + 1.65, p.z - fx * s * r - fz * r * 0.45);
    }
    // cameras look along -z, other objects along +z
    camera.updateMatrixWorld();
    eye.position.copy(shot.pos);
    eye.lookAt(p.x + dx * 0.62, p.y + 0.72, p.z + dz * 0.62);
    shot.turn.copy(eye.quaternion).multiply(FLIP);
  };
  const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const told = (s: Story) => { if (book.add(s.id)) { sound.ding(); wallet.toast(`New story: ${s.title} (${book.heard.size} of ${STORIES.length}). ${touch.active ? '☰ Stories' : 'L'} to hear it again.`, 6); } };
  // what Manoj was wearing last time
  let outfit = 0;
  const wear = (n: number) => {
    const p = peds.peds.find((q) => q.post?.name === 'manoj');
    if (!p || !MANOJ_OUTFITS[n]) return;
    outfit = n;
    store('seeColombo.manoj', String(n));
    peds.redress(p, MANOJ_OUTFITS[n].look);
  };
  if (Number(read('seeColombo.manoj'))) wear(Number(read('seeColombo.manoj')));
  let saree = 0;
  const drape = (n: number) => { saree = n; store('seeColombo.mayor', String(n)); interiors.wear(n); };
  { const n = Number(read('seeColombo.mayor')); if (MAYOR_OUTFITS[n] && n) drape(n); }
  const world = (): World => ({
    outfit, wear, saree, drape,
    hour: minutes / 60, night: env.night > 0.5, x: player.pos.x, z: player.pos.z, book, told, jobs: showJobs, lead,
    unseen: () => city.landmarks.filter((l) => !visited.has(l.id)).map((l) => Entered.door(l, interiors.doorways)).sort((a, b) => Math.hypot(a.x - player.pos.x, a.z - player.pos.z) - Math.hypot(b.x - player.pos.x, b.z - player.pos.z))[0] ?? null,
  });
  const talkTo = (ped: number, guest: number) => {
    menu.close();
    player.vel.set(0, 0);
    if (ped >= 0) {
      const p = peds.peds[ped], who = { id: ped, kind: p.kind, fem: p.fem, special: p.post?.name };
      facing = p; peds.setTalk(ped, true);
      if (admirers.now?.id === ped) { const { name } = admirers.now, line = admirers.line(); talk.start(name, line, () => { admirers.leave(); peds.setTalk(ped, false); facing = null; }); return; }
      talk.start(nameOf(who), conversation(who, world()), () => { peds.setTalk(ped, false); facing = null; });
    } else if (interiors.guest(guest).who === 'grace') homecoming.talk();
    else if (interiors.guest(guest).who === 'amma') {
      facing = interiors.guest(guest); interiors.setTalk(guest, true);
      talk.start('Amma', coach.step === 'amma' ? coach.morning() : life.amma(minutes / 60, story.done, !!interiors.up), () => { interiors.setTalk(guest, false); facing = null; coach.metAmma(); });
    } else {
      const g = interiors.guest(guest), who = { id: 500 + guest, kind: g.kind, fem: g.fem, special: g.who };
      facing = g; interiors.setTalk(guest, true);
      talk.start(nameOf(who), conversation(who, world()), () => { interiors.setTalk(guest, false); facing = null; });
    }
  };
  /** the stories heard so far, to read again, and where the others are told */
  const showStories = (page = 0) => {
    talk.close();
    const N = 6, list = [...STORIES].sort((a, b) => Number(book.heard.has(b.id)) - Number(book.heard.has(a.id))), more = (page + 1) * N < list.length;
    menu.show('Stories of Colombo', `${book.heard.size} of ${STORIES.length} heard. Talk to people to hear the rest.`, list.slice(page * N, page * N + N).map((s) => book.heard.has(s.id)
      ? { label: s.title, note: s.where, go: () => talk.start(s.title, tell(s, world(), (): Line | null => null, 'Close')) }
      : { label: '???', note: s.by === 'manoj' ? 'ask Manoj at Galle Face' : s.by === 'mayor' ? 'ask the mayor at the Town Hall' : `ask people near ${s.where}` })
      .concat(more || page ? [{ label: more ? 'More' : 'Back to the start', note: '', go: () => showStories(more ? page + 1 : 0) }] : []));
  };

  // helipads, the airstrip and what stands on them
  const airfield = new Airfield(city, collision, mask);
  const airports = new Airports(city, collision), flights = new Flights(airports);
  scene.add(airports.group, flights.group);
  const blast = new Blast();
  scene.add(airfield.group, blast.group);
  bigmap.pads = airfield.pads;
  const LIVERY: [number, number][] = [[0xf2f2ef, 0xb3261e], [0xf4f4f2, 0x1d5fa8], [0x1e2a36, 0xd9a441], [0xe9e6dc, 0x2f6d4a]];
  const fleet: Aircraft[] = [];
  const hangar: ConstructorParameters<typeof Aircraft>[] = [
    ...airfield.pads.map((p, i): ConstructorParameters<typeof Aircraft> => ['heli', p.x, p.y, p.z, p.heading, ...LIVERY[i % LIVERY.length]]),
    ['plane', -1050, 0, 482, Math.PI, 0xf4f4f1, 0xb3261e], ['plane', -1032, 0, 482, Math.PI, 0xf4f1e6, 0x1d5fa8],
    ['jet', -1078, 0, 494, Math.PI, 0x8f999e, 0x5c676d], ['jet', -1093, 0, 494, Math.PI, 0xb3a98d, 0x7a6a4c],
  ];
  for (const [kind, x, z, h, a, b] of airports.empty) hangar.push([kind, x, 0, z, h, a, b]);
  const rollOut = (k: number) => { const a = new Aircraft(...hangar.splice(k, 1)[0]); fleet.push(a); scene.add(a.group); a.onReset = () => aircraftHire.returned(a); };
  /** those standing within sight of a place that are not there yet: the rest follow one by one once the game is running */
  const rollOutNear = (x: number, z: number) => { for (let k = hangar.length - 1; k >= 0; k--) if (Math.hypot(hangar[k][1] - x, hangar[k][3] - z) < 950) rollOut(k); };
  rollOutNear(startPos.x, startPos.z);
  let flying: Aircraft | null = null;
  let boardT = 0;
  const skies = { ...city.bounds, minZ: NORTH.minZ };
  Boat.lift = water.heave; Boat.giant = water.giant; Boat.deep = (x, z) => seaBed.depth(x, z);
  const harbour = new Fleet(mask, collision);
  scene.add(harbour.group);
  bigmap.boats = harbour.mine;
  let sailing: Boat | null = null;
  // drawn once behind the loading screen, so that the first take-off or crash doesn't stall
  let warm = 3;
  const warmMeshes: THREE.Object3D[] = [];
  for (const g of [airfield.group, blast.group, harbour.group, fishing.group]) g.traverse((o) => { if (o.frustumCulled) warmMeshes.push(o); });
  for (const o of warmMeshes) o.frustumCulled = false;

  // hard knocks
  const tumble = new Tumble(player, collision, mask);
  tumble.onThud = () => sound.bump(6);
  interiors.onArrive = () => sound.ding();
  let blackout = 0;
  /** the nearest dry land to a point */
  const ashore = (x: number, z: number): [number, number] => {
    for (let d = 0; d < 6000; d += d < 60 ? 4 : 25) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (isLand(mask, px, pz) && !collision.pointBlocked(px, 0.5, pz)) return [px, pz];
    }
    return [HOME_DOOR.x, HOME_DOOR.z];
  };
  let jHeld = 0, jDone = false;
  let riding: Door | null = null;
  const doorV = new THREE.Vector3();

  const leaveTrain = () => {
    if (!riding) return;
    trainJob.end('You left the train.');
    const d = riding;
    // out on the side we boarded, or the other side if that one is blocked; onto a platform sooner than down to the ground
    let best = -1, out = { x: 0, z: 0, y: 0, side: d.side };
    for (const side of [d.side, -d.side as 1 | -1]) {
      trains.doorPos({ ...d, side }, doorV, 2.4);
      const y = collision.groundAt(doorV.x, doorV.z, 1.2);
      const good = isLand(mask, doorV.x, doorV.z) && !collision.pointBlocked(doorV.x, y + 0.5, doorV.z) ? (y > 0.5 ? 2 : 1) : 0;
      if (good > best) { best = good; out = { x: doorV.x, z: doorV.z, y, side }; }
    }
    player.teleport(out.x, out.z, out.y);
    player.facing = d.train.pose[d.car].h + (Math.PI / 2) * out.side;
    riding = null;
    trains.riding = null;
  };
  const boardTrain = (d: Door) => {
    riding = d;
    // seen from outside, standing in the doorway
    if (!follow.first) follow.yaw = d.train.pose[d.car].h + Math.PI - d.side * 0.62;
    trains.riding = d.train;
    player.vel.set(0, 0);
  };

  const getOut = () => {
    if (!driving) return;
    const v = driving;
    const hx = Math.sin(v.heading), hz = Math.cos(v.heading);
    // step out on the left (kerb side), or the right if the left is blocked, else behind
    let placed = false;
    const off = v.h.r + 0.65;
    for (const side of [1, -1]) {
      const x = v.pos.x + hz * off * side, z = v.pos.z - hx * off * side, y = v.pos.y;
      if ((y > 1 ? decks.level(x, z, y) !== null : isLand(mask, x, z)) && !collision.pointBlocked(x, y + 0.5, z)) { player.teleport(x, z, y); placed = true; break; }
    }
    if (!placed) player.teleport(v.pos.x - hx * (v.h.half + v.h.r + 0.7), v.pos.z - hz * (v.h.half + v.h.r + 0.7), v.pos.y);
    player.facing = v.heading;
    v.speed = 0;
    driving = null;
    character.seated = false;
    character.ride = null;
    character.root.visible = true;
    taxi.leftVehicle();
  };
  const getIn = (v: Vehicle) => {
    if (v.fallen) v.standUp();
    driving = v;
    character.seated = !v.h.stand;
    player.vel.set(0, 0);
    if (LINES.some((l) => l.kind === v.type.name) && !busJob.active) wallet.toast(touch.active ? 'Open ☰ and choose the bus route to start work.' : 'Press J to choose a route and start work.', 6);
  };
  // take a vehicle out of traffic: the driver gets out and runs off, the vehicle is yours.
  // Vehicles you leave behind stay where you left them (the oldest far-away ones are cleared up).
  const MAX_TAKEN = 8, SCOOTER = VEHICLE_TYPES.findIndex((v) => v.name === 'escooter');
  /** a traffic vehicle becomes one that stays about */
  const adopt = (info: ReturnType<Traffic['take']>) => {
    const v = new Vehicle(info.type, info.color);
    v.place(info.x, info.z, info.heading, info.y);
    v.electric = isElectric(v.type.name, info.inst);
    v.fuel = 0.3 + Math.random() * 0.65;
    v.taken = true;
    scene.add(v.group);
    parked.push(v);
    return v;
  };
  const takeFromTraffic = (a: Agent) => {
    const info = traffic.take(a);
    const v = adopt(info);
    // the driver climbs out on the right (right-hand drive), riders hop off to the side
    const side = v.h.leans ? 0.8 : v.h.r + 0.6;
    const rx = -Math.cos(v.heading), rz = Math.sin(v.heading);
    offence('theft', true, v.type.name);
    // (up on a bridge there is no pavement to run off to)
    if (v.pos.y < 1 && !emergency.robbed(info.type, info, { a })) {
      const p = peds.dropAt(v.pos.x + rx * side, v.pos.z + rz * side, player.pos.x, player.pos.z);
      // not everybody just runs
      if (p && !p.fem && p.mood < 0.25) peds.provoke(p, 9);
    }
    getIn(v);
    tidyParked();
  };
  /** one with somebody at the wheel: they are out of it, and he is in */
  const takeManned = (v: Vehicle) => {
    offence('theft', true, v.type.name);
    if (!emergency.robbed(v.typeIndex, { x: v.pos.x, z: v.pos.z, heading: v.heading }, { v })) {
      const c = angry.find((q) => q.v === v);
      if (c) { c.release(); angry.splice(angry.indexOf(c), 1); }
      const p = peds.dropAt(v.pos.x - Math.cos(v.heading) * (v.h.r + 0.6), v.pos.z + Math.sin(v.heading) * (v.h.r + 0.6), player.pos.x, player.pos.z);
      if (p) peds.provoke(p, 12);
    }
    v.manned = false;
    getIn(v);
  };
  const tidyParked = () => {
    const taken = parked.filter((p) => p.taken && !p.mine && p !== driving && !p.manned && !emergency.owns(p));
    if (taken.length <= MAX_TAKEN) return;
    const far = taken.sort((p, q) => q.pos.distanceTo(player.pos) - p.pos.distanceTo(player.pos))[0];
    scene.remove(far.group);
    far.dispose();
    parked.splice(parked.indexOf(far), 1);
  };
  // somebody else's two-wheeler, hit hard: the rider comes off, the bike slides away on its side
  traffic.onThrown = (a, vx, vz, _fx, _fz, closing, his) => {
    const info = traffic.take(a), v = adopt(info), l = Math.hypot(vx, vz) || 1;
    v.hurt(closing, 0, 1);
    v.topple(vx * 0.8, vz * 0.8);
    tidyParked();
    const p = info.y < 1 ? peds.throwAt(info.x + (vx / l) * 0.9, info.z + (vz / l) * 0.9, vx * 1.05, vz * 1.05, closing) : null;
    if (p && his) hurtSomebody(p, closing > 14);
  };
  // a car hit at speed: it slides to a stop with a dent in it, and its driver gets out
  traffic.collision = collision;
  traffic.onWrecked = (a, vx, vz, spin, closing, along, side, his) => {
    // it still goes, and they may well drive on
    if (!his || Math.random() < (closing < 16 ? 0.75 : 0.35)) return false;
    const info = traffic.take(a), v = adopt(info), theirs = v.type.name.startsWith('police');
    v.hurt(closing * 1.15, side, along);
    v.shove(vx, vz, spin);
    tidyParked();
    // (a dent is one thing, the end of a police car another)
    if (theirs) offence(closing > 16 || v.dead ? 'wreck' : 'hurt', true);
    // on the side away from the crash
    const s = side > 0 ? -1 : 1, off = v.h.r + 0.7;
    if (info.y < 1 && !emergency.robbed(info.type, info, { a })) {
      const p = peds.dropAt(info.x + Math.cos(info.heading) * off * s, info.z - Math.sin(info.heading) * off * s, player.pos.x, player.pos.z), r = Math.random();
      if (p && r < 0.34) peds.provoke(p); else if (p && r < 0.75) peds.daze(p, info.x, info.z);
    } else if (info.y < 1) offence('hurt', true);
    return true;
  };
  const circuitRace = new Race({
    player: () => player.pos,
    vehicle: () => driving,
    lend: (type, color, at) => {
      const v = new Vehicle(VEHICLE_TYPES.findIndex((q) => q.name === type), color);
      v.place(at.x, at.z, at.heading); v.lent = true;
      scene.add(v.group); parked.push(v);
      getIn(v);
      return v;
    },
    takeBack: (v) => scrap(v),
    stolen: (v) => { v.taken = true; offence('theft', true, 'race'); },
    scene,
    shout: (text) => { $('banner').textContent = text; $('banner').classList.toggle('show', !!text); outfitBannerT = text ? 6 : 0; },
    beep: (high) => sound.beep(high),
    won: (place) => { if (place && place < 4) sound.ding(); },
    phone: PHONE,
  }, circuit, wallet, menu);
  /** the last time somebody broke into or out of a showroom */
  let brokeIn = -1e9;
  /** one of the cars on a showroom's floor */
  const takeShown = (v: Vehicle) => {
    showrooms.taken(v); v.shown = false; v.taken = true; brokeIn = performance.now();
    offence('theft', true, 'showroom');
    getIn(v); tidyParked();
    wallet.toast(`${v.type.label}. The way out is through the glass.`, 5);
  };
  /** a new vehicle of his own, set down where there is room for it near (x, z) */
  const deliver = (type: string, x = player.pos.x, z = player.pos.z, from = 4) => {
    const t = VEHICLE_TYPES.findIndex((q) => q.name === type), L = VEHICLE_TYPES[t].len / 2 + 0.3;
    if (interiors.inside || player.pos.y > 1) return false;
    for (let r = from; r < 26; r += 2) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r;
        if (inShowroom(X, Z)) continue;
      for (const h of [player.facing, player.facing + Math.PI / 2]) {
        if (onVeranda(X, Z, h, L)) continue;
        const s = Math.sin(h), c = Math.cos(h);
        if (![-L, 0, L].every((f) => [-1.1, 0, 1.1].every((e) => { const u = X + s * f + c * e, w = Z + c * f - s * e; return isLand(mask, u, w) && !collision.pointBlocked(u, 0.5, w); }))) continue;
        if (parked.some((v) => Math.hypot(v.pos.x - X, v.pos.z - Z) < L + v.type.len / 2 + 0.5) || traffic.nearest(X, Z, 5, 0)) continue;
        const v = new Vehicle(t, VEHICLE_TYPES[t].colors[Math.floor(Math.random() * VEHICLE_TYPES[t].colors.length)]);
        v.place(X, Z, h); v.taken = v.mine = v.papers = true; v.electric = isElectric(type, t);
        scene.add(v.group); parked.push(v); sound.ding();
        return true;
      }
    }
    return false;
  };
  /** a car on a showroom's floor: bought like anybody else would, or not */
  const shownCar = (v: Vehicle) => {
    const n = worthOf(v.type.name), at = { x: player.pos.x, z: player.pos.z };
    menu.show(v.type.label, `It costs ${rs(n)}. You have ${rs(wallet.money)}.`, [
      { label: 'Buy it', note: wallet.money >= n ? 'brought round to the front' : 'too little money', go: () => {
        if (!estate.room()) return;
        if (!wallet.spend(n)) { wallet.toast(`That costs ${rs(n)}. You have ${rs(wallet.money)}.`); return; }
        const s = showroomList.reduce((a, b) => (Math.hypot(a.x - at.x, a.z - at.z) < Math.hypot(b.x - at.x, b.z - at.z) ? a : b));
        if (!deliver(v.type.name, s.x, s.z, 5)) { wallet.gift(n); wallet.toast('There’s no room for it outside just now. Try again in a moment.'); return; }
        showrooms.taken(v); v.shown = false; scrap(v);
        wallet.toast('It’s yours, papers and all. It’s waiting outside.', 6);
      } },
      { label: 'Steal it', note: 'the way out is through the glass', go: () => { if (parked.includes(v) && v.shown) takeShown(v); } },
    ], at);
  };
  /** what he was driving a moment ago */
  let drove: Vehicle | null = null;
  /** drivers he has run into, who now drive at him */
  const angry: Chaser[] = [];
  /** the shock is over, and the car still goes: what this one does about it */
  traffic.onShaken = (a) => {
    const t = VEHICLE_TYPES[a.type], d = Math.hypot(a.x - player.pos.x, a.z - player.pos.z), r = Math.random();
    if (t.service || d > 70 || a.y > 1 || r < 0.3) { if (d < 60 && r < 0.2) sound.horn(t.name); return; }
    if (r < 0.52) { a.rush = 16; return; }
    if (t.len > 6 || t.twoWheel) return;
    if (r < 0.78 || angry.length > 1 || !driving) {
      // out to have a word with him
      if (d > 35) return;
      const v = adopt(traffic.take(a)), off = v.h.r + 0.6, p = peds.dropAt(v.pos.x - Math.cos(v.heading) * off, v.pos.z + Math.sin(v.heading) * off, player.pos.x, player.pos.z);
      tidyParked();
      if (p) peds.provoke(p, 18);
      return;
    }
    const v = adopt(traffic.take(a)), c = new Chaser(v);
    v.fuel = 1; c.short = 0; c.eager = 9;
    angry.push(c);
    sound.horn(v.type.name);
  };
  function scrap(v: Vehicle) { if (v === driving || !parked.includes(v)) return; scene.remove(v.group); v.dispose(); parked.splice(parked.indexOf(v), 1); }
  const streets: Streets = { collision, mask, traffic, parked, way: (x, z, tx, tz) => busJob.guide(x, z, tx, tz), seen: (x, z) => sight.sees(x, z, 2.5, 300) };
  /** everybody who drives where they like: police after him, and angry drivers */
  const drivers = (dt: number, others: Circle[]) => {
    const all = [...emergency.cars, ...angry];
    traffic.wailers = emergency.cars.filter((c) => c.mode !== 'leave').map((c) => ({ x: c.v.pos.x, z: c.v.pos.z, heading: c.v.heading }));
    if (!all.length) return;
    const h = driving?.heading ?? player.facing, sp = driving?.speed ?? 0, on = driving?.pos ?? player.pos;
    const him: Quarry = { x: on.x, y: on.y, z: on.z, vx: driving ? Math.sin(h) * sp : player.vel.x, vz: driving ? Math.cos(h) * sp : player.vel.y, vehicle: driving };
    for (const c of all) {
      const own = c.v.circles();
      c.update(dt, streets, him, others.filter((q) => !own.some((o) => Math.abs(o.x - q.x) < 0.02 && Math.abs(o.z - q.z) < 0.02)));
      if (c.hit > 2 && driving) {
        // shoved along, and round a little
        const ux = Math.sin(c.v.heading), uz = Math.cos(c.v.heading), k = c.v.mass / (c.v.mass + driving.mass + 0.08), along = ux * Math.sin(h) + uz * Math.cos(h);
        driving.speed += along * c.hit * k * 0.7;
        driving.heading += (ux * Math.cos(h) - uz * Math.sin(h)) * Math.min(0.16, c.hit * 0.02) * k * (((c.v.pos.x - on.x) * Math.sin(h) + (c.v.pos.z - on.z) * Math.cos(h)) > 0 ? 1 : -1);
        driving.hurt(c.hit * 0.8, 0, along > 0 ? -1 : 1);
        if (driving.h.closed) health.knock(c.hit, 11, 60);
        c.v.speed *= 0.55;
        sound.bump(c.hit); taxi.bump(c.hit); busJob.bump(c.hit);
        if (driving.h.leans && c.hit > HARD_HIT) throwOff(ux * c.hit + Math.sin(h) * sp * 0.5, uz * c.hit + Math.cos(h) * sp * 0.5, c.hit);
        if (angry.includes(c) && Math.random() < 0.5) c.set('leave');
      }
    }
    for (const c of [...angry]) {
      const d = Math.hypot(c.v.pos.x - on.x, c.v.pos.z - on.z);
      if (c.mode !== 'leave' && (c.t > 24 || d > 160 || c.stuckT > 6)) c.set('leave');
      if (c.mode === 'leave' && !c.tx) { const a = Math.random() * 6.28; c.tx = on.x + Math.sin(a) * 320; c.tz = on.z + Math.cos(a) * 320; }
      if (c.done || (c.mode === 'leave' && ((d > 40 && !sight.sees(c.v.pos.x, c.v.pos.z, 2.5, 300)) || d > 250))) { angry.splice(angry.indexOf(c), 1); const dead = c.done; c.release(); if (!dead) scrap(c.v); }
    }
  };
  // somebody hits back
  peds.onJab = () => {
    sound.bump(2);
    if (driving?.h.closed) { driving.health = Math.max(0.05, driving.health - 0.012); return; }
    health.hurt(0.05);
    if (!driving) { player.vel.x *= 0.2; player.vel.y *= 0.2; }
  };
  /** the player comes off a two-wheeler */
  const throwOff = (vx: number, vz: number, force: number) => {
    const v = driving;
    if (!v) return;
    const x = v.pos.x, z = v.pos.z, y = v.pos.y;
    getOut();
    health.knock(force, 6, 32);
    player.teleport(x, z, y + 0.75);
    v.topple(vx * 0.55, vz * 0.55);
    tumble.start(vx * 0.8, vz * 0.8, 2.6 + Math.min(2.6, force * 0.13), force);
    sound.bump(force);
  };
  /** hit the ground rolling beside something that is moving at (vx, vz) */
  const rollOff = (x: number, z: number, y: number, vx: number, vz: number, ox: number, oz: number) => {
    const v = Math.hypot(vx, vz);
    player.teleport(x, z, y + 0.35);
    // pushed off sideways, with most of the speed still on
    tumble.start(vx * 0.72 + ox * 2.4, vz * 0.72 + oz * 2.4, 1.7, Math.max(6, v));
    if (v > 9) sound.bump(v * 0.6);
    health.knock(v, 5, 38);
  };
  /** out of the door while it is still moving: the vehicle runs on without him */
  const jumpOut = () => {
    const v = driving;
    if (!v) return;
    const sp = v.speed, hx = Math.sin(v.heading), hz = Math.cos(v.heading), y = v.pos.y;
    getOut();
    const ox = player.pos.x - v.pos.x, oz = player.pos.z - v.pos.z, l = Math.hypot(ox, oz) || 1;
    rollOff(player.pos.x, player.pos.z, y, hx * sp, hz * sp, ox / l, oz / l);
    if (v.h.leans) v.topple(hx * sp * 0.8, hz * sp * 0.8); else v.runOn(hx * sp, hz * sp);
  };
  /** slower than this he simply gets out */
  const stepOut = () => Math.abs(driving?.speed ?? 0) < (driving?.h.leans ? 4 : 2.5);
  const ranOver = new WeakMap<Vehicle, number>();
  /** cars with nobody in them, rolling on into whatever is ahead */
  const runaways = (dt: number) => {
    for (const v of parked) {
      const sp = v.drift;
      if (v === driving || v.manned || !v.rolling || sp < 2) continue;
      const ux = v.driftX / sp, uz = v.driftZ / sp, x = v.pos.x + ux * (v.h.half + v.h.r * 0.5), z = v.pos.z + uz * (v.h.half + v.h.r * 0.5);
      const ram = traffic.ram(x, z, v.h.r * 1.1, v.driftX, v.driftZ, v.mass, v.pos.y);
      if (ram.impact > 0) { v.slow(1 - ram.loss * 0.85); v.hurt(ram.impact, 0, 1); sound.bump(ram.impact); }
      const wait = (ranOver.get(v) ?? 0) - dt;
      ranOver.set(v, wait);
      if (wait <= 0 && sp > 4.5 && v.pos.y < STOREY && peds.hitAt(x, z, v.h.r + 0.1, v.pos.x, v.pos.z, sp * 0.9)) { ranOver.set(v, 0.4); v.slow(0.9); hurtSomebody(peds.floored, false, peds.cops); }
    }
  };
  /** off a train that is moving */
  const jumpTrain = () => {
    const d = riding;
    if (!d) return;
    const q = d.train.pose[d.car], v = d.train.speed, hx = Math.sin(q.h), hz = Math.cos(q.h);
    leaveTrain();
    const ox = player.pos.x - q.x, oz = player.pos.z - q.z, along = ox * hx + oz * hz, sx = ox - hx * along, sz = oz - hz * along, l = Math.hypot(sx, sz) || 1;
    rollOff(player.pos.x, player.pos.z, 0.6, hx * v, hz * v, sx / l, sz / l);
  };
  const takeOff = (a: Aircraft) => { tumble.active = false; blackout = 0; flying = a; player.vel.set(0, 0); follow.yaw = a.heading + Math.PI; };
  const takeHelm = (b: Boat) => { b.castOff(mask, harbour.boats); sailing = harbour.last = b; player.vel.set(0, 0); player.facing = b.heading; follow.yaw = b.heading + Math.PI; };
  /** ashore if there is land beside the boat */
  let boatTold = false;
  const leaveBoat = () => {
    if (!sailing) return;
    const at = sailing.landing(mask, collision), q = at && { x: at[0], z: at[1] };
    if (q) keepOnMap(q, city.bounds);
    if (at && q && Math.hypot(q.x - at[0], q.z - at[1]) < 1) player.teleport(at[0], at[1], 0);
    else {
      // over the side and into the water
      const b = sailing, w = b.spec.beam + 1.2, hx = Math.sin(b.heading), hz = Math.cos(b.heading);
      const s = isLand(mask, b.pos.x + hz * w, b.pos.z - hx * w) ? -1 : 1;
      player.teleport(b.pos.x + hz * w * s, b.pos.z - hx * w * s, 0.6 + b.up);
      player.onGround = false;
      if (!boatTold) { boatTold = true; wallet.toast('Your boat waits where you left it: the green dot on the small map.', 6); }
    }
    sailing.speed = 0;
    sailing = null;
  };
  /** straight off, back to the shore (respawn, fast travel) */
  const abandonBoat = () => { if (sailing) { sailing.reset(); sailing = harbour.last = null; } };
  const leaveAircraft = () => {
    if (!flying) return;
    const a = flying;
    let done = false;
    for (const [x, z] of a.exits()) {
      const g = collision.groundAt(x, z, a.pos.y, 0.5);
      if (Math.abs(g - a.pos.y) > 1.2 || (g < 0.5 && !isLand(mask, x, z)) || collision.pointBlocked(x, g + 0.5, z)) continue;
      player.teleport(x, z, g); done = true; break;
    }
    if (!done) player.teleport(a.pos.x, a.pos.z, a.pos.y);
    player.facing = a.heading;
    a.throttle = 0; a.speed = 0; a.vy = 0;
    flying = null;
    character.root.visible = true;
  };
  const crash = (a: Aircraft, sea: boolean) => {
    blast.fire(a.pos, a.blast);
    if (sea) a.pos.y = -30;
    a.wreck();
    sound.boom();
    flying = null;
    character.root.visible = true;
    const [x, z] = ashore(a.pos.x, a.pos.z);
    player.teleport(x, z, 0);
    tumble.active = false;
    health.hurt(Math.max(0, Math.min(0.6, health.hp - 0.12)));
    blackout = 3.2;
    $('crash-text').textContent = sea ? 'You came down in the water' : 'You crashed';
    $('crash').classList.add('show');
  };

  spawnAt();
  if (saved && isLand(mask, saved.x, saved.z)) {
    // where he was when the game was last open
    player.teleport(saved.x, saved.z, 0);
    player.facing = saved.h; follow.yaw = saved.h + Math.PI;
  }
  // (the phone and the story are set up further down, once everything they need is there)
  // full-detail buildings around the start point before the first frame
  buildings.update(player.pos.x, player.pos.z, 99);
  if (saved) collision.resolve(player.pos, 0.4, 0);

  /** on land, and not past the edges of what can be walked on */
  const reachable = (x: number, z: number) => { const q = { x, z }; keepOnMap(q, city.bounds); return q.x === x && q.z === z && isLand(mask, x, z); };
  const travel = (x: number, z: number) => {
    if (!reachable(x, z)) return;
    getOut();
    rides.abandon(); character.seated = false;
    leaveTrain();
    abandonBoat();
    if (flying) { flying.reset(); flying = null; character.root.visible = true; }
    tumble.active = tumble.out = false;
    fishing.stop(); menu.close(); talk.close();
    player.teleport(x, z, 0);
    collision.resolve(player.pos, 0.4, 0);
    buildings.update(x, z, 99);
    bigmap.hide();
    input.free = input.wantLock = true;
    input.lock();
  };
  bigmap.onTravel = (x, z) => { if (trouble.stays() || story.stays()) { bigmap.hide(); input.free = input.wantLock = true; } else travel(x, z); };
  bigmap.land = reachable;

  // time of day: start late afternoon; a whole game day lasts 20 real minutes (T for 10x faster)
  const today = new Date();
  const dayOfYear = Math.floor((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(today.getFullYear(), 0, 0)) / 864e5);
  let minutes = saved ? saved.m : 16 * 60 + 30;
  const DAY_RATE = 1440 / 1200; // game minutes per real second
  let timeRate = DAY_RATE;

  // overlays
  const pauseMenu = new PauseMenu();
  watchStrip($('strip'));
  new Feedback(() => ({ place: $('loc-area').textContent ?? '', fps: $('fps').textContent ?? '', quality: `${quality}${spare.level ? `, ${spare.level} spared` : ''}`, build: /-([\w-]+)\.js/.exec(import.meta.url)?.[1] ?? 'dev' }));
  const loading = $('loading');
  setLoading('Setting everything up…', 0.95);
  await nextFrame();
  // the map is drawn while the graphics chip is busy, and what is left of it once the game is ready
  const painting = cityMap.paint();
  let lit = false;
  const wait = post.warmUp(scene, 30000, startPos).then(() => { lit = true; });
  await nextFrame();
  while (!lit && !painting.next().done) await nextFrame();
  await wait;
  void buildings.loadLate(`${import.meta.env.BASE_URL}models/`);
  post.standIns(scene, startPos);
  // (said once the first picture is there: that one takes a few seconds)
  let drawn = false;
  // pause: Esc pauses and Esc resumes; any key (or a click) starts the game, so no clicking is needed
  let started = false;
  let paused = true;
  let pausedAt = 0;
  const setPaused = (p: boolean) => {
    paused = p;
    if (p) pausedAt = performance.now();
    pauseMenu.show(p);
    $('skip-guide').hidden = !coach.active;
    const playing = !p && !bigmap.open;
    input.free = playing;
    input.wantLock = playing;
    if (playing) { sound.unlock(); input.lock(); }
    else input.unlock();
  };
  let wasLocked = false;
  const resume = () => {
    if (!started) {
      loading.classList.add('hidden');
      setTimeout(() => loading.remove(), 700);
      if (cutOff) wallet.toast('Your phone stopped the game last time, so it now draws a little less. Closing other apps helps too.', 8);
      countStart();
    }
    if (!started && touch.active) {
      // more room to play, where the browser allows it (iPhones don't)
      document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    }
    started = true;
    document.body.classList.add('playing');
    setPaused(false);
  };
  touch.onPause = () => setPaused(true);
  const look = follow.sensitivity;
  let ownEyes = false;
  const settings = new SettingsPanel((s) => {
    sound.setVolume(s.volume); follow.sensitivity = look * s.look; document.documentElement.style.setProperty('--text', String(s.text));
    if (ownEyes !== s.first) { ownEyes = s.first; follow.pitch = ownEyes ? 0.05 : 0.25; }
    if (s.tilt && !tilt.on) void tilt.start(); else if (!s.tilt) tilt.stop();
  }, PHONE && Tilt.supported);
  tilt.onRefused = () => { settings.change('tilt', false); wallet.toast('Your phone did not allow motion, so tilt steering is off. Close the game fully, open it again and choose Allow.', 8); };
  // iPhones ask for motion again each time the game is opened, and only from a tap
  if (settings.s.tilt) document.addEventListener('click', () => { if (settings.s.tilt) void tilt.start(); }, { once: true, capture: true });
  const changeView = () => settings.change('first', !settings.s.first);
  touch.onView = changeView;
  touch.onTilt = () => {
    // chosen before, but this phone has not been asked yet: ask, rather than switch it off
    settings.change('tilt', !settings.s.tilt || !tilt.heard); tilt.centre();
    if (settings.s.tilt) wallet.toast(flying && flying.kind !== 'heli' ? 'Turn the phone to bank. Lean it back to climb, forward to dive. Hold Faster to take off.' : flying ? 'Turn the phone to turn. Lean it forward to fly ahead, back to slow down.' : 'Turn the phone like a wheel and hold Go. Once you have stopped, Brake turns into Reverse.', 6);
  };
  // the graphics driver gave up (it happens on phones short of memory): start again where he was, on Low
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    keep();
    saveQuality('low');
    goGentle(true);
    const words = $('fade'), before = Number(sessionStorage.getItem('graphicsLost') ?? 0);
    sessionStorage.setItem('graphicsLost', String(Date.now()));
    words.classList.add('show');
    // twice in a minute: wait for the player instead of going round and round
    if (Date.now() - before < 60000) { words.textContent = 'The graphics stopped again. Close other apps or tabs, then tap to restart.'; words.style.pointerEvents = 'auto'; words.addEventListener('click', () => location.reload()); window.addEventListener('keydown', () => location.reload()); }
    else { words.textContent = 'The graphics stopped. Restarting…'; setTimeout(() => location.reload(), 1500); }
  });
  tapAway({ job: () => { if (!coach.hush($('job-title').textContent!)) wallet.shrink(); }, 'job-toast': () => wallet.hush(), tip: () => coach.hushTip(), card: () => hud.hideCard(), 'phone-note': () => phone.hush() });
  $('help').addEventListener('click', () => $('help').classList.remove('show'));
  $('map-close').addEventListener('click', () => input.tap('OpenMap'));
  // switching to another app
  document.addEventListener('visibilitychange', () => { if (document.hidden && touch.active && started && !paused) setPaused(true); });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      if (!started || bigmap.open) return;
      if (paused) { if (performance.now() - pausedAt > 250 && !pauseMenu.back()) setPaused(false); }
      else setPaused(true);
      return;
    }
    if (!started && !e.repeat) resume();
  });
  trains.onHorn = (x, z, long) => sound.trainHorn(Math.max(0, 1 - Math.hypot(x - player.pos.x, z - player.pos.z) / 350), long);
  traffic.onHonk = (d, type) => sound.horn(VEHICLE_TYPES[type].name, Math.max(0, 1 - d / 45) * 0.7, 0.94 + Math.random() * 0.12);
  loading.addEventListener('click', resume);
  pauseMenu.onResume = resume;
  // left mouse also punches (F on the keyboard)
  let punchQueued = false;
  // a click while the mouse isn't captured captures it (without the lock, turning stops when the
  // cursor reaches the edge of the screen); otherwise it punches
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !started || paused || bigmap.open) return;
    if (phone.open && phone.app !== 'camera' && !phone.calling) { phone.close(); return; }
    if (!input.locked) input.lock();
    else punchQueued = true;
  });
  // places of worship are exploration only (PRD section 9): no fighting in or around them
  const worship = ['redmosque', 'gangaramaya', 'seemamalaka', 'wolvendaal', 'stanthonys', 'stlucias', 'ponnambalavaneswaram', 'kathiresan', 'dewatagaha', 'sambodhi']
    .map((id) => city.landmarks.find((l) => l.id === id)).filter((l): l is NonNullable<typeof l> => !!l);
  // ---------- the phone and the story ----------
  const phone = new Phone();
  phone.sfx = (k) => sound.phone(k);
  phone.toast = (m) => wallet.toast(m);
  phone.onMouse = (on) => { input.free = input.wantLock = !on; if (on) input.unlock(); else input.lock(); };
  let fadeT = 0, fadeGo: (() => void) | null = null, clockHeld = false, ringT = 25, moreT = 150, shootNow = false;
  const life = new Life(wallet, phone);
  // shows a new player the game a step at a time
  const coach = new Coach(life.fresh);
  scene.add(coach.group);
  coach.ding = () => sound.ding();
  coach.onDone = () => wallet.toast('Now you know how it works. The city is yours.', 7);
  const nextUp = () => coach.next({ needs: life.needs(), episode: onStory() ? `${more?.on ? more.title : 'Episode 1'}. Follow the instructions at the top of the screen.` : homecoming.next });
  $('skip-guide').addEventListener('click', () => { coach.skip(); setPaused(false); });
  phone.onBadge = (n) => touch.badge(n);
  phone.next = nextUp;
  // the opening, one card at a time
  let card = life.fresh ? 0 : -1, cardT = 0, skipCard = false;
  for (const k of ['pointerdown', 'keydown']) window.addEventListener(k, () => { if (started && !paused && card >= 0 && cardT > 0.6) skipCard = true; });
  const showCard = () => { $('fade').replaceChildren(OPENING[card], Object.assign(document.createElement('small'), { textContent: touch.active ? 'Tap to go on' : 'Press any key to go on' })); };
  if (card === 0) $('fade').classList.add('show');
  /** lying down at home: the night passes */
  const sleep = () => fade('You sleep.', () => { body.rest(); life.night(); homecoming.night(); minutes = 6 * 60 + 30; wallet.toast('Half past six in the morning.'); });
  const fade = (words: string, then: () => void) => { phone.close(); talk.close(); $('fade').textContent = words; $('fade').classList.add('show'); fadeT = blackout = Math.max(3, words.length / 24); fadeGo = then; };
  const tempE = new THREE.Vector3();
  const stage: Stage = {
    player, peds, collision, phone, wallet, camera, scene, lead,
    free: () => !driving && !rides.on && !riding && !flying && !sailing && !tumble.active && blackout <= 0 && !talk.open && !fishing.busy,
    aboard: () => !!(driving || rides.on || riding || flying || sailing), hasGoal: () => !!goal, look: (h) => { player.facing = h; follow.yaw = h + Math.PI; }, unlead: () => arrived(),
    say: (who, name, line, done) => {
      const p = who.ped; menu.close(); player.vel.set(0, 0); facing = p; p.talk = true;
      talk.start(name, line, () => { p.talk = false; facing = null; done?.(); });
    },
    fade,
    hour: (h) => { clockHeld = h !== null; if (h !== null) minutes = h * 60; },
    way: (x, z, tx, tz) => busJob.guide(x, z, tx, tz),
    banner: (text) => { $('banner').textContent = text; $('banner').classList.add('show'); outfitBannerT = 4; },
    sfx: (k, v = 1) => { if (k === 'siren') sound.siren(v); else if (k === 'hit') sound.bump(5); else sound.ding(); },
  };
  const story = new Episode1(stage);
  let worn: number | null = null;
  /** a further episode, when there is one */
  if (EXTRA) { CONTACTS.push(...EXTRA.contacts); Object.assign(SMALL_TALK, EXTRA.talk); }
  const more = EXTRA?.episode({ ...stage,
    think: (title, line, done) => { menu.close(); player.vel.set(0, 0); talk.start(title, line, () => done?.()); },
    inside: () => interiors.inside, now: () => minutes, calm: (on) => { input.calm = on; },
    wear: (name) => {
      const i = name ? OUTFITS.findIndex((o) => o.name === name) : worn;
      if (name && worn === null) worn = character.outfit; else if (!name) worn = null;
      if (i !== null && i >= 0) character.setOutfit(i);
    },
  }, () => story.done && story.step === 'off') ?? null;
  const onStory = () => story.step !== 'off' || !!more?.on;
  // ---------------------------------------------------------------- the end of the way back to Grace
  const homecoming = new Homecoming({
    phone, wallet, actor: peds.cast.get('grace')!, spot: { ...GRACE_DOOR, h: HOME_OUT }, door: HOME_DOOR, at: () => player.pos,
    free: () => stage.free() && !menu.open && !phone.open,
    idle: () => !stage.aboard() && !wallet.busy && !phone.open && !talk.open && !menu.open && !bigmap.open && !tumble.active && fadeT <= 0 && blackout <= 0 && !coach.early && !onStory() && !trouble.count && !fishing.busy,
    wanted: () => trouble.count > 0, hasGoal: () => !!goal || busJob.active || !!trainJob.train || !!taxi.to || !!rides.on, lead, unlead: () => arrived(),
    say: (who, name, line, done) => stage.say(who, name, line, done), fade: (words, then) => fade(words, then), ding: () => sound.ding(),
    tell: (name, line, done) => {
      const i = interiors.find(name === 'Amma' ? 'amma' : 'grace');
      menu.close(); player.vel.set(0, 0);
      if (i >= 0) { facing = interiors.guest(i); interiors.setTalk(i, true); }
      talk.start(name, line, () => { if (i >= 0) interiors.setTalk(i, false); facing = null; done(); });
    },
    evening: () => { minutes = Math.max(minutes, 19 * 60); interiors.grace('room'); player.teleport(GRACE_SIT.x, GRACE_SIT.z, HOME_FLOOR); stage.look(HOME_OUT + Math.PI); },
    amma: () => ({ paid: life.ammaPaid, well: life.well }), outings: () => admirers.outings,
  });
  life.graceDone = () => homecoming.done;
  phone.together = () => homecoming.here;
  /** what she came with */
  const suitcase = new THREE.Group();
  {
    const shell = new THREE.MeshStandardMaterial({ color: 0x3d5a6e, roughness: 0.6 }), grey = new THREE.MeshStandardMaterial({ color: 0x8b8f92, roughness: 0.4 });
    const part = (w: number, h: number, d: number, x: number, y: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, 0); b.castShadow = true; suitcase.add(b); };
    part(0.46, 0.64, 0.26, 0, 0.42, shell); part(0.02, 0.34, 0.02, -0.12, 0.9, grey); part(0.02, 0.34, 0.02, 0.12, 0.9, grey); part(0.28, 0.03, 0.03, 0, 1.07, grey); part(0.4, 0.05, 0.2, 0, 0.08, grey);
    suitcase.position.set(GRACE_DOOR.x + HOME.ux * 0.55, 0.04, GRACE_DOOR.z + HOME.uz * 0.55); suitcase.rotation.y = HOME_OUT; suitcase.visible = false;
    scene.add(suitcase);
  }
  let graceAt: 'room' | 'kitchen' | null = null, tukCame = false;
  phone.answer = (id) => id === 'grace' && homecoming.answer() !== undefined ? homecoming.answer()! : id === 'ambulance' ? {
    say: '1990, Suwa Seriya. What’s your emergency?',
    replies: [
      { text: 'I’m hurt. Please send somebody.', to: () => {
        const by = { text: 'Thank you.' };
        if (onStory()) return { say: 'Every ambulance is out, sir. Can you get to a hospital?', replies: [by] };
        if (health.hp > 0.9) return { say: 'You sound fine to me, sir. Drink some water, and keep this line free.', replies: [by] };
        emergency.forMe = true;
        return { say: 'Stay where you are, near the road. They’re on the way. It’s free.', replies: [by] };
      } },
      { text: 'Somebody else is hurt.', to: () => ({ say: 'If they can’t get up, a crew is already being sent. Stay with them.', replies: [{ text: 'All right.' }] }) },
      { text: 'Wrong number, sorry.' },
    ],
  } : more?.answer(id) ?? answers(id, story, story.done, () => {
    const p = player.pos, v = parked.filter((q) => q.type.name === 'tuktuk' && !q.fallen).sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0];
    if (!v) return null;
    lead(v.pos.x, v.pos.z, 'Nilu’s tuk-tuk');
    return `There’s one of mine ${km(v.pos.distanceTo(p))} from you. I’ve put it on your map. Bring it back with all three wheels.`;
  });
  phone.onPhoto = () => (more?.on ? more.judge() : story.judge());
  phone.episodes = () => [
    { title: 'No Business', about: 'The men your brother worked for hear that you came home with nothing.', state: story.step !== 'off' ? 'on' : story.done ? 'done' : 'play', start: () => { more?.stop(); if (story.done) story.begin(); else story.ring(); }, stop: () => story.stop() },
    ...(more?.entries() ?? [
    { title: 'The Statement', about: 'You sign your name under what you saw. An hour later, the wrong people have read it.', state: 'soon' },
    { title: 'Ruwan’s Key', about: 'Your brother left Nilu a key. It opens something at the harbour.', state: 'soon' },
    ] satisfies Episode[]),
  ];
  phone.needs = () => life.needs();
  phone.funds = () => wallet.money;
  phone.goHome = () => { if (city.home) lead(HOME_DOOR.x, HOME_DOOR.z, 'Home'); };
  phone.startOver = pauseMenu.onStartOver = () => { forget = true; startOver(); };
  phone.special = async (digits) => {
    const what = await secretFor(digits);
    if (!what) return false;
    phone.close();
    if (what === 'money') { wallet.gift(10000); wallet.toast(`${rs(10000)} added.`); return true; }
    // the one he is driving, or the nearest one standing close by
    const p = player.pos, v = driving ?? parked.filter((q) => q.pos.distanceTo(p) < 12).sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0];
    if (v) v.renew();
    wallet.toast(v ? `Your ${v.type.label} is as good as new, with a full ${v.electric ? 'battery' : 'tank'}.` : 'Get in a vehicle, or stand next to one.');
    return true;
  };
  // ---------------------------------------------------------------- the police, for theft and for hurting people
  const trouble = new Trouble(wallet, {
    fade: (words, then) => fade(words, then),
    giveBack: () => {
      const v = driving, flown = aircraftHire.giveBack();
      getOut();
      if (!v?.taken) return flown;
      scene.remove(v.group); v.dispose(); parked.splice(parked.indexOf(v), 1);
      return true;
    },
    wait: (hours) => { minutes += hours * 60; },
    onCaught: () => phone.after(6, () => life.once('police', 'amma', 'The police telephoned the house. I told them they have the wrong Midan. Do they, putha?')),
  });
  const aircraftHire = new Hangar(wallet, menu, trouble, takeOff, () => onStory());
  /** not in the middle of an episode, where the police have other things to do */
  const offence = (what: Offence, hard = false, whose = '', who?: Ped) => (!onStory() ? trouble.report(what, player.pos.x, player.pos.z, hard, whose, who) : 'let off');
  /** he has put somebody on the ground: help them, or run for it */
  const aid = new Aid(wallet, {
    ran: () => { wallet.toast('You left them lying there.', 4); offence('hurt', true); },
    stayed: (p) => {
      sound.ding(); trouble.forgive();
      if (p.hurt) { p.hp = Math.max(p.hp, 0.12); wallet.toast('The bleeding has stopped. The ambulance will do the rest.', 5); }
      else wallet.toast(['“I’m all right. Thank you for stopping, brother.”', '“My own fault, I wasn’t looking. Thank you.”', '“Aiyo, my leg. No, no, I can walk. Thank you.”', '“You stopped. Most people don’t.”'][Math.floor(Math.random() * 4)], 5);
    },
    lift: (p) => peds.revive(p),
  });
  const hurtSomebody = (p: Ped | null, hard: boolean, cops: Ped[] = []) => {
    if (onStory()) return;
    const first = !hard && !trouble.count && !cops.length;
    for (const c of cops) offence('hurt', true, 'police', c);
    const r = cops.length ? 'called' : p && first ? 'let off' : offence('hurt', hard);
    if (p) aid.offer(p, r === 'let off');
  };
  const kneel = { air: false, roll: Math.PI / 2, up: 1, time: 0 };

  // ---------------------------------------------------------------- health, the police on the street and the ambulance
  const health = new Health(), bars = new HealthBars($('bars'));
  let shapeAs = '';
  const reshape = () => { player.pace = body.pace; health.cap = body.cap; const k = `${body.fat.toFixed(3)} ${body.muscle.toFixed(3)}`; if (k !== shapeAs) { shapeAs = k; character.shape?.(body.fat, body.muscle); } };
  body.onChange = reshape; body.say = (t) => wallet.toast(t, 7);
  reshape();
  if (saved?.hp) health.hp = Math.min(1, Math.max(0.2, saved.hp));
  health.onLow = () => wallet.toast(onStory() ? 'You are badly hurt.' : 'You are badly hurt. See a doctor, or ring 1990 for an ambulance.', 7);
  health.onOut = () => {
    const w = services.ward(player.pos.x, player.pos.z);
    trouble.drop();
    // on his feet, he goes down where he is (a knock that throws him starts its own fall after this)
    if (!driving && !rides.on && !riding && !flying && !sailing && !player.swimming) { tumble.out = true; if (!tumble.active) tumble.start(0, 0, 0.4, 14); }
    fade('You pass out.\n\nSomebody rings 1990.', () => {
      travel(w.x, w.z); tumble.active = tumble.out = false;
      player.facing = w.h; follow.yaw = w.h + Math.PI;
      emergency.clear(); trouble.drop();
      minutes += 6 * 60; health.hp = 0.85;
      const bill = wardBill(wallet.money);
      wallet.spend(bill);
      wallet.toast(`Six hours later, ${w.name}. They stitched you up and let you go.${bill ? ` The medicine cost ${rs(bill)}.` : ''}`, 8);
      phone.after(8, () => life.once('ward', 'amma', 'A nurse rang the house. A nurse, Midan! Come home and let me see you with my own eyes.'));
    });
  };
  /** the siren of the police vehicle or ambulance he drives */
  let wail = false, wailT = 0;
  const serves = () => !!driving?.type.service;
  const emergency = new Emergency(traffic, busJob, peds, services, collision, trouble, wallet, {
    player, driving: () => (driving ? Math.abs(driving.speed) : null),
    reachable: () => !(flying || sailing || riding || rides.on || interiors.inside || player.swimming || fadeT > 0 || talk.open) && player.pos.y < 3,
    mended: () => { health.heal(); wallet.toast('Patched up, and no bill. The 1990 service is free.', 6); sound.ding(); },
    siren: (v, two) => sound.siren(v, two), ding: () => sound.ding(),
    vehicle: () => driving, heading: () => driving?.heading ?? player.facing, adopt: (info) => adopt(info), scrap: (v) => scrap(v), seen: (x, z, r) => sight.sees(x, z, r, 300), indoors: () => !!interiors.inside, way: (x, z, tx, tz) => busJob.guide(x, z, tx, tz),
  }, (x, z) => isLand(mask, x, z));
  scene.add(emergency.group);
  // ---- what he owns to wear
  const owned = new Set<number>(OUTFITS.flatMap((o, i) => (o.shop ? [] : [i])));
  try { for (const i of JSON.parse(read('seeColombo.clothes') ?? '[]')) if (OUTFITS[i]) owned.add(i); } catch { /* only the first ones */ }
  if (!owned.has(character.outfit)) character.setOutfit(0);
  const putOn = (i: number) => { const o = character.setOutfit(i); store('seeColombo.outfit', String(character.outfit)); return o; };
  const PASS = 300;
  /** the counter of a restaurant, the till of a clothes shop, or a machine at the gym */
  const venueCue = (s: VenueSpot): { text: string; go: () => void } | null => {
    if (menu.open) return null;
    const here = { x: s.x, z: s.z };
    const his = estate.runs(s.v.id);
    if (s.act === 'menu') return { text: `Order at ${s.v.name}`, go: () => menu.show(s.v.name, `Stomach: ${body.hunger}. Body: ${body.words}.`, dishesOf(s.v).map((d) => ({
      label: d.name, note: `${his ? 'free' : rs(d.price)}${d.protein >= 0.7 ? ' · good for muscle' : d.fat >= 0.8 ? ' · fattening' : ''}`,
      go: () => {
        if (!his && !wallet.spend(d.price)) { wallet.toast('Not enough money for that.'); return; }
        workout.start('eat', { ...here, h: player.facing }, here, () => { const full = body.full > 0.95; body.eat(d); health.heal(Math.min(body.cap, health.hp + 0.25)); wallet.toast(full ? 'You were full already. That goes to the belly.' : `${d.name}. ${body.full > 0.9 ? 'You are full.' : 'That helped.'}`); }, d.color);
      },
    })), here) };
    if (s.act === 'wardrobe') return { text: `Look at the clothes`, go: () => menu.show(s.v.name, 'Anything you buy is yours to keep. O changes your clothes later.', OUTFITS.map((o, i) => ({ o, i })).filter(({ o }) => o.shop === s.v.id).map(({ o, i }) => ({
      label: o.name, note: character.outfit === i ? 'you have it on' : owned.has(i) ? 'yours: put it on' : his ? 'free' : rs(o.price!),
      go: () => {
        if (!owned.has(i)) { if (!his && !wallet.spend(o.price!)) { wallet.toast('Not enough money for that.'); return; } owned.add(i); store('seeColombo.clothes', JSON.stringify([...owned].filter((q) => OUTFITS[q].shop))); }
        putOn(i); follow.yaw = player.facing + 0.5; wallet.toast(`${o.name}. It suits you.`);
      },
    })), here) };
    if (s.act === 'doctor' || s.act === 'desk') return null;
    const task = s.act, begin = () => { follow.yaw = s.at!.h + (task === 'bench' ? 1.2 : 0.75); follow.pitch = 0.15; workout.start(task, s.at!, here, (e) => wallet.toast(body.train(task, e), 5)); };
    return { text: TASKS[task], go: () => {
      if (his || body.pass > body.clock) { begin(); return; }
      menu.show(s.v.name, `Body: ${body.words}.`, [{ label: 'Day pass, everything included', note: rs(PASS), go: () => { if (wallet.spend(PASS)) { body.pass = body.clock + 1440; begin(); } else wallet.toast('Not enough money for a pass.'); } }], here);
    } };
  };
  const admirers: Admirers = new Admirers({
    peds: peds.peds, name: (id) => nameOf({ id, kind: peds.peds[id].kind, fem: true }), stop: (id, on) => peds.setTalk(id, on), say: (t) => wallet.toast(t, 5), money: () => wallet.money,
    out: (o, her) => fade(`An outing with ${her}\n\n${o.story}`, () => { wallet.spend(o.cost); minutes += o.hours * 60; body.full = Math.min(1, body.full + 0.3); health.heal(Math.min(body.cap, health.hp + 0.3)); wallet.toast(`You went out with ${her}.`); }),
    // word gets round, all the way to his wife
    first: () => phone.after(45, () => life.once('outing', 'grace', 'Nilu’s cousin says she saw you with somebody. I am not there and I know what you have been through. But I would rather hear it from you, Midan.')),
  });
  /** in a hospital or a police station: what he can do there */
  const doorCue = (): { text: string; go: () => void } | null => {
    if (driving || !player.onGround || player.pos.y > 1) return null;
    const { x, z } = player.pos, at = spots.find((q) => Math.hypot(q.x - x, q.z - z) < 1.7);
    if (!at) return null;
    if (at.act === 'doctor' && health.hp < 0.97) return { text: 'See a doctor (free)', go: () => fade('You take a number and wait.', () => { health.heal(); minutes += 90; wallet.toast('As good as new.'); }) };
    const more = venueCue(at);
    if (more) return more;
    if (at.act === 'desk' && trouble.count) return { text: 'Give yourself up', go: () => trouble.caught(true) };
    return null;
  };

  // ---------------------------------------------------------------- being driven: tuk-tuks and buses
  const rides = new Rides(traffic, city, busJob, wallet, menu, peds, {
    player, goal: () => goal, home: { x: HOME_DOOR.x, z: HOME_DOOR.z },
    fade: (words, then) => fade(words, then),
    aboard: (a) => { player.vel.set(0, 0); character.seated = true; follow.yaw = a.heading + Math.PI; },
    down: (a, vx, vz) => {
      character.seated = false; character.root.visible = true;
      const hx = Math.sin(a.heading), hz = Math.cos(a.heading), t = VEHICLE_TYPES[a.type], off = t.width / 2 + 0.6, f = t.len > 6 ? t.len * 0.36 : 0;
      for (const side of [1, -1, 0]) {
        const x = side ? a.x + hx * f + hz * off * side : a.x - hx * (t.len / 2 + 0.8), z = side ? a.z + hz * f - hx * off * side : a.z - hz * (t.len / 2 + 0.8);
        if (side && ((a.y > 1 ? decks.level(x, z, a.y) === null : !isLand(mask, x, z)) || collision.pointBlocked(x, a.y + 0.5, z))) continue;
        player.teleport(x, z, a.y); player.facing = a.heading;
        if (Math.hypot(vx, vz) > 0.5) rollOff(x, z, a.y, vx, vz, hz * side, -hx * side);
        break;
      }
    },
    unpaid: () => offence('theft'),
    moved: (x, z) => { player.pos.set(x, player.pos.y, z); buildings.update(x, z, 99); },
    ding: () => sound.ding(), touch: () => touch.active,
  });

  // ---------------------------------------------------------------- what he owns
  const estate: Estate = new Estate({
    world: propertyWorld, interiors, wallet, menu, vehicles: () => parked, label: (t) => VEHICLE_TYPES.find((q) => q.name === t)!.label, lead,
    fade: (text, then) => fade(text, then), deliver: (t) => deliver(t), scrap: (v) => scrap(v), wait: (m) => { minutes += m; }, sleep: () => sleep(),
    wanted: () => trouble.count > 0, police: (v) => emergency.owns(v) || !!v.type.service || v.type.len > 6, sound: () => sound.ding(),
  }, [...venues.map((v) => ({ id: v.id, name: v.name, x: v.x + v.nx * 3, z: v.z + v.nz * 3 })),
    ...places.all.filter((p) => p.kind === 'super').slice(0, 1).map((p) => ({ id: 'shop-super', name: p.name, x: p.wx + p.nx * 1.8 + p.nz * (p.w / 2 - 1), z: p.wz + p.nz * 1.8 - p.nx * (p.w / 2 - 1) }))]);
  phone.estate = () => estate.view();
  let toldDone = story.done;
  let estateSeen = '', clockWas = minutes;

  // ---------------------------------------------------------------- where he was, for next time
  let forget = false, keepT = 0, last = { x: HOME_DOOR.x, z: HOME_DOOR.z, h: HOME_OUT };
  const keep = () => {
    if (forget || !started || card >= 0) return;
    if (!onStory() && blackout <= 0) {
      if (interiors.inside === HOME_NAME) last = { x: HOME_DOOR.x, z: HOME_DOOR.z, h: HOME_OUT };
      else if (driving && driving.pos.y < 1) {
        // beside it, where he would get out
        const v = driving, off = v.h.r + 0.65;
        last = { x: v.pos.x + Math.cos(v.heading) * off, z: v.pos.z - Math.sin(v.heading) * off, h: v.heading };
      } else if (!driving && !rides.on && !interiors.inside && !flying && !sailing && !riding && !player.swimming && player.pos.y < 1.2) last = { x: player.pos.x, z: player.pos.z, h: player.facing };
    }
    const r = (n: number) => Math.round(n * 100) / 100;
    const cars = parked.filter((v) => !v.manned && !v.shown && !v.lent && !emergency.owns(v)).map((v) => ({ t: v.type.name, own: !v.taken, c: (v.body.material as THREE.MeshStandardMaterial).color.getHex(), x: r(v.pos.x), y: r(v.pos.y), z: r(v.pos.z), h: r(v.heading), f: r(v.fuel), k: r(v.health), e: v.electric, m: v.papers ? 2 : v.mine ? 1 : 0 }));
    trouble.keep();
    store(PLACE_KEY, JSON.stringify({ x: r(last.x), z: r(last.z), h: r(last.h), m: Math.round(minutes), hp: r(health.hp), cars }));
  };
  window.addEventListener('pagehide', keep);
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
  let greet = life.older;
  const greeting = () => wallet.toast('Midan has a new beginning. To play it, open Story on your phone and choose “Start his story over”.', 10);
  /** what is waiting on the phone the first morning */
  const firstMessages = () => {
    phone.update(0, minutes);
    phone.message('grace', 'Midan? Nilu gave me this number. They wouldn’t tell me which flight. They wouldn’t tell me anything. Please just say you’re alive.');
    phone.after(9, () => phone.message('nilu', 'Keep the phone, only the screen is cracked. The red tuk-tuk outside your house is mine. Drive it, keep the fares, until you’re on your feet. Ruwan would have done the same for me.'));
  };
  coach.onAmma = firstMessages;
  if (!read('seeColombo.phone') && !life.fresh && coach.step !== 'amma') firstMessages();

  const nearWorship = (x: number, z: number) => worship.some((l) => Math.hypot(l.x - x, l.z - z) < 45);
  // up onto a platform out of the water is fine there, up the walls of a temple is not
  /** where people pray nobody boxes or dances */
  const prayer = () => (interiors.inside ? interiors.inside === MOSQUE : onHolyGround(player.pos.x, player.pos.z));
  const WELCOME: Record<string, string> = {
    [MOSQUE]: 'You leave your shoes at the door. Speak softly in here.', [MUSEUM]: 'The National Museum, open since 1877. Look, but don’t touch.', [THEATRE]: 'The Nelum Pokuna Theatre. The doors either side lead to the stage.',
  };
  let wasIn: string | null = null; const greeted = new Map<string, number>();
  player.climbs = (x, z) => (statueAt(x, z, 0.1) ? 0 : nearWorship(x, z) ? 2 : Infinity);
  /** the episode has been taken up again where it was left */
  let picked = false;
  document.addEventListener('pointerlockchange', () => {
    // the browser releases the pointer itself when Esc is pressed: treat that as pausing
    const locked = document.pointerLockElement === canvas;
    if (!locked && started && !paused && !bigmap.open && !phone.open && wasLocked) setPaused(true);
    wasLocked = locked;
  });

  // keep the drawing buffer in sync with the canvas size (also covers a page loaded while hidden)
  const size = new THREE.Vector2();
  const fitCanvas = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.getSize(size);
    if (w > 0 && h > 0 && (size.x !== w || size.y !== h)) {
      renderer.setSize(w, h, false);
      post.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  };

  const timer = new THREE.Timer();
  timer.connect(document);
  let fpsT = 0, fpsN = 0;
  const atPlatform = new Set<unknown>();
  let dived = false, gasping = false;
  const headV = new THREE.Vector3();
  let windT = 0;
  const skyTint = new THREE.Color(), duskTint = new THREE.Color(0.31, 0.155, 0.15);
  const mirrors = new Mirrors(scene, PHONE);
  let viewTold = false;
  const eyes = new FirstPerson(camera, scene), eyeV = new THREE.Vector3(), sat = new THREE.Object3D();
  /** the vehicle he looks out of, not drawn meanwhile */
  let unseen: Vehicle | null = null;
  let steered: unknown = null, eyesX = 0, eyesZ = 0;
  /** the pilot's eyes in each aircraft */
  const PILOT: Record<AircraftKind, [number, number, number]> = { heli: [-0.3, 1.74, 0.75], plane: [0.24, 1.96, 0.1], jet: [0, 2.84, 3.15], wide: [0.55, 5.5, 28.8], narrow: [0.5, 4.3, 15.9], prop: [0.45, 2.75, 10.9], commuter: [0.35, 2.3, 1.9] };
  const seatV = new THREE.Vector3(), cabV = new THREE.Vector3(), handV = new THREE.Vector3();
  /** at a stop of one of the bus lines (looked up now and then) */
  let atStop = false, stopT = 0;
  const TICKET = 20;
  const ticket = (d: Door) => {
    if (d.train.speed > 0.3) return;
    if (!wallet.spend(TICKET)) { wallet.toast(`A ticket is ${rs(TICKET)}.`); return; }
    boardTrain(d);
    wallet.toast(`Ticket ${rs(TICKET)}. The next station is ${trains.nextStopName(d.train)}.`);
  };
  /** which way the rod points, and how long the player has been trying to walk off */
  let rodH = 0, rodT = 0;

  /** for the arrow on the big map: where he is and which way he is going, or on foot which way he looks */
  const whereabouts = (): [number, number, number] => {
    const pose = riding?.train.pose[riding.car], v = flying ?? sailing ?? driving;
    return [player.pos.x, player.pos.z, v ? v.heading : rides.on ? rides.on.heading : pose ? pose.h : follow.yaw + Math.PI];
  };

  renderer.setAnimationLoop(() => {
    timer.update();
    // while paused the world stands still: no time passes and key presses are ignored
    if (paused || card >= 0) { input.clearFrame(); punchQueued = false; }
    // (the counter needs the true time a frame took, however long)
    const real = timer.getDelta(), dt = paused ? 0 : Math.min(real, LONGEST);
    if (!paused) countPlay(Math.min(real, 1));
    const t = timer.getElapsed();
    fitCanvas();

    // at the wheel, through his own eyes, M is for the mirrors; with Shift it is still the map
    const mapKey = input.wasPressed('OpenMap') || (input.wasPressed('KeyM') && (bigmap.open || !follow.first || !driving || input.isDown('ShiftLeft') || input.isDown('ShiftRight')));
    if (!mapKey && !paused && input.wasPressed('KeyM')) mirrors.on = !mirrors.on;
    if (mapKey) {
      if (bigmap.open) { bigmap.hide(); input.free = input.wantLock = true; input.lock(); }
      else { bigmap.show(...whereabouts()); input.free = input.wantLock = false; input.unlock(); }
    }
    phone.paused = paused || bigmap.open;
    if (input.wasPressed('KeyP') && !paused && !bigmap.open && !talk.open && fadeT <= 0) { menu.close(); phone.toggle(); }
    if (bigmap.open && phone.open) phone.close();
    if (phone.app === 'camera' && (driving || rides.on || riding || flying || sailing || player.swimming || tumble.active)) { phone.close(); wallet.toast('You need both feet on the ground to take photos.'); }
    if (!paused) phone.update(dt, minutes);
    if (card >= 0 && started && !paused) {
      // the player stays put until the last card has gone
      if (cardT === 0) showCard();
      cardT += dt; blackout = 1; fadeT = 0;
      if (cardT > 6.5 || skipCard) {
        skipCard = false; cardT = 0;
        if (++card >= OPENING.length) {
          card = -1; blackout = 0; $('fade').classList.remove('show');
          minutes = 6 * 60 + 40; life.begin();
          const h = Math.atan2(HOME_AMMA.x - HOME_WAKE.x, HOME_AMMA.z - HOME_WAKE.z);
          player.teleport(HOME_WAKE.x, HOME_WAKE.z, HOME_FLOOR); player.facing = h; follow.yaw = h + Math.PI;
        }
      }
    }
    if (fadeT > 0) {
      fadeT -= dt;
      if (fadeT < 1.3 && fadeGo) { const go = fadeGo; fadeGo = null; go(); }
      if (fadeT < 0.9) $('fade').classList.remove('show');
    }
    if (input.wasPressed('KeyH') && !paused) { $('help').classList.toggle('show'); $('help').scrollTop = 0; }
    // J: a tap skips the current fare, holding it turns taxi jobs on or off
    const busy = driving && LINES.some((l) => l.kind === driving!.type.name) ? driving : null;
    if (!paused && input.wasPressed('KeyL')) { if (menu.open) menu.close(); else showStories(); }
    if (!paused && input.wasPressed('KeyK')) { talk.close(); if (menu.open) menu.close(); else showJobs(); }
    if (talk.open && (driving || rides.on || riding || flying || sailing || tumble.active || blackout > 0)) talk.close();
    const wasTalking = talk.open;
    if (!paused && !bigmap.open) talk.update(dt, (c) => input.wasPressed(c), !!(input.axis().f || input.axis().r), punchQueued);
    if (wasTalking) punchQueued = false;
    if (!paused) menu.update((c) => input.wasPressed(c), player.pos.x, player.pos.z);
    if (busy) { if (input.wasPressed('KeyJ')) { if (menu.open) menu.close(); else busJob.choose(busy); } }
    else if (input.isDown('KeyJ')) {
      jHeld += dt;
      if (jHeld >= 0.6 && !jDone) { taxi.toggle(); jDone = true; }
    } else {
      if (jHeld > 0 && !jDone) taxi.skip();
      jHeld = 0; jDone = false;
    }
    if (input.wasPressed('KeyO')) {
      const list = [...owned].sort((a, b) => a - b), o = putOn(list[(list.indexOf(character.outfit) + 1) % list.length]);
      $('banner').textContent = o.name;
      $('banner').classList.add('show');
      outfitBannerT = 2;
    }
    if (input.wasPressed('KeyG')) {
      quality = quality === 'high' ? 'low' : 'high';
      saveQuality(quality);
      goGentle(false);
      resetEase(); spare.reset();
      applyQuality(quality, renderer, post, env.sun, spare.level);
      crowdDetail();
      $('banner').textContent = `Graphics: ${quality === 'high' ? 'High' : 'Low'}`;
      $('banner').classList.add('show');
      outfitBannerT = 2;
    }
    if (outfitBannerT > 0 && (outfitBannerT -= dt) <= 0) $('banner').classList.remove('show');
    if (input.wasPressed('KeyY')) changeView();
    if (input.wasPressed('KeyT')) { timeRate = timeRate === DAY_RATE ? DAY_RATE * 10 : DAY_RATE; $('clock').classList.toggle('fast', timeRate > DAY_RATE); }
    if (input.wasPressed('GoHome') && !trouble.stays() && !story.stays()) { getOut(); rides.abandon(); character.seated = false; leaveTrain(); abandonBoat(); workout.stop(); if (flying) { flying.reset(); flying = null; character.root.visible = true; } tumble.active = false; fishing.stop(); menu.close(); talk.close(); spawnAt(); }
    if (input.wasPressed('KeyN')) sound.setMuted(!sound.muted);
    minutes = ((minutes + (clockHeld ? 0 : dt * timeRate)) % 1440 + 1440) % 1440;
    if (started) {
      // (builders work on while he sleeps, but not faster because the clock is run on with T)
      const gone = Math.max(0, (minutes - clockWas + 1440) % 1440 - (clockHeld ? 0 : dt * (timeRate - DAY_RATE))), on = !paused && card < 0 && !coach.early;
      if (on) estate.update(dt, dt * DAY_RATE, gone < 1379 ? gone : 0, player.pos.x, player.pos.z, env.night, driving, !driving && !rides.on && !flying && !sailing && !riding);
      clockWas = minutes;
    }
    if (started && !paused && !clockHeld && !coach.early && !talk.open && blackout <= 0) body.update(dt * DAY_RATE);

    // get in / out of a tuk-tuk
    let nearTuk: Vehicle | null = null;
    let nearCar: Agent | null = null;
    const free = !driving && !rides.on && !riding && !flying && !sailing && !tumble.active && blackout <= 0 && !fishing.busy && !wasTalking && !talk.open && !workout.task;
    let nearAir: Aircraft | null = null;
    if (free) { let bd = 3; for (const a of fleet) { if (a.wreckT > 0) continue; const d = a.distanceTo(player.pos); if (d < bd) { bd = d; nearAir = a; } } }
    // up on a raised road, or down on the street
    const onDeck = player.pos.y > 0.5 && !interiors.inside && decks.level(player.pos.x, player.pos.z, player.pos.y) !== null;
    if (free && !interiors.inside && (player.pos.y < 1 || onDeck)) {
      let bd = 1.8;
      for (const tk of parked) {
        if (Math.abs(tk.pos.y - player.pos.y) > 1.5 || (tk.manned && Math.abs(tk.speed) > 3)) continue;
        const d = tk.distanceTo(player.pos.x, player.pos.z);
        if (d < bd) { bd = d; nearTuk = tk; }
      }
      if (!nearTuk) nearCar = traffic.nearest(player.pos.x, player.pos.z, 1.6, player.pos.y);
    }
    const nearBoat = free && !interiors.inside && player.pos.y - water.giant(player.pos.x, player.pos.z) < 1.5 && player.depth < 1 ? harbour.nearest(player.pos) : null;
    // looked for only when it could be used
    const slow = !!sailing && Math.abs(sailing.speed) < 2.5 && !fishing.busy, canLand = slow && !!sailing!.landing(mask, collision);
    const nearPlace = free && !interiors.inside && player.pos.y < 1 && !menu.open ? places.near(player.pos.x, player.pos.z) : null;
    // water within a cast: from the shore the way you face, from a boat over the side
    let cast: Spot | null = null, castH = 0;
    if (free && player.onGround && !player.swimming && player.wading <= 0 && !interiors.inside && player.pos.y < 1.5 && !onHolyGround(player.pos.x, player.pos.z)) {
      cast = Fishing.spot(mask, player.pos.x, player.pos.z, castH = player.facing, -1, player.bed);
      // the float needs open water, not the floor of something built over it
      if (cast && collision.groundAt(cast.x, cast.z, 3, 0.5) > 0.05) cast = null;
    }
    else if (sailing && sailing.kind !== 'ship' && !fishing.busy && Math.abs(sailing.speed) < 1.2) {
      castH = sailing.heading + Math.PI / 2;
      if (!(cast = Fishing.spot(mask, sailing.pos.x, sailing.pos.z, castH, sailing.spec.beam + 1, player.bed))) cast = Fishing.spot(mask, sailing.pos.x, sailing.pos.z, castH += Math.PI, sailing.spec.beam + 1, player.bed);
    }
    const fishHere = fishing.lacks === 'permit' ? 'Fish here (you need a permit)' : fishing.lacks ? 'Fish here (your icebox is full)' : 'Fish here';
    const nearTrain = free && !interiors.inside && player.pos.y < 1 ? trains.nearDoor(player.pos.x, player.pos.z) : null;
    // somebody to talk to: the two with names come first, passers-by after everything else
    const chat = free && !menu.open && !player.swimming && player.onGround;
    const nearPed = chat && !interiors.inside && player.pos.y < 1 ? peds.nearTalk(player.pos.x, player.pos.z, player.facing) : -1, nearGuest = chat && interiors.inside ? interiors.nearTalk(player.pos.x, player.pos.y, player.pos.z, player.facing) : -1;
    const star = nearPed >= 0 ? !!peds.peds[nearPed].post : nearGuest >= 0 && !!interiors.guest(nearGuest).who, someone = nearPed >= 0 || nearGuest >= 0;
    const talkLabel = !someone ? '' : `Talk to ${nameOf(nearPed >= 0 ? { id: nearPed, kind: peds.peds[nearPed].kind, fem: peds.peds[nearPed].fem, special: peds.peds[nearPed].post?.name } : { id: 500 + nearGuest, kind: interiors.guest(nearGuest).kind, fem: interiors.guest(nearGuest).fem, special: interiors.guest(nearGuest).who })}`;
    const nearBay = free && !nearTuk && !interiors.inside && player.pos.y < 1 ? emergency.bay(player.pos.x, player.pos.z, 1.6) : null;
    const trainStopped = !!riding && Math.abs(riding.train.speed) < 0.3;
    const cue = nearTrain ? null : story.prompt() ?? more?.prompt() ?? homecoming.prompt() ?? (free && !coach.early && interiors.inside === HOME_NAME && !onStory() && Math.hypot(player.pos.x - HOME_BED.x, player.pos.z - HOME_BED.z) < 1.4 ? { text: 'Sleep until morning', go: sleep } : free && !onStory() ? doorCue() ?? estate.cue(player.pos.x, player.pos.z, interiors.inside, !!nearTuk) : null);
    if ((stopT -= dt) <= 0) { stopT = 0.4; atStop = free && rides.atStop(player.pos.x, player.pos.z); }
    const enterKey = input.wasPressed('Enter') || input.wasPressed('NumpadEnter');
    const canDrive = nearTrain?.car === 0;
    if (enterKey && !paused && !wasTalking) {
      if (workout.task) workout.quit(player);
      else if (cue) cue.go();
      else if (fishing.busy) { /* strikes, in fishing.update */ }
      else if (menu.open) menu.close();
      else if (riding) { if (trainStopped) leaveTrain(); else jumpTrain(); }
      else if (rides.on) rides.enter();
      else if (flying) { if (flying.canLeave) leaveAircraft(); }
      else if (sailing) { if (slow) leaveBoat(); }
      else if (!free) { if (driving) { if (stepOut()) getOut(); else jumpOut(); } }
      else if (rides.prompt()) rides.enter();
      else if (star) talkTo(nearPed, nearGuest);
      else if (interiors.atLift) interiors.call();
      else if (nearAir) aircraftHire.board(nearAir, player.pos.x, player.pos.z);
      else if (nearTrain && !canDrive) ticket(nearTrain);
      else if (nearTrain) {
        const d = nearTrain;
        menu.show('Coastal line', 'You are at the front of the train.', [{ label: 'Ride as a passenger', note: rs(TICKET), go: () => ticket(d) }, { label: 'Drive the train', note: 'a job', go: () => { if (d.train.speed < 0.3) { boardTrain(d); trainJob.begin(d.train); } } }], { x: player.pos.x, z: player.pos.z });
      }
      else if (nearPlace) fishing.counter(nearPlace);
      else if (nearTuk) { if (nearTuk.shown) shownCar(nearTuk); else if (nearTuk.manned) takeManned(nearTuk); else { if (emergency.owns(nearTuk)) { offence('theft', true, nearTuk.type.name); emergency.robbed(nearTuk.typeIndex, { x: nearTuk.pos.x, z: nearTuk.pos.z, heading: nearTuk.heading }, { v: nearTuk }); } getIn(nearTuk); } }
      else if (nearBay) { const v = adopt(emergency.take(nearBay)); tidyParked(); getIn(v); offence('theft', true, v.type.name); }
      else if (nearBoat) takeHelm(nearBoat);
      else if (nearCar) takeFromTraffic(nearCar);
      else if (circuitRace.desk) circuitRace.open();
      else if (someone) talkTo(nearPed, nearGuest);
    }
    else if (!paused && cast && input.wasPressed('KeyB') && fishing.lacks === 'permit') askPermit();
    else if (!paused && cast && input.wasPressed('KeyB')) { rodH = castH; rodT = 0; if (fishing.cast(cast)) player.vel.set(0, 0); }
    else if (!paused && driving && !talk.open && input.wasPressed('KeyB')) { if (menu.open) menu.close(); else if (circuitRace.prompt(driving)) circuitRace.open(); else garage.open(driving); }
    const raceText = driving && !menu.open ? circuitRace.prompt(driving) : '', garageText = raceText || (driving ? garage.prompt(driving) : '');
    const carLabel = nearCar ? (isElectric(VEHICLE_TYPES[nearCar.type].name, nearCar.inst) && nearCar.type !== SCOOTER ? 'electric ' : '') + VEHICLE_TYPES[nearCar.type].label : '';
    if (interiors.inLift && !paused) for (let i = 0; i < interiors.inLift.stops.length; i++) if (input.wasPressed(`Digit${i + 1}`) || input.wasPressed(`Numpad${i + 1}`)) interiors.press(i);
    if (!paused && input.wasPressed('KeyV') && (free || rides.on) && !interiors.inside && !player.swimming && blackout <= 0) { if (menu.open) menu.close(); else rides.key(); }
    const ridePrompt = rides.on || free ? rides.prompt() : '';
    const promptText = workout.task ? (workout.task === 'eat' ? '' : 'Stop') : cue ? cue.text : ridePrompt ? ridePrompt : star ? talkLabel : free && interiors.atLift ? 'Call the lift' : nearAir ? `Fly the ${nearAir.label}` : nearTrain ? (canDrive ? 'Ride or drive the train' : `Board the train (${rs(TICKET)})`) : nearPlace ? (nearPlace.kind === 'office' ? `${nearPlace.name}: permits` : `${nearPlace.name}: ${fishing.holding ? 'sell your fish' : 'fish counter'}`) : nearTuk ? `${nearTuk.shown ? 'Buy or steal' : nearTuk.manned || emergency.owns(nearTuk) ? 'Take' : getsIn(nearTuk.type)} the ${nearTuk.type.label}`
      : nearBoat ? `${player.swimming ? 'Climb aboard' : 'Board'} the ${nearBoat.label}` : canLand ? 'Go ashore' : slow ? 'Go for a swim' : nearBay ? `Take the ${VEHICLE_TYPES[nearBay.type].label}` : nearCar ? `Take the ${carLabel}` : free && circuitRace.desk ? 'Enter a race' : trainStopped ? 'Get off the train' : riding ? 'Jump off' : driving && !stepOut() ? 'Jump out' : talkLabel || '';
    const hint = [promptText && !(driving || riding || rides.on) && `<b>Enter</b> ${promptText}`, free && !rides.called && !interiors.inside && player.pos.y < 1 && atStop && '<b>V</b> Wait for a bus here', cast && `<b>B</b> ${fishHere}`, player.swimming && free && !dived && player.bed(player.pos.x, player.pos.z) > 1.3 && '<b>C</b> Dive', free && player.canClimb && '<b>Space</b> Climb', garageText && !(raceText && circuitRace.quiet) && `<b>B</b> ${garageText}`].filter(Boolean).join(' &nbsp; ');
    if (hint && $('prompt').dataset.t !== hint) $('prompt').innerHTML = $('prompt').dataset.t = hint;
    $('prompt').classList.toggle('show', !!hint && !bigmap.open && !menu.open);
    // the buttons in the lift
    const lift = free ? interiors.inLift : null, liftKey = lift ? `${interiors.inside}${lift.moving ? 'm' : lift.at}` : '';
    if (lift && $('lift').dataset.t !== liftKey) {
      $('lift').dataset.t = liftKey;
      $('lift').innerHTML = lift.moving ? '<i>Going…</i>' : lift.stops.map((q, i) => `<span data-floor="${i + 1}" class="${i === lift.at ? 'here' : ''}"><b>${i + 1}</b>${q.name}</span>`).reverse().join('');
    }
    if (!lift) $('lift').dataset.t = '';
    $('lift').classList.toggle('show', !!lift && !bigmap.open);
    $('mousehint').classList.toggle('show', started && !paused && !bigmap.open && !input.locked && !touch.active && !$('help').classList.contains('show'));
    touch.update({
      mode: flying ? flownLike(flying.kind) : fishing.busy ? 'fish' : driving ? 'drive' : rides.on ? 'ride' : sailing ? 'boat' : riding ? (trainJob.train ? 'cab' : 'train') : player.swimming ? 'swim' : 'foot', prompt: menu.open ? '' : promptText || (cast && !sailing ? fishHere : ''), key: !promptText && cast && !sailing ? 'KeyB' : 'Enter',
      canLeave: flying ? flying.canLeave : sailing ? slow : driving ? Math.abs(driving.speed) < (driving.h.leans ? 4 : 2.5) : false, race: !!raceText, taxi: driving?.type.name === 'tuktuk' || !!busy,
      tilt: PHONE && Tilt.supported && (driving || flying || sailing && !fishing.busy) ? settings.s.tilt && tilt.heard : null, first: ownEyes, seated: eyes.on && !free, mirrors: driving ? mirrors.on : null,
    }, started && !paused && !bigmap.open);

    // the phone as a wheel, or a flight stick. Getting in, or coming back from a break, sets what counts as level
    const steers = paused || bigmap.open || talk.open || menu.open || fishing.busy ? null : driving ?? flying ?? sailing;
    if (steers !== steered) { steered = steers; tilt.centre(); }
    input.tilt = steers && tilt.live ? { r: tilt.turn, f: flying?.kind === 'heli' ? tilt.lean : 0, climb: flying && flying.kind !== 'heli' ? -tilt.lean : 0 } : null;

    const others: Circle[] = trains.circles();
    const trainCount = others.length;
    for (const tk of parked) if (tk !== driving) tk.circles(others);
    story.circles(others);
    more?.circles(others);
    circuitRace.circles(others);
    emergency.circles(others);
    peds.postCircles(others);
    const people = peds.circles();
    // (the outlines follow the vehicles by themselves)
    traffic.solids = parked.filter((v) => !v.fallen).map((v) => v.box).concat(emergency.boxes());
    if (driving && !parked.includes(driving)) traffic.solids.push(driving.box);
    if (story.carBox) traffic.solids.push(story.carBox);
    // whatever stands on the same storey as the player
    const level = (list: Circle[]) => list.filter((c) => Math.abs((c.y ?? 0) - player.pos.y) < STOREY);
    collision.indoors = !driving && !flying; // rooms count only for people on foot
    interiors.exposure = renderer.toneMappingExposure;
    interiors.update(dt, player, camera);

    if (!bigmap.open && !paused) {
      if (driving) {
        // momentum: hitting traffic shoves it by mass, hitting people knocks them down
        let sp = driving.speed, hx = Math.sin(driving.heading), hz = Math.cos(driving.heading);
        const calm = nearWorship(driving.pos.x, driving.pos.z);
        let hit = 0, rammed = 0;
        const knocks = Math.abs(sp) > 4.5; // slower than that, people just stand in the way
        // slow or near a place of worship: people and cars are solid as before
        const solid = level(knocks && !calm ? others : others.concat(people));
        for (const a of fleet) a.circles(solid, driving.pos.y);
        flights.circles(solid, driving.pos.x, driving.pos.y, driving.pos.z);
        // in short steps at speed, so that nothing thin is jumped over
        const parts = stepsFor(dt), steps = driving.steps = Math.min(9 * parts, Math.max(parts, Math.ceil((Math.abs(sp) * dt) / 0.7))), h = dt / steps, round = traffic.circles(solid, driving.pos.y), shells = traffic.around(driving.pos.x, driving.pos.z, 20 + Math.abs(sp) * dt);
        let impact = 0, sideways = 0, along = 0;
        // waiting for the lights: no going anywhere, but the handlebars and wheels turn
        if (circuitRace.holding) { driving.speed = 0; driving.drive(dt, { isDown: () => false, axis: () => ({ f: 0, r: input.axis().r }) }, collision, mask, []); driving.speed = 0; }
        else for (let i = 0; i < steps; i++) {
        sp = driving.speed; hx = Math.sin(driving.heading); hz = Math.cos(driving.heading);
        if (Math.abs(sp) > 2 && !calm) {
          const reach = driving.h.half + driving.h.r * 0.5, rr = driving.h.r * 1.1;
          const fx = driving.pos.x + hx * Math.sign(sp) * reach, fz = driving.pos.z + hz * Math.sign(sp) * reach;
          const ram = traffic.ram(fx, fz, rr, hx * sp, hz * sp, driving.mass + 0.08, driving.pos.y);
          if (ram.impact > 0) { driving.speed *= 1 - ram.loss * 0.8; hit = Math.max(hit, rammed = ram.impact); }
          const n = knocks && driving.pos.y < STOREY ? peds.hitAt(fx, fz, rr + 0.1, driving.pos.x, driving.pos.z, Math.abs(sp) * 0.9) : 0;
          if (n) { hurtSomebody(peds.floored, Math.abs(sp) > 14, peds.cops); driving.speed *= Math.pow(driving.mass > 1 ? 0.97 : driving.mass < 0.3 ? 0.6 : 0.88, n); hit = Math.max(hit, driving.h.leans ? Math.abs(sp) * 0.7 : 3); }
        }
        if (Math.abs(sp) > 2.5 && driving.pos.y < 1 && showrooms.hit(driving.pos.x + hx * Math.sign(sp) * driving.h.half, driving.pos.z + hz * Math.sign(sp) * driving.h.half, driving.h.r + 0.6)) {
          sound.glass(true); driving.speed *= 0.88; driving.hurt(5, 0, Math.sign(sp));
          if (performance.now() - brokeIn > 9e4) offence('theft', true, 'showroom');
          brokeIn = performance.now();
        }
        const bang = driving.drive(h, input, collision, mask, round, shells);
        if (bang > impact) { impact = bang; sideways = driving.hit.x; along = driving.hit.z; }
        if (bang > 3 || hit > 3) break;
        }
        const knock = Math.max(impact, hit);
        // walls and other vehicles dent it, people don't
        // (racing, with a helmet and a belt on, it takes more to do harm)
        const soft = circuitRace.on ? 0.55 : 1;
        if (rammed > impact) driving.hurt(rammed * soft, 0, Math.sign(sp)); else driving.hurt(impact * soft, sideways, along);
        if (driving.h.closed) health.knock(Math.max(impact, rammed) * soft, 11, 48);
        // a police car he runs into feels it as well
        if (Math.max(impact, rammed) > 4) for (const v of emergency.targets) { const dx = v.pos.x - driving.pos.x, dz = v.pos.z - driving.pos.z; if (Math.hypot(dx, dz) < v.reach + driving.reach + 1 && wayOut({ ...driving.box, l: driving.box.l + 0.5, w: driving.box.w + 0.4 }, v.box)) { const k = driving.mass / (driving.mass + v.mass), by = Math.max(impact, rammed); emergency.rammed(v, by, hx * Math.sign(sp) * by * k * 1.5, hz * Math.sign(sp) * by * k * 1.5); } }
        if (knock > 3) { sound.bump(knock); taxi.bump(knock); busJob.bump(knock); }
        if (input.wasPressed('KeyQ')) { if (serves()) { wail = !wail; wailT = 0; } else sound.horn(driving.type.name); }
        player.pos.copy(driving.pos);
        // on two wheels a hard crash throws you off; small bumps only stop you
        if (driving.h.leans) {
          const by = traffic.striking(driving.pos.x, driving.pos.z, 0.4, driving.pos.y);
          if (by) throwOff(by.vx * 0.9 + hx * sp * 0.3, by.vz * 0.9 + hz * sp * 0.3, by.speed);
          else if (knock > HARD_HIT) throwOff(hx * sp, hz * sp, knock);
        }
      } else if (flying) {
        const a: Aircraft = flying;
        let hit = 0;
        inSteps(dt, input, (h) => (hit = a.fly(h, input, collision, mask, skies) || (flights.hits(a.pos, Math.min(9, a.size * 0.4)) ? 40 : 0)) > 0);
        player.pos.copy(flying.pos);
        if (hit > 0) crash(flying, hit === 100);
      } else if (sailing) {
        if (fishing.busy && input.axis().f) fishing.stop('You packed up your rod.');
        const b: Boat = sailing;
        let hit = 0;
        inSteps(dt, input, (h) => { hit = Math.max(hit, b.sail(h, input, mask, harbour.boats, city.bounds)); });
        if (hit > 1.5) sound.bump(Math.min(16, hit * 1.2));
        if (input.wasPressed('KeyQ')) sound.horn(sailing.spec.horn);
        player.pos.copy(sailing.pos); player.pos.y += sailing.up;
        player.facing = sailing.heading;
      } else if (blackout > 0) {
        // (he falls and lies there while the picture goes dark)
        if (tumble.out && tumble.active) inSteps(dt, input, (h) => tumble.update(h));
        if ((blackout -= dt) < 1.4 && !tumble.active && $('crash').classList.contains('show')) { $('crash').classList.remove('show'); tumble.start(0, 0, 0.4, 14); }
      } else if (tumble.active) {
        inSteps(dt, input, (h) => tumble.update(h));
        // not through whatever stands in the way
        if (player.pos.y < 1.2 || onDeck) for (const c of traffic.circles(level(others), player.pos.y)) {
          const dx = player.pos.x - c.x, dz = player.pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + 0.3;
          if (d < m && d > 1e-3 && !collision.pointBlocked(c.x + (dx / d) * m, 0.5, c.z + (dz / d) * m)) { player.pos.x = c.x + (dx / d) * m; player.pos.z = c.z + (dz / d) * m; }
        }
      }
      else if (fishing.busy) {
        // stands still; walking off packs the rod away
        const { f, r } = input.axis();
        rodT = f || r ? rodT + dt : 0;
        if (rodT > 0.35) fishing.stop('You packed up your rod.');
        player.facing = rodH;
      } else if (workout.task) {
        workout.update(dt, input.wasPressed('Space'), player);
      } else if (talk.open) {
        // stands still, turned to whoever is speaking
        player.vel.set(0, 0);
        if (facing) { const d = Math.atan2(facing.x - player.pos.x, facing.z - player.pos.z) - player.facing; player.facing += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 8); }
      } else if (!riding && !rides.on) {
        const solid: Circle[] = (player.pos.y < 1.6 || onDeck) && !interiors.inside ? traffic.circles(level(others.concat(people)), player.pos.y) : interiors.circles(player.pos.x, player.pos.y, player.pos.z);
        for (const a of fleet) a.circles(solid, player.pos.y);
        flights.circles(solid, player.pos.x, player.pos.y, player.pos.z);
        if (player.pos.y - water.giant(player.pos.x, player.pos.z) < 1.5) for (const b of harbour.boats) if (Math.hypot(b.pos.x - player.pos.x, b.pos.z - player.pos.z) < b.spec.half + 12) b.circles(solid);
        const near = (b: Box) => (b.h ?? 0) > 0 && Math.hypot(b.x - player.pos.x, b.z - player.pos.z) < b.l + 2;
        player.roofs = interiors.inside ? [] : traffic.boxes(emergency.boxes()).filter(near);
        if (!interiors.inside) for (const v of parked) if (!v.fallen && Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z) < v.type.len / 2 + 2 && roofOf(v.typeIndex)) player.roofs.push({ x: v.pos.x, z: v.pos.z, hx: Math.sin(v.heading), hz: Math.cos(v.heading), l: v.type.len / 2, w: v.type.width / 2, h: roofOf(v.typeIndex), y: v.pos.y, v: v.speed });
        inSteps(dt, input, (h) => player.update(h, input, follow.yaw, solid));
        if (player.splash) { sound.splash(player.splash); player.splash = 0; }
        const by = (player.pos.y < 0.5 || onDeck) && !player.climb && !interiors.inside ? traffic.striking(player.pos.x, player.pos.z, 0.35, player.pos.y) ?? struckBy([...emergency.cars, ...angry], player.pos.x, player.pos.z, 0.35, player.pos.y) : null;
        if (by) { sound.bump(by.speed); health.knock(by.speed, 2, 18); tumble.start(by.vx * 0.8, by.vz * 0.8, 2 + by.speed * 0.15, by.speed); }
        else if (player.landed > 15) { health.knock(player.landed, 13, 34); sound.bump(player.landed); tumble.start(player.vel.x, player.vel.y, 0.6, player.landed); }
        player.landed = 0;
        // blows follow one another for as long as he keeps hitting: fists, then feet, then a flying kick
        if (input.wasPressed('KeyF') || (punchQueued && !input.calm)) { if (prayer()) wallet.toast('Not in here. This is a place of prayer.', 3); else moves.press(); }
        const blow = moves.fight(dt, !player.swimming && !player.climb && !player.crouching && player.wading < 0.6, !player.onGround);
        if (blow.start) {
          // turned to whoever is right in front of him
          const p = peds.closest(player.pos.x, player.pos.z, 2.2, player.facing);
          if (p) player.facing = Math.atan2(p.x - player.pos.x, p.z - player.pos.z);
          if (blow.start === 'jab' || blow.start === 'cross') character.punch(blow.start === 'jab' ? 0 : 1);
          const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
          if (blow.start === 'jumpkick') { if (player.onGround) player.velY = 4.6; player.onGround = false; player.vel.set(fx * 4.6, fz * 4.6); }
          else if (!p || Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 1.1) player.vel.set(fx * 1.6, fz * 1.6);
          sound.swing();
        }
        if (blow.hit && !nearWorship(player.pos.x, player.pos.z)) {
          const S = STRIKES[blow.hit], fx = Math.sin(player.facing), fz = Math.cos(player.facing);
          const n = peds.hitAt(player.pos.x + fx * S.reach, player.pos.z + fz * S.reach, 0.55, player.pos.x, player.pos.z, S.force * might(), true, S.heavy);
          if (n) {
            sound.bump(peds.floored ? 3.6 : 2.5);
            // (nobody blames him for hitting back)
            if (peds.cops.length) for (const c of peds.cops) offence('hurt', true, 'police', c); else if (!peds.fair) offence('hurt');
            if (peds.floored) aid.offer(peds.floored, false);
          }
        }
        if (input.wasPressed('KeyX') && prayer()) wallet.toast('Not in here. This is a place of prayer.', 3);
        else if (input.wasPressed('KeyX') && player.onGround && !player.swimming && player.vel.length() < 0.5) { const d = moves.dance(); player.crouching = false; wallet.toast(d ? `${d}. ${touch.active ? 'Dance' : 'X'} again for the next one.` : 'Enough dancing.', 3); }
      }
    }
    if (!paused) {
      inSteps(dt, input, (h) => {
        for (const tk of parked) if (tk !== driving && !tk.manned) tk.coast(h, collision, mask, tk.drift ? traffic.around(tk.pos.x, tk.pos.z, 16) : []);
        runaways(h);
        if (!bigmap.open) drivers(h, traffic.circles(others.slice(), player.pos.y));
      });
      for (const a of fleet) if (a !== flying) a.idle(dt);
      blast.update(dt);
      harbour.update(dt, sailing, camera.position, env.night, !!warm);
      airfield.update(dt, env.night);
      if (hangar.length) rollOutNear(camera.position.x, camera.position.z);
      if (!warm) for (const a of fleet) a.group.visible = a === flying || a.pos.distanceToSquared(camera.position) < (a.size > 10 ? 3500 * 3500 : 900 * 900);
    }
    if (riding) {
      trains.doorPos(riding, doorV);
      player.pos.set(doorV.x, 0, doorV.z);
    }
    const ridePose = riding?.train.pose[riding.car];
    const fly = flying as Aircraft | null, boat = sailing as Boat | null;
    const drivingState = fly ? { heading: fly.heading, speed: fly.speed, size: fly.size, climb: -fly.pitch * 0.7, still: !fly.onGround, down: 0 } : driving ? { heading: driving.heading, speed: driving.speed, lean: driving.h.leans ? driving.leaning : undefined, size: Math.max(0, driving.h.half - 0.75), down: driving.h.leans ? 0.34 : 0 } : rides.on ? { heading: rides.on.heading, speed: rides.on.speed, size: VEHICLE_TYPES[rides.on.type].len > 6 ? 4.2 : 0.2 }
      : boat ? { heading: boat.heading, speed: boat.speed, size: boat.size, climb: boat.uphill }
      : riding && ridePose ? { heading: ridePose.h - (trainJob.train || follow.first ? 0 : riding.side * 0.62), speed: riding.train.speed, size: trainJob.train ? 5 : 0, down: trainJob.train ? 0 : 0.06 } : undefined;
    follow.under = player.swimming && free && player.depth > 0.35 ? { top: player.water, floor: (x, z) => under.floorY(x, z) } : null;
    follow.first = ownEyes && !player.swimming && !fishing.busy && !tumble.active && blackout <= 0 && !driving?.fallen;
    if (phone.app === 'camera' && input.wheel) { phone.wheel(input.wheel); input.wheel = 0; }
    if (!bigmap.open && (!paused || shot.k <= 0)) follow.update(dt, input, driving ? driving.pos : riding && trainJob.train ? cabV.set(ridePose!.x, 1.2, ridePose!.z) : riding ? doorV : player.pos, drivingState);
    if (phone.app === 'camera') {
      // through the lens: from the eyes, or from the phone held out in front
      camera.zoom = phone.zoom * (phone.selfie ? 0.8 : 1);
      player.facing = follow.yaw + Math.PI;
      const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
      if (phone.selfie) {
        camera.position.set(player.pos.x + fx * 0.88 - fz * 0.12, player.pos.y + 1.68, player.pos.z + fz * 0.88 + fx * 0.12);
        camera.lookAt(tempE.set(player.pos.x + fz * 0.14, player.pos.y + 1.56 + follow.pitch * 0.3 - 0.07, player.pos.z - fx * 0.14));
      } else camera.position.set(player.pos.x + fx * 0.25, player.pos.y + 1.62, player.pos.z + fz * 0.25);
      camera.updateProjectionMatrix();
      if (punchQueued || phone.shoot) { shootNow = true; punchQueued = phone.shoot = false; }
    } else if (camera.zoom !== 1) { camera.zoom = 1; camera.updateProjectionMatrix(); }
    if (talk.open) frameTalk();
    shot.k = talk.open && facing ? Math.min(1, shot.k + dt * 2.6) : Math.max(0, shot.k - dt * 3.4);
    if (shot.k > 0 && !bigmap.open && !paused) {
      const k = shot.k * shot.k * (3 - 2 * shot.k);
      camera.position.lerp(shot.pos, k);
      camera.quaternion.slerp(shot.turn, k);
    }
    if (boat) sound.engine(boat.spec.tone > 0, (Math.abs(boat.speed) / boat.spec.max) * 16, input.axis().f ? 1 : 0, boat.spec.tone);
    else sound.engine(!!driving && driving.h.engine && !driving.dead, driving?.speed ?? 0, driving && input.axis().f > 0 ? 1 : 0, driving?.electric ? 1.9 : TONE[driving?.type.name ?? ''] ?? 1, driving?.electric || driving?.type.name === 'rolls' ? 0.35 : 1, driving && !driving.electric && driving.type.name !== 'tuktuk' ? driving.revs : -1);
    sound.squeal(driving && !paused ? driving.slip : 0);

    const near = flights.noise(), heard = emergency.eye.level(player.pos.x, player.pos.y, player.pos.z), over = fly || boat ? null : heard > (near?.level ?? 0) ? { kind: 'heli' as const, level: heard } : near;
    sound.aircraft(fly ? flownLike(fly.kind) : boat ? 'sea' : over ? over.kind : null, over ? over.level : fly ? fly.spin * (0.55 + 0.45 * fly.throttle) : boat ? 0.15 + Math.min(1, Math.abs(boat.speed) / 14) * 0.85 : 0);
    const afoot = !fly && !driving && !rides.on && !boat && !riding && !tumble.active, diveTilt = player.swimming && free && player.depth > 0.35 ? Math.atan2(player.rise, Math.max(0.8, player.vel.length())) : 0;
    character.posed = workout.pose && afoot ? workout.pose : workout.task ? null : afoot && fishing.pose === null ? moves.pose(paused ? 0 : dt, { swim: player.swimming ? Math.min(1, player.vel.length() / 2.9) : null, under: player.depth > 0.35, climb: player.climb, crouch: player.crouching, speed: player.vel.length(), onGround: player.onGround }) : null;
    character.rod = fishing.pose;
    character.phone = !phone.open || fly || driving || rides.on || boat || riding ? null : phone.app === 'camera' ? 'selfie' : phone.calling ? 'call' : 'look';
    if (!fly && !driving) character.root.visible = !trainJob.train && !(phone.app === 'camera' && !phone.selfie) && !(follow.tight && phone.app !== 'camera' && shot.k <= 0);
    kneel.up = aid.kneeling ? Math.max(0.52, kneel.up - dt * 1.6) : Math.min(1, kneel.up + dt * 1.8);
    character.fall = tumble.active ? tumble.pose : kneel.up < 1 && free ? kneel : null;
    if (fly) character.root.visible = false;
    else if (driving) {
      character.root.visible = !driving.h.closed;
      const pose = 'ride' in character ? driving.ridePose : null;
      if (pose) {
        character.ride = pose;
        character.rideSpeed = driving.speed;
        driving.frame(character.root);
      } else {
        character.root.position.copy(driving.seat());
        character.root.rotation.set(0, driving.heading, 0);
      }
    } else if (rides.on) {
      // on the back seat of a tuk-tuk; inside a bus he can't be seen
      character.root.visible = VEHICLE_TYPES[rides.on.type].len < 6;
      character.root.position.copy(rides.seat(seatV));
      character.root.rotation.set(0, rides.on.heading, 0);
    } else if (boat) {
      boat.helm(character.root);
      if (fishing.busy) character.root.rotateY(rodH - boat.heading);
    } else if (riding && ridePose) {
      // standing in the open doorway, looking out
      character.root.position.copy(doorV);
      character.root.rotation.set(0, ridePose.h + (Math.PI / 2) * riding.side, 0);
    } else {
      character.root.position.copy(player.pos);
      // the streets are drawn a little above the flat ground he walks on
      const lift = player.swimming ? 0 : Math.max(0, 1 - Math.abs(player.pos.y) / 0.05) * (tarmac.on(player.pos.x, player.pos.z) ? 0.072 : 0.042);
      footLift += (lift - footLift) * (1 - Math.exp(-14 * dt));
      character.root.position.y += footLift;
      character.root.rotation.set(-diveTilt * 0.8, player.facing, 0, 'YXZ');
    }
    character.root.updateMatrixWorld();
    if (unseen && !(follow.first && unseen === driving)) { unseen.show(true); unseen = null; }
    // through his own eyes, except where that would only be confusing: in the water, falling, at the end of a rod
    character.headless = false;
    if (follow.first && shot.k <= 0 && phone.app !== 'camera' && !bigmap.open) {
      const paced = Math.min(0.5, Math.hypot(player.pos.x - eyesX, player.pos.z - eyesZ));
      character.headless = true;
      const head = () => { if (!character.headAt?.(eyeV)) eyeV.set(0, 1.6, 0); eyeV.z += driving?.h.leans ? -0.08 : 0.13; eyeV.y += driving?.h.leans ? 0.08 : 0.03; return eyeV; };
      if (fly) { fly.group.visible = false; eyes.see(follow, fly.group.position, fly.group.quaternion, eyeV.fromArray(PILOT[fly.kind]), fly.heading, true); }
      else if (driving) {
        driving.frame(sat);
        const [sx, sy, sz] = driving.h.seat;
        if (driving.h.leans) {
          if (!character.ride) { sat.position.copy(character.root.position); sat.quaternion.copy(character.root.quaternion); }
          eyes.see(follow, sat.position, sat.quaternion, head(), driving.heading, false, 0, 0.6);
        } else {
          if (!unseen) { unseen = driving; driving.show(false); }
          character.root.visible = false;
          eyes.see(follow, sat.position, sat.quaternion, eyeV.set(sx, sy + 1.6, sz + 0.1), driving.heading, true);
        }
      } else if (rides.on) {
        const long = VEHICLE_TYPES[rides.on.type].len > 6;
        eyes.see(follow, character.root.position, character.root.quaternion, long ? eyeV.set(0, 1.9, 2) : head(), rides.on.heading);
      } else if (boat) eyes.see(follow, character.root.position, character.root.quaternion, head(), boat.heading);
      else if (riding && ridePose) {
        if (trainJob.train) eyes.see(follow, cabV.set(ridePose.x, 0, ridePose.z), null, eyeV.set(-0.55, 2.75, 9.2), ridePose.h, true);
        else eyes.see(follow, character.root.position, null, eyeV.set(0, 1.62, 0), ridePose.h);
      } else {
        player.facing = follow.yaw + Math.PI;
        eyes.see(follow, player.pos, null, eyeV.set(-Math.sin(follow.yaw) * 0.17, 1.62, -Math.cos(follow.yaw) * 0.17), null, false, player.onGround ? paced : 0);
      }
      // looking over his shoulder, there is nothing of himself to see
      if (eyes.behind) character.root.visible = false;
      if (!free && !viewTold && !touch.active && !coach.early) { viewTold = true; wallet.toast(`Hold [ to look out of the left side, ] for the right.${driving ? ' M: mirrors. Shift M: map.' : ''}`, 7); }
    } else eyes.off();
    eyesX = player.pos.x; eyesZ = player.pos.z;
    fishing.update(dt, input, fishing.busy && !fly && !driving && !riding && !tumble.active && blackout <= 0 && !player.swimming ? character.root.localToWorld(handV.copy(ROD_HAND)) : null, rodH, !!warm);
    // brought to a stop in the middle of a run (to talk, or to fish): no longer running, whatever the keys last said
    const pace = riding || rides.on || boat || player.swimming || fishing.busy ? 0 : player.vel.length();
    character.animate(dt, pace, riding || rides.on || boat ? true : player.onGround, player.velY, player.sprinting && pace > 0.15);
    $('speed').classList.toggle('show', !!driving || !!rides.on || !!riding || !!fly || !!boat);
    if (fly) {
      $('speed-val').textContent = String(Math.round(fly.groundSpeed * 3.6));
      $('drive-keys').textContent = [fly.kind === 'heli' ? '' : `Throttle ${Math.round(fly.throttle * 100)}%`, fly.turningBack ? 'Edge of the map, turning back' : ''].filter(Boolean).join(' · ');
    }
    if (boat) {
      $('speed-val').textContent = String(Math.round(Math.abs(boat.speed) * 3.6));
      $('drive-keys').textContent = boat.atEdge ? 'As far as the map goes' : '';
    }
    if (rides.on) { $('speed-val').textContent = String(Math.round(rides.on.speed * 3.6)); $('drive-keys').textContent = ''; }
    if (driving) $('speed-val').textContent = String(Math.round(Math.abs(driving.speed) * 3.6));
    $('gear').textContent = !driving || !driving.h.engine || driving.electric ? '' : driving.speed < -0.3 ? 'R' : Math.abs(driving.speed) < 0.3 ? 'N' : String(Math.max(1, driving.gear));
    if (riding) {
      $('speed-val').textContent = String(Math.round(Math.abs(riding.train.speed) * 3.6));
      const tr = riding.train;
      const info = tr.state === 'dwell' || tr.stopName === 'End of the map'
        ? tr.stopName : `Next: ${trains.nextStopName(tr)} · stops at every station`;
      $('drive-keys').textContent = trainJob.train ? '' : info;
    } else if (driving) $('drive-keys').textContent = '';

    const gym = workout.task;
    showHeld($('weapon'), gym === 'press' ? 'dumbbell' : gym === 'bench' ? 'barbell' : gym === 'triceps' ? 'grip' : gym === 'eat' ? 'food' : fishing.busy ? 'rod' : character.phone ? 'phone' : 'fist');

    // the vehicle you're in is solid to traffic and people along its whole length (a bus is 11 m)
    const mine = driving ? driving.circles() : [];
    const myR = driving ? Math.min(driving.reach, 1.6) : rides.on || player.pos.y > 0.7 ? 0 : 0.45;
    furniture.update(dt, env.night);
    const back = mirrors.on && eyes.on && !!driving;
    sight.rear = back ? 90 : 0; peds.rear = back ? 70 : 0;
    peds.hideFare = !!unseen;
    taxi.seat(driving?.type.name === 'tuktuk' ? { x: driving.pos.x, z: driving.pos.z, heading: driving.heading } : null);
    sight.update(camera);
    traffic.share = trafficShare(minutes / 60);
    traffic.update(dt, driving ? driving.pos : player.pos, myR, others.concat(people, peds.crossers(), mine));
    peds.hour = minutes / 60;
    peds.vehicles = traffic.boxes(parked.filter((v) => !v.fallen && v.pos.y < STOREY).map((v) => ({ x: v.pos.x, z: v.pos.z, hx: Math.sin(v.heading), hz: Math.cos(v.heading), l: v.type.len / 2, w: v.type.width / 2 })).concat(emergency.boxes()));
    peds.update(dt, driving ? driving.pos : player.pos, myR, driving && driving.pos.y < STOREY ? { x: driving.pos.x, z: driving.pos.z, heading: driving.heading, speed: driving.speed } : null, streetDensity(minutes / 60), others.slice(0, trainCount).concat(mine.filter((c) => (c.y ?? 0) < STOREY)), camera, traffic);
    // the trains watch for the player and cars on the line
    const onLine: Circle[] = riding || rides.on || player.pos.y > STOREY ? [] : driving ? driving.circles() : [{ x: player.pos.x, z: player.pos.z, r: 0.45 }];
    traffic.circles(onLine);
    for (let i = trainCount; i < others.length; i++) if ((others[i].y ?? 0) < STOREY) onLine.push(others[i]);
    if (!paused) trainJob.update(dt, input);
    if (trainJob.train && input.wasPressed('KeyQ')) trains.horn(trainJob.train);
    const aboard = riding?.train.pose[riding.car], wasX = aboard?.x ?? 0, wasZ = aboard?.z ?? 0;
    trains.update(dt, onLine, camera.position);
    // he, and whoever looks at him, go along with the carriage in the same picture (they were placed before it moved)
    const now = riding?.train.pose[riding.car];
    if (aboard && now) {
      const dx = now.x - wasX, dz = now.z - wasZ;
      if (Math.hypot(dx, dz) < 8) for (const q of [camera.position, character.root.position, eyes.on ? eyes.pane : null]) if (q) { q.x += dx; q.z += dz; }
      camera.updateMatrixWorld();
    }
    // wheels over the joints in the rails: two and two
    for (const tr of trains.trains) if (!paused && tr.visible && tr.speed > 1.5) { const c = riding?.train === tr ? tr.pose[riding.car] : tr.pose.reduce((a, b) => (Math.hypot(a.x - player.pos.x, a.z - player.pos.z) < Math.hypot(b.x - player.pos.x, b.z - player.pos.z) ? a : b)), near = Math.max(0, 1 - Math.hypot(c.x - player.pos.x, c.z - player.pos.z) / 90); sound.joints(tr.s, tr.speed * dt, tr.speed, near * (trainJob.train === tr ? 0.7 : 1)); }
    // a train has just stopped: whoever waits on the platform gets on
    for (const tr of trains.trains) {
      const open = tr.state === 'dwell';
      if (open && !atPlatform.has(tr)) { const near = trains.doors(tr); if (near.some((d) => Math.hypot(d.x - player.pos.x, d.z - player.pos.z) < 160)) peds.boardTrain(near); atPlatform.add(tr); }
      else if (!open) atPlatform.delete(tr);
    }

    contact.begin();
    for (const a of traffic.agents) if (a.edge >= 0) contact.add(a.x, a.z, a.heading, VEHICLE_TYPES[a.type].width / 2, VEHICLE_TYPES[a.type].len / 2, 0.6, a.y);
    for (const tk of parked) contact.add(tk.pos.x, tk.pos.z, tk.heading, tk.type.width / 2, tk.type.len / 2, 0.6, tk.pos.y);
    for (const r of circuitRace.rivals) contact.add(r.v.pos.x, r.v.pos.z, r.v.heading, r.v.type.width / 2, r.v.type.len / 2, 0.6, 0);
    emergency.shade((x, z, h, w, l) => contact.add(x, z, h, w, l, 0.6, 0));
    for (const p of people) contact.add(p.x, p.z, 0, 0.3, 0.3, 0.45, p.y);
    if (!driving && !rides.on && !riding && !sailing && !player.swimming && player.pos.y < 0.5) contact.add(player.pos.x, player.pos.z, 0, 0.32, 0.32, 0.5 * (1 - player.pos.y * 2), footLift - 0.08 + Math.min(0, player.pos.y));
    else if (onDeck && free) contact.add(player.pos.x, player.pos.z, 0, 0.32, 0.32, 0.5, player.pos.y);
    contact.end();

    {
      const p = player.pos, roofed = camera.position.y < 0 || collision.pointBlocked(p.x, p.y + 3.5, p.z);
      weather.update(paused ? 0 : dt, camera.position, env.horizon, env.night, roofed, driving || riding || rides.on ? 2.6 : 0.5);
      sound.rain(paused || camera.position.y < 0 ? 0 : damp.uRain.value, roofed || !!driving);
      env.cloud = weather.cloud;
      beams.begin(THREE.MathUtils.smoothstep(env.night, 0.35, 0.8));
      for (const a of traffic.agents) if (a.edge >= 0 && Math.hypot(a.x - p.x, a.z - p.z) < 150 && VEHICLE_TYPES[a.type].name !== 'bicycle') beams.add(a.x, a.z, a.heading, VEHICLE_TYPES[a.type].len / 2 + 0.2, a.y, VEHICLE_TYPES[a.type].oneLamp);
      if (driving && driving.type.name !== 'bicycle' && !driving.fallen) beams.own(driving.group, driving.type.len / 2 + 0.2, driving.type.oneLamp);
      beams.end();
    }
    env.update(minutes, dayOfYear, player.pos, camera.position);
    buildings.setNight(env.night);
    buildings.setSun(env.sunDir);
    // stream building detail around you (more per frame when you're moving fast), cull far trees and lamps
    const focus = driving ? driving.pos : player.pos;
    buildings.update(focus.x, focus.z, (driving && Math.abs(driving.speed) > 15) || (fly && fly.groundSpeed > 15) || (boat && boat.speed > 15) ? 2 : 1);
    trees.update(focus.x, focus.z, windT += dt);
    grass.update(focus.x, focus.z, windT, player.pos.y > 12 ? 0 : (quality === 'high' ? 46 : PHONE ? 20 : 30) * [1, 0.8, 0.6][spare.level]);
    skyUniforms.uDrift.value.set(windT * 0.0011, windT * 0.0006);
    skyUniforms.uCover.value = 0.5 + 0.09 * Math.sin(dayOfYear * 2.3 + minutes / 170) + 0.25 * weather.cloud;
    cullByDistance(fine, focus.x, focus.z, 700 + Math.max(0, camera.position.y) * 5);
    cullByDistance(trees.far, focus.x, focus.z, 650, 180);
    cullByDistance(furniture.group, focus.x, focus.z, 1200, 200);
    cullByDistance(halts.group, focus.x, focus.z, 1200, 200);
    cullByDistance(limits.group, focus.x, focus.z, 900, 180);
    const shut = limits.update(dt, focus.x, focus.z);
    if (shut && !flying) wallet.toast(shut, 6);
    // building stand-ins this far out are lost in the haze
    cullByDistance(buildings.group, focus.x, focus.z, 4500);
    cullByDistance(lamps.group, focus.x, focus.z, 700);
    cullByDistance(lamps.wires, focus.x, focus.z, PHONE ? 90 : 170);
    lamps.update(dt, env.night, player.pos);
    flights.update(dt, player.pos, camera.position, env.night, fleet);
    if ((boardT -= dt) < 0) {
      // the screens in the terminals, for whoever is near enough to read them
      boardT = 1;
      const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.floor(minutes % 60 / 5) * 5).padStart(2, '0')}`;
      for (const big of [true, false]) if (Math.hypot(player.pos.x - (big ? 4504 : 4364), player.pos.z - (big ? -6388 : 3450)) < (big ? 420 : 120)) showFlights(big, flights.board(big), clock);
    }
    airports.update(focus.x, focus.z, camera.position, env.night, windT);
    setCabinLight(THREE.MathUtils.smoothstep(env.night, 0.3, 0.8));
    setVehicleNight(THREE.MathUtils.smoothstep(env.night, 0.3, 0.8));
    post.update(env.night, env.sunDir, env.glow);
    {
      const diving = player.swimming && free && player.depth > 0.35, c = camera.position;
      under.update(paused ? 0 : dt, t, c, player.water(c.x, c.z), diving, env, diving ? headV.set(player.pos.x + Math.sin(player.facing) * 0.5, player.pos.y + 0.1, player.pos.z + Math.cos(player.facing) * 0.5) : null, !!warm);
      water.mesh.visible = !under.active;
      bigWaves.update(c, under.active);
      seaLife.light(env.night);
      seaLife.update(paused ? 0 : dt, { cam: c, deep: openSea, level: (x, z) => SEA + water.level(x, z), me: player.swimming && free ? { x: player.pos.x, y: player.pos.y, z: player.pos.z, depth: player.depth } : null, warm: !!warm });
      if (under.active) post.submerge(waterKind(c.x, c.z) === 'lake' || waterKind(c.x, c.z) === 'river');
      if (diving && !dived) { dived = true; wallet.toast(touch.active ? 'Hold Dive to go deeper and Up to come back.' : 'Hold C to go deeper and Space to come back up.', 6); }
      if (diving && player.air < 0.25 && !gasping) { gasping = true; wallet.toast('You are running out of air. Go up!'); } else if (player.air > 0.5) gasping = false;
      $('air').classList.toggle('show', free && player.swimming && player.air < 0.995);
      const bar = $('air').querySelector('u')!;
      bar.style.transform = `scaleX(${player.air.toFixed(3)})`; bar.style.background = player.air < 0.25 ? '#e5533d' : '#04ecce';
    }
    if (driving && headlight.parent !== driving.group) {
      const front = driving.h.half + driving.h.r;
      headlight.position.set(0, driving.h.leans ? 0.95 : 0.85, front);
      headlight.target.position.set(0, 0, front + 14);
      driving.group.add(headlight, headlight.target);
    }
    if (!driving && headlight.parent !== scene) scene.add(headlight, headlight.target);
    // a soft beam: enough to see the road ahead without washing out whatever is next to you. What his
    // lamps throw on the road is one pool or two (beams): this one only fills in round it
    headlight.intensity = driving ? THREE.MathUtils.smoothstep(env.night, 0.3, 0.8) * (driving.h.half > 2 ? 7 : 4) : 0;
    landmarks.update(t, env.night, camera.position);
    towers.update(env.night);
    townHall.update(env.night);
    redMosque.update(env.night);
    museum.update(env.night);
    beyond?.update(env.night);
    theatre.update(env.night);
    fortStation.update(env.night);
    temples.update(env.night);
    statues.update(dt, player.pos.x, player.pos.z, env.night);
    independence.update(env.night);
    fort.update(env.night);
    fortOld.update(env.night);
    malls.update(env.night);
    hotel.update(env.night);
    kalyani.update(t, env.night);
    portCity.update(env.night);
    home.update(env.night, dt, player.pos);
    places.update(env.night);
    venueWalls.update(player.pos.x, player.pos.z, env.night);
    itc.update(env.night, camera.position.x, camera.position.z);
    water.follow(camera.position, harbour.boats.map((b) => ({ x: b.pos.x, z: b.pos.z, r: b.spec.half })));
    if (warm) water.slope.visible = bigWaves.mesh.visible = true; // drawn once behind the loading screen, so that the first sight of the sea doesn't stall
    water.uniforms.uTime.value = t;
    water.uniforms.uSunDir.value.copy(env.sunDir);
    water.uniforms.uSunColor.value.copy(env.sunColor);
    skyTint.copy(env.horizon).lerp(new THREE.Color(0.55, 0.7, 0.85), 0.4 * (1 - env.night));
    // with the sun going down the sky over the sea is red and dim, and so is what the sea gives back of it
    const dusk = (1 - THREE.MathUtils.smoothstep(env.sunDir.y, -0.02, 0.16)) * (1 - THREE.MathUtils.smoothstep(env.night, 0.55, 1));
    water.uniforms.uSkyColor.value.copy(skyTint).lerp(duskTint, dusk * 0.92);
    water.uniforms.uFogColor.value.copy(env.horizon).lerp(duskTint, dusk * 0.92);
    water.uniforms.uFogDensity.value = env.fog.density;

    const wet = boat || (player.swimming && free) ? player.pos : null;
    hud.water = !wet || isLand(mask, wet.x, wet.z) ? '' : wet.x > 2900 ? 'Kelani River' : wet.x > 100 && wet.z < -450 && wet.z > -3000 ? 'Colombo Harbour' : wet.x > 480 && wet.z > 200 && wet.z < 2200 ? 'Beira Lake' : 'Indian Ocean';
    hud.entered = () => { const p = player.pos; return entered.now({ x: p.x, y: p.y, z: p.z, inside: interiors.inside, foot: !driving && !rides.on && !riding && !fly && !boat && !player.swimming && !tumble.active, air: !!fly && p.y > 3, water: hud.water, over: !isLand(mask, p.x, p.z) }, visited); };
    hud.update(dt, player.pos.x, player.pos.z, minutes);
    {
      const p = player.pos, sea = !isLand(mask, p.x, p.z);
      // the sea floor isn't in the map data: it falls away from the shore at about the slope of Colombo's coast
      const deep = sea ? Math.max(0, seaBed.depth(p.x, p.z)) : 0;
      const bridge = sea && !wet && p.y < 3 && !fly; // roads over water
      // (the lakes and the sea lie a little below the streets)
      hud.height(boat || player.swimming || driving || rides.on || riding ? 0 : Math.max(0, p.y - (sea ? water.level(p.x, p.z) + SEA : 0)), sea ? 'water' : 'ground', bridge ? 0 : deep, player.swimming && free ? player.depth : 0, !!flying);
    }
    if ((worthT -= dt) <= 0) {
      worthT = 0.3;
      const w = estate.worth;
      if (story.done && !toldDone) { toldDone = true; coach.introduceWorth(); }
      hud.standing(rs(w.all), trouble.count, trouble.seen);
      if (estate.stamp !== estateSeen) { estateSeen = estate.stamp; bigmap.estate = minimap.estate = estate.places; }
    }
    taxi.short = coach.shortFare; taxi.hold = coach.holdFares;
    taxi.update(dt, {
      tuk: driving && driving.type.name === 'tuktuk' ? { x: driving.pos.x, z: driving.pos.z, heading: driving.heading, speed: driving.speed } : null,
      px: player.pos.x, pz: player.pos.z,
    });
    fareWay.update(dt, player.pos.x, player.pos.z, taxi.to ?? coach.far);
    busJob.update(dt, driving, player.pos.x, player.pos.z);
    if (!paused) rides.update(dt);
    garage.update(paused || bigmap.open ? 0 : dt, driving);
    stations.update(env.night, focus.x, focus.z);
    if (drove !== driving) { if (drove) { drove.driver = drove.braking = false; drove.slip = 0; } if (driving) driving.driver = true; drove = driving; }
    if (!paused) { smoke.update(dt, parked, camera.position); skids.update(driving); inSteps(dt, input, (h) => circuitRace.update(h)); }
    showrooms.update(paused ? 0 : dt, player.pos.x, player.pos.z, env.night);
    circuit.update(env.night, player.pos.x, player.pos.z);
    // buses go back to their stands once you've left them behind
    if ((standT += dt) > 5) {
      standT = 0;
      for (const s of stands) if (s.bus !== driving && !busJob.active && Math.hypot(player.pos.x - s.x, player.pos.z - s.z) > 200 && s.bus.pos.distanceTo(player.pos) > 200) {
        if (Math.hypot(s.bus.pos.x - s.x, s.bus.pos.z - s.z) > 20) s.bus.place(s.x, s.z, s.h);
        s.bus.renew(); // looked after at the depot
      }
    }
    if (!goal && bigmap.pin && !busJob.active && !trainJob.train && !onStory()) lead(bigmap.pin.x, bigmap.pin.z, MARKER);
    if (goal && !rides.on) {
      const d = Math.hypot(goal.x - player.pos.x, goal.z - player.pos.z);
      guide.update(player.pos.x, player.pos.z);
      if (!wallet.busy) wallet.panel(goal.label, `${km(d)} away · follow the yellow beam`);
      if (d < (goal.label === MARKER ? 18 : driving ? 16 : 6) && goal.label === MARKER) { setPin(null); wallet.toast('You have reached your marker.', 4); sound.ding(); }
      else if (d < (driving ? 16 : 6) || busJob.active || trainJob.train) arrived();
      else if ((goalT += dt) > 4) {
        goalT = 0;
        let off = Infinity;
        if (goalWay) for (let i = 0; i < goalWay.length; i += 2) off = Math.min(off, Math.hypot(goalWay[i] - player.pos.x, goalWay[i + 1] - player.pos.z));
        if (off > 70) goalWay = busJob.guide(player.pos.x, player.pos.z, goal.x, goal.z);
      }
    }
    if (!paused && !bigmap.open) {
      story.update(dt, t);
      more?.update(dt, t);
      if (started && card < 0) {
        const out = interiors.inside !== HOME_NAME && Math.hypot(player.pos.x - HOME.ox, player.pos.z - HOME.oz) > 16;
        life.update(dt, out);
        // Amma gets up, or goes to bed, only while nobody is looking
        if (out || interiors.up === undefined || (fadeT > 0.9 && !fadeGo)) interiors.rise(life.well && minutes > 6 * 60 && minutes < 21.5 * 60);
        homecoming.update(dt, life.wayPaid, onStory());
        suitcase.visible = homecoming.step === 'come' && homecoming.standing;
        // she moves about the house only while nobody is looking
        if (homecoming.here) { if (homecoming.step === 'table') graceAt = 'room'; else if (out || !graceAt) graceAt = minutes > 6 * 60 && minutes < 10 * 60 ? 'kitchen' : 'room'; interiors.grace(graceAt, homecoming.cup); }
        // Nilu drove her from the airport
        if (homecoming.step === 'come' && !tukCame && homeKerb && Math.hypot(player.pos.x - HOME.ox, player.pos.z - HOME.oz) > 90) {
          tukCame = true;
          const [x, z, h] = homeKerb, near = (v: Vehicle) => Math.hypot(v.pos.x - x, v.pos.z - z);
          if (!parked.some((v) => near(v) < 5)) parked.filter((v) => v.type.name === 'tuktuk' && v !== driving && !v.manned && !v.mine && !v.fallen && !v.dead && v.pos.distanceTo(player.pos) > 60).sort((a, b) => near(a) - near(b))[0]?.place(x, z, h);
        }
        if (greet) { greet = false; greeting(); }
        if (!picked && fadeT <= 0) { picked = true; if (!story.resume()) more?.resume(); }
        if ((keepT += dt) > 5) { keepT = 0; keep(); }
        if (onStory()) trouble.drop();
        health.spare = onStory();
        if (fadeT <= 0) health.update(dt);
        emergency.update(dt, onStory());
        if (!serves()) wail = false;
        traffic.wailer = wail ? { x: driving!.pos.x, z: driving!.pos.z, heading: driving!.heading } : null;
        if (wail && (wailT -= dt) <= 0) { wailT = 1.1; sound.siren(0.7, driving!.type.name === 'ambulance'); }
        if (interiors.inside !== wasIn) { wasIn = interiors.inside; const w = wasIn && WELCOME[wasIn]; if (w && t - (greeted.get(wasIn!) ?? -1e9) > 90) { greeted.set(wasIn!, t); wallet.toast(w, 5); } }
        if (!talk.open) admirers.update(dt, free && !interiors.inside && !menu.open && !phone.open && !coach.early && !onStory() && !homecoming.on && !homecoming.here && !trouble.count && player.pos.y < 1 && !player.swimming && !onHolyGround(player.pos.x, player.pos.z), body.fit, player.pos.x, player.pos.z);
        if (flying) trouble.follow(flying.pos.x, flying.pos.z);
        trouble.update(dt, player.pos.x, player.pos.z, !!(flying || sailing || riding || rides.on) || fadeT > 0 || talk.open, () => !interiors.inside && peds.about(player.pos.x, player.pos.z, 30) > 2);
        aid.update(dt, (k) => input.wasPressed(k), player.pos.x, player.pos.z, driving ? Math.abs(driving.speed) : null, player.vel.length() < 0.5, menu.open || talk.open || phone.open || !!interiors.inLift, onStory() || fadeT > 0 || blackout > 0 || !!(flying || sailing || riding || rides.on || interiors.inside));
        if (aid.kneeling && aid.who) { const w = aid.who, h = Math.atan2(w.x - player.pos.x, w.z - player.pos.z); player.facing += Math.atan2(Math.sin(h - player.facing), Math.cos(h - player.facing)) * Math.min(1, dt * 6); }
      }
      if (started && card < 0 && !forget) {
        const near = (p: THREE.Vector3) => (v: Vehicle, w: Vehicle) => v.pos.distanceTo(p) - w.pos.distanceTo(p);
        const tuk = coach.early && !driving ? parked.filter((v) => v.type.name === 'tuktuk' && !v.manned && !v.fallen && !v.dead).sort(near(player.pos))[0] : null;
        const said = coach.update({
          dt, touch: touch.active, x: player.pos.x, y: player.pos.y, z: player.pos.z, episode: onStory(), home: interiors.inside === HOME_NAME,
          quiet: !phone.open && !talk.open && !menu.open && blackout <= 0 && fadeT <= 0 && !$('card').classList.contains('show') && !waits('tip') && !$('help').classList.contains('show'),
          earned: life.earned, paid: life.paid, unread: phone.waiting('grace'), phoneOpen: phone.open, amma: HOME_AMMA, door: { x: HOME_DOOR.x, y: HOME_FLOOR, z: HOME_DOOR.z }, tuk: tuk ? tuk.pos : null,
          driving: driving ? driving.type.name : '', speed: driving ? Math.abs(driving.speed) : 0, fuel: driving && driving.care.tank ? driving.fuel : 1, condition: driving ? driving.health : 1, hp: health.hp, wanted: trouble.count > 0,
          swimming: player.swimming && free, flying: flying ? flying.kind : '', sailing: !!sailing, fare: taxi.stage,
        });
        if (said && !wallet.busy) wallet.panel(...said);
      } else coach.group.visible = false;
      // the gang only calls once he has lived a little: ten minutes, and some money earned
      if (started && !story.done && story.step === 'off' && !homecoming.on && ringT > 0 && life.ready && !driving && !rides.on && !wallet.busy && !phone.open && !talk.open && !menu.open && !tumble.active && (ringT -= dt) <= 0) story.ring();
      // (the next episode gives him a few minutes to himself first)
      if (started && more && story.done && !more.done && !onStory() && !homecoming.on && moreT > 0 && !driving && !rides.on && !wallet.busy && !phone.open && !talk.open && !menu.open && !tumble.active && !interiors.inside && (moreT -= dt) <= 0) more.ring();
      if (Math.floor(t / 9) !== Math.floor((t - dt) / 9)) phone.grow();
    }
    wallet.update(dt);
    emergency.lamps(camera, env.night, wail && driving ? [{ name: driving.type.name, x: driving.pos.x, y: driving.pos.y, z: driving.pos.z, heading: driving.heading }] : []);
    bars.draw(bigmap.open || phone.app === 'camera' ? [] : peds.ailing(player.pos.x, player.pos.z, 32).slice(0, 6).flatMap((p) => {
      if (headV.set(p.x, p.fall > 0.5 ? 0.8 : 2.1, p.z).applyMatrix4(camera.matrixWorldInverse).z > -0.6) return [];
      headV.applyMatrix4(camera.projectionMatrix);
      return Math.abs(headV.x) < 1 && Math.abs(headV.y) < 1 ? [{ x: headV.x / 2 + 0.5, y: 0.5 - headV.y / 2, hp: p.hp }] : [];
    }));
    minimap.route = bigmap.route = busJob.route?.path ?? (taxi.to ? fareWay.path : goalWay ?? (coach.far ? fareWay.path : null));
    bigmap.goal = busJob.active ? busJob.beacon : taxi.to ?? goal;
    if (bigmap.open) bigmap.follow(...whereabouts());
    // the boat he left: always shown to a swimmer, and from the shore when it isn't far
    const moored = !boat && harbour.last && (player.swimming || Math.hypot(harbour.last.pos.x - player.pos.x, harbour.last.pos.z - player.pos.z) < 600) ? harbour.last : null;
    const next = busJob.active ? [{ x: busJob.beacon.x, z: busJob.beacon.z, color: '#35c2ff' }] : goal && goal.label !== MARKER ? [{ x: goal.x, z: goal.z, color: '#ffc928' }] : [];
    minimap.markers = boat ? harbour.mine.filter((b) => b !== boat).map((b) => ({ x: b.pos.x, z: b.pos.z, color: '#04ecce' })) : taxi.markers().concat(coach.marker, moored ? [{ x: moored.pos.x, z: moored.pos.z, color: '#04ecce' }] : []);
    if (rides.called) next.push({ x: rides.called.x, z: rides.called.z, color: '#ffc928' });
    // whoever is on the way with a siren
    for (const u of emergency.marks()) if (Math.hypot(u.x - player.pos.x, u.z - player.pos.z) < 400) next.push({ x: u.x, z: u.z, color: u.kind === 'police' ? '#3b6cff' : '#1fb866' });
    for (const c of angry) next.push({ x: c.v.pos.x, z: c.v.pos.z, color: '#e5533d' });
    if (aid.who && aid.state === 'go') next.push({ x: aid.who.x, z: aid.who.z, color: '#ff6fae' });
    minimap.markers = minimap.markers.concat(next);
    for (const q of circuitRace.dots) minimap.markers.push({ ...q, color: '#ff6b57' });
    // people with a new story, once they are near enough to be on the map
    for (const [x, z, by] of [[(gf?.x ?? 0) - 5, (gf?.z ?? 0) - 11, 'manoj'], [2286, 2126, 'mayor']] as const) if (!fly && Math.hypot(x - player.pos.x, z - player.pos.z) < 130 && STORIES.some((s) => s.by === by && !book.heard.has(s.id))) minimap.markers.push({ x, z, color: '#ff6fae' });
    minimap.draw(player.pos.x, player.pos.z, follow.yaw, fly ? fly.heading : boat ? boat.heading : driving ? driving.heading : rides.on ? rides.on.heading : ridePose ? ridePose.h : player.facing);

    if (warm > 0 && --warm === 0) for (const o of warmMeshes) o.frustumCulled = true;
    mirrors.draw(renderer, scene, camera, eyes.on && driving && !follow.turned ? tempE.set(driving.pos.x - Math.sin(driving.heading) * driving.type.len * 0.5, driving.pos.y + 1.35, driving.pos.z - Math.cos(driving.heading) * driving.type.len * 0.5) : null, driving?.heading ?? 0, character.root);
    post.render();
    if (!drawn) {
      drawn = true;
      setLoading(touch.active ? 'Tap to play' : 'Press any key to start', 1);
      loading.classList.add('ready');
      // then the insides of the buildings elsewhere, the aircraft, the shaders of the rest of the city and the finer vehicles
      const later = () => {
        if (!painting.next().done) return void setTimeout(later, 30);
        // one small piece at a time, with room between them for the game
        if (hangar.length) rollOut(0);
        else if (!interiors.more()) return void post.warmUp(scene, 30000).then(() => { interiors.warmUp(); return loadDetailedVehicles(`${import.meta.env.BASE_URL}models/`); });
        setTimeout(later, started && !paused ? 160 : 30);
      };
      setTimeout(later, 100);
    }
    if (shootNow) {
      shootNow = false;
      // copied at once, before the browser clears the picture
      const W = 420, w = canvas.width, h = canvas.height, pic = document.createElement('canvas'), k = Math.min(1, (h * 1.5) / w);
      pic.width = W; pic.height = Math.round((W * h) / (w * k));
      pic.getContext('2d')!.drawImage(canvas, (w * (1 - k)) / 2, 0, w * k, h, 0, 0, W, pic.height);
      phone.addPhoto(pic.toDataURL('image/jpeg', 0.72), $('loc-area').textContent || 'Colombo');
    }
    input.endFrame();
    punchQueued = false;

    fpsN++; fpsT += real;
    if (fpsT > 0.5) { $('fps').textContent = `${Math.round(fpsN / fpsT)} fps`; 
      // far-off detail goes first, and only then the sharpness
      if (!document.hidden && !paused && spare.feel(fpsN / fpsT, fpsT)) { crowdDetail(); applyQuality(quality, renderer, post, env.sun, spare.level); post.render(); }
      else if (spare.level === 2 || fpsN / fpsT > 36 || document.hidden) { if (easeDevice(quality, fpsN / fpsT, fpsT)) { applyQuality(quality, renderer, post, env.sun, spare.level); post.render(); } } // (another size empties the canvas: without a picture at once it would flash)
      fpsN = 0; fpsT = 0; }
  });

  // debug hook for testing in the console
  (window as unknown as Record<string, unknown>).seeColombo = { bigWaves, seaLife, entered, visited, more, estate, deliver, shownCar, venues, spots, body, workout, admirers, moves, seaBed, circuitRace, circuit, showrooms, skids, aid, angry, weather, health, emergency, services, bigmap, minimap, settings, tilt, eyes, grass, growth, halts, limits, rides, jumpOut, jumpTrain, mended, tarmac, sight, trouble, keep, life, homecoming, phone, story, garage, stations, smoke, talk, talkTo, book, showStories, wallet, menu, places, fishing, busJob, trainJob, stands, showJobs, LINES, water, harbour, takeHelm, leaveBoat, get sailing() { return sailing; }, sound, flyMask: mask, interiors, fleet, airfield, tumble, takeOff, throwOff, leaveAircraft, get flying() { return flying; }, VT: VEHICLE_TYPES, player, follow, input, travel, traffic, peds, trains, furniture, taxi, boardTrain, leaveTrain, get riding() { return riding; }, parked, collision, mask, character, getIn, getOut, takeFromTraffic, get driving() { return driving; }, city, renderer, scene, camera, post, lamps, env, airports, flights, statues, getQuality: () => quality, setTime: (h: number) => (minutes = h * 60) };
}

countVisit();
main().catch((e) => {
  console.error(e);
  $('loading').classList.add('failed');
  setLoading(e instanceof NoGraphics || /WebGL context/.test(String(e))
    ? 'Your browser has switched its graphics off, which can happen after a graphics fault. Close every window of the browser and open the game again. If that does not help, restart the device. Your progress is saved.'
    : `Something went wrong: ${e instanceof Error ? e.message : e}. Tap or press a key to try again.`);
  for (const k of ['click', 'keydown']) window.addEventListener(k, () => location.reload());
});
