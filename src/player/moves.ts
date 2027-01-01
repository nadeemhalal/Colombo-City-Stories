// Everything Midan does that is not in the animation library, as poses worked out from where his hips, hands and
// feet should be: swimming, climbing, crouching, kicks and dancing. In his own space: x left, y up, z ahead.

export type V3 = [number, number, number];
export interface Limb { at: V3; /** which way the elbow or knee points */ pole: V3; /** hands: counted from the shoulder */ from?: 'shoulder'; /** hands: where the fingers point */ point?: V3; /** feet: toes down (+) or up, and turned out */ toe?: number; out?: number }
export interface Pose {
  hip: V3;
  /** hips: leaning forward, turned left, tipped to the side, and rolled about the length of the body */
  turn: [number, number, number, number];
  /** the back on top of that, spread over the spine: forward, turned, sideways */
  back: V3;
  /** the head, whatever the body does: down, turned, tipped */
  head: V3;
  handL: Limb; handR: Limb; footL: Limb; footR: Limb;
  fists?: boolean;
  /** how fast he goes into it, per second */
  rate?: number;
  /** poses with the same name follow on from each other; between two others there is a short change-over */
  key?: string;
}
export type Strike = 'jab' | 'cross' | 'uppercut' | 'kick' | 'round' | 'jumpkick';
/** how long each takes, when it lands, how far it reaches, and whether it puts somebody down by itself */
export const STRIKES: Record<Strike, { time: number; lands: number; reach: number; heavy: boolean; force: number }> = {
  jab: { time: 0.36, lands: 0.15, reach: 0.85, heavy: false, force: 3 },
  cross: { time: 0.42, lands: 0.18, reach: 0.9, heavy: false, force: 3 },
  uppercut: { time: 0.5, lands: 0.22, reach: 0.75, heavy: false, force: 3.4 },
  kick: { time: 0.58, lands: 0.25, reach: 1.05, heavy: false, force: 3.6 },
  round: { time: 0.7, lands: 0.33, reach: 1.1, heavy: true, force: 4 },
  jumpkick: { time: 0.75, lands: 0.28, reach: 1.25, heavy: true, force: 5 },
};
/** what comes next when the player keeps hitting */
const COMBO: Strike[] = ['jab', 'cross', 'kick', 'jab', 'uppercut', 'round', 'cross', 'jumpkick'];
export const DANCES = ['Baila', 'Street', 'Kandyan', 'Floss', 'Papare'];

const { sin, cos, PI, max, min, abs, floor } = Math;
const clamp = (x: number) => max(0, min(1, x)), sm = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix3 = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** through a list of [time, place], easing in and out of each */
const path = (k: number, keys: [number, V3][]): V3 => {
  if (k <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) return mix3(keys[i - 1][1], keys[i][1], sm((k - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])));
  return keys[keys.length - 1][1];
};
const ANKLE = 0.085;
const stand = (x: number, z: number, out = 0.2): Limb => ({ at: [x, ANKLE, z], pole: [x > 0 ? 0.2 : -0.2, 0, 1], toe: 0, out: x > 0 ? out : -out });
const guard = (side: 1 | -1, y = 1.4): Limb => ({ at: [0.15 * side, y, side > 0 ? 0.36 : 0.26], pole: [0.5 * side, -1, -0.1], point: [-0.1 * side, 0.9, 0.35] });

