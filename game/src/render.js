// Canvas 3D renderer: painter-sorted terrain mesh, projected world objects,
// a hand-drawn chase-view aircraft and a lit cockpit. No images, no libraries.
import { terrainHeight, isWater, noise2, TREES, ROCKS, HOUSES, WINDMILLS, LIGHTHOUSE, CLOUDS, RINGS, DROP_ZONES, WORLD, onRunway } from "./world.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

const FOG = [196, 222, 238];
const SUN = (() => { const v = [-0.55, 0.72, -0.42]; const m = Math.hypot(...v); return v.map((n) => n / m); })();

// Camera basis from heading/pitch; heading 0 = north (-z), pitch up positive.
export function makeCamera(pos, heading, pitch, w, h) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const f = [Math.sin(heading) * cp, sp, -Math.cos(heading) * cp];
  const r = [Math.cos(heading), 0, Math.sin(heading)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const focal = h * 1.05;
  return {
    pos, heading, pitch, w, h, focal,
    project(x, y, z) {
      const dx = x - pos.x, dy = y - pos.y, dz = z - pos.z;
      const depth = dx * f[0] + dy * f[1] + dz * f[2];
      if (depth < 2) return null;
      const rx = dx * r[0] + dy * r[1] + dz * r[2];
      const uy = dx * u[0] + dy * u[1] + dz * u[2];
      return { x: w / 2 + (rx / depth) * focal, y: h / 2 - (uy / depth) * focal, depth, scale: focal / depth };
    },
  };
}

export function drawSky(ctx, cam, time) {
  const { w, h } = cam;
  const horizon = h / 2 + Math.tan(-cam.pitch) * cam.focal;
  const g = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  g.addColorStop(0, "#2e6db4");
  g.addColorStop(0.45, "#6fa8d8");
  g.addColorStop(0.8, "#bcd9ee");
  g.addColorStop(1, "#f6e3bd");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun with a warm halo, fixed in the north-west sky.
  const sun = cam.project(cam.pos.x + SUN[0] * 8000, cam.pos.y + SUN[1] * 8000, cam.pos.z + SUN[2] * 8000);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    halo.addColorStop(0, "rgba(255,246,214,0.95)");
    halo.addColorStop(0.18, "rgba(255,226,160,0.55)");
    halo.addColorStop(1, "rgba(255,226,160,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(sun.x - 200, sun.y - 200, 400, 400);
    ctx.fillStyle = "#fff7dc";
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 26, 0, Math.PI * 2); ctx.fill();
  }
  return horizon;
}

function terrainColor(x, z, hgt, slope, shade) {
  let c;
  if (isWater(x, z, hgt)) c = mix([38, 110, 158], [86, 168, 196], noise2(x / 300, z / 300));
  else if (hgt < 5) c = [196, 178, 128];                                   // sandy shore
  else if (hgt < 70) c = mix([104, 168, 84], [150, 190, 96], noise2(x / 260, z / 260)); // meadow
  else if (hgt < 210) c = mix([62, 128, 72], [96, 152, 82], noise2(x / 200 + 5, z / 200)); // forest shoulder
  else if (hgt < 360) c = mix([104, 116, 92], [128, 124, 112], slope);    // rocky scrub
  else if (hgt < 500) c = mix([126, 122, 118], [168, 164, 158], slope);   // bare rock
  else c = mix([226, 234, 242], [255, 255, 255], slope);                   // snowcap
  // Field patchwork on the flat valley floor.
  if (hgt >= 5 && hgt < 46 && slope < 0.12) {
    const cell = noise2(Math.floor(x / 340) * 3.1, Math.floor(z / 340) * 3.1);
    if (cell > 0.62) c = mix(c, [206, 184, 96], 0.55);        // wheat
    else if (cell < 0.3) c = mix(c, [74, 150, 74], 0.5);      // pasture
  }
  return [c[0] * shade, c[1] * shade, c[2] * shade];
}

