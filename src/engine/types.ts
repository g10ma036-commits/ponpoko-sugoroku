// ゲーム全体で使う型。engine/ は React に依存しない純TS。

export type RegionId = 'hokkaido' | 'tohoku' | 'kanto' | 'chubu' | 'kinki' | 'chugoku' | 'shikoku' | 'kyushu' | 'okinawa';
export type SquareKind = 'station' | 'plus' | 'minus' | 'card' | 'shop' | 'omikuji' | 'ferry';
export type PropCategory = 'food' | 'farm' | 'industry' | 'tourism';

export type CharId = 'pokota' | 'mikeko' | 'shibamaru' | 'penkichi' | 'usami' | 'konko' | 'kurumi' | 'chapu';
export type SpeakerId = CharId | 'hoo' | 'kumo';
export type Expr = 'normal' | 'happy' | 'sad';

export type CardId =
  | 'kakeashi'
  | 'hayate'
  | 'fusen'
  | 'pittari'
  | 'nemuri'
  | 'koban'
  | 'maneki'
  | 'omamori'
  | 'teruteru'
  | 'koukan'
  | 'kippu'
  | 'omise';

export interface MapNode {
  id: string;
  kind: SquareKind;
  x: number;
  y: number;
  region: RegionId;
  /** kind === 'station' のときの駅名 */
  name?: string;
}

export interface MapEdge {
  a: string;
  b: string;
  /** 船の航路（点線で描く） */
  sea?: boolean;
}

export interface Property {
  id: string;
  station: string;
  name: string;
  price: number;
  /** 年あたりの収益率（%）。実際の収益は income() で計算 */
  rate: number;
  cat: PropCategory;
}

export type CpuLevel = 1 | 2 | 3;

export interface PlayerConfig {
  name: string;
  charId: CharId;
  isCpu: boolean;
  cpuLevel: CpuLevel;
}

export interface GameConfig {
  players: PlayerConfig[];
  years: number;
  kumosuke: boolean;
  seed?: number;
}

export interface Player extends PlayerConfig {
  id: number;
  pos: string;
  money: number;
  cards: CardId[];
  /** 何回おまつり会場に一番乗りしたか */
  arrivals: number;
  /** ねむり草の残りターン */
  sleep: number;
  /** 招き猫：次の決算の収益が1.5倍 */
  maneki: boolean;
  /** 今年の収益（表示・表彰用） */
  lastIncome: number;
  /** 合計で払わされた金額（表彰用） */
  kumoDamage: number;
  /** バッジ用の記録（古いセーブには無い） */
  stats?: PlayerStats;
  /** スタンプラリー：このゲームで 止まった駅（古いセーブには無い） */
  stamps?: string[];
}

/** バッジ用に数えておく出来事 */
export interface PlayerStats {
  /** 乗っ取った回数 */
  takeover?: number;
  /** おみくじで大吉を引いた回数 */
  daikichi?: number;
  /** フェリーに乗った回数 */
  ferry?: number;
  /** おみくじで くもすけを おはらいした回数 */
  purge?: number;
  /** お題をクリアした回数 */
  missions?: number;
  /** 大まつりの会場に 一番のりした回数 */
  bigFest?: number;
}

/** 今年のお題の種類 */
export type MissionKind = 'buyRegion' | 'buyCat' | 'omikuji' | 'shopCard' | 'useCard' | 'plus' | 'upgrade';

/** 今年のお題（毎年1月に発表）。できた人は 何人でも ごほうびが もらえる */
export interface Mission {
  year: number;
  kind: MissionKind;
  /** 何回（何件）で クリアか */
  need: number;
  /** buyRegion の地方 */
  region?: RegionId;
  /** buyCat の種類 */
  cat?: PropCategory;
  reward: number;
  /** 人ごとの進みぐあい */
  prog: number[];
  /** クリアした人 */
  done: number[];
}

export type Tone = 'info' | 'good' | 'bad' | 'event' | 'arrival' | 'kumo';

/** 今年の景気（1月に発表）。boom の地方は収益アップ、slump の種類は収益ダウン。hot は6月のニュース速報の駅 */
export interface Economy {
  year: number;
  boom: RegionId;
  slump: PropCategory;
  hot?: string;
}

/** 名場面（結果画面に出す）。いちばん大きかった出来事だけを残す */
export type HighlightKey = 'buy' | 'luck' | 'loss' | 'kumo' | 'income' | 'prize';
export interface Highlight {
  player: number;
  amount: number;
  /** 「〇〇を 1万両で 買った」など（名前はつけない） */
  text: string;
  year: number;
  month: number;
}

export interface SettlementRow {
  player: number;
  income: number;
  monopolies: number;
  maneki: boolean;
  /** 決算の前とあとの総資産（順位が入れかわる演出用） */
  before?: number;
  after?: number;
}

