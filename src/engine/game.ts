// ゲームの状態遷移の中心。reduce(state, action) は新しい state を返す（元の state は変えない）。
// メッセージ（queue）が残っているあいだは ACK しか受け付けない。

import { CARDS, CARD_IDS, HAND_MAX, SHOP_IDS } from '../data/cards';
import { CHARACTERS } from '../data/characters';
import { FERRY, NODE, NODES, REGIONS, START_STATION, STATION_IDS } from '../data/map';
import { CATEGORY_LABEL, PROP, PROPS_BY_STATION } from '../data/properties';
import { formatRyo } from './format';
import { dist, nextOptions, reachableEnds, stepToward } from './graph';
import { newSeed, pick, pickWeighted, rand, randInt } from './rng';
import type { Action, CardId, GameConfig, GameState, HighlightKey, Msg, Player, PropCategory, Property, RegionId, SettlementRow } from './types';

export const START_MONEY = 10000;
/** バランス調整用：物件の収益の倍率 */
export const INCOME_SCALE = 1;
/** 物件を売るときは買った値段の何割で売れるか */
export const SELL_RATE = 0.7;

export const yearFactor = (year: number) => 1 + 0.3 * (year - 1);
export const round100 = (n: number) => Math.round(n / 100) * 100;
/** ふくマス・とほほマスの金額（100両単位。年がたつと yearFactor 倍になる） */
export const PLUS_RANGE = [8, 20] as const;
export const MINUS_RANGE = [6, 16] as const;
export const income = (p: Property) => Math.round((p.price * p.rate * INCOME_SCALE) / 100 / 10) * 10;

export const cur = (s: GameState): Player => s.players[s.turn];
export const nameOf = (s: GameState, id: number) => s.players[id].name;
export const stationName = (id: string) => NODE[id]?.name ?? id;

/** いちばん近い駅（マス数で数える） */
export function nearestStation(id: string): string {
  let best = STATION_IDS[0];
  for (const st of STATION_IDS) if (dist(id, st) < dist(id, best)) best = st;
  return best;
}
/** フェリーの乗り場の場所（「関東の なっとう町のそば」） */
export function ferryPlace(id: string): string {
  const st = nearestStation(id);
  return `${REGIONS[NODE[st].region].name}の ${NODE[st].name}のそば`;
}

export function ownedProps(s: GameState, player: number): Property[] {
  return Object.entries(s.owner)
    .filter(([, o]) => o === player)
    .map(([id]) => PROP[id]);
}

export function isMonopoly(s: GameState, station: string, player: number): boolean {
  return PROPS_BY_STATION[station].every((p) => s.owner[p.id] === player);
}

export function assets(s: GameState, player: number): number {
  return s.players[player].money + ownedProps(s, player).reduce((a, p) => a + p.price, 0);
}

// ---------------------------------------------------------------- 景気
/** 景気ニュースの倍率：好景気の地方・不景気の種類・ニュース速報の駅 */
export const BOOM_MULT = 1.5;
export const SLUMP_MULT = 0.6;
export const HOT_MULT = 2;

/** 今年の景気による、物件の収益の倍率 */
export function newsMult(s: GameState, p: Property): number {
  const e = s.economy;
  if (!e) return 1;
  let m = 1;
  if (NODE[p.station].region === e.boom) m *= BOOM_MULT;
  if (p.cat === e.slump) m *= SLUMP_MULT;
  if (e.hot === p.station) m *= HOT_MULT;
  return m;
}

/** 今年の景気をふくめた、物件の年収益（決算でもらえる額。ひとりじめの2倍は別） */
export const propIncome = (s: GameState, p: Property) => Math.round((income(p) * newsMult(s, p)) / 10) * 10;

/** 決算でもらえる見込みの収益 */
export function yearlyIncome(s: GameState, player: number): { income: number; monopolies: number } {
  const props = ownedProps(s, player);
  const stations = new Set(props.map((p) => p.station));
  let total = 0;
  let monopolies = 0;
  for (const st of stations) {
    const mono = isMonopoly(s, st, player);
    if (mono) monopolies++;
    for (const p of props) if (p.station === st) total += propIncome(s, p) * (mono ? 2 : 1);
  }
  return { income: total, monopolies };
}

// ---------------------------------------------------------------- 開始

export function createGame(cfg: GameConfig): GameState {
  const s: GameState = {
    version: 1,
    rng: cfg.seed ?? newSeed(),
    years: cfg.years,
    kumosukeOn: cfg.kumosuke,
    year: 1,
    month: 1,
    turn: 0,
    players: cfg.players.map((pc, id) => ({
      ...pc,
      id,
      pos: START_STATION,
      money: START_MONEY,
      cards: [],
      arrivals: 0,
      sleep: 0,
      maneki: false,
      lastIncome: 0,
      kumoDamage: 0,
    })),
    destination: START_STATION,
    prevDestination: START_STATION,
    kumo: null,
    kumoMoved: false,
    owner: {},
    phase: { t: 'action' },
    queue: [],
    rollId: 0,
    log: [],
    history: [],
    highlights: {},
  };
  s.history!.push(s.players.map((p) => assets(s, p.id)));
  // スタートから少し遠い駅を最初のおまつり会場にする
  s.destination = chooseDestination(s, START_STATION);
  // 全員に1枚ずつカードを配る
  for (const p of s.players) p.cards.push('kakeashi');
  s.queue.push({
    tone: 'event',
    title: 'ようこそ、ぽんぽこ列島へ！',
    text: `${s.years}年かけて列島をめぐり、いちばんのお金もちを目指そう。\nみんなに「かけあし靴」を1枚ずつ配ったよ。`,
    speaker: 'hoo',
    expr: 'happy',
  });
  s.queue.push({
    tone: 'event',
    title: 'おまつり会場',
    focus: s.destination,
    text: `最初のおまつり会場は「${stationName(s.destination)}」！\n一番に着くと賞金がもらえるぞ。`,
    speaker: 'hoo',
  });
  announceEconomy(s);
  return s;
}