/** front crawl: v is how hard he swims, t counts strokes (one of each arm per turn) */
function crawl(t: number, v: number): Pose {
  const a = t * PI * 2, roll = 0.5 * sin(a), breathe = sm((sin(a - 0.5) - 0.35) / 0.5) * (floor(t) % 2 === 0 ? 1 : 0);
  const arm = (side: 1 | -1): Limb => {
    // each arm: reach, catch, pull under the body, out by the hip, and over the water with the elbow high
    const k = (((t + (side > 0 ? 0 : 0.5)) % 1) + 1) % 1;
    const at = path(k, [[0, [0.02, 0.04, 0.5]], [0.14, [0.02, -0.06, 0.5]], [0.34, [0.02, -0.4, 0.2]], [0.52, [-0.02, -0.24, -0.32]], [0.6, [0.1, 0.02, -0.42]], [0.78, [0.24, 0.24, 0.02]], [0.92, [0.08, 0.14, 0.42]], [1, [0.02, 0.04, 0.5]]]);
    const over = sm((k - 0.52) / 0.1) * (1 - sm((k - 0.9) / 0.1));
    return { from: 'shoulder', at: [at[0] * side, at[1], at[2]], pole: [side * mix(0.8, 0.7, over), mix(0.35, 1.3, over), 0], point: over > 0.5 ? [0, -0.5, 1] : [0, k < 0.2 ? -0.15 : -1, k < 0.2 ? 1 : 0.15] };
  };
  const leg = (side: 1 | -1): Limb => {
    // six kicks to a stroke, from the hip, toes pointed
    const s = sin(a * 3 + (side > 0 ? 0 : PI)), r = 0.05 + 0.07 * v;
    return { at: [0.085 * side, -0.07 + r * s, -1.13], pole: [0.1 * side, -1, 0.1], toe: 2.75 + 0.25 * s, out: 0 };
  };
  return {
    hip: [0, -0.05, -0.3], turn: [1.47, 0, 0, roll], back: [-0.06, roll * 0.25, 0], head: [1.02, -1.05 * breathe, 0],
    handL: arm(1), handR: arm(-1), footL: leg(1), footR: leg(-1), rate: 5,
  };
}
/** upright, keeping his head above the water */
function tread(t: number): Pose {
  const a = t * PI * 2;
  const hand = (side: 1 | -1): Limb => ({ at: [side * (0.42 + 0.14 * sin(a)), -0.14 + 0.03 * cos(a * 2), 0.26 + 0.06 * cos(a)], pole: [side, -0.8, -0.4], point: [side * 0.5 * cos(a), -0.1, 1] });
  // the legs turn like an eggbeater, one after the other
  const foot = (side: 1 | -1): Limb => { const b = a + (side > 0 ? 0 : PI); return { at: [side * (0.2 + 0.1 * cos(b)), -1.1 + 0.1 * sin(b), 0.02 + 0.16 * sin(b)], pole: [0.55 * side, 0.15, 1], toe: 0.7, out: 0.4 * side }; };
  return { hip: [0, -0.4 + 0.02 * sin(a), 0], turn: [0.16, 0, 0, 0], back: [0.04, 0, 0], head: [-0.02, 0, 0], handL: hand(1), handR: hand(-1), footL: foot(1), footR: foot(-1), rate: 4 };
}
/** somewhere between two poses */
function between(a: Pose, b: Pose, k: number): Pose {
  const limb = (p: Limb, q: Limb): Limb => ({ from: p.from, at: mix3(p.at, q.at, k), pole: mix3(p.pole, q.pole, k), point: p.point && q.point ? mix3(p.point, q.point, k) : p.point, toe: mix(p.toe ?? 0, q.toe ?? 0, k), out: mix(p.out ?? 0, q.out ?? 0, k) });
  return {
    hip: mix3(a.hip, b.hip, k), turn: a.turn.map((v, i) => mix(v, b.turn[i], k)) as Pose['turn'], back: mix3(a.back, b.back, k), head: mix3(a.head, b.head, k),
    handL: limb(a.handL, b.handL), handR: limb(a.handR, b.handR), footL: limb(a.footL, b.footL), footR: limb(a.footR, b.footR), rate: a.rate,
  };
}
/** under water, going somewhere: stretched out flat, long kicks from the hip with the toes pointed, and now and then a
 *  wide pull of both arms that ends along his sides before they go forward again */
