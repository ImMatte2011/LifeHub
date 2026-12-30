// Builds the zinc (neutral) and indigo (action) Tailwind scales from a theme's colours.
export const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const mix = (a: string, b: string, t: number): string =>
  '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')
export const luminance = (hex: string): number => {
  const [r, g, b] = rgb(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
// Moves a colour towards another until it is readable against the background.
const readable = (color: string, against: string, towards: string): string => {
  let t = 0
  while (t < 1 && contrast(mix(color, towards, t), against) < 4.5) t += 0.05
  return mix(color, towards, Math.min(t, 1))
}

export function buildPalette(bg: string, surface: string, text: string, action: string): Record<string, string> {
  const muted = (t: number) => readable(mix(surface, text, t), surface, text)
  const button = readable(action, '#FFFFFF', '#000000')
  const link = readable(action, surface, text)
  return {
    '--z-950': bg, '--z-900': surface, '--z-800': mix(surface, text, 0.14), '--z-700': mix(surface, text, 0.26),
    '--z-600': muted(0.55), '--z-500': muted(0.62), '--z-400': muted(0.72), '--z-300': mix(surface, text, 0.84),
    '--z-200': mix(surface, text, 0.93), '--z-100': text, '--z-50': text,
    '--i-200': readable(mix(action, text, 0.65), surface, text), '--i-300': readable(mix(action, text, 0.4), surface, text),
    '--i-400': link, '--i-500': action, '--i-600': button, '--i-700': mix(button, '#000000', 0.15),
    '--i-800': mix(surface, action, 0.55), '--i-950': mix(surface, action, 0.16),
  }
}