/** 次のおまつり会場は、今の会場から近すぎず遠すぎない駅（日本中を少しずつ旅していく） */
const DEST_MIN = 10;
const DEST_MAX = 28;

function chooseDestination(s: GameState, from: string): string {
  const d = (id: string) => dist(from, id);
  let pool = STATION_IDS.filter((id) => id !== from && d(id) >= DEST_MIN && d(id) <= DEST_MAX);
  if (pool.length === 0) pool = STATION_IDS.filter((id) => id !== from && d(id) >= DEST_MIN);
  if (pool.length === 0) pool = STATION_IDS.filter((id) => id !== from);
  return pick(s, pool);
}

// ---------------------------------------------------------------- reduce

export function reduce(prev: GameState, a: Action): GameState {
  if (prev.queue.length > 0) {
    if (a.t !== 'ACK') return prev;
    const s = structuredClone(prev);
    s.queue.shift();
    advance(s);
    return s;
  }
  const s = structuredClone(prev);
  const ok = apply(s, a);
  if (!ok) return prev;
  advance(s);
  return s;
}

/** メッセージがなく手番終わりなら、次の人へ進める */
function advance(s: GameState) {
  let guard = 0;
  while (s.queue.length === 0 && s.phase.t === 'end' && guard++ < 10) nextTurn(s);
}

function apply(s: GameState, a: Action): boolean {
  const ph = s.phase;
  const p = cur(s);
  switch (ph.t) {
    case 'action':
      if (a.t === 'ROLL') {
        startMove(s, 1);
        return true;
      }
      if (a.t === 'USE_CARD') return useCard(s, a.index, a.num, a.target, a.station);
      return false;

    case 'moving':
      if (a.t === 'STEP' && ph.options === null && ph.steps > 0) {
        const toward = ph.goal ? stepToward(p.pos, ph.prev, ph.steps, ph.goal) : null;
        stepTo(s, toward ?? nextOptions(p.pos, ph.prev)[0]);
        return true;
      }
      // 止まれるマスを選ぶと、そこまで分かれ道も自動で進む
      if (a.t === 'GOAL' && ph.steps > 0 && reachableEnds(p.pos, ph.prev, ph.steps).has(a.to)) {
        ph.goal = a.to;
        ph.options = null;
        return true;
      }
      if (a.t === 'DIR' && ph.options?.includes(a.to)) {
        stepTo(s, a.to);
        return true;
      }
      return false;

    case 'buy':
      if (a.t === 'BUY') return buyProperty(s, a.prop, ph.station);
      if (a.t === 'BUY_SET') {
        if (!canBuySet(s, a.props, ph.station)) return false;
        for (const id of a.props) buyProperty(s, id, ph.station);
        s.phase = { t: 'end' };
        return true;
      }
      if (a.t === 'DONE') {
        s.phase = { t: 'end' };
        return true;
      }
      return false;

    case 'ferry':
      if (a.t === 'RIDE') {
        rideFerry(s, ph.to);
        return true;
      }
      if (a.t === 'DONE') {
        s.phase = { t: 'end' };
        return true;
      }
      return false;

    case 'shop':
      if (a.t === 'BUY_CARD') {
        const def = CARDS[a.card];
        if (!ph.items.includes(a.card) || p.money < def.price || p.cards.length >= HAND_MAX) return false;
        p.money -= def.price;
        p.cards.push(a.card);
        log(s, `${p.name}が${def.name}を買った`);
        return true;
      }
      if (a.t === 'DONE') {
        s.phase = { t: 'end' };
        return true;
      }
      return false;

    case 'sell':
      if (a.t === 'SELL') {
        if (s.owner[a.prop] !== p.id) return false;
        const pr = PROP[a.prop];
        delete s.owner[a.prop];
        const got = round100(pr.price * SELL_RATE);
        p.money += got;
        log(s, `${p.name}が${pr.name}を${got}両で売った`);
        if (p.money >= 0 || ownedProps(s, p.id).length === 0) s.phase = { t: ph.next };
        return true;
      }
      if (a.t === 'DONE' && (p.money >= 0 || ownedProps(s, p.id).length === 0)) {
        s.phase = { t: ph.next };
        return true;
      }
      return false;

    default:
      return false;
  }
}

// ---------------------------------------------------------------- 移動

