'use strict';
/**
 * test_lyrics.js - Settings > Lyrics (apps/cluster_layouts/lyrics.js): LRC parsing, text folded to the glyph atlas,
 * the car's metadata read, the line sung now (with the clock running between the car's times), and the one row a
 * theme gets.
 *   node tools/test_lyrics.js
 */
const assert = require('assert');
const LY = require('../apps/cluster_layouts/lyrics');
let ok = 0;
const check = (name, fn) => { fn(); ok++; console.log('ok   ' + name); };

check('LRC: stamps, several a line, offset, sorted', () => {
    const l = LY.parseLrc('[offset:+500]\n[00:02.00][00:10.50]Hello\n[00:05]World\nno stamp');
    assert.deepStrictEqual(l.map((x) => [x.t, x.text]), [[1500, 'Hello'], [4500, 'World'], [10000, 'Hello']]);
});
check('text folded to what the cluster can draw', () => {
    assert.strictEqual(LY.clean('Beyoncé ’cause “yes”; [x]'), "Beyonce 'cause 'yes', (x)");
    assert.strictEqual(LY.clean('你好 hi'), 'hi');
});
check('the car\'s metadata, typed values unwrapped', () => {
    assert.deepStrictEqual(LY.metaOf([{ key: 'TITLE', value: { stringValue: 'Song' } }, { key: 'ARTIST', value: { stringValue: 'Band' } }]), { title: 'Song', artist: 'Band', album: '' });
    assert.strictEqual(LY.metaOf([{ key: 'ARTIST', value: { stringValue: 'Band' } }]), null);
});
check('the line sung now and the next, from the car\'s time', () => {
    LY._put('CarPlayMedia', 'currentItemMetadata', [{ key: 'TITLE', value: { stringValue: 'Song' } }, { key: 'ARTIST', value: { stringValue: 'Band' } }]);
    LY._put('CarPlayMedia', 'playerState', 'PLAYER_STATE_PAUSE');
    LY._put('CarPlayMedia', 'currentItemTime', { elapsed: 6000, total: 180000 });
    LY._cache.set('Song|Band', { state: 'synced', at: Date.now(), lines: LY.parseLrc('[00:01.00]One\n[00:05.00]Two\n[00:09.00]Three') });
    const l = LY.lines();
    assert.strictEqual(l.now, 'Two');
    assert.strictEqual(l.next, 'Three');
});
check('no synced lyrics: the song and artist instead', () => {
    LY._cache.set('Song|Band', { state: 'none', at: Date.now(), lines: [] });
    const l = LY.lines();
    assert.strictEqual(l.now + l.title + l.artist, 'SongBand');
});

// the cluster's row (layouts.js): one line, in parts when too wide, fading from one to the next
const { APP } = require('./scene');   // the app's kit resolved as on the unit
const LAYOUTS = require(require('path').join(APP, 'layouts'));
check('a line too wide shows in parts, split evenly between words, each fitting', () => {
    const p = LAYOUTS._lyricParts('We keep on driving through the night and we never look back again', 11, 'bold');
    assert.ok(p.length >= 2, JSON.stringify(p));
    assert.strictEqual(p.join(' '), 'We keep on driving through the night and we never look back again');
    p.forEach((s) => assert.ok(s.length <= 32, s));
    assert.deepStrictEqual(LAYOUTS._lyricParts('Short line', 11, 'bold'), ['Short line']);
    // one word longer than a part: cut, nothing lost
    assert.strictEqual(LAYOUTS._lyricParts('x'.repeat(40), 30, 'bold').join(''), 'x'.repeat(40));
});
check('the row: one line, its parts in turn while it is sung, fading between lines', () => {
    const realNow = Date.now;
    let T = 1000000;
    Date.now = () => T;
    try {
        LY._put('CarPlayMedia', 'currentItemMetadata', [{ key: 'TITLE', value: { stringValue: 'Long' } }, { key: 'ARTIST', value: { stringValue: 'Band' } }]);
        LY._put('CarPlayMedia', 'playerState', 'PLAYER_STATE_PAUSE');
        LY._cache.set('Long|Band', { state: 'synced', at: T, lines: LY.parseLrc('[00:01.00]Hello there\n[00:05.00]We keep on driving through the night and we never look back again\n[00:15.00]Bye') });
        const L = LAYOUTS.byId('mario_night');
        const at = (ms) => { LY._put('CarPlayMedia', 'currentItemTime', { elapsed: ms, total: 180000 }); };
        const piece = () => L.pieces({ lyrics: true, centre: 'info' }).filter((q) => q.key === 'lyric');
        assert.strictEqual(piece().length, 1);
        assert.ok(!L.pieces({ lyrics: true, centre: 'info' }).some((q) => /^lyric\d/.test(q.key)), 'one row only');
        const p = piece()[0];
        const read = () => ({ text: String(p.text({}, {})), a: p.colors({}, {}).color[1] });
        at(2000);
        let r = read();
        assert.strictEqual(r.text, 'Hello there');
        assert.ok(r.a < 0.2, 'fades in from nothing: ' + r.a);
        T += 400; r = read();
        assert.strictEqual(r.a, 1);
        // the next line: the old one fades out first, then the new one's first part fades in
        at(5300); T += 20; read(); T += 100; r = read();
        assert.strictEqual(r.text, 'Hello there');
        assert.ok(r.a < 1 && r.a > 0, 'fading out: ' + r.a);
        T += 250; r = read();
        assert.notStrictEqual(r.text, 'Hello there');
        const first = r.text;
        assert.ok(/^We keep/.test(first), first);
        T += 400; r = read();
        assert.strictEqual(r.a, 1);
        // later in the line: its next part
        at(9800); T += 20; read(); T += 300; read(); T += 400; r = read();
        assert.notStrictEqual(r.text, first);
        assert.ok(/again$/.test(r.text), r.text);
    } finally { Date.now = realNow; }
});
console.log(ok + ' passed');
