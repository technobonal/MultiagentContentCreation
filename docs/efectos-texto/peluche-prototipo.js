// Prototipo: letras de peluche con hebras dibujadas en canvas (determinista por semilla).
function rng(semilla) { let a = semilla >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Ruido de valor suave para el campo de peinado.
function ruido2(semilla) {
  const r = rng(semilla), T = 256, g = Array.from({ length: T * T }, r);
  const v = (x, y) => g[((y & 255) * T) + (x & 255)];
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = s(x - xi), yf = s(y - yi);
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf; };
}
// Distancia al borde (chamfer 3-4) dentro de la máscara.
function distancia(m, W, H) {
  const INF = 1e9, d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = m[i] ? INF : 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], d[i - 1] + 3, d[i - W] + 3, d[i - W - 1] + 4, d[i - W + 1] + 4); }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) { const i = y * W + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], d[i + 1] + 3, d[i + W] + 3, d[i + W + 1] + 4, d[i + W - 1] + 4); }
  for (let i = 0; i < W * H; i++) d[i] /= 3;
  return d;
}
function mezclar(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
export function dibujarPeluche(lienzo, texto, op) {
  const { fuente, tam, color, oscuro, claro, largo, densidad, grosor, semilla } = op;
  const W = lienzo.width, H = lienzo.height, ctx = lienzo.getContext("2d");
  // 1. máscara de la palabra
  const m0 = document.createElement("canvas"); m0.width = W; m0.height = H; const c0 = m0.getContext("2d", { willReadFrequently: true });
  c0.font = `700 ${tam}px ${fuente}`; c0.textAlign = "center"; c0.textBaseline = "middle"; c0.fillText(texto, W / 2, H / 2);
  const px = c0.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) m[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  const d = distancia(m, W, H);
  const R = tam * 0.11; // radio del "almohadón": a esta distancia del borde la superficie llega arriba
  const alto = (i) => { const t = Math.min(d[i] / R, 1); return Math.sqrt(1 - (1 - t) * (1 - t)); };
  const r = rng(semilla), peine = ruido2(semilla + 1);
  const L = [-0.55, -0.65, 0.52]; // luz arriba a la izquierda, algo de frente
  const ln = Math.hypot(...L); L[0] /= ln; L[1] /= ln; L[2] /= ln;
  // 2. sombra y base oscura (tapa los huecos entre hebras)
  ctx.save(); ctx.filter = `blur(${tam * 0.03}px)`; ctx.globalAlpha = 0.6; ctx.drawImage(m0, 0, tam * 0.04); ctx.restore();
  const base = c0.getImageData(0, 0, W, H);
  for (let i = 0; i < W * H; i++) if (m[i]) { const k = 0.25 + 0.6 * alto(i); base.data[i * 4] = oscuro[0] + (color[0] - oscuro[0]) * k; base.data[i * 4 + 1] = oscuro[1] + (color[1] - oscuro[1]) * k; base.data[i * 4 + 2] = oscuro[2] + (color[2] - oscuro[2]) * k; }
  const mb = document.createElement("canvas"); mb.width = W; mb.height = H; mb.getContext("2d").putImageData(base, 0, 0);
  ctx.drawImage(mb, 0, 0);
  // 3. hebras: raíces dentro de la máscara; ordenadas de abajo hacia arriba (las de la cima tapan)
  const hebras = [];
  const total = Math.round(m.reduce((a, b) => a + b, 0) * densidad);
  let intentos = 0;
  while (hebras.length < total && intentos < total * 6) { intentos++;
    const x = r() * W, y = r() * H, i = (y | 0) * W + (x | 0); if (!m[i]) continue;
    const h = alto(i);
    // normal de la superficie por diferencias del alto
    const hx = alto(i + 1) - alto(i - 1), hy = alto(i + W) - alto(i - W);
    let nx = -hx * R * 0.5, ny = -hy * R * 0.5, nz = 1; const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
    const luz = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    // dirección: en el borde, hacia afuera; adentro, peinada por el ruido con caída hacia abajo
    const ang = peine(x / 60, y / 60) * Math.PI * 2;
    let dx = Math.cos(ang) * 0.6, dy = Math.sin(ang) * 0.6 + 0.5;
    const afuera = 1 - h; const ox = -hx, oy = -hy, on = Math.hypot(ox, oy) || 1;
    dx = dx * (1 - afuera) + (ox / on) * afuera * 1.1; dy = dy * (1 - afuera) + (oy / on) * afuera * 1.1;
    const dn = Math.hypot(dx, dy) || 1; dx /= dn; dy /= dn;
    const len = largo * (0.6 + r() * 0.8) * (0.85 + 0.25 * afuera);
    hebras.push({ x, y, dx, dy, len, h, luz, curva: (r() - 0.5) * 0.9, k: r() });
  }
  hebras.sort((a, b) => a.h - b.h);
  ctx.lineCap = "round";
  for (const s of hebras) {
    const sombra = 0.12 + 0.95 * Math.pow(s.luz, 1.3) * (0.45 + 0.55 * s.h);
    const raiz = mezclar(oscuro, color, Math.min(1, sombra * 0.9));
    const punta = mezclar(color, claro, Math.min(1, Math.max(0, sombra - 0.35) * 1.4 + s.k * 0.15));
    const ex = s.x + s.dx * s.len, ey = s.y + s.dy * s.len;
    const cx = (s.x + ex) / 2 - s.dy * s.len * s.curva, cy = (s.y + ey) / 2 + s.dx * s.len * s.curva;
    const g = ctx.createLinearGradient(s.x, s.y, ex, ey);
    g.addColorStop(0, `rgb(${raiz.map(Math.round)})`); g.addColorStop(1, `rgba(${punta.map(Math.round)},.75)`);
    ctx.strokeStyle = g; ctx.lineWidth = grosor * (0.7 + s.k * 0.6);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
  }
  return hebras.length;
}
