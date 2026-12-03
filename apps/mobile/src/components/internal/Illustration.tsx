import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Original, simple monochrome drawings with a chrome highlight, for empty and error states.
 * Same stage for every one: a soft chrome disc, a shadow, one sparkle. Drawn here (no copied
 * artwork). The colours come from the theme, so they work in light and dark.
 */
export type IllustrationKind =
  'empty' | 'search' | 'messages' | 'inbox' | 'library' | 'orders' | 'offline' | 'error';

type IconName = ComponentProps<typeof Ionicons>['name'];

const W = 120;
const H = 96;

export function Illustration({
  kind,
  icon,
  size = 112,
}: {
  kind?: IllustrationKind;
  /** For anything without its own drawing: the icon on a raised card */
  icon?: IconName;
  size?: number;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const g = theme.gradients.chrome;
  const ink = c.textMuted;
  const paper = c.surfaceRaised;
  const line = {
    stroke: ink,
    strokeWidth: 2.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
  const chromeStroke = { stroke: 'url(#chrome)', strokeWidth: 3, strokeLinecap: 'round' } as const;

  const drawings: Record<IllustrationKind, ReactNode> = {
    empty: (
      <G>
        <Path d="M34 46l26-10 26 10v28l-26 10-26-10z" fill={paper} {...line} />
        <Path d="M34 46l26 10 26-10M60 56v28" fill="none" {...line} />
        <Path d="M34 46l-8 10 26 10 8-10M86 46l8 10-26 10-8-10" fill={paper} {...line} />
        <Path d="M64 40l18 7" {...chromeStroke} />
      </G>
    ),
    search: (
      <G>
        <Rect x={30} y={28} width={44} height={54} rx={6} fill={paper} {...line} />
        <Path d="M39 42h26M39 51h18M39 60h22" fill="none" {...line} strokeWidth={2} />
        <Circle cx={74} cy={58} r={13} fill={c.surface} {...line} />
        <Path d="M83.5 67.5L93 77" fill="none" {...line} strokeWidth={4} />
        <Path d="M67 52a9 9 0 0 1 7-3" fill="none" {...chromeStroke} />
      </G>
    ),
    messages: (
      <G>
        <Path
          d="M28 34h40a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H44l-10 8v-8h-6a6 6 0 0 1-6-6V40a6 6 0 0 1 6-6z"
          fill={paper}
          {...line}
        />
        <Path
          d="M60 50h32a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6h-4v7l-9-7H60a6 6 0 0 1-6-6V56a6 6 0 0 1 6-6z"
          fill={c.surface}
          {...line}
        />
        <Path d="M32 44h28" {...chromeStroke} />
      </G>
    ),
    inbox: (
      <G>
        <Path d="M42 66V52a18 18 0 0 1 36 0v14l6 6H36z" fill={paper} {...line} />
        <Path d="M54 78a6 6 0 0 0 12 0" fill="none" {...line} />
        <Path d="M60 30v4" fill="none" {...line} />
        <Path d="M50 50a10 10 0 0 1 8-8" fill="none" {...chromeStroke} />
      </G>
    ),
    library: (
      <G>
        <Rect x={32} y={34} width={14} height={48} rx={2} fill={paper} {...line} />
        <Rect x={48} y={28} width={16} height={54} rx={2} fill={c.surface} {...line} />
        <Path d="M68 36l13-3 10 46-13 3z" fill={paper} {...line} />
        <Path d="M52 40h8M52 46h8" {...chromeStroke} strokeWidth={2.5} />
      </G>
    ),
    orders: (
      <G>
        <Path
          d="M38 26h44v56l-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4z"
          fill={paper}
          {...line}
        />
        <Path d="M46 38h28M46 47h20M46 56h24" fill="none" {...line} strokeWidth={2} />
        <Path d="M60 66h14" {...chromeStroke} />
      </G>
    ),
    offline: (
      <G>
        <Path
          d="M40 72a14 14 0 0 1 1-28 20 20 0 0 1 38-2 14 14 0 0 1 2 30z"
          fill={paper}
          {...line}
        />
        <Path d="M36 30l48 50" fill="none" stroke={c.bg} strokeWidth={8} strokeLinecap="round" />
        <Path d="M36 30l48 50" fill="none" {...line} />
        <Path d="M52 46a14 14 0 0 1 16-6" fill="none" {...chromeStroke} />
      </G>
    ),
    error: (
      <G>
        <Path d="M36 26h34l14 14v14l-6 4 6 6v18H36z" fill={paper} {...line} />
        <Path d="M70 26v14h14" fill="none" {...line} />
        <Path d="M58 46v12" fill="none" {...line} strokeWidth={3.5} />
        <Circle cx={58} cy={67} r={2.4} fill={ink} />
        <Path d="M40 32h14" {...chromeStroke} />
      </G>
    ),
  };

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: (size * H) / W }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        <Defs>
          <LinearGradient id="chrome" x1="0" y1="0" x2="1" y2="1">
            {g.colors.map((col, i) => (
              <Stop
                key={i}
                offset={g.locations?.[i] ?? i / (g.colors.length - 1)}
                stopColor={col}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Ellipse cx={60} cy={88} rx={34} ry={4} fill={c.border} opacity={0.7} />
        <Circle
          cx={60}
          cy={50}
          r={36}
          fill="url(#chrome)"
          opacity={theme.name === 'dark' ? 0.16 : 0.35}
        />
        {kind ? (
          drawings[kind]
        ) : (
          <G>
            <Rect x={36} y={28} width={48} height={52} rx={10} fill={paper} {...line} />
            <Path d="M42 34h16" {...chromeStroke} />
          </G>
        )}
        {/* One sparkle */}
        <Path d="M94 22l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="url(#chrome)" />
      </Svg>
      {!kind && icon ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 items-center justify-center"
          style={{ paddingTop: (size * 8) / W }}>
          <Ionicons name={icon} size={size * 0.24} color={ink} accessible={false} />
        </View>
      ) : null}
    </View>
  );
}

/** The drawing that fits an Ionicons name, if there is one */
export function illustrationFor(icon: IconName | undefined): IllustrationKind | undefined {
  if (!icon) return 'empty';
  if (icon.startsWith('search')) return 'search';
  if (icon.startsWith('chatbubble')) return 'messages';
  if (icon.startsWith('notifications')) return 'inbox';
  if (icon.startsWith('library') || icon.startsWith('book')) return 'library';
  if (icon.startsWith('receipt') || icon.startsWith('bag')) return 'orders';
  if (icon.startsWith('file-tray') || icon.startsWith('archive')) return 'empty';
  return undefined;
}
