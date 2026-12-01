// CPU だけで何試合も対戦させて、止まる・落ちる・終わらないが無いか、バランスはどうかを調べる。
//   npm run sim -- --games 1000 --years 3
import { decide } from '../src/engine/ai';
import { STATIONS_IN, assets, createGame, reduce, stampDone } from '../src/engine/game';
import type { CharId, CpuLevel, GameState, Mission, RegionId } from '../src/engine/types';

const args = process.argv.slice(2);
const opt = (name: string, def: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const GAMES = opt('games', 200);
const YEARS = opt('years', 3);
const PLAYERS = opt('players', 4);
const lvArg = args.indexOf('--levels'); // 例: --levels 1,2,3,2
const MIX = lvArg >= 0;

// キャラ（性格）は 試合ごとに 8人の中から 順番に かえる
const ALL_CHARS: CharId[] = ['pokota', 'mikeko', 'shibamaru', 'penkichi', 'usami', 'konko', 'kurumi', 'chapu'];
const charsFor = (seed: number): CharId[] => Array.from({ length: 4 }, (_, i) => ALL_CHARS[(seed + i * 2) % ALL_CHARS.length]);
const levels: CpuLevel[] = MIX ? (args[lvArg + 1].split(',').map(Number) as CpuLevel[]) : [2, 2, 2, 2];

export function runGame(seed: number, years = YEARS) {
  let s: GameState = createGame({
    players: Array.from({ length: PLAYERS }, (_, i) => ({ name: `CPU${i + 1}`, charId: charsFor(seed)[i], isCpu: true, cpuLevel: levels[i] })),
    years,
    kumosuke: true,
    seed,
  });
  let actions = 0;
  const LIMIT = 200000;
  // その年のお題（年が変わる前の すがた）
  const missions: Mission[] = [];
  let m = s.mission;
  while (s.phase.t !== 'gameOver' || s.queue.length > 0) {
    if (s.mission !== m && s.mission?.year !== m?.year) {
      if (m) missions.push(m);
    }
    m = s.mission;
    const a = decide(s);
    if (!a) throw new Error(`seed ${seed}: CPU が何もできない phase=${s.phase.t}`);
    const next = reduce(s, a);
    if (next === s) throw new Error(`seed ${seed}: 不正な行動 ${JSON.stringify(a)} phase=${JSON.stringify(s.phase)}`);
    s = next;
    if (++actions > LIMIT) throw new Error(`seed ${seed}: 終わらない`);
  }
  if (m) missions.push(m);
  return { s, actions, missions };
}

const isMain = process.argv[1]?.includes('simulate');
if (isMain) {
  const t0 = Date.now();
  const wins = new Array(PLAYERS).fill(0);
  let failures = 0;
  const finalAssets: number[] = [];
  const spreads: number[] = [];
  let totalActions = 0;
  let totalArrivals = 0;
  let totalProps = 0;
  let negatives = 0;
  let upgrades = 0;
  let takeovers = 0;
  let stampRegions = 0;
  let stamps = 0;
  const charWins: Record<string, { n: number; win: number }> = {};
  const byKind: Record<string, { n: number; done: number }> = {};
  for (let g = 0; g < GAMES; g++) {
    try {
      const { s, actions, missions } = runGame(1000 + g);
      upgrades += Object.values(s.levels ?? {}).reduce((a, b) => a + b, 0);
      takeovers += s.players.reduce((a, p) => a + (p.stats?.takeover ?? 0), 0);
      stamps += s.players.reduce((a, p) => a + (p.stamps?.length ?? 0), 0);
      stampRegions += s.players.reduce((a, p) => a + (Object.keys(STATIONS_IN) as RegionId[]).filter((r) => stampDone(p, r)).length, 0);
      for (const mm of missions) {
        const k = (byKind[mm.kind] ??= { n: 0, done: 0 });
        k.n += s.players.length;
        k.done += mm.done.length;
      }
      totalActions += actions;
      const a = s.players.map((p) => assets(s, p.id));
      const best = a.indexOf(Math.max(...a));
      wins[best]++;
      for (const p of s.players) {
        const c = (charWins[p.charId] ??= { n: 0, win: 0 });
        c.n++;
        if (p.id === best) c.win++;
      }
      finalAssets.push(...a);
      spreads.push(Math.max(...a) - Math.min(...a));
      totalArrivals += s.players.reduce((x, p) => x + p.arrivals, 0);
      totalProps += Object.keys(s.owner).length;
      negatives += s.players.filter((p) => p.money < 0).length;
    } catch (e) {
      failures++;
      console.error(String(e));
    }
  }
  const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1));
  const sorted = [...finalAssets].sort((a, b) => a - b);
  console.log(`試合数 ${GAMES}（${YEARS}年・${PLAYERS}人${MIX ? `・強さ ${levels.join('/')}` : ''}）  失敗 ${failures}  ${Date.now() - t0}ms`);
  console.log(`勝った回数（席順）: ${wins.join(' / ')}`);
  console.log(`最終資産 平均 ${avg(finalAssets)}  中央値 ${sorted[Math.floor(sorted.length / 2)]}  最小 ${sorted[0]}  最大 ${sorted[sorted.length - 1]}`);
  console.log(`1位と最下位の差 平均 ${avg(spreads)}`);
  console.log(`1試合あたり 行動数 ${Math.round(totalActions / GAMES)}  到着 ${(totalArrivals / GAMES).toFixed(1)}回  売れた物件 ${(totalProps / GAMES).toFixed(1)}件  借金で終了 ${negatives}人`);
  console.log(`建て増し 1試合あたり ${(upgrades / GAMES).toFixed(1)}回（試合終了時に残っているぶん）  乗っ取り 1試合あたり ${(takeovers / GAMES).toFixed(2)}回`);
  console.log(`スタンプ 1人あたり ${(stamps / GAMES / PLAYERS).toFixed(1)}駅  地方コンプリート 1試合あたり ${(stampRegions / GAMES).toFixed(2)}回`);
  console.log('キャラ別の勝率: ' + Object.entries(charWins).map(([k, v]) => `${k} ${Math.round((v.win / v.n) * 100)}%`).join('  '));
  console.log(
    'お題のクリア率: ' +
      Object.entries(byKind)
        .map(([k, v]) => `${k} ${Math.round((v.done / v.n) * 100)}%`)
        .join('  '),
  );
  if (failures > 0) process.exit(1);
}
