import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { setBgmMode, sfx, type BgmMode } from '../../audio/sound';
import { CharSvg } from '../../characters/Characters';
import { CHARACTERS, quipFor } from '../../data/characters';
import { NODE, REGIONS } from '../../data/map';
import { PROP } from '../../data/properties';
import { decide } from '../../engine/ai';
import { STATIONS_IN, isVenue, missionText, nearestVenue, stampCount, stationName, venueDist } from '../../engine/game';
import { reachableEnds } from '../../engine/graph';
import type { GameState, Msg } from '../../engine/types';
import { TEXT_SIZE_LABEL, useApp } from '../../store/gameStore';
import { Board, type VoyageInfo } from '../board/Board';
import { Btn, CharFace, ConfirmDialog, Sheet } from '../common';
import { CoinFlight, type Flight } from '../hud/CoinFlight';
import { CUTIN_MS, CutIn } from '../hud/CutIn';
import { DICE_SPIN_MS, DiceOverlay } from '../hud/DiceOverlay';
import { Opening } from '../hud/Opening';
import { Weather } from '../hud/Weather';
import { MessageDialog } from '../hud/MessageDialog';
import { BuySheet, CardSheet, FerrySheet, NewsSheet, PlayerSheet, RankSheet, SellSheet, ShopSheet, SquareSheet } from '../hud/Sheets';
import { BADGE } from '../../store/badges';
import { TopBar } from '../hud/TopBar';
import { TutorialBubble, currentTip } from '../hud/Tutorial';
import { ResultScreen } from './ResultScreen';

const SPEED = [0, 0.6, 1, 1.7];

/** 1手もどす：何を もどすか */
const UNDO_WHAT = { buy: '物件えらび', shop: 'カード屋さんでの買い物', sell: '物件を売ったこと' } as const;
/** もどせるあいだ、CPUが動きだすまで 少し待つ（ボタンを押すひまを作る） */
const UNDO_HOLD_MS = 2200;

/** CPUの番のメッセージは自動で進める（人間がいない対戦なら全部） */
function isAuto(game: GameState, msg: Msg) {
  const allCpu = game.players.every((p) => p.isCpu);
  if (allCpu) return true;
  if (msg.settlement || msg.stop || game.phase.t === 'gameOver') return false;
  return game.players[game.turn].isCpu;
}

