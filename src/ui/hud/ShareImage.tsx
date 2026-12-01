// 結果を 1枚の画像にして、LINE などに送る（送れない機種では 画像を保存）。
// 画像は その場で キャンバスに描く（サーバーには 何も送らない）。キャラの絵は 画面の SVG を そのまま使う。
import { useEffect, useRef, useState } from 'react';
import { CharSvg } from '../../characters/Characters';
import { CHARACTERS } from '../../data/characters';
import { formatRyo } from '../../engine/format';
import { assets } from '../../engine/game';
import type { GameState } from '../../engine/types';
import { Btn } from '../common';
import { SERIES } from './AssetChart';

const W = 1080;
const H = 1350;
const FONT = `'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', 'Hiragino Sans', 'Noto Sans JP', sans-serif`;
const INK = '#4a3426';
const FILE_NAME = 'ponpoko-kekka.png';

/** 画面の SVG を 画像にする（face なら 頭だけ） */
async function svgImage(svg: SVGSVGElement, face: boolean): Promise<HTMLImageElement> {
  const c = svg.cloneNode(true) as SVGSVGElement;
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (face) c.setAttribute('viewBox', '4 -6 112 104');
  // 大きめに描かせて、ぼやけないようにする
  c.setAttribute('width', '480');
  c.setAttribute('height', face ? '446' : '536');
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(c))}`;
  await img.decode();
  return img;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const shortRyo = (v: number) => {
  if (v === 0) return '0';
  const a = Math.abs(v);
  const t = a >= 10000 ? `${Math.round((a / 10000) * 10) / 10}万` : `${a}`;
  return v < 0 ? `-${t}` : t;
};

/** 結果の画像を描く。faces[id] は その人の 全身の絵の SVG */
async function drawResult(game: GameState, faces: Map<number, SVGSVGElement>): Promise<Blob> {
  const ranking = [...game.players].sort((a, b) => assets(game, b.id) - assets(game, a.id));
  const winner = ranking[0];
  const now = new Date();
  const date = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
  const texts = ['ぽんぽこ列島すごろく', '結果発表', date, `${game.years}年のゲーム`, `${winner.name}さんの優勝！`, '総資産の うつりかわり', '0123456789万両位CPUスタート年'];
  for (const p of game.players) texts.push(p.name, formatRyo(assets(game, p.id)));
  // 日本語フォントは 使う文字のぶんだけ 読みこまれるので、先に読みこんでおく
  try {
    await Promise.all([document.fonts.load(`900 40px 'Zen Maru Gothic'`, texts.join('')), document.fonts.load(`500 40px 'Zen Maru Gothic'`, texts.join(''))]);
  } catch {
    /* フォントが読めなくても ほかの字体で 描ける */
  }
  const full = new Map<number, HTMLImageElement>();
  const head = new Map<number, HTMLImageElement>();
  for (const [id, svg] of faces) {
    full.set(id, await svgImage(svg, false));
    head.set(id, await svgImage(svg, true));
  }

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const font = (w: 500 | 900, px: number) => (ctx.font = `${w} ${px}px ${FONT}`);
  const text = (s: string, x: number, y: number, w: 500 | 900, px: number, color = INK, align: CanvasTextAlign = 'left') => {
    font(w, px);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
  };

  // 背景と わく
  ctx.fillStyle = '#f4e4c4';
  ctx.fillRect(0, 0, W, H);
  roundRect(ctx, 24, 24, W - 48, H - 48, 44);
  ctx.fillStyle = '#fff6e5';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // 見出し
  ctx.save();
  roundRect(ctx, 24, 24, W - 48, 150, 44);
  ctx.clip();
  ctx.fillStyle = '#ff8a3d';
  ctx.fillRect(24, 24, W - 48, 150);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(24, 174);
  ctx.lineTo(W - 24, 174);
  ctx.stroke();
  text('ぽんぽこ列島すごろく', W / 2, 100, 900, 58, '#fff', 'center');
  text(`結果発表 ・ ${date} ・ ${game.years}年のゲーム`, W / 2, 150, 900, 30, '#fff4e0', 'center');

  // 優勝した人
  const wc = CHARACTERS[winner.charId].color;
  const wImg = full.get(winner.id);
  ctx.fillStyle = wc;
  ctx.globalAlpha = 0.18;
  ctx.beginPath();
  ctx.arc(250, 360, 150, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  if (wImg) ctx.drawImage(wImg, 120, 205, 260, 290);
  text('🏆 優勝', 430, 290, 900, 40, '#d9662a');
  font(900, 64);
  const wName = `${winner.name}さん`;
  text(wName, 430, 375, 900, ctx.measureText(wName).width > 560 ? 52 : 64);
  text(`総資産 ${formatRyo(assets(game, winner.id))}`, 430, 445, 900, 42);

  // 順位
  let y = 520;
  const rowH = 96;
  ranking.forEach((p, i) => {
    const c = CHARACTERS[p.charId].color;
    roundRect(ctx, 70, y, W - 140, rowH - 14, 24);
    ctx.fillStyle = i === 0 ? '#fff1c9' : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = c;
    ctx.stroke();
    text(i === 0 ? '🥇' : `${i + 1}位`, 130, y + 56, 900, i === 0 ? 44 : 36, INK, 'center');
    const h = head.get(p.id);
    if (h) ctx.drawImage(h, 178, y + 6, 74, 69);
    font(900, 38);
    text(p.name, 270, y + 56, 900, 38);
    if (p.isCpu) {
      const nw = ctx.measureText(p.name).width;
      roundRect(ctx, 282 + nw, y + 24, 74, 38, 12);
      ctx.fillStyle = '#ead9bd';
      ctx.fill();
      text('CPU', 319 + nw, y + 52, 900, 22, INK, 'center');
    }
    text(formatRyo(assets(game, p.id)), W - 100, y + 56, 900, 38, INK, 'right');
    y += rowH;
  });

  // 総資産の うつりかわり（線の色は 結果画面のグラフと同じ 席順の色）
  const hist = game.history ?? [];
  if (hist.length >= 2) {
    const top = y + 20;
    text('📈 総資産の うつりかわり', 70, top + 34, 900, 32);
    const cx0 = 170;
    const cx1 = W - 170;
    const cy0 = top + 70;
    const cy1 = H - 110;
    const all = hist.flat();
    const lo = Math.min(0, ...all);
    const hi = Math.max(...all, 1);
    const raw = (hi - lo) / 4;
    const mag = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw) ?? 10 * mag;
    const yMin = Math.floor(lo / step) * step;
    const yMax = Math.ceil(hi / step) * step;
    const n = hist.length - 1;
    const px = (i: number) => cx0 + (i / n) * (cx1 - cx0);
    const py = (v: number) => cy1 - ((v - yMin) / (yMax - yMin || 1)) * (cy1 - cy0);
    ctx.lineWidth = 2;
    for (let v = yMin; v <= yMax + 1e-6; v += step) {
      ctx.strokeStyle = v === 0 ? '#b9a48a' : '#ead9bd';
      ctx.beginPath();
      ctx.moveTo(cx0, py(v));
      ctx.lineTo(cx1, py(v));
      ctx.stroke();
      text(shortRyo(v), cx0 - 14, py(v) + 9, 500, 24, '#7a6152', 'right');
    }
    text('スタート', cx0, cy1 + 38, 500, 24, '#7a6152', 'left');
    text(`${game.years}年`, cx1, cy1 + 38, 500, 24, '#7a6152', 'right');
    game.players.forEach((_, k) => {
      ctx.strokeStyle = SERIES[k];
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      hist.forEach((row, i) => (i === 0 ? ctx.moveTo(px(i), py(row[k])) : ctx.lineTo(px(i), py(row[k]))));
      ctx.stroke();
    });
    // 線の終わりの顔（重ならないように ずらす）
    const ends = game.players.map((_, k) => ({ k, y: py(hist[n][k]) })).sort((a, b) => a.y - b.y);
    for (let j = 1; j < ends.length; j++) ends[j].y = Math.max(ends[j].y, ends[j - 1].y + 52);
    const over = ends.length ? ends[ends.length - 1].y - cy1 : 0;
    if (over > 0) for (const e of ends) e.y -= over;
    for (const e of ends) {
      ctx.fillStyle = SERIES[e.k];
      ctx.beginPath();
      ctx.arc(px(n), py(hist[n][e.k]), 10, 0, Math.PI * 2);
      ctx.fill();
      const h = head.get(game.players[e.k].id);
      if (h) ctx.drawImage(h, cx1 + 18, e.y - 25, 54, 50);
    }
  }

  return await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));
}

/** 結果画面の「画像で送る」ボタン */
export function ShareButton({ game }: { game: GameState }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn onClick={() => setOpen(true)} className="share-btn">
        📤 結果を 画像で送る
      </Btn>
      {open && <ShareModal game={game} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareModal({ game, onClose }: { game: GameState; onClose: () => void }) {
  const hidden = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  const ranking = [...game.players].sort((a, b) => assets(game, b.id) - assets(game, a.id));

  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    (async () => {
      try {
        const faces = new Map<number, SVGSVGElement>();
        hidden.current?.querySelectorAll<HTMLElement>('[data-pid]').forEach((el) => {
          const svg = el.querySelector('svg');
          if (svg) faces.set(Number(el.dataset.pid), svg);
        });
        const blob = await drawResult(game, faces);
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setFile(new File([blob], FILE_NAME, { type: 'image/png' }));
        setUrl(made);
      } catch (e) {
        console.warn(e);
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [game]);

  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: 'ぽんぽこ列島すごろく', text: `ぽんぽこ列島すごろく：${ranking[0].name}さんの優勝！` });
    } catch {
      /* 送るのを やめたとき */
    }
  };
  const download = () => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = FILE_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="confirm-backdrop share-backdrop" onClick={onClose}>
      <div className="share-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="share-title">📤 結果を 画像で送る</div>
        <div className="share-preview">
          {url ? <img src={url} alt="結果の画像" className="share-img" /> : <div className="share-wait">{failed ? '画像を 作れませんでした…' : '画像を 作っています…'}</div>}
        </div>
        <div className="share-btns">
          {canShare && (
            <Btn variant="primary" onClick={share} className="share-send">
              送る（LINE など）
            </Btn>
          )}
          <Btn variant={canShare ? 'secondary' : 'primary'} disabled={!url} onClick={download} className="share-save">
            画像を 保存
          </Btn>
        </div>
        <p className="note">画像を 長おしして 保存することも できるよ。</p>
        <Btn variant="ghost" onClick={onClose}>
          とじる
        </Btn>
        {/* 画像に使う キャラの絵（見えないところに置く） */}
        <div ref={hidden} className="share-hidden" aria-hidden="true">
          {ranking.map((p, i) => (
            <span key={p.id} data-pid={p.id}>
              <CharSvg id={p.charId} expr={i === 0 ? 'happy' : i === ranking.length - 1 && ranking.length > 1 ? 'sad' : 'normal'} size={120} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