function startMove(s: GameState, diceCount: number, forced?: number) {
  const p = cur(s);
  const sleepy = p.sleep > 0;
  if (sleepy) p.sleep--;
  const dice = forced !== undefined ? [forced] : Array.from({ length: diceCount }, () => randInt(s, 1, sleepy ? 3 : 6));
  const steps = dice.reduce((a, b) => a + b, 0);
  s.rollId++;
  s.phase = { t: 'moving', steps, dice, prev: null, options: null, walked: 0, ...(sleepy ? { sleepy: true } : {}) };
  refreshOptions(s);
  log(s, `${p.name}は${dice.join('+')}で${steps}マス`);
}

function refreshOptions(s: GameState) {
  const ph = s.phase;
  if (ph.t !== 'moving') return;
  const p = cur(s);
  if (ph.goal && !stepToward(p.pos, ph.prev, ph.steps, ph.goal)) ph.goal = undefined;
  const opts = nextOptions(p.pos, ph.prev);
  ph.options = opts.length > 1 && !ph.goal ? opts : null;
}

function stepTo(s: GameState, to: string) {
  const ph = s.phase;
  if (ph.t !== 'moving') return;
  const p = cur(s);
  const from = p.pos;
  p.pos = to;
  ph.prev = from;
  ph.steps--;
  ph.walked++;
  checkKumoContact(s, to);
  // おまつり会場は ぴったりの目で止まったときだけ到着（通りすぎるだけでは着かない）
  if (ph.steps <= 0) {
    if (to === s.destination) arrive(s);
    else land(s);
    return;
  }
  refreshOptions(s);
}

function checkKumoContact(s: GameState, at: string) {
  if (s.kumo === null || s.kumoMoved) return;
  const mover = cur(s);
  if (s.kumo === mover.id) {
    const others = s.players.filter((q) => q.id !== mover.id && q.pos === at);
    if (others.length === 0) return;
    const to = others[0];
    s.kumo = to.id;
    s.kumoMoved = true;
    s.queue.push({
      tone: 'kumo',
      title: 'すれちがい！',
      text: `くもすけが ${to.name}さんに 乗りうつった！`,
      speaker: 'kumo',
      expr: 'happy',
      player: to.id,
    });
  } else if (s.players[s.kumo].pos === at) {
    const from = s.players[s.kumo];
    s.kumo = mover.id;
    s.kumoMoved = true;
    s.queue.push({
      tone: 'kumo',
      title: 'すれちがい！',
      text: `${from.name}さんの くもすけが ${mover.name}さんに 乗りうつってきた！`,
      speaker: 'kumo',
      expr: 'happy',
      player: mover.id,
    });
  }
}

// ---------------------------------------------------------------- 止まったマス

function land(s: GameState) {
  const p = cur(s);
  const node = NODE[p.pos];
  const yf = yearFactor(s.year);
  switch (node.kind) {
    case 'station':
      s.phase = { t: 'buy', station: node.id };
      return;
    case 'plus': {
      const amt = round100(randInt(s, PLUS_RANGE[0], PLUS_RANGE[1]) * 100 * yf);
      p.money += amt;
      note(s, 'luck', p.id, amt, `ふくマスで ${formatRyo(amt)} もらった`);
      s.queue.push({ tone: 'good', title: 'ふくマス', text: `${formatRyo(amt)} もらった！`, speaker: p.charId, expr: 'happy', player: p.id, delta: amt });
      s.phase = { t: 'end' };
      return;
    }
    case 'minus': {
      const amt = round100(randInt(s, MINUS_RANGE[0], MINUS_RANGE[1]) * 100 * yf);
      if (useOmamori(s, p, 'とほほマス')) {
        s.phase = { t: 'end' };
        return;
      }
      p.money -= amt;
      const why = pick(s, MINUS_REASONS);
      note(s, 'loss', p.id, amt, `とほほマスで ${formatRyo(amt)} はらった`);
      s.queue.push({ tone: 'bad', title: 'とほほマス', text: `${why}\n${formatRyo(amt)} はらった…`, speaker: p.charId, expr: 'sad', player: p.id, delta: -amt });
      checkDebt(s, 'end');
      return;
    }
    case 'card': {
      if (p.cards.length >= HAND_MAX) {
        s.queue.push({ tone: 'info', title: 'ふだマス', text: '手札がいっぱいで、カードをもらえなかった…', speaker: p.charId, expr: 'sad', player: p.id });
      } else {
        const c = drawCard(s);
        p.cards.push(c);
        s.queue.push({ tone: 'good', title: 'ふだマス', text: `「${CARDS[c].icon} ${CARDS[c].name}」を手に入れた！`, speaker: p.charId, expr: 'happy', player: p.id });
      }
      s.phase = { t: 'end' };
      return;
    }
    case 'shop': {
      const pool = [...SHOP_IDS];
      const items: CardId[] = [];
      while (items.length < 5 && pool.length > 0) items.push(pool.splice(Math.floor(rand(s) * pool.length), 1)[0]);
      s.phase = { t: 'shop', items };
      return;
    }
    case 'omikuji':
      omikuji(s);
      return;
    case 'ferry':
      s.phase = { t: 'ferry', to: FERRY[node.id] };
      return;
  }
}

/** フェリーで相手の乗り場まで一気に行く（そこで手番はおわり） */
function rideFerry(s: GameState, to: string) {
  const p = cur(s);
  p.pos = to;
  log(s, `${p.name}はフェリーで${ferryPlace(to)}へ`);
  s.queue.push({ tone: 'good', title: '⛴ フェリー', text: `${ferryPlace(to)}に 着いた！`, speaker: p.charId, expr: 'happy', player: p.id });
  checkKumoContact(s, to);
  s.phase = { t: 'end' };
}

