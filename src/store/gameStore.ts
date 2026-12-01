// 画面の状態とゲームの状態をまとめて持つ。ゲームは毎回の操作のあとに自動保存する。
// 図鑑・記録（何度遊んでも残る）と、はじめての人向けの案内の「見た」印もここで保存する。
import { create } from 'zustand';
import { setSound } from '../audio/sound';
import { NODE } from '../data/map';
import { PROP } from '../data/properties';
import { assets, createGame, isMonopoly, reduce } from '../engine/game';
import type { Action, CharId, CpuLevel, GameConfig, GameState } from '../engine/types';
import { newBadges } from './badges';

export type Screen = 'title' | 'setup' | 'game' | 'howto' | 'settings' | 'zukan';

export interface Prefs {
  sfx: boolean;
  bgm: boolean;
  /** 1:ゆっくり 2:ふつう 3:はやい */
  speed: 1 | 2 | 3;
  /** はじめての人向けの案内（ホー博士のふきだし） */
  tutorial: boolean;
  /** 豪華な演出（オープニング・手番のカットイン・季節の天気） */
  fx: boolean;
  /** 会場への近道を 矢印で教える */
  routeHint: boolean;
  /** 文字の大きさ（1:ふつう 2:大きい 3:特大） */
  textSize: 1 | 2 | 3;
}

/** 文字の大きさごとの 倍率（styles.css の --fs） */
export const TEXT_SCALE = [1, 1, 1.15, 1.3] as const;
export const TEXT_SIZE_LABEL = ['', 'ふつう', '大きい', '特大'] as const;

/** 対戦の記録帳の 1試合ぶん */
export interface MatchRecord {
  /** 終わった日時（ISO） */
  date: string;
  years: number;
  players: { name: string; charId: CharId; isCpu: boolean; cpuLevel: CpuLevel; total: number; rank: number }[];
}
/** 対戦の記録帳に のこす数（新しい順） */
export const MATCH_MAX = 50;

/** 図鑑と記録（人間のプレイヤーのぶんだけ数える。何度遊んでも残る） */
export interface Records {
  /** 最後まで遊んだ回数 */
  games: number;
  /** 人間が優勝した回数 */
  wins: number;
  /** これまでの最高の総資産 */
  best: { value: number; name: string; charId: CharId; years: number; date: string } | null;
  /** 行ったことのある駅（通りすぎた駅もふくむ） */
  stations: string[];
  /** 買ったことのある物件 */
  props: string[];
  /** ひとりじめしたことのある駅 */
  monopolies: string[];
  /** おまつり会場に一番のりした回数 */
  arrivals: number;
  /** もらったバッジ（badges.ts の id） */
  badges: string[];
  /** 対戦の記録帳（新しい順。古い記録には無い） */
  matches?: MatchRecord[];
}

const emptyRecords: Records = { games: 0, wins: 0, best: null, stations: [], props: [], monopolies: [], arrivals: 0, badges: [] };

const SAVE_KEY = 'ponpoko-sugoroku/save/v1';
const PREFS_KEY = 'ponpoko-sugoroku/prefs/v1';
const LAST_CFG_KEY = 'ponpoko-sugoroku/last-config/v1';
const RECORDS_KEY = 'ponpoko-sugoroku/records/v1';
const TIPS_KEY = 'ponpoko-sugoroku/tips/v1';

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* 容量不足などは無視（遊ぶのは続けられる） */
  }
}

const defaultPrefs: Prefs = { sfx: true, bgm: true, speed: 2, tutorial: true, fx: true, routeHint: true, textSize: 1 };