export function drawTerrain(ctx, cam) {
  const spacing = 150, extent = 3000;
  const cx = Math.round(cam.pos.x / spacing) * spacing;
  const cz = Math.round(cam.pos.z / spacing) * spacing;
  const n = Math.floor(extent / spacing);
  const heights = new Map();
  const H = (ix, iz) => {
    const key = ix * 100000 + iz;
    let v = heights.get(key);
    if (v === undefined) { v = terrainHeight(cx + ix * spacing, cz + iz * spacing); heights.set(key, v); }
    return v;
  };
  const polys = [];
  for (let iz = -n; iz < n; iz++) {
    for (let ix = -n; ix < n; ix++) {
      const x0 = cx + ix * spacing, z0 = cz + iz * spacing;
      const corners = [
        [x0, H(ix, iz), z0], [x0 + spacing, H(ix + 1, iz), z0],
        [x0 + spacing, H(ix + 1, iz + 1), z0 + spacing], [x0, H(ix, iz + 1), z0 + spacing],
      ];
      const mx = x0 + spacing / 2, mz = z0 + spacing / 2;
      const mh = (corners[0][1] + corners[1][1] + corners[2][1] + corners[3][1]) / 4;
      // Face normal for sun shading.
      const ax = corners[1][0] - corners[0][0], ay = corners[1][1] - corners[0][1], az = corners[1][2] - corners[0][2];
      const bx = corners[3][0] - corners[0][0], by = corners[3][1] - corners[0][1], bz = corners[3][2] - corners[0][2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const shade = 0.62 + 0.48 * Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]);
      const slope = clamp(1 - ny, 0, 1);
      const pts = corners.map(([x, y, z]) => cam.project(x, Math.max(y, isWater(x, z, y) ? 0.5 : y), z));
      const depth = Math.hypot(mx - cam.pos.x, mz - cam.pos.z);
      polys.push({ pts, depth, color: terrainColor(mx, mz, mh, slope, shade) });
    }
  }
  polys.sort((a, b) => b.depth - a.depth);
  for (const p of polys) {
    if (p.pts.some((q) => !q)) continue;
    const fog = clamp((p.depth - 1400) / 2600, 0, 0.82);
    ctx.fillStyle = css(mix(p.color, FOG, fog));
    ctx.beginPath();
    ctx.moveTo(p.pts[0].x, p.pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(p.pts[i].x, p.pts[i].y);
    ctx.closePath();
    ctx.fill();
  }
}

function poly(ctx, cam, points, fill, stroke) {
  const pts = points.map(([x, y, z]) => cam.project(x, y, z));
  if (pts.some((p) => !p)) return null;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  return pts;
}

