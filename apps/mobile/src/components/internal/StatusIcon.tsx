import Svg, { Circle, Path } from 'react-native-svg';

export type StatusIconKind = 'success' | 'warning' | 'error' | 'info';

/**
 * Small status glyphs drawn as SVG (a filled disc with a cut-out mark), so status is never
 * colour alone. SVG rather than an icon font: no stray glyph characters in the text.
 */
export function StatusIcon({
  kind,
  color,
  cutout,
  size = 12,
}: {
  kind: StatusIconKind;
  color: string;
  /** The badge background, for the mark inside the disc */
  cutout: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Circle cx={12} cy={12} r={11} fill={color} />
      {kind === 'success' ? (
        <Path
          d="M7 12.5l3.2 3.2L17 9"
          stroke={cutout}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : kind === 'warning' ? (
        // A clock: waiting on someone
        <Path
          d="M12 6.5V12l3.5 2.2"
          stroke={cutout}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : kind === 'error' ? (
        <>
          <Path d="M12 6.5v7" stroke={cutout} strokeWidth={2.6} strokeLinecap="round" />
          <Circle cx={12} cy={17.3} r={1.5} fill={cutout} />
        </>
      ) : (
        <>
          <Circle cx={12} cy={7.2} r={1.5} fill={cutout} />
          <Path d="M12 11v6.5" stroke={cutout} strokeWidth={2.6} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}
