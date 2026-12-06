'use strict';
/**
 * layouts.js - the layouts this app offers, by id. A layout is one file, layout_<id>.js, next to this one
 * (the build ships only top-level .js files); list it here and in app.json's "layout" setting (README.md).
 */
const LAYOUTS = [require('./layout_mario_night'), require('./layout_neon_drive'), require('./layout_matchday'), require('./layout_hyper_mode'), require('./layout_sunset_heat')];
/* with Settings > Frame behind the gear box on: the bezel behind the KOMBI's gear bracket (layout_common.boxBezel),
 * just above the backgrounds. Off (the default, from the car: the frame read as a stray grey box) the box sits on
 * the layout's own black background and its black window disappears into it */
const { boxBezel, MAP, mCar } = require('./layout_common');

/*
 * Settings > Cluster: M car. An M car's KOMBI leaves two more dark boxes in the middle of the panel
 * (layout_common.M_HOLES, about x 778-1054 and 1208-1415, y 274-426), drawn over the layout. Each layout moves
 * its readings out of them here, by piece key and centre: { x, y, w, h } replaced, dy added, or squeeze: the
 * piece and everything inside it narrowed into a new x span (a card and its texts). Digital dash does its own
 * (slim tiles, layout_digital_dash.js). The big rev counters of the dial layouts can't move out of the middle:
 * the boxes sit on their faces (tools/clearance.js lists them; test_engine.js allows only those, M_ON_DIAL).
 */
const M_ON_DIAL = ['rpm', 'rpmUnit', 'rpmArc', 'kwDraw', 'kwRegen', 'kwLbl'];
const shiftAll = (keys, dy) => keys.reduce((m, k) => { m[k] = { dy }; return m; }, {});
const M_MOVES = {
    // the gear over the speed moved left of the boxes
    mario_night: { info: { gear: { x: 420, w: 340 } } },
    neon_drive: { info: { gear: { x: 470, w: 300 } } },
    sunset_heat: { info: { gear: { x: 470, w: 300 } } },
};
function mMoves(L, o, list) {
    const m = (M_MOVES[L.id] || {})[o.centre || 'info'];
    if (!m) return list;
    // leave out first ('-key': kind), so a key two pieces share (a bar and its text) moves the one left
    let out = list.filter((p) => m['-' + p.key] !== p.kind);
    Object.keys(m).filter((k) => k[0] !== '-').forEach((k) => {
        const mv = m[k];
        const p = out.find((q) => q.key === k);
        if (!p) return;
        if (mv.squeeze) {
            const [nx, nw] = mv.squeeze, ox = p.x, ow = p.w, f = nw / ow;
            out = out.map((q) => (q === p || (q.x >= ox && q.x + q.w <= ox + ow && q.y >= p.y && q.y + q.h <= p.y + p.h && q.kind !== 'bg' && !/^bg/.test(q.key))
                ? Object.assign({}, q, { x: Math.round(nx + (q.x - ox) * f), w: Math.round(q.w * f) }) : q));
            return;
        }
        const n = Object.assign({}, p);
        ['x', 'y', 'w', 'h'].forEach((a) => { if (mv[a] !== undefined) n[a] = mv[a]; });
        if (mv.dy) n.y += mv.dy;
        if (mv.dx) n.x += mv.dx;
        out[out.indexOf(p)] = n;
    });
    return out;
}

/*
 * Settings > Lyrics (lyrics.js): one line at a time, left-aligned to the right of the speed and level with its
 * digits (clear of a three-digit speed, and of the M car's dark boxes, which end above it), out to the layout's
 * own right edge (LYR_RIGHT: before its palm, ball or readings). Each new line fades in as the last fades out. A
 * line too wide for the space (or over the 32 glyphs a text layer holds) shows in parts, split between words,
 * one after another over the time it is sung. The song and artist, in turn, when it has no synced lyrics; '...'
 * in an instrumental gap; nothing when nothing plays. In the theme's own font, its text colour with an outline
 * (a layout's lyricStyle(t, d) to change that).
 */
