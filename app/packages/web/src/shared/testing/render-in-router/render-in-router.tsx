import type { ReactElement, ReactNode } from "react";
import { render as renderTree, type RenderOptions } from "@testing-library/react";
import { MemoryRouter } from "react-router";

/**
 * Renders in a memory router, for a component that opens a page or a layer (`useOpenPage`): the page lives in the address
 * (US-QS-22, US-QS-32). The router is the wrapper, so `rerender` keeps it and its history. `url` is the first address.
 */
export function renderInRouter(
  ui: ReactElement,
  options: Omit<RenderOptions, "wrapper"> & { url?: string } = {},
) {
  const { url = "/", ...rest } = options;
  const Wrapper = (props: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[url]}>{props.children}</MemoryRouter>
  );
  return renderTree(ui, { ...rest, wrapper: Wrapper });
}