// Runway with threshold bars, centreline, edge lights, hangars and a tower.
export function drawAirfield(ctx, cam, time) {
  const a = WORLD.airfield, hw = a.width / 2, hl = a.length / 2, y = a.elevation + 0.4;
  poly(ctx, cam, [[-hw - 26, y - 0.2, -hl - 40], [hw + 26, y - 0.2, -hl - 40], [hw + 26, y - 0.2, hl + 40], [-hw - 26, y - 0.2, hl + 40]], "#7d8a6a");
  poly(ctx, cam, [[-hw, y, -hl], [hw, y, -hl], [hw, y, hl], [-hw, y, hl]], "#3c4148");
  poly(ctx, cam, [[-hw, y + 0.1, -hl], [-hw + 2.4, y + 0.1, -hl], [-hw + 2.4, y + 0.1, hl], [-hw, y + 0.1, hl]], "#e8e4d8");
  poly(ctx, cam, [[hw - 2.4, y + 0.1, -hl], [hw, y + 0.1, -hl], [hw, y + 0.1, hl], [hw - 2.4, y + 0.1, hl]], "#e8e4d8");
  for (let z = -hl + 70; z < hl - 40; z += 90) {
    poly(ctx, cam, [[-1.6, y + 0.15, z], [1.6, y + 0.15, z], [1.6, y + 0.15, z + 42], [-1.6, y + 0.15, z + 42]], "#f4f1e4");
  }
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const x = i * 8, z = end * (hl - 34);
      poly(ctx, cam, [[x - 2.2, y + 0.15, z - 22], [x + 2.2, y + 0.15, z - 22], [x + 2.2, y + 0.15, z + 22], [x - 2.2, y + 0.15, z + 22]], "#f8f5ea");
    }
  }
  // Glowing edge lights.
  for (let z = -hl; z <= hl; z += 82) {
    for (const side of [-1, 1]) {
      const p = cam.project(side * (hw + 7), y + 1.6, z);
      if (!p) continue;
      const r = clamp(2.6 * p.scale, 1.2, 7);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
      glow.addColorStop(0, "rgba(255,214,120,0.95)");
      glow.addColorStop(1, "rgba(255,214,120,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffe9a8";
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Hangars + control tower + windsock.
  drawBox(ctx, cam, -170, y, -260, 90, 26, 120, 0, "#8a5a44", "#5d4034");
  drawBox(ctx, cam, -180, y, -60, 80, 22, 100, 0, "#7a6a58", "#54483c");
  drawBox(ctx, cam, 150, y, 180, 26, 58, 26, 0, "#d8cfc0", "#8a7a68");
  drawBox(ctx, cam, 150, y + 58, 180, 34, 14, 34, 0, "#2e4a5e", "#1c2f3e");
  const sockBase = cam.project(96, y, -420);
  const sockTop = cam.project(96, y + 22, -420);
  if (sockBase && sockTop) {
    ctx.strokeStyle = "#e8e4d8"; ctx.lineWidth = Math.max(1.5, sockBase.scale * 0.8);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const flap = Math.sin(time * 3.1) * 4 * sockTop.scale;
    ctx.fillStyle = "#e86a2e";
    ctx.beginPath();
    ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + 26 * sockTop.scale, sockTop.y + 3 * sockTop.scale + flap);
    ctx.lineTo(sockTop.x, sockTop.y + 7 * sockTop.scale);
    ctx.closePath(); ctx.fill();
  }
}

export function drawBox(ctx, cam, x, baseY, z, w, hgt, d, rot, wall, roof) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const corner = (lx, ly, lz) => [x + lx * c - lz * s, baseY + ly, z + lx * s + lz * c];
  const faces = [
    { pts: [corner(-w / 2, 0, d / 2), corner(w / 2, 0, d / 2), corner(w / 2, hgt, d / 2), corner(-w / 2, hgt, d / 2)], fill: wall },
    { pts: [corner(w / 2, 0, -d / 2), corner(w / 2, 0, d / 2), corner(w / 2, hgt, d / 2), corner(w / 2, hgt, -d / 2)], fill: shadeHex(wall, 0.78) },
    { pts: [corner(-w / 2, 0, -d / 2), corner(-w / 2, 0, d / 2), corner(-w / 2, hgt, d / 2), corner(-w / 2, hgt, -d / 2)], fill: shadeHex(wall, 0.9) },
    { pts: [corner(-w / 2 - 3, hgt, -d / 2 - 3), corner(w / 2 + 3, hgt, -d / 2 - 3), corner(w / 2 + 3, hgt, d / 2 + 3), corner(-w / 2 - 3, hgt, d / 2 + 3)], fill: roof },
  ];
  // Gabled roof ridge for houses.
  const ridge = hgt * 0.42;
  faces.push({ pts: [corner(-w / 2 - 3, hgt, d / 2 + 3), corner(w / 2 + 3, hgt, d / 2 + 3), corner(w / 2 + 3, hgt + ridge, 0), corner(-w / 2 - 3, hgt + ridge, 0)], fill: roof });
  faces.push({ pts: [corner(w / 2 + 3, hgt, -d / 2 - 3), corner(-w / 2 - 3, hgt, -d / 2 - 3), corner(-w / 2 - 3, hgt + ridge, 0), corner(w / 2 + 3, hgt + ridge, 0)], fill: shadeHex(roof, 0.8) });
  const drawn = faces.map((f) => {
    const mid = f.pts.reduce((acc, p) => [acc[0] + p[0] / 4, acc[1] + p[1] / 4, acc[2] + p[2] / 4], [0, 0, 0]);
    return { ...f, depth: Math.hypot(mid[0] - cam.pos.x, mid[2] - cam.pos.z) };
  }).sort((a, b) => b.depth - a.depth);
  for (const f of drawn) poly(ctx, cam, f.pts, f.fill);
}

