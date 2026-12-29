import { describe, expect, it } from "vitest"
import { buildConfig } from "./config"

describe("buildConfig", () => {
  it("keeps the content width when the host adds its own select props", () => {
    const { settings } = buildConfig({
      settings: { customOperatorSelectProps: { showSearch: true } },
    })
    expect(settings.customOperatorSelectProps).toEqual({
      showSearch: true,
      style: { width: "auto" },
    })
    expect(settings.customFieldSelectProps?.style).toEqual({ width: "auto" })
  })
})
