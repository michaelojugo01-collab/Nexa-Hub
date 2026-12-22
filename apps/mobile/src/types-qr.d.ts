/** The QR library's own matrix maker (used by its component): rows of 0 and 1. */
declare module 'react-native-qrcode-svg/src/genMatrix' {
  export default function genMatrix(
    value: string,
    errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H',
  ): number[][];
}
