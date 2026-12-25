'use strict';
/* Run: node tests/engine.test.js */
const assert = require('assert');
const E = require('../shared/mahjong-engine.js');
const { MahjongTiles } = E;

let passed = 0;
function ok(cond, msg) { assert.ok(cond, msg); passed++; }
function eq(a, b, msg) { assert.strictEqual(a, b, msg); passed++; }
function deepEq(a, b, msg) { assert.deepStrictEqual(a, b, msg); passed++; }

/* ---- i18n ---- */
eq(E.t('fan'), '番', 'default lang zh-HK');
eq(E.t('fan', 'en'), 'fan');
eq(E.t('tai', 'zh-HK'), '台');
eq(E.t('alert_win', 'en'), 'Mahjong!');
eq(E.t('no_such_key', 'en'), 'no_such_key', 'unknown key falls back to key');

/* ---- Tiles ---- */
eq(E.ALL_TILE_CODES.length, 42, '34 play tiles + 8 flowers');
eq(MahjongTiles.parseTile('5m').name.zh, '五萬');
eq(MahjongTiles.parseTile('1z').name.zh, '東');
ok(MahjongTiles.parseTile('7z').isDragon);
ok(MahjongTiles.parseTile('9s').isTerminal);
eq(MahjongTiles.parseTile('8z'), null);
eq(MahjongTiles.parseTile('0m'), null);
eq(MahjongTiles.parseTile('x'), null);
deepEq(E.sortTiles(['1f', '5z', '9s', '1m', '3p']), ['1m', '3p', '9s', '5z', '1f']);
deepEq(E.counts(['2m', '2m', '5p']), { '2m': 2, '5p': 1 });

/* ---- Dataset completeness ---- */
const HK_REQUIRED = ['平糊', '無花', '正花', '門清', '自摸', '風牌', '三元牌', '搶槓', '海底撈月', '槓上開花',
  '對對糊', '混一色', '花么', '小三元', '小四喜', '清一色', '混老頭',
  '大三元', '大四喜', '字一色', '清老頭', '九蓮寶燈', '十三么', '天糊', '地糊', '人糊', '坎坎糊', '十八羅漢'];
const TW_REQUIRED = ['莊家', '連莊拉莊', '門清', '自摸', '不求人', '全求人', '平糊', '碰碰糊', '混一色', '清一色',
  '三暗刻', '四暗刻', '五暗刻', '小三元', '大三元', '小四喜', '大四喜', '字一色', '嚦咕嚦咕',
  '花槓', '八仙過海', '風牌', '三元牌', '搶槓', '海底撈月', '槓上開花', '花牌', '獨聽'];
for (const [hands, required, label] of [[E.HK_HANDS, HK_REQUIRED, 'HK'], [E.TW_HANDS, TW_REQUIRED, 'TW']]) {
  const names = hands.map(h => h.name.zh);
  for (const name of required) ok(names.includes(name), `${label} dataset missing ${name}`);
  const ids = new Set(hands.map(h => h.id));
  eq(ids.size, hands.length, `${label} ids unique`);
  for (const h of hands) {
    ok(h.name.zh && h.name.en && h.desc.zh && h.desc.en, `${label}/${h.id} bilingual name+desc`);
    ok(typeof h.fan === 'number' && h.fan > 0 && h.tai === h.fan, `${label}/${h.id} fan/tai`);
    ok(h.category && Array.isArray(h.example) && h.example.length > 0, `${label}/${h.id} category+example`);
    ok(Array.isArray(h.keywords) && h.keywords.length > 0, `${label}/${h.id} keywords`);
    for (const code of h.example) ok(E.isValidTile(code), `${label}/${h.id} example code ${code} valid`);
    for (const ex of h.excludes) ok(ids.has(ex), `${label}/${h.id} excludes unknown id ${ex}`);
  }
}
eq(E.datasetById('hk').thirteen_orphans.fan, 13);
eq(E.datasetById('hk').great_dragons.fan, 8);
eq(E.datasetById('tw').great_winds.fan, 16);
eq(E.datasetById('tw').dealer_streak.fan, 2, 'streak increment per repeat');

