import type { Category } from "./types";

/** Matchbox-label artwork, drawn once and used on web and in the mobile app. */
export const PALETTES = [
  { ground: "#e5391f", ray: "#f0563a", pop: "#ffc21a", ink: "#3b0d14", paper: "#fff3df" },
  { ground: "#00766c", ray: "#0c8c80", pop: "#ffb3c7", ink: "#032f33", paper: "#f3fff4" },
  { ground: "#ffb3c7", ray: "#ffc6d5", pop: "#e5391f", ink: "#4a1033", paper: "#ffffff" },
  { ground: "#2f45c5", ray: "#4259da", pop: "#ffc21a", ink: "#121a57", paper: "#f3f1ff" },
  { ground: "#ffc21a", ray: "#ffd04d", pop: "#2f45c5", ink: "#40210a", paper: "#fffaf0" },
  { ground: "#8a2f6b", ray: "#a0407f", pop: "#ff9a4d", ink: "#35092a", paper: "#fff0f6" },
] as const;
export const palette = (i: number) => PALETTES[Math.abs(i) % PALETTES.length]!;
type P = (typeof PALETTES)[number];

const MOTIFS: Record<Category, (p: P) => string> = {
  food: (p) => `<ellipse cx="100" cy="150" rx="52" ry="9" fill="${p.ink}" opacity=".35"/><path d="M134 88h12a19 19 0 0 1 0 38h-14" fill="none" stroke="${p.paper}" stroke-width="10"/><path d="M58 74h80l-8 66q-1 9-11 9H77q-10 0-11-9z" fill="${p.paper}"/><path d="M108 74h30l-8 66q-1 9-11 9h-17q8-34 6-75z" fill="${p.ink}" opacity=".16"/><ellipse cx="98" cy="74" rx="40" ry="10" fill="${p.pop}"/><ellipse cx="98" cy="75" rx="32" ry="6" fill="${p.ink}" opacity=".55"/><path d="M84 58q-9-10 0-19t0-17M106 58q-9-10 0-19t0-17" fill="none" stroke="${p.paper}" stroke-width="5" stroke-linecap="round"/>`,
  fashion: (p) => `<path d="M76 46 40 64l12 32 14-6v64h68V90l14 6 12-32-36-18q-24 20-48 0z" fill="${p.paper}"/><path d="M124 46 160 64l-12 32-14-6v64h-24q14-50 4-94 6-6 10-14z" fill="${p.ink}" opacity=".16"/><path d="M76 46q24 34 48 0" fill="none" stroke="${p.pop}" stroke-width="7"/><path d="M100 90l7 14 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2z" fill="${p.pop}"/>`,
  beauty: (p) => `<ellipse cx="100" cy="158" rx="42" ry="8" fill="${p.ink}" opacity=".35"/><rect x="86" y="34" width="28" height="30" rx="5" fill="${p.ink}"/><rect x="80" y="60" width="40" height="12" rx="4" fill="${p.pop}"/><path d="M78 72h44q14 10 14 28v46q0 12-12 12H76q-12 0-12-12v-46q0-18 14-28z" fill="${p.paper}"/><path d="M112 72h10q14 10 14 28v46q0 12-12 12h-14q10-44 2-86z" fill="${p.ink}" opacity=".16"/><path d="M100 98q18 22 0 36-18-14 0-36z" fill="${p.pop}"/>`,
  tech: (p) => `<path d="M54 116v-14a46 46 0 0 1 92 0v14" fill="none" stroke="${p.paper}" stroke-width="13"/><path d="M129 67a46 46 0 0 1 17 35v14" fill="none" stroke="${p.ink}" stroke-width="13" opacity=".18"/><rect x="42" y="104" width="32" height="50" rx="14" fill="${p.pop}"/><rect x="126" y="104" width="32" height="50" rx="14" fill="${p.pop}"/><rect x="66" y="108" width="12" height="42" rx="6" fill="${p.ink}"/><rect x="122" y="108" width="12" height="42" rx="6" fill="${p.ink}"/><path d="M92 112v26M100 104v42M108 114v22" stroke="${p.paper}" stroke-width="4" stroke-linecap="round"/>`,
  learning: (p) => `<path d="M36 62q36-14 64 6 28-20 64-6v82q-36-12-64 6-28-18-64-6z" fill="${p.paper}"/><path d="M100 68q28-20 64-6v82q-36-12-64 6z" fill="${p.ink}" opacity=".14"/><path d="M50 82q20-5 38 4M50 98q20-5 38 4M50 114q20-5 38 4" stroke="${p.ink}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M130 56v52l11-9 11 9V56q-12-3-22 0z" fill="${p.pop}"/>`,
  home: (p) => `<ellipse cx="100" cy="162" rx="38" ry="7" fill="${p.ink}" opacity=".35"/><path d="M100 118V62M100 96q-38 2-42-34 38-2 42 34zM100 82q2-36 42-38 0 36-42 38z" fill="${p.pop}" stroke="${p.ink}" stroke-width="4" stroke-linejoin="round"/><path d="M68 116h64l-8 40q-1 6-7 6H83q-6 0-7-6z" fill="${p.paper}"/><path d="M110 116h22l-8 40q-1 6-7 6h-14q8-22 7-46z" fill="${p.ink}" opacity=".16"/><rect x="62" y="110" width="76" height="13" rx="4" fill="${p.paper}"/>`,
  events: (p) => `<g transform="rotate(-14 100 100)"><path d="M36 68h128v20a12 12 0 0 0 0 24v20H36v-20a12 12 0 0 0 0-24z" fill="${p.paper}"/><path d="M126 68h38v20a12 12 0 0 0 0 24v20h-38z" fill="${p.pop}"/><path d="M126 72v56" stroke="${p.ink}" stroke-width="3" stroke-dasharray="5 6"/><path d="M80 78l7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2z" fill="${p.ink}"/></g>`,
  fitness: (p) => `<g transform="rotate(-20 100 100)"><rect x="40" y="93" width="120" height="14" rx="5" fill="${p.paper}"/><rect x="46" y="66" width="19" height="68" rx="7" fill="${p.pop}"/><rect x="135" y="66" width="19" height="68" rx="7" fill="${p.pop}"/><rect x="66" y="56" width="17" height="88" rx="7" fill="${p.paper}"/><rect x="117" y="56" width="17" height="88" rx="7" fill="${p.paper}"/><path d="M46 108h37v36H73q-7 0-7-10h-13q-7 0-7-7zM117 108h37v19q0 7-7 7h-13q0 10-7 10h-10z" fill="${p.ink}" opacity=".16"/></g>`,
};