const LYR = { x: 1150, mid: 515, h: 46 };
const LYR_X = { neon_drive: 1170 };    // its digits are the widest
const LYR_H = { neon_drive: 38 };      // its letters too: smaller, so a line of the same length fits
const LYR_RIGHT = { mario_night: 1880, neon_drive: 1730, matchday: 1690, hyper_mode: 1660, sunset_heat: 1715 };
const MAXG = 32;
const FADE_OUT_MS = 220, FADE_IN_MS = 320;
const META_MS = 5000;                  // the song and artist (no synced lyrics): each part this long
const CHAR_MS = 75;                    // a long line's parts: about this long a letter (sung), at least PART_MIN_MS
const PART_MIN_MS = 1500;
let fades = true;

/** A text's width in glyph heights, as font.line sets it (spaces at least 0.32, letters it lacks 0.3). */
function measure(s, fam) {
    const font = require('./font'), a = font.atlas(fam);
    return Array.from(s).reduce((w, ch) => {
        const c = font.codeOf(ch);
        return w + (c < 0 ? 0.3 : ch === ' ' ? Math.max(a.adv[c], 0.32) : a.adv[c]);
    }, 0);
}
/** A text in as few parts as fit (each at most maxW glyph heights and MAXG glyphs), split between words as
 * evenly as it can be. */