/* ---- Win detection ---- */
const CHOW14 = ['2m', '3m', '4m', '3p', '4p', '5p', '6s', '7s', '8s', '2s', '3s', '4s', '5p', '5p'];
ok(E.isWinningHand(CHOW14, 0, { ruleset: 'hk' }), 'HK standard win');
ok(!E.isWinningHand(CHOW14.slice(0, 13), 0, { ruleset: 'hk' }), '13 tiles not a win');
ok(!E.isWinningHand(['1m', '2m', '4m', '5p', '6p', '8p', '1s', '3s', '5s', '7s', '1z', '2z', '3z', '4z'], 0, { ruleset: 'hk' }), 'scattered hand not a win');
ok(E.isWinningHand(['2m', '2m', '2m', '5p', '5p', '5p', '6m', '6m'], 2, { ruleset: 'hk' }), 'win with 2 melds');
const TW17 = CHOW14.concat(['6p', '7p', '8p']);
ok(E.isWinningHand(TW17, 0, { ruleset: 'tw' }), 'TW 17-tile win');
ok(!E.isWinningHand(TW17, 0, { ruleset: 'hk' }), '17 tiles not HK win');
ok(E.isSevenPairs(['2m', '2m', '5m', '5m', '3p', '3p', '7p', '7p', '4s', '4s', '8s', '8s', '5z', '5z']));
ok(!E.isSevenPairs(['2m', '2m', '2m', '2m', '3p', '3p', '7p', '7p', '4s', '4s', '8s', '8s', '5z', '5z']), 'four of a kind is not two pairs');
ok(E.isThirteenOrphans(E.TERMINAL_HONOR_CODES.concat(['9m'])));
const LIGU17 = ['2m', '2m', '5m', '5m', '3p', '3p', '7p', '7p', '4s', '4s', '8s', '8s', '1z', '1z', '5z', '5z', '5z'];
ok(E.isLiguLigu(LIGU17), 'ligu: 7 pairs + pong');
ok(E.isWinningHand(LIGU17, 0, { ruleset: 'tw' }));
const decomps = E.findDecompositions(CHOW14, 0, { ruleset: 'hk' });
ok(decomps.length >= 1 && decomps[0].sets.length === 4 && decomps[0].pair === '5p', 'decomposition finder');

/* ---- Waiting tiles ---- */
const waits = E.waitingTiles(CHOW14.slice(0, 13), [], 'hk');
deepEq(waits, ['2p', '5p'], 'waits: 2p makes 234p+55p pair, 5p makes the pair');
const liguWaits = E.waitingTiles(LIGU17.slice(0, 16), [], 'tw');
ok(liguWaits.includes('5z') && liguWaits.includes('2m'), 'ligu waits include paired tiles');
const fourUsed = E.waitingTiles(['1z', '1z', '1z', '1z', '2m', '3m', '4m', '3p', '4p', '5p', '6s', '7s', '8s'], [], 'hk');
ok(!fourUsed.includes('1z'), 'waiting respects max 4 copies');

/* ---- evaluateHand ---- */
function itemIds(r) { return r.items.map(i => i.id); }

let r = E.evaluateHand({
  tiles: ['1m', '2m', '3m', '3m', '4m', '5m', '6m', '7m', '8m', '7m', '8m', '9m', '5m', '5m'],
  melds: [], flowers: ['2f'], seatWind: '1z', prevailingWind: '1z',
  conditions: { selfDraw: true }, ruleset: 'hk'
});
ok(r.win, 'full flush wins');
ok(itemIds(r).includes('full_flush'), 'detects 清一色');
eq(r.items.find(i => i.id === 'full_flush').fan, 7);
eq(r.unit, '番');
ok(r.breakdown.includes('清一色'), 'breakdown mentions 清一色');

