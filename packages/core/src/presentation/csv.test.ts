import { expect, test } from "vitest";

import { csvRows } from "./csv.ts";

test("CSV rows keep quoted separators, quotes and line breaks", () => {
  expect(csvRows('Item,Price\r\n"Oak, butcher block",54\n"Say ""hi""","a\nb"\n')).toEqual([
    ["Item", "Price"],
    ["Oak, butcher block", "54"],
    ['Say "hi"', "a\nb"],
  ]);
  expect(csvRows("a\tb\n1\t2", "\t")).toEqual([
    ["a", "b"],
    ["1", "2"],
  ]);
  expect(csvRows("")).toEqual([]);
});