function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  return css([((n >> 16) & 255) * k, ((n >> 8) & 255) * k, (n & 255) * k]);
}

const HOUSE_WALLS = ["#e6d7bd", "#d9b48f", "#c9d2c0", "#e3c8c8", "#f0e6d2"];
const HOUSE_ROOFS = ["#9c4a34", "#7a4a3a", "#5e6e7e", "#8a5a2e"];

function drawTree(ctx, cam, t) {
  const base = cam.project(t.x, t.h, t.z);
  if (!base || base.depth > 2900) return;
  const s = base.scale * t.s;
  if (s < 0.35) return;
  const trunkH = 7 * s, crownW = 13 * s, crownH = 34 * s;
  ctx.fillStyle = "#5a4230";
  ctx.fillRect(base.x - 1.1 * s, base.y - trunkH, 2.2 * s, trunkH);
  const greens = ["#2e6e42", "#35784a", "#2a6238", "#3f8552"];
  ctx.fillStyle = greens[Math.floor(t.tone * 4) % 4];
  for (let i = 0; i < 3; i++) {
    const wdt = crownW * (1 - i * 0.26), yb = base.y - trunkH - i * crownH * 0.3;
    ctx.beginPath();
    ctx.moveTo(base.x - wdt / 2, yb);
    ctx.lineTo(base.x + wdt / 2, yb);
    ctx.lineTo(base.x, yb - crownH * 0.52);
    ctx.closePath(); ctx.fill();
  }
}