const MINUS_REASONS = [
  'たぬきの落とし穴に はまった！',
  'おさいふに 穴があいていた！',
  'ついつい おみやげを 買いすぎた！',
  'にわか雨で 傘を買った！',
  'げたの鼻緒が 切れた！',
  'カラスに おにぎりを 取られた！',
];

function drawCard(s: GameState): CardId {
  return CARD_IDS[pickWeighted(s, CARD_IDS.map((id) => CARDS[id].weight))];
}

function useOmamori(s: GameState, p: Player, what: string): boolean {
  const i = p.cards.indexOf('omamori');
  if (i < 0) return false;
  p.cards.splice(i, 1);
  s.queue.push({ tone: 'good', title: 'おまもり', text: `おまもりが ${what}から 守ってくれた！`, speaker: p.charId, expr: 'happy', player: p.id });
  return true;
}

/** お金がマイナスになったら物件を売ってもらう */
function checkDebt(s: GameState, next: 'action' | 'end') {
  const p = cur(s);
  if (p.money < 0 && ownedProps(s, p.id).length > 0) {
    s.phase = { t: 'sell', next };
    s.queue.push({ tone: 'bad', title: 'お金がたりない！', text: '物件を売って、お金をつくろう。', speaker: 'hoo', player: p.id });
  } else {
    s.phase = { t: next };
  }
}

export const FORTUNES = [
  { name: '大吉', w: 10, help: 'お金が たくさんもらえる' },
  { name: '中吉', w: 20, help: 'お金と カード1枚' },
  { name: '吉', w: 30, help: 'お金がもらえる' },
  { name: '小吉', w: 20, help: 'お金が ちょっぴりもらえる' },
  { name: '凶', w: 20, help: 'お金を はらう' },
];

function omikuji(s: GameState) {
  const p = cur(s);
  const yf = yearFactor(s.year);
  const f = pickWeighted(s, FORTUNES.map((x) => x.w));
  const title = `おみくじ：${FORTUNES[f].name}`;
  const luck = { fortune: FORTUNES[f].name };
  s.phase = { t: 'end' };
  if (f === 0) {
    const amt = round100(randInt(s, 30, 50) * 100 * yf);
    p.money += amt;
    note(s, 'luck', p.id, amt, `おみくじで 大吉！ ${formatRyo(amt)} もらった`);
    s.queue.push({ ...luck, tone: 'good', title, text: `神さまから ${formatRyo(amt)} の おめぐみ！`, speaker: p.charId, expr: 'happy', player: p.id, delta: amt });
  } else if (f === 1) {
    const amt = round100(1000 * yf);
    p.money += amt;
    let text = `${formatRyo(amt)} もらった！`;
    if (p.cards.length < HAND_MAX) {
      const c = drawCard(s);
      p.cards.push(c);
      text += `\nさらに「${CARDS[c].icon} ${CARDS[c].name}」も もらった！`;
    }
    s.queue.push({ ...luck, tone: 'good', title, text, speaker: p.charId, expr: 'happy', player: p.id, delta: amt });
  } else if (f === 2) {
    const amt = round100(randInt(s, 15, 25) * 100 * yf);
    p.money += amt;
    note(s, 'luck', p.id, amt, `おみくじで 吉！ ${formatRyo(amt)} もらった`);
    s.queue.push({ ...luck, tone: 'good', title, text: `${formatRyo(amt)} もらった！`, speaker: p.charId, expr: 'happy', player: p.id, delta: amt });
  } else if (f === 3) {
    const amt = round100(500 * yf);
    p.money += amt;
    s.queue.push({ ...luck, tone: 'good', title, text: `ちょっぴり ${formatRyo(amt)} もらった。`, speaker: p.charId, expr: 'normal', player: p.id, delta: amt });
  } else {
    if (useOmamori(s, p, '凶')) {
      Object.assign(s.queue[s.queue.length - 1], luck);
      return;
    }
    const amt = round100(randInt(s, 15, 25) * 100 * yf);
    p.money -= amt;
    note(s, 'loss', p.id, amt, `おみくじで 凶… おさい銭に ${formatRyo(amt)}`);
    s.queue.push({ ...luck, tone: 'bad', title, text: `おさい銭を はずみすぎた…\n${formatRyo(amt)} はらった。`, speaker: p.charId, expr: 'sad', player: p.id, delta: -amt });
    checkDebt(s, 'end');
  }
  if (f <= 2 && s.kumo === p.id) {
    s.kumo = null;
    s.queue.push({ tone: 'kumo', title: 'おはらい', text: 'おみくじの ごりやくで、くもすけが 逃げていった！', speaker: 'kumo', expr: 'sad', player: p.id });
  }
}

/** いまのおまつり会場に一番に着いたときの賞金（8月は2倍） */
export function arrivalBonus(s: GameState): number {
  const d = Math.max(dist(s.prevDestination, s.destination), 6);
  return round100((5000 + 250 * d) * yearFactor(s.year)) * (s.month === 8 ? 2 : 1);
}

