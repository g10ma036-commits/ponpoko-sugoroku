// CPU の強さの目安を測る。「ふつうの人」をまねたプレイヤー1人と CPU3人を対戦させて、人が1位になる割合を出す。
//   npm run balance -- --games 800 --years 3
// 目安：よわい 約65%・ふつう 約43%・つよい 約28%（強さは src/engine/ai.ts の LEVEL_TUNING で変える）
import { decide } from '../src/engine/ai';
import { assets, cardBlocked, createGame, cur, kippuStations, pittariMax, reduce, shopSquares, takeable, takeoverCost, upgradable, upgradeCost, venueDist, venues, yearFactor } from '../src/engine/game';
import { reachableEnds } from '../src/engine/graph';
import { PROPS_BY_STATION } from '../src/data/properties';
import { CARDS, HAND_MAX } from '../src/data/cards';
import type { Action, CardId, CharId, CpuLevel, GameState } from '../src/engine/types';

const args = process.argv.slice(2);
const opt = (name: string, def: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
// --chars 6 で、もとの6人だけで くらべられる
const ALL: CharId[] = (['pokota', 'mikeko', 'shibamaru', 'penkichi', 'usami', 'konko', 'kurumi', 'chapu'] as CharId[]).slice(0, opt('chars', 8));

let r = 99;
const rnd = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 4294967296);

/** ふつうの人：道は近道（画面に距離が出るので）、物件は買えるものを気分で、カードはわかりやすい場面で */
export function human(s: GameState): Action {
  if (s.queue.length) return { t: 'ACK' };
  const p = cur(s);
  const ph = s.phase;
  const yf = yearFactor(s.year);
  switch (ph.t) {
    case 'action': {
      const d = venueDist(s, p.pos);
      const can = (id: CardId) => p.cards.includes(id) && !cardBlocked(s, p, id);
      const use = (id: CardId, extra = {}): Action => ({ t: 'USE_CARD', index: p.cards.indexOf(id), ...extra });
      if (can('koban')) return use('koban');
      if (can('teruteru')) return use('teruteru');
      if (can('pittari') && d <= pittariMax(p)) return use('pittari', { num: d });
      if (can('maneki') && s.month >= 6) return use('maneki');
      // ひとりじめ切符：光っている駅のうち、残りを買えるところへ
      if (can('kippu')) {
        const ok = kippuStations(s, p).find((r) => r.cost <= p.money);
        if (ok) return use('kippu', { station: ok.station });
      }
      // おみせ切符：お金に よゆうがあって 手札が少ないとき、会場に近い みせマスへ
      if (can('omise') && p.cards.length <= 2 && d >= 12 && p.money >= 8000 * yf) {
        const best = shopSquares(p).sort((a, b) => venueDist(s, a) - venueDist(s, b))[0];
        if (best && venueDist(s, best) < d) return use('omise', { station: best });
      }
      if (can('hayate') && d >= 10) return use('hayate');
      if (can('kakeashi') && d >= 6) return use('kakeashi');
      if (can('nemuri') && rnd() < 0.5) return use('nemuri');
      return { t: 'ROLL' };
    }
    case 'moving': {
      // 会場が光っていたら（ぴったり止まれるなら）そこを押す
      if (!ph.goal && ph.walked === 0) {
        const ends = reachableEnds(p.pos, ph.prev, ph.steps);
        const v = venues(s).find((x) => ends.has(x));
        if (v) return { t: 'GOAL', to: v };
      }
      if (!ph.options) return { t: 'STEP' };
      const best = Math.min(...ph.options.map((o) => venueDist(s, o)));
      const good = ph.options.filter((o) => venueDist(s, o) === best);
      return { t: 'DIR', to: good[Math.floor(rnd() * good.length)] };
    }
    case 'ferry':
      return venueDist(s, ph.to) < venueDist(s, p.pos) ? { t: 'RIDE' } : { t: 'DONE' };
    case 'buy': {
      const keep = 1000 * yf;
      const ok = PROPS_BY_STATION[ph.station].filter((pr) => s.owner[pr.id] === undefined && pr.price <= p.money - keep);
      if (ok.length && rnd() >= 0.15) return { t: 'BUY', prop: ok[Math.floor(rnd() * ok.length)].id };
      // 乗っ取れば ひとりじめになる駅なら、お金に よゆうがあれば 気分で 乗っ取る
      const takes = takeable(s, ph.station);
      const here = PROPS_BY_STATION[ph.station];
      const takeCost = takes.reduce((a, pr) => a + takeoverCost(s, pr), 0);
      if (takes.length && here.some((pr) => s.owner[pr.id] === p.id) && !here.some((pr) => s.owner[pr.id] === undefined) && takeCost <= p.money - 5000 * yf && rnd() < 0.5)
        return { t: 'TAKE', prop: takes[0].id };
      // 自分の物件は、お金に よゆうがあれば 気分で 建て増し
      const ups = upgradable(s, ph.station).filter((pr) => upgradeCost(pr) <= p.money - 3000 * yf);
      if (ups.length && rnd() < 0.6) return { t: 'UPGRADE', prop: ups[Math.floor(rnd() * ups.length)].id };
      return { t: 'DONE' };
    }
    case 'shop': {
      const ok = ph.items.filter((id) => CARDS[id].price <= p.money - 5000 * yf);
      if (!ok.length || p.cards.length >= HAND_MAX - 2 || rnd() < 0.5) return { t: 'DONE' };
      return { t: 'BUY_CARD', card: ok[Math.floor(rnd() * ok.length)] };
    }
    default:
      return decide(s)!;
  }
}

export function match(LEVEL: CpuLevel, GAMES: number, YEARS = 3) {
  r = 99;
  let wins = 0;
  let rankSum = 0;
  let gap = 0;
  for (let g = 0; g < GAMES; g++) {
    const seat = g % 4;
    const humanChar = ALL[Math.floor(g / 4) % ALL.length];
    const others = ALL.filter((c) => c !== humanChar);
    const chars = Array.from({ length: 4 }, (_, i) => (i === seat ? humanChar : others[(g + i) % others.length]));
    let s = createGame({
      players: chars.map((c, i) => ({ name: `P${i}`, charId: c, isCpu: i !== seat, cpuLevel: LEVEL })),
      years: YEARS,
      kumosuke: true,
      seed: 4242 + g,
    });
    let guard = 0;
    while ((s.phase.t !== 'gameOver' || s.queue.length) && guard++ < 200000) {
      const a = s.turn === seat && !s.queue.length ? human(s) : decide(s)!;
      const next = reduce(s, a);
      s = next === s ? reduce(s, decide(s)!) : next;
    }
    const a = s.players.map((p) => assets(s, p.id));
    const order = [...a].sort((x, y) => y - x);
    if (a[seat] === order[0]) wins++;
    rankSum += order.indexOf(a[seat]) + 1;
    gap += a[seat] - Math.max(...a.filter((_, i) => i !== seat));
  }
  return { win: wins / GAMES, rank: rankSum / GAMES, gap: gap / GAMES };
}

const GAMES = opt('games', 800);
const YEARS = opt('years', 3);
for (const lv of [1, 2, 3] as CpuLevel[]) {
  const m = match(lv, GAMES, YEARS);
  console.log(`CPU「${['', 'よわい', 'ふつう', 'つよい'][lv]}」×3 と対戦：人が1位 ${(m.win * 100).toFixed(1)}%  平均順位 ${m.rank.toFixed(2)}  CPUの1位との差 平均 ${Math.round(m.gap)}両`);
}
