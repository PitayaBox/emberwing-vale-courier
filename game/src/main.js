// Emberwing Vale Courier — a complete original flight game.
// Take off, thread eight gates, drop mail over three villages, land home.
// Keyboard + mouse, fuel, wind, damage, score combos and a graded debrief.
import { terrainHeight, RINGS, DROP_ZONES, WORLD, onRunway } from "./world.js";
import { makeCamera, drawSky, drawTerrain, drawAirfield, drawWorldObjects, drawAircraft, drawPlaneShadow } from "./render.js";
import { drawHud, drawCockpit, drawTitle, drawEnd } from "./hud.js";
import { SoundBank } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

let W = 1280, H = 800, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
}
window.addEventListener("resize", resize);
resize();

function freshPlane() {
  return {
    x: 0, y: WORLD.airfield.elevation + 2.2, z: 380,
    heading: 0, pitch: 0, roll: 0, speed: 0, throttle: 0,
    vy: 0, onGround: true, gear: true,
  };
}

const game = {
  state: "title", // title | flying | paused | won | crashed
  camera: "chase",
  plane: freshPlane(),
  nextRing: 0,
  delivered: [false, false, false],
  parcels: [],
  parcelCooldown: 0,
  score: 0,
  combo: 0,
  comboTimer: 0,
  fuel: 100,
  damage: 0,
  elapsed: 0,
  windSpeed: 4.5,
  windDir: "NW",
  windAngle: 2.35,
  message: "",
  subMessage: "",
  messageUntil: 0,
  crashReason: "",
  grade: "",
  shake: 0,
  prevRingSide: null,
  landed: false,
};

const keys = new Set();
const mouse = { x: 0, y: 0, active: false };

function say(message, sub = "", seconds = 3.2) {
  game.message = message;
  game.subMessage = sub;
  game.messageUntil = performance.now() / 1000 + seconds;
  statusEl.textContent = sub ? `${message}. ${sub}` : message;
}

function reset() {
  game.plane = freshPlane();
  game.nextRing = 0;
  game.delivered = [false, false, false];
  game.parcels = [];
  game.parcelCooldown = 0;
  game.score = 0;
  game.combo = 0;
  game.comboTimer = 0;
  game.fuel = 100;
  game.damage = 0;
  game.elapsed = 0;
  game.crashReason = "";
  game.grade = "";
  game.prevRingSide = null;
  game.landed = false;
  game.state = "flying";
  say("CLEARED FOR TAKEOFF", "Full throttle (Shift), rotate at 55 kt, gate 1 is north", 4.5);
}