function dive(t: number): Pose {
  const k = ((t % 1) + 1) % 1, a = t * PI * 2, wave = 0.05 * sin(a * 3);
  const arm = (side: 1 | -1): Limb => {
    // ahead, out to the sides, back to the hips, a glide, and up again close under the chest
    const at = path(k, [[0, [-0.1, 0.06, 0.52]], [0.12, [-0.08, 0.05, 0.53]], [0.28, [0.38, 0.0, 0.3]], [0.42, [0.34, -0.06, -0.2]], [0.5, [0.1, -0.06, -0.48]], [0.7, [0.08, -0.05, -0.5]], [0.84, [0.0, -0.24, 0.05]], [1, [-0.1, 0.06, 0.52]]]);
    const back = sm((k - 0.34) / 0.12) * (1 - sm((k - 0.74) / 0.1));
    return { from: 'shoulder', at: [at[0] * side, at[1], at[2]], pole: [side, mix(0.1, 0.35, back), mix(-0.2, 0.1, back)], point: [k > 0.14 && k < 0.3 ? side * 0.7 : 0, -0.1, mix(1, -1, back)] };
  };
  const leg = (side: 1 | -1): Limb => { const s = sin(a * 3 + (side > 0 ? 0 : PI)); return { at: [0.09 * side, -0.07 + 0.15 * s, -1.12 + 0.03 * abs(s)], pole: [0.1 * side, -1, 0.15], toe: 2.75 + 0.25 * s, out: 0 }; };
  return { hip: [0, -0.06 + wave * 0.3, -0.3], turn: [1.5 + wave * 0.5, 0, 0, 0.06 * sin(a)], back: [-0.08 - wave, 0, 0], head: [0.95, 0, 0], handL: arm(1), handR: arm(-1), footL: leg(1), footR: leg(-1), rate: 6 };
}
/** under water, staying where he is: hanging at a slant, the arms loose and sculling, a slow kick */
function hover(t: number): Pose {
  const a = t * PI * 2, lean = 0.5;
  const hand = (side: 1 | -1): Limb => ({ from: 'shoulder', at: [side * (0.34 + 0.07 * sin(a)), -0.3 + 0.04 * cos(a), 0.16 + 0.07 * cos(a)], pole: [side * 0.7, -0.3, -1], point: [side * 0.45 * cos(a), -0.35, 1] });
  const leg = (side: 1 | -1): Limb => { const s = sin(a + (side > 0 ? 0 : PI)); return { at: [0.11 * side, -0.24 - 0.8 * cos(lean) + 0.04 * abs(s), -0.06 - 0.8 * sin(lean) + 0.17 * s], pole: [0.2 * side, 0.1, 1], toe: 1.5, out: 0.1 * side }; };
  return { hip: [0, -0.24 + 0.02 * sin(a), -0.06], turn: [lean, 0, 0, 0], back: [-0.05, 0, 0], head: [0.12, 0, 0], handL: hand(1), handR: hand(-1), footL: leg(1), footR: leg(-1), rate: 5 };
}
/** v: how hard he swims, 0 to 1 */
const submerged = (t: number, v: number): Pose => { const k = sm((v - 0.05) / 0.3); return k <= 0 ? hover(t) : k >= 1 ? dive(t) : between(hover(t), dive(t), k); };

/** up onto something: a dip (or a jump for the edge), both hands on it, a push until the arms are straight, one foot on
 *  top and then the other. lift, ahead: where its edge is from his feet; rise: how high it was from the ground */
function vault(k: number, lift: number, ahead: number, rise: number): Pose {
  const s = (a: number, b: number) => sm((k - a) / (b - a)), high = rise > 1.95;
  // dip before the jump; lean over the hands; crouched on top; up
  const dip = high ? s(0, 0.07) * (1 - s(0.08, 0.18)) : 0, lean = s(0.3, 0.56) * (1 - s(0.74, 1)), low = s(0.52, 0.7) * (1 - s(0.76, 1)), off = s(0.74, 0.92), hang = high ? s(0.1, 0.22) : 0;
  const hand = (side: 1 | -1): Limb => ({ at: mix3([0.25 * side, mix(0.95, min(lift, 1.98) + 0.03, s(0, 0.2)), mix(0.15, ahead + 0.08, s(0, 0.2))], [0.3 * side, 0.9, 0.06], off), pole: [0.8 * side, mix(-0.5, 0.35, lean), -1], point: [0, mix(0.3 * (1 - lean), -1, off), mix(1, 0.15, off)] });
  // until a foot is up on it the legs hang, a little bent, the toes against the side
  const loose = s(high ? 0.1 : 0.26, high ? 0.22 : 0.42), top = lift + ANKLE;
  const foot = (side: 1 | -1, a: number, b: number): Limb => {
    const up = s(a, b), rest: V3 = [0.13 * side, mix(ANKLE, side > 0 ? 0.16 : 0.1, loose), mix(0.02, side > 0 ? -0.02 : -0.12, loose)], on: V3 = [0.13 * side, top, ahead + (side > 0 ? 0.43 : 0.33)];
    const at = mix3(rest, on, up);
    // the knee comes up high enough for the foot to clear the edge
    at[1] += 0.2 * sin(PI * up); at[2] -= 0.12 * sin(PI * up);
    return { at, pole: [0.3 * side, 0.35, 1], toe: 0.75 * loose * (1 - up) + 0.3 * sin(PI * up), out: 0.15 * side };
  };
  return {
    hip: [0, 0.97 - 0.2 * dip - 0.3 * low, -0.04 - 0.08 * lean - 0.04 * low], turn: [0.12 * dip + 0.6 * lean + 0.12 * low, 0, 0, 0], back: [0.22 * lean + 0.12 * low, 0, 0], head: [-0.35 * hang * (1 - lean) + 0.15 * lean * (1 - off), 0, 0],
    handL: hand(1), handR: hand(-1), footL: foot(1, 0.52, 0.68), footR: foot(-1, 0.7, 0.88), rate: 18,
  };
}

