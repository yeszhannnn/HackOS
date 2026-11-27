/** Owner: UI. Floating-chrome geometry over the map (px). One place, so panels never collide. */

/** gap between floating panels and the screen edge */
export const EDGE = 16
/** top bar height */
export const BAR_H = 56
/** panels start below the top bar */
export const PANEL_TOP = EDGE + BAR_H + 12

/** motion tokens for motion/react (mirrors --ease-out / --dur-*) */
export const EASE_OUT = [0.22, 0.61, 0.36, 1] as const
export const SLIDE = { duration: 0.26, ease: EASE_OUT }
export const BASE = { duration: 0.18, ease: EASE_OUT }