/** An open matchbox: one match per place left, burnt ones for places taken. */
export function matchesSvg(left: number, slots: number): string {
  const n = Math.min(slots, 24), fresh = Math.min(n, Math.ceil((left / slots) * n)), gap = 336 / n, w = Math.min(9, gap * 0.52);
  let m = "";
  for (let i = 0; i < n; i++) {
    const x = 12 + gap * (i + 0.5), lean = ((i * 7) % 5) - 2;
    m += i < fresh
      ? `<g transform="rotate(${lean / 2} ${x.toFixed(1)} 90)"><rect x="${(x - w / 2).toFixed(1)}" y="26" width="${w.toFixed(1)}" height="66" fill="#f6d9a8"/><rect x="${x.toFixed(1)}" y="26" width="${(w / 2).toFixed(1)}" height="66" fill="#d9b478"/><ellipse cx="${x.toFixed(1)}" cy="23" rx="${(w * 0.8).toFixed(1)}" ry="${(w * 1.15).toFixed(1)}" fill="#e5391f"/><circle cx="${(x - w * 0.22).toFixed(1)}" cy="20" r="${(w * 0.22).toFixed(1)}" fill="#ff9d80"/></g>`
      : `<g transform="rotate(${lean * 3} ${x.toFixed(1)} 90)"><rect x="${(x - w / 2).toFixed(1)}" y="58" width="${w.toFixed(1)}" height="34" fill="#a98a66"/><rect x="${(x - w / 2).toFixed(1)}" y="46" width="${w.toFixed(1)}" height="18" rx="2" fill="#5a4a48"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 124"><path d="M4 52h352v62q0 6-6 6H10q-6 0-6-6z" fill="#8f6a3c"/>${m}<path d="M0 78h360v38q0 8-8 8H8q-8 0-8-8z" fill="#ffc21a"/><path d="M0 78h360v7H0z" fill="#ffd866"/><path d="M0 104h360v12q0 8-8 8H8q-8 0-8-8z" fill="#5b1a22"/></svg>`;
}

export function labelSvg(category: Category, paletteIndex: number): string {
  const p = palette(paletteIndex);
  let rays = "";
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8, b = a + Math.PI / 16;
    const pt = (t: number) => `${(100 + 170 * Math.cos(t)).toFixed(1)} ${(100 + 170 * Math.sin(t)).toFixed(1)}`;
    rays += `M100 100L${pt(a)}L${pt(b)}Z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${p.ground}"/><path d="${rays}" fill="${p.ray}"/><rect x="9" y="9" width="182" height="182" rx="9" fill="none" stroke="${p.paper}" stroke-width="2.5"/><rect x="14.5" y="14.5" width="171" height="171" rx="5" fill="none" stroke="${p.paper}" stroke-width="1"/>${(MOTIFS[category] ?? MOTIFS.events)(p)}</svg>`;
}
