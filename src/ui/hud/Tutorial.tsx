// はじめての人向けの案内。人間の番に、そのとき役に立つ説明を ホー博士が ふきだしで1つずつ出す。
// 一度「わかった」を押した案内は もう出ない（せってい画面で もう一度見られる）。
import { CharSvg } from '../../characters/Characters';
import { reachStations, takeable, upgradable } from '../../engine/game';
import type { GameState } from '../../engine/types';

export const TIPS: Record<string, string> = {
  roll: 'まずは「🎲 サイコロをふる」を押してみよう！ 上の 🏮 が おまつり会場。ぴったりの目で 止まって 一番に着くと 賞金が もらえるよ。',
  exact: '会場に ぴったり止まれるよ！ 光っている 🏮会場を押してね。会場は 通りすぎるだけでは 着かないから、道に 気をつけて。',
  monoReach: '自分の色で光っている駅は、あと少しで「ひとりじめ」できる駅！ 残りを買うと 収益2倍。「🎫 ひとりじめ切符」があれば 一気に行けるよ。',
  hot: '🔥 が燃えている駅が 今年の「激アツ駅」！ 12月の決算で 物件の収益が 2倍になるよ。止まったら 買うチャンス！',
  fork: '分かれ道だ！ 矢印で 道をえらぶか、光っているマスを押すと そこまで 一気に行けるよ。矢印の 🏮の数字は おまつり会場までの マス数だよ。',
  reach: '光っているマスが 止まれるマスだよ。押すと 説明が出て、「ここへ行く！」で そこまで 一気に進めるんだ。',
  buy: '駅に止まると 物件が買えるよ。ほしい物件を えらんで、最後に まとめて買うんだ。物件は 12月の決算で お金を生むよ。同じ駅の物件を ぜんぶ買うと「ひとりじめ」で 収益2倍！',
  shop: 'カード屋さんだ。お金に よゆうがあれば、役に立つカードを 買っておこう。',
  kumo: 'くもすけに くっつかれた！ おみくじマスで 吉以上を引くか、「てるてる坊主」で 追いはらえるよ。だれかと すれちがうと うつることも。',
  cards: '「🃏 カード」から カードが使えるよ。サイコロの前に使うんだ。かけあし靴なら サイコロが 2こになる！',
  news: '📰 景気ニュースは 右上の 📰 ボタンで いつでも 見なおせるよ。好景気の地方の物件は ねらい目だ！',
  map: 'マスや駅を押すと 説明が見られるよ。右上の 🗺️ で 全体マップ。上の みんなの顔を押すと 持ち物も わかるよ。',
  mission: '📜 毎年1月に「今年のお題」が出るよ！ 12月までに できたら ごほうびが もらえる。お題と みんなの進みぐあいは 右上の 🏆 で 見られるよ。',
  rank: '右上の 🏆 で いまの順位と、1位まで あと いくらかが 見られるよ。',
  route: '地図の 白い矢印は、おまつり会場への 近道だよ。いらなければ メニューの「近道の矢印」で OFF にできるよ。',
  upgrade: '自分の物件がある駅に止まると「🏗️ 建て増し」ができるよ！ 値段の半分で、収益が 1.5倍 → 2倍 に。1回止まるごとに 1件1回までだよ。',
  bigFest: '🎆 大まつりの あいだは、おまつり会場が 2か所！ どちらに ぴったり止まっても 賞金が もらえるよ。近いほうを ねらおう。',
  stamp: '📮 駅に止まると スタンプが たまるよ！ 地図の駅の ✓ が 押した しるし。1つの地方の駅を ぜんぶ集めると ごほうび！ みんなの顔を押すと 集まりぐあいが 見られるよ。',
  takeover: 'ほかの人の物件も 値段の3倍で「🏴 乗っ取り」できるよ！ お金は 持ち主に はらうんだ。ひとりじめを 完成させたいときの 切り札だね。だれかが ひとりじめ中の駅は 守られていて 乗っ取れないよ。',
};

/** いま出す案内（なければ null） */
export function currentTip(game: GameState, humanTurn: boolean, ends: number, seen: string[], canArrive = false, routeHint = false): string | null {
  if (!humanTurn) return null;
  const p = game.players[game.turn];
  const ph = game.phase;
  const ok = (id: string) => !seen.includes(id);
  const later = game.year > 1 || game.month >= 2;
  if (ph.t === 'action' && game.kumo === p.id && ok('kumo')) return 'kumo';
  if (ph.t === 'moving' && !ph.goal && canArrive && ok('exact')) return 'exact';
  if (ph.t === 'moving' && !ph.goal && ph.options && ok('fork')) return 'fork';
  if (ph.t === 'moving' && !ph.goal && !ph.options && ends > 1 && ok('reach')) return 'reach';
  if (ph.t === 'buy' && ok('buy')) return 'buy';
  if (ph.t === 'buy' && ok('upgrade') && upgradable(game, ph.station).length > 0) return 'upgrade';
  if (ph.t === 'buy' && ok('takeover') && takeable(game, ph.station).length > 0) return 'takeover';
  if (ph.t === 'shop' && ok('shop')) return 'shop';
  if (ph.t === 'action') {
    if (ok('roll')) return 'roll';
    if (game.destination2 && ok('bigFest')) return 'bigFest';
    if (routeHint && ok('route')) return 'route';
    if (game.mission?.year === game.year && ok('mission')) return 'mission';
    if ((p.stamps?.length ?? 0) > 0 && ok('stamp')) return 'stamp';
    if (later && p.cards.length > 0 && ok('cards')) return 'cards';
    if (later && ok('news')) return 'news';
    if (later && ok('rank')) return 'rank';
    if (game.economy?.hot && ok('hot')) return 'hot';
    if (ok('monoReach') && reachStations(game, p.id).length > 0) return 'monoReach';
    if ((game.year > 1 || game.month >= 3) && ok('map')) return 'map';
  }
  return null;
}

export function TutorialBubble({ tip, onOk, onStop }: { tip: string; onOk: () => void; onStop: () => void }) {
  return (
    <div className="tutorial" key={tip}>
      <CharSvg id="hoo" expr="happy" size={54} className="bob" />
      <div className="tutorial-body">
        <div className="tutorial-text">{TIPS[tip]}</div>
        <div className="tutorial-btns">
          <button type="button" className="tutorial-stop" onClick={onStop}>
            案内をもう出さない
          </button>
          <button type="button" className="tutorial-ok" onClick={onOk}>
            わかった！
          </button>
        </div>
      </div>
    </div>
  );
}
