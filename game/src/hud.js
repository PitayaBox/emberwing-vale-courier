// Lit instrument panel, flight tapes, compass, minimap and mission screens.
import { RINGS, DROP_ZONES, WORLD, riverX } from "./world.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const headingDeg = (h) => ((h * 180) / Math.PI % 360 + 360) % 360;
const pad3 = (n) => String(Math.round(n) % 360).padStart(3, "0");

function panel(ctx, x, y, w, h, r = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = "rgba(16,24,34,0.78)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,201,62,0.35)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

// One round gauge with a lit amber face, ticks, needle and digital readout.
export function drawGauge(ctx, cx, cy, r, label, valueText, frac, opts = {}) {
  const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
  face.addColorStop(0, "#3d4c5e");
  face.addColorStop(0.75, "#1d2836");
  face.addColorStop(1, "#10161f");
  ctx.fillStyle = "#0b0f16";
  ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,201,62,0.55)"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  if (opts.redFrom !== undefined) {
    ctx.strokeStyle = "#e8542e"; ctx.lineWidth = r * 0.1;
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.84, a0 + (a1 - a0) * opts.redFrom, a1); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,240,200,0.85)";
  for (let i = 0; i <= 10; i++) {
    const a = a0 + ((a1 - a0) * i) / 10;
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const na = a0 + (a1 - a0) * clamp(frac, 0, 1);
  ctx.strokeStyle = "#ffc93e"; ctx.lineWidth = 3; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  ctx.lineTo(cx + Math.cos(na) * r * 0.8, cy + Math.sin(na) * r * 0.8);
  ctx.stroke();
  ctx.fillStyle = "#f4efe2";
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2); ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd98a";
  ctx.font = `700 ${Math.max(9, r * 0.24)}px system-ui, sans-serif`;
  ctx.fillText(label, cx, cy + r * 0.46);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${Math.max(11, r * 0.34)}px system-ui, sans-serif`;
  ctx.fillText(valueText, cx, cy + r * 0.76);
}

// Artificial horizon: sky/ground ball that rolls and pitches with the plane.
export function drawAttitude(ctx, cx, cy, r, roll, pitch) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const off = clamp(pitch * r * 1.5, -r, r);
  ctx.fillStyle = "#3e7fc0";
  ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = "#8a6a44";
  ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, off); ctx.lineTo(r * 1.6, off); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1.4;
  for (const d of [-0.5, -0.25, 0.25, 0.5]) {
    ctx.beginPath(); ctx.moveTo(-r * 0.3, off + d * r); ctx.lineTo(r * 0.3, off + d * r); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,201,62,0.55)"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, r + 2, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = "#ffc93e"; ctx.lineWidth = 3.4; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = "#ffc93e";
  ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffd98a";
  ctx.font = `700 ${Math.max(9, r * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("ATTITUDE", cx, cy + r * 0.78);
}

function drawCompassStrip(ctx, w, heading) {
  const cw = Math.min(460, w * 0.42), x = w / 2 - cw / 2, y = 14;
  panel(ctx, x, y, cw, 44, 10);
  const deg = headingDeg(heading);
  const pxPerDeg = cw / 90;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, cw - 6, 38, 8); ctx.clip();
  ctx.textAlign = "center";
  for (let d = Math.floor(deg - 50); d <= deg + 50; d++) {
    const dd = ((d % 360) + 360) % 360;
    const px = w / 2 + (d - deg) * pxPerDeg;
    if (dd % 30 === 0) {
      const names = { 0: "N", 90: "E", 180: "S", 270: "W" };
      ctx.fillStyle = names[dd] ? "#ffc93e" : "#dfe9f2";
      ctx.font = `800 ${names[dd] ? 19 : 14}px system-ui, sans-serif`;
      ctx.fillText(names[dd] || pad3(dd), px, y + 27);
      ctx.fillRect(px - 1, y + 32, 2, 7);
    } else if (dd % 10 === 0) {
      ctx.fillStyle = "rgba(223,233,242,0.65)";
      ctx.fillRect(px - 0.8, y + 30, 1.6, 8);
    }
  }
  ctx.restore();
  ctx.fillStyle = "#ffc93e";
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 44); ctx.lineTo(w / 2 + 8, y + 44); ctx.lineTo(w / 2, y + 54);
  ctx.closePath(); ctx.fill();
  ctx.font = "800 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`HDG ${pad3(deg)}°`, w / 2, y + 72);
}