function startIfTitle() {
  sound.ensure();
  if (game.state === "title") reset();
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  keys.add(k);
  sound.ensure();
  if (k === "enter") startIfTitle();
  if (k === "r" && game.state !== "title") reset();
  if ((k === "p" || k === "escape") && (game.state === "flying" || game.state === "paused")) {
    game.state = game.state === "flying" ? "paused" : "flying";
    say(game.state === "paused" ? "PAUSED" : "RESUMED", "P or Esc to toggle pause", 1.4);
  }
  if (k === "c") game.camera = game.camera === "chase" ? "cockpit" : "chase";
  if (k === "m") { sound.muted = !sound.muted; say(sound.muted ? "SOUND OFF" : "SOUND ON", "", 1.4); }
  if (k === "f") dropParcel();
  if (k === "g") game.plane.gear = !game.plane.gear;
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener("pointermove", (e) => {
  mouse.x = (e.clientX / W) * 2 - 1;
  mouse.y = (e.clientY / H) * 2 - 1;
  mouse.active = true;
});
canvas.addEventListener("pointerdown", startIfTitle);
canvas.addEventListener("wheel", (e) => {
  // Hold Shift for fine throttle trim on approach; plain wheel steps faster.
  const step = e.shiftKey ? 0.02 : 0.08;
  game.plane.throttle = clamp(game.plane.throttle - Math.sign(e.deltaY) * step, 0, 1);
}, { passive: true });

function dropParcel() {
  if (game.state !== "flying" || game.parcelCooldown > 0 || game.plane.onGround) return;
  const p = game.plane;
  game.parcels.push({
    x: p.x, y: p.y - 3, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.82,
    vz: -Math.cos(p.heading) * p.speed * 0.82,
    vy: p.vy * 0.5,
  });
  game.parcelCooldown = 1.6;
  sound.drop();
  say("MAIL AWAY", "Parachute parcel falling — watch the orange circle", 1.8);
}

function crash(reason) {
  if (game.state !== "flying") return;
  game.state = "crashed";
  game.crashReason = reason;
  game.shake = 1;
  sound.crash();
  statusEl.textContent = `Crashed. ${reason}`;
}

function win() {
  game.state = "won";
  const timeBonus = Math.max(0, Math.round(900 - game.elapsed * 1.6));
  const fuelBonus = Math.round(game.fuel * 4);
  const hullBonus = Math.round((100 - game.damage) * 3);
  game.score += 500 + timeBonus + fuelBonus + hullBonus;
  game.grade = game.score >= 4200 ? "S — Vale Legend" : game.score >= 3400 ? "A — Ace Courier"
    : game.score >= 2600 ? "B — Steady Hand" : game.score >= 1800 ? "C — Fair Weather" : "D — Lucky Landing";
  sound.fanfare();
  statusEl.textContent = `Delivery complete. Grade ${game.grade}, score ${game.score}.`;
}

function stepPhysics(dt, time) {
  const p = game.plane;
  game.elapsed += dt;
  game.parcelCooldown = Math.max(0, game.parcelCooldown - dt);
  game.comboTimer -= dt;
  if (game.comboTimer <= 0) game.combo = 0;

  // --- Controls: keyboard axes plus mouse position as a gentle stick. ---
  let pitchIn = 0, rollIn = 0;
  if (keys.has("w") || keys.has("arrowup")) pitchIn -= 1;      // W = nose down (stick forward)
  if (keys.has("s") || keys.has("arrowdown")) pitchIn += 1;    // S = pull up
  if (keys.has("a") || keys.has("arrowleft")) rollIn -= 1;
  if (keys.has("d") || keys.has("arrowright")) rollIn += 1;
  if (mouse.active && !keys.size) {
    rollIn += clamp(mouse.x * 1.6, -1, 1);
    pitchIn += clamp(-mouse.y * 1.3, -1, 1);
  }
  if (keys.has("shift")) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has("control")) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  const brake = keys.has(" ") ? 1 : 0;

  // --- Fuel and engine. ---
  if (game.fuel > 0) game.fuel = Math.max(0, game.fuel - dt * (0.10 + p.throttle * 0.42));
  const power = game.fuel > 0 ? p.throttle : 0;

  // --- Attitude: roll banks the turn, pitch trades speed for height. ---
  const authority = clamp(p.speed / 42, 0.25, 1.15);
  const targetRoll = clamp(rollIn, -1, 1) * 1.05 * authority;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  if (!p.onGround || p.speed > 24) {
    p.pitch = clamp(p.pitch + pitchIn * dt * 0.85 * authority, -0.62, 0.58);
    p.pitch += (0 - p.pitch) * dt * 0.35; // gentle stability
  } else {
    p.pitch += (0 - p.pitch) * dt * 4;
  }
  const turnRate = Math.tan(p.roll) * 9.81 / Math.max(p.speed, 18);
  if (!p.onGround) p.heading += turnRate * dt;
  else if (p.speed > 4) p.heading += clamp(rollIn, -1, 1) * dt * 0.22 * clamp(p.speed / 30, 0, 1);

  // --- Speed: thrust, drag, gravity along the flight path, airbrake. ---
  const thrust = power * 21;
  const drag = 0.0038 * p.speed * p.speed + brake * p.speed * 0.55 + (p.gear && !p.onGround ? 0.9 : 0);
  p.speed = clamp(p.speed + (thrust - drag - Math.sin(p.pitch) * 9.81) * dt, 0, 118);

  // --- Vertical: lift curve with a stall break. ---
  const stall = p.speed < 27;
  const liftPitch = stall ? -0.34 : p.pitch;
  const targetVy = Math.sin(liftPitch) * p.speed + (stall && !p.onGround ? -7.5 : 0);
  p.vy += (targetVy - p.vy) * Math.min(1, dt * 2.2);

  // --- Wind with slow gusts. ---
  const gust = 1 + 0.35 * Math.sin(time * 0.37) + 0.18 * Math.sin(time * 1.31);
  const windX = Math.sin(game.windAngle) * game.windSpeed * gust;
  const windZ = -Math.cos(game.windAngle) * game.windSpeed * gust;

  const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
  p.x += (fx * p.speed * Math.cos(p.pitch) + (p.onGround ? 0 : windX)) * dt;
  p.z += (fz * p.speed * Math.cos(p.pitch) + (p.onGround ? 0 : windZ)) * dt;
  p.y += p.vy * dt;
  // Keep the sortie inside the vale.
  p.x = clamp(p.x, -3600, 3600);
  p.z = clamp(p.z, -3600, 3600);
  p.y = Math.min(p.y, 980);

  // --- Ground contact: landing, rolling, or crashing. ---
  const groundY = Math.max(terrainHeight(p.x, p.z), onRunway(p.x, p.z, 30) ? WORLD.airfield.elevation : -99);
  const floor = groundY + 2.2;
  if (p.y <= floor) {
    const sink = -p.vy;
    const runway = onRunway(p.x, p.z, 6);
    const aligned = Math.abs(Math.sin(p.heading)) < 0.42;
    if (!p.onGround) {
      if (sink > 13 || Math.abs(p.roll) > 0.85) {
        crash(sink > 13 ? "You arrived far too fast vertically. Flare over the threshold." : "A wingtip dug in. Level the wings before touchdown.");
        return;
      }
      if (!runway && p.speed > 34) {
        crash("Rough country at speed. The runway is the long grey strip by the tower.");
        return;
      }
      if (!p.gear) {
        game.damage = clamp(game.damage + 34, 0, 100);
        sound.thud();
        say("BELLY LANDING", "Gear was up (G) — airframe damaged", 3);
      } else if (sink > 6.5) {
        game.damage = clamp(game.damage + (sink - 6.5) * 5, 0, 100);
        game.shake = 0.55;
        sound.thud();
        say("HEAVY TOUCHDOWN", "The undercarriage felt that one", 2.4);
      }
      if (game.damage >= 100) { crash("The airframe gave up. Gentler arrivals keep her flying."); return; }
    }
    p.y = floor;
    p.vy = Math.max(p.vy, 0);
    const wasAirborne = !p.onGround;
    p.onGround = true;
    p.roll += (0 - p.roll) * dt * 5;
    if (p.speed < 3) p.throttle = Math.min(p.throttle, 0.12);
    // Winning: home, stopped-ish, after the course (or a short hop home).
    if (wasAirborne && runway && aligned && game.nextRing >= RINGS.length && p.speed < 42) {
      game.landed = true;
    }
    if (game.landed && p.speed < 6) { win(); return; }
  } else if (p.y > floor + 1.2) {
    p.onGround = false;
  }
  if (p.onGround && p.pitch > 0.16 && p.speed > 27) {
    p.onGround = false;
    p.y = floor + 1.5;
    p.vy = Math.max(p.vy, 3.2);
    say("AIRBORNE", "Gate 1 is the gold ring north over the vale", 2.6);
  }

  // --- Gate threading: sign change through the ring plane, inside the rim. ---
  if (game.nextRing < RINGS.length && !p.onGround) {
    const ring = RINGS[game.nextRing];
    const dx = p.x - ring.x, dy = p.y - ring.y, dz = p.z - ring.z;
    const dirX = Math.sin(ring.heading), dirZ = -Math.cos(ring.heading);
    const along = dx * dirX + dz * dirZ;
    const side = Math.sign(along);
    const radial = Math.hypot(dx - dirX * along, dy, dz - dirZ * along);
    if (game.prevRingSide !== null && side !== 0 && side !== game.prevRingSide && Math.abs(along) < 90) {
      if (radial < ring.r) {
        const centreBonus = Math.round(160 * (1 - radial / ring.r));
        game.combo += 1;
        game.comboTimer = 26;
        const points = 240 + centreBonus + (game.combo - 1) * 40;
        game.score += points;
        game.nextRing += 1;
        game.prevRingSide = null;
        sound.gate(game.combo);
        if (game.nextRing >= RINGS.length) {
          say("ALL GATES FLOWN", "Turn for home — land on runway 36 and stop", 4.2);
        } else {
          say(`GATE ${game.nextRing} CLEAR  +${points}`, `${RINGS[game.nextRing].label} is next — follow the gold arrow`, 3);
        }
      } else if (radial < ring.r * 1.7) {
        say("MISSED THE GATE", "Circle back and thread the gold ring", 2.6);
        game.combo = 0;
      }
    }
    if (side !== 0) game.prevRingSide = side;
    // Clipping the rim hurts.
    if (Math.abs(along) < 4 && radial > ring.r - 3 && radial < ring.r + 5 && p.speed > 20) {
      game.damage = clamp(game.damage + 9, 0, 100);
      game.shake = Math.max(game.shake, 0.5);
      sound.thud();
      say("RIM CLIP", "Airframe damaged — centre the next gate", 2.2);
      if (game.damage >= 100) { crash("One clip too many. The gates are kinder through the middle."); return; }
    }
  }

  // --- Parcels fall, drift, and score over their village. ---
  for (const parcel of game.parcels) {
    parcel.vy = Math.max(parcel.vy - 9.81 * dt, -11); // parachute terminal sink
    parcel.vx += (windX - parcel.vx) * dt * 0.7;
    parcel.vz += (windZ - parcel.vz) * dt * 0.7;
    parcel.x += parcel.vx * dt;
    parcel.z += parcel.vz * dt;
    parcel.y += parcel.vy * dt;
    const gy = terrainHeight(parcel.x, parcel.z);
    if (parcel.y <= gy + 1) {
      parcel.done = true;
      let best = -1, bestDist = 1e9;
      DROP_ZONES.forEach((zone, i) => {
        const d = Math.hypot(parcel.x - zone.x, parcel.z - zone.z);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      if (bestDist < 95 && !game.delivered[best]) {
        game.delivered[best] = true;
        const points = Math.round(320 * (1 - bestDist / 160));
        game.score += points;
        sound.delivered();
        say(`MAIL DELIVERED TO ${DROP_ZONES[best].name.toUpperCase()}  +${points}`, `${game.delivered.filter(Boolean).length} of 3 villages served`, 3.4);
      } else if (bestDist < 95) {
        say("ALREADY DELIVERED", "That village has its mail — save parcels for the others", 2.4);
      } else {
        say("PARCEL IN A FIELD", "Drop earlier and slower, upwind of the orange circle", 2.6);
      }
    }
  }
  game.parcels = game.parcels.filter((parcel) => !parcel.done);
}

// Deterministic poses for screenshots: the game's own renderer, real frames,
// arranged so each shot shows a different part of the sortie.
function applyShotPose(name) {
  game.state = "flying";
  const p = game.plane;
  const poses = {
    cover: { x: -40, y: 168, z: -430, heading: 0.07, pitch: 0.02, roll: -0.16, speed: 62, throttle: 0.74, nextRing: 0, score: 0, fuel: 94, elapsed: 38, delivered: [false, false, false], camera: "chase", gear: false, msg: "GATE 1 · VALE GATE", sub: "Thread the gold ring over the river bend" },
    cockpit: { x: 4, y: 96, z: 1080, heading: 0, pitch: -0.07, roll: 0.03, speed: 39, throttle: 0.34, gear: true, nextRing: 8, score: 2960, fuel: 47, elapsed: 402, delivered: [true, true, true], camera: "cockpit", msg: "FINAL APPROACH · RUNWAY 36", sub: "All gates flown — flare over the threshold" },
    bank: { x: 1596, y: 230, z: 1399, heading: 4.15, pitch: 0.03, roll: -0.48, speed: 69, throttle: 0.8, nextRing: 6, score: 2520, fuel: 57, elapsed: 318, delivered: [true, true, false], camera: "chase", gear: false, msg: "MILLBROOK TURN", sub: "Bank off the lake, line up gate 7" },
    landing: { x: -10, y: 54, z: 820, heading: 0, pitch: -0.04, roll: -0.04, speed: 36, throttle: 0.28, gear: true, nextRing: 8, score: 3120, fuel: 41, elapsed: 438, delivered: [true, true, true], camera: "chase", msg: "OVER THE THRESHOLD", sub: "Gear down, edge lights lit, home in sight" },
  };
  const pose = poses[name] || poses.cover;
  Object.assign(p, pose, { vy: 0, onGround: false, gear: pose.gear !== false });
  game.nextRing = pose.nextRing;
  game.score = pose.score;
  game.fuel = pose.fuel;
  game.elapsed = pose.elapsed;
  game.delivered = pose.delivered;
  game.camera = pose.camera;
  game.damage = 8;
  say(pose.msg, pose.sub, 9999);
}

if (shot) applyShotPose(shot);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const time = now / 1000;
  let dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (shot) dt = 0; // frozen pose, live renderer (prop, flags, lights still animate by time)
  if (game.state === "flying" && dt > 0) {
    // Fixed substeps keep the flight model stable at any refresh rate.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < steps && game.state === "flying"; i++) stepPhysics(dt / steps, time);
  }
  game.shake = Math.max(0, game.shake - dt * 1.6);
  sound.update(game.plane.throttle, game.plane.speed, game.state === "flying");

  const p = game.plane;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake * 16, (Math.random() - 0.5) * game.shake * 12);
  }
  // Camera: chase sits behind/above; cockpit sits at the pilot's eyes.
  let camPos, camPitch;
  if (game.camera === "cockpit") {
    camPos = { x: p.x + Math.sin(p.heading) * 4, y: p.y + 3.4, z: p.z - Math.cos(p.heading) * 4 };
    camPitch = p.pitch - 0.045;
  } else {
    const back = 40, up = 13.5;
    camPos = {
      x: p.x - Math.sin(p.heading) * back,
      y: p.y + up,
      z: p.z + Math.cos(p.heading) * back,
    };
    const camGround = terrainHeight(camPos.x, camPos.z) + 4;
    if (camPos.y < camGround) camPos.y = camGround;
    camPitch = p.pitch * 0.55 - 0.10;
  }
  const cam = makeCamera(camPos, p.heading, camPitch, W, H);
  drawSky(ctx, cam, time);
  drawTerrain(ctx, cam);
  drawAirfield(ctx, cam, time);
  drawWorldObjects(ctx, cam, game, time);
  if (game.camera !== "cockpit") {
    drawPlaneShadow(ctx, cam, p);
    const planeScale = clamp(H / 900, 0.72, 1.25);
    drawAircraft(ctx, W / 2, H * 0.615, planeScale, p.roll * 0.92, p.pitch, time, p.throttle, p.gear);
  } else {
    drawCockpit(ctx, W, H, game, time);
  }
  drawHud(ctx, W, H, game, time);
  if (game.state === "title") drawTitle(ctx, W, H);
  else if (game.state !== "flying") drawEnd(ctx, W, H, game);
  // Letterbox vignette for a finished, photographic frame.
  const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vig.addColorStop(0, "rgba(8,14,22,0)");
  vig.addColorStop(1, "rgba(8,14,22,0.30)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}
requestAnimationFrame(frame);
