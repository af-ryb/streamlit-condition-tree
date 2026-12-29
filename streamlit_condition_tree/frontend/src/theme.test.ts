import { describe, expect, it } from "vitest"
import { lengthToPx, resolveTheme } from "./theme"

describe("lengthToPx", () => {
  it("resolves rem against the theme's base font size", () => {
    expect(lengthToPx("0.5rem", 14, 8)).toBe(7)
    expect(lengthToPx("0.5rem", 16, 8)).toBe(8)
  })

  it("keeps px and unitless values", () => {
    expect(lengthToPx("6px", 14, 8)).toBe(6)
    expect(lengthToPx("6", 14, 8)).toBe(6)
  })

  it("falls back on empty or unparseable values", () => {
    expect(lengthToPx("", 14, 8)).toBe(8)
    expect(lengthToPx("calc(1px + 2px)", 14, 8)).toBe(8)
  })
})

describe("resolveTheme", () => {
  it("uses fallbacks when Streamlit exposes no theme variables", () => {
    const theme = resolveTheme(() => "", {
      backgroundColor: "#ffffff",
      color: "#31333f",
      fontFamily: "",
      prefersDark: false,
    })

    expect(theme.baseFontSize).toBe(16)
    expect(theme.baseRadius).toBe(8)
    expect(theme.buttonRadius).toBe(8)
    expect(theme.base).toBe("light")
    expect(theme.widgetBorderColor).toBeTruthy()
    expect(theme.widgetBorderColor).toBe(theme.borderColor)
  })

  it("resolves a rem radius against the theme's base font size", () => {
    const vars: Record<string, string> = {
      "--st-base-font-size": "14px",
      "--st-base-radius": "0.5rem",
    }
    const theme = resolveTheme((name) => vars[name] ?? "", {
      backgroundColor: "#ffffff",
      color: "#31333f",
      fontFamily: "",
      prefersDark: false,
    })

    expect(theme.baseRadius).toBe(7)
  })
})