r = E.evaluateHand({
  tiles: ['2m', '2m', '2m', '5p', '5p', '5p', '6m', '6m'],
  melds: [{ type: 'pong', tiles: ['8s', '8s', '8s'] }, { type: 'pong', tiles: ['3z', '3z', '3z'] }],
  flowers: [], seatWind: '1z', prevailingWind: '1z', conditions: {}, ruleset: 'hk'
});
ok(r.win && itemIds(r).includes('all_pongs'), 'detects 對對糊 with melds');
eq(r.total, 4, '對對糊3 + 無花1');

r = E.evaluateHand({
  tiles: E.TERMINAL_HONOR_CODES.concat(['1m']), melds: [], flowers: [],
  seatWind: '1z', prevailingWind: '1z', conditions: { selfDraw: true }, ruleset: 'hk'
});
ok(r.win && itemIds(r).includes('thirteen_orphans'), 'detects 十三么');
eq(r.total, 13, '十三么 capped at 13');
ok(r.capped, 'capped flag set');
ok(!itemIds(r).includes('concealed'), '十三么 excludes 門清');

r = E.evaluateHand({ tiles: CHOW14, melds: [], flowers: [], seatWind: '1z', prevailingWind: '1z', conditions: {}, ruleset: 'hk' });
ok(itemIds(r).includes('pinghu') && itemIds(r).includes('no_flower') && itemIds(r).includes('concealed'));
eq(r.total, 3, '平糊+無花+門清 = 3');

r = E.evaluateHand({
  tiles: ['5z', '5z', '5z', '6z', '6z', '6z', '7z', '7z', '7z', '2m', '3m', '4m', '5p', '5p'],
  melds: [], flowers: ['1f'], seatWind: '1z', prevailingWind: '1z', conditions: {}, ruleset: 'hk'
});
ok(itemIds(r).includes('great_dragons') && !itemIds(r).includes('dragon_pong'), '大三元 replaces 三元牌');
ok(itemIds(r).includes('correct_flower'), '東家春花 is 正花');

r = E.evaluateHand({ tiles: TW17, melds: [], flowers: [], seatWind: '1z', prevailingWind: '1z', conditions: { selfDraw: true, dealer: true, dealerStreak: 1 }, ruleset: 'tw' });
ok(r.win && r.unit === '台');
ok(itemIds(r).includes('concealed_self') && !itemIds(r).includes('concealed') && !itemIds(r).includes('self_draw'), '不求人 replaces 門清+自摸');
ok(itemIds(r).includes('pinghu') && itemIds(r).includes('dealer'), 'TW 平糊 + 莊家');
eq(r.items.find(i => i.id === 'dealer_streak').fan, 2, '連莊一次 +2台');

r = E.evaluateHand({ tiles: LIGU17, melds: [], flowers: [], seatWind: '2z', prevailingWind: '1z', conditions: {}, ruleset: 'tw' });
ok(r.win && itemIds(r).includes('ligu'), 'detects 嚦咕嚦咕');

r = E.evaluateHand({ tiles: CHOW14.slice(0, 13), melds: [], flowers: [], conditions: {}, ruleset: 'hk' });
ok(!r.win && r.total === 0, 'non-winning hand scores 0');