function arrive(s: GameState) {
  const p = cur(s);
  const summer = s.month === 8 ? 2 : 1;
  const bonus = arrivalBonus(s);
  p.money += bonus;
  p.arrivals++;
  note(s, 'prize', p.id, bonus, `${stationName(s.destination)}に 一番のりして 賞金 ${formatRyo(bonus)}`);
  s.queue.push({
    tone: 'arrival',
    title: 'おまつり会場に一番のり！',
    text: `${p.name}さん、おめでとう！\n賞金 ${formatRyo(bonus)}${summer > 1 ? '（夏祭りで2倍！）' : ''}`,
    speaker: p.charId,
    expr: 'happy',
    player: p.id,
    delta: bonus,
  });
  const old = s.destination;
  s.prevDestination = old;
  s.destination = chooseDestination(s, old);
  s.queue.push({
    tone: 'event',
    title: 'つぎのおまつり会場',
    focus: s.destination,
    text: `つぎのおまつり会場は「${stationName(s.destination)}」！`,
    speaker: 'hoo',
  });
  if (s.kumosukeOn && s.players.length > 1) {
    const others = s.players.filter((q) => q.id !== p.id);
    const maxD = Math.max(...others.map((q) => dist(q.pos, old)));
    const far = others.filter((q) => dist(q.pos, old) === maxD);
    const victim = pick(s, far);
    const already = s.kumo === victim.id;
    s.kumo = victim.id;
    s.queue.push({
      tone: 'kumo',
      title: 'くもすけ',
      text: already
        ? `くもすけは ${victim.name}さんに くっついたまま…`
        : `いちばん遠くにいた ${victim.name}さんに くもすけが くっついた！`,
      speaker: 'kumo',
      expr: 'happy',
      player: victim.id,
    });
  }
  s.phase = { t: 'buy', station: old };
}

// ---------------------------------------------------------------- 物件

/** まとめて買えるか：1件以上・同じ物件はなし・どれもこの駅の売り物・合計を払える */
export function canBuySet(s: GameState, ids: string[], station: string): boolean {
  if (ids.length === 0 || new Set(ids).size !== ids.length) return false;
  let total = 0;
  for (const id of ids) {
    const pr = PROP[id];
    if (!pr || pr.station !== station || s.owner[id] !== undefined) return false;
    total += pr.price;
  }
  return total <= cur(s).money;
}

function buyProperty(s: GameState, propId: string, station: string): boolean {
  const p = cur(s);
  const pr = PROP[propId];
  if (!pr || pr.station !== station || s.owner[propId] !== undefined || p.money < pr.price) return false;
  s.owner[propId] = p.id;
  p.money -= pr.price;
  log(s, `${p.name}が${pr.name}を買った`);
  note(s, 'buy', p.id, pr.price, `${stationName(station)}の「${pr.name}」を ${formatRyo(pr.price)}で 買った`);
  if (isMonopoly(s, station, p.id)) {
    s.queue.push({
      tone: 'good',
      celebrate: true,
      title: 'ひとりじめ！',
      text: `${stationName(station)}の物件を ぜんぶ手に入れた！\n決算の収益が2倍になるぞ。`,
      speaker: p.charId,
      expr: 'happy',
      player: p.id,
    });
  }
  return true;
}

// ---------------------------------------------------------------- カード

/** ぴったり札で選べる いちばん大きい数（ねむっている間は3まで） */
export const pittariMax = (p: Player) => (p.sleep > 0 ? 3 : 6);

/** いまそのカードを使えないなら、その理由（使えるなら null）。画面・CPU・ルールで共通 */
/**
 * ひとりじめできそうな駅：自分だけが物件を持っていて、まだ売り物が残っている駅。
 * left は残りの売り物（安い順）
 */
export function reachStations(s: GameState, pid: number): { station: string; left: Property[] }[] {
  const out: { station: string; left: Property[] }[] = [];
  for (const st of STATION_IDS) {
    let mine = 0;
    let other = false;
    const left: Property[] = [];
    for (const pr of PROPS_BY_STATION[st]) {
      const o = s.owner[pr.id];
      if (o === undefined) left.push(pr);
      else if (o === pid) mine++;
      else other = true;
    }
    if (mine > 0 && !other && left.length > 0) out.push({ station: st, left: left.sort((a, b) => a.price - b.price) });
  }
  return out;
}

/**
 * ひとりじめ切符で行ける駅：ほかの人が物件を持っていなくて、残りの売り物を ぜんぶ買えるお金がある駅
 * （着いたら その場で ひとりじめできる駅だけ）。
 * 今いる駅と おまつり会場はのぞく（会場は ぴったり止まらないと着かないので）。
 * 自分が持っている駅（あと少しで ひとりじめ）が先、そのあとは 残りを全部買う値段の安い順。
 */
export function kippuStations(s: GameState, p: Player): { station: string; left: Property[]; mine: number; cost: number }[] {
  const out: { station: string; left: Property[]; mine: number; cost: number }[] = [];
  for (const st of STATION_IDS) {
    if (st === p.pos || st === s.destination) continue;
    let mine = 0;
    let other = false;
    const left: Property[] = [];
    for (const pr of PROPS_BY_STATION[st]) {
      const o = s.owner[pr.id];
      if (o === undefined) left.push(pr);
      else if (o === p.id) mine++;
      else other = true;
    }
    if (other || left.length === 0) continue;
    const cost = left.reduce((a, pr) => a + pr.price, 0);
    if (cost > p.money) continue;
    left.sort((a, b) => a.price - b.price);
    out.push({ station: st, left, mine, cost });
  }
  return out.sort((a, b) => Number(b.mine > 0) - Number(a.mine > 0) || a.cost - b.cost);
}