function parts(text, maxW, fam) {
    const fits = (s) => s.length <= MAXG && measure(s, fam) <= maxW;
    if (!text || fits(text)) return [text || ''];
    // a word too long for a part on its own: cut
    const words = [];
    text.split(/\s+/).filter(Boolean).forEach((w) => {
        while (!fits(w)) {
            let n = Math.min(w.length, MAXG);
            while (n > 1 && !fits(w.slice(0, n))) n--;
            words.push(w.slice(0, n)); w = w.slice(n);
        }
        if (w) words.push(w);
    });
    // fewest parts (greedy), then the split with the narrowest widest part among that many
    let fewest = 0, cur = '';
    words.forEach((w) => { const s = cur ? cur + ' ' + w : w; if (cur && !fits(s)) { fewest++; cur = w; } else cur = s; });
    fewest++;
    const best = new Map();
    const split = (i, k) => {
        const id = i + ',' + k;
        if (best.has(id)) return best.get(id);
        let r = null;
        if (k === 1) { const s = words.slice(i).join(' '); r = fits(s) ? { worst: measure(s, fam), list: [s] } : null; }
        else {
            for (let j = i + 1; j <= words.length - k + 1; j++) {
                const s = words.slice(i, j).join(' ');
                if (!fits(s)) break;
                const rest = split(j, k - 1);
                if (!rest) continue;
                const worst = Math.max(measure(s, fam), rest.worst);
                if (!r || worst < r.worst) r = { worst, list: [s].concat(rest.list) };
            }
        }
        best.set(id, r);
        return r;
    };
    const r = split(0, fewest);
    return r ? r.list : [text.slice(0, MAXG)];
}
/** What the row should show now: { key, text } (a new key fades the row over to it). */
function lyricTarget(maxW, fam) {
    const l = require('./lyrics').lines();
    if (l.state === 'idle') return { key: 'idle', text: '' };
    if (l.state !== 'synced' || l.index === undefined) {
        const p = parts([l.title, l.artist].filter(Boolean).join(' - '), maxW, fam);
        const i = Math.floor(Date.now() / META_MS) % p.length;
        return { key: 'meta ' + l.title + ' ' + l.artist + ' ' + i, text: p[i] };
    }
    const p = parts(l.now, maxW, fam);
    if (p.length === 1) return { key: 'line ' + l.index, text: p[0] };
    // the parts in turn, each its share (by letters) of the time the line is sung
    const span = Math.min(l.to === null ? Infinity : l.to - l.from, Math.max(PART_MIN_MS, l.now.length * CHAR_MS));
    const total = p.reduce((n, s) => n + s.length, 0), into = l.at - l.from;
    let i = 0, end = 0;
    while (i < p.length - 1) { end += span * p[i].length / total; if (into < end) break; i++; }
    return { key: 'line ' + l.index + ' part ' + i, text: p[i] };
}
const ease = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
/** The row's fades: { text, alpha } at a time, moving towards target(). One per layout's pieces. */
function lyricRow(maxW, fam) {
    const s = { shown: '', key: null, inAt: 0, next: null, outAt: 0, outFrom: 1 };
    let memo = { at: -1, v: { text: '', alpha: 0 } };
    const alphaIn = (now) => (s.shown ? ease((now - s.inAt) / FADE_IN_MS) : 0);
    const step = (now) => {
        const tgt = lyricTarget(maxW, fam);
        if (!fades) { s.shown = tgt.text; s.key = tgt.key; s.next = null; return { text: s.shown, alpha: 1 }; }
        if (s.next) {
            if (tgt.key === s.key) {
                // back to the line still showing (a seek back): fade it in again from where the fade-out has it
                const a = s.outFrom * (1 - ease((now - s.outAt) / FADE_OUT_MS));
                s.next = null; s.inAt = now - FADE_IN_MS * a;
            } else s.next = tgt;
        } else if (tgt.key !== s.key) {
            if (!s.shown) { s.shown = tgt.text; s.key = tgt.key; s.inAt = now; }
            else { s.next = tgt; s.outAt = now; s.outFrom = alphaIn(now); }
        }
        if (s.next) {
            const k = (now - s.outAt) / FADE_OUT_MS;
            if (k < 1) return { text: s.shown, alpha: s.outFrom * (1 - ease(k)) };
            s.shown = s.next.text; s.key = s.next.key; s.next = null; s.inAt = now;
        }
        return { text: s.shown, alpha: alphaIn(now) };
    };
    // one step a frame (the engine reads the text and its colours in the same update)
    return () => {
        const now = Date.now();
        if (now - memo.at >= 10) {
            const v = step(now);
            memo = { at: now, v: { text: v.text, alpha: Math.round(v.alpha * 50) / 50 } };
        }
        return memo.v;
    };
}
function lyricPieces(L) {
    const { fxText } = require('./layout_fx');
    const x = LYR_X[L.id] || LYR.x, w = (LYR_RIGHT[L.id] || 1660) - x, h = LYR_H[L.id] || LYR.h;
    const row = lyricRow(w / h, L.font || 'bold');
    const style = (t, d) => Object.assign({ fill: t.text || '#ffffff', line: [t.ink || '#000000', 0.9], glow: [t.glow || '#000000', 0.25] },
        L.lyricStyle ? L.lyricStyle(t, d) : {}, { alpha: row().alpha });
    return [fxText('lyric', x, Math.round(LYR.mid - h / 2), w, h, () => row().text, style, { outline: 0.1 }, { align: 0 })];
}
/** Fades on (the car) or off (a still preview: the row drawn at once). */
const lyricFades = (on) => { fades = on !== false; };

LAYOUTS.forEach((L) => {
    const own = L.pieces;
    L.pieces = (o) => {
        let list = (own(o) || []).slice();
        if (o && o.lyrics && (o.centre || 'info') === 'info') list = list.concat(lyricPieces(L));
        if (mCar(o)) list = mMoves(L, o, list);
        if (!o || o.boxBezel !== true) return list;
        let i = 0;
        while (i < list.length && /^bg/.test(list[i].key)) i++;
        const b = boxBezel();
        // with the map: from the map's right edge (the map's own picture runs under the bracket's left end)
        if (o && o.centre === 'map') { const r = b.x + b.w; b.x = MAP.x + MAP.w; b.w = r - b.x; }
        list.splice(i, 0, b);
        return list;
    };
});
const byId = (id) => LAYOUTS.find((l) => l.id === id) || LAYOUTS[0];
module.exports = { LAYOUTS, byId, M_MOVES, M_ON_DIAL, lyricFades, _lyricParts: parts, _lyricTarget: lyricTarget };
