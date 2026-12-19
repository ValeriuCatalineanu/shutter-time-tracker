import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildXml, exifFrom, expStr, fmt, framesToBatch, groups, lab, parseTime, parseXml, toCsv, totals } from "@/lib/shutter";

const fx = (f: string) => path.join(__dirname, "fixtures", f);
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe("parseTime", () => {
  it("reads fractions, decimals, seconds and minutes", () => {
    expect(parseTime("1/250")).toBeCloseTo(0.004);
    expect(parseTime("30/1")).toBe(30);
    expect(parseTime('2.5"')).toBe(2.5);
    expect(parseTime("2:30")).toBe(150);
    expect(parseTime("abc")).toBeNaN();
  });
});

describe("labels", () => {
  it("formats speeds and durations", () => {
    expect(lab(1 / 250)).toBe("1/250");
    expect(lab(0.5)).toBe('0.5"');
    expect(lab(30)).toBe('30"');
    expect(fmt(75.88)).toBe("1 min 15.9 s");
  });
});

describe("parseXml", () => {
  it("reads exiftool -X output with one frame per photo", () => {
    const r = parseXml(fs.readFileSync(fx("all.xml"), "utf8"), "all.xml");
    expect(r.frames.map((f) => +f.t.toPrecision(4))).toEqual([0.004, 0.03333, 30, 0.5, 0.06667, 0.001563, 2.5]);
  });
  it("reads Lightroom-style attribute XMP", () => {
    const r = parseXml(fs.readFileSync(fx("lr.xmp"), "utf8"), "lr.xmp");
    expect(r.frames).toHaveLength(1);
    expect(r.frames[0].t).toBeCloseTo(0.004);
    expect(r.frames[0].model).toBe("Z 6");
  });
  it("converts APEX ShutterSpeedValue", () => {
    const r = parseXml(fs.readFileSync(fx("apex.xmp"), "utf8"), "apex.xmp");
    expect(r.frames[0].t).toBeCloseTo(0.004, 4);
  });
});

describe("exifFrom", () => {
  const cases: [string, string, string | undefined][] = [
    ["a.tif", "1/640", "Test Cam"],
    ["b.tif", "2.5", undefined],
    ["img1.jpg", "1/30", "X"],
    ["img4.jpg", "1/15", undefined],
    ["fake.cr3", "2.5", undefined],
  ];
  for (const [f, exp, model] of cases) {
    it(`reads ${f}`, () => {
      const r = exifFrom(ab(fs.readFileSync(fx(f))));
      expect(r && expStr(r)).toBe(exp);
      expect(r?.model).toBe(model);
    });
  }
  // Optional: real raw files. Set RAW_DIR to a folder of raws plus a expected.json {"file": "1/250"}.
  const dir = process.env.RAW_DIR;
  it.runIf(!!dir)("reads real raw files", () => {
    const expected = JSON.parse(fs.readFileSync(path.join(dir!, "expected.json"), "utf8")) as Record<string, string>;
    for (const [f, exp] of Object.entries(expected)) {
      const b = fs.readFileSync(path.join(dir!, f)).subarray(0, 512 * 1024);
      const r = exifFrom(ab(b));
      expect(r && expStr(r), f).toBe(exp);
    }
  });
});

describe("batches", () => {
  it("round-trips scanned photos through XML and skips duplicates", () => {
    const rows = ["a.tif", "img1.jpg"].map((f) => ({ p: "shoot/" + f, r: exifFrom(ab(fs.readFileSync(fx(f))))! }));
    const xml = buildXml(rows);
    const { frames } = parseXml(xml, "gen.xml");
    const seen = new Set<string>();
    const first = framesToBatch(frames, seen, "scan", "gen.xml");
    expect(first.batch?.keys).toHaveLength(2);
    expect(framesToBatch(frames, seen, "scan", "gen.xml")).toMatchObject({ batch: null, dup: 2 });
    const b = first.batch!;
    expect(totals([b]).n).toBe(2);
    expect(groups([b], "cam").map((g) => g.key).sort()).toEqual(["Test Cam", "X"]);
    expect(toCsv([b])).toContain("Camera,Test Cam,1,");
  });
});
