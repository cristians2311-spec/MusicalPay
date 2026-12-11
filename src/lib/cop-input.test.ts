import { describe, expect, it } from "vitest";
import { editCopInput, formatCopInput, parseCopInput } from "./cop-input";

describe("COP inputs", () => {
  it("groups pesos without adding cents or changing the stored amount", () => {
    expect(formatCopInput(1500000)).toBe("1.500.000");
    expect(formatCopInput("90000")).toBe("90.000");
    expect(formatCopInput("0")).toBe("0");
    expect(formatCopInput("")).toBe("");
    expect(parseCopInput("$ 1.500.000")).toBe("1500000");
    expect(parseCopInput("COP 90.000")).toBe("90000");
    expect(parseCopInput("1\u00a0250\u202f000")).toBe("1250000");
    expect(parseCopInput("000500")).toBe("500");
  });

  it("rejects negative amounts, fractions and scientific notation", () => {
    for (const value of ["-100", "1.500,50", "1e3", "abc", "Infinity", "12.50", "1 2", "1..000", "1.000 000", "1\n000"]) {
      expect(parseCopInput(value)).toBeNull();
    }
  });

  it("keeps the caret beside the digit inserted in the middle", () => {
    expect(editCopInput("90000", "950.000", 2, "insertText"))
      .toEqual({ raw: "950000", formatted: "950.000", caret: 2 });
    expect(editCopInput("900", "9000", 4, "insertText"))
      .toEqual({ raw: "9000", formatted: "9.000", caret: 5 });
    expect(editCopInput("90000", "090.000", 1, "insertText"))
      .toEqual({ raw: "90000", formatted: "90.000", caret: 0 });
  });

  it("lets backspace and delete cross a thousands separator", () => {
    expect(editCopInput("150000", "150000", 3, "deleteContentBackward"))
      .toEqual({ raw: "15000", formatted: "15.000", caret: 2 });
    expect(editCopInput("150000", "150000", 3, "deleteContentForward"))
      .toEqual({ raw: "15000", formatted: "15.000", caret: 4 });
  });

  it("can clear, replace or paste an amount", () => {
    expect(editCopInput("90000", "", 0, "deleteContentBackward"))
      .toEqual({ raw: "", formatted: "", caret: 0 });
    expect(editCopInput("90000", "$ 1.250.000", 11, "insertFromPaste"))
      .toEqual({ raw: "1250000", formatted: "1.250.000", caret: 9 });
    expect(editCopInput("90000", "-100", 4, "insertFromPaste")).toBeNull();
    expect(editCopInput("90000", "12.50", 5, "insertFromPaste")).toBeNull();
    expect(editCopInput("90000", "90.0.00", 5, "insertText", ".")).toBeNull();
    expect(editCopInput("90000", "9.000", 1, "deleteContentBackward"))
      .toEqual({ raw: "9000", formatted: "9.000", caret: 1 });
  });
});