/** low, on bent knees; c: his step (0..1), v: how much he is moving */
function crouch(c: number, v: number): Pose {
  const foot = (side: 1 | -1): Limb => {
    const a = (c + (side > 0 ? 0 : 0.5)) * PI * 2;
    return { at: [0.13 * side, ANKLE + 0.13 * v * max(0, sin(a)), mix(side > 0 ? 0.2 : -0.24, 0.03 - 0.27 * cos(a) * -1, v)], pole: [0.45 * side, 0.2, 1], toe: side < 0 ? mix(0.55, 0.25 * max(0, -cos(a)), v) : 0.2 * v * max(0, -cos(a)), out: 0.2 * side };
  };
  const swing = 0.1 * v * cos(c * PI * 2);
  const hand = (side: 1 | -1): Limb => ({ at: [0.24 * side, 0.68, 0.36 + swing * side], pole: [side * 0.8, -0.7, -0.6], point: [-0.2 * side, -0.35, 1] });
  return { hip: [0, 0.56 + 0.02 * v * sin(c * PI * 4), -0.14], turn: [0.5, 0, 0, 0], back: [0.28, 0.12 * v * cos(c * PI * 2), 0], head: [0.05, 0, 0], handL: hand(1), handR: hand(-1), footL: foot(1), footR: foot(-1), rate: 11 };
}

