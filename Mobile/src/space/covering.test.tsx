import { act, render } from "@testing-library/react-native";
import { useState } from "react";
import { Text } from "react-native";
import { CoveringProvider, useCovered, useCovering } from "./covering";

function Sheet({ open }: { open: boolean }) {
  useCovering(open);
  return null;
}

function Page({ sheets }: { sheets: readonly boolean[] }) {
  const covered = useCovered();
  return <>{sheets.map((open, index) => <Sheet key={index} open={open} />)}<Text>{covered ? "covered" : "clear"}</Text></>;
}

test("the Space stays covered until every open sheet closes or unmounts", async () => {
  let show!: (sheets: readonly boolean[]) => void;
  function Host() {
    const [sheets, setSheets] = useState<readonly boolean[]>([false, false]);
    show = setSheets;
    return <CoveringProvider><Page sheets={sheets} /></CoveringProvider>;
  }
  const view = await render(<Host />);
  expect(view.getByText("clear")).toBeVisible();
  await act(() => show([true, true]));
  expect(view.getByText("covered")).toBeVisible();
  await act(() => show([false, true]));
  expect(view.getByText("covered")).toBeVisible();
  await act(() => show([false]));
  expect(view.getByText("clear")).toBeVisible();
});

test("a sheet outside a Space covers nothing", async () => {
  const view = await render(<Sheet open />);
  expect(view.toJSON()).toBeNull();
});
