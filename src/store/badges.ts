// バッジ。人間のプレイヤーが できたことを集める（図鑑と同じく、何度遊んでも残る）。
// ゲームの とちゅうで もらえるものと、ゲームが終わったときに もらえるものがある。
import { NODE, REGIONS, STATION_IDS } from '../data/map';
import { PROPS_BY_STATION } from '../data/properties';
import { MAX_LEVEL, assets, isMonopoly, levelOf, ownedProps, stampDone } from '../engine/game';
import type { GameState, Player, RegionId } from '../engine/types';

export interface BadgeDef {
  id: string;
  icon: string;
  name: string;
  /** もらいかた（まだ もっていないときも 見せる） */
  how: string;
}

export const BADGES: BadgeDef[] = [
  { id: 'firstProp', icon: '🏠', name: 'はじめての物件', how: '物件を 1件 買う' },
  { id: 'props10', icon: '🏘️', name: '物件コレクター', how: '1回のゲームで 物件を 10件 持つ' },
  { id: 'firstMono', icon: '👑', name: 'はじめての ひとりじめ', how: '駅の物件を ぜんぶ買って ひとりじめする' },
  { id: 'mono3', icon: '🏯', name: 'ひとりじめ名人', how: '1回のゲームで 3つの駅を ひとりじめする' },
  { id: 'takeover', icon: '🏴', name: '乗っ取り', how: 'ほかの人の物件を 乗っ取る' },
  { id: 'upMax', icon: '🏗️', name: '建て増しMAX', how: '物件を 2回 建て増しして いちばん大きくする' },
  { id: 'hot', icon: '🔥', name: '激アツ ゲット', how: '激アツ駅の物件を 持つ' },
  { id: 'firstArrive', icon: '🏮', name: '一番のり', how: 'おまつり会場に 一番のりする' },
  { id: 'arrive10', icon: '🎆', name: 'おまつり名人', how: 'おまつり会場に 合計10回 一番のりする' },
  { id: 'bigFest', icon: '🎇', name: '大まつり', how: '大まつりの会場に 一番のりする' },
  { id: 'mission', icon: '📜', name: 'お題クリア', how: '今年のお題を クリアする' },
  { id: 'mission3', icon: '📚', name: 'お題マスター', how: '1回のゲームで お題を 3回 クリアする' },
  { id: 'daikichi', icon: '🎋', name: '大吉', how: 'おみくじで 大吉を引く' },
  { id: 'purge', icon: '☀️', name: 'おはらい', how: 'おみくじで くもすけを おはらいする' },
  { id: 'ferry', icon: '⛴', name: '船の旅', how: 'フェリーに乗る' },
  { id: 'stamp', icon: '📮', name: 'スタンプラリー', how: '1つの地方の駅の スタンプを ぜんぶ集める' },
  { id: 'assets10', icon: '🪙', name: 'お金もち', how: '総資産 10万両を こえる' },
  { id: 'assets50', icon: '💰', name: '大金もち', how: '総資産 50万両を こえる' },
  { id: 'allRegions', icon: '🗾', name: '列島めぐり', how: '9つの地方 ぜんぶの駅に 行く（どこか1駅ずつ）' },
  { id: 'allStations', icon: '🚉', name: '全駅せいは', how: '53駅 ぜんぶに 行く' },
  { id: 'win', icon: '🥇', name: 'はじめての優勝', how: 'ゲームで 優勝する' },
  { id: 'beat1', icon: '🌱', name: 'よわいCPUに勝った', how: '「よわい」CPUのいる対戦で 優勝する' },
  { id: 'beat2', icon: '🌳', name: 'ふつうのCPUに勝った', how: '「ふつう」CPUのいる対戦で 優勝する' },
  { id: 'beat3', icon: '🐉', name: 'つよいCPUに勝った', how: '「つよい」CPUのいる対戦で 優勝する' },
  { id: 'long', icon: '🗓️', name: '10年の旅', how: '10年のゲームを さいごまで遊ぶ' },
];

export const BADGE: Record<string, BadgeDef> = Object.fromEntries(BADGES.map((b) => [b.id, b]));

/** 図鑑と記録のうち、バッジの判定に使うところ */
export interface BadgeRecords {
  stations: string[];
  arrivals: number;
  badges?: string[];
}

const REGION_IDS = Object.keys(REGIONS) as RegionId[];

/** いまの人が もっている（あてはまる）バッジ。ゲームのとちゅうで わかるもの */
function playerBadges(g: GameState, p: Player): string[] {
  const out: string[] = [];
  const props = ownedProps(g, p.id);
  const stations = new Set(props.map((pr) => pr.station));
  const monos = [...stations].filter((st) => isMonopoly(g, st, p.id)).length;
  const st = p.stats ?? {};
  const value = assets(g, p.id);
  if (props.length >= 1) out.push('firstProp');
  if (props.length >= 10) out.push('props10');
  if (monos >= 1) out.push('firstMono');
  if (monos >= 3) out.push('mono3');
  if ((st.takeover ?? 0) >= 1) out.push('takeover');
  if (props.some((pr) => levelOf(g, pr.id) >= MAX_LEVEL)) out.push('upMax');
  const hot = g.economy?.hot;
  if (hot && PROPS_BY_STATION[hot].some((pr) => g.owner[pr.id] === p.id)) out.push('hot');
  if (p.arrivals >= 1) out.push('firstArrive');
  if ((st.missions ?? 0) >= 1) out.push('mission');
  if ((st.missions ?? 0) >= 3) out.push('mission3');
  if ((st.daikichi ?? 0) >= 1) out.push('daikichi');
  if ((st.purge ?? 0) >= 1) out.push('purge');
  if ((st.ferry ?? 0) >= 1) out.push('ferry');
  if ((st.bigFest ?? 0) >= 1) out.push('bigFest');
  if (REGION_IDS.some((r) => stampDone(p, r))) out.push('stamp');
  if (value >= 100_000) out.push('assets10');
  if (value >= 500_000) out.push('assets50');
  return out;
}

/**
 * 新しく もらえたバッジ。r は この操作のぶんまで 足しおわった図鑑と記録。
 * ended は ゲームが いま終わったとき。
 */
export function newBadges(r: BadgeRecords, g: GameState, ended: boolean): string[] {
  const humans = g.players.filter((p) => !p.isCpu);
  if (humans.length === 0) return [];
  const have = new Set(r.badges ?? []);
  const got = new Set<string>();
  for (const p of humans) for (const id of playerBadges(g, p)) got.add(id);
  if (r.arrivals >= 10) got.add('arrive10');
  const visited = new Set(r.stations);
  if (REGION_IDS.every((reg) => STATION_IDS.some((id) => NODE[id].region === reg && visited.has(id)))) got.add('allRegions');
  if (STATION_IDS.every((id) => visited.has(id))) got.add('allStations');
  if (ended) {
    const best = Math.max(...g.players.map((p) => assets(g, p.id)));
    const winner = g.players.find((p) => assets(g, p.id) === best)!;
    if (!winner.isCpu) {
      got.add('win');
      for (const p of g.players) if (p.isCpu) got.add(`beat${p.cpuLevel}`);
    }
    if (g.years >= 10) got.add('long');
  }
  // 表の順に ならべる
  return BADGES.map((b) => b.id).filter((id) => got.has(id) && !have.has(id));
}
