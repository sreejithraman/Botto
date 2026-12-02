import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// The SwiftUI renderer is frozen. Keep a second oracle alongside the WebKit
// behavior tests: overlapping defenses can mask the removal of any one layer.
const app = join(__dirname, "../../../App");
const ios = join(__dirname, "ios");

test.each(["RichContentRenderer", "RichContentDocument", "DiagramSnapshot", "DiagramImageView"])(
  "ships the frozen %s implementation", (name) => {
    const original = readFileSync(join(app, "Views/RichContent", name + ".swift"), "utf8");
    expect(readFileSync(join(ios, "Renderer", name + ".swift"), "utf8")).toBe(original.replace("import BottoCore\n", ""));
  },
);

test.each(readdirSync(join(app, "Resources/RichContent")))("bundles identical %s bytes", (name) => {
  expect(readFileSync(join(ios, "RichContent", name)).equals(readFileSync(join(app, "Resources/RichContent", name)))).toBe(true);
});