export interface Msg {
  tone: Tone;
  title?: string;
  text: string;
  /** 顔を出すキャラ */
  speaker?: SpeakerId;
  expr?: Expr;
  /** 関係するプレイヤー */
  player?: number;
  /** お金の増減（表示用） */
  delta?: number;
  settlement?: SettlementRow[];
  /** ひとりじめ達成など、紙ふぶきでお祝いする */
  celebrate?: boolean;
  /** 景気ニュース（新聞ふうに出す） */
  news?: boolean;
  /** このメッセージのあいだ、カメラをこのマスへ向ける（おまつり会場・激アツ駅の発表） */
  focus?: string;
  /** おみくじの結果（箱をふる演出のあとに見せる） */
  fortune?: string;
  /** くもすけのいたずら（雷を落とす） */
  thunder?: boolean;
  /** CPUの番でも 自動で進めない（人間の物件が 乗っ取られたときなど） */
  stop?: boolean;
}

export type Phase =
  | { t: 'action' }
  | {
      t: 'moving';
      /** 残りの歩数 */
      steps: number;
      dice: number[];
      /** 今回の移動でひとつ前にいたマス（すぐ引き返せない） */
      prev: string | null;
      /** 分かれ道で選べる行き先。null なら自動で進む */
      options: string[] | null;
      /** これまで進んだ歩数（演出用） */
      walked: number;
      /** 止まるマスを選んだときの行き先。分かれ道でも自動でそこへ向かう */
      goal?: string;
      /** ねむり草で ねむっていたので、1〜3しか出なかった（演出用） */
      sleepy?: boolean;
    }
  /** upped は この駅で もう建て増しした物件（1回止まるごとに 1件1回まで） */
  | { t: 'buy'; station: string; upped?: string[] }
  /** フェリーの乗り場に止まった。to は相手の乗り場 */
  | { t: 'ferry'; to: string }
  | { t: 'shop'; items: CardId[] }
  | { t: 'sell'; next: 'action' | 'end' }
  | { t: 'end' }
  | { t: 'gameOver' };

export interface GameState {
  version: 1;
  rng: number;
  years: number;
  kumosukeOn: boolean;
  year: number;
  month: number;
  turn: number;
  players: Player[];
  destination: string;
  /** 大まつり（毎年5月から だれかが着くまで）の 2つめの会場。どちらに着いても 賞金（古いセーブには無い） */
  destination2?: string;
  /** ひとつ前のおまつり会場（賞金の計算用） */
  prevDestination: string;
  /** くもすけがついているプレイヤー */
  kumo: number | null;
  /** 今回の移動ですでに乗り移った（行ったり来たりを防ぐ） */
  kumoMoved: boolean;
  owner: Record<string, number>;
  phase: Phase;
  queue: Msg[];
  /** UI がアニメーションを判断するための連番 */
  rollId: number;
  /** ログ（新しいものが後ろ） */
  log: string[];
  /** 今年の景気（古いセーブには無い） */
  economy?: Economy;
  /** 月末ごとの全員の総資産（結果画面のグラフ用。古いセーブには無い） */
  history?: number[][];
  /** 名場面 */
  highlights?: Partial<Record<HighlightKey, Highlight>>;
  /** 物件の建て増しの回数（1〜MAX_LEVEL。古いセーブには無い） */
  levels?: Record<string, number>;
  /** 今年のお題（古いセーブには無い） */
  mission?: Mission;
}

export type Action =
  | { t: 'ROLL' }
  /** station は 行き先のマス（ひとりじめ切符は駅、おみせ切符は みせマス） */
  | { t: 'USE_CARD'; index: number; num?: number; target?: number; station?: string }
  | { t: 'STEP' }
  | { t: 'DIR'; to: string }
  | { t: 'GOAL'; to: string }
  | { t: 'RIDE' }
  | { t: 'BUY'; prop: string }
  /** えらんだ物件を まとめて買って（ups は建て増しする自分の物件、takes は乗っ取る ほかの人の物件）、その駅でのお買い物を おわる */
  | { t: 'BUY_SET'; props: string[]; ups?: string[]; takes?: string[] }
  /** ほかの人の物件を 3倍の値段で 乗っ取る（お金は 持ち主に はらう。その駅でのお買い物は つづく） */
  | { t: 'TAKE'; prop: string }
  /** 自分の物件を 1回 建て増しする（その駅でのお買い物は つづく） */
  | { t: 'UPGRADE'; prop: string }
  | { t: 'BUY_CARD'; card: CardId }
  | { t: 'SELL'; prop: string }
  | { t: 'DONE' }
  | { t: 'ACK' };
