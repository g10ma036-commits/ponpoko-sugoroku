import { useState, type ReactNode } from 'react';
import { sfx } from '../../audio/sound';
import { CARDS, HAND_MAX } from '../../data/cards';
import { CHARACTERS, PERSONA } from '../../data/characters';
import { FERRY, NODE, REGIONS } from '../../data/map';
import { CATEGORY_LABEL, PROPS_BY_STATION } from '../../data/properties';
import { formatRyo } from '../../engine/format';
import {
  BOOM_MULT,
  FORTUNES,
  HOT_MULT,
  MAX_LEVEL,
  UP_INCOME,
  income,
  levelOf,
  missionText,
  propValue,
  sellPrice,
  TAKE_RATE,
  takeable,
  takeoverCost,
  upgradable,
  upgradeCost,
  SLUMP_MULT,
  newsMult,
  propIncome,
  MINUS_RANGE,
  PLUS_RANGE,
  arrivalBonus,
  assets,
  cardBlocked,
  pittariMax,
  ferryPlace,
  isMonopoly,
  kippuStations,
  nearestStation,
  reachStations,
  shopSquares,
  ownedProps,
  round100,
  stationName,
  yearFactor,
  yearlyIncome,
  isVenue,
  nearestVenue,
  venueDist,
  STATIONS_IN,
  stampCount,
  stampReward,
} from '../../engine/game';
import { dist } from '../../engine/graph';
import type { Action, CardId, GameState, Mission, Player, Property, RegionId } from '../../engine/types';
import { SQUARE_STYLE } from '../board/Squares';
import { SeatMarkIcon } from '../board/marks';
import { Btn, CharFace, ConfirmDialog, Money, Sheet } from '../common';

type Dispatch = (a: Action) => boolean;

/** 景気ニュースの印（📈 好景気・📉 不景気・🔥 激アツ駅） */
function NewsBadge({ game, pr }: { game: GameState; pr: Property }) {
  const e = game.economy;
  if (!e) return null;
  const marks: string[] = [];
  if (NODE[pr.station].region === e.boom) marks.push('📈');
  if (pr.cat === e.slump) marks.push('📉');
  if (e.hot === pr.station) marks.push('🔥');
  if (marks.length === 0) return null;
  const m = newsMult(game, pr);
  return (
    <span className={`news-badge ${m >= 1 ? 'up' : 'down'}`}>
      {marks.join('')}×{Math.round(m * 100) / 100}
    </span>
  );
}

/** 建て増しの印（★の数が 建て増しの回数） */
function LevelTag({ lv }: { lv: number }) {
  if (lv <= 0) return null;
  return (
    <span className={`lv-tag ${lv >= MAX_LEVEL ? 'max' : ''}`} title={`建て増し ${lv}回`}>
      🏗️{'★'.repeat(lv)}
    </span>
  );
}

function PropRow({ pr, right, game, picked = false }: { pr: Property; right: ReactNode; game: GameState; picked?: boolean }) {
  const cat = CATEGORY_LABEL[pr.cat];
  const lv = game.owner[pr.id] !== undefined ? levelOf(game, pr.id) : 0;
  return (
    <div className={`prop-row ${picked ? 'picked' : ''}`}>
      <div className="prop-main">
        <div className="prop-name">
          <span className="cat" style={{ background: cat.color }}>
            {cat.label}
          </span>
          {pr.name}
          <LevelTag lv={lv} />
        </div>
        <div className="prop-sub">
          <span>
            値段 <b>{formatRyo(pr.price)}</b>
          </span>
          <span>
            年収益 <b className="inc">{formatRyo(propIncome(game, pr))}</b>
            <NewsBadge game={game} pr={pr} />
          </span>
        </div>
      </div>
      <div className="prop-right">{right}</div>
    </div>
  );
}

