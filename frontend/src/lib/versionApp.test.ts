import { describe, expect, it } from "vitest";
import { debeRecargarPorVersion } from "./versionApp";

describe("versión publicada", () => {
  it("recarga solo si hay otra versión y no se recargó ya a esa", () => {
    expect(debeRecargarPorVersion("a", "b", null)).toBe(true);
    expect(debeRecargarPorVersion("a", "a", null)).toBe(false);
    expect(debeRecargarPorVersion("a", "b", "b")).toBe(false);
    expect(debeRecargarPorVersion("a", null, null)).toBe(false);
  });
});
