import continuity from "../modules/botto-continuity";
import files from "../modules/botto-files";
import haptics from "../modules/botto-haptics";
import push from "../modules/botto-push";
import richContent from "../modules/botto-rich-content";

test("all local Expo modules resolve through their Jest mocks", () => {
  for (const module of [continuity, files, haptics, push, richContent]) {
    expect(module).toBeDefined();
  }
});
