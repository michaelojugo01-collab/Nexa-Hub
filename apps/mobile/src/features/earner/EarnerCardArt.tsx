import type { EarnerCard, EarnerCardFigure } from '@nexa/api-contract';
import { fontFamily, formatKobo, gradients, themes } from '@nexa/ui';
import { useMemo, type Ref } from 'react';
import genMatrix from 'react-native-qrcode-svg/src/genMatrix';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

import { WordmarkSvgText } from '@/components';
import { chevronPaths } from '@/components/internal/chevrons';

import type { SvgRef } from './card-image';
import { CARD_SIZE } from './card-size';
import { copy } from './copy';

export type CardShape = keyof typeof CARD_SIZE;

/** The card is always black and chrome, whatever the phone's theme. */
const ink = themes.dark.colors;
const paper = themes.light.colors;
const MARGIN = 96;
const RIGHT = CARD_SIZE.story.width - MARGIN;
const WIDTH = RIGHT - MARGIN;
/** A capital's average width in Nexa Bogle, as a share of the size (to fit long names). */
const GLYPH = 0.68;

function clip(text: string, max: number) {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
}
/** The biggest size, up to `base`, at which the text fits the width. */
const fit = (text: string, base: number, width: number) =>
  Math.min(base, Math.floor(width / (Math.max(1, [...text].length) * GLYPH)));

function Line({
  text,
  x,
  y,
  size,
  width,
  muted = false,
}: {
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
  muted?: boolean;
}) {
  const shown = clip(text, 28);
  return (
    <SvgText
      x={x}
      y={y}
      fill={muted ? ink.textMuted : ink.text}
      fontFamily={fontFamily.display}
      fontSize={fit(shown, size, width)}
      letterSpacing={1}>
      {shown.toUpperCase()}
    </SvgText>
  );
}

/** QR modules as one path: a unit square per dark module. */
function qrPath(value: string) {
  const rows = genMatrix(value, 'M');
  const d = rows
    .map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join(''))
    .join('');
  return { d, modules: rows.length };
}

const figureText = (f: EarnerCardFigure) =>
  f.amount ? formatKobo(f.amount.amountKobo) : (f.count ?? 0).toLocaleString('en-NG');

/**
 * The Earner card picture (R12), drawn on the phone: wordmark, level, name, store, the figures
 * the seller switched on (the server sends only those), the link and its QR code.
 */
export function EarnerCardArt({
  card,
  shape,
  width,
  ref,
}: {
  card: EarnerCard;
  shape: CardShape;
  /** Width on screen; the picture itself is always full size. */
  width: number;
  ref?: Ref<SvgRef>;
}) {
  const size = CARD_SIZE[shape];
  const story = shape === 'story';
  const qr = useMemo(() => qrPath(card.qrValue), [card.qrValue]);
  const figures = card.figures.filter((f) => f.on);
  const g = gradients.chrome;

  const emblem = story ? { x: 540, y: 560, r: 210 } : { x: 236, y: 370, r: 140 };
  const level = story ? { x: MARGIN, y: 960, size: 170 } : { x: 424, y: 400, size: 120 };
  const levelWidth = RIGHT - level.x;
  const nameY = story ? 1080 : 610;
  const figuresY = story ? 1290 : 730;
  const qrSize = story ? 260 : 170;
  const qrBox = { x: RIGHT - qrSize, y: size.height - MARGIN - qrSize };
  const quiet = qrSize / 10;
  const scale = (qrSize - quiet * 2) / qr.modules;
  const column = WIDTH / Math.max(1, figures.length);

  return (
    <Svg
      ref={ref as Ref<Svg>}
      width={width}
      height={(width / size.width) * size.height}
      viewBox={`0 0 ${size.width} ${size.height}`}>
      <Defs>
        <LinearGradient id="card-chrome" x1="0" y1="0" x2="1" y2="1">
          {g.colors.map((c, i) => (
            <Stop key={c} offset={g.locations[i]} stopColor={c} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width={size.width} height={size.height} fill={ink.bg} />
      <Rect
        x={36}
        y={36}
        width={size.width - 72}
        height={size.height - 72}
        rx={48}
        fill="none"
        stroke="url(#card-chrome)"
        strokeWidth={6}
      />
      <WordmarkSvgText x={MARGIN} y={story ? 190 : 160} size={story ? 72 : 60} fill={ink.text} />

      <Circle cx={emblem.x} cy={emblem.y} r={emblem.r} fill="url(#card-chrome)" />
      <Circle cx={emblem.x} cy={emblem.y} r={emblem.r - 14} fill={ink.bg} />
      <G x={emblem.x - emblem.r * 0.6} y={emblem.y - emblem.r * 0.6} scale={(emblem.r * 1.2) / 24}>
        {chevronPaths(card.level.rank).map((d) => (
          <Path
            key={d}
            d={d}
            fill="none"
            stroke="url(#card-chrome)"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </G>

      <Line text={card.level.name} x={level.x} y={level.y} size={level.size} width={levelWidth} />
      <Line
        text={copy.card.earner}
        x={level.x}
        y={story ? 790 : 270}
        size={story ? 48 : 40}
        width={levelWidth}
        muted
      />
      <Line text={card.name} x={MARGIN} y={nameY} size={story ? 72 : 56} width={WIDTH} />
      <Line
        text={card.storeName}
        x={MARGIN}
        y={nameY + (story ? 72 : 56)}
        size={story ? 44 : 36}
        width={WIDTH}
        muted
      />

      {figures.map((f, i) => (
        <G key={f.key}>
          <Line
            text={figureText(f)}
            x={MARGIN + column * i}
            y={figuresY}
            size={story ? 64 : 48}
            width={column - 32}
          />
          <Line
            text={f.label}
            x={MARGIN + column * i}
            y={figuresY + (story ? 54 : 42)}
            size={story ? 30 : 26}
            width={column - 32}
            muted
          />
        </G>
      ))}

      <Line
        text={copy.card.scan}
        x={MARGIN}
        y={size.height - MARGIN - 60}
        size={story ? 34 : 28}
        width={WIDTH - qrSize - 48}
        muted
      />
      <Line
        text={card.linkLabel}
        x={MARGIN}
        y={size.height - MARGIN - 8}
        size={story ? 44 : 36}
        width={WIDTH - qrSize - 48}
      />
      <Rect
        x={qrBox.x}
        y={qrBox.y}
        width={qrSize}
        height={qrSize}
        rx={quiet}
        fill={paper.surface}
      />
      <G x={qrBox.x + quiet} y={qrBox.y + quiet} scale={scale}>
        <Path d={qr.d} fill={paper.text} />
      </G>
    </Svg>
  );
}
