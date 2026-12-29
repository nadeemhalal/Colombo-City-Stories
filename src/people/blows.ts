import type { Ped } from './pedestrians';

// How somebody takes a blow: staggering, going down, lying there and getting up again. Works out the pose the
// shader draws (see pose() in models.ts) and keeps the hips where they are while the legs fold and unfold.

const HIP = 0.928, THIGH = 0.41;
/** seconds it takes to get up: over onto the front, up on hands and knees, one foot forward, and stand */
export const GET = 2.7;
const OVER = 2.7, KNEES = 2.0, FOOT = 1.4, STAND = 0.75;
const LEAN = Math.PI / 2 - 0.08;
const sm = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** how much lower the hips are with the thighs folded forward by `a` */
const drop = (a: number) => THIGH * (1 - Math.cos(a));

/** everything about a blow forgotten */
export function steady(p: Ped) {
  p.fall = p.bend = p.reach = p.roll = p.yo = p.vy = p.stunT = 0;
  p.vx = p.vz = 0;
  if (p.amp < 0) p.amp = 0;
}

/** hit, but still on their feet. head: the face, or the stomach; (ux, uz) the way they are pushed */
export function reel(p: Ped, ux: number, uz: number, head: boolean, hard: number) {
  p.stun0 = p.stunT = 0.55 + 0.3 * hard;
  p.stunHead = head;
  const v = 1.5 + 0.9 * hard;
  p.vx = ux * v; p.vz = uz * v;
}
/** one frame of it: true while they are still reeling */
export function reeling(p: Ped, dt: number): boolean {
  p.stunT -= dt;
  const k = 1 - Math.max(0, p.stunT) / p.stun0, e = Math.min(1, k * 9) * (1 - sm((k - 0.45) / 0.55));
  if (p.stunHead) {
    // the head snaps back, a step or two backwards, hands to the face
    p.bend = -0.34 * e + 0.3 * sm((k - 0.25) / 0.3) * (1 - sm((k - 0.6) / 0.4));
    p.reach = 50 + 0.98 * Math.min(1, k * 5) * (1 - sm((k - 0.7) / 0.3));
    p.amp = 0.5 * Math.min(1, Math.hypot(p.vx, p.vz) / 1.2);
    p.phase -= dt * 9;
  } else {
    // folded over the stomach, knees giving
    p.bend = 0.72 * e;
    p.reach = 51 + 0.98 * Math.min(1, k * 7) * (1 - sm((k - 0.7) / 0.3));
    p.amp = -0.55 * e; p.phase = 0;
  }
  if (p.stunT > 0) return true;
  p.bend = p.reach = 0;
  if (p.amp < 0) p.amp = 0;
  return false;
}

/** off their feet. was: which way they were facing; up: thrown into the air at this many m/s */
export function floor(p: Ped, was: number, secs: number, up: number) {
  p.roll = wrap(was - p.heading);
  const s = p.roll < 0 ? -1 : p.roll > 0 ? 1 : Math.random() < 0.5 ? -1 : 1, a = Math.abs(p.roll);
  p.rest = a > 1.9 ? s * 2.85 : Math.random() < 0.7 ? s * 1.35 : s * 0.2;
  p.spin = up > 2.5 ? s * (2 + Math.random() * 4) : 0;
  p.downT = GET + secs; p.fallT = 0; p.fall = 0; p.along = 0; p.yo = 0; p.vy = up;
  p.stunT = p.fleeT = p.idleT = 0; p.act = ''; p.landed = false;
  p.amp = 0; p.lieArms = Math.random() < 0.5 ? 51.95 : 52.95;
}

