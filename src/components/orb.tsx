"use client";
import { useEffect, useRef } from "react";

/** Светящийся шар: общий ИИ команды. Пока Claude работает, он вращается быстрее и по связям бегут импульсы. */
export function Orb({ active }: { active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const busy = useRef(active);
  useEffect(() => { busy.current = active; }, [active]);

  useEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const N = 300;
    const pts = Array.from({ length: N }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963 + Math.sin(i * 12.9) * 0.16;
      return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, big: i % 13 === 0 };
    });
    const edges: [number, number][] = [];
    pts.forEach((p, i) => pts
      .map((q, j) => ({ j, d: (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 }))
      .filter((o) => o.j > i).sort((a, b) => a.d - b.d).slice(0, 3)
      .forEach((o) => { if (o.d < 0.12) edges.push([i, o.j]); }));
    const stars = Array.from({ length: 70 }, (_, i) => ({ x: (Math.sin(i * 91.7) + 1) / 2, y: (Math.sin(i * 47.3 + 2) + 1) / 2, s: 0.4 + ((i * 7) % 10) / 9, p: i }));
    const pulses = Array.from({ length: 16 }, (_, i) => ({ e: (i * 37) % edges.length, t: i / 16 }));
    const mix = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t < 0.5 ? [79 - 40 * t, 220 - 160 * t, 250] : [59 + 200 * (t - 0.5), 140 - 40 * (t - 0.5), 250]; };

    let w = 0, h = 0, raf = 0, spin = 0.6, speed = 0.1, last = performance.now(), visible = true;
    const size = () => {
      const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio);
      w = r.width; h = r.height; canvas.width = w * d; canvas.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      if (still) draw(0);
    };
    const glow = (x: number, y: number, r: number, c: string, sy = 1) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(1, sy);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, c); gr.addColorStop(1, "transparent");
      ctx.fillStyle = gr; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
    };
    function draw(now: number) {
      const t = now / 1000, R = Math.min(w * 0.32, h * 0.36), cx = w / 2, cy = h * 0.435, floor = cy + R * 1.3;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (const s of stars) { ctx.fillStyle = `rgba(170,200,255,${0.25 + 0.3 * Math.sin(t * 0.8 + s.p)})`; ctx.fillRect(s.x * w, s.y * h, s.s, s.s); }
      glow(cx - R * 0.45, cy - R * 0.2, R * 1.35, "rgba(30,120,255,.34)");
      glow(cx + R * 0.5, cy + R * 0.3, R * 1.25, "rgba(130,60,255,.34)");

      // Круги на площадке и луч под шаром.
      glow(cx, floor, R * 1.5, "rgba(70,90,255,.42)", 0.22);
      for (let i = 0; i < 4; i++) {
        const k = (i + ((t * 0.25) % 1)) / 4;
        ctx.strokeStyle = `rgba(110,170,255,${0.6 * (1 - k)})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(cx, floor, R * (0.12 + k * 1.2), R * (0.02 + k * 0.17), 0, 0, 7); ctx.stroke();
      }
      const beam = ctx.createLinearGradient(0, cy + R * 0.7, 0, floor);
      beam.addColorStop(0, "rgba(120,110,255,.12)"); beam.addColorStop(0.7, "rgba(170,130,255,.6)"); beam.addColorStop(1, "rgba(235,225,255,1)");
      ctx.strokeStyle = beam; ctx.lineWidth = 0.9;
      for (let i = -7; i <= 7; i++) {
        const k = i / 7.4, y0 = cy + R * Math.sqrt(1 - (k * 0.72) ** 2);
        ctx.beginPath(); ctx.moveTo(cx + k * R * 0.72, y0); ctx.quadraticCurveTo(cx + k * R * 0.1, cy + R * 1.04, cx + k * 1.5, floor); ctx.stroke();
      }
      glow(cx, cy + R * 1.04, R * 0.32, "rgba(185,130,255,.75)", 0.55);
      glow(cx, floor, R * 0.2, "rgba(235,225,255,.95)", 0.5);

      const cs = Math.cos(spin), sn = Math.sin(spin), ct = Math.cos(0.32), st = Math.sin(0.32);
      const q = pts.map((p) => {
        const x = p.x * cs + p.z * sn, z0 = -p.x * sn + p.z * cs, y = p.y * ct - z0 * st, z = p.y * st + z0 * ct, f = 1 / (1 - z * 0.16);
        return { x: cx + x * R * f, y: cy + y * R * f, z, k: (x + y * 0.5 + 1) / 2, big: p.big };
      });
      orbit(t, false);
      for (const [a, b] of edges) {
        const p = q[a]!, o = q[b]!, z = (p.z + o.z) / 2, c = mix((p.k + o.k) / 2);
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.13 + 0.55 * ((z + 1) / 2) ** 1.6})`; ctx.lineWidth = z > 0.3 ? 1.1 : 0.7;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(o.x, o.y); ctx.stroke();
      }
      for (const p of q) {
        const c = mix(p.k), a = 0.25 + 0.75 * ((p.z + 1) / 2);
        ctx.fillStyle = `rgba(${c[0]! + 70},${c[1]! + 40},255,${a})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, (p.big ? 2.1 : 1.1) * (0.6 + a * 0.5), 0, 7); ctx.fill();
        if (p.big && p.z > 0) glow(p.x, p.y, 13, `rgba(${c[0]},${c[1]},255,.75)`);
      }
      if (busy.current) for (const u of pulses) {
        const e = edges[u.e]!, a = q[e[0]]!, b = q[e[1]]!;
        glow(a.x + (b.x - a.x) * u.t, a.y + (b.y - a.y) * u.t, 12, "rgba(190,245,255,.95)");
        u.t += 0.03; if (u.t > 1) { u.t = 0; u.e = (u.e * 7 + 31) % edges.length; }
      }
      const rim = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 1.12);
      rim.addColorStop(0, "transparent"); rim.addColorStop(0.62, "rgba(70,130,255,.42)"); rim.addColorStop(0.68, "rgba(110,150,255,.3)"); rim.addColorStop(1, "transparent");
      ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, 7); ctx.fill();
      orbit(t, true);
      ctx.globalCompositeOperation = "source-over";

      function orbit(time: number, front: boolean) {
        for (const o of [{ a: 1.36, b: 0.36, r: 0.36, c: "150,110,255", v: 0.3 }, { a: 1.28, b: 0.5, r: -0.5, c: "80,190,255", v: -0.22 }]) {
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(o.r);
          ctx.strokeStyle = `rgba(${o.c},${front ? 0.95 : 0.28})`; ctx.lineWidth = front ? 1.8 : 1;
          ctx.shadowColor = `rgb(${o.c})`; ctx.shadowBlur = front ? 10 : 0;
          ctx.beginPath(); ctx.ellipse(0, 0, R * o.a, R * o.b, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); ctx.stroke();
          ctx.shadowBlur = 0;
          for (let i = 0; i < 2; i++) {
            const a = time * o.v + i * 2.5, y = Math.sin(a);
            if (y > 0 !== front) continue;
            const x = Math.cos(a) * R * o.a, rr = R * (i ? 0.045 : 0.085);
            const gr = ctx.createRadialGradient(x - rr * 0.4, y * R * o.b - rr * 0.4, 0, x, y * R * o.b, rr);
            gr.addColorStop(0, "rgba(225,245,255,.95)"); gr.addColorStop(0.4, `rgba(${o.c},.5)`); gr.addColorStop(0.85, "rgba(30,50,160,.3)"); gr.addColorStop(1, `rgba(${o.c},.9)`);
            ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y * R * o.b, rr, 0, 7); ctx.fill();
          }
          ctx.restore();
        }
      }
    }
    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      speed += ((busy.current ? 0.55 : 0.1) - speed) * dt * 1.5;
      spin += speed * dt;
      draw(now);
      if (visible) raf = requestAnimationFrame(frame);
    };
    const ro = new ResizeObserver(size); ro.observe(canvas); size();
    const io = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; if (visible && !raf && !still) raf = requestAnimationFrame(frame); }); io.observe(canvas);
    return () => { cancelAnimationFrame(raf); visible = false; ro.disconnect(); io.disconnect(); };
  }, []);
  return <canvas ref={ref} className="orb" role="img" aria-label={active ? "Claude работает" : "Claude свободен"} />;
}

export function Robot() {
  return (
    <svg className="robot" viewBox="0 0 220 220" aria-hidden="true">
      <defs>
        <radialGradient id="rb-shell" cx=".35" cy=".2" r="1"><stop offset="0" stopColor="#9fb4ff" /><stop offset=".25" stopColor="#4a5cb8" /><stop offset=".65" stopColor="#1b2358" /><stop offset="1" stopColor="#0a0e2b" /></radialGradient>
        <radialGradient id="rb-face" cx=".4" cy=".2" r="1"><stop offset="0" stopColor="#1c2757" /><stop offset=".6" stopColor="#070b20" /><stop offset="1" stopColor="#03050f" /></radialGradient>
        <linearGradient id="rb-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8fe9ff" /><stop offset=".5" stopColor="#4a68ff" stopOpacity=".3" /><stop offset="1" stopColor="#b48cff" /></linearGradient>
        <filter id="rb-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      <path d="M52 220c0-34 22-52 58-52s58 18 58 52z" fill="url(#rb-shell)" stroke="url(#rb-rim)" strokeWidth="1.5" />
      <path d="M84 168c6 12 46 12 52 0" fill="none" stroke="#7fb9ff" strokeOpacity=".6" strokeWidth="2" />
      <circle cx="110" cy="198" r="5" fill="#7ff2ff" /><circle cx="110" cy="198" r="9" fill="#4fe3f0" filter="url(#rb-glow)" />
      <rect x="92" y="148" width="36" height="22" rx="8" fill="#0d1333" stroke="#4a68c8" />
      <path d="M110 36V18" stroke="#7d93e8" strokeWidth="4" /><circle cx="110" cy="13" r="7" fill="#8ff0ff" /><circle cx="110" cy="13" r="10" fill="#4fe3f0" filter="url(#rb-glow)" />
      <rect x="18" y="76" width="22" height="46" rx="11" fill="url(#rb-shell)" stroke="url(#rb-rim)" /><rect x="180" y="76" width="22" height="46" rx="11" fill="url(#rb-shell)" stroke="url(#rb-rim)" />
      <rect x="30" y="34" width="160" height="126" rx="60" fill="url(#rb-shell)" stroke="url(#rb-rim)" strokeWidth="2" />
      <rect x="46" y="56" width="128" height="86" rx="42" fill="url(#rb-face)" stroke="#5f7cff" strokeOpacity=".5" />
      <path d="M62 78c10-12 30-16 52-15" fill="none" stroke="#c9dcff" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" />
      <g className="robot-eyes"><g filter="url(#rb-glow)" fill="#4fe3f0"><rect x="72" y="84" width="20" height="32" rx="10" /><rect x="128" y="84" width="20" height="32" rx="10" /></g><g fill="#9ff8ff"><rect x="74" y="86" width="16" height="28" rx="8" /><rect x="130" y="86" width="16" height="28" rx="8" /></g></g>
    </svg>
  );
}
