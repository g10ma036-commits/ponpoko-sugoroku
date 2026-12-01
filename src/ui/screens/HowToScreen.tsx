import { CharSvg } from '../../characters/Characters';
import { CARDS, CARD_IDS } from '../../data/cards';
import { CHARACTERS, PERSONA, PLAYABLE } from '../../data/characters';
import { BADGES } from '../../store/badges';
import { useApp } from '../../store/gameStore';
import { SQUARE_STYLE } from '../board/Squares';
import { CharFace } from '../common';

const SQUARE_HELP: Record<string, string> = {
  plus: 'お金がもらえる',
  minus: 'お金をはらう',
  card: 'カードが1枚もらえる',
  shop: 'カードを買える',
  omikuji: 'おみくじを引く。吉以上なら くもすけも はらえる',
  ferry: 'ぴったり止まると、フェリーで遠くの乗り場まで 一気に行ける（乗るかは えらべる）',
};

export function HowToScreen() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <div className="page howto">
      <header className="page-head">
        <button type="button" className="back" onClick={() => setScreen('title')}>
          ‹ もどる
        </button>
        <h2>あそびかた</h2>
      </header>

      <section className="panel intro">
        <CharSvg id="hoo" expr="happy" size={80} />
        <p>
          ホー博士だよ。サイコロをふって列島をめぐり、
          <b>決められた年数のあとに 総資産（お金＋物件）がいちばん多い人</b>が優勝だ！
        </p>
      </section>

      <section className="panel">
        <h3>🏮 おまつり会場をめざそう</h3>
        <p>
          地図の上の赤い旗が「おまつり会場」。<b>一番に着いた人に賞金</b>が出るよ。ただし <b>ぴったりの目で 止まらないと 着かない</b>。通りすぎるだけでは だめなんだ。近くまで来たら「ぴったり札」が 役に立つよ。着いたら次の会場が決まるよ。
        </p>
        <p>
          毎年5月は<b>🎆 大まつり</b>！ 会場が<b>もう1か所</b>ふえて、<b>どちらに着いても 賞金</b>が もらえるよ。ふえる会場は、会場から いちばん遠くにいる人の 近くの駅。だれかが着くまで つづくよ。
        </p>
      </section>

      <section className="panel">
        <h3>👆 そうさのコツ</h3>
        <p>
          サイコロをふると、<b>止まれるマスが光る</b>よ。光ったマスを押すと<b>そのマスの説明</b>が出て、「ここへ行く！」を押すと 分かれ道でも止まらずに<b>そこまで一気に進む</b>んだ。矢印で1マスずつ道をえらんでもいいよ。
        </p>
        <p>
          地図の<b>マスや駅を押すと、どんなマスか説明</b>が出るよ。コマを押すと、その人の持ち物が見られる。
        </p>
        <p>
          自分の番には、<b>おまつり会場までの近道に 白い矢印</b>が出るよ。光ったマスのうち 会場に いちばん近いところには「🏮ちかい」の札。自分で道を考えたいときは、メニューか せってい画面の「近道の矢印」で OFF にできるよ。
        </p>
        <p>
          盤面の右上の <b>🏆 ボタン</b>で、<b>いまの順位</b>と <b>1位まで あと いくらか</b>が いつでも見られるよ。
        </p>
        <p>
          物件や カードを まちがえて 買ったら、<b>「↩ もどす」</b>で とりけして えらびなおせるよ（人だけ・つぎの人が サイコロを ふる前まで・月が かわる前まで）。「買わない」を まちがえて 押したときも もどせるよ。
        </p>
        <p>
          地図の家や旗には、色といっしょに <b>●▲■◆ の目印</b>（1P ● ・2P ▲ ・3P ■ ・4P ◆）が つくよ。色が 見分けにくくても、だれのものか わかるんだ。上の みんなの名前の横にも 同じ目印が あるよ。
        </p>
        <p>
          せってい画面で <b>文字の大きさ</b>を 変えられるよ。タブレットや スマホを<b>横向き</b>にすると、地図が 左に大きく、情報が 右に ならぶよ。
        </p>
      </section>

      <section className="panel">
        <h3>📮 駅のスタンプラリー</h3>
        <p>
          駅に<b>止まる</b>と、その駅の<b>スタンプ</b>が たまるよ（通りすぎるだけでは たまらない）。1つの地方の駅の スタンプを<b>ぜんぶ集めると ごほうび</b>！ 駅の多い地方ほど ごほうびも 大きいよ。
          スタンプを押した駅には 地図で ✓ の しるしが つくよ。集まりぐあいは、上の みんなの顔を押すと 見られるよ。
        </p>
      </section>

      <section className="panel">
        <h3>🏠 物件を買おう</h3>
        <p>
          駅に止まると、その町の物件を買えるよ。物件は毎年12月の<b>決算</b>で収益を生むんだ。
          ひとつの駅の物件を全部買うと<b>「ひとりじめ」で収益が2倍</b>！ 駅の下の点の色で、だれが持っているかわかるよ。
          ひとりじめした駅は、金色のふちと 持ち主の色の旗で 目立つよ。
          自分だけが物件を持っている駅は、自分の色で光って「👑あと○件」と出るよ。「🎫 ひとりじめ切符」を使うと、その場で ひとりじめできる駅（ほかの人が持っていなくて、残りを ぜんぶ買えるお金がある駅）へ 一気に行けるんだ。
        </p>
      </section>

      <section className="panel">
        <h3>🏗️ 建て増し</h3>
        <p>
          自分の物件がある駅に止まると、その物件を<b>「建て増し」</b>できるよ。値段は<b>物件の値段の半分</b>で、<b>収益が 1.5倍 → 2倍</b>になる（2回まで）。
          1回止まるごとに 1件1回までだよ。建て増しに使ったお金も 物件の価値として 総資産に入るから、お金が あまってきたら どんどん建て増ししよう。地図の小さな家も 背が高くなるよ。
        </p>
      </section>

      <section className="panel">
        <h3>🏴 乗っ取り</h3>
        <p>
          ほかの人の物件も、<b>値段の3倍</b>（建て増ししてあれば そのぶんも ふくめて3倍）を はらえば<b>「乗っ取り」</b>できるよ。はらったお金は <b>もとの持ち主</b>に入るよ。
          高いけれど、あと少しで ひとりじめ できる駅なら 切り札になるね。だれかが <b>ひとりじめ中の駅は 守られていて</b> 乗っ取れないよ。
        </p>
      </section>

      <section className="panel">
        <h3>📜 今年のお題</h3>
        <p>
          毎年1月に<b>「今年のお題」</b>が発表されるよ（例：「九州の物件を 1件 買う」「ふくマスに 4回 止まる」）。
          12月までに できた人は<b>ごほうび</b>が もらえる。何人でも もらえるから、みんなで ねらおう！ お題と みんなの進みぐあいは 🏆 や 📰 で 見られるよ。
        </p>
      </section>

      <section className="panel">
        <h3>📰 景気ニュース</h3>
        <p>
          毎年1月に、その年の景気が発表されるよ。<b>好景気の地方</b>の物件は収益が1.5倍、<b>不景気の種類</b>（食べもの・農業・工業・観光のどれか）は0.6倍。
          6月には<b>ニュース速報</b>で、テレビで紹介された駅が<b>🔥激アツ駅</b>になって、物件の収益が2倍になるんだ。地図では 炎が燃えているから すぐわかるよ。どれも12月の決算に効くよ。
          物件の年収益の横の 📈📉🔥 が景気の印。盤面の右上の 📰 ボタンで いつでも見なおせるよ。
        </p>
      </section>

      <section className="panel">
        <h3>マスのしゅるい</h3>
        <div className="sq-help">
          {Object.entries(SQUARE_STYLE).map(([k, st]) => (
            <div key={k} className="sq-help-row">
              <span className="sq-dot" style={{ background: st.fill }}>
                {st.label}
              </span>
              <b>{st.name}</b>
              <span>{SQUARE_HELP[k]}</span>
            </div>
          ))}
          <div className="sq-help-row">
            <span className="sq-dot station">駅</span>
            <b>駅</b>
            <span>物件を買える</span>
          </div>
        </div>
      </section>

      <section className="panel">
        <h3>🃏 カード</h3>
        <div className="card-help">
          {CARD_IDS.map((id) => (
            <div key={id} className="card-help-row">
              <span className="card-icon">{CARDS[id].icon}</span>
              <b>{CARDS[id].name}</b>
              <span>{CARDS[id].desc.replace('\n', '')}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel intro">
        <CharSvg id="kumo" expr="happy" size={80} />
        <p>
          ぼく、<b>くもすけ</b>！ だれかがおまつり会場に着くと、<b>いちばん遠くにいる人</b>にくっついて いたずらしちゃうよ。
          ほかの人と<b>すれちがうと乗りうつる</b>し、おみくじマスで吉以上を引かれたら にげちゃうんだ…。
        </p>
      </section>

      <section className="panel">
        <h3>📅 季節のイベント</h3>
        <ul className="season">
          <li>1月：お正月のお年玉・今年の景気ニュース・今年のお題</li>
          <li>2月：北海道の雪まつり（北海道の物件がもうかる）</li>
          <li>4月：お花見（観光の物件がもうかる）</li>
          <li>5月：大まつり（おまつり会場が 2か所に）</li>
          <li>6月：ニュース速報（激アツ駅の物件の収益が2倍）</li>
          <li>8月：夏祭り（おまつり会場の賞金が2倍）</li>
          <li>10月：収穫祭（農業の物件がもうかる）</li>
          <li>12月：決算（物件の収益が入る）</li>
        </ul>
      </section>

      <section className="panel">
        <h3>なかまたち（CPUの性格）</h3>
        <p className="note">CPUのときは、キャラごとに考え方のくせがあるよ。強さ（よわい〜つよい）とは別だよ。</p>
        <div className="persona-help">
          {PLAYABLE.map((id) => (
            <div key={id} className="persona-row">
              <CharFace id={id} size={40} expr="happy" />
              <div>
                <b>
                  {CHARACTERS[id].name}：{PERSONA[id].label}
                </b>
                <div className="note">{PERSONA[id].desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>📖 図鑑・記録・バッジ</h3>
        <p>
          行ったことのある駅、買ったことのある物件、ひとりじめした駅が図鑑にたまっていくよ。最高の総資産や優勝回数も残るんだ。
          「はじめての ひとりじめ」「つよいCPUに勝った」などの <b>🏅 バッジ</b>も 集められるよ（全部で{BADGES.length}こ）。まだ もっていないバッジも もらいかたが 書いてあるよ。タイトル画面の「📖 図鑑」から見てね。
        </p>
        <p>
          最後まで遊ぶと、<b>📒 対戦の記録帳</b>に 日にち・メンバー・順位が のこるよ（図鑑の「🏆 記録」）。結果画面の<b>「📤 結果を 画像で送る」</b>で、順位と グラフを 1枚の画像にして LINE などに 送れるよ。
        </p>
      </section>
    </div>
  );
}
