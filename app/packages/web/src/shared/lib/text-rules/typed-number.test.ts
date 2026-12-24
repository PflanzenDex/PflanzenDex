import { describe, expect, it } from "vitest";
import { editGrouped, groupNumber, parseNumber, parseWhole, ungroupNumber } from "./typed-number";

describe("SG-FMT-02 a typed number is read the German way (issue 1961)", () => {
  it.each([
    ["1.500", 1500],
    ["1,5", 1.5],
    ["1.5", 1.5],
    ["0.500", 0.5],
    ["1.234,5", 1234.5],
    ["1234.50", 1234.5],
    ["110.000", 110000],
    [" 7 ", 7],
    ["-2,5", -2.5],
  ])("SG-FMT-02 reads %j as %j", (text, n) => {
    expect(parseNumber(text)).toBe(n);
  });

  it.each(["", "abc", "1.50.0", "1,5,0", "1 500", "1.500.00", "0x10", "1e3"])(
    "SG-FMT-02 reads %j as no number",
    (text) => {
      expect(parseNumber(text)).toBeNaN();
    },
  );

  it.each([
    ["1500", 1500],
    ["1.500", 1500],
    ["5.000", 5000],
    ["0", 0],
  ])("SG-FMT-02 reads the whole number %j as %j", (text, n) => {
    expect(parseWhole(text)).toBe(n);
  });

  it.each(["1,5", "1.5", "15.00", "1.500,0", "-3", ""])(
    "SG-FMT-02 takes %j for no whole number, never for another one",
    (text) => {
      expect(parseWhole(text)).toBeNaN();
    },
  );

  it.each([
    ["15000", "15.000"],
    ["15.000", "15.000"],
    ["1234,5", "1.234,5"],
    ["1234,50", "1.234,50"],
    ["1234.50", "1.234,50"],
    ["001500", "1.500"],
    ["-12345", "-12.345"],
    ["1234567", "1.234.567"],
    ["999", "999"],
    ["1,5", "1,5"],
    ["1.5", "1.5"],
    ["abc", "abc"],
    ["", ""],
  ])("SG-FMT-02 shows %j as %j once the field is left", (text, shown) => {
    expect(groupNumber(text)).toBe(shown);
  });

  it.each([
    ["15.000", "15.00", "1500"],
    ["15.000", "15.0000", "150000"],
    ["15.000", "115.000", "115000"],
    ["15.000", "15000", "15000"],
    ["15.000", "", ""],
    ["15.000", "2", "2"],
    ["1.500", "1.500,", "1500,"],
    ["1.234,50", "1.234,5", "1234,5"],
    ["1,5", "1,50", "1,50"],
    ["1.5", "1.50", "1.50"],
    ["999", "999.", "999."],
  ])("SG-FMT-02 an edit of %j to %j reads %j", (before, after, edited) => {
    expect(editGrouped(before, after)).toBe(edited);
  });

  it("SG-FMT-02 takes the points out of a grouped number and leaves other text alone", () => {
    expect(ungroupNumber("15.000")).toBe("15000");
    expect(ungroupNumber("1.5")).toBe("1.5");
    expect(ungroupNumber("abc")).toBe("abc");
  });
});