/** おみせ切符で行ける みせマス（今いるマスはのぞく）。近い順 */
export function shopSquares(p: Player): string[] {
  return NODES.filter((n) => n.kind === 'shop' && n.id !== p.pos)
    .map((n) => n.id)
    .sort((a, b) => dist(p.pos, a) - dist(p.pos, b));
}

export function cardBlocked(s: GameState, p: Player, id: CardId): string | null {
  if (CARDS[id].passive) return '持っているだけで効く';
  if ((id === 'kakeashi' || id === 'hayate') && p.sleep > 0) return `ねむっていて 使えない（あと${p.sleep}回）`;
  if (id === 'teruteru' && (s.kumo !== p.id || s.players.length < 2)) return 'くもすけがいないと使えない';
  if (id === 'maneki' && p.maneki) return 'もう効いている（次の決算で1.5倍）';
  if (id === 'kippu' && kippuStations(s, p).length === 0) return 'ひとりじめできる駅がない（残りを ぜんぶ買えるお金が いる）';
  return null;
}

function useCard(s: GameState, index: number, num?: number, target?: number, station?: string): boolean {
  const p = cur(s);
  const id = p.cards[index];
  if (!id) return false;
  const def = CARDS[id];
  if (cardBlocked(s, p, id)) return false;
  if (id === 'pittari' && (num === undefined || num < 1 || num > pittariMax(p) || !Number.isInteger(num))) return false;
  if (id === 'koukan' && (target === undefined || target === p.id || !s.players[target])) return false;
  if (id === 'kippu' && !kippuStations(s, p).some((r) => r.station === station)) return false;
  if (id === 'omise' && (station === undefined || !shopSquares(p).includes(station))) return false;

  p.cards.splice(index, 1);
  log(s, `${p.name}が${def.name}を使った`);
  const yf = yearFactor(s.year);
  switch (id) {
    case 'kakeashi':
      startMove(s, 2);
      break;
    case 'hayate':
      startMove(s, 3);
      break;
    case 'pittari':
      startMove(s, 1, num);
      break;
    case 'fusen': {
      const to = pick(s, STATION_IDS.filter((st) => st !== p.pos));
      p.pos = to;
      s.rollId++;
      s.queue.push({ tone: 'info', title: 'ふうせん', text: `ふわふわ〜っと「${stationName(to)}」へ 飛んでいった！`, speaker: p.charId, expr: 'happy', player: p.id });
      if (to === s.destination) arrive(s);
      else s.phase = { t: 'buy', station: to };
      break;
    }
    case 'kippu': {
      const to = station!;
      const left = PROPS_BY_STATION[to].filter((pr) => s.owner[pr.id] === undefined).length;
      const mine = PROPS_BY_STATION[to].length - left;
      p.pos = to;
      s.rollId++;
      s.queue.push({
        tone: 'info',
        title: 'ひとりじめ切符',
        text: `「${stationName(to)}」へ ひとっとび！\n${mine > 0 ? `あと${left}件` : `${left}件 ぜんぶ`} 買えば ひとりじめだ。`,
        speaker: p.charId,
        expr: 'happy',
        player: p.id,
      });
      // おまつり会場は えらべない（ぴったり止まらないと着かない）ので、いつも物件の画面へ
      s.phase = { t: 'buy', station: to };
      break;
    }
    case 'omise': {
      const to = station!;
      p.pos = to;
      s.rollId++;
      s.queue.push({
        tone: 'info',
        title: 'おみせ切符',
        text: `${stationName(nearestStation(to))}の近くの みせマスへ ひとっとび！`,
        speaker: p.charId,
        expr: 'happy',
        player: p.id,
      });
      land(s);
      break;
    }
    case 'nemuri':
      for (const q of s.players) if (q.id !== p.id) q.sleep = 3;
      s.queue.push({ tone: 'info', title: 'ねむり草', text: 'ほかのみんなが うとうと…\n3回のあいだ、サイコロの目が1〜3になる。', speaker: p.charId, expr: 'happy', player: p.id });
      break;
    case 'koban': {
      const amt = round100(randInt(s, 10, 30) * 100 * yf);
      p.money += amt;
      note(s, 'luck', p.id, amt, `こばんを 両替して ${formatRyo(amt)}`);
      s.queue.push({ tone: 'good', title: 'こばん', text: `こばんを両替して ${formatRyo(amt)} になった！`, speaker: p.charId, expr: 'happy', player: p.id, delta: amt });
      break;
    }
    case 'maneki':
      p.maneki = true;
      s.queue.push({ tone: 'good', title: '招き猫', text: '次の決算の収益が 1.5倍になる！', speaker: p.charId, expr: 'happy', player: p.id });
      break;
    case 'teruteru': {
      const others = s.players.filter((q) => q.id !== p.id);
      const to = pick(s, others);
      s.kumo = to.id;
      // この番のうちは、すれちがっても もどってこない
      s.kumoMoved = true;
      s.queue.push({ tone: 'kumo', title: 'てるてる坊主', text: `お日さまが出て、くもすけは ${to.name}さんの ところへ 飛んでいった！`, speaker: 'kumo', expr: 'sad', player: to.id });
      break;
    }
    case 'koukan': {
      const t = s.players[target!];
      [p.cards, t.cards] = [t.cards, p.cards];
      s.queue.push({ tone: 'info', title: '交換札', text: `${t.name}さんと 手札を ぜんぶ入れかえた！`, speaker: p.charId, expr: 'happy', player: p.id });
      break;
    }
    case 'omamori':
      break;
  }
  return true;
}

