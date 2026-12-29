// Reads the active Streamlit theme and turns it into antd tokens and CSS
// variables. Nothing here touches the DOM at import time.
import type { CSSProperties } from "react"
import { theme as antdTheme, type MappingAlgorithm, type ThemeConfig } from "antd"

export interface StreamlitTheme {
  primaryColor: string
  font: string
  base: "dark" | "light"
  textColor: string
  backgroundColor: string
  secondaryBackgroundColor: string
  borderColor: string
  widgetBorderColor: string
  baseFontSize: number
  baseRadius: number
  buttonRadius: number
}

// What the page itself paints, for Streamlit versions without theme variables.
interface PageStyles {
  backgroundColor: string
  color: string
  fontFamily: string
  prefersDark: boolean
}

// Parse a CSS color (hex #rgb/#rrggbb or rgb()/rgba()) into RGB channels.
// Returns null when the value can't be parsed (e.g. named colors, empty).
const parseColor = (value: string): { r: number; g: number; b: number } | null => {
  const v = value.trim()
  if (!v) return null

  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hex) {
    let h = hex[1]
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    }
  }

  const rgb = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i)
  if (rgb) {
    return { r: +rgb[1], g: +rgb[2], b: +rgb[3] }
  }

  return null
}

// Perceived luminance on a 0-255 scale (Rec. 709 coefficients).
const luminance = ({ r, g, b }: { r: number; g: number; b: number }) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b

// Blend two CSS colors; t=0 -> a, t=1 -> b. Returns an rgb() string.
const mix = (a: string, b: string, t: number): string => {
  const c1 = parseColor(a)
  const c2 = parseColor(b)
  if (!c1 || !c2) return a
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t)
  return `rgb(${ch(c1.r, c2.r)}, ${ch(c1.g, c2.g)}, ${ch(c1.b, c2.b)})`
}

// Parse a CSS length (px/rem/em or unitless) to a px number for antd tokens.
// rem/em are relative to Streamlit's base font size, not the browser's 16px.
export const lengthToPx = (
  value: string,
  baseFontSize: number,
  fallback: number
): number => {
  const m = value.trim().match(/^([\d.]+)(px|rem|em)?$/)
  if (!m) return fallback
  const n = parseFloat(m[1])
  if (isNaN(n)) return fallback
  return m[2] === "rem" || m[2] === "em" ? n * baseFontSize : n
}

const TRANSPARENT = new Set(["transparent", "rgba(0, 0, 0, 0)", ""])

export const resolveTheme = (
  read: (name: string) => string,
  page: PageStyles
): StreamlitTheme => {
  let backgroundColor =
    read("--st-background-color") ||
    read("--background-color") ||
    page.backgroundColor

  // Decide dark/light from the resolved background color — works regardless of
  // how the theme was selected (in-app settings, config.toml or OS). Fall back
  // to the page's own hints only when no background color can be parsed.
  const bg = parseColor(backgroundColor)
  const isDark = bg != null ? luminance(bg) < 128 : page.prefersDark

  if (!backgroundColor) backgroundColor = isDark ? "#0e1117" : "#ffffff"

  let textColor =
    read("--st-text-color") || read("--text-color") || page.color
  if (TRANSPARENT.has(textColor)) textColor = isDark ? "#fafafa" : "#31333f"

  // Secondary surface: Streamlit's var if present, else a subtle elevation of
  // the background toward the text color (approximates Streamlit's own
  // secondary background and adapts to custom themes).
  const secondaryBackgroundColor =
    read("--st-secondary-background-color") ||
    read("--secondary-background-color") ||
    mix(backgroundColor, textColor, isDark ? 0.1 : 0.045)

  // Border: prefer Streamlit's border color, else a subtle text-derived line.
  let borderColor = read("--st-border-color")
  if (!borderColor) {
    const c = parseColor(textColor)
    borderColor = c
      ? `rgba(${c.r}, ${c.g}, ${c.b}, 0.18)`
      : "rgba(128, 128, 128, 0.25)"
  }

  const baseFontSize = lengthToPx(read("--st-base-font-size"), 16, 16)
  const baseRadius = lengthToPx(read("--st-base-radius"), baseFontSize, 8)

  return {
    primaryColor:
      read("--st-primary-color") || read("--primary-color") || "#ff4b4b",
    font:
      read("--st-font") ||
      read("--font") ||
      page.fontFamily ||
      "Source Sans Pro, sans-serif",
    base: isDark ? "dark" : "light",
    textColor,
    backgroundColor,
    secondaryBackgroundColor,
    borderColor,
    widgetBorderColor: read("--st-widget-border-color") || borderColor,
    baseFontSize,
    baseRadius,
    buttonRadius: lengthToPx(
      read("--st-button-radius"),
      baseFontSize,
      baseRadius
    ),
  }
}

// First opaque, parseable background-color walking the app's root chain.
// Streamlit doesn't expose its palette as CSS variables in every version, but
// it does paint the page background — that's our reliable theme signal.
const firstOpaqueBackground = (): string => {
  const candidates: (Element | null)[] = [
    document.body,
    document.querySelector(".stApp"),
    document.documentElement,
  ]
  for (const el of candidates) {
    if (!el) continue
    const c = getComputedStyle(el).backgroundColor
    if (!TRANSPARENT.has(c) && parseColor(c)) return c
  }
  return ""
}

const prefersDark = (): boolean =>
  document.documentElement.getAttribute("data-theme") === "dark" ||
  document.body.classList.contains("dark") ||
  getComputedStyle(document.documentElement)
    .getPropertyValue("color-scheme")
    .trim()
    .includes("dark") ||
  window.matchMedia("(prefers-color-scheme: dark)").matches