function drawCloud(ctx, cam, cloud, time) {
  const drift = (time * 6) % 9000;
  let x = cloud.x + drift; if (x > 4500) x -= 9000;
  const p = cam.project(x, cloud.y, cloud.z);
  if (!p || p.depth > 7000) return;
  const s = Math.min(cloud.s * p.scale, 230);
  if (s < 6) return;
  ctx.fillStyle = `rgba(255,255,255,${clamp(0.85 - p.depth / 9000, 0.25, 0.8)})`;
  for (const [ox, oy, r] of [[0, 0, 0.5], [-0.45, 0.08, 0.36], [0.45, 0.1, 0.4], [-0.15, -0.16, 0.34], [0.2, -0.13, 0.3]]) {
    ctx.beginPath();
    ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.5, r * s, r * s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(190,205,225,0.35)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + s * 0.16, s * 0.52, s * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
}

// A glowing gate ring standing in its flight plane, with pennants and a number.
export function drawRing(ctx, cam, ring, index, state, time) {
  const dirX = Math.sin(ring.heading), dirZ = -Math.cos(ring.heading);
  const rightX = Math.cos(ring.heading), rightZ = Math.sin(ring.heading);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const px = ring.x + rightX * Math.cos(a) * ring.r;
    const pz = ring.z + rightZ * Math.cos(a) * ring.r;
    const py = ring.y + Math.sin(a) * ring.r;
    pts.push(cam.project(px, py, pz));
  }
  if (pts.some((p) => !p)) return;
  const centre = cam.project(ring.x, ring.y, ring.z);
  const colors = { next: "#ffc93e", todo: "#39d5e8", done: "#59e08a" };
  const col = colors[state];
  const pulse = state === "next" ? 1 + Math.sin(time * 4) * 0.12 : 1;
  // Translucent membrane so the gate reads at a glance.
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = state === "next" ? "rgba(255,201,62,0.13)" : state === "done" ? "rgba(89,224,138,0.08)" : "rgba(57,213,232,0.07)";
  ctx.fill();
  ctx.lineJoin = "round";
  for (const [width, alpha] of [[13, 0.22], [7, 0.5], [3.4, 1]]) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = col;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1.2, width * centre.scale * pulse);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Pennant flags around the rim.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + time * 0.15;
    const px = ring.x + rightX * Math.cos(a) * ring.r;
    const pz = ring.z + rightZ * Math.cos(a) * ring.r;
    const py = ring.y + Math.sin(a) * ring.r;
    const p = cam.project(px, py, pz);
    if (!p) continue;
    const s = clamp(p.scale, 0.2, 2.4);
    ctx.fillStyle = i % 2 ? "#e8542e" : "#fff3d6";
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 15 * s, p.y + 4 * s);
    ctx.lineTo(p.x, p.y + 8 * s);
    ctx.closePath(); ctx.fill();
  }
  if (centre && centre.depth < 2600) {
    const fs = clamp(30 * centre.scale, 11, 44);
    ctx.font = `800 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = fs / 6; ctx.strokeStyle = "rgba(20,30,40,0.65)";
    const label = state === "done" ? "✓" : String(index + 1);
    ctx.strokeText(label, centre.x, centre.y);
    ctx.fillStyle = col;
    ctx.fillText(label, centre.x, centre.y);
  }
  void dirX; void dirZ;
}

function drawDropZone(ctx, cam, zone, delivered, time) {
  const h = terrainHeight(zone.x, zone.z);
  const pts = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    pts.push(cam.project(zone.x + Math.cos(a) * 85, h + 2, zone.z + Math.sin(a) * 85));
  }
  if (pts.some((p) => !p)) return;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = delivered ? "rgba(89,224,138,0.16)" : "rgba(255,140,60,0.16)";
  ctx.fill();
  ctx.strokeStyle = delivered ? "#59e08a" : "#ff8c3c";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -time * 30;
  ctx.stroke();
  ctx.setLineDash([]);
  const p = cam.project(zone.x, h + 46, zone.z);
  if (p && p.depth < 2400) {
    ctx.font = `700 ${clamp(20 * p.scale, 10, 26)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff3d6";
    ctx.strokeStyle = "rgba(20,30,40,0.6)"; ctx.lineWidth = 4;
    const label = delivered ? `${zone.name} ✓` : `✉ ${zone.name}`;
    ctx.strokeText(label, p.x, p.y);
    ctx.fillText(label, p.x, p.y);
  }
}

