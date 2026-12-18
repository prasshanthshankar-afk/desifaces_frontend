/** Responsive presentation values only; no API or workflow state is derived here. */
export function studioViewport(width: number, height: number, fontScale: number) {
  const compact = width < 390 || fontScale > 1.2;
  const wide = width >= 700 && fontScale <= 1.2;
  const veryWide = width >= 980 && fontScale <= 1.2;
  return {
    width, height, compact, wide, veryWide,
    contentMaxWidth: veryWide ? 1180 : wide ? 980 : 760,
    horizontalPadding: 16,
    mediaSize: veryWide ? 152 : wide ? 140 : compact ? 92 : 110,
    actionWidth: veryWide ? 136 : wide ? 124 : compact ? 96 : 104,
  };
}
export function stackNativeHeader(width: number, fontScale: number, balance: string) {
  return width < 390 || fontScale > 1.2 || balance.length > 8;
}
