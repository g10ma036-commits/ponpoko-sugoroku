import { CHARACTERS } from '../../data/characters';
import { dist } from '../../engine/graph';
import { nearestVenue, stationName } from '../../engine/game';
import type { GameState } from '../../engine/types';
import { SeatMarkIcon } from '../board/marks';
import { AnimatedMoney, CharFace } from '../common';
import { MissionCard, currentMission } from './Sheets';

export function TopBar({ game, onPlayer, onDest }: { game: GameState; onPlayer: (id: number) => void; onDest: () => void }) {
  const p = game.players[game.turn];
  const monthsLeft = (game.years - game.year) * 12 + (12 - game.month) + 1;
  // 大まつりのときは 近いほうの会場を出す
  const target = nearestVenue(game, p.pos);
  const d = dist(p.pos, target);
  const big = !!game.destination2;
  const m = currentMission(game);
  return (
    <div className="topbar">
      <div className="topbar-row">
        <div className="date">
          <b>{game.year}</b>年目 <b>{game.month}</b>月<span className="left">のこり{monthsLeft}か月</span>
        </div>
        <button type="button" className={`dest ${big ? 'big' : ''}`} onClick={onDest} aria-label="おまつり会場の説明">
          <span className="dest-icon">{big ? '🎆' : '🏮'}</span>
          {big && <span className="dest-two">2か所</span>}
          <span className="dest-name">{stationName(target)}</span>
          <span className="dest-d">あと{d}マス</span>
        </button>
      </div>
      <div className="chips">
        {game.players.map((q) => (
          <button
            type="button"
            key={q.id}
            data-player={q.id}
            className={`chip ${q.id === game.turn ? 'cur' : ''}`}
            style={{ ['--pc' as string]: CHARACTERS[q.charId].color }}
            onClick={() => onPlayer(q.id)}
          >
            <CharFace id={q.charId} size={30} expr={game.kumo === q.id ? 'sad' : 'normal'} />
            <span className="chip-text">
              <span className="chip-name">
                <SeatMarkIcon seat={q.id} color={CHARACTERS[q.charId].color} size={10} />
                {q.name}
                {game.kumo === q.id && <span title="くもすけ">☁️</span>}
                {q.sleep > 0 && <span title="ねむり">💤</span>}
              </span>
              <AnimatedMoney value={q.money} className="chip-money" />
            </span>
          </button>
        ))}
      </div>
      {/* 横向きの画面だけ：右の列の あいたところに 今年のお題 */}
      {m && (
        <div className="topbar-extra">
          <MissionCard game={game} m={m} />
        </div>
      )}
    </div>
  );
}