r = E.evaluateHand({ tiles: ['1m', '1m', '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '9m', '9m', '5m'], flowers: [], conditions: {}, ruleset: 'hk' });
ok(itemIds(r).includes('nine_gates') && r.total === 13, 'detects 九蓮寶燈 capped 13');
r = E.evaluateHand({
  tiles: ['6m', '6m'], flowers: ['2f'], conditions: {}, ruleset: 'hk',
  melds: [{ type: 'kong', tiles: ['2m', '2m', '2m', '2m'] }, { type: 'kong', tiles: ['5p', '5p', '5p', '5p'] },
    { type: 'ankong', tiles: ['8s', '8s', '8s', '8s'] }, { type: 'kong', tiles: ['3z', '3z', '3z', '3z'] }]
});
ok(itemIds(r).includes('four_kongs') && r.total === 13, 'detects 十八羅漢');
r = E.evaluateHand({ tiles: TW17, flowers: ['1f', '2f', '3f', '4f', '5f', '6f', '7f', '8f'], conditions: { selfDraw: true }, ruleset: 'tw' });
ok(itemIds(r).includes('eight_immortals') && !itemIds(r).includes('flower_tile'), '八仙過海 replaces 花牌');
r = E.evaluateHand({
  tiles: ['5p', '5p'], flowers: [], conditions: {}, ruleset: 'tw',
  melds: [{ type: 'chow', tiles: ['2m', '3m', '4m'] }, { type: 'pong', tiles: ['8s', '8s', '8s'] },
    { type: 'chow', tiles: ['3p', '4p', '5p'] }, { type: 'pong', tiles: ['9s', '9s', '9s'] },
    { type: 'chow', tiles: ['6m', '7m', '8m'] }]
});
ok(itemIds(r).includes('all_melded'), 'detects 全求人');
r = E.evaluateHand({
  tiles: ['1z', '1z', '1z', '2m', '3m', '4m', '3p', '4p', '5p', '6s', '7s', '8s', '5p', '5p'],
  flowers: ['2f'], seatWind: '1z', prevailingWind: '1z', conditions: { concealed: false }, ruleset: 'hk'
});
eq(r.items.find(i => i.id === 'wind_pong').fan, 2, '門風=圈風 wind pong counts double');

/* ---- calculateChecklist ---- */
let c = E.calculateChecklist('hk', ['half_flush', 'full_flush', 'self_draw']);
eq(c.total, 8, '清一色7+自摸1, 混一色 excluded');
deepEq(c.excluded.map(i => i.id), ['half_flush']);
eq(c.excluded[0].excludedBy, 'full_flush');
c = E.calculateChecklist('hk', ['dragon_pong', 'great_dragons']);
eq(c.total, 8, 'higher fan wins regardless of order');
c = E.calculateChecklist('hk', ['thirteen_orphans', 'self_draw', 'no_flower'], { cap: 13 });
eq(c.total, 13); ok(c.capped && c.rawTotal === 15, 'checklist cap');
c = E.calculateChecklist('tw', ['concealed_self', 'concealed', 'self_draw']);
eq(c.total, 2, '不求人 excludes 門清/自摸');
c = E.calculateChecklist('hk', ['pinghu'], { minFan: 3 });
ok(!c.meetsMinimum, 'below minimum flagged');
c = E.calculateChecklist('hk', [{ id: 'dragon_pong', count: 2 }]);
eq(c.total, 2, 'repeatable items support count');

/* ---- Payout ---- */
eq(E.payoutForFan(3, { preset: 's369' }), 3, '三六九 3番=3');
eq(E.payoutForFan(4, { preset: 's369' }), 6, '三六九 4番=6');
eq(E.payoutForFan(5, { preset: 's369' }), 9, '三六九 5番=9');
eq(E.payoutForFan(13, { preset: 's369' }), 144, '三六九 13番=144');
eq(E.payoutForFan(3, { preset: 'wuyi' }), 5, '五一 3番=5');
eq(E.payoutForFan(4, { preset: 'yier' }), 2, '一二蚊 4番=2');
eq(E.payoutForFan(4, { preset: 'erwu' }), 50, '二五雞 4番=50');
eq(E.payoutForFan(3, { base: 2, mode: 'full' }), 8, 'full: base*2^(fan-1)');
eq(E.payoutForFan(4, { base: 2, mode: 'half' }), 8, 'half: base*2^floor(fan/2)');
eq(E.payoutForFan(4, { base: 2, mode: 'none' }), 8, 'none: base*fan');
eq(E.payoutForFan(13, { base: 100, mode: 'full', cap: 500 }), 500, 'payout cap');
eq(E.payoutForFan(0, { preset: 's369' }), 0);
for (const preset of Object.keys(E.PRESETS)) {
  const table = E.payoutTable({ preset });
  for (let i = 1; i < table.length; i++) {
    ok(table[i].amount >= table[i - 1].amount, `${preset} table monotonic at ${table[i].fan}番`);
  }
}

let p = E.handPayout({ fan: 4, winner: 'A', selfDraw: true, players: ['A', 'B', 'C', 'D'], settings: { preset: 's369' } });
deepEq(p.deltas, { A: 18, B: -6, C: -6, D: -6 }, 'self-draw: all three pay');
eq(Object.values(p.deltas).reduce((s, v) => s + v, 0), 0, 'zero-sum');
p = E.handPayout({ fan: 4, winner: 'A', selfDraw: false, shooter: 'B', players: ['A', 'B', 'C', 'D'], settings: { preset: 's369' } });
deepEq(p.deltas, { A: 6, B: -6, C: 0, D: 0 }, 'discard: shooter pays');
p = E.handPayout({ fan: 4, winner: 0, selfDraw: false, shooter: 1, players: ['A', 'B', 'C', 'D'], settings: { preset: 's369', payoutStyle: 'shooter_double' } });
deepEq(p.deltas, { A: 24, B: -12, C: -6, D: -6 }, 'shooter_double style');
p = E.handPayout({ fan: 4, winner: 'A', selfDraw: true, players: ['A', 'B', 'C', 'D'], settings: { preset: 's369' }, horse: { unit: 5, count: 2 } });
eq(p.deltas.A, 18 + 3 * 10, 'horse bonus from each payer');
eq(Object.values(p.deltas).reduce((s, v) => s + v, 0), 0, 'horse zero-sum');

/* ---- Settlement ---- */
let txns = E.settleDebts({ A: 30, B: -10, C: -20 });
eq(txns.length, 2);
txns = E.settleDebts({ a: 8, b: 7, c: -7, d: -3, e: -5 });
eq(txns.length, 3, 'exact DP finds minimum (7/-7) + (8/-3/-5)');
const balances = { a: 8, b: 7, c: -7, d: -3, e: -5 };
for (const tx of txns) { balances[tx.from] += tx.amount; balances[tx.to] -= tx.amount; }
ok(Object.values(balances).every(v => Math.abs(v) < 0.005), 'settlement zeroes balances');
deepEq(E.settleDebts({ A: 0, B: 0 }), []);
assert.throws(() => E.settleDebts({ A: 10, B: -5 }), /sum to zero/); passed++;
const many = {};
for (let i = 0; i < 10; i++) many['p' + i] = i < 5 ? 10 : -10;
txns = E.settleDebts(many);
eq(txns.reduce((s, tx) => s + tx.amount, 0), 50, 'greedy settlement for >8 players');

/* ---- Rotation ---- */
let rot = E.rotation5(['A', 'B', 'C', 'D', 'E'], 1);
eq(rot.sittingOut, 'A');
deepEq(rot.seats, { east: 'B', south: 'C', west: 'D', north: 'E' });
eq(E.rotation5(['A', 'B', 'C', 'D', 'E'], 6).sittingOut, 'A', 'rotation cycles every 5');
eq(E.rotation5(['A', 'B', 'C', 'D', 'E'], 3).sittingOut, 'C');
assert.throws(() => E.rotation5(['A', 'B'], 1), /5 players/); passed++;

/* ---- SVG ---- */
const svg = MahjongTiles.renderSVG('5m');
ok(svg.includes('<svg') && svg.includes('五') && svg.includes('萬'), 'man tile SVG has numeral + 萬');
ok(MahjongTiles.renderSVG('5z').includes('中'), 'dragon tile SVG');
ok(MahjongTiles.renderSVG('1z').includes('東'), 'wind tile SVG');
ok(MahjongTiles.renderSVG('1f').includes('春'), 'flower tile SVG');
ok(MahjongTiles.renderSVG('3p').includes('<circle'), 'pin tile draws circles');
ok(MahjongTiles.renderSVG('3s').includes('<rect'), 'sou tile draws bamboo');
ok(MahjongTiles.renderSVG('1s').includes('<ellipse'), '1s bird glyph');
ok(MahjongTiles.renderSVG('5m', { theme: 'dark', size: 80 }).includes('width="80"'), 'size option');
const strip = MahjongTiles.renderStrip(['1m', '2p', '3s']);
ok(strip.includes('<svg') && (strip.match(/<g transform/g) || []).length === 3, 'renderStrip groups');

/* ---- Browser globals ---- */
ok(globalThis.MahjongEngine === E, 'global MahjongEngine set');
ok(globalThis.MahjongTiles === MahjongTiles, 'global MahjongTiles set');

console.log(`engine.test.js: all ${passed} assertions passed`);

/* ---- Audit regression: input validation (2026-12-21) ---- */
r = E.evaluateHand({ tiles: ['5p', '5p'], flowers: [], conditions: {}, ruleset: 'hk',
  melds: [{ type: 'pong', tiles: ['x', 'x', 'x'] }, { type: 'pong', tiles: ['2m', '2m', '2m'] },
    { type: 'pong', tiles: ['3p', '3p', '3p'] }, { type: 'pong', tiles: ['4s', '4s', '4s'] }] });
ok(!r.win && r.total === 0, 'invalid meld tiles fail closed, no crash');
r = E.evaluateHand({ tiles: ['5p', '5p'], flowers: [], conditions: {}, ruleset: 'hk',
  melds: [{ type: 'pong', tiles: ['2m', '3m', '4m'] }, { type: 'pong', tiles: ['3p', '3p', '3p'] },
    { type: 'pong', tiles: ['4s', '4s', '4s'] }, { type: 'pong', tiles: ['5z', '5z', '5z'] }] });
ok(!r.win, 'fake pong meld (sequence as pong) rejected');
r = E.evaluateHand({ tiles: ['5p', '5p'], flowers: [], conditions: {}, ruleset: 'hk',
  melds: [{ type: 'kong', tiles: ['2m', '2m', '2m'] }, { type: 'kong', tiles: ['3p', '3p', '3p'] },
    { type: 'kong', tiles: ['4s', '4s', '4s'] }, { type: 'kong', tiles: ['5z', '5z', '5z'] }] });
ok(!r.win, 'kong meld must have 4 tiles');
r = E.evaluateHand({ tiles: ['5z', '5z'], flowers: [], conditions: {}, ruleset: 'hk',
  melds: [{ type: 'kong', tiles: ['5z', '5z', '5z', '5z'] }, { type: 'pong', tiles: ['2m', '2m', '2m'] },
    { type: 'pong', tiles: ['3p', '3p', '3p'] }, { type: 'pong', tiles: ['4s', '4s', '4s'] }] });
ok(!r.win, 'more than 4 copies of a tile rejected');
r = E.evaluateHand({ tiles: CHOW14, flowers: ['1f', '1f'], conditions: {}, ruleset: 'hk' });
ok(!r.win, 'duplicate flower tiles rejected');
r = E.evaluateHand({ tiles: ['2m', '3m', '4m', '3p', '4p', '5p', '6s', '7s', '8s', '2s', '3s', '4s', '2z', '2z'],
  flowers: [], seatWind: '1z', prevailingWind: '1z', conditions: {}, ruleset: 'hk' });
ok(!itemIds(r).includes('pinghu'), 'pinghu pair must not be a wind (dataset desc)');
r = E.evaluateHand({ tiles: ['1m', '1m', '1m', '9p', '9p', '9p', '1s', '1s', '1s', '5z', '5z', '5z', '9m', '9m'],
  flowers: ['1f'], seatWind: '1z', prevailingWind: '1z', conditions: {}, ruleset: 'hk' });
ok(itemIds(r).includes('flower_terminals'), 'flower_terminals reachable when flowers present');
eq(E.calculateChecklist('hk', [{ id: 'dragon_pong', count: -5 }]).total, 0, 'negative count ignored');
assert.throws(() => E.handPayout({ fan: 3, winner: 'A', selfDraw: true,
  players: ['A', 'A', 'B', 'C'], settings: { preset: 's369' } }), /unique/); passed++;
console.log(`audit regression: all ${passed} assertions passed (cumulative)`);