// Everything standing on the terrain, painter-sorted far to near.
export function drawWorldObjects(ctx, cam, game, time) {
  const items = [];
  const near = (x, z, max) => Math.hypot(x - cam.pos.x, z - cam.pos.z) < max;
  for (const t of TREES) if (near(t.x, t.z, 2900)) items.push({ d: Math.hypot(t.x - cam.pos.x, t.z - cam.pos.z), draw: () => drawTree(ctx, cam, t) });
  for (const r of ROCKS) if (near(r.x, r.z, 2600)) items.push({
    d: Math.hypot(r.x - cam.pos.x, r.z - cam.pos.z),
    draw: () => {
      const p = cam.project(r.x, r.h, r.z);
      if (!p) return;
      const s = 16 * r.s * p.scale;
      ctx.fillStyle = "#8d9299";
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y); ctx.lineTo(p.x - s * 0.3, p.y - s * 0.9);
      ctx.lineTo(p.x + s * 0.5, p.y - s * 0.7); ctx.lineTo(p.x + s, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.3, p.y - s * 0.9); ctx.lineTo(p.x + s * 0.5, p.y - s * 0.7); ctx.lineTo(p.x, p.y - s * 0.2);
      ctx.closePath(); ctx.fill();
    },
  });
  for (const hs of HOUSES) if (near(hs.x, hs.z, 2700)) items.push({
    d: Math.hypot(hs.x - cam.pos.x, hs.z - cam.pos.z),
    draw: () => {
      drawBox(ctx, cam, hs.x, hs.h - 1, hs.z, 26 * hs.s, 15 * hs.s, 32 * hs.s, hs.rot,
        HOUSE_WALLS[Math.floor(hs.tone * HOUSE_WALLS.length) % HOUSE_WALLS.length],
        HOUSE_ROOFS[Math.floor(hs.tone * 7) % HOUSE_ROOFS.length]);
      // Lit windows.
      const p = cam.project(hs.x, hs.h + 8 * hs.s, hs.z);
      if (p && p.depth < 1500) {
        ctx.fillStyle = "rgba(255,214,120,0.95)";
        const s = Math.max(1.4, 3.2 * p.scale);
        ctx.fillRect(p.x - s * 1.6, p.y, s, s * 1.2);
        ctx.fillRect(p.x + s * 0.7, p.y, s, s * 1.2);
      }
    },
  });
  for (const wm of WINDMILLS) if (near(wm.x, wm.z, 3000)) items.push({
    d: Math.hypot(wm.x - cam.pos.x, wm.z - cam.pos.z),
    draw: () => {
      const base = cam.project(wm.x, wm.h, wm.z);
      const hub = cam.project(wm.x, wm.h + 74, wm.z);
      if (!base || !hub) return;
      ctx.strokeStyle = "#e8e2d4";
      ctx.lineWidth = Math.max(1.5, 5 * base.scale);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
      const blade = 40 * hub.scale;
      ctx.strokeStyle = "#f4efe2";
      ctx.lineWidth = Math.max(1.2, 3.4 * hub.scale);
      for (let i = 0; i < 3; i++) {
        const a = time * 0.9 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(hub.x, hub.y);
        ctx.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade);
        ctx.stroke();
      }
      ctx.fillStyle = "#c94f30";
      ctx.beginPath(); ctx.arc(hub.x, hub.y, Math.max(1.6, 4 * hub.scale), 0, Math.PI * 2); ctx.fill();
    },
  });
  if (near(LIGHTHOUSE.x, LIGHTHOUSE.z, 3200)) items.push({
    d: Math.hypot(LIGHTHOUSE.x - cam.pos.x, LIGHTHOUSE.z - cam.pos.z),
    draw: () => {
      const { x, z, h } = LIGHTHOUSE;
      for (let i = 0; i < 5; i++) {
        drawBox(ctx, cam, x, h + i * 13, z, 20 - i * 1.6, 13, 20 - i * 1.6, 0.4, i % 2 ? "#e8542e" : "#f4efe2", i % 2 ? "#e8542e" : "#f4efe2");
      }
      const lamp = cam.project(x, h + 70, z);
      if (lamp) {
        const glow = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, 46 * lamp.scale + 12);
        glow.addColorStop(0, "rgba(255,230,150,0.9)");
        glow.addColorStop(1, "rgba(255,230,150,0)");
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(lamp.x, lamp.y, 46 * lamp.scale + 12, 0, Math.PI * 2); ctx.fill();
      }
    },
  });
  DROP_ZONES.forEach((zone, i) => {
    if (near(zone.x, zone.z, 3400)) items.push({ d: Math.hypot(zone.x - cam.pos.x, zone.z - cam.pos.z) + 400, draw: () => drawDropZone(ctx, cam, zone, game.delivered[i], time) });
  });
  RINGS.forEach((ring, i) => {
    const state = i < game.nextRing ? "done" : i === game.nextRing ? "next" : "todo";
    items.push({ d: Math.hypot(ring.x - cam.pos.x, ring.z - cam.pos.z), draw: () => drawRing(ctx, cam, ring, i, state, time) });
  });
  // Falling mail parcels with little parachutes.
  for (const parcel of game.parcels) {
    items.push({
      d: Math.hypot(parcel.x - cam.pos.x, parcel.z - cam.pos.z) - 50,
      draw: () => {
        const p = cam.project(parcel.x, parcel.y, parcel.z);
        if (!p) return;
        const s = clamp(p.scale, 0.3, 3);
        ctx.fillStyle = "#e8542e";
        ctx.beginPath(); ctx.arc(p.x, p.y - 14 * s, 15 * s, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "rgba(40,40,40,0.7)"; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x - 15 * s, p.y - 14 * s); ctx.lineTo(p.x, p.y);
        ctx.moveTo(p.x + 15 * s, p.y - 14 * s); ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.fillStyle = "#b98a52";
        ctx.fillRect(p.x - 7 * s, p.y, 14 * s, 11 * s);
        ctx.fillStyle = "#fff3d6";
        ctx.fillRect(p.x - 7 * s, p.y + 4 * s, 14 * s, 3 * s);
      },
    });
  }
  items.sort((a, b) => b.d - a.d);
  for (const item of items) item.draw();
  for (const cloud of CLOUDS) drawCloud(ctx, cam, cloud, time);
}