function drawTape(ctx, x, y, hgt, label, value, unit, step, fmt) {
  panel(ctx, x, y, 92, hgt, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, 86, hgt - 6, 8); ctx.clip();
  const pxPer = hgt / (step * 6);
  ctx.textAlign = "center";
  for (let v = Math.floor((value - step * 3.4) / step) * step; v <= value + step * 3.4; v += step) {
    if (v < 0) continue;
    const py = y + hgt / 2 - (v - value) * pxPer;
    ctx.fillStyle = "rgba(223,233,242,0.9)";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText(fmt(v), x + 46, py + 4);
    ctx.fillRect(x + 8, py - 0.8, 12, 1.6);
    ctx.fillRect(x + 72, py - 0.8, 12, 1.6);
  }
  ctx.restore();
  ctx.fillStyle = "#ffc93e";
  ctx.beginPath(); ctx.roundRect(x + 10, y + hgt / 2 - 17, 72, 34, 7); ctx.fill();
  ctx.fillStyle = "#1a1408";
  ctx.font = "900 19px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(fmt(value), x + 46, y + hgt / 2 + 7);
  ctx.fillStyle = "#ffd98a";
  ctx.font = "800 12px system-ui, sans-serif";
  ctx.fillText(`${label} ${unit}`, x + 46, y - 8);
}

function drawMinimap(ctx, x, y, size, game) {
  panel(ctx, x, y, size, size, 12);
  const scale = size / 6200;
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + size / 2 + wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10); ctx.clip();
  ctx.fillStyle = "#274b38";
  ctx.fillRect(x, y, size, size);
  // River.
  ctx.strokeStyle = "#4a90c4"; ctx.lineWidth = 5; ctx.beginPath();
  for (let z = -3100; z <= 3100; z += 120) {
    const px = mx(riverX(z)), py = mz(z);
    z === -3100 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Lake.
  ctx.fillStyle = "#4a90c4";
  ctx.beginPath(); ctx.arc(mx(WORLD.lake.x), mz(WORLD.lake.z), WORLD.lake.radius * scale, 0, Math.PI * 2); ctx.fill();
  // Runway.
  ctx.fillStyle = "#e8e4d8";
  ctx.fillRect(mx(-32), mz(-490), 64 * scale + 2, 980 * scale);
  // Course line + rings.
  ctx.strokeStyle = "rgba(255,201,62,0.55)"; ctx.lineWidth = 1.6; ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(0));
  for (const r of RINGS) ctx.lineTo(mx(r.x), mz(r.z));
  ctx.lineTo(mx(0), mz(300));
  ctx.stroke();
  ctx.setLineDash([]);
  RINGS.forEach((r, i) => {
    ctx.fillStyle = i < game.nextRing ? "#59e08a" : i === game.nextRing ? "#ffc93e" : "#39d5e8";
    ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), i === game.nextRing ? 6 : 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#10202e";
    ctx.font = "800 8px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(String(i + 1), mx(r.x), mz(r.z) + 3);
  });
  DROP_ZONES.forEach((zone, i) => {
    ctx.fillStyle = game.delivered[i] ? "#59e08a" : "#ff8c3c";
    ctx.font = "13px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("✉", mx(zone.x), mz(zone.z) + 4);
  });
  // Plane arrow.
  const p = game.plane;
  ctx.save();
  ctx.translate(mx(p.x), mz(p.z));
  ctx.rotate(p.heading);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#c94f30"; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#ffc93e";
  ctx.font = "800 13px system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("N", x + size / 2, y + 17);
  ctx.restore();
}