/** 1回の操作で、図鑑・記録に新しく加わったもの */
function updateRecords(
  r: Records,
  prev: GameState,
  next: GameState,
): { records: Records; changed: boolean; newProps: string[]; newBest: boolean; badges: string[] } {
  const humans = next.players.filter((p) => !p.isCpu);
  if (humans.length === 0) return { records: r, changed: false, newProps: [], newBest: false, badges: [] };
  const out: Records = { ...r };
  let changed = false;
  const newProps: string[] = [];
  let newBest = false;
  const stations = new Set(r.stations);
  for (const p of humans) {
    if (NODE[p.pos]?.kind === 'station' && !stations.has(p.pos)) {
      stations.add(p.pos);
      changed = true;
    }
    const before = prev.players[p.id];
    if (before && p.arrivals > before.arrivals) {
      out.arrivals += p.arrivals - before.arrivals;
      changed = true;
    }
  }
  const props = new Set(r.props);
  const monos = new Set(r.monopolies);
  for (const [id, o] of Object.entries(next.owner)) {
    if (prev.owner[id] === o || next.players[o]?.isCpu) continue;
    if (!props.has(id)) {
      props.add(id);
      newProps.push(id);
      changed = true;
    }
    const st = PROP[id]?.station;
    if (st && !monos.has(st) && isMonopoly(next, st, o)) {
      monos.add(st);
      changed = true;
    }
  }
  // ゲームが終わった瞬間
  const ended = next.phase.t === 'gameOver' && next.queue.length === 0 && !(prev.phase.t === 'gameOver' && prev.queue.length === 0);
  if (ended) {
    out.games += 1;
    const ranking = [...next.players].sort((a, b) => assets(next, b.id) - assets(next, a.id));
    if (!ranking[0].isCpu) out.wins += 1;
    const top = [...humans].sort((a, b) => assets(next, b.id) - assets(next, a.id))[0];
    const value = assets(next, top.id);
    // 対戦の記録帳
    const totals = next.players.map((p) => assets(next, p.id));
    const match: MatchRecord = {
      date: new Date().toISOString(),
      years: next.years,
      players: next.players.map((p, i) => ({ name: p.name, charId: p.charId, isCpu: p.isCpu, cpuLevel: p.cpuLevel, total: totals[i], rank: 1 + totals.filter((t) => t > totals[i]).length })),
    };
    out.matches = [match, ...(r.matches ?? [])].slice(0, MATCH_MAX);
    if (!r.best || value > r.best.value) {
      const d = new Date();
      const z = (n: number) => String(n).padStart(2, '0');
      // その日の日付（スマホの時計の日付。世界標準時では 朝9時前に 前の日に なってしまう）
      out.best = { value, name: top.name, charId: top.charId, years: next.years, date: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` };
      newBest = true;
    }
    changed = true;
  }
  out.stations = [...stations];
  out.props = [...props];
  out.monopolies = [...monos];
  const badges = newBadges(out, next, ended);
  if (badges.length) {
    out.badges = [...(r.badges ?? []), ...badges];
    changed = true;
  }
  return { records: out, changed, newProps, newBest, badges };
}

/** 今の地図で続きを遊べるセーブか（地図を作りかえる前のセーブは使えない） */
function fitsMap(g: GameState): boolean {
  const ph = g.phase;
  return (
    g.players.every((p) => NODE[p.pos]) &&
    !!NODE[g.destination] &&
    (!g.destination2 || !!NODE[g.destination2]) &&
    !!NODE[g.prevDestination] &&
    Object.keys(g.owner).every((id) => PROP[id]) &&
    Object.keys(g.levels ?? {}).every((id) => PROP[id]) &&
    (ph.t !== 'buy' || !!NODE[ph.station]) &&
    (ph.t !== 'moving' || ((ph.prev === null || !!NODE[ph.prev]) && (!ph.options || ph.options.every((o) => NODE[o]))))
  );
}

function loadSave(): GameState | null {
  const g = load<GameState>(SAVE_KEY);
  if (!g || g.version !== 1 || g.phase.t === 'gameOver') return null;
  if (!fitsMap(g)) {
    save(SAVE_KEY, null);
    return null;
  }
  return g;
}

/**
 * 「1手もどす」の控え。人間が 物件の画面・カード屋さん・物件を売る画面で 決める前の すがた。
 * つぎに だれかが 動く（サイコロ・カード・CPUの行動）か、月が かわると 消える。
 */
export interface UndoInfo {
  game: GameState;
  records: Records;
  gameBadges: string[];
  /** だれの操作か */
  player: number;
  /** どの画面で決めたか */
  what: 'buy' | 'shop' | 'sell';
  /** 同じ1回の 止まりかどうか（年-月-番-サイコロの番号） */
  stop: string;
}

const stopKey = (g: GameState) => `${g.year}-${g.month}-${g.turn}-${g.rollId}`;

interface AppState {
  screen: Screen;
  game: GameState | null;
  prefs: Prefs;
  hasSave: boolean;
  lastConfig: GameConfig | null;
  /** CPUの手番をすごく速くする */
  fastForward: boolean;
  /** はじめからのときだけ、オープニングを見せる */
  opening: boolean;
  endOpening: () => void;
  records: Records;
  /** 図鑑に新しくのった物件（お知らせ用。id は毎回ちがう番号） */
  zukanNews: { id: number; props: string[] } | null;
  /** いま終わったゲームで、最高の総資産を更新した */
  newBest: boolean;
  /** 新しく もらったバッジ（お知らせ用。id は毎回ちがう番号） */
  badgeNews: { id: number; badges: string[] } | null;
  /** このゲームで もらったバッジ（結果画面に出す） */
  gameBadges: string[];
  /** 見おわった案内 */
  tipsSeen: string[];
  markTip: (id: string) => void;
  resetTips: () => void;
  setScreen: (s: Screen) => void;
  startGame: (cfg: GameConfig) => void;
  continueGame: () => void;
  dispatch: (a: Action) => boolean;
  quitToTitle: () => void;
  setPrefs: (p: Partial<Prefs>) => void;
  deleteSave: () => void;
  setFastForward: (v: boolean) => void;
  /** 1手もどす（人だけ） */
  undo: UndoInfo | null;
  undoLast: () => void;
  /** もどした回数（画面の演出を 止めるための 目印） */
  restored: number;
}

const initialPrefs = { ...defaultPrefs, ...(load<Prefs>(PREFS_KEY) ?? {}) };

/**
 * 図鑑と記録を読みこむ。バッジが まだ無い古い記録でも使える
 * （一番のり10回・列島めぐり などの 記録から わかるバッジは、次に遊んだときに もらえる）。
 */
function loadRecords(): Records {
  const r: Records = { ...emptyRecords, ...(load<Records>(RECORDS_KEY) ?? {}) };
  if (!r.badges) r.badges = [];
  return r;
}
setSound(initialPrefs.sfx, initialPrefs.bgm);

export const useApp = create<AppState>((set, get) => ({
  screen: 'title',
  game: null,
  prefs: initialPrefs,
  hasSave: loadSave() !== null,
  lastConfig: load<GameConfig>(LAST_CFG_KEY),
  fastForward: false,
  opening: false,
  endOpening: () => set({ opening: false }),
  records: loadRecords(),
  zukanNews: null,
  newBest: false,
  badgeNews: null,
  gameBadges: [],
  tipsSeen: load<string[]>(TIPS_KEY) ?? [],
  undo: null,
  restored: 0,

  setScreen: (screen) => set({ screen }),

  startGame: (cfg) => {
    const game = createGame(cfg);
    save(SAVE_KEY, game);
    save(LAST_CFG_KEY, { ...cfg, seed: undefined });
    set({ game, screen: 'game', hasSave: true, lastConfig: cfg, fastForward: false, newBest: false, gameBadges: [], opening: get().prefs.fx, undo: null });
  },

  continueGame: () => {
    const game = loadSave();
    if (game) set({ game, screen: 'game', fastForward: false, opening: false, gameBadges: [], undo: null });
  },

  dispatch: (a) => {
    const g = get().game;
    if (!g) return false;
    const next = reduce(g, a);
    if (next === g) return false;
    // 1手もどす：人間が 物件・カードを 買ったり 売ったり（買わないも）したら、その前の すがたを 控えておく。
    // メッセージを読むあいだは のこし、ほかの操作（サイコロ・CPUの行動など）や 月が かわったら 消す
    let undo = get().undo;
    const actor = g.players[g.turn];
    const ph = g.phase.t;
    if (a.t !== 'ACK' && !actor.isCpu && g.queue.length === 0 && (ph === 'buy' || ph === 'shop' || ph === 'sell')) {
      if (!undo || undo.player !== actor.id || undo.stop !== stopKey(g)) undo = { game: g, records: get().records, gameBadges: get().gameBadges, player: actor.id, what: ph, stop: stopKey(g) };
    } else if (a.t !== 'ACK') {
      undo = null;
    }
    if (undo && (next.month !== undo.game.month || next.year !== undo.game.year || next.phase.t === 'gameOver')) undo = null;
    if (undo !== get().undo) set({ undo });
    const up = updateRecords(get().records, g, next);
    if (up.changed) {
      save(RECORDS_KEY, up.records);
      set({ records: up.records });
      if (up.newProps.length) set({ zukanNews: { id: Date.now(), props: up.newProps } });
      if (up.newBest) set({ newBest: true });
      if (up.badges.length) set({ badgeNews: { id: Date.now(), badges: up.badges }, gameBadges: [...get().gameBadges, ...up.badges] });
    }
    if (next.phase.t === 'gameOver' && next.queue.length === 0) {
      save(SAVE_KEY, null);
      set({ game: next, hasSave: false });
    } else {
      save(SAVE_KEY, next);
      set({ game: next });
    }
    return true;
  },

  quitToTitle: () => set({ screen: 'title', game: null, hasSave: loadSave() !== null, undo: null }),

  undoLast: () => {
    const u = get().undo;
    if (!u) return;
    save(SAVE_KEY, u.game);
    save(RECORDS_KEY, u.records);
    set({ game: u.game, records: u.records, gameBadges: u.gameBadges, undo: null, hasSave: true, restored: get().restored + 1 });
  },

  setPrefs: (p) => {
    const prefs = { ...get().prefs, ...p };
    save(PREFS_KEY, prefs);
    setSound(prefs.sfx, prefs.bgm);
    set({ prefs });
  },

  deleteSave: () => {
    save(SAVE_KEY, null);
    set({ hasSave: false });
  },

  setFastForward: (fastForward) => set({ fastForward }),

  markTip: (id) => {
    const tipsSeen = [...new Set([...get().tipsSeen, id])];
    save(TIPS_KEY, tipsSeen);
    set({ tipsSeen });
  },

  resetTips: () => {
    save(TIPS_KEY, []);
    const prefs = { ...get().prefs, tutorial: true };
    save(PREFS_KEY, prefs);
    set({ tipsSeen: [], prefs });
  },
}));
