/**
 * Stand-in pieces for Fade's temple look, drawn by hand until the painted art
 * arrives: crossed fire swords (X), a water serpent (O), and the cracks that
 * show which mark vanishes next. Each is drawn around 0,0 in a 130-unit square.
 */
export const PIECE_DEFS = `<svg width="0" height="0" class="ttt-defs" aria-hidden="true"><defs>
      <linearGradient id="ttt-fl" x2="0" y1="1" y2="0"><stop offset="0" stop-color="#fff3a8"/><stop offset=".4" stop-color="#ffb02e"/><stop offset="1" stop-color="#e2380d"/></linearGradient>
      <linearGradient id="ttt-sn" x2="1" y2="1"><stop offset="0" stop-color="#8ef5e2"/><stop offset=".5" stop-color="#1fa9b5"/><stop offset="1" stop-color="#0d4f74"/></linearGradient>
      <radialGradient id="ttt-gl"><stop offset="0" stop-color="#ffb347" stop-opacity=".6"/><stop offset="1" stop-color="#ff7a1c" stop-opacity="0"/></radialGradient>
      <radialGradient id="ttt-gw"><stop offset="0" stop-color="#48e6dc" stop-opacity=".45"/><stop offset="1" stop-color="#1fa9b5" stop-opacity="0"/></radialGradient></defs></svg>`;

const piece = (art: string): string => `<svg viewBox="-68 -68 136 136" aria-hidden="true">${art}</svg>`;

const SWORDS = `<circle r="84" fill="url(#ttt-gl)"/><g transform="rotate(45)"><g transform="translate(0 -14) scale(0.62)"><g><path d="M0 0C-34-10-30-48-10-66-10-46 2-50 2-86 26-62 36-22 0 0z" fill="url(#ttt-fl)"/><path d="M0-4C-14-12-12-30-2-42 0-30 14-20 0-4z" fill="#fff6c9"/></g></g></g><g transform="rotate(-45)"><g transform="translate(0 -14) scale(0.62)"><g><path d="M0 0C-34-10-30-48-10-66-10-46 2-50 2-86 26-62 36-22 0 0z" fill="url(#ttt-fl)"/><path d="M0-4C-14-12-12-30-2-42 0-30 14-20 0-4z" fill="#fff6c9"/></g></g></g><g transform="rotate(45)"><path d="M-7 26V-46L0-62 7-46V26z" fill="#f7efe0" stroke="#4a1a08" stroke-width="4"/><path d="M0 24V-52" stroke="#ff8a24" stroke-width="5"/><path d="M-22 26q22-10 44 0l-3 9h-38z" fill="#e0a53a" stroke="#4a2408" stroke-width="3.5"/><path d="M-6 35h12v18H-6z" fill="#7a2f16" stroke="#4a2408" stroke-width="3"/><circle cy="56" r="8" fill="#ffcf5c" stroke="#4a2408" stroke-width="3"/></g><g transform="rotate(-45)"><path d="M-7 26V-46L0-62 7-46V26z" fill="#f7efe0" stroke="#4a1a08" stroke-width="4"/><path d="M0 24V-52" stroke="#ff8a24" stroke-width="5"/><path d="M-22 26q22-10 44 0l-3 9h-38z" fill="#e0a53a" stroke="#4a2408" stroke-width="3.5"/><path d="M-6 35h12v18H-6z" fill="#7a2f16" stroke="#4a2408" stroke-width="3"/><circle cy="56" r="8" fill="#ffcf5c" stroke="#4a2408" stroke-width="3"/></g><g transform="translate(0 -8) scale(0.42)"><g><path d="M0 0C-34-10-30-48-10-66-10-46 2-50 2-86 26-62 36-22 0 0z" fill="url(#ttt-fl)"/><path d="M0-4C-14-12-12-30-2-42 0-30 14-20 0-4z" fill="#fff6c9"/></g></g>`;

const SERPENT = `<circle r="80" fill="url(#ttt-gw)"/><g fill="none" stroke-linecap="round"><path d="M26-34A43 43 0 1 1 -8-42" stroke="#052c3c" stroke-width="29"/><path d="M26-34A43 43 0 1 1 -8-42" stroke="url(#ttt-sn)" stroke-width="22"/><path d="M34-30A45 45 0 1 1 -22-37" stroke="#d6fff5" stroke-opacity=".9" stroke-width="7" stroke-dasharray="1 12"/><path d="M20-27A34 34 0 1 1 -14-31" stroke="#0b5f78" stroke-width="4" stroke-dasharray="7 7"/></g><path d="M34-28L19-40l-10 3z" fill="#1fa9b5" stroke="#052c3c" stroke-width="3"/><path d="M12-64q-26-6-38 14-4 12 10 20 24 10 38-8l-16-5 18-5q4-12-12-16z" fill="#2cc4c0" stroke="#052c3c" stroke-width="4" stroke-linejoin="round"/><path d="M-14-60l-10-14-3 18zM-24-48l-18-6 12 14z" fill="#ffcf5c" stroke="#052c3c" stroke-width="3"/><circle cx="-5" cy="-51" r="6" fill="#ffe27a" stroke="#052c3c" stroke-width="2.5"/><path d="M-5-55v8" stroke="#052c3c" stroke-width="3"/>`;

const CRACKS = `<g class="ttt-cracks"><path d="M-34-30l18 12-8 16 24 8-6 20 22 12" fill="none" stroke="#1c1613" stroke-width="7" stroke-linejoin="round"/><path d="M-34-30l18 12-8 16 24 8-6 20 22 12" fill="none" stroke="#ff9a3c" stroke-width="2.5"/></g>`;

/** Side 0 is X, side 1 is O. */
export const PIECES = [piece(SWORDS + CRACKS), piece(SERPENT + CRACKS)] as const;