export function drawHud(ctx, w, h, game, time) {
  const p = game.plane;
  const knots = p.speed * 1.944;
  const feet = Math.max(0, p.y) * 3.281;
  drawCompassStrip(ctx, w, p.heading);
  drawTape(ctx, 18, h * 0.30, h * 0.34, "SPEED", knots, "KT", 20, (v) => String(Math.round(v)));
  drawTape(ctx, w - 110, h * 0.30, h * 0.34, "ALTITUDE", feet, "FT", 200, (v) => String(Math.round(v)));
  // Mission card, top-left.
  panel(ctx, 18, 14, 300, 104, 12);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffc93e";
  ctx.font = "900 17px system-ui, sans-serif";
  ctx.fillText("EMBERWING VALE COURIER", 34, 40);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 15px system-ui, sans-serif";
  const objective = game.nextRing < RINGS.length
    ? `Gate ${game.nextRing + 1}/8 · ${RINGS[game.nextRing].label}`
    : "All gates flown — land on runway 36";
  ctx.fillText(objective, 34, 64);
  ctx.fillStyle = "#bcd2e4";
  ctx.font = "600 13.5px system-ui, sans-serif";
  const mm = String(Math.floor(game.elapsed / 60)).padStart(2, "0");
  const ss = String(Math.floor(game.elapsed % 60)).padStart(2, "0");
  ctx.fillText(`Score ${game.score}   Mail ${game.delivered.filter(Boolean).length}/3   Time ${mm}:${ss}`, 34, 86);
  ctx.fillText(`Wind ${game.windDir} ${Math.round(game.windSpeed * 1.944)} kt   ${game.camera === "cockpit" ? "COCKPIT" : "CHASE"} view`, 34, 106);
  // Objective arrow + distance under the compass.
  const target = game.nextRing < RINGS.length ? RINGS[game.nextRing] : { x: 0, y: 60, z: 420 };
  const bearing = Math.atan2(target.x - p.x, -(target.z - p.z));
  let rel = bearing - p.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const dist = Math.hypot(target.x - p.x, target.z - p.z);
  ctx.save();
  ctx.translate(w / 2, 104);
  ctx.rotate(rel);
  ctx.fillStyle = "#ffc93e";
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(8, 8); ctx.lineTo(0, 3); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 14px system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText(`${(dist / 1000).toFixed(1)} km`, w / 2, 140);
  // Bottom instrument panel (chase view) — lit gauges always in frame.
  if (game.camera !== "cockpit") {
    const pw = Math.min(640, w * 0.58), px = w / 2 - pw / 2, py = h - 128;
    panel(ctx, px, py, pw, 114, 16);
    const r = 46, gap = pw / 5;
    drawGauge(ctx, px + gap * 0.5, py + 57, r, "AIRSPEED KT", String(Math.round(knots)), knots / 220, { redFrom: 0.82 });
    drawAttitude(ctx, px + gap * 1.5, py + 57, r, p.roll, p.pitch);
    drawGauge(ctx, px + gap * 2.5, py + 57, r, "ALTITUDE FT", String(Math.round(feet)), (feet % 1000) / 1000);
    drawGauge(ctx, px + gap * 3.5, py + 57, r, "HEADING", `${pad3(headingDeg(p.heading))}°`, headingDeg(p.heading) / 360);
    drawGauge(ctx, px + gap * 4.5, py + 57, r, "FUEL", `${Math.round(game.fuel)}%`, game.fuel / 100);
    // Throttle + damage bars flanking the panel.
    drawBar(ctx, px - 118, py + 22, 100, "THROTTLE", p.throttle, "#ffc93e");
    drawBar(ctx, px + pw + 18, py + 22, 100, "AIRFRAME", 1 - game.damage / 100, game.damage > 60 ? "#e8542e" : "#59e08a");
  }
  drawMinimap(ctx, w - 196, h - 196, 178, game);
  // Centre message.
  if (game.message && time < game.messageUntil) {
    ctx.font = "900 30px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 6; ctx.strokeStyle = "rgba(16,24,34,0.75)";
    ctx.strokeText(game.message, w / 2, h * 0.22);
    ctx.fillStyle = "#ffc93e";
    ctx.fillText(game.message, w / 2, h * 0.22);
    if (game.subMessage) {
      ctx.font = "700 17px system-ui, sans-serif";
      ctx.lineWidth = 4;
      ctx.strokeText(game.subMessage, w / 2, h * 0.22 + 32);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(game.subMessage, w / 2, h * 0.22 + 32);
    }
  }
  // Stall / warning ribbon.
  const warn = game.fuel <= 0 ? "FUEL EMPTY — GLIDE HOME" : p.speed < 26 && !p.onGround ? "STALL — NOSE DOWN, ADD POWER" : game.damage > 75 ? "AIRFRAME CRITICAL — LAND NOW" : null;
  if (warn && Math.floor(time * 2.4) % 2 === 0) {
    ctx.font = "900 19px system-ui, sans-serif"; ctx.textAlign = "center";
    const tw = ctx.measureText(warn).width + 36;
    ctx.fillStyle = "rgba(160,32,18,0.88)";
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2, h * 0.30, tw, 36, 9); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(warn, w / 2, h * 0.30 + 25);
  }
  // Controls hint, bottom-left.
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.fillText("Mouse / WASD fly · Shift/Ctrl throttle · F drop mail · C camera · R restart", 18, h - 16);
}

