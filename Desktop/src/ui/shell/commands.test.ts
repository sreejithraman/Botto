import { describe, expect, test } from "vitest";

import { shellCommands } from "./commands.ts";

describe("the app's commands for the shell", () => {
  test("reach every listener until it stops", () => {
    const commands = shellCommands();
    const heard: string[] = [];
    const stop = commands.listen((command) => heard.push(command));
    commands.send("new-space");
    stop();
    commands.send("new-space");
    expect(heard).toEqual(["new-space"]);
  });

  test("keep one sent before anyone listens for the first listener", () => {
    const commands = shellCommands();
    commands.send("new-space");
    const first: string[] = [];
    const second: string[] = [];
    commands.listen((command) => first.push(command));
    commands.listen((command) => second.push(command));
    expect(first).toEqual(["new-space"]);
    expect(second).toEqual([]);
  });
});