// ---------------------------------------------------------------- 手番・月・年

function nextTurn(s: GameState) {
  s.turn++;
  // くもすけが乗りうつるのは 1つの番に1回まで
  s.kumoMoved = false;
  if (s.turn >= s.players.length) {
    s.turn = 0;
    endOfMonth(s);
    if (s.phase.t === 'gameOver') return;
  }
  s.phase = { t: 'action' };
  if (s.kumo === s.turn) kumoMischief(s);
}

function endOfMonth(s: GameState) {
  if (s.month === 12) settlement(s);
  s.history?.push(s.players.map((p) => assets(s, p.id)));
  if (s.month === 12) {
    s.year++;
    s.month = 1;
    if (s.year > s.years) {
      s.year = s.years;
      s.month = 12;
      s.phase = { t: 'gameOver' };
      s.queue.push({ tone: 'event', title: 'ゲーム終了！', text: 'おつかれさま！\nさあ、結果発表だ。', speaker: 'hoo', expr: 'happy' });
      return;
    }
  } else {
    s.month++;
  }
  monthStart(s);
}

function settlement(s: GameState) {
  const rows: SettlementRow[] = s.players.map((p) => {
    const { income: inc, monopolies } = yearlyIncome(s, p.id);
    const total = p.maneki ? Math.round(inc * 1.5) : inc;
    const before = assets(s, p.id);
    const row: SettlementRow = { player: p.id, income: total, monopolies, maneki: p.maneki, before, after: before + total };
    p.money += total;
    p.lastIncome = total;
    note(s, 'income', p.id, total, `${s.year}年目の決算で ${formatRyo(total)}`);
    p.maneki = false;
    return row;
  });
  s.queue.push({
    tone: 'event',
    title: `${s.year}年目の決算`,
    text: '1年間の物件の収益が入ったよ！',
    speaker: 'hoo',
    settlement: rows,
  });
}

function seasonalPayout(s: GameState, filter: (p: Property) => boolean, mult: number): string[] {
  const lines: string[] = [];
  for (const p of s.players) {
    const props = ownedProps(s, p.id).filter(filter);
    const amt = round100(props.reduce((a, pr) => a + income(pr), 0) * mult);
    if (amt > 0) {
      p.money += amt;
      lines.push(`${p.name}：+${formatRyo(amt)}`);
    }
  }
  return lines;
}

function monthStart(s: GameState) {
  const yf = yearFactor(s.year);
  const push = (m: Omit<Msg, 'tone' | 'speaker'>) => s.queue.push({ tone: 'event', speaker: 'hoo', ...m });
  switch (s.month) {
    case 1: {
      const amt = round100(1000 * yf);
      for (const p of s.players) p.money += amt;
      push({ title: `${s.year}年目のお正月`, text: `あけまして おめでとう！\nみんなに お年玉 ${formatRyo(amt)}！`, expr: 'happy' });
      announceEconomy(s);
      break;
    }
    case 2: {
      const lines = seasonalPayout(s, (p) => NODE[p.station].region === 'hokkaido', 0.5);
      push({ title: '北海道の雪まつり', text: `北海道の物件が にぎわった！\n${lines.length ? lines.join('\n') : '物件を持っている人は いなかった…'}` });
      break;
    }
    case 4: {
      const lines = seasonalPayout(s, (p) => p.cat === 'tourism', 0.5);
      push({ title: 'お花見の季節', text: `観光の物件に お客さんが いっぱい！\n${lines.length ? lines.join('\n') : '観光の物件を持っている人は いなかった…'}` });
      break;
    }
    case 6:
      hotNews(s);
      break;
    case 8:
      push({ title: '夏祭り', text: '今月は、おまつり会場の賞金が 2倍だ！' });
      break;
    case 10: {
      const lines = seasonalPayout(s, (p) => p.cat === 'farm', 1);
      push({ title: '秋の収穫祭', text: `農業の物件が 大豊作！\n${lines.length ? lines.join('\n') : '農業の物件を持っている人は いなかった…'}` });
      break;
    }
  }
}