/** one frame on the ground; time: the game's clock. True on the frame they are back on their feet */
export function lying(p: Ped, dt: number, time: number): boolean {
  p.downT -= dt; p.fallT += dt;
  // can't get up without help
  if (p.hurt) { p.hurtT += dt; p.downT = Math.max(p.downT, GET + 0.4); }
  const S = p.scale;
  let fold = 0, one = 0, high = 0, held = false;
  if (p.yo > 0 || p.vy > 0) {
    p.vy -= 12 * dt; p.yo = Math.max(0, p.yo + p.vy * dt);
    if (p.yo <= 0) { p.vy = p.vy < -3 ? -p.vy * 0.22 : 0; p.spin *= 0.3; }
  }
  if (p.downT > OVER) {
    // the knees give first, then over they go, faster and faster, with a small bounce on landing
    const T = p.spin ? 0.34 : 0.62, k = p.fallT / T;
    p.fall = k < 1 ? k * k * (0.55 + 0.45 * k) : 1 - 0.045 * Math.max(0, Math.sin((k - 1) * 9)) * Math.exp(-(k - 1) * 5);
    if (p.yo > 0.05) p.roll += p.spin * dt;
    else {
      const go = p.rest - p.roll;
      p.roll += wrap(go) * (1 - Math.exp(-(k < 0.35 ? 1 : 7) * dt));
    }
    const down = sm((k - 1) / 1.2), ache = p.hurt ? 0.35 : 1, side = Math.min(1, Math.abs(wrap(p.roll)) / 1.3), prone = Math.abs(p.rest) > 2;
    // lying there: curled up, turning a little from the pain
    if (k > 1.5 && p.yo <= 0) p.roll += Math.sin(time * 1.9 + p.x) * 0.1 * dt * 2 * ache;
    const curl = prone ? 0.12 : 0.5 + 0.35 * side + 0.22 * Math.sin(time * 1.3 + p.z) * ache;
    const buckle = 0.95 * sm(k / 0.4) * (1 - sm((k - 0.55) / 0.5));
    fold = buckle * (p.spin ? 0.5 : 1) + (curl - 0) * down; one = down * 0.35;
    p.bend = 0.3 * buckle * (1 - down) + (prone ? 0 : 0.42 * side + 0.05) * down;
    p.reach = k < 0.8 ? 0.9 * sm(k * 1.5) : prone ? 52.95 : p.lieArms;
    held = k >= 1;
    high = -1;
    if (held && !p.landed) { p.landed = true; p.along = (HIP - drop(fold)) * S * Math.sin(p.fall * LEAN); }
  } else if (p.downT > KNEES) {
    // over onto the front
    const k = sm((OVER - p.downT) / (OVER - KNEES)), to = p.roll < 0 ? -Math.PI : Math.PI;
    p.fall = 1; p.roll += (to - p.roll) * (1 - Math.exp(-(3 + 9 * k) * dt));
    p.bend *= Math.exp(-6 * dt);
    if (p.reach > 9) p.reach = 0.6;
    p.reach += (1.45 - p.reach) * Math.min(1, 6 * dt);
    fold = 0.55 + 0.4 * k; high = 0.14 + 0.1 * k; held = true;
  } else if (p.downT > FOOT) {
    // pushing up onto hands and knees
    const k = sm((KNEES - p.downT) / (KNEES - FOOT));
    p.fall = 1 - 0.06 * k; p.roll = Math.sign(p.roll || 1) * Math.PI;
    p.bend = -0.1 * (1 - k); p.reach = 1.45 + 0.1 * k;
    fold = 0.95 + 0.5 * k; high = 0.24 + 0.25 * k; held = true;
  } else if (p.downT > STAND) {
    // a foot forward, the hands leave the ground
    const k = sm((FOOT - p.downT) / (FOOT - STAND));
    p.fall = 0.94 * (1 - k); p.roll = Math.sign(p.roll || 1) * Math.PI;
    p.bend = 0.75 * k; p.reach = 1.55 - 0.75 * k;
    fold = 1.45 + 0.05 * k; one = k; high = 0.49 + (HIP - drop(1.5) - 0.49) * k; held = true;
  } else {
    if (p.roll) { p.heading = wrap(p.heading + p.roll); p.roll = 0; }
    // up, one hand on the knee
    const k = sm(1 - p.downT / STAND);
    p.fall = 0; p.bend = 0.75 - 0.57 * k; p.reach = 0.8 * (1 - k);
    fold = 1.5 * (1 - k); one = 1; high = -2;
  }
  p.amp = -fold; p.phase = one;
  const th = p.fall * LEAN;
  if (held) {
    // the hips stay where they are; whatever folds, folds towards them
    const a = (HIP - drop(fold)) * S * Math.sin(th), d = a - p.along;
    p.x += Math.sin(p.heading) * d; p.z += Math.cos(p.heading) * d;
    p.along = a;
  }
  p.rise = high === -1 ? p.fall * 0.13 + p.yo : high === -2 ? 0 : (high - (HIP - drop(fold)) * Math.cos(th)) * S;
  if (p.downT > 0) return false;
  steady(p); p.rise = 0;
  return true;
}
