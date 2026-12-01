// 色だけに たよらない目印：席順ごとの形（1P ● ・2P ▲ ・3P ■ ・4P ◆）。
// 色が見分けにくい人でも、地図の家や旗が だれのものか わかるように、色といっしょに 形も出す。

/** 席順ごとの形の名前（説明用） */
export const SEAT_MARKS = ['●', '▲', '■', '◆'];

interface MarkProps {
  seat: number;
  /** だいたいの半径 */
  r?: number;
  x?: number;
  y?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

/** SVG の中に置く目印 */
export function SeatMark({ seat, r = 4, x = 0, y = 0, fill = '#fff', stroke, strokeWidth }: MarkProps) {
  const k = ((seat % 4) + 4) % 4;
  const common = { fill, stroke, strokeWidth, strokeLinejoin: 'round' as const };
  if (k === 0) return <circle cx={x} cy={y} r={r} {...common} />;
  if (k === 1) return <path d={`M${x},${y - r * 1.2} L${x + r * 1.15},${y + r * 0.85} L${x - r * 1.15},${y + r * 0.85} Z`} {...common} />;
  if (k === 2) return <rect x={x - r * 0.88} y={y - r * 0.88} width={r * 1.76} height={r * 1.76} {...common} />;
  return <path d={`M${x},${y - r * 1.25} L${x + r * 1.1},${y} L${x},${y + r * 1.25} L${x - r * 1.1},${y} Z`} {...common} />;
}

/** 文字の横に置く 小さな目印（その人の色で） */
export function SeatMarkIcon({ seat, color, size = 12 }: { seat: number; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-7 -7 14 14" className="seat-mark" aria-label={`${seat + 1}Pの目印 ${SEAT_MARKS[seat % 4]}`}>
      <SeatMark seat={seat} r={4.6} fill={color} stroke="#4a3426" strokeWidth={1.4} />
    </svg>
  );
}
