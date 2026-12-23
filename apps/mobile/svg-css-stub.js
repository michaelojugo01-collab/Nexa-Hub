/**
 * What react-native-qrcode-svg gets instead of `react-native-svg/css` (metro.config.js; audit F-01).
 * It only needs it for a logo in SVG inside the QR code, which we don't use, and it brings a whole
 * CSS parser. If a screen ever passes `logoSVG`, this says so instead of drawing nothing.
 */
const missing = () => {
  throw new Error('QR logos in SVG are switched off: see svg-css-stub.js');
};
module.exports = { SvgCss: missing, LocalSvg: missing, WithLocalSvg: missing };
