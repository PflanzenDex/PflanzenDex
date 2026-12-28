import { describe, expect, it } from "vitest";
import {
  measurementRecordSchema,
  monitoringWaterSchema,
  writeInputSchema,
} from "@pflanzendex/core";

type InputJson = { properties: Record<string, unknown>; required: string[] };

describe("US-WAC-01 FR-KI-17 FR-BES-22 record_measurement tool schema", () => {
  it("FR-KI-17 the measurement's schema: the specimen by reference, the operation's fields, no internal ids", () => {
    const json = writeInputSchema("record_measurement", measurementRecordSchema) as InputJson;
    expect(Object.keys(json.properties)).toEqual([
      "specimen",
      "timeZone",
      "date",
      "value",
      "quality",
      "note",
      "qualityJudgedByAi",
    ]);
    expect(json.required).toEqual(["specimen", "timeZone", "value"]);
    expect(json.properties["qualityJudgedByAi"]).toEqual({ type: ["boolean", "null"] });
  });
});

describe("US-MON-05 FR-KI-17 record_watering tool schema", () => {
  it("FR-KI-17 the watering's schema: a list of references bounded as the operation's list (1 to 100)", () => {
    const json = writeInputSchema("record_watering", monitoringWaterSchema) as InputJson;
    expect(json.properties["specimens"]).toMatchObject({
      type: "array",
      items: { type: "string" },
      minItems: 1,
      maxItems: 100,
    });
    expect(json.required).toEqual(["specimens", "timeZone"]);
  });

  it("US-KI-14 the watering's tool schema does not expose a date: the draft's day is the day it was sent, never an argument", () => {
    const json = writeInputSchema("record_watering", monitoringWaterSchema) as InputJson;
    expect(Object.keys(json.properties).sort()).toEqual(["specimens", "timeZone"]);
    expect(json.properties).not.toHaveProperty("date");
  });
});