function kumoMischief(s: GameState) {
  const p = cur(s);
  const yf = yearFactor(s.year);
  const r = rand(s);
  const msg = (text: string, delta?: number) =>
    s.queue.push({ tone: 'kumo', title: 'くもすけのいたずら', text, speaker: 'kumo', expr: 'happy', player: p.id, delta, thunder: true });
  if (r < 0.25) {
    s.queue.push({ tone: 'kumo', title: 'くもすけ', text: 'くもすけは すやすや お昼寝中…', speaker: 'kumo', expr: 'normal', player: p.id });
    return;
  }
  if (r < 0.35) {
    const amt = round100(1000 * yf);
    p.money += amt;
    s.queue.push({ tone: 'kumo', title: 'くもすけ', text: `くもすけが めぐみの雨を ふらせた！\n畑がよろこんで ${formatRyo(amt)} もうかった。`, speaker: 'kumo', expr: 'happy', player: p.id, delta: amt });
    return;
  }
  if (useOmamori(s, p, 'くもすけのいたずら')) return;
  const props = ownedProps(s, p.id);
  let kind = r < 0.6 ? 'steal' : r < 0.75 ? 'card' : 'leak';
  if (kind === 'card' && p.cards.length === 0) kind = 'steal';
  if (kind === 'leak' && props.length === 0) kind = 'steal';
  if (kind === 'steal') {
    const amt = Math.max(round100(Math.max(p.money, 0) * 0.15), round100(800 * yf));
    p.money -= amt;
    p.kumoDamage += amt;
    note(s, 'kumo', p.id, amt, `くもすけの雨で さいふから ${formatRyo(amt)} 流された`);
    msg(`さいふに 雨がふりこんで ${formatRyo(amt)} 流されちゃった！`, -amt);
  } else if (kind === 'card') {
    const i = Math.floor(rand(s) * p.cards.length);
    const c = p.cards.splice(i, 1)[0];
    msg(`「${CARDS[c].name}」が 雨でぬれて、ボロボロに…`);
  } else {
    const pr = pick(s, props);
    const amt = Math.max(round100(income(pr) * 1.5), 500);
    p.money -= amt;
    p.kumoDamage += amt;
    note(s, 'kumo', p.id, amt, `${pr.name}が 雨もりして 修理代 ${formatRyo(amt)}`);
    msg(`${pr.name}が 雨もり！\n修理代 ${formatRyo(amt)} をはらった。`, -amt);
  }
  checkDebt(s, 'action');
}

// ---------------------------------------------------------------- 景気ニュース

const BOOM_NEWS = [
  'テレビの旅番組で 大人気！',
  '新しい道路が 開通した！',
  'ご当地グルメが 大ブーム！',
  '大きな博覧会が ひらかれる！',
  'SNSで 話題になっている！',
  '外国からの お客さんで にぎわっている！',
];
const SLUMP_NEWS: Record<PropCategory, string> = {
  food: '材料が 値上がりして、食べもののお店が 苦しい…',
  farm: '日照りで、畑や牧場が 元気がない…',
  industry: '部品が 足りなくて、工場が ひと休み…',
  tourism: '長雨で、観光のお客さんが へっている…',
};

/** 1月：今年の好景気の地方と、不景気の種類を発表する（去年と同じにはしない） */
function announceEconomy(s: GameState) {
  const regions = Object.keys(REGIONS) as RegionId[];
  const cats = Object.keys(CATEGORY_LABEL) as PropCategory[];
  const boom = pick(s, regions.filter((r) => r !== s.economy?.boom));
  const slump = pick(s, cats.filter((c) => c !== s.economy?.slump));
  const flavor = pick(s, BOOM_NEWS);
  s.economy = { year: s.year, boom, slump };
  const rName = REGIONS[boom].name;
  s.queue.push({
    tone: 'event',
    news: true,
    speaker: 'hoo',
    expr: 'happy',
    title: `${s.year}年目の 景気ニュース`,
    text: `📈 ${rName}が ${flavor}\n→ 今年は ${rName}の物件の収益が ${BOOM_MULT}倍！\n\n📉 ${SLUMP_NEWS[slump]}\n→ 今年は ${CATEGORY_LABEL[slump].label}の物件の収益が ${SLUMP_MULT}倍…`,
  });
}

/** 6月：ある駅がテレビで紹介されて「激アツ駅」になる。今年の決算で その駅の物件の収益が2倍 */
function hotNews(s: GameState) {
  if (!s.economy) return;
  const st = pick(s, STATION_IDS.filter((id) => id !== s.destination));
  s.economy.hot = st;
  const owners = [...new Set(PROPS_BY_STATION[st].map((p) => s.owner[p.id]).filter((o) => o !== undefined))];
  const name = stationName(st);
  s.queue.push({
    tone: 'event',
    news: true,
    speaker: 'hoo',
    expr: 'happy',
    title: 'ニュース速報！',
    focus: st,
    text:
      `🔥 「${name}」が テレビで しょうかいされて 激アツ駅に！\n今年の決算では、${name}の物件の収益が ${HOT_MULT}倍！` +
      (owners.length ? `\n（持っている人：${owners.map((o) => s.players[o].name).join('・')}）` : '\nまだ だれも持っていない… 買うなら いまだ！'),
  });
}

/** 名場面を記録する（同じ種類では、いちばん大きいものだけ残す） */
function note(s: GameState, key: HighlightKey, player: number, amount: number, text: string) {
  s.highlights ??= {};
  const h = s.highlights[key];
  if (h && h.amount >= amount) return;
  s.highlights[key] = { player, amount, text, year: s.year, month: s.month };
}

function log(s: GameState, line: string) {
  s.log.push(`${s.year}年${s.month}月 ${line}`);
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}

export const speakerName = (id: string) => CHARACTERS[id as keyof typeof CHARACTERS]?.name ?? '';