/** この駅に関係する今年の景気ニュース */
function StationNews({ game, station }: { game: GameState; station: string }) {
  const e = game.economy;
  if (!e) return null;
  const lines: string[] = [];
  const region = NODE[station].region;
  if (region === e.boom) lines.push(`📈 今年は${REGIONS[region].name}が 好景気！ 収益${BOOM_MULT}倍`);
  if (e.hot === station) lines.push(`🔥 今年の激アツ駅！ 収益${HOT_MULT}倍`);
  if (PROPS_BY_STATION[station].some((p) => p.cat === e.slump)) lines.push(`📉 ${CATEGORY_LABEL[e.slump].label}の物件は 不景気（${SLUMP_MULT}倍）`);
  if (lines.length === 0) return null;
  return (
    <div className="hint news-hint">
      {lines.map((l) => (
        <div key={l}>{l}</div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- 今年のお題
/** 今年のお題と、みんなの進みぐあい */
export function MissionCard({ game, m }: { game: GameState; m: Mission }) {
  return (
    <div className="mission-card">
      <div className="mission-head">📜 今年のお題</div>
      <div className="mission-main">{missionText(m)}</div>
      <div className="mission-sub">12月までに できたら ごほうび {formatRyo(m.reward)}（何人でも もらえる）</div>
      <div className="mission-prog">
        {game.players.map((q) => {
          const done = m.done.includes(q.id);
          return (
            <span key={q.id} className={`mp ${done ? 'done' : ''}`} style={{ ['--pc' as string]: CHARACTERS[q.charId].color }}>
              <CharFace id={q.charId} size={22} />
              {done ? '✅ クリア' : `${Math.min(m.prog[q.id] ?? 0, m.need)}/${m.need}`}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- スタンプラリー
const REGION_IDS = Object.keys(REGIONS) as RegionId[];

/** スタンプラリーの 集まりぐあい（地方ごと） */
export function StampCard({ q }: { q: Player }) {
  return (
    <div className="stamp-card">
      <div className="stamp-head">
        📮 スタンプラリー <b>{q.stamps?.length ?? 0}</b>駅
        <span>地方の駅を ぜんぶ集めると ごほうび</span>
      </div>
      <div className="stamp-grid">
        {REGION_IDS.map((r) => {
          const n = stampCount(q, r);
          const all = STATIONS_IN[r].length;
          const done = n === all;
          return (
            <div key={r} className={`stamp-reg ${done ? 'done' : ''}`} style={{ ['--rc' as string]: REGIONS[r].color }}>
              <span className="stamp-name">{REGIONS[r].name}</span>
              <span className="stamp-n">{done ? '✅' : `${n}/${all}`}</span>
              <span className="stamp-bar">
                <i style={{ width: `${(n / all) * 100}%` }} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** いまの年のお題（古いセーブや、まだ発表前なら undefined） */
export const currentMission = (game: GameState) => (game.mission && game.mission.year === game.year ? game.mission : undefined);

// ---------------------------------------------------------------- いまの順位
export function RankSheet({ game, onClose }: { game: GameState; onClose: () => void }) {
  const m = currentMission(game);
  const rows = game.players
    .map((q) => {
      const total = assets(game, q.id);
      const { income: inc, monopolies } = yearlyIncome(game, q.id);
      return { q, total, props: total - q.money, count: ownedProps(game, q.id).length, inc, monopolies };
    })
    .sort((a, b) => b.total - a.total);
  const top = rows[0].total;
  return (
    <Sheet title="🏆 いまの順位" onClose={onClose}>
      {m && <MissionCard game={game} m={m} />}
      {rows.map((r) => {
        const rank = rows.findIndex((x) => x.total === r.total) + 1;
        const second = rows.find((x) => x.total < top);
        return (
          <div key={r.q.id} className={`rank-row ${r.q.id === game.turn ? 'now' : ''}`} style={{ ['--pc' as string]: CHARACTERS[r.q.charId].color }}>
            <div className="rank-no">{['🥇', '🥈', '🥉'][rank - 1] ?? `${rank}位`}</div>
            <CharFace id={r.q.charId} size={40} />
            <div className="rank-main">
              <div className="rank-top">
                <span className="rank-name">
                  <SeatMarkIcon seat={r.q.id} color={CHARACTERS[r.q.charId].color} size={12} />
                  {r.q.name}
                  {r.q.isCpu && <span className="tag">CPU</span>}
                </span>
                <span className="rank-total">{formatRyo(r.total)}</span>
              </div>
              <div className="rank-bar">
                <i style={{ width: `${Math.max(3, (r.total / Math.max(top, 1)) * 100)}%` }} />
              </div>
              <div className="rank-gap">
                {rank === 1 ? (second ? <>👑 トップ！ 2位と {formatRyo(top - second.total)}の差</> : <>👑 トップ！</>) : <>1位まで あと <b>{formatRyo(top - r.total)}</b></>}
              </div>
              <div className="rank-sub">
                お金 {formatRyo(r.q.money)} ・ 物件 {formatRyo(r.props)}（{r.count}件{r.monopolies > 0 ? `・👑${r.monopolies}駅` : ''}）
              </div>
              <div className="rank-sub">
                決算の見込み +{formatRyo(r.inc)} ・ 🏮{r.q.arrivals}回 ・ 📮{r.q.stamps?.length ?? 0}駅
                {m && ` ・ 📜${m.done.includes(r.q.id) ? 'クリア' : `${Math.min(m.prog[r.q.id] ?? 0, m.need)}/${m.need}`}`}
              </div>
            </div>
          </div>
        );
      })}
      <p className="note">総資産 ＝ お金 ＋ 物件の価値（建て増しに使ったお金も入る）。決算の見込みは、今年の景気をふくめた 12月の決算の収益だよ。</p>
    </Sheet>
  );
}

// ---------------------------------------------------------------- 景気ニュース
export function NewsSheet({ game, onClose, onPeek }: { game: GameState; onClose: () => void; onPeek: (node: string) => void }) {
  const e = game.economy;
  return (
    <Sheet title="📰 今年の景気ニュース" onClose={onClose}>
      {currentMission(game) && <MissionCard game={game} m={currentMission(game)!} />}
      {!e && <div className="empty">今年の景気ニュースは まだ出ていません。1月に 発表されるよ。</div>}
      {e && (
        <>
          <div className="news-card up">
            <div className="news-card-head">📈 好景気</div>
            <div className="news-card-main">
              <span className="region-dot" style={{ background: REGIONS[e.boom].color }} />
              {REGIONS[e.boom].name}の物件
            </div>
            <div className="news-card-sub">決算の収益が {BOOM_MULT}倍</div>
          </div>
          <div className="news-card down">
            <div className="news-card-head">📉 不景気</div>
            <div className="news-card-main">
              <span className="cat" style={{ background: CATEGORY_LABEL[e.slump].color }}>
                {CATEGORY_LABEL[e.slump].label}
              </span>
              の物件
            </div>
            <div className="news-card-sub">決算の収益が {SLUMP_MULT}倍</div>
          </div>
          <div className={`news-card ${e.hot ? 'hot' : 'wait'}`}>
            <div className="news-card-head">🔥 激アツ駅（ニュース速報）</div>
            {e.hot ? (
              <>
                <div className="news-card-main">{stationName(e.hot)}の物件</div>
                <div className="news-card-sub">決算の収益が {HOT_MULT}倍（{REGIONS[NODE[e.hot].region].name}）</div>
                <Btn className="peek-btn" onClick={() => onPeek(e.hot!)}>
                  🔍 地図で見る
                </Btn>
              </>
            ) : (
              <div className="news-card-sub">6月に 発表されるよ。</div>
            )}
          </div>
          <p className="note">
            景気は 12月の決算の収益に 効きます。ほかの年は 毎年1月に 新しい景気が発表されるよ。物件の 年収益の横の 📈📉🔥 が 景気の印です。地図では 激アツ駅が 🔥で 燃えています。
          </p>
        </>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- 物件を買う
/** 建て増し1回で ふえる 年収益（今年の景気をふくめる） */
const upGain = (game: GameState, pr: Property) => Math.round((income(pr) * newsMult(game, pr) * UP_INCOME) / 10) * 10;

export function BuySheet({ game, station, dispatch }: { game: GameState; station: string; dispatch: Dispatch }) {
  const p = game.players[game.turn];
  const props = PROPS_BY_STATION[station];
  const free = props.filter((pr) => game.owner[pr.id] === undefined);
  const others = props.some((pr) => game.owner[pr.id] !== undefined && game.owner[pr.id] !== p.id);
  const mono = isMonopoly(game, station, p.id);
  // 建て増しできる 自分の物件
  const canUp = upgradable(game, station);
  // 乗っ取れる ほかの人の物件（だれかが ひとりじめ中の駅は 守られていて 空っぽ）
  const canTake = takeable(game, station);
  const guard = others && canTake.length === 0 ? game.players[game.owner[props[0].id]] : null;
  // えらんだ物件・乗っ取り・建て増し（最後に まとめて払う）
  const [picked, setPicked] = useState<string[]>([]);
  const [ups, setUps] = useState<string[]>([]);
  const [takes, setTakes] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const chosen = free.filter((pr) => picked.includes(pr.id));
  const upChosen = canUp.filter((pr) => ups.includes(pr.id));
  const takeChosen = canTake.filter((pr) => takes.includes(pr.id));
  const buyTotal = chosen.reduce((a, pr) => a + pr.price, 0);
  const upTotal = upChosen.reduce((a, pr) => a + upgradeCost(pr), 0);
  const takeTotal = takeChosen.reduce((a, pr) => a + takeoverCost(game, pr), 0);
  const total = buyTotal + upTotal + takeTotal;
  const count = chosen.length + upChosen.length + takeChosen.length;
  const allCost = free.reduce((a, pr) => a + pr.price, 0);
  const takeAllCost = canTake.reduce((a, pr) => a + takeoverCost(game, pr), 0);
  // 残りを ぜんぶ買えば ひとりじめになる（ほかの人が持っていなくて、お金が足りる）
  const canMono = !others && free.length > 0 && allCost <= p.money;
  // ほかの人の物件を ぜんぶ乗っ取って、残りも買えば ひとりじめになる
  const canMonoTake = canTake.length > 0 && allCost + takeAllCost <= p.money;
  const completes = !mono && !guard && chosen.length + takeChosen.length > 0 && chosen.length === free.length && takeChosen.length === canTake.length;
  const flip = (set: (f: (xs: string[]) => string[]) => void) => (id: string) => set((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const toggle = flip(setPicked);
  const toggleUp = flip(setUps);
  const toggleTake = flip(setTakes);
  const pay = (ids: string[], upIds: string[], takeIds: string[]) => {
    setAsking(false);
    if (dispatch({ t: 'BUY_SET', props: ids, ups: upIds, takes: takeIds })) sfx.buy();
  };
  const buyAll = (withTakes: boolean) => {
    setPicked(free.map((pr) => pr.id));
    setTakes(withTakes ? canTake.map((pr) => pr.id) : []);
    setUps([]);
    setAsking(true);
  };
  // えらんだものの種類（買う・乗っ取り・建て増し）
  const kinds = [chosen.length > 0 && '買う', takeChosen.length > 0 && '乗っ取り', upChosen.length > 0 && '建て増し'].filter((k): k is string => !!k);
  const goLabel =
    kinds.length > 1
      ? `${kinds.join('＋')}（${formatRyo(total)}）`
      : takeChosen.length > 0
        ? `乗っ取り ${takeChosen.length}件（${formatRyo(total)}）`
        : upChosen.length > 0
          ? `建て増し ${upChosen.length}件（${formatRyo(total)}）`
          : `${chosen.length}件 買う（${formatRyo(total)}）`;
  const incomeUp =
    chosen.reduce((a, pr) => a + propIncome(game, pr), 0) + takeChosen.reduce((a, pr) => a + propIncome(game, pr), 0) + upChosen.reduce((a, pr) => a + upGain(game, pr), 0);
  // 確認の中の「ぜんぶ買って ひとりじめ」（えらんだ建て増しも いっしょに払う）
  const afterWord = upChosen.length > 0 || takeChosen.length > 0 ? 'はらったあと' : '買ったあと';
  const monoInConfirm = !completes && canMono && allCost + upTotal <= p.money;
  // 乗っ取りの お金を もらう人（持ち主ごとに まとめる）
  const paid = new Map<number, number>();
  for (const pr of takeChosen) paid.set(game.owner[pr.id], (paid.get(game.owner[pr.id]) ?? 0) + takeoverCost(game, pr));
  const ownerChip = (o: number, label: string) => (
    <span className="owner" style={{ borderColor: CHARACTERS[game.players[o].charId].color }}>
      <CharFace id={game.players[o].charId} size={26} />
      <SeatMarkIcon seat={o} color={CHARACTERS[game.players[o].charId].color} size={10} />
      {label}
    </span>
  );

  return (
    <>
      <Sheet
        title={<>🏠 {stationName(station)}の物件</>}
        footer={
          count === 0 ? (
            <>
              <div className="foot-money">
                所持金 <Money value={p.money} />
              </div>
              <Btn variant="primary" onClick={() => dispatch({ t: 'DONE' })}>
                {free.length === props.length ? '買わずに すすむ' : 'おわる'}
              </Btn>
            </>
          ) : (
            <div className="buy-foot">
              <div className="foot-money">
                所持金 <Money value={p.money} /> → {afterWord} <Money value={p.money - total} />
              </div>
              <div className="buy-foot-btns">
                <Btn
                  onClick={() => {
                    setPicked([]);
                    setUps([]);
                    setTakes([]);
                  }}
                >
                  えらびなおす
                </Btn>
                <Btn variant="primary" className="buy-go" onClick={() => setAsking(true)}>
                  {goLabel}
                </Btn>
              </div>
            </div>
          )
        }
      >
        {mono ? (
          <div className="hint good">🎉 ひとりじめ中！ 決算の収益が2倍</div>
        ) : canMono ? (
          <button type="button" className="mono-offer" onClick={() => buyAll(false)}>
            <span className="mono-offer-main">👑 のこり{free.length}件 ぜんぶ買って ひとりじめ する？</span>
            <span className="mono-offer-sub">合計 {formatRyo(allCost)} ・ 決算の収益が2倍！</span>
          </button>
        ) : canMonoTake ? (
          <button type="button" className="mono-offer take" onClick={() => buyAll(true)}>
            <span className="mono-offer-main">👑 乗っ取って ひとりじめ する？</span>
            <span className="mono-offer-sub">
              乗っ取り{canTake.length}件{free.length > 0 ? `＋買う${free.length}件` : ''}・合計 {formatRyo(allCost + takeAllCost)} ・ 収益2倍！
            </span>
          </button>
        ) : (
          <div className="hint">
            {guard
              ? `🛡️ ${guard.name}さんが ひとりじめ中の駅です（乗っ取りは できない）`
              : others
                ? `ほかの人の物件も ぜんぶ乗っ取れば ひとりじめ！（あと ${formatRyo(allCost + takeAllCost - p.money)} たりない）`
                : `全部買うと「ひとりじめ」で収益2倍！（あと ${formatRyo(allCost - p.money)} たりない）`}
          </div>
        )}
        {canTake.length > 0 && (
          <div className="hint take-hint">🏴 ほかの人の物件は 値段の{TAKE_RATE}倍で「乗っ取り」できるよ{canTake.some((pr) => levelOf(game, pr.id) > 0) ? `（建て増しした物件は そのぶんも ${TAKE_RATE}倍）` : ''}。お金は 持ち主に はらうよ。</div>
        )}
        {canUp.length > 0 && (
          <div className="hint up-hint">
            🏗️ あなたの物件は 値段の半分で「建て増し」できるよ。収益が 1.5倍 → 2倍 に！（1回止まるごとに 1件1回）
          </div>
        )}
        {free.length > 0 && <div className="pick-note">買いたい物件を えらんでね（いくつでも）。最後に まとめて買うよ。</div>}
        <StationNews game={game} station={station} />
        {props.map((pr) => {
          const o = game.owner[pr.id];
          if (o === p.id && canUp.some((x) => x.id === pr.id)) {
            const on = ups.includes(pr.id);
            const cost = upgradeCost(pr);
            const can = on || total + cost <= p.money;
            const right = (
              <button type="button" className={`pick up ${on ? 'on' : ''}`} disabled={!can} aria-pressed={on} onClick={() => toggleUp(pr.id)}>
                {on ? '✓ 建て増し' : can ? '🏗️ 建て増し' : 'お金が たりない'}
                <small>{formatRyo(cost)}</small>
              </button>
            );
            return <PropRow key={pr.id} pr={pr} right={right} game={game} picked={on} />;
          }
          if (o !== undefined && o !== p.id && canTake.some((x) => x.id === pr.id)) {
            const on = takes.includes(pr.id);
            const cost = takeoverCost(game, pr);
            const can = on || total + cost <= p.money;
            const right = (
              <div className="take-box">
                {ownerChip(o, game.players[o].name)}
                <button type="button" className={`pick take ${on ? 'on' : ''}`} disabled={!can} aria-pressed={on} onClick={() => toggleTake(pr.id)}>
                  {on ? '✓ 乗っ取る' : can ? '🏴 乗っ取る' : 'お金が たりない'}
                  <small>{formatRyo(cost)}</small>
                </button>
              </div>
            );
            return <PropRow key={pr.id} pr={pr} right={right} game={game} picked={on} />;
          }
          if (o !== undefined) {
            const label = o === p.id ? (levelOf(game, pr.id) >= MAX_LEVEL ? 'MAX' : 'あなた') : game.players[o].name;
            return <PropRow key={pr.id} pr={pr} right={ownerChip(o, label)} game={game} />;
          }
          const on = picked.includes(pr.id);
          const can = on || total + pr.price <= p.money;
          const right = (
            <button type="button" className={`pick ${on ? 'on' : ''}`} disabled={!can} aria-pressed={on} onClick={() => toggle(pr.id)}>
              {on ? '✓ えらんだ' : can ? 'えらぶ' : '買えない'}
            </button>
          );
          return <PropRow key={pr.id} pr={pr} right={right} game={game} picked={on} />;
        })}
      </Sheet>
      {asking && count > 0 && (
        <ConfirmDialog
          icon={completes ? '👑' : chosen.length > 0 ? '🏠' : takeChosen.length > 0 ? '🏴' : '🏗️'}
          title={
            count === 1 ? (
              chosen.length === 1 ? (
                <>「{chosen[0].name}」を 買いますか？</>
              ) : takeChosen.length === 1 ? (
                <>「{takeChosen[0].name}」を 乗っ取りますか？</>
              ) : (
                <>「{upChosen[0].name}」を 建て増し しますか？</>
              )
            ) : kinds.length > 1 ? (
              <>{kinds.join(' と ')} を まとめて しますか？</>
            ) : takeChosen.length > 0 ? (
              <>{takeChosen.length}件 乗っ取りますか？</>
            ) : upChosen.length > 0 ? (
              <>{upChosen.length}件 建て増し しますか？</>
            ) : (
              <>{chosen.length}件 まとめて 買いますか？</>
            )
          }
          okLabel={chosen.length > 0 ? '買う！' : takeChosen.length > 0 ? '乗っ取る！' : '建て増し！'}
          onCancel={() => setAsking(false)}
          onOk={() =>
            pay(
              chosen.map((pr) => pr.id),
              upChosen.map((pr) => pr.id),
              takeChosen.map((pr) => pr.id),
            )
          }
        >
          {count > 1 && (
            <ul className="confirm-list">
              {chosen.map((pr) => (
                <li key={pr.id}>
                  <span>{pr.name}</span>
                  <b>{formatRyo(pr.price)}</b>
                </li>
              ))}
              {takeChosen.map((pr) => (
                <li key={pr.id}>
                  <span>🏴 {pr.name}（乗っ取り）</span>
                  <b>{formatRyo(takeoverCost(game, pr))}</b>
                </li>
              ))}
              {upChosen.map((pr) => (
                <li key={pr.id}>
                  <span>🏗️ {pr.name}（建て増し）</span>
                  <b>{formatRyo(upgradeCost(pr))}</b>
                </li>
              ))}
            </ul>
          )}
          <div className="confirm-rows">
            <div>
              {count > 1 ? '合計' : takeChosen.length > 0 ? `値段（${TAKE_RATE}倍）` : '値段'} <b>{formatRyo(total)}</b>
            </div>
            <div>
              年収益 <b className="inc">+{formatRyo(incomeUp)}</b>
            </div>
            <div>
              {afterWord}の 所持金 <b>{formatRyo(p.money - total)}</b>
            </div>
          </div>
          {takeChosen.length > 0 && (
            <div className="hint take-hint">
              🏴 乗っ取りの お金は 持ち主に わたるよ
              <br />
              <b>{[...paid].map(([o, v]) => `${game.players[o].name} +${formatRyo(v)}`).join('・')}</b>
            </div>
          )}
          {upChosen.length > 0 && (
            <div className="hint up-hint">
              🏗️ 建て増しすると 収益が {upChosen.map((pr) => `${1 + UP_INCOME * levelOf(game, pr.id)}倍→${1 + UP_INCOME * (levelOf(game, pr.id) + 1)}倍`).join('・')}
            </div>
          )}
          {completes && <div className="hint good">🎉 これで「ひとりじめ」！ 収益が2倍になるよ</div>}
          {monoInConfirm && (
            <button type="button" className="mono-offer small" onClick={() => pay(free.map((pr) => pr.id), upChosen.map((pr) => pr.id), [])}>
              <span className="mono-offer-main">👑 ぜんぶ買って ひとりじめ する</span>
              <span className="mono-offer-sub">
                のこり{free.length}件・合計 {formatRyo(allCost + upTotal)}（はらったあと {formatRyo(p.money - allCost - upTotal)}）
              </span>
            </button>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}

// ---------------------------------------------------------------- みせ
export function ShopSheet({ game, items, dispatch }: { game: GameState; items: CardId[]; dispatch: Dispatch }) {
  const p = game.players[game.turn];
  const full = p.cards.length >= HAND_MAX;
  // 値段のボタンを押したら、まず確認を出す
  const [asking, setAsking] = useState<CardId | null>(null);
  return (
    <>
    <Sheet
      title="🏪 カード屋さん"
      footer={
        <>
          <div className="foot-money">
            所持金 <Money value={p.money} /> ・ 手札 {p.cards.length}/{HAND_MAX}
          </div>
          <Btn variant="primary" onClick={() => dispatch({ t: 'DONE' })}>
            おわる
          </Btn>
        </>
      }
    >
      <div className="hint">いらっしゃい！ ほしいカードはあるかな？</div>
      {items.map((id) => {
        const c = CARDS[id];
        return (
          <div className="card-row" key={id}>
            <span className="card-icon">{c.icon}</span>
            <div className="card-main">
              <div className="card-name">{c.name}</div>
              <div className="card-desc">{c.desc}</div>
            </div>
            <Btn variant="primary" disabled={full || p.money < c.price} onClick={() => setAsking(id)}>
              {formatRyo(c.price)}
            </Btn>
          </div>
        );
      })}
    </Sheet>
    {asking && (
      <ConfirmDialog
        icon={CARDS[asking].icon}
        title={<>「{CARDS[asking].name}」を 買いますか？</>}
        okLabel="買う！"
        onCancel={() => setAsking(null)}
        onOk={() => {
          const id = asking;
          setAsking(null);
          if (dispatch({ t: 'BUY_CARD', card: id })) sfx.buy();
        }}
      >
        <p className="confirm-desc">{CARDS[asking].desc}</p>
        <div className="confirm-rows">
          <div>
            値段 <b>{formatRyo(CARDS[asking].price)}</b>
          </div>
          <div>
            買ったあとの 所持金 <b>{formatRyo(p.money - CARDS[asking].price)}</b>
          </div>
        </div>
      </ConfirmDialog>
    )}
    </>
  );
}

// ---------------------------------------------------------------- 物件を売る
export function SellSheet({ game, dispatch }: { game: GameState; dispatch: Dispatch }) {
  const p = game.players[game.turn];
  const props = ownedProps(game, p.id).sort((a, b) => a.price - b.price);
  return (
    <Sheet
      title="😣 物件を売ってお金をつくる"
      footer={
        <div className="foot-money">
          所持金 <Money value={p.money} />（0両以上になるまで売ってね）
        </div>
      }
    >
      {props.map((pr) => (
        <PropRow
          key={pr.id}
          pr={pr}
          game={game}
          right={
            <Btn variant="danger" onClick={() => dispatch({ t: 'SELL', prop: pr.id })}>
              {formatRyo(sellPrice(game, pr))}で売る
            </Btn>
          }
        />
      ))}
    </Sheet>
  );
}

// ---------------------------------------------------------------- 手札
export function CardSheet({ game, dispatch, onClose }: { game: GameState; dispatch: Dispatch; onClose: () => void }) {
  const p = game.players[game.turn];
  const [pending, setPending] = useState<{ index: number; kind: 'num' | 'target' | 'station' | 'shop' } | null>(null);
  const use = (index: number, extra: { num?: number; target?: number; station?: string } = {}) => {
    if (dispatch({ t: 'USE_CARD', index, ...extra })) {
      sfx.card();
      onClose();
    }
  };

  if (pending?.kind === 'num') {
    return (
      <Sheet title="🎯 何マス進む？" onClose={() => setPending(null)}>
        {p.sleep > 0 && <div className="sleep-note">💤 ねむっているので、1〜3マスまで</div>}
        <div className="num-grid">
          {Array.from({ length: pittariMax(p) }, (_, k) => k + 1).map((n) => (
            <Btn key={n} variant="primary" big onClick={() => use(pending.index, { num: n })}>
              {n}
            </Btn>
          ))}
        </div>
      </Sheet>
    );
  }
  if (pending?.kind === 'station') {
    const list = kippuStations(game, p);
    const row = (r: (typeof list)[number]) => (
      <button type="button" key={r.station} className="target-row" onClick={() => use(pending.index, { station: r.station })}>
        <span className="region-dot" style={{ background: REGIONS[NODE[r.station].region].color }} />
        <span>
          {stationName(r.station)}
          {r.station === game.economy?.hot && ' 🔥'}
          <span className="target-sub">
            {REGIONS[NODE[r.station].region].name}・🏮会場まで {venueDist(game, r.station)}マス
          </span>
        </span>
        <span className="target-cards">
          {r.mine > 0 ? `あと${r.left.length}件` : `${r.left.length}件`}・{formatRyo(r.cost)}
          <span className="target-sub">買ったあと {formatRyo(p.money - r.cost)}</span>
        </span>
      </button>
    );
    const mine = list.filter((r) => r.mine > 0);
    const fresh = list.filter((r) => r.mine === 0);
    return (
      <Sheet title="🎫 どの駅へ行く？" onClose={() => setPending(null)}>
        <div className="hint">着いたら その場で「ひとりじめ」できる駅だよ（残りを ぜんぶ買えるお金がある駅だけ）。ひとりじめで 収益2倍！ おまつり会場は えらべない。</div>
        {mine.length > 0 && <div className="pick-head">👑 あと少しで ひとりじめ</div>}
        {mine.map(row)}
        {fresh.length > 0 && <div className="pick-head">🏠 まだ だれも持っていない駅（ぜんぶ買う値段の 安い順）</div>}
        {fresh.map(row)}
      </Sheet>
    );
  }
  if (pending?.kind === 'shop') {
    return (
      <Sheet title="🛍️ どの みせマスへ行く？" onClose={() => setPending(null)}>
        <div className="hint">えらんだ みせマスへ 一気に行って、カードを買えるよ（近い順）。</div>
        {shopSquares(p).map((id) => (
          <button type="button" key={id} className="target-row" onClick={() => use(pending.index, { station: id })}>
            <span className="region-dot" style={{ background: REGIONS[NODE[id].region].color }} />
            <span>
              {stationName(nearestStation(id))}の近く
              <span className="target-sub">{REGIONS[NODE[id].region].name}</span>
            </span>
            <span className="target-cards">
              ここから {dist(p.pos, id)}マス
              <span className="target-sub">🏮まで {venueDist(game, id)}マス</span>
            </span>
          </button>
        ))}
      </Sheet>
    );
  }
  if (pending?.kind === 'target') {
    return (
      <Sheet title="🔄 だれと手札を入れかえる？" onClose={() => setPending(null)}>
        {game.players
          .filter((q) => q.id !== p.id)
          .map((q) => (
            <button type="button" key={q.id} className="target-row" onClick={() => use(pending.index, { target: q.id })}>
              <CharFace id={q.charId} size={36} />
              <span>{q.name}</span>
              <span className="target-cards">手札 {q.cards.length}枚</span>
            </button>
          ))}
      </Sheet>
    );
  }

  return (
    <Sheet title={`🃏 ${p.name}の手札（${p.cards.length}/${HAND_MAX}）`} onClose={onClose}>
      {p.sleep > 0 && (
        <div className="sleep-note">
          💤 ねむり中（あと{p.sleep}回）：1〜3マスしか進めない。靴のカードも使えないよ。
        </div>
      )}
      {p.cards.length === 0 && <div className="empty">カードを持っていません。ふだマスやカード屋さんで手に入るよ。</div>}
      {p.cards.map((id, i) => {
        const c = CARDS[id];
        const blocked = cardBlocked(game, p, id);
        const disabled = blocked !== null;
        const note = blocked ?? (id === 'pittari' && p.sleep > 0 ? 'ねむり中は 1〜3マスまで' : null);
        return (
          <div className="card-row" key={`${id}-${i}`}>
            <span className="card-icon">{c.icon}</span>
            <div className="card-main">
              <div className="card-name">{c.name}</div>
              <div className="card-desc">{note ?? c.desc}</div>
            </div>
            <Btn
              variant="primary"
              disabled={disabled}
              onClick={() => {
                if (c.needsNum) setPending({ index: i, kind: 'num' });
                else if (c.needsTarget) setPending({ index: i, kind: 'target' });
                else if (c.needsStation) setPending({ index: i, kind: 'station' });
                else if (c.needsShop) setPending({ index: i, kind: 'shop' });
                else use(i);
              }}
            >
              使う
            </Btn>
          </div>
        );
      })}
    </Sheet>
  );
}

// ---------------------------------------------------------------- マスの説明（盤面のマスを押したとき）
/**
 * マスの説明。onGo があるときは「光るマス」を押したときで、そこへ行くか えらべる。
 */
export function SquareSheet({ game, node, onClose, onGo }: { game: GameState; node: string; onClose: () => void; onGo?: () => void }) {
  const n = NODE[node];
  const p = game.players[game.turn];
  const d = dist(p.pos, node);
  const yf = yearFactor(game.year);
  const range = (r: readonly [number, number]) => `${formatRyo(round100(r[0] * 100 * yf))}〜${formatRyo(round100(r[1] * 100 * yf))}`;
  const here = game.players.filter((q) => q.pos === node);
  const st = n.kind === 'station' ? null : SQUARE_STYLE[n.kind];

  let body: ReactNode;
  if (n.kind === 'station') {
    const props = PROPS_BY_STATION[node];
    const owners = props.map((pr) => game.owner[pr.id]);
    const monoOwner = owners.every((o) => o !== undefined && o === owners[0]) ? owners[0] : undefined;
    const free = owners.filter((o) => o === undefined).length;
    // ひとりじめできそうな人（自分だけが物件を持っていて、売り物が残っている）
    const reachBy = game.players.map((q) => ({ q, r: reachStations(game, q.id).find((x) => x.station === node) })).find((x) => x.r);
    body = (
      <>
        {isVenue(game, node) && (
          <div className="hint good">
            {game.destination2 ? '🎆 大まつりの 会場！（2か所の どちらでも OK）' : '🏮 いまの おまつり会場！'} ぴったり止まって 一番に着くと 賞金 <b>{formatRyo(arrivalBonus(game))}</b>
          </div>
        )}
        {reachBy && (
          <div className="hint good">
            👑 {reachBy.q.name}さんが あと<b>{reachBy.r!.left.length}件</b>で ひとりじめ！
          </div>
        )}
        <p className="sq-desc">止まると、この町の物件を買えるよ。物件は毎年12月の決算で 収益を生むんだ。</p>
        {(() => {
          const region = n.region;
          const has = p.stamps?.includes(node);
          const cnt = stampCount(p, region);
          const all = STATIONS_IN[region].length;
          return (
            <div className="hint stamp-hint">
              📮 {p.name}さんの スタンプ：<b>{has ? '✓ 押した' : 'まだ'}</b>（{REGIONS[region].name} {cnt}/{all}駅
              {cnt < all && `・ぜんぶで ごほうび ${formatRyo(stampReward(game, region))}`}）
            </div>
          );
        })()}
        <StationNews game={game} station={node} />
        <div className={`hint ${monoOwner !== undefined ? 'good' : ''}`}>
          {monoOwner !== undefined
            ? `🎉 ${game.players[monoOwner].name}さんの ひとりじめ（決算の収益が2倍）`
            : `売り物 ${free}件 ・ 全部買うと「ひとりじめ」で収益2倍！`}
        </div>
        {props.map((pr) => {
          const o = game.owner[pr.id];
          const right =
            o !== undefined ? (
              <span className="owner" style={{ borderColor: CHARACTERS[game.players[o].charId].color }}>
                <CharFace id={game.players[o].charId} size={26} />
                <SeatMarkIcon seat={o} color={CHARACTERS[game.players[o].charId].color} size={10} />
                {game.players[o].name}
              </span>
            ) : (
              <span className="tag">売り物</span>
            );
          return <PropRow key={pr.id} pr={pr} right={right} game={game} />;
        })}
      </>
    );
  } else if (n.kind === 'plus') {
    body = (
      <>
        <p className="sq-desc">止まると お金がもらえるよ。</p>
        <div className="hint good">いまは {range(PLUS_RANGE)}（年がたつほど 多くなる）</div>
      </>
    );
  } else if (n.kind === 'minus') {
    body = (
      <>
        <p className="sq-desc">止まると お金をはらうことに…。</p>
        <div className="hint">いまは {range(MINUS_RANGE)}（年がたつほど 多くなる）</div>
        <p className="sq-note">
          {CARDS.omamori.icon} 「{CARDS.omamori.name}」を持っていれば 1回ふせげるよ。お金がマイナスになったら、物件を売ってうめるんだ。
        </p>
      </>
    );
  } else if (n.kind === 'card') {
    body = (
      <p className="sq-desc">
        止まると カードが1枚もらえるよ。手札は{HAND_MAX}枚まで持てる。カードは、サイコロをふる前に「🃏 カード」から使えるよ。
      </p>
    );
  } else if (n.kind === 'shop') {
    body = <p className="sq-desc">止まると カード屋さんで カードを買えるよ。毎回5種類が ならぶんだ。</p>;
  } else if (n.kind === 'ferry') {
    const to = FERRY[node];
    const [dHere, dThere] = [venueDist(game, node), venueDist(game, to)];
    body = (
      <>
        <p className="sq-desc">
          ぴったり止まると、フェリーで <b>{ferryPlace(to)}</b>の乗り場まで 一気に行けるよ。乗るかどうかは えらべる。通りすぎるだけでは 乗れないよ。
        </p>
        <div className={`hint ${dThere < dHere ? 'good' : ''}`}>
          🏮 おまつり会場まで：ここから {dHere}マス ／ フェリーの行き先から {dThere}マス
        </div>
      </>
    );
  } else {
    const total = FORTUNES.reduce((a, f) => a + f.w, 0);
    body = (
      <>
        <p className="sq-desc">止まると おみくじを引くよ。</p>
        <div className="fortunes">
          {FORTUNES.map((f) => (
            <div key={f.name} className="fortune-row">
              <b>{f.name}</b>
              <span>{f.help}</span>
              <span className="pct">{Math.round((f.w / total) * 100)}%</span>
            </div>
          ))}
        </div>
        <p className="sq-note">☁️ 吉・中吉・大吉が出ると、くもすけを おはらいできるよ。</p>
      </>
    );
  }

  return (
    <Sheet
      title={
        <span className="ps-title">
          {st ? (
            <span className="sq-dot" style={{ background: st.fill }}>
              {st.label}
            </span>
          ) : (
            <span className="sq-dot station">駅</span>
          )}
          {n.kind === 'station' ? n.name : st!.name}
          {n.kind === 'station' && <span className="tag">{REGIONS[n.region].name}</span>}
        </span>
      }
      onClose={onClose}
      footer={
        onGo && (
          <>
            <Btn onClick={onClose}>やめる</Btn>
            <Btn variant="primary" onClick={onGo}>
              🚩 ここへ行く！
            </Btn>
          </>
        )
      }
    >
      {onGo && <div className="hint good go-hint">✨ このマスに 止まれるよ。ここまで 一気に進む？</div>}
      {body}
      <div className="sq-where">
        {d === 0 ? `${p.name}さんが いまいるマス` : `${p.name}さんの いる場所から ${d}マス`}
        {here.length > 0 && (
          <span className="sq-here">
            ここにいる人：
            {here.map((q) => (
              <CharFace key={q.id} id={q.charId} size={24} />
            ))}
          </span>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- フェリーに乗るか
export function FerrySheet({ game, to, dispatch }: { game: GameState; to: string; dispatch: Dispatch }) {
  const p = game.players[game.turn];
  const here = venueDist(game, p.pos);
  const there = venueDist(game, to);
  const goal = nearestVenue(game, to);
  const st = SQUARE_STYLE.ferry;
  return (
    <Sheet
      title={
        <span className="ps-title">
          <span className="sq-dot" style={{ background: st.fill }}>
            {st.label}
          </span>
          フェリー乗り場
        </span>
      }
      footer={
        <>
          <Btn onClick={() => dispatch({ t: 'DONE' })}>乗らない</Btn>
          <Btn variant="primary" onClick={() => dispatch({ t: 'RIDE' })}>
            ⛴ 乗る！
          </Btn>
        </>
      }
    >
      <p className="sq-desc">
        フェリーに乗ると <b>{ferryPlace(to)}</b>の乗り場まで 一気に行けるよ。地図の 青い点線が 航路だよ。
      </p>
      <div className={`hint ${there < here ? 'good' : ''}`}>
        🏮 {stationName(goal)}まで：いま あと{here}マス → 乗ると あと{there}マス
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- プレイヤーの情報
export function PlayerSheet({ game, player, onClose }: { game: GameState; player: number; onClose: () => void }) {
  const q = game.players[player];
  const props = ownedProps(game, player);
  const stations = [...new Set(props.map((p) => p.station))];
  const { income: inc, monopolies } = yearlyIncome(game, player);
  return (
    <Sheet
      title={
        <span className="ps-title">
          <CharFace id={q.charId} size={34} />
          <SeatMarkIcon seat={q.id} color={CHARACTERS[q.charId].color} size={14} />
          {q.name}
          {q.isCpu && <span className="tag">CPU</span>}
        </span>
      }
      onClose={onClose}
    >
      {q.isCpu && (
        <div className="hint persona-hint">
          <b>性格：{PERSONA[q.charId].label}</b> … {PERSONA[q.charId].desc}
        </div>
      )}
      <div className="stats">
        <div>
          所持金<b>{formatRyo(q.money)}</b>
        </div>
        <div>
          総資産<b>{formatRyo(assets(game, player))}</b>
        </div>
        <div>
          決算の見込み<b>{formatRyo(inc)}</b>
        </div>
        <div>
          一番のり<b>{q.arrivals}回</b>
        </div>
      </div>
      <StampCard q={q} />
      <div className="ps-cards">
        手札：{q.cards.length === 0 ? 'なし' : q.cards.map((c, i) => <span key={i} title={CARDS[c].name}>{CARDS[c].icon}</span>)}
      </div>
      <div className="ps-sub">
        物件 {props.length}件{monopolies > 0 && `（ひとりじめ ${monopolies}駅）`}
      </div>
      {stations.length === 0 && <div className="empty">まだ物件を持っていません。</div>}
      {stations.map((st) => (
        <div key={st} className="ps-station">
          <div className="ps-st-name">
            {stationName(st)} {isMonopoly(game, st, player) && <span className="tag good">ひとりじめ</span>}
          </div>
          {props
            .filter((p) => p.station === st)
            .map((p) => (
              <div key={p.id} className="ps-prop">
                <span>
                  {p.name}
                  <LevelTag lv={levelOf(game, p.id)} />
                </span>
                <span>{formatRyo(propValue(game, p))}</span>
              </div>
            ))}
        </div>
      ))}
    </Sheet>
  );
}
