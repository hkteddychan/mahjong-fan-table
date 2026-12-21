/*
 * mahjong-engine.js — 香港番數 / 台灣台數共用引擎
 * 純 JavaScript，零外部依賴。瀏覽器：window.MahjongEngine / window.MahjongTiles
 * Node：const { MahjongEngine, MahjongTiles } = require('./mahjong-engine.js')
 *   或直接 const engine = require('./mahjong-engine.js')（engine 本身即 MahjongEngine）
 *
 * 牌碼：1m-9m 萬子、1p-9p 筒子、1s-9s 索子、1z-7z 字牌（東南西北中發白）、1f-8f 花牌（春夏秋冬梅蘭菊竹）
 * evaluateHand 的 tiles 為暗牌（包括食糊嗰隻），melds 為已副露的面子，花牌放 flowers。
 */
(function (root) {
  'use strict';

  /* ================= i18n ================= */
  var I18N = {
    'zh-HK': {
      app_title: '麻雀番數表', hk: '香港麻雀', tw: '台灣麻雀', fan: '番', tai: '台',
      total: '總計', capped: '已封頂', excluded: '不計（被較高番數取代）', win: '食糊',
      not_win: '未食糊', waiting: '聽牌', payout: '派彩', settle: '找數', dealer: '莊家',
      self_draw: '自摸', concealed: '門清', discard_win: '出銃', shooter: '出銃者',
      east: '東', south: '南', west: '西', north: '北', sitting_out: '坐出',
      round: '局', players: '玩家', balance: '結餘', pays: '畀', receives: '收',
      below_minimum: '未達起糊番數', invalid_tile: '牌碼無效', invalid_hand: '手牌張數不正確',
      select_hand: '請選擇牌型', rules: '規則', tiles: '牌', checklist: '番數清單',
      half_spicy: '半辣', full_spicy: '全辣', no_spicy: '唔辣', base: '底注',
      cap: '封頂', min_fan: '起糊', horse: '買馬', streak: '連莊',
      alert_no_wait: '未聽牌', alert_win: '食糊！', alert_below_min: '番數不足，唔可以食糊',
      unit_hk: '番', unit_tw: '台', breakdown: '計法', example: '例子', search: '搜尋牌型'
    },
    en: {
      app_title: 'Mahjong Fan Table', hk: 'Hong Kong Mahjong', tw: 'Taiwan Mahjong',
      fan: 'fan', tai: 'tai', total: 'Total', capped: 'Capped',
      excluded: 'Not counted (superseded by a higher value)', win: 'Winning hand',
      not_win: 'Not a winning hand', waiting: 'Waiting tiles', payout: 'Payout',
      settle: 'Settlement', dealer: 'Dealer', self_draw: 'Self-draw',
      concealed: 'Fully concealed', discard_win: 'Win on discard', shooter: 'Discarder',
      east: 'East', south: 'South', west: 'West', north: 'North', sitting_out: 'Sitting out',
      round: 'Round', players: 'Players', balance: 'Balance', pays: 'pays', receives: 'receives',
      below_minimum: 'Below the minimum fan', invalid_tile: 'Invalid tile code',
      invalid_hand: 'Incorrect number of tiles', select_hand: 'Select hand patterns',
      rules: 'Rules', tiles: 'Tiles', checklist: 'Fan checklist',
      half_spicy: 'Half-double', full_spicy: 'Full-double', no_spicy: 'Linear', base: 'Base',
      cap: 'Cap', min_fan: 'Minimum fan', horse: 'Horse bet', streak: 'Dealer streak',
      alert_no_wait: 'Not waiting', alert_win: 'Mahjong!', alert_below_min: 'Not enough fan to win',
      unit_hk: 'fan', unit_tw: 'tai', breakdown: 'Breakdown', example: 'Example', search: 'Search patterns'
    }
  };
  function normLang(lang) {
    if (!lang) return 'zh-HK';
    var l = String(lang).toLowerCase();
    if (l.indexOf('en') === 0) return 'en';
    return 'zh-HK';
  }
  function t(key, lang) {
    var l = normLang(lang);
    if (I18N[l] && I18N[l][key] != null) return I18N[l][key];
    if (I18N['zh-HK'][key] != null) return I18N['zh-HK'][key];
    return key;
  }

  /* ================= Tiles ================= */
  var SUIT_ORDER = { m: 0, p: 1, s: 2, z: 3, f: 4 };
  var CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var HONOR_ZH = ['東', '南', '西', '北', '中', '發', '白'];
  var HONOR_EN = ['East Wind', 'South Wind', 'West Wind', 'North Wind', 'Red Dragon', 'Green Dragon', 'White Dragon'];
  var FLOWER_ZH = ['春', '夏', '秋', '冬', '梅', '蘭', '菊', '竹'];
  var FLOWER_EN = ['Spring', 'Summer', 'Autumn', 'Winter', 'Plum', 'Orchid', 'Chrysanthemum', 'Bamboo'];

  var TILE_NAMES = {};
  (function buildNames() {
    var i;
    for (i = 1; i <= 9; i++) {
      TILE_NAMES[i + 'm'] = { zh: CN_NUM[i - 1] + '萬', en: i + ' of Characters' };
      TILE_NAMES[i + 'p'] = { zh: CN_NUM[i - 1] + '筒', en: i + ' of Dots' };
      TILE_NAMES[i + 's'] = { zh: CN_NUM[i - 1] + '索', en: i + ' of Bamboo' };
    }
    for (i = 1; i <= 7; i++) TILE_NAMES[i + 'z'] = { zh: HONOR_ZH[i - 1], en: HONOR_EN[i - 1] };
    for (i = 1; i <= 8; i++) TILE_NAMES[i + 'f'] = { zh: FLOWER_ZH[i - 1], en: FLOWER_EN[i - 1] + ' (flower)' };
  })();

  var ALL_TILE_CODES = Object.keys(TILE_NAMES).sort(function (a, b) {
    return (SUIT_ORDER[a[1]] - SUIT_ORDER[b[1]]) || (a[0] - b[0]);
  });
  var PLAY_TILE_CODES = ALL_TILE_CODES.filter(function (c) { return c[1] !== 'f'; });
  var TERMINAL_HONOR_CODES = ['1m', '9m', '1p', '9p', '1s', '9s', '1z', '2z', '3z', '4z', '5z', '6z', '7z'];

  function parseTile(code) {
    if (typeof code !== 'string' || !/^[1-9][mpszf]$/.test(code)) return null;
    var rank = Number(code[0]), suit = code[1];
    if (suit === 'z' && rank > 7) return null;
    if (suit === 'f' && rank > 8) return null;
    var type = suit === 'f' ? 'flower' : (suit === 'z' ? 'honor' : 'suit');
    return {
      code: code, rank: rank, suit: suit, type: type,
      isTerminal: type === 'suit' && (rank === 1 || rank === 9),
      isHonor: type === 'honor',
      isWind: suit === 'z' && rank <= 4,
      isDragon: suit === 'z' && rank >= 5,
      isFlower: type === 'flower',
      name: TILE_NAMES[code]
    };
  }
  function isValidTile(code) { return parseTile(code) !== null; }
  function tileSortKey(code) {
    var p = parseTile(code);
    return p ? SUIT_ORDER[p.suit] * 10 + p.rank : 999;
  }
  function sortTiles(tiles) {
    return (tiles || []).slice().sort(function (a, b) { return tileSortKey(a) - tileSortKey(b); });
  }
  function counts(tiles) {
    var out = {};
    (tiles || []).forEach(function (c) { out[c] = (out[c] || 0) + 1; });
    return out;
  }
  function normWind(w, fallback) {
    if (w == null) return fallback || '1z';
    if (typeof w === 'number' && w >= 1 && w <= 4) return w + 'z';
    var s = String(w).toLowerCase();
    if (/^[1-4]z$/.test(s)) return s;
    var map = { east: '1z', e: '1z', '東': '1z', south: '2z', s: '2z', '南': '2z',
      west: '3z', w: '3z', '西': '3z', north: '4z', n: '4z', '北': '4z' };
    return map[s] || fallback || '1z';
  }

  /* ================= Datasets ================= */
  function H(id, zh, en, fan, category, descZh, descEn, example, excludes, keywords) {
    return {
      id: id, name: { zh: zh, en: en }, fan: fan, tai: fan, category: category,
      desc: { zh: descZh, en: descEn }, example: example || [],
      excludes: excludes || [], keywords: keywords || [zh, en.toLowerCase()]
    };
  }
  var EX_CHOW = ['2m', '3m', '4m', '3p', '4p', '5p', '6s', '7s', '8s', '2s', '3s', '4s', '5p', '5p'];
  var EX_PONG = ['2m', '2m', '2m', '5p', '5p', '5p', '8s', '8s', '8s', '3z', '3z', '3z', '6m', '6m'];

  var HK_HANDS = [
    H('pinghu', '平糊', 'Common Hand', 1, 'pattern', '四副順子加一對將，將唔係三元牌或風牌。', 'Four chows and a pair that is not a dragon or wind.', EX_CHOW, [], ['平糊', '平胡', 'common hand', 'all chows']),
    H('no_flower', '無花', 'No Flowers', 1, 'flower', '全副牌無花牌。', 'No flower tiles.', EX_CHOW, ['correct_flower'], ['無花', 'no flower']),
    H('correct_flower', '正花', 'Correct Flower', 1, 'flower', '花牌對應自己門風，每隻正花計一台番；東春梅、南夏蘭、西秋菊、北冬竹。', 'A flower matching your seat wind; one fan per correct flower.', ['1f'], ['no_flower'], ['正花', '花牌', 'flower']),
    H('concealed', '門清', 'Fully Concealed', 1, 'condition', '無副露，全部暗牌食糊（暗槓唔影響門清）。', 'No melded sets; concealed kongs are allowed.', EX_CHOW, [], ['門清', '門前清', 'concealed']),
    H('self_draw', '自摸', 'Self-Draw', 1, 'condition', '自己摸到食糊牌。', 'Winning on a tile you drew yourself.', EX_CHOW, [], ['自摸', 'self draw', 'tsumo']),
    H('wind_pong', '風牌', 'Wind Pong', 1, 'pattern', '門風或圈風刻子／槓子，每副計一台番；門風同圈風相同計兩台。', 'A pong/kong of your seat wind or the prevailing wind, one fan each; double if both.', ['1z', '1z', '1z'], ['small_winds', 'great_winds'], ['風牌', '門風', '圈風', 'wind']),
    H('dragon_pong', '三元牌', 'Dragon Pong', 1, 'pattern', '中、發、白任何一副刻子／槓子，每副計一台番。', 'A pong/kong of any dragon, one fan each.', ['5z', '5z', '5z'], ['small_dragons', 'great_dragons'], ['三元牌', '中發白', 'dragon']),
    H('robbing_kong', '搶槓', 'Robbing the Kong', 1, 'condition', '搶其他玩家加槓嗰隻牌食糊。', 'Winning by robbing another player\'s added kong.', EX_CHOW, [], ['搶槓', 'robbing kong']),
    H('last_tile', '海底撈月', 'Last Tile Draw', 1, 'condition', '摸最後一隻牌食糊（海底）。', 'Winning on the very last tile of the wall.', EX_CHOW, [], ['海底撈月', '海底', 'last tile']),
    H('kong_win', '槓上開花', 'Win on Kong Replacement', 1, 'condition', '槓完補牌即食糊。', 'Winning on the replacement tile after a kong.', EX_CHOW, [], ['槓上開花', '槓上', 'kong win']),

    H('all_pongs', '對對糊', 'All Pongs', 3, 'pattern', '四副刻子／槓子加一對將。', 'Four pongs/kongs and a pair.', EX_PONG, ['all_honors', 'all_terminals', 'great_winds', 'mixed_old', 'four_concealed', 'four_kongs'], ['對對糊', '對對胡', '碰碰糊', 'all pongs']),
    H('half_flush', '混一色', 'Half Flush', 3, 'pattern', '只有一門數牌加字牌。', 'One suit plus honor tiles.', ['2m', '3m', '4m', '5m', '6m', '7m', '8m', '8m', '8m', '5z', '5z', '5z', '3m', '3m'], ['full_flush', 'all_honors', 'mixed_old', 'flower_terminals'], ['混一色', 'half flush']),
    H('seven_pairs', '七對子', 'Seven Pairs', 4, 'special', '七對唔同嘅對子（四隻相同唔當兩對）；部分規則唔計，開局前講明。', 'Seven distinct pairs; four of a kind does not count as two pairs. Optional rule.', ['2m', '2m', '5m', '5m', '3p', '3p', '7p', '7p', '4s', '4s', '8s', '8s', '5z', '5z'], ['pinghu', 'all_pongs'], ['七對子', '七對', 'seven pairs']),
    H('flower_terminals', '花么', 'Flower Terminals', 4, 'pattern', '全副牌只含么九牌、字牌及花牌嘅混么牌型（按枱規）。', 'A mixed terminals-and-honors hand with flowers, per house rule.', ['1m', '1m', '1m', '9p', '9p', '9p', '1s', '1s', '1s', '5z', '5z', '5z', '9m', '9m', '1f'], ['mixed_old', 'half_flush', 'all_honors', 'all_terminals'], ['花么', '花幺', 'flower terminals']),
    H('small_dragons', '小三元', 'Small Dragons', 5, 'pattern', '兩副三元牌刻子加一對三元牌將。', 'Two dragon pongs and a dragon pair.', ['5z', '5z', '5z', '6z', '6z', '6z', '2m', '3m', '4m', '6s', '7s', '8s', '7z', '7z'], ['dragon_pong', 'great_dragons'], ['小三元', 'small dragons']),
    H('small_winds', '小四喜', 'Small Winds', 6, 'pattern', '三副風牌刻子加一對風牌將。', 'Three wind pongs and a wind pair.', ['1z', '1z', '1z', '2z', '2z', '2z', '3z', '3z', '3z', '2m', '3m', '4m', '4z', '4z'], ['wind_pong', 'great_winds'], ['小四喜', 'small winds']),
    H('full_flush', '清一色', 'Full Flush', 7, 'pattern', '全副牌只有一門數牌，無字牌。', 'All tiles from a single suit, no honors.', ['1m', '2m', '3m', '3m', '4m', '5m', '6m', '7m', '8m', '7m', '8m', '9m', '5m', '5m'], ['half_flush', 'all_honors', 'nine_gates'], ['清一色', 'full flush']),
    H('mixed_old', '混老頭', 'Mixed Terminals and Honors', 7, 'pattern', '全副牌只含么九牌同字牌，兩類都要有。', 'All tiles are terminals or honors, with both kinds present.', ['1m', '1m', '1m', '9p', '9p', '9p', '1s', '1s', '1s', '5z', '5z', '5z', '9m', '9m'], ['all_pongs', 'half_flush', 'flower_terminals', 'all_honors', 'all_terminals'], ['混老頭', 'mixed terminals']),

    H('great_dragons', '大三元', 'Great Dragons', 8, 'limit', '中、發、白三副刻子／槓子齊晒。', 'Pongs/kongs of all three dragons.', ['5z', '5z', '5z', '6z', '6z', '6z', '7z', '7z', '7z', '2m', '3m', '4m', '5p', '5p'], ['small_dragons', 'dragon_pong'], ['大三元', 'great dragons']),
    H('four_concealed', '坎坎糊', 'Four Concealed Pongs', 10, 'limit', '四副暗刻／暗槓加一對將，門清自摸成糊。', 'Four concealed pongs/kongs and a pair.', ['2m', '2m', '2m', '5p', '5p', '5p', '8s', '8s', '8s', '3z', '3z', '3z', '6m', '6m'], ['all_pongs', 'concealed', 'self_draw'], ['坎坎糊', '四暗刻', 'four concealed']),
    H('great_winds', '大四喜', 'Great Winds', 13, 'limit', '東、南、西、北四副風牌刻子／槓子齊晒。', 'Pongs/kongs of all four winds.', ['1z', '1z', '1z', '2z', '2z', '2z', '3z', '3z', '3z', '4z', '4z', '4z', '5m', '5m'], ['small_winds', 'wind_pong', 'all_pongs'], ['大四喜', 'great winds']),
    H('all_honors', '字一色', 'All Honors', 13, 'limit', '全副牌都係字牌。', 'All honor tiles.', ['1z', '1z', '1z', '2z', '2z', '2z', '5z', '5z', '5z', '6z', '6z', '6z', '7z', '7z'], ['half_flush', 'full_flush', 'all_pongs', 'mixed_old', 'flower_terminals'], ['字一色', 'all honors']),
    H('all_terminals', '清老頭', 'All Terminals', 13, 'limit', '全副牌只含一、九數牌。', 'All tiles are suited terminals (1s and 9s).', ['1m', '1m', '1m', '9m', '9m', '9m', '1p', '1p', '1p', '9s', '9s', '9s', '1s', '1s'], ['mixed_old', 'all_pongs', 'flower_terminals'], ['清老頭', 'all terminals']),
    H('nine_gates', '九蓮寶燈', 'Nine Gates', 13, 'limit', '同一門 1112345678999 再加同門任何一隻，門清成糊。', '1112345678999 of one suit plus any tile of that suit, fully concealed.', ['1m', '1m', '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '9m', '9m', '5m'], ['full_flush', 'pinghu', 'concealed'], ['九蓮寶燈', 'nine gates']),
    H('thirteen_orphans', '十三么', 'Thirteen Orphans', 13, 'limit', '十三種么九同字牌每種至少一隻，其中一種成對。', 'All thirteen terminal/honor types, one of them paired.', TERMINAL_HONOR_CODES.concat(['1m']), ['concealed', 'pinghu', 'all_pongs'], ['十三么', '十三幺', 'thirteen orphans']),
    H('heavenly', '天糊', 'Heavenly Hand', 13, 'limit', '莊家起手十四隻已經食糊。', 'Dealer wins with the initial fourteen tiles.', EX_CHOW, ['concealed', 'self_draw', 'pinghu'], ['天糊', '天胡', 'heavenly']),
    H('earthly', '地糊', 'Earthly Hand', 13, 'limit', '閒家第一摸（或食莊家第一隻棄牌）食糊，按枱規。', 'Non-dealer wins on the first draw/discard, per house rule.', EX_CHOW, ['concealed', 'pinghu'], ['地糊', '地胡', 'earthly']),
    H('human', '人糊', 'Human Hand', 13, 'limit', '閒家喺第一輪未摸牌前食莊家棄牌，按枱規。', 'Non-dealer wins on the dealer\'s first discard before drawing, per house rule.', EX_CHOW, ['pinghu'], ['人糊', '人胡', 'human']),
    H('four_kongs', '十八羅漢', 'Four Kongs', 13, 'limit', '四副槓子加一對將。', 'Four kongs and a pair.', ['2m', '2m', '2m', '2m', '5p', '5p', '5p', '5p', '8s', '8s', '8s', '8s', '3z', '3z', '3z', '3z', '6m', '6m'], ['all_pongs'], ['十八羅漢', '四槓子', 'four kongs'])
  ];

  var TW_HANDS = [
    H('dealer', '莊家', 'Dealer', 1, 'dealer', '莊家食糊計一台。', 'Dealer wins: one tai.', EX_CHOW, [], ['莊家', 'dealer']),
    H('dealer_streak', '連莊拉莊', 'Dealer Streak', 2, 'dealer', '每連莊一次加兩台；連同莊家一台，連莊 n 次共 2n+1 台（本項 fan 欄為每連一次嘅增量）。', 'Plus two tai per consecutive dealer repeat; with the dealer tai, n repeats = 2n+1 tai. The fan field is the per-repeat increment.', EX_CHOW, [], ['連莊', '拉莊', 'dealer streak']),
    H('concealed', '門清', 'Fully Concealed', 1, 'condition', '無副露食糊（暗槓唔影響）。', 'No melded sets; concealed kongs allowed.', EX_CHOW, ['concealed_self', 'all_melded'], ['門清', 'concealed']),
    H('self_draw', '自摸', 'Self-Draw', 1, 'condition', '自己摸到食糊牌。', 'Winning on a self-drawn tile.', EX_CHOW, ['concealed_self'], ['自摸', 'self draw']),
    H('concealed_self', '不求人', 'Concealed Self-Draw', 2, 'condition', '門清加自摸，計兩台，唔再分開計門清、自摸。', 'Fully concealed and self-drawn: two tai, replacing concealed + self-draw.', EX_CHOW, ['concealed', 'self_draw', 'all_melded'], ['不求人', '門清自摸', 'concealed self draw']),
    H('all_melded', '全求人', 'All Melded', 2, 'condition', '五副面子全部副露，單吊將食糊。', 'All five sets melded, winning on a single pair wait.', ['5p', '5p'], ['concealed', 'concealed_self'], ['全求人', 'all melded']),
    H('pinghu', '平糊', 'Common Hand', 2, 'pattern', '全順子、將唔係三元／風牌、無花、門清。', 'All chows, non-value pair, no flowers, fully concealed.', EX_CHOW.concat(['6p', '7p', '8p']), [], ['平糊', '平胡', 'common hand']),
    H('pong_pong', '碰碰糊', 'All Pongs', 4, 'pattern', '五副刻子／槓子加一對將。', 'Five pongs/kongs and a pair.', EX_PONG.concat(['9s', '9s', '9s']), ['all_honors', 'ligu'], ['碰碰糊', '對對糊', 'all pongs']),
    H('half_flush', '混一色', 'Half Flush', 4, 'pattern', '只有一門數牌加字牌。', 'One suit plus honors.', ['2m', '3m', '4m', '5m', '6m', '7m', '8m', '8m', '8m', '5z', '5z', '5z', '3m', '3m', '3m', '9m', '9m'], ['full_flush', 'all_honors'], ['混一色', 'half flush']),
    H('full_flush', '清一色', 'Full Flush', 8, 'pattern', '全副牌只有一門數牌，無字牌。', 'Single suit, no honors.', ['1m', '2m', '3m', '3m', '4m', '5m', '6m', '7m', '8m', '7m', '8m', '9m', '2m', '3m', '4m', '5m', '5m'], ['half_flush', 'all_honors'], ['清一色', 'full flush']),
    H('three_concealed', '三暗刻', 'Three Concealed Pongs', 2, 'pattern', '三副暗刻／暗槓。', 'Three concealed pongs/kongs.', ['2m', '2m', '2m', '5p', '5p', '5p', '8s', '8s', '8s', '2s', '3s', '4s', '6m', '7m', '8m', '9p', '9p'], ['four_concealed', 'five_concealed'], ['三暗刻', 'three concealed']),
    H('four_concealed', '四暗刻', 'Four Concealed Pongs', 5, 'pattern', '四副暗刻／暗槓。', 'Four concealed pongs/kongs.', ['2m', '2m', '2m', '5p', '5p', '5p', '8s', '8s', '8s', '3z', '3z', '3z', '6m', '7m', '8m', '9p', '9p'], ['three_concealed', 'five_concealed'], ['四暗刻', 'four concealed']),
    H('five_concealed', '五暗刻', 'Five Concealed Pongs', 8, 'pattern', '五副暗刻／暗槓。', 'Five concealed pongs/kongs.', ['2m', '2m', '2m', '5p', '5p', '5p', '8s', '8s', '8s', '3z', '3z', '3z', '6m', '6m', '6m', '9p', '9p'], ['three_concealed', 'four_concealed'], ['五暗刻', 'five concealed']),
    H('small_dragons', '小三元', 'Small Dragons', 4, 'pattern', '兩副三元牌刻子加一對三元牌將。', 'Two dragon pongs and a dragon pair.', ['5z', '5z', '5z', '6z', '6z', '6z', '2m', '3m', '4m', '6s', '7s', '8s', '3p', '4p', '5p', '7z', '7z'], ['dragon_pong', 'great_dragons'], ['小三元', 'small dragons']),
    H('great_dragons', '大三元', 'Great Dragons', 8, 'pattern', '中、發、白三副刻子／槓子齊晒。', 'All three dragon pongs/kongs.', ['5z', '5z', '5z', '6z', '6z', '6z', '7z', '7z', '7z', '2m', '3m', '4m', '6s', '7s', '8s', '5p', '5p'], ['small_dragons', 'dragon_pong'], ['大三元', 'great dragons']),
    H('small_winds', '小四喜', 'Small Winds', 8, 'pattern', '三副風牌刻子加一對風牌將。', 'Three wind pongs and a wind pair.', ['1z', '1z', '1z', '2z', '2z', '2z', '3z', '3z', '3z', '2m', '3m', '4m', '6s', '7s', '8s', '4z', '4z'], ['wind_pong', 'great_winds'], ['小四喜', 'small winds']),
    H('great_winds', '大四喜', 'Great Winds', 16, 'limit', '東、南、西、北四副風牌刻子／槓子齊晒。', 'All four wind pongs/kongs.', ['1z', '1z', '1z', '2z', '2z', '2z', '3z', '3z', '3z', '4z', '4z', '4z', '2m', '3m', '4m', '5m', '5m'], ['small_winds', 'wind_pong'], ['大四喜', 'great winds']),
    H('all_honors', '字一色', 'All Honors', 16, 'limit', '全副牌都係字牌。', 'All honor tiles.', ['1z', '1z', '1z', '2z', '2z', '2z', '3z', '3z', '3z', '5z', '5z', '5z', '6z', '6z', '6z', '7z', '7z'], ['half_flush', 'full_flush', 'pong_pong'], ['字一色', 'all honors']),
    H('ligu', '嚦咕嚦咕', 'Ligu Ligu', 8, 'special', '八對半：七對加一副刻子（即八對牌加單隻嘅等價牌型）；十六隻時八對聽任何一對成刻。', 'Seven pairs plus a pong (the eight-pairs-plus-one equivalent); with 16 tiles as eight pairs, any paired tile completes it.', ['2m', '2m', '5m', '5m', '3p', '3p', '7p', '7p', '4s', '4s', '8s', '8s', '1z', '1z', '5z', '5z', '5z'], ['pong_pong', 'pinghu'], ['嚦咕嚦咕', '嚦咕', '八對半', 'ligu']),
    H('flower_kong', '花槓', 'Flower Kong', 1, 'flower', '集齊春夏秋冬或梅蘭菊竹一組花，計一台。', 'A complete set of four season or four plant flowers: one tai.', ['1f', '2f', '3f', '4f'], ['eight_immortals'], ['花槓', 'flower kong']),
    H('eight_immortals', '八仙過海', 'Eight Immortals', 8, 'special', '集齊八隻花牌。', 'All eight flower tiles.', ['1f', '2f', '3f', '4f', '5f', '6f', '7f', '8f'], ['flower_tile', 'flower_kong'], ['八仙過海', 'eight immortals']),
    H('wind_pong', '風牌', 'Wind Pong', 1, 'pattern', '門風或圈風刻子／槓子，每副一台；相同計兩台。', 'Seat/prevailing wind pong, one tai each; double if both.', ['1z', '1z', '1z'], ['small_winds', 'great_winds'], ['風牌', '門風', '圈風', 'wind']),
    H('dragon_pong', '三元牌', 'Dragon Pong', 1, 'pattern', '中、發、白刻子／槓子，每副一台。', 'Dragon pong/kong, one tai each.', ['5z', '5z', '5z'], ['small_dragons', 'great_dragons'], ['三元牌', 'dragon']),
    H('robbing_kong', '搶槓', 'Robbing the Kong', 1, 'condition', '搶其他玩家加槓嗰隻牌食糊。', 'Winning by robbing an added kong.', EX_CHOW, [], ['搶槓', 'robbing kong']),
    H('last_tile', '海底撈月', 'Last Tile Draw', 1, 'condition', '海底摸最後一隻牌食糊。', 'Winning on the last tile.', EX_CHOW, [], ['海底撈月', '海底', 'last tile']),
    H('kong_win', '槓上開花', 'Win on Kong Replacement', 1, 'condition', '槓完補牌即食糊。', 'Winning on a kong replacement tile.', EX_CHOW, [], ['槓上開花', '槓上', 'kong win']),
    H('flower_tile', '花牌', 'Correct Flower', 1, 'flower', '正花每隻一台：東春梅、南夏蘭、西秋菊、北冬竹。', 'One tai per flower matching your seat wind.', ['1f'], ['eight_immortals'], ['花牌', '正花', 'flower']),
    H('single_wait', '獨聽', 'Single Wait', 1, 'condition', '邊張、中洞或單吊獨聽食糊。', 'Winning on an edge, closed, or single-pair wait.', EX_CHOW, [], ['獨聽', '邊張', '中洞', '單吊', 'single wait'])
  ];

  var DATASETS = { hk: HK_HANDS, tw: TW_HANDS };
  function getDataset(ruleset) { return ruleset === 'tw' ? TW_HANDS : HK_HANDS; }
  function datasetById(ruleset) {
    var map = {};
    getDataset(ruleset).forEach(function (e) { map[e.id] = e; });
    return map;
  }
  function totalSetsFor(ruleset) { return ruleset === 'tw' ? 5 : 4; }
  function unitFor(ruleset, lang) {
    return ruleset === 'tw' ? t('unit_tw', lang) : t('unit_hk', lang);
  }

  /* ================= Win detection ================= */
  function isSevenPairs(tiles) {
    if (!tiles || tiles.length !== 14) return false;
    var c = counts(tiles), keys = Object.keys(c);
    return keys.length === 7 && keys.every(function (k) { return c[k] === 2 && isValidTile(k) && k[1] !== 'f'; });
  }
  function isThirteenOrphans(tiles) {
    if (!tiles || tiles.length !== 14) return false;
    var c = counts(tiles);
    return TERMINAL_HONOR_CODES.every(function (k) { return c[k] >= 1; }) &&
      Object.keys(c).every(function (k) { return TERMINAL_HONOR_CODES.indexOf(k) >= 0; });
  }
  // 嚦咕嚦咕食糊型：17 隻，七對加一副刻子（八對半）。
  function isLiguLigu(tiles) {
    if (!tiles || tiles.length !== 17) return false;
    var c = counts(tiles), pairs = 0, triplets = 0, keys = Object.keys(c);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i][1] === 'f' || !isValidTile(keys[i])) return false;
      if (c[keys[i]] === 2) pairs++;
      else if (c[keys[i]] === 3) triplets++;
      else return false;
    }
    return pairs === 7 && triplets === 1;
  }

  function findDecompositions(tiles, meldCount, options) {
    options = options || {};
    meldCount = meldCount || 0;
    var limit = options.limit || 32;
    tiles = tiles || [];
    if (tiles.some(function (c) { return !isValidTile(c) || c[1] === 'f'; })) return [];
    var totalSets = options.ruleset ? totalSetsFor(options.ruleset)
      : meldCount + (tiles.length - 2) / 3;
    if (!Number.isInteger(totalSets)) return [];
    var setsNeeded = totalSets - meldCount;
    if (setsNeeded < 0 || tiles.length !== setsNeeded * 3 + 2) return [];

    var results = [];
    // Special forms (only with no melds)
    if (meldCount === 0) {
      var c0 = counts(tiles);
      if (isSevenPairs(tiles)) results.push({ special: 'seven_pairs', pair: null, sets: [], pairs: Object.keys(c0).sort() });
      if (isThirteenOrphans(tiles)) {
        var pairCode = TERMINAL_HONOR_CODES.filter(function (k) { return c0[k] === 2; })[0] || null;
        results.push({ special: 'thirteen_orphans', pair: pairCode, sets: [], pairs: pairCode ? [pairCode] : [] });
      }
      if (isLiguLigu(tiles)) {
        var trip = Object.keys(c0).filter(function (k) { return c0[k] === 3; })[0];
        results.push({ special: 'ligu', pair: null, sets: [{ type: 'pong', tiles: [trip, trip, trip] }],
          pairs: Object.keys(c0).filter(function (k) { return c0[k] === 2; }).sort() });
      }
    }

    // Standard form: pair + sets, recursive extraction.
    var idx = {}; PLAY_TILE_CODES.forEach(function (c, i) { idx[c] = i; });
    var base = new Array(34).fill(0);
    tiles.forEach(function (c) { base[idx[c]]++; });
    if (base.some(function (n) { return n > 4; })) return results;

    function extract(arr, sets, pair) {
      if (results.length >= limit) return;
      var i = arr.findIndex(function (n) { return n > 0; });
      if (i === -1) { results.push({ special: null, pair: pair, sets: sets.slice() }); return; }
      var code = PLAY_TILE_CODES[i], p = parseTile(code);
      if (arr[i] >= 3) {
        arr[i] -= 3; sets.push({ type: 'pong', tiles: [code, code, code] });
        extract(arr, sets, pair); sets.pop(); arr[i] += 3;
      }
      if (p.type === 'suit' && p.rank <= 7 && arr[i + 1] > 0 && arr[i + 2] > 0) {
        // i+1/i+2 are same suit because suited codes are contiguous in PLAY_TILE_CODES
        arr[i]--; arr[i + 1]--; arr[i + 2]--;
        sets.push({ type: 'chow', tiles: [code, PLAY_TILE_CODES[i + 1], PLAY_TILE_CODES[i + 2]] });
        extract(arr, sets, pair); sets.pop(); arr[i]++; arr[i + 1]++; arr[i + 2]++;
      }
    }
    for (var i = 0; i < 34 && results.length < limit; i++) {
      if (base[i] >= 2) {
        var arr = base.slice(); arr[i] -= 2;
        extract(arr, [], PLAY_TILE_CODES[i]);
      }
    }
    return results;
  }

  function isWinningHand(tiles, meldCount, options) {
    return findDecompositions(tiles, meldCount || 0,
      Object.assign({}, options || {}, { limit: 1 })).length > 0;
  }

  function waitingTiles(tiles, melds, ruleset) {
    // melds: array of meld objects, or a meld count number.
    var meldList = Array.isArray(melds) ? melds : [];
    var meldCount = Array.isArray(melds) ? melds.length : (melds || 0);
    tiles = (tiles || []).filter(function (c) { return isValidTile(c) && c[1] !== 'f'; });
    var used = counts(tiles);
    meldList.forEach(function (m) { (m.tiles || []).forEach(function (c) { used[c] = (used[c] || 0) + 1; }); });
    var out = [];
    PLAY_TILE_CODES.forEach(function (code) {
      if ((used[code] || 0) >= 4) return;
      if (isWinningHand(tiles.concat([code]), meldCount, ruleset ? { ruleset: ruleset } : {})) out.push(code);
    });
    return sortTiles(out);
  }

  /* ================= Checklist / exclusion resolution ================= */
  // items: [{id, fan, ...}] — 較高番數者勝；同番時先出現者勝。回傳 {kept, excluded}
  function resolveExclusions(items, byId) {
    var sorted = items.map(function (it, i) { return { it: it, i: i }; })
      .sort(function (a, b) { return (b.it.fan - a.it.fan) || (a.i - b.i); });
    var kept = [], excluded = [];
    sorted.forEach(function (entry) {
      var it = entry.it;
      var blocker = kept.filter(function (k) {
        var kDef = byId[k.id], iDef = byId[it.id];
        return (kDef && kDef.excludes.indexOf(it.id) >= 0) ||
               (iDef && iDef.excludes.indexOf(k.id) >= 0);
      })[0];
      if (blocker) excluded.push(Object.assign({}, it, { excludedBy: blocker.id }));
      else kept.push(it);
    });
    // Restore a stable, readable order: fan descending.
    kept.sort(function (a, b) { return b.fan - a.fan; });
    return { kept: kept, excluded: excluded };
  }

  function makeItem(def, lang, count, fanOverride) {
    count = count || 1;
    return {
      id: def.id,
      name: normLang(lang) === 'en' ? def.name.en : def.name.zh,
      nameZh: def.name.zh, nameEn: def.name.en,
      fan: fanOverride != null ? fanOverride : def.fan * count,
      unitFan: def.fan, count: count, category: def.category
    };
  }

  function calculateChecklist(ruleset, selectedIds, settings) {
    settings = settings || {};
    ruleset = ruleset === 'tw' ? 'tw' : 'hk';
    var byId = datasetById(ruleset), lang = settings.lang;
    var seen = {}, raw = [], unknown = [];
    (selectedIds || []).forEach(function (sel) {
      var id = typeof sel === 'string' ? sel : sel.id;
      var count = typeof sel === 'string' ? 1 : Math.floor(sel.count || 1);
      if (!(count > 0)) return; // 負數/零 count 忽略，唔准倒扣番數
      if (!byId[id]) { unknown.push(id); return; }
      if (seen[id]) { // merge counts for repeatable items (wind/dragon/flower)
        var prev = raw.filter(function (r) { return r.id === id; })[0];
        prev.count += count; prev.fan = prev.unitFan * prev.count;
        return;
      }
      seen[id] = true;
      raw.push(makeItem(byId[id], lang, count,
        typeof sel === 'object' && sel.fan != null ? sel.fan : null));
    });
    var resolved = resolveExclusions(raw, byId);
    var rawTotal = resolved.kept.reduce(function (s, i) { return s + i.fan; }, 0);
    var cap = settings.cap != null ? settings.cap : (ruleset === 'hk' ? 13 : null);
    var total = cap != null ? Math.min(rawTotal, cap) : rawTotal;
    var minFan = settings.minFan || 0;
    return {
      ruleset: ruleset, total: total, rawTotal: rawTotal, unit: unitFor(ruleset, lang),
      items: resolved.kept, excluded: resolved.excluded, unknown: unknown,
      capped: cap != null && rawTotal > cap, cap: cap,
      minFan: minFan, meetsMinimum: total >= minFan
    };
  }

  /* ================= evaluateHand ================= */
  function correctFlowerCount(flowers, seatWind) {
    var seat = Number(normWind(seatWind)[0]); // 1東 2南 3西 4北
    var correct = [seat + 'f', (seat + 4) + 'f'];
    return flowers.filter(function (f) { return correct.indexOf(f) >= 0; }).length;
  }

  function evaluateHand(input) {
    input = input || {};
    var ruleset = input.ruleset === 'tw' ? 'tw' : 'hk';
    var settings = input.settings || {};
    var lang = input.lang || settings.lang;
    var conditions = input.conditions || {};
    var byId = datasetById(ruleset);
    var melds = input.melds || [];
    var flowers = (input.flowers || []).filter(function (c) { return isValidTile(c) && c[1] === 'f'; });
    var tiles = [];
    (input.tiles || []).forEach(function (c) {
      if (isValidTile(c) && c[1] === 'f') flowers.push(c);
      else tiles.push(c);
    });
    var seatWind = normWind(input.seatWind, '1z');
    var prevailingWind = normWind(input.prevailingWind, '1z');
    var unit = unitFor(ruleset, lang);

    function fail(reason) {
      return { win: false, total: 0, rawTotal: 0, unit: unit, items: [], excluded: [],
        capped: false, cap: settings.cap != null ? settings.cap : (ruleset === 'hk' ? 13 : null),
        meetsMinimum: false, breakdown: t('not_win', lang), reason: reason, ruleset: ruleset };
    }
    if (tiles.some(function (c) { return !isValidTile(c); })) return fail('invalid_tile');
    // 副露形狀驗證：類型/張數/牌碼/順刻形狀唔啱一律 fail-closed，唔 crash、唔扮食糊
    var meldOk = melds.every(function (m) {
      if (!m || !Array.isArray(m.tiles)) return false;
      var need = (m.type === 'kong' || m.type === 'ankong') ? 4
        : (m.type === 'chow' || m.type === 'pong') ? 3 : 0;
      if (!need || m.tiles.length !== need) return false;
      if (m.tiles.some(function (c) { return !isValidTile(c) || c[1] === 'f'; })) return false;
      if (m.type === 'chow') {
        var sorted = sortTiles(m.tiles), p0 = parseTile(sorted[0]);
        return p0.type === 'suit' && parseTile(sorted[1]).suit === p0.suit &&
          parseTile(sorted[2]).suit === p0.suit &&
          parseTile(sorted[1]).rank === p0.rank + 1 && parseTile(sorted[2]).rank === p0.rank + 2;
      }
      return m.tiles.every(function (c) { return c === m.tiles[0]; });
    });
    if (!meldOk) return fail('invalid_meld');
    // 全副牌每種最多四隻；花牌每種一隻，重複即係輸入錯誤
    var allCount = counts(tiles);
    melds.forEach(function (m) { m.tiles.forEach(function (c) { allCount[c] = (allCount[c] || 0) + 1; }); });
    if (Object.keys(allCount).some(function (c) { return allCount[c] > 4; })) return fail('invalid_tile');
    if (Object.keys(counts(flowers)).length !== flowers.length) return fail('invalid_tile');
    var decomps = findDecompositions(tiles, melds.length, { ruleset: ruleset, limit: 64 });
    if (!decomps.length) return fail('not_winning');

    var openMelds = melds.filter(function (m) { return m.type !== 'ankong'; });
    var isConcealed = conditions.concealed !== false && openMelds.length === 0;
    var selfDraw = !!conditions.selfDraw;
    var allTiles = tiles.slice();
    melds.forEach(function (m) { allTiles = allTiles.concat(m.tiles || []); });

    // Suit / honor composition (kong counts once per tile present; composition only)
    var suits = {}, hasHonor = false, hasSuit = false;
    allTiles.forEach(function (c) {
      var p = parseTile(c);
      if (p.type === 'suit') { suits[p.suit] = true; hasSuit = true; }
      if (p.type === 'honor') hasHonor = true;
    });
    var suitCount = Object.keys(suits).length;
    var allTerminalOrHonor = allTiles.every(function (c) {
      var p = parseTile(c); return p.isHonor || p.isTerminal;
    });
    var allTerminals = hasSuit && !hasHonor && allTiles.every(function (c) { return parseTile(c).isTerminal; });
    var allHonors = hasHonor && !hasSuit;
    var kongCount = melds.filter(function (m) { return m.type === 'kong' || m.type === 'ankong'; }).length;

    function candidateItems(decomp) {
      var items = [];
      function add(id, count, fanOverride) {
        if (byId[id]) items.push(makeItem(byId[id], lang, count || 1, fanOverride));
      }
      var sets = decomp.sets || [];
      // Pong sets: concealed decomposition pongs + melded pong/kong/ankong
      var pongCodes = sets.filter(function (s) { return s.type === 'pong'; })
        .map(function (s) { return s.tiles[0]; });
      melds.forEach(function (m) {
        if (m.type === 'pong' || m.type === 'kong' || m.type === 'ankong') pongCodes.push((m.tiles || [])[0]);
      });
      var dragonPongs = pongCodes.filter(function (c) { return parseTile(c) && parseTile(c).isDragon; }).length;
      var windPongCodes = pongCodes.filter(function (c) { return parseTile(c) && parseTile(c).isWind; });
      var pair = decomp.pair;
      var pairP = pair ? parseTile(pair) : null;

      // --- Special / limit patterns ---
      if (decomp.special === 'thirteen_orphans') add('thirteen_orphans');
      if (decomp.special === 'seven_pairs' && ruleset === 'hk') add('seven_pairs');
      if (decomp.special === 'ligu' && ruleset === 'tw') add('ligu');
      if (ruleset === 'hk' && melds.length === 0 && tiles.length === 14 && suitCount === 1 && !hasHonor) {
        var cc = counts(tiles), suit = Object.keys(suits)[0];
        var basePattern = { 1: 3, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 3 }, nine = true;
        for (var r = 1; r <= 9; r++) if ((cc[r + suit] || 0) < basePattern[r]) nine = false;
        if (nine) add('nine_gates');
      }
      if (allHonors) add('all_honors');
      else if (allTerminals && ruleset === 'hk') add('all_terminals');
      else if (allTerminalOrHonor && hasSuit && hasHonor && ruleset === 'hk')
        add(flowers.length > 0 ? 'flower_terminals' : 'mixed_old');
      else if (suitCount === 1 && !hasHonor) add('full_flush');
      else if (suitCount === 1 && hasHonor) add('half_flush');

      if (dragonPongs === 3) add('great_dragons');
      else if (dragonPongs === 2 && pairP && pairP.isDragon) add('small_dragons');
      else if (dragonPongs > 0) add('dragon_pong', dragonPongs);

      if (windPongCodes.length === 4) add('great_winds');
      else if (windPongCodes.length === 3 && pairP && pairP.isWind) add('small_winds');
      else {
        var windFan = 0;
        windPongCodes.forEach(function (c) {
          if (c === seatWind) windFan++;
          if (c === prevailingWind) windFan++;
        });
        if (windFan > 0) add('wind_pong', windFan);
      }

      // --- Set-shape patterns ---
      var concealedPongs = sets.filter(function (s) { return s.type === 'pong'; }).length +
        melds.filter(function (m) { return m.type === 'ankong'; }).length;
      var allPongShape = !decomp.special &&
        sets.every(function (s) { return s.type === 'pong'; }) &&
        melds.every(function (m) { return m.type !== 'chow'; });
      if (ruleset === 'hk') {
        if (allPongShape) add('all_pongs');
        if (concealedPongs === 4) add('four_concealed');
        if (kongCount === 4) add('four_kongs');
      } else {
        if (allPongShape) add('pong_pong');
        if (concealedPongs >= 5) add('five_concealed');
        else if (concealedPongs === 4) add('four_concealed');
        else if (concealedPongs === 3) add('three_concealed');
      }

      var allChowShape = !decomp.special && sets.length > 0 &&
        sets.every(function (s) { return s.type === 'chow'; }) &&
        melds.every(function (m) { return m.type === 'chow'; });
      if (allChowShape && pairP && !pairP.isDragon && !pairP.isWind) {
        if (ruleset === 'hk') add('pinghu');
        else if (!hasHonor && flowers.length === 0 && isConcealed) add('pinghu');
      }

      // --- Flowers ---
      if (ruleset === 'hk') {
        if (flowers.length === 0) add('no_flower');
        else {
          var cf = correctFlowerCount(flowers, seatWind);
          if (cf > 0) add('correct_flower', cf);
        }
      } else {
        var uniqFlowers = Object.keys(counts(flowers));
        if (uniqFlowers.length === 8) add('eight_immortals');
        else {
          var cfTw = correctFlowerCount(flowers, seatWind);
          if (cfTw > 0) add('flower_tile', cfTw);
          var flowerSets = 0;
          if (['1f', '2f', '3f', '4f'].every(function (f) { return flowers.indexOf(f) >= 0; })) flowerSets++;
          if (['5f', '6f', '7f', '8f'].every(function (f) { return flowers.indexOf(f) >= 0; })) flowerSets++;
          if (flowerSets > 0) add('flower_kong', flowerSets);
        }
      }

      // --- Conditions ---
      if (ruleset === 'tw' && isConcealed && selfDraw) add('concealed_self');
      else {
        if (isConcealed) add('concealed');
        if (selfDraw) add('self_draw');
      }
      if (ruleset === 'tw' && melds.length === totalSetsFor('tw') && openMelds.length === melds.length) add('all_melded');
      if (conditions.robbingKong) add('robbing_kong');
      if (conditions.lastTile) add('last_tile');
      if (conditions.kongWin) add('kong_win');
      if (conditions.heavenly) add('heavenly');
      if (conditions.earthly) add('earthly');
      if (conditions.human) add('human');
      if (ruleset === 'tw' && conditions.singleWait) add('single_wait');
      if (ruleset === 'tw' && (conditions.dealer || input.dealer)) {
        add('dealer');
        var streak = conditions.dealerStreak || input.dealerStreak || 0;
        if (streak > 0) add('dealer_streak', streak); // fan = 2 * streak
      }
      return items;
    }

    var best = null;
    decomps.forEach(function (decomp) {
      var resolved = resolveExclusions(candidateItems(decomp), byId);
      var rawTotal = resolved.kept.reduce(function (s, i) { return s + i.fan; }, 0);
      var cap = settings.cap != null ? settings.cap : (ruleset === 'hk' ? 13 : null);
      var total = cap != null ? Math.min(rawTotal, cap) : rawTotal;
      if (!best || total > best.total ||
          (total === best.total && resolved.kept.length > best.items.length)) {
        best = { decomp: decomp, items: resolved.kept, excluded: resolved.excluded,
          rawTotal: rawTotal, total: total, cap: cap };
      }
    });

    var minFan = settings.minFan || 0;
    var breakdown = best.items.map(function (i) {
      return i.name + ' ' + i.fan + unit;
    }).join(' + ') + ' = ' + best.total + unit +
      (best.rawTotal > best.total ? ' (' + t('capped', lang) + ' ' + best.cap + unit + ')' : '');
    return {
      win: true, ruleset: ruleset, total: best.total, rawTotal: best.rawTotal, unit: unit,
      items: best.items, excluded: best.excluded,
      capped: best.cap != null && best.rawTotal > best.cap, cap: best.cap,
      minFan: minFan, meetsMinimum: best.total >= minFan,
      breakdown: breakdown, decomposition: best.decomp
    };
  }

  /* ================= Payout =================
   * 派彩（枱規可調，預設表如下）：
   * - 預設枱（三六九／五一／一二蚊／二五雞）用明確金額表，key 為番數，金額為「每份」。
   *   三六九：3番3蚊、4番6蚊、5番9蚊、6番12蚊、7番18蚊…（半辣：每兩番倍增，中間加半）
   *   五一：3番5蚊、4番10蚊…；一二蚊：3番1蚊、4番2蚊…；二五雞：3番20、4番50…
   * - 自訂 settings {base, mode}：full 全辣 = base*2^(fan-1)；half 半辣 = base*2^floor(fan/2)；
   *   none 唔辣（線性）= base*fan。再以 settings.cap 封頂金額。
   */
  function halfTable(base) {
    // multiplier for fan 3..13: 1,2,3,4,6,8,12,16,24,32,48（每兩番 ×2）
    var mult = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48], table = { 0: 0, 1: Math.round(base / 3) || 1, 2: Math.round(base * 2 / 3) || 1 };
    mult.forEach(function (m, i) { table[i + 3] = base * m; });
    return table;
  }
  var PRESETS = {
    s369: { id: 's369', name: { zh: '三六九', en: '3-6-9' }, base: 3, mode: 'half', minFan: 3, cap: 144, table: halfTable(3) },
    wuyi: { id: 'wuyi', name: { zh: '五一', en: '5-10' }, base: 5, mode: 'half', minFan: 3, cap: 240, table: halfTable(5) },
    yier: { id: 'yier', name: { zh: '一二蚊', en: '1-2 dollars' }, base: 1, mode: 'half', minFan: 3, cap: 48, table: halfTable(1) },
    erwu: { id: 'erwu', name: { zh: '二五雞', en: '20-50' }, base: 20, mode: 'half', minFan: 3, cap: 1600,
      table: { 0: 0, 1: 5, 2: 10, 3: 20, 4: 50, 5: 100, 6: 150, 7: 200, 8: 300, 9: 400, 10: 600, 11: 800, 12: 1200, 13: 1600 } }
  };

  function resolvePayoutSettings(settings) {
    settings = settings || {};
    if (typeof settings === 'string') settings = { preset: settings };
    var preset = settings.preset ? PRESETS[settings.preset] : null;
    return {
      table: settings.table || (preset && preset.table) || null,
      base: settings.base != null ? settings.base : (preset ? preset.base : 1),
      mode: settings.mode || (preset ? preset.mode : 'half'),
      cap: settings.cap != null ? settings.cap : (preset ? preset.cap : null),
      preset: preset ? preset.id : null
    };
  }

  function payoutForFan(fan, settings) {
    fan = Math.floor(Number(fan) || 0);
    if (fan <= 0) return 0;
    var s = resolvePayoutSettings(settings), amount;
    if (s.table) {
      if (s.table[fan] != null) amount = s.table[fan];
      else {
        var keys = Object.keys(s.table).map(Number).sort(function (a, b) { return a - b; });
        var maxKey = keys[keys.length - 1];
        amount = fan > maxKey ? s.table[maxKey] * Math.pow(2, fan - maxKey) : s.table[keys[0]];
      }
    } else if (s.mode === 'full') amount = s.base * Math.pow(2, fan - 1);
    else if (s.mode === 'none') amount = s.base * fan;
    else amount = s.base * Math.pow(2, Math.floor(fan / 2)); // half
    if (s.cap != null) amount = Math.min(amount, s.cap);
    return Math.round(amount);
  }

  function payoutTable(settings, maxFan) {
    maxFan = maxFan || 13;
    var out = [];
    for (var fan = 1; fan <= maxFan; fan++) out.push({ fan: fan, amount: payoutForFan(fan, settings) });
    return out;
  }

  /*
   * handPayout：一局派彩，deltas 總和必為零。
   * 預設枱規：自摸三家各畀一份；出銃由出銃者畀一份、其餘唔使畀（台式）。
   * settings.payoutStyle='shooter_double' 改為出銃者畀兩份、其餘各一份（港式包銃）。
   * dealerMultiplier（預設 1）：涉及莊家嘅付款倍數；連莊台數已計入 fan，唔好重複計，
   *   如要另計可用 settings.streakUnit（每連莊一次、每位付款者加付金額）。
   * horse 買馬：{unit, count} 每位付款者另付 unit*count 畀食糊者；或直接傳數字作 unit。
   */
  function handPayout(opts) {
    opts = opts || {};
    var players = opts.players || [];
    if (players.length !== 4) throw new Error('handPayout requires exactly 4 players');
    if (new Set(players.map(String)).size !== 4)
      throw new Error('handPayout player names must be unique');
    function resolvePlayer(p, label) {
      var i = typeof p === 'number' ? p : players.indexOf(p);
      if (i < 0 || i >= players.length) throw new Error('Unknown ' + label + ': ' + p);
      return i;
    }
    var winner = resolvePlayer(opts.winner, 'winner');
    var selfDraw = !!opts.selfDraw;
    var shooter = selfDraw ? -1 : resolvePlayer(opts.shooter, 'shooter');
    if (!selfDraw && shooter === winner) throw new Error('Shooter cannot be the winner');
    var settings = opts.settings || {};
    var amount = payoutForFan(opts.fan, settings);
    var dealer = (opts.dealer != null ? resolvePlayer(opts.dealer, 'dealer')
      : (settings.dealer != null ? resolvePlayer(settings.dealer, 'dealer') : -1));
    var dealerMult = settings.dealerMultiplier != null ? settings.dealerMultiplier : 1;
    var streakUnit = settings.streakUnit || 0;
    var streak = opts.dealerStreak || 0;
    var horseUnit = 0, horseCount = 0;
    if (typeof opts.horse === 'number') { horseUnit = opts.horse; horseCount = 1; }
    else if (opts.horse) { horseUnit = opts.horse.unit || 0; horseCount = opts.horse.count || 0; }

    var shares = [0, 0, 0, 0]; // shares[i] = units player i pays
    if (selfDraw) players.forEach(function (_, i) { if (i !== winner) shares[i] = 1; });
    else if (settings.payoutStyle === 'shooter_double') {
      players.forEach(function (_, i) { if (i !== winner) shares[i] = i === shooter ? 2 : 1; });
    } else shares[shooter] = 1;

    var deltas = {};
    players.forEach(function (p) { deltas[p] = 0; });
    var payments = [];
    players.forEach(function (p, i) {
      if (!shares[i]) return;
      var pay = amount * shares[i];
      if (dealerMult !== 1 && (i === dealer || winner === dealer)) pay *= dealerMult;
      pay += streak * streakUnit * shares[i];
      pay += horseUnit * horseCount;
      pay = Math.round(pay);
      deltas[p] -= pay;
      deltas[players[winner]] += pay;
      payments.push({ from: p, to: players[winner], amount: pay });
    });
    return {
      fan: opts.fan, amount: amount, winner: players[winner], selfDraw: selfDraw,
      shooter: selfDraw ? null : players[shooter],
      deltas: deltas, payments: payments,
      totalWinner: deltas[players[winner]]
    };
  }

  /* ================= Settlement =================
   * settleDebts({name: amount})：正數=應收，負數=應畀，總和須為零。
   * ≤8 人用子集 DP 求最少交易數（將玩家分成最多組零和子集）；
   * >8 人用貪心（最大債權人對最大債務人）。
   */
  function greedySettle(entries) {
    // entries: [{name, amount}] amount>0 creditor, <0 debtor. Mutates copies.
    var work = entries.map(function (e) { return { name: e.name, amount: e.amount }; })
      .filter(function (e) { return Math.abs(e.amount) > 0.005; });
    var txns = [];
    while (work.length > 1) {
      work.sort(function (a, b) { return b.amount - a.amount; });
      var creditor = work[0], debtor = work[work.length - 1];
      if (creditor.amount <= 0.005 || debtor.amount >= -0.005) break;
      var pay = Math.min(creditor.amount, -debtor.amount);
      pay = Math.round(pay * 100) / 100;
      txns.push({ from: debtor.name, to: creditor.name, amount: pay });
      creditor.amount = Math.round((creditor.amount - pay) * 100) / 100;
      debtor.amount = Math.round((debtor.amount + pay) * 100) / 100;
      work = work.filter(function (e) { return Math.abs(e.amount) > 0.005; });
    }
    return txns;
  }

  function settleDebts(balances) {
    var names = Object.keys(balances || {});
    var total = names.reduce(function (s, n) { return s + balances[n]; }, 0);
    if (Math.abs(total) > 0.01) throw new Error('Balances must sum to zero (got ' + total + ')');
    var entries = names.map(function (n) { return { name: n, amount: Math.round(balances[n] * 100) / 100 }; })
      .filter(function (e) { return Math.abs(e.amount) > 0.005; });
    if (entries.length <= 1) return [];
    if (entries.length > 8) return greedySettle(entries);

    var n = entries.length, size = 1 << n;
    var subsetSum = new Array(size).fill(0);
    for (var mask = 1; mask < size; mask++) {
      var low = mask & -mask, bit = Math.log2(low);
      subsetSum[mask] = subsetSum[mask ^ low] + entries[bit].amount;
    }
    // dp[mask] = max zero-sum groups partition of mask; choice[mask] = one group
    var dp = new Array(size).fill(-Infinity), choice = new Array(size).fill(0);
    dp[0] = 0;
    for (mask = 1; mask < size; mask++) {
      // iterate submask containing lowest set bit to avoid duplicates
      var firstBit = mask & -mask;
      for (var sub = mask; sub; sub = (sub - 1) & mask) {
        if (!(sub & firstBit)) continue;
        if (Math.abs(subsetSum[sub]) < 0.005 && dp[mask ^ sub] + 1 > dp[mask]) {
          dp[mask] = dp[mask ^ sub] + 1; choice[mask] = sub;
        }
      }
    }
    var txns = [], rest = size - 1;
    while (rest) {
      var group = choice[rest] || rest;
      var members = entries.filter(function (_, i) { return group & (1 << i); });
      txns = txns.concat(greedySettle(members));
      rest ^= group;
    }
    return txns;
  }

  /* ================= Five-player rotation =================
   * rotation5(players, round)：round 由 1 起計。每局一人坐出，順序輪替；
   * 其餘四人按次序坐東、南、西、北（坐出者下一位坐東）。
   */
  function rotation5(players, round) {
    if (!players || players.length !== 5) throw new Error('rotation5 requires exactly 5 players');
    round = Math.max(1, Math.floor(round) || 1);
    var outIdx = (round - 1) % 5;
    var order = [1, 2, 3, 4].map(function (k) { return players[(outIdx + k) % 5]; });
    return {
      round: round,
      sittingOut: players[outIdx],
      nextSittingOut: players[round % 5],
      order: order,
      seats: { east: order[0], south: order[1], west: order[2], north: order[3] }
    };
  }

  /* ================= Tile SVG rendering ================= */
  var THEMES = {
    ivory: { face1: '#fffdf4', face2: '#f3ead2', edge: '#d8c9a3', side: '#e7dcc0', ink: '#1d3557', red: '#c1272d', green: '#1e7d46', blue: '#2456a6' },
    dark: { face1: '#2b2f36', face2: '#1d2026', edge: '#4a505c', side: '#14161a', ink: '#e8e4d8', red: '#ff6b5e', green: '#4ade80', blue: '#7db3ff' },
    green: { face1: '#f4fbf0', face2: '#dcefd2', edge: '#a9c79b', side: '#c4dfb4', ink: '#173d24', red: '#c1272d', green: '#177245', blue: '#2456a6' }
  };
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function textEl(x, y, size, fill, str, weight) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="' + fill +
      '" text-anchor="middle" font-family="\'Noto Serif TC\',\'Songti TC\',serif" font-weight="' +
      (weight || 700) + '">' + esc(str) + '</text>';
  }
  // 筒子圓點位置（100x140 座標系，內容區約 x 18-82, y 22-118）
  var PIN_LAYOUTS = {
    1: [[50, 70, 30]], 2: [[50, 42, 17], [50, 98, 17]],
    3: [[30, 34, 14], [50, 70, 14], [70, 106, 14]],
    4: [[32, 40, 15], [68, 40, 15], [32, 100, 15], [68, 100, 15]],
    5: [[30, 34, 13], [70, 34, 13], [50, 70, 13], [30, 106, 13], [70, 106, 13]],
    6: [[32, 32, 13], [68, 32, 13], [32, 70, 13], [68, 70, 13], [32, 108, 13], [68, 108, 13]],
    7: [[26, 28, 11], [50, 40, 11], [74, 28, 11], [32, 76, 12], [68, 76, 12], [32, 110, 12], [68, 110, 12]],
    8: [[32, 26, 11], [68, 26, 11], [32, 52, 11], [68, 52, 11], [32, 86, 11], [68, 86, 11], [32, 112, 11], [68, 112, 11]],
    9: [[26, 32, 11], [50, 32, 11], [74, 32, 11], [26, 70, 11], [50, 70, 11], [74, 70, 11], [26, 108, 11], [50, 108, 11], [74, 108, 11]]
  };
  function pinCircle(cx, cy, r, th, i) {
    var colors = [th.blue, th.green, th.red];
    var c1 = colors[i % 3], c2 = colors[(i + 1) % 3];
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + c1 + '" stroke-width="' + Math.max(3, r * 0.28) + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.55).toFixed(1) + '" fill="none" stroke="' + c2 + '" stroke-width="' + Math.max(2, r * 0.2) + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.max(2, r * 0.18).toFixed(1) + '" fill="' + c1 + '"/>';
  }
  function bambooStick(cx, cy, h, color) {
    var w = 9, x = cx - w / 2, y = cy - h / 2;
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="4.5" fill="' + color + '"/>' +
      '<rect x="' + x + '" y="' + (cy - 1.6) + '" width="' + w + '" height="3.2" fill="#ffffff" opacity="0.55"/>' +
      '<circle cx="' + cx + '" cy="' + (y + 5) + '" r="1.8" fill="#ffffff" opacity="0.7"/>';
  }
  var SOU_LAYOUTS = {
    2: [[50, 42], [50, 98]], 3: [[50, 34], [32, 100], [68, 100]],
    4: [[32, 40], [68, 40], [32, 100], [68, 100]],
    5: [[30, 34], [70, 34], [50, 70], [30, 106], [70, 106]],
    6: [[28, 36], [50, 36], [72, 36], [28, 100], [50, 100], [72, 100]],
    7: [[26, 30], [50, 42], [74, 30], [32, 92], [68, 92], [32, 118], [68, 118]],
    8: [[28, 36], [50, 36], [72, 36], [39, 70], [61, 70], [28, 104], [50, 104], [72, 104]],
    9: [[26, 32], [50, 32], [74, 32], [26, 70], [50, 70], [74, 70], [26, 108], [50, 108], [74, 108]]
  };
  function tileGlyph(code, th) {
    var p = parseTile(code);
    if (!p) return textEl(50, 82, 44, th.red, '?');
    if (p.suit === 'm') {
      return textEl(50, 58, 40, th.ink, CN_NUM[p.rank - 1]) + textEl(50, 116, 52, th.red, '萬');
    }
    if (p.suit === 'p') {
      return PIN_LAYOUTS[p.rank].map(function (c, i) { return pinCircle(c[0], c[1], c[2], th, i); }).join('');
    }
    if (p.suit === 's') {
      if (p.rank === 1) { // 一索：雀鳥圖案
        return '<g stroke="' + th.green + '" fill="none" stroke-width="4" stroke-linecap="round">' +
          '<path d="M50 34 Q30 14 20 30 Q36 34 44 48"/><path d="M50 34 Q70 14 80 30 Q64 34 56 48"/>' +
          '<path d="M42 96 Q34 118 24 124 M50 100 L50 126 M58 96 Q66 118 76 124"/></g>' +
          '<ellipse cx="50" cy="72" rx="17" ry="26" fill="' + th.green + '"/>' +
          '<ellipse cx="50" cy="78" rx="9" ry="16" fill="' + th.blue + '"/>' +
          '<circle cx="50" cy="40" r="11" fill="' + th.red + '"/>' +
          '<path d="M59 38 L74 43 L59 48 Z" fill="#e8a13a"/>' +
          '<circle cx="53" cy="37" r="2.4" fill="#ffffff"/>';
      }
      return SOU_LAYOUTS[p.rank].map(function (pos, i) {
        var color = (p.rank === 5 && i === 2) ? th.red : (i % 3 === 2 ? th.blue : th.green);
        return bambooStick(pos[0], pos[1], p.rank >= 7 ? 26 : 32, color);
      }).join('');
    }
    if (p.suit === 'z') {
      if (p.rank === 7) { // 白板
        return '<rect x="26" y="34" width="48" height="72" rx="6" fill="none" stroke="' + th.blue + '" stroke-width="6"/>' +
          '<rect x="36" y="44" width="28" height="52" rx="4" fill="none" stroke="' + th.blue + '" stroke-width="2.5"/>';
      }
      var color = p.rank === 5 ? th.red : (p.rank === 6 ? th.green : th.ink);
      return textEl(50, 98, 64, color, HONOR_ZH[p.rank - 1]);
    }
    // 花牌
    var flowerColors = [th.red, th.green, th.blue, th.ink];
    var fc = flowerColors[(p.rank - 1) % 4];
    var petals = '';
    for (var i = 0; i < 5; i++) {
      var a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
      petals += '<circle cx="' + (50 + Math.cos(a) * 11).toFixed(1) + '" cy="' + (38 + Math.sin(a) * 11).toFixed(1) +
        '" r="8" fill="' + fc + '" opacity="0.75"/>';
    }
    return petals + '<circle cx="50" cy="38" r="6" fill="#e8a13a"/>' +
      textEl(50, 112, 46, fc, FLOWER_ZH[p.rank - 1]) +
      textEl(84, 24, 17, th.ink, String(p.rank));
  }

  var svgUid = 0;
  function tileInner(code, th, uid) {
    return '<defs><linearGradient id="face' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + th.face1 + '"/><stop offset="1" stop-color="' + th.face2 + '"/>' +
      '</linearGradient></defs>' +
      '<rect x="3" y="7" width="94" height="130" rx="12" fill="' + th.side + '"/>' +
      '<rect x="3" y="3" width="94" height="130" rx="12" fill="url(#face' + uid + ')" stroke="' + th.edge + '" stroke-width="2"/>' +
      '<rect x="9" y="9" width="82" height="118" rx="9" fill="none" stroke="' + th.edge + '" stroke-width="1" opacity="0.7"/>' +
      tileGlyph(code, th);
  }

  function renderSVG(code, options) {
    options = options || {};
    var size = options.size || 64;
    var th = THEMES[options.theme] || THEMES.ivory;
    var name = TILE_NAMES[code] ? TILE_NAMES[code].zh : String(code);
    var uid = ++svgUid;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + Math.round(size * 1.4) +
      '" viewBox="0 0 100 140" role="img" aria-label="' + esc(name) + '"><title>' + esc(name) + '</title>' +
      tileInner(code, th, uid) + '</svg>';
  }

  function renderStrip(codes, options) {
    options = options || {};
    var size = options.size || 48;
    var gap = options.gap != null ? options.gap : 4;
    var th = THEMES[options.theme] || THEMES.ivory;
    var step = 100 + gap * (100 / size);
    var width = codes.length ? step * codes.length - (step - 100) : 0;
    var groups = codes.map(function (code, i) {
      return '<g transform="translate(' + (i * step).toFixed(1) + ',0)">' + tileInner(code, th, ++svgUid) + '</g>';
    }).join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(size * width / 100) +
      '" height="' + Math.round(size * 1.4) + '" viewBox="0 0 ' + width.toFixed(1) + ' 140" role="img">' +
      groups + '</svg>';
  }

  var MahjongTiles = {
    TILE_NAMES: TILE_NAMES, ALL_TILE_CODES: ALL_TILE_CODES, PLAY_TILE_CODES: PLAY_TILE_CODES,
    parseTile: parseTile, isValidTile: isValidTile, sortTiles: sortTiles, counts: counts,
    renderSVG: renderSVG, renderStrip: renderStrip, THEMES: THEMES
  };

  /* ================= Exports ================= */
  var MahjongEngine = {
    I18N: I18N, t: t, normLang: normLang,
    TILE_NAMES: TILE_NAMES, ALL_TILE_CODES: ALL_TILE_CODES, PLAY_TILE_CODES: PLAY_TILE_CODES,
    TERMINAL_HONOR_CODES: TERMINAL_HONOR_CODES,
    parseTile: parseTile, isValidTile: isValidTile, sortTiles: sortTiles, counts: counts, normWind: normWind,
    HK_HANDS: HK_HANDS, TW_HANDS: TW_HANDS, DATASETS: DATASETS,
    getDataset: getDataset, datasetById: datasetById, totalSetsFor: totalSetsFor, unitFor: unitFor,
    isSevenPairs: isSevenPairs, isThirteenOrphans: isThirteenOrphans, isLiguLigu: isLiguLigu,
    findDecompositions: findDecompositions, isWinningHand: isWinningHand, waitingTiles: waitingTiles,
    calculateChecklist: calculateChecklist, evaluateHand: evaluateHand,
    PRESETS: PRESETS, payoutForFan: payoutForFan, payoutTable: payoutTable, handPayout: handPayout,
    settleDebts: settleDebts, rotation5: rotation5,
    MahjongTiles: MahjongTiles
  };
  MahjongEngine.MahjongEngine = MahjongEngine;

  if (typeof module !== 'undefined' && module.exports) module.exports = MahjongEngine;
  if (root) { root.MahjongEngine = MahjongEngine; root.MahjongTiles = MahjongTiles; }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