export const getStreamlitTheme = (el: HTMLElement): StreamlitTheme => {
  // Streamlit Components v2 exposes the active theme as `--st-*` custom
  // properties on the component's instance wrapper; they inherit down to `el`.
  // Older Streamlit versions used bare names (or no vars at all) — hence the
  // bare-name + page-style fallbacks in resolveTheme.
  const scope = getComputedStyle(el)
  const body = getComputedStyle(document.body)

  return resolveTheme((name) => scope.getPropertyValue(name).trim(), {
    backgroundColor: firstOpaqueBackground(),
    color: body.color,
    fontFamily: body.fontFamily,
    prefersDark: prefersDark(),
  })
}

export const sameTheme = (a: StreamlitTheme, b: StreamlitTheme): boolean =>
  (Object.keys(a) as (keyof StreamlitTheme)[]).every((key) => a[key] === b[key])

// Native buttons only get a light grey tint under the cursor.
const buttonHoverBackground = (theme: StreamlitTheme): string =>
  mix(
    theme.backgroundColor,
    theme.textColor,
    theme.base === "dark" ? 0.12 : 0.05
  )

// antd's algorithms shift the accent (dark turns #4c8fd6 into #447db9), while
// Streamlit widgets paint it as is.
const keepAccent =
  (base: MappingAlgorithm): MappingAlgorithm =>
  (seed, map) => ({
    ...base(seed, map),
    colorPrimary: seed.colorPrimary,
    colorPrimaryHover: seed.colorPrimary,
    colorPrimaryActive: seed.colorPrimary,
    colorPrimaryBorder: seed.colorPrimary,
    colorLink: seed.colorPrimary,
    colorLinkHover: seed.colorPrimary,
    colorLinkActive: seed.colorPrimary,
  })

// Constants, because antd caches the derived tokens by algorithm identity.
const lightAlgorithm = keepAccent(antdTheme.defaultAlgorithm)
const darkAlgorithm = keepAccent(antdTheme.darkAlgorithm)

export const antdThemeConfig = (theme: StreamlitTheme): ThemeConfig => {
  const isDark = theme.base === "dark"
  const hoverBg = buttonHoverBackground(theme)
  // Native fields keep their border under the cursor.
  const field = { hoverBorderColor: theme.widgetBorderColor }

  return {
    token: {
      colorPrimary: theme.primaryColor,
      fontFamily: theme.font,
      fontSize: 0.875 * theme.baseFontSize,
      controlHeight: 2.5 * theme.baseFontSize,
      borderRadius: theme.baseRadius,
      borderRadiusSM: theme.baseRadius,
      borderRadiusLG: theme.baseRadius,
      // Streamlit's own colors, so controls don't use antd's grey palette.
      colorText: theme.textColor,
      colorTextPlaceholder: `color-mix(in srgb, ${theme.textColor} 70%, transparent)`,
      colorBgContainer: theme.secondaryBackgroundColor,
      colorBgElevated: theme.backgroundColor,
      colorBorder: theme.widgetBorderColor,
      colorIcon: theme.textColor,
      controlOutlineWidth: 0,
      // Popups: native ones have a shadow in light themes, a border in dark.
      // The shadow is a literal because Streamlit exposes no variable for it.
      boxShadowSecondary: isDark
        ? `0 0 0 1px ${theme.borderColor}`
        : "0 4px 16px rgba(0, 0, 0, 0.16)",
    },
    components: {
      Button: {
        borderRadius: theme.buttonRadius,
        defaultBg: theme.backgroundColor,
        // Not the widget border: it is transparent when showWidgetBorder is off,
        // and native buttons keep their outline then.
        defaultBorderColor: theme.borderColor,
        defaultHoverBg: hoverBg,
        defaultHoverColor: theme.textColor,
        defaultHoverBorderColor: theme.borderColor,
        defaultActiveBg: hoverBg,
        defaultActiveColor: theme.textColor,
        defaultActiveBorderColor: theme.borderColor,
        defaultShadow: "none",
        primaryShadow: "none",
        dangerShadow: "none",
      },
      Input: field,
      InputNumber: field,
      DatePicker: {
        ...field,
        cellWidth: 2 * theme.baseFontSize,
        cellHeight: 1.5 * theme.baseFontSize,
        textHeight: 2 * theme.baseFontSize,
      },
      Select: {
        ...field,
        multipleItemHeight: 1.75 * theme.baseFontSize,
        multipleItemBg: theme.primaryColor,
        optionActiveBg: theme.secondaryBackgroundColor,
        optionSelectedBg: theme.secondaryBackgroundColor,
        optionSelectedFontWeight: 400,
      },
    },
    algorithm: isDark ? darkAlgorithm : lightAlgorithm,
  }
}

// The theme as CSS variables for the wrapper, read by style.css.
export const cssVars = (theme: StreamlitTheme): CSSProperties =>
  ({
    "--ct-primary": theme.primaryColor,
    "--ct-text": theme.textColor,
    "--ct-bg": theme.backgroundColor,
    "--ct-bg-hover": buttonHoverBackground(theme),
    "--ct-border": theme.borderColor,
    "--ct-font": theme.font,
    "--ct-base": `${theme.baseFontSize}px`,
    "--ct-radius": `${theme.baseRadius}px`,
    "--ct-button-radius": `${theme.buttonRadius}px`,
  }) as CSSProperties