/** a kick or an uppercut; k 0..1 */
function strike(s: Strike, k: number): Pose {
  const hit = STRIKES[s].lands / STRIKES[s].time;
  // 1 at the moment it lands
  const e = k < hit ? sm(k / hit) : 1 - sm((k - hit - 0.08) / (0.92 - hit));
  const P: Pose = { hip: [0, 0.92, 0], turn: [0, 0, 0, 0], back: [0.05, 0, 0], head: [0, 0, 0], handL: guard(1), handR: guard(-1), footL: stand(0.13, 0.14), footR: stand(-0.13, -0.18), fists: true, rate: 24 };
  if (s === 'uppercut') {
    const dip = sm(k / (hit * 0.6)) * (1 - sm((k - hit * 0.6) / (hit * 0.4)));
    P.hip = [0.02, 0.9 - 0.13 * dip + 0.02 * e, 0.06 * e];
    P.turn = [0.1 + 0.25 * dip - 0.12 * e, -0.35 * dip + 0.6 * e, 0, 0]; P.back = [0.1 * dip - 0.1 * e, -0.2 * dip + 0.25 * e, 0];
    P.handR = { at: path(k, [[0, [-0.2, 1.3, 0.24]], [hit * 0.6, [-0.24, 0.92, 0.14]], [hit, [0.02, 1.62, 0.44]], [hit + 0.16, [0.03, 1.66, 0.4]], [1, [-0.16, 1.38, 0.26]]]), pole: [-0.5, -1, -0.3], point: [0.1, 1, -0.1] };
    P.footR = { ...stand(-0.14, -0.2), toe: 0.45 * e };
  } else if (s === 'kick') {
    // the knee comes up first, then the foot shoots out at chest height
    P.hip = [0.04 * e, 0.93, 0.08 * e]; P.turn = [-0.3 * e, 0.25 * e, 0.05 * e, 0]; P.back = [0.18 * e, 0, 0];
    P.footR = { at: path(k, [[0, [-0.13, ANKLE, -0.18]], [hit * 0.6, [-0.1, 0.62, 0.12]], [hit, [-0.03, 1.12, 0.86]], [hit + 0.1, [-0.03, 1.1, 0.84]], [hit + 0.3, [-0.1, 0.58, 0.2]], [1, [-0.13, ANKLE, -0.1]]]), pole: [-0.1, 1, 0.5], toe: mix(0.1, -1.0, e) };
    P.handL = { at: [0.24, 1.32 + 0.05 * e, 0.3], pole: [1, -0.8, -0.2], point: [-0.1, 0.9, 0.3] }; P.handR = { at: [-0.32 - 0.1 * e, 1.2 - 0.2 * e, 0.12 - 0.2 * e], pole: [-1, -0.3, -0.5] };
  } else if (s === 'round') {
    // swung round from the side, hips over, the body leaning away
    const w = sm(k / hit), back = sm((k - hit - 0.1) / (0.85 - hit)), y = w * (1 - back);
    P.hip = [0.07 * y, 0.93, 0.03]; P.turn = [-0.08 * y, 1.15 * y, 0.62 * y, 0]; P.back = [0.05, -0.35 * y, 0.12 * y]; P.head = [0, 0.1 * y, 0.12 * y];
    P.footR = { at: path(k, [[0, [-0.13, ANKLE, -0.18]], [hit * 0.55, [-0.62, 0.78, 0.02]], [hit, [-0.08, 1.36, 0.82]], [hit + 0.12, [0.2, 1.3, 0.72]], [hit + 0.32, [-0.12, 0.62, 0.3]], [1, [-0.13, ANKLE, -0.12]]]), pole: [-0.8, 0.75, 0.35], toe: 0.9 * y };
    P.footL = { ...stand(0.1, 0.05), out: 0.2 + 1.3 * y };
    P.handL = { at: [0.2, 1.36, 0.3 - 0.1 * y], pole: [1, -0.8, 0] }; P.handR = { at: [mix(-0.16, -0.5, y), mix(1.4, 1.0, y), mix(0.26, -0.2, y)], pole: [-1, -0.2, -0.6] };
  } else {
    // off the ground: one leg tucked under him, the other out straight
    const o = sm(k / hit) * (1 - sm((k - 0.72) / 0.28)), tuck = sm(k / 0.2) * (1 - sm((k - 0.7) / 0.3));
    P.hip = [0, 0.96, 0]; P.turn = [mix(0.15, -0.42, o), 0.4 * o, 0, 0]; P.back = [0.3 * o, 0, 0]; P.head = [0.05, 0, 0];
    P.footR = { at: mix3([-0.12, 0.3, -0.1], [-0.02, 1.0, 0.92], o), pole: [-0.15, 1, 0.5], toe: mix(0.4, -1.05, o) };
    P.footL = { at: mix3([0.12, 0.12, 0], [0.12, 0.5, 0.02], tuck), pole: [0.4, 0.5, 1], toe: 0.8 };
    P.handL = { at: [0.3, 1.36, 0.28 - 0.1 * o], pole: [1, -0.5, -0.2] }; P.handR = { at: [-0.42, 1.24, -0.12], pole: [-1, 0, -0.8] };
  }
  return P;
}