export function GameScreen() {
  const game = useApp((s) => s.game)!;
  const dispatch = useApp((s) => s.dispatch);
  const prefs = useApp((s) => s.prefs);
  const fastForward = useApp((s) => s.fastForward);
  const setFastForward = useApp((s) => s.setFastForward);
  const quitToTitle = useApp((s) => s.quitToTitle);
  const setPrefs = useApp((s) => s.setPrefs);
  const tipsSeen = useApp((s) => s.tipsSeen);
  const markTip = useApp((s) => s.markTip);
  const zukanNews = useApp((s) => s.zukanNews);
  const badgeNews = useApp((s) => s.badgeNews);
  const opening = useApp((s) => s.opening);
  const endOpening = useApp((s) => s.endOpening);
  const undo = useApp((s) => s.undo);
  const undoLast = useApp((s) => s.undoLast);
  const restored = useApp((s) => s.restored);
  const [askUndo, setAskUndo] = useState(false);

  const [overview, setOverview] = useState(false);
  // node の go が true なら「光るマス」を押したとき（そこへ行くか聞く）
  const [sheet, setSheet] = useState<null | 'cards' | 'menu' | 'news' | 'rank' | { player: number } | { node: string; go?: boolean }>(null);
  const [voyage, setVoyage] = useState<VoyageInfo | null>(null);
  const [handoffDone, setHandoffDone] = useState<string | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [toasts, setToasts] = useState<{ id: number; text: string; sub?: string; color: string }[]>([]);
  const toast = (text: string, color: string, sub?: string, ms = 2400) => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts.slice(-2), { id, text, sub, color }]);
    window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), ms);
  };

  const p = game.players[game.turn];
  const ph = game.phase;
  const msg = game.queue[0];
  const humans = game.players.filter((q) => !q.isCpu).length;
  const turnKey = `${game.year}-${game.month}-${game.turn}`;
  const needHandoff = !p.isCpu && humans >= 2 && !msg && ph.t === 'action' && handoffDone !== turnKey;
  const speed = fastForward && p.isCpu ? 5 : SPEED[prefs.speed];
  const humanTurn = !p.isCpu && !msg && !needHandoff;
  const gameOver = ph.t === 'gameOver' && !msg;
  // 説明やメニューを見ているあいだは、人間の番を止めておく
  const paused = sheet !== null && !p.isCpu;

  // ---- 手番のカットイン（番のはじめのメッセージを読み終わってから。手渡しの画面があるときと はやおくり中は出さない）
  const [cutin, setCutin] = useState<string | null>(null);
  const cutinDone = useRef('');
  const cutinMs = CUTIN_MS / Math.min(Math.max(speed, 1), 1.7);
  const wantCutin = prefs.fx && !opening && !msg && ph.t === 'action' && !needHandoff && (p.isCpu || humans < 2) && speed < 4 && cutinDone.current !== turnKey;
  useEffect(() => {
    if (!wantCutin) return;
    cutinDone.current = turnKey;
    setCutin(turnKey);
  }, [wantCutin, turnKey]);
  useEffect(() => {
    if (!cutin) return;
    const t = window.setTimeout(() => setCutin(null), cutinMs);
    return () => window.clearTimeout(t);
  }, [cutin]); // eslint-disable-line react-hooks/exhaustive-deps
  // サイコロをふったら、カットインは すぐ消す
  useEffect(() => {
    if (ph.t !== 'action') setCutin(null);
  }, [ph.t]);

  // ---- 場面に合わせてBGMを切りかえる（決算・くもすけの番・だれかが おまつり会場の近く）
  const nearGoal = game.players.some((q) => venueDist(game, q.pos) <= 6);
  const bgm: BgmMode = gameOver || msg?.settlement ? 'festival' : game.kumo !== null && game.kumo === game.turn ? 'kumo' : nearGoal ? 'near' : 'normal';
  useEffect(() => setBgmMode(bgm), [bgm]);
  useEffect(() => () => setBgmMode('normal'), []);

  // ニュースの「地図で見る」：少しのあいだ カメラをその駅へ向ける
  const [peek, setPeek] = useState<string | null>(null);
  useEffect(() => {
    if (!peek) return;
    const t = window.setTimeout(() => setPeek(null), 2600);
    return () => window.clearTimeout(t);
  }, [peek]);

  // 人間の移動中は、止まれるマスを計算して光らせる
  const moveKey = ph.t === 'moving' && !p.isCpu && ph.steps > 0 ? `${p.pos}|${ph.prev}|${ph.steps}` : '';
  const allEnds = useMemo(() => {
    if (!moveKey || ph.t !== 'moving') return [];
    return [...reachableEnds(p.pos, ph.prev, ph.steps)];
  }, [moveKey]);

  // サイコロが止まるまでは、止まれるマス・のこりのマス数を見せない（出目がわかってしまうので）
  const [settledRoll, setSettledRoll] = useState(game.rollId);
  useEffect(() => {
    if (game.rollId === settledRoll) return;
    const t = window.setTimeout(() => setSettledRoll(game.rollId), DICE_SPIN_MS / speed);
    return () => window.clearTimeout(t);
  }, [game.rollId]); // eslint-disable-line react-hooks/exhaustive-deps
  const diceRolling = ph.t === 'moving' && ph.walked === 0 && game.rollId !== settledRoll;
  const ends = diceRolling ? [] : allEnds;

  // ---- ゲームを自動で進める（CPUの考え、1マスずつの移動、メッセージの自動送り）
  useEffect(() => {
    if (gameOver || paused || voyage || opening || cutin || askUndo) return;
    let t: number | undefined;
    if (msg) {
      // おみくじの演出・会場へ飛ぶカメラは 少し長めに見せる
      const wait = msg.settlement ? 3200 : msg.fortune ? 2900 : msg.focus ? 2600 : 1500;
      if (isAuto(game, msg)) t = window.setTimeout(() => dispatch({ t: 'ACK' }), wait / speed);
    } else if (!needHandoff) {
      if (ph.t === 'moving' && !ph.options) {
        t = window.setTimeout(() => dispatch({ t: 'STEP' }), (ph.walked === 0 ? 1350 : 240) / speed);
      } else if (p.isCpu) {
        const a = decide(game);
        // 人間の買い物を もどせるあいだは、CPUは 少し待ってから 動きだす
        const wait = (ph.t === 'moving' ? (ph.walked === 0 ? 1350 : 500) : ph.t === 'action' ? 900 : 650) / speed;
        if (a) t = window.setTimeout(() => dispatch(a), undo && ph.t === 'action' ? Math.max(wait, UNDO_HOLD_MS) : wait);
      }
    }
    return () => window.clearTimeout(t);
  }, [game, msg, needHandoff, speed, dispatch, p.isCpu, ph, gameOver, paused, voyage, opening, cutin, askUndo, undo]);

  // ---- 1マス進むたびに音、CPUが物件を買ったらお知らせ
  const prev = useRef(game);
  const lastRestored = useRef(restored);
  useEffect(() => {
    const before = prev.current;
    prev.current = game;
    if (before === game) return;
    // 1手もどしたときは 演出を出さない
    if (lastRestored.current !== restored) {
      lastRestored.current = restored;
      return;
    }
    const bp = before.players[before.turn];
    if (game.phase.t === 'moving' && bp.id === p.id && bp.pos !== p.pos) sfx.step();
    // フェリーに乗った → 船が航路をわたるあいだ、ゲームを止めておく
    if (before.phase.t === 'ferry' && game.players[before.turn].pos !== bp.pos) {
      const ms = 2600 / speed;
      setVoyage({ player: bp.id, from: bp.pos, ms, key: Date.now() });
      sfx.horn();
      window.setTimeout(() => setVoyage(null), ms + 200);
    }
    const bought = Object.keys(game.owner).filter((id) => before.owner[id] === undefined);
    const upped = Object.keys(game.levels ?? {}).filter((id) => (game.levels![id] ?? 0) > (before.levels?.[id] ?? 0) && before.owner[id] !== undefined);
    // 乗っ取り：持ち主が ほかの人に かわった物件
    const taken = Object.keys(game.owner).filter((id) => before.owner[id] !== undefined && before.owner[id] !== game.owner[id]);
    const built = bought.length > 0 ? bought : taken.length > 0 ? taken : upped;
    // 物件を買ったり 乗っ取ったり 建て増ししたりしたら、小判が所持金から駅へ飛んでいき、駅に家が建つ
    if (built.length > 0) {
      const buyer = game.owner[built[0]];
      const station = PROP[built[0]].station;
      window.setTimeout(() => sfx.pop(), 480);
      requestAnimationFrame(() => {
        const a = document.querySelector(`.chip[data-player="${buyer}"]`)?.getBoundingClientRect();
        const b = document.querySelector(`[data-st-core="${station}"]`)?.getBoundingClientRect();
        if (!a || !b) return;
        const flight = { key: Date.now() + Math.random(), from: { x: a.left + a.width / 2, y: a.top + a.height / 2 }, to: { x: b.left + b.width / 2, y: b.top + b.height / 2 } };
        setFlights((fs) => [...fs.slice(-3), flight]);
      });
    }
    if (bought.length > 0 && p.isCpu) {
      sfx.buy();
      const quip = quipFor(p.charId, 'buy', bought[0]);
      toast(`${p.name}が「${PROP[bought[0]].name}」を買った！`, CHARACTERS[p.charId].color, quip ? `「${quip}」` : undefined);
    } else if (taken.length > 0 && p.isCpu) {
      sfx.buy();
    } else if (upped.length > 0 && p.isCpu) {
      sfx.buy();
      toast(`${p.name}が「${PROP[upped[0]].name}」を 建て増しした！`, CHARACTERS[p.charId].color);
    }
    // 人間が 新しい駅の スタンプを 押したら お知らせ（地方の駅を ぜんぶ集めたときは メッセージで出る）
    const ns = game.players[before.turn];
    if (ns && !ns.isCpu && (ns.stamps?.length ?? 0) > (bp.stamps?.length ?? 0)) {
      const st = ns.stamps![ns.stamps!.length - 1];
      const region = NODE[st].region;
      const cnt = stampCount(ns, region);
      const all = STATIONS_IN[region].length;
      if (cnt < all) toast('📮 スタンプ ゲット！', '#e0524a', `${stationName(st)}（${REGIONS[region].name} ${cnt}/${all}駅）`);
    }
    // 人間の お題が すすんだら お知らせ（クリアは メッセージで出る）
    const m = game.mission;
    const bm = before.mission;
    if (m && bm && m.year === bm.year && !p.isCpu && !m.done.includes(p.id) && (m.prog[p.id] ?? 0) > (bm.prog[p.id] ?? 0)) {
      toast(`📜 お題 ${m.prog[p.id]}/${m.need}`, '#8a5a2b', missionText(m));
    }
  }, [game, p, speed, restored]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- はじめて買った物件は図鑑にのる
  useEffect(() => {
    if (!zukanNews) return;
    sfx.card();
    const names = zukanNews.props.map((id) => PROP[id]?.name).filter(Boolean);
    toast(`📖 図鑑に のった！`, '#e0a800', names.map((n) => `「${n}」`).join(''));
  }, [zukanNews?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- バッジを もらった
  useEffect(() => {
    if (!badgeNews) return;
    sfx.card();
    for (const id of badgeNews.badges) toast(`🏅 バッジ ゲット！`, '#e0a800', `${BADGE[id]?.icon ?? ''} 「${BADGE[id]?.name ?? id}」`, 3200);
  }, [badgeNews?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 手番が変わったら全体マップを閉じる
  useEffect(() => setOverview(false), [game.turn]);

  if (gameOver) return <ResultScreen game={game} />;

  const lastRollDice = ph.t === 'moving' ? ph.dice : [];
  const tip = prefs.tutorial && !paused && !opening && !cutin ? currentTip(game, humanTurn && !diceRolling, ends.length, tipsSeen, ends.some((e) => isVenue(game, e)), prefs.routeHint) : null;

  return (
    <div className="game">
      <TopBar game={game} onPlayer={(id) => setSheet({ player: id })} onDest={() => setSheet({ node: nearestVenue(game, p.pos) })} />
      <div className="board-wrap">
        <Board
          game={game}
          overview={overview}
          canChoose={humanTurn && !diceRolling}
          rolling={diceRolling}
          routeHint={prefs.routeHint}
          ends={ends}
          onChoose={(to) => {
            if (dispatch({ t: 'DIR', to })) sfx.step();
          }}
          onGoal={(to) => {
            sfx.tap();
            setSheet({ node: to, go: true });
          }}
          onInspect={(node) => {
            sfx.tap();
            setSheet({ node });
          }}
          onPlayer={(id) => {
            sfx.tap();
            setSheet({ player: id });
          }}
          voyage={voyage}
          focus={opening ? undefined : (msg?.focus ?? peek ?? undefined)}
        />
        {prefs.fx && <Weather month={game.month} />}
        <BoardTools
          overview={overview}
          onOverview={() => setOverview((v) => !v)}
          onMenu={() => setSheet('menu')}
          onNews={() => {
            sfx.tap();
            setSheet('news');
          }}
          onRank={() => {
            sfx.tap();
            setSheet('rank');
          }}
        />
        {tip && <TutorialBubble tip={tip} onOk={() => markTip(tip)} onStop={() => setPrefs({ tutorial: false })} />}
        {/* 1手もどす（人間の 買い物や 売り物を とりけして えらびなおす） */}
        {undo && !opening && !needHandoff && !askUndo && !(humanTurn && ['buy', 'shop', 'sell', 'ferry'].includes(ph.t)) && (
          <button
            type="button"
            className="undo-btn"
            onClick={() => {
              sfx.tap();
              setAskUndo(true);
            }}
          >
            ↩ もどす
            <span>
              {game.players[undo.player].name}の{UNDO_WHAT[undo.what]}
            </span>
          </button>
        )}
        <div className={`toasts ${tip ? 'below-tip' : ''}`}>
          {toasts.map((t) => (
            <div key={t.id} className="toast" style={{ borderColor: t.color }}>
              {t.text}
              {t.sub && <span className="toast-sub">{t.sub}</span>}
            </div>
          ))}
        </div>
      </div>

      <ActionBar
        game={game}
        humanTurn={humanTurn}
        ends={ends.length}
        canArrive={ends.some((e) => isVenue(game, e))}
        rolling={diceRolling}
        sailing={voyage !== null}
        fastForward={fastForward}
        onRoll={() => dispatch({ t: 'ROLL' })}
        onCards={() => setSheet('cards')}
        onFast={() => setFastForward(!fastForward)}
      />

      <DiceOverlay rollId={game.rollId} dice={lastRollDice} speed={speed} sleepy={ph.t === 'moving' && !!ph.sleepy} />

      {/* 人間の番の操作パネル */}
      {humanTurn && ph.t === 'buy' && <BuySheet game={game} station={ph.station} dispatch={dispatch} />}
      {humanTurn && ph.t === 'shop' && <ShopSheet game={game} items={ph.items} dispatch={dispatch} />}
      {humanTurn && ph.t === 'sell' && <SellSheet game={game} dispatch={dispatch} />}
      {humanTurn && ph.t === 'ferry' && !voyage && !sheet && <FerrySheet game={game} to={ph.to} dispatch={dispatch} />}
      {humanTurn && ph.t === 'action' && sheet === 'cards' && <CardSheet game={game} dispatch={dispatch} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && 'player' in sheet && !msg && <PlayerSheet game={game} player={sheet.player} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && 'node' in sheet && !msg && (
        <SquareSheet
          game={game}
          node={sheet.node}
          onClose={() => setSheet(null)}
          onGo={
            sheet.go
              ? () => {
                  const to = sheet.node;
                  setSheet(null);
                  if (dispatch({ t: 'GOAL', to })) {
                    sfx.card();
                    setOverview(false);
                  }
                }
              : undefined
          }
        />
      )}
      {sheet === 'news' && !msg && (
        <NewsSheet
          game={game}
          onClose={() => setSheet(null)}
          onPeek={(node) => {
            sfx.tap();
            setSheet(null);
            setOverview(false);
            setPeek(node);
          }}
        />
      )}
      {sheet === 'rank' && !msg && <RankSheet game={game} onClose={() => setSheet(null)} />}
      {sheet === 'menu' && (
        <Sheet title="メニュー" onClose={() => setSheet(null)}>
          <div className="menu-list">
            <Btn onClick={() => setPrefs({ bgm: !prefs.bgm })}>BGM：{prefs.bgm ? 'ON' : 'OFF'}</Btn>
            <Btn onClick={() => setPrefs({ sfx: !prefs.sfx })}>効果音：{prefs.sfx ? 'ON' : 'OFF'}</Btn>
            <Btn onClick={() => setPrefs({ speed: ((prefs.speed % 3) + 1) as 1 | 2 | 3 })}>
              進むはやさ：{['', 'ゆっくり', 'ふつう', 'はやい'][prefs.speed]}
            </Btn>
            <Btn onClick={() => setPrefs({ tutorial: !prefs.tutorial })}>はじめての案内：{prefs.tutorial ? 'ON' : 'OFF'}</Btn>
            <Btn onClick={() => setPrefs({ fx: !prefs.fx })}>豪華な演出：{prefs.fx ? 'ON' : 'OFF'}</Btn>
            <Btn onClick={() => setPrefs({ routeHint: !prefs.routeHint })}>近道の矢印：{prefs.routeHint ? 'ON' : 'OFF'}</Btn>
            <Btn onClick={() => setPrefs({ textSize: ((prefs.textSize % 3) + 1) as 1 | 2 | 3 })}>文字の大きさ：{TEXT_SIZE_LABEL[prefs.textSize]}</Btn>
            <Btn variant="danger" onClick={quitToTitle}>
              タイトルにもどる
            </Btn>
            <p className="note">とちゅうの状態は自動で保存されます。タイトルの「つづきから」で再開できます。</p>
          </div>
        </Sheet>
      )}

      {needHandoff && (
        <div className="handoff" onClick={() => setHandoffDone(turnKey)}>
          <div className="handoff-card" style={{ ['--pc' as string]: CHARACTERS[p.charId].color }}>
            <CharSvg id={p.charId} expr="happy" size={120} className="bob" />
            <div className="handoff-name">{p.name}さんの番です</div>
            <div className="handoff-sub">スマホを {p.name}さんに わたしてね</div>
            <Btn variant="primary" big onClick={() => setHandoffDone(turnKey)}>
              スタート！
            </Btn>
            {undo && undo.player !== p.id && (
              <button
                type="button"
                className="handoff-undo"
                onClick={(e) => {
                  e.stopPropagation();
                  sfx.tap();
                  setAskUndo(true);
                }}
              >
                ↩ {game.players[undo.player].name}さんの{UNDO_WHAT[undo.what]}を もどす
              </button>
            )}
          </div>
        </div>
      )}

      {msg && !voyage && !opening && <MessageDialog game={game} msg={msg} auto={isAuto(game, msg)} speed={speed} onNext={() => dispatch({ t: 'ACK' })} />}

      {cutin && <CutIn key={cutin} player={p} sub={`${game.year}年目 ${game.month}月${p.isCpu ? '・CPU' : ''}`} ms={cutinMs} />}
      {flights.map((fl) => (
        <CoinFlight key={fl.key} flight={fl} onDone={(k) => setFlights((fs) => fs.filter((x) => x.key !== k))} />
      ))}
      {opening && <Opening game={game} onDone={endOpening} />}
      {askUndo && undo && (
        <ConfirmDialog
          className="top"
          icon="↩"
          title={
            <>
              {game.players[undo.player].name}さんの
              <br />
              {UNDO_WHAT[undo.what]}を とりけす？
            </>
          }
          okLabel="もどす"
          onCancel={() => setAskUndo(false)}
          onOk={() => {
            setAskUndo(false);
            undoLast();
            sfx.card();
          }}
        >
          <p className="confirm-desc">{UNDO_WHAT[undo.what]}の 前に もどって、えらびなおせるよ。</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

interface ActionBarProps {
  game: GameState;
  humanTurn: boolean;
  /** 止まれるマスの数 */
  ends: number;
  /** おまつり会場に ぴったり止まれる */
  canArrive: boolean;
  /** サイコロが まだ回っている */
  rolling: boolean;
  /** フェリーで移動中 */
  sailing: boolean;
  fastForward: boolean;
  onRoll: () => void;
  onCards: () => void;
  onFast: () => void;
}

function ActionBar({ game, humanTurn, ends, canArrive, rolling, sailing, fastForward, onRoll, onCards, onFast }: ActionBarProps) {
  const p = game.players[game.turn];
  const ph = game.phase;
  const color = CHARACTERS[p.charId].color;

  let center: ReactNode;
  if (sailing) {
    center = <div className="ab-status big">⛴ フェリーで 移動中…</div>;
  } else if (p.isCpu) {
    center = (
      <div className="ab-status">
        <span className="thinking">{p.name}（CPU）の番</span>
        <Btn variant={fastForward ? 'primary' : 'secondary'} onClick={onFast}>
          ⏩ {fastForward ? 'はやおくり中' : 'はやおくり'}
        </Btn>
      </div>
    );
  } else if (ph.t === 'action' && humanTurn) {
    center = (
      <div className="ab-actions">
        <Btn variant="primary" big className="roll-btn" onClick={onRoll}>
          🎲 サイコロをふる
        </Btn>
        <Btn onClick={onCards} className="cards-btn">
          🃏 カード<span className="badge">{p.cards.length}</span>
        </Btn>
      </div>
    );
  } else if (ph.t === 'moving' && rolling) {
    center = <div className="ab-status big">🎲 サイコロ ころころ…</div>;
  } else if (ph.t === 'moving') {
    let sub: string | null = null;
    let main = `のこり ${ph.steps} マス`;
    if (humanTurn && ph.goal) {
      main = `🚩 えらんだマスへ すすみ中（のこり ${ph.steps}）`;
    } else if (humanTurn && canArrive) {
      main = '🏮 会場に ぴったり止まれる！';
      sub = '光っている 会場を押してね';
    } else if (humanTurn && ph.options && ph.steps === 1) {
      main = '✨ 止まりたいマスを 押してね';
      sub = 'マスの説明を 見てから 進めるよ';
    } else if (humanTurn && ph.options) {
      main = '✨ 光るマスを押すと 一気に進むよ';
      sub = '矢印で 1マスずつ 道をえらんでもOK';
    } else if (humanTurn && ends > 1) {
      sub = '✨ 光るマスを押すと そこまで一気に進むよ';
    }
    center = (
      <div className="ab-status big">
        <span>
          {main}
          {sub && <span className="ab-sub">{sub}</span>}
        </span>
      </div>
    );
  } else if (ph.t === 'buy') {
    center = <div className="ab-status">{stationName(ph.station)}で 物件を見ています</div>;
  } else if (ph.t === 'ferry') {
    center = <div className="ab-status big">⛴ フェリーに 乗る？</div>;
  } else {
    center = <div className="ab-status">…</div>;
  }

  return (
    <div className="actionbar" style={{ ['--pc' as string]: color }}>
      <div className="ab-who">
        <CharFace id={p.charId} size={40} expr="happy" />
        <span>{p.name}</span>
      </div>
      <div className="ab-center">{center}</div>
    </div>
  );
}

/** 盤面の右上に浮かぶボタン（全体マップ・いまの順位・景気ニュース・メニュー） */
function BoardTools({
  overview,
  onOverview,
  onMenu,
  onNews,
  onRank,
}: {
  overview: boolean;
  onOverview: () => void;
  onMenu: () => void;
  onNews: () => void;
  onRank: () => void;
}) {
  return (
    <div className="board-tools">
      <button type="button" className="icon-btn" onClick={onOverview} aria-label="全体マップ">
        {overview ? '📍' : '🗺️'}
      </button>
      <button type="button" className="icon-btn rank-btn" onClick={onRank} aria-label="いまの順位">
        🏆
      </button>
      <button type="button" className="icon-btn" onClick={onNews} aria-label="景気ニュース">
        📰
      </button>
      <button type="button" className="icon-btn" onClick={onMenu} aria-label="メニュー">
        ☰
      </button>
    </div>
  );
}