function drawBar(ctx, x, y, w, label, frac, color) {
  panel(ctx, x, y - 8, w, 52, 9);
  ctx.fillStyle = "#ffd98a";
  ctx.font = "800 11px system-ui, sans-serif"; ctx.textAlign = "left";
  ctx.fillText(label, x + 10, y + 8);
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath(); ctx.roundRect(x + 10, y + 16, w - 20, 12, 6); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x + 10, y + 16, (w - 20) * clamp(frac, 0, 1), 12, 6); ctx.fill();
}

// Cockpit overlay: dashboard, glareshield, pillars and the nose ahead.
export function drawCockpit(ctx, w, h, game, time) {
  const p = game.plane;
  const dashY = h * 0.66;
  // Side pillars + roof.
  ctx.fillStyle = "#232b36";
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.10, 0); ctx.lineTo(w * 0.16, dashY); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w * 0.90, 0); ctx.lineTo(w * 0.84, dashY); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.fillStyle = "rgba(255,201,62,0.5)";
  ctx.fillRect(w * 0.10, 0, 2.5, dashY * 0.9);
  ctx.fillRect(w * 0.90 - 2.5, 0, 2.5, dashY * 0.9);
  // Nose + prop blur.
  const nose = ctx.createLinearGradient(w / 2 - 90, dashY, w / 2 + 90, dashY);
  nose.addColorStop(0, "#c94f30"); nose.addColorStop(0.5, "#f2e3c8"); nose.addColorStop(1, "#c94f30");
  ctx.fillStyle = nose;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 118, h);
  ctx.quadraticCurveTo(w / 2 - 70, dashY - 8, w / 2, dashY - 22);
  ctx.quadraticCurveTo(w / 2 + 70, dashY - 8, w / 2 + 118, h);
  ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.translate(w / 2, dashY - 30);
  ctx.scale(1, 0.30);
  ctx.strokeStyle = `rgba(60,50,44,${0.20 + p.throttle * 0.25})`;
  ctx.lineWidth = 7;
  for (let i = 0; i < 3; i++) {
    const a = time * (16 + p.throttle * 42) + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
    ctx.lineTo(Math.cos(a) * 190, Math.sin(a) * 190);
    ctx.stroke();
  }
  ctx.restore();
  // Dashboard.
  const dash = ctx.createLinearGradient(0, dashY, 0, h);
  dash.addColorStop(0, "#2c3644"); dash.addColorStop(1, "#141a24");
  ctx.fillStyle = dash;
  ctx.beginPath();
  ctx.moveTo(w * 0.05, h);
  ctx.lineTo(w * 0.13, dashY + 26);
  ctx.quadraticCurveTo(w / 2, dashY - 26, w * 0.87, dashY + 26);
  ctx.lineTo(w * 0.95, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(255,201,62,0.4)"; ctx.lineWidth = 2; ctx.stroke();
  const knots = p.speed * 1.944, feet = Math.max(0, p.y) * 3.281;
  const r = Math.min(64, h * 0.088), cy = dashY + (h - dashY) * 0.52, gap = w * 0.115;
  drawGauge(ctx, w / 2 - gap * 2, cy, r, "AIRSPEED KT", String(Math.round(knots)), knots / 220, { redFrom: 0.82 });
  drawAttitude(ctx, w / 2 - gap, cy, r, p.roll, p.pitch);
  drawGauge(ctx, w / 2, cy, r, "ALTITUDE FT", String(Math.round(feet)), (feet % 1000) / 1000);
  drawGauge(ctx, w / 2 + gap, cy, r, "HEADING", `${pad3(headingDeg(p.heading))}°`, headingDeg(p.heading) / 360);
  drawGauge(ctx, w / 2 + gap * 2, cy, r, "FUEL", `${Math.round(game.fuel)}%`, game.fuel / 100);
  // Yoke.
  ctx.save();
  ctx.translate(w / 2, h - 26);
  ctx.rotate(p.roll * 0.8);
  ctx.strokeStyle = "#0d1118"; ctx.lineWidth = 13; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(0, 6, 56, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.strokeStyle = "#3a4656"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 6, 56, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.restore();
}

function centreCard(ctx, w, h, title, lines, accent = "#ffc93e") {
  const cw = Math.min(680, w * 0.72), ch = 120 + lines.length * 34;
  const x = w / 2 - cw / 2, y = h / 2 - ch / 2;
  ctx.fillStyle = "rgba(10,16,24,0.62)";
  ctx.fillRect(0, 0, w, h);
  panel(ctx, x, y, cw, ch, 20);
  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.fillText(title, w / 2, y + 68);
  ctx.fillStyle = "#ffffff";
  lines.forEach((line, i) => {
    ctx.font = line.startsWith("**") ? "800 20px system-ui, sans-serif" : "600 18px system-ui, sans-serif";
    ctx.fillText(line.replace(/^\*\*/, ""), w / 2, y + 118 + i * 34);
  });
}

export function drawTitle(ctx, w, h) {
  centreCard(ctx, w, h, "EMBERWING VALE", [
    "**Courier of the eight gates",
    "Take off north, thread every gold gate in order,",
    "drop mail over the orange villages (F), then land home.",
    "Mouse or WASD / arrows to fly · Shift / Ctrl throttle",
    "Space airbrake · C cockpit · P pause · M sound",
    "**Press ENTER or click to start the engine",
  ]);
}

export function drawEnd(ctx, w, h, game) {
  if (game.state === "won") {
    centreCard(ctx, w, h, "DELIVERY COMPLETE", [
      `**Grade ${game.grade} · Score ${game.score}`,
      `Gates ${game.nextRing}/8 · Mail ${game.delivered.filter(Boolean).length}/3 · Fuel left ${Math.round(game.fuel)}%`,
      `Airframe ${Math.round(100 - game.damage)}% · Time ${Math.floor(game.elapsed / 60)}:${String(Math.floor(game.elapsed % 60)).padStart(2, "0")}`,
      "**Press R to fly the vale again",
    ], "#59e08a");
  } else if (game.state === "crashed") {
    centreCard(ctx, w, h, "DOWN IN THE VALE", [
      game.crashReason || "The vale wins this round.",
      `Score ${game.score} · Gates ${game.nextRing}/8 · Mail ${game.delivered.filter(Boolean).length}/3`,
      "**Press R to try again",
    ], "#e8542e");
  } else if (game.state === "paused") {
    centreCard(ctx, w, h, "PAUSED", ["**Press P to keep flying", "R restarts the sortie"]);
  }
}