// The courier plane from behind: cream fuselage, ember wings, glass canopy,
// spinning prop blur, nav lights and a mail satchel stripe.
export function drawAircraft(ctx, cx, cy, scale, roll, pitchVis, time, throttle, gearDown) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  ctx.scale(scale, scale * (1 - Math.abs(pitchVis) * 0.12));
  // Soft shadow blob is drawn by the caller on the ground; here: wings first.
  const wing = (side) => {
    const g = ctx.createLinearGradient(0, -6, side * 190, 26);
    g.addColorStop(0, "#f2e3c8");
    g.addColorStop(0.55, "#e8763a");
    g.addColorStop(1, "#c94f30");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(side * 16, -14);
    ctx.lineTo(side * 196, 8 + pitchVis * -30);
    ctx.quadraticCurveTo(side * 208, 16, side * 192, 30);
    ctx.lineTo(side * 22, 30);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(90,40,20,0.45)"; ctx.lineWidth = 2; ctx.stroke();
    // Aileron lines + roundel.
    ctx.strokeStyle = "rgba(90,40,20,0.35)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(side * 120, 2); ctx.lineTo(side * 122, 30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 165, 6); ctx.lineTo(side * 166, 30); ctx.stroke();
    ctx.fillStyle = "#2e6db4";
    ctx.beginPath(); ctx.arc(side * 142, 17, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff3d6";
    ctx.beginPath(); ctx.arc(side * 142, 17, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e8542e";
    ctx.beginPath(); ctx.arc(side * 142, 17, 3.6, 0, Math.PI * 2); ctx.fill();
    // Nav light.
    ctx.fillStyle = side < 0 ? "#ff4444" : "#44ff88";
    ctx.beginPath(); ctx.arc(side * 198, 18, 4.5, 0, Math.PI * 2); ctx.fill();
  };
  wing(-1); wing(1);
  // Tailplane + fin (nearest the camera, so drawn over the fuselage rear).
  ctx.fillStyle = "#e8763a";
  ctx.beginPath();
  ctx.moveTo(-72, 74); ctx.lineTo(72, 74); ctx.lineTo(58, 96); ctx.lineTo(-58, 96);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(90,40,20,0.45)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#c94f30";
  ctx.beginPath();
  ctx.moveTo(-7, 96); ctx.lineTo(0, 34); ctx.lineTo(9, 96);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff3d6";
  ctx.font = "800 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("EV", 1, 82);
  // Fuselage tapering away to the nose.
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, "#d9c9a8");
  body.addColorStop(0.5, "#f7ecd4");
  body.addColorStop(1, "#cbb892");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.quadraticCurveTo(27, -104, 30, -40);
  ctx.quadraticCurveTo(31, 30, 17, 92);
  ctx.quadraticCurveTo(8, 104, 0, 104);
  ctx.quadraticCurveTo(-8, 104, -17, 92);
  ctx.quadraticCurveTo(-31, 30, -30, -40);
  ctx.quadraticCurveTo(-27, -104, 0, -118);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(90,60,30,0.4)"; ctx.lineWidth = 2; ctx.stroke();
  // Ember cheatline.
  ctx.fillStyle = "#e8542e";
  ctx.beginPath();
  ctx.moveTo(-29, 6); ctx.quadraticCurveTo(0, 20, 29, 6);
  ctx.lineTo(27, 24); ctx.quadraticCurveTo(0, 38, -27, 24);
  ctx.closePath(); ctx.fill();
  // Glass canopy with a sky reflection and the pilot's helmet.
  const glass = ctx.createLinearGradient(-16, -92, 16, -30);
  glass.addColorStop(0, "#bfe6f7");
  glass.addColorStop(0.5, "#4a90c4");
  glass.addColorStop(1, "#274b6e");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -58, 17, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(30,50,70,0.7)"; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = "#f2e3c8";
  ctx.beginPath(); ctx.arc(0, -46, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#c94f30";
  ctx.beginPath(); ctx.arc(0, -48, 8.5, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath(); ctx.ellipse(-6, -76, 4.5, 13, 0.35, 0, Math.PI * 2); ctx.fill();
  // Propeller blur disc at the nose.
  ctx.save();
  ctx.translate(0, -116);
  ctx.scale(1, 0.32);
  const blur = ctx.createRadialGradient(0, 0, 4, 0, 0, 62);
  blur.addColorStop(0, "rgba(60,50,44,0.10)");
  blur.addColorStop(0.8, `rgba(60,50,44,${0.10 + throttle * 0.16})`);
  blur.addColorStop(1, "rgba(60,50,44,0.02)");
  ctx.fillStyle = blur;
  ctx.beginPath(); ctx.arc(0, 0, 62, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(70,58,48,${0.25 + throttle * 0.3})`;
  ctx.lineWidth = 5;
  for (let i = 0; i < 3; i++) {
    const a = time * (14 + throttle * 40) + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
    ctx.lineTo(Math.cos(a) * 58, Math.sin(a) * 58);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "#8a4a2e";
  ctx.beginPath(); ctx.arc(0, -116, 7, 0, Math.PI * 2); ctx.fill();
  // Landing gear.
  if (gearDown) {
    ctx.strokeStyle = "#4a4238"; ctx.lineWidth = 5; ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 22, 34); ctx.lineTo(side * 44, 78); ctx.stroke();
      ctx.fillStyle = "#2c2c30";
      ctx.beginPath(); ctx.ellipse(side * 46, 86, 10, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#9aa0a8";
      ctx.beginPath(); ctx.arc(side * 46, 86, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Strobe.
  if ((time * 1.4) % 1 < 0.07) {
    const glow = ctx.createRadialGradient(0, 100, 0, 0, 100, 34);
    glow.addColorStop(0, "rgba(255,255,255,0.95)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 100, 34, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Ground shadow under the aircraft.
export function drawPlaneShadow(ctx, cam, plane) {
  const groundY = terrainHeight(plane.x, plane.z);
  const p = cam.project(plane.x, Math.max(groundY, 0.6) + 0.8, plane.z);
  if (!p) return;
  const agl = clamp(plane.y - groundY, 0, 500);
  const s = clamp(p.scale * 30, 4, 88) * (1 - agl / 1400);
  ctx.fillStyle = `rgba(20,34,24,${clamp(0.34 - agl / 1600, 0.05, 0.34)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, s, s * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
}

export { clamp, lerp, mix, css, onRunway, RINGS };
