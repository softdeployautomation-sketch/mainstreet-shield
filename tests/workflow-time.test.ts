import { describe, it } from "node:test";
import assert from "node:assert";
import {
  describeCron,
  formatTime12,
  parseTimeToHHMM,
  timeTo12,
} from "../lib/workflows/cron";

describe("workflow time helpers (12-hour clock)", () => {
  it("formats 24h hours as 12-hour AM/PM", () => {
    assert.equal(formatTime12(0, 10), "12:10 AM");
    assert.equal(formatTime12(12, 10), "12:10 PM");
    assert.equal(formatTime12(13, 5), "1:05 PM");
    assert.equal(formatTime12(23, 25), "11:25 PM");
  });

  it("parses 12-hour times with optional minutes and am/pm", () => {
    assert.deepEqual(parseTimeToHHMM("12:10 PM"), { hours: 12, minutes: 10 });
    assert.deepEqual(parseTimeToHHMM("12:00 AM"), { hours: 0, minutes: 0 });
    assert.deepEqual(parseTimeToHHMM("1:05 pm"), { hours: 13, minutes: 5 });
    assert.deepEqual(parseTimeToHHMM("1 PM"), { hours: 13, minutes: 0 });
    assert.deepEqual(parseTimeToHHMM("12:10pm"), { hours: 12, minutes: 10 });
  });

  it("parses 24-hour times", () => {
    assert.deepEqual(parseTimeToHHMM("00:10"), { hours: 0, minutes: 10 });
    assert.deepEqual(parseTimeToHHMM("9:05"), { hours: 9, minutes: 5 });
    assert.deepEqual(parseTimeToHHMM("23:59"), { hours: 23, minutes: 59 });
  });

  it("rejects invalid times", () => {
    assert.equal(parseTimeToHHMM("24:00"), null);
    assert.equal(parseTimeToHHMM("12:60"), null);
    assert.equal(parseTimeToHHMM("13:00 PM"), null);
    assert.equal(parseTimeToHHMM("noon"), null);
    assert.equal(parseTimeToHHMM(""), null);
  });

  it("converts a time string to a 12-hour display string", () => {
    assert.equal(timeTo12("12:10"), "12:10 PM");
    assert.equal(timeTo12("00:10"), "12:10 AM");
    assert.equal(timeTo12("nope"), null);
  });

  it("describes daily crons on a 12-hour clock", () => {
    assert.equal(describeCron("10 12 * * *"), "Daily at 12:10 PM");
    assert.equal(describeCron("10 0 * * *"), "Daily at 12:10 AM");
    assert.equal(describeCron("25 14 * * *"), "Daily at 2:25 PM");
  });
});