/** b counts beats */
function dance(style: number, b: number): Pose {
  const s = sin(b * PI), c = cos(b * PI), d = abs(s), side = floor(b) % 2 ? -1 : 1;
  const P: Pose = { hip: [0, 0.9, 0], turn: [0, 0, 0, 0], back: [0, 0, 0], head: [0, 0, 0], handL: guard(1), handR: guard(-1), footL: stand(0.14, 0), footR: stand(-0.14, 0), rate: 7 };
  if (style === 0) {
    // baila: the hips lead, small steps, hands turning at the shoulders
    P.hip = [0.09 * s, 0.87 + 0.02 * c * c, 0]; P.turn = [0.05, 0.22 * s, -0.16 * s, 0]; P.back = [0, -0.25 * s, 0.2 * s]; P.head = [0.02, 0.15 * s, 0.1 * s];
    P.footL = { ...stand(0.16, 0.05 * c), at: [0.16, ANKLE + 0.07 * max(0, -s), 0.08 * c], toe: 0.4 * max(0, -s) }; P.footR = { ...stand(-0.16, 0), at: [-0.16, ANKLE + 0.07 * max(0, s), -0.08 * c], toe: 0.4 * max(0, s) };
    const w = b * PI * 2;
    P.handL = { at: [0.4 + 0.05 * cos(w), 1.4 + 0.12 * s, 0.24 + 0.06 * sin(w)], pole: [1, -1, -0.2], point: [0.5 * cos(w), 1, 0.3 * sin(w)] }; P.handR = { at: [-0.4 - 0.05 * cos(w), 1.4 - 0.12 * s, 0.24 + 0.06 * sin(w)], pole: [-1, -1, -0.2], point: [-0.5 * cos(w), 1, 0.3 * sin(w)] };
  } else if (style === 1) {
    // bouncing step-touch, arms pumping across
    const step = sin(b * PI / 2), q = sin(b * PI * 2);
    P.hip = [0.16 * step, 0.84 - 0.05 * d, 0]; P.turn = [0.12, 0.3 * step, 0, 0]; P.back = [0.12 + 0.12 * d, -0.4 * step, 0]; P.head = [0.1 * d, 0.2 * step, 0];
    P.footL = { ...stand(0.24, 0), at: [0.24 - 0.13 * max(0, -step), ANKLE + 0.05 * max(0, -step) * d, 0] }; P.footR = { ...stand(-0.24, 0), at: [-0.24 + 0.13 * max(0, step), ANKLE + 0.05 * max(0, step) * d, 0] };
    P.handL = { at: [0.2 - 0.14 * step, 1.12 + 0.16 * q, 0.36], pole: [1, -0.4, -0.3], point: [-0.6, 0.5, 0.6] }; P.handR = { at: [-0.2 - 0.14 * step, 1.12 - 0.16 * q, 0.36], pole: [-1, -0.4, -0.3], point: [0.6, 0.5, 0.6] };
    P.fists = true;
  } else if (style === 2) {
    // low and wide with the arms held out, one foot stamping after the other
    const up = max(0, sin((b % 1) * PI)), L = side > 0 ? up : 0, R = side < 0 ? up : 0;
    P.hip = [-0.05 * side * up, 0.72 + 0.05 * up, 0]; P.turn = [0, 0, 0.05 * side * up, 0]; P.back = [-0.04, 0, -0.06 * side * up]; P.head = [0, 0.45 * side * up, 0.1 * side * up];
    P.footL = { at: [0.36, ANKLE + 0.24 * L, 0.05 + 0.1 * L], pole: [1, 0.1, 0.7], toe: -0.4 * L, out: 0.85 }; P.footR = { at: [-0.36, ANKLE + 0.24 * R, 0.05 + 0.1 * R], pole: [-1, 0.1, 0.7], toe: -0.4 * R, out: -0.85 };
    P.handL = { at: [0.6, 1.36 + 0.14 * L - 0.05 * R, 0.16], pole: [0.3, -0.3, -1], point: [0.55, 0.9, 0.1] }; P.handR = { at: [-0.6, 1.36 + 0.14 * R - 0.05 * L, 0.16], pole: [-0.3, -0.3, -1], point: [-0.55, 0.9, 0.1] };
  } else if (style === 3) {
    // straight arms one way, hips the other, now in front and now behind
    const f = floor(b) % 4 < 2 ? 1 : -1;
    P.hip = [-0.1 * s, 0.9, 0]; P.turn = [0.04, 0, 0.12 * s, 0]; P.back = [0, 0, -0.1 * s];
    P.handL = { at: [0.2 + 0.32 * s, 0.9, 0.2 * f], pole: [1, 0, -1], point: [0.4 * s, -1, 0.1] }; P.handR = { at: [-0.2 + 0.32 * s, 0.9, -0.2 * f], pole: [-1, 0, -1], point: [0.4 * s, -1, 0.1] };
    P.fists = true;
  } else {
    // papare, at the cricket: jumping with both hands in the air
    const j = max(0, sin((b % 1) * PI)), wave = sin(b * PI * 2);
    P.hip = [0, 0.84 + 0.17 * j, 0]; P.turn = [0.04, 0.3 * sin(b * PI / 4), 0, 0]; P.back = [-0.08, 0, 0.08 * s]; P.head = [-0.15, 0, 0.08 * s];
    const y = ANKLE + 0.13 * j; P.footL = { ...stand(0.15, 0), at: [0.15, y, 0.02], toe: 0.6 * j }; P.footR = { ...stand(-0.15, 0), at: [-0.15, y, -0.02], toe: 0.6 * j };
    P.handL = { at: [0.3 + 0.1 * wave, 1.78 + 0.12 * j, 0.1], pole: [1, -0.2, -0.1], point: [0.2 * wave, 1, 0] }; P.handR = { at: [-0.3 + 0.1 * wave, 1.78 + 0.12 * j, 0.1], pole: [-1, -0.2, -0.1], point: [0.2 * wave, 1, 0] };
  }
  return P;
}

