import { createContext, useContext } from 'react'

// ═══════════════════════════════════════════════════════════════════════════
// Report kit — theme tokens
//
// Power BI *behaviour* (page tabs, slicers, filter pane, cross-highlight,
// focus mode, show-as-table, export data) wearing the look of the reference
// shots: soft greige canvas, big rounded cards, large numbers, delta pills,
// pill segmented controls.
//
//   • light → member dashboard (greige canvas, white cards, orange lead accent)
//   • dark  → admin dashboard (near-black cards, violet lead accent + glow)
//
// Series colours are a fixed categorical order, never cycled. Both orders
// were run through a colour-blind / contrast validator against their own
// card surface (#ffffff and #111318) and pass; the light set's pale hues
// lean on visible value labels and the "Show as table" view for contrast.
// Red/green are kept out of the series list — they are status colours.
// ═══════════════════════════════════════════════════════════════════════════

export const SERIES = {
  light: ['#f47230', '#257de0', '#00b894', '#6a4ce2', '#ee7fac', '#008a17', '#f2a600'],
  dark:  ['#9887ef', '#00a888', '#e76624', '#338ced', '#d28e05', '#e24d8b', '#0aac23'],
}

// Status colours for deltas — always shipped with an arrow + text.
export const STATUS = {
  light: { good: '#008a17', bad: '#dc3c3d', goodBg: 'bg-[#e6f4ea]', badBg: 'bg-[#fdecec]' },
  dark:  { good: '#2fd16a', bad: '#ff7a7a', goodBg: 'bg-[#2fd16a]/12', badBg: 'bg-[#ff7a7a]/12' },
}

export const THEMES = {
  light: {
    mode: 'light',
    canvas: 'bg-[#ECEAE5]',
    tile: 'bg-white rounded-3xl shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.10)]',
    tileHero: 'bg-[#16181d] text-white rounded-3xl',
    title: 'text-[#16181d]',
    text: 'text-[#2b2e35]',
    sub: 'text-[#6b6f76]',
    muted: 'text-[#9a9ea6]',
    divider: 'border-[#ECEBE7]',
    hover: 'hover:bg-[#F4F3EF]',
    seg: 'bg-[#F1F0EC]',
    segOn: 'bg-[#16181d] text-white shadow-sm',
    segOff: 'text-[#6b6f76] hover:text-[#16181d]',
    btn: 'bg-white text-[#2b2e35] border border-[#E2E0DA] hover:bg-[#F4F3EF]',
    btnOn: 'bg-[#16181d] text-white border border-[#16181d]',
    iconWrap: 'bg-[#F1F0EC] text-[#16181d]',
    input: 'bg-[#F1F0EC] text-[#2b2e35] border-transparent',
    glow: '',
    chart: {
      grid: '#EFEEEA', axis: '#8a8e95', surface: '#ffffff', track: '#EFEEEA',
      tooltipBg: '#16181d', tooltipBorder: '#16181d', tooltipText: '#ffffff', cursor: 'rgba(22,24,29,0.04)',
    },
    series: SERIES.light,
    status: STATUS.light,
  },
  dark: {
    mode: 'dark',
    canvas: 'bg-transparent',
    tile: 'bg-[#111318] rounded-3xl border border-white/[0.06]',
    tileHero: 'bg-[#111318] rounded-3xl border border-white/[0.06]',
    title: 'text-white',
    text: 'text-zinc-200',
    sub: 'text-zinc-400',
    muted: 'text-zinc-500',
    divider: 'border-white/[0.07]',
    hover: 'hover:bg-white/[0.04]',
    seg: 'bg-white/[0.05]',
    segOn: 'bg-[#9887ef] text-[#0b0b10] shadow-sm',
    segOff: 'text-zinc-400 hover:text-white',
    btn: 'bg-white/[0.04] text-zinc-200 border border-white/[0.08] hover:bg-white/[0.08]',
    btnOn: 'bg-[#9887ef] text-[#0b0b10] border border-[#9887ef]',
    iconWrap: 'bg-[#9887ef]/15 text-[#b9adff]',
    input: 'bg-white/[0.05] text-zinc-200 border-white/[0.08]',
    // soft violet bloom used on hero cards (reference: dark violet dashboard)
    glow: 'before:absolute before:-bottom-24 before:-right-16 before:w-72 before:h-72 before:rounded-full before:bg-[#9887ef]/25 before:blur-3xl before:pointer-events-none',
    chart: {
      grid: 'rgba(255,255,255,0.06)', axis: '#8b8b97', surface: '#111318', track: 'rgba(255,255,255,0.08)',
      tooltipBg: '#f4f4f6', tooltipBorder: '#f4f4f6', tooltipText: '#111318', cursor: 'rgba(255,255,255,0.04)',
    },
    series: SERIES.dark,
    status: STATUS.dark,
  },
}

export const PbiThemeContext = createContext(THEMES.light)
export const usePbi = () => useContext(PbiThemeContext)