/** what the controller and the water say he is doing */
export interface Doing {
  /** swimming: how hard, 0..1 */
  swim: number | null; under: boolean;
  /** getting up onto something (see vault) */
  climb: { k: number; lift: number; ahead: number; rise: number } | null;
  crouch: boolean; speed: number; onGround: boolean;
}

export class Moves {
  /** for looking at one by itself */
  static poses = { crawl, tread, submerged, vault, crouch, strike, dance };
  /** which dance, or -1 */
  style = -1;
  private beat = 0;
  private stroke = 0;
  private step = 0;
  private low = 0;
  private combo = 0;
  private since = 9;
  private now: Strike | null = null;
  private t = 0;
  private landed = true;
  private queued = false;

  /** the player hits: now, or straight after the blow he is in the middle of */
  press() { this.queued = true; this.style = -1; }
  get busy() { return this.now !== null; }
  /** how far into the blow, for the body to follow it */
  get blow() { return this.now; }
  /**
   * Once a frame. `start` is a blow beginning (the caller plays the punches from the library), `hit` one landing.
   */
  fight(dt: number, able: boolean, inAir: boolean): { start?: Strike; hit?: Strike } {
    const out: { start?: Strike; hit?: Strike } = {};
    this.since += dt;
    if (this.now) {
      const S = STRIKES[this.now];
      this.t += dt;
      if (!this.landed && this.t >= S.lands) { this.landed = true; out.hit = this.now; }
      if (this.t >= S.time) { this.now = null; this.since = 0; }
    }
    if (!able) { this.now = null; this.queued = false; return out; }
    if (this.queued && !this.now) {
      this.queued = false;
      if (this.since > 0.7) this.combo = 0;
      const s = inAir ? 'jumpkick' : COMBO[this.combo % COMBO.length];
      this.combo++;
      this.now = out.start = s; this.t = 0; this.landed = false;
    }
    return out;
  }
  /** the next dance; back to standing after the last */
  dance() { this.style = this.style + 1 >= DANCES.length ? -1 : this.style + 1; this.beat = 0; return this.style < 0 ? null : DANCES[this.style]; }

  /** the pose for this frame, or null when the animation library does it */
  pose(dt: number, d: Doing): Pose | null {
    const P = this.pick(dt, d);
    if (P) P.key = this.name;
    return P;
  }
  private name = '';
  private pick(dt: number, d: Doing): Pose | null {
    if (d.swim !== null) {
      this.style = -1;
      if (d.under) { this.name = 'under'; this.stroke += dt * (0.3 + 0.22 * d.swim); return submerged(this.stroke, d.swim); }
      if (d.swim > 0.12) { this.name = 'crawl'; this.stroke += dt * (0.42 + 0.42 * d.swim); return crawl(this.stroke, d.swim); }
      this.name = 'tread';
      this.stroke += dt * 0.55;
      return tread(this.stroke);
    }
    if (d.climb) { this.style = -1; this.name = 'vault'; return vault(d.climb.k, d.climb.lift, d.climb.ahead, d.climb.rise); }
    if (this.now && this.now !== 'jab' && this.now !== 'cross') { this.name = this.now + this.combo; return strike(this.now, this.t / STRIKES[this.now].time); }
    if (d.crouch && d.onGround) {
      this.step = (this.step + dt * d.speed / 1.05) % 1;
      this.low += (min(1, d.speed / 0.8) - this.low) * (1 - Math.exp(-8 * dt));
      this.name = 'crouch';
      return crouch(this.step, this.low);
    }
    if (this.style >= 0) {
      if (d.speed > 0.4 || !d.onGround) { this.style = -1; return null; }
      this.beat += dt * [1.9, 1.75, 1.6, 2.1, 1.9][this.style];
      this.name = `dance${this.style}`;
      return dance(this.style, this.beat);
    }
    return null;
  }
}
