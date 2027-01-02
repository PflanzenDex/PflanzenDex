import { useLayoutEffect, type CSSProperties, type ReactNode } from "react";
import type { Decorator } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";

/** The tab bar of the app on a phone, which a phone frame does not build. */
const TAB_BAR = "58px";

/**
 * The page frame of the phone, as `AppShell` builds it (US-QS-32, DS-58): the shell and `main` with its padding. The page
 * flows in it and scrolls as one view under the bars; a story of a swipe deck judges in it that the page does not scroll.
 * `width` is the width of the phone the story shows (360 or 393 px): the frame has it whatever the window is, so a run that
 * does not apply the viewport of the story (the conformance opens every story in a window of 360 px) lays the page out at the
 * width the story names. The widths stay below the first breakpoint (`md`, 768 px), so the layout at that width in a narrower
 * window is the one of a window of that width. `app` keeps the room of the tab bar below; `top` stands above `main`.
 */
export function PhoneFrame(props: {
  children: ReactNode;
  width?: number | undefined;
  app?: boolean | undefined;
  top?: ReactNode;
}) {
  const style: Record<string, string | number> = {};
  if (props.width !== undefined) style.width = props.width;
  if (props.app === true) style["--bar-height"] = TAB_BAR;
  return (
    <div
      data-page-frame=""
      style={style as CSSProperties}
      className="mx-auto flex min-h-dvh w-full max-w-480 flex-col overflow-x-clip bg-background text-foreground lg:flex-row"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        {props.top}
        <main className="flex-1 px-4 pb-4 pt-4 md:px-6 md:pb-6 md:pt-6 xl:px-10 tall-window:pb-[var(--bar-reserve,calc(5rem+env(safe-area-inset-bottom)))]">
          <div className="mx-auto w-full max-w-180">
            <div className="flex min-w-0 flex-col">{props.children}</div>
          </div>
        </main>
      </div>
    </div>
  );
}

/** Router of a story: a MemoryRouter at the address of the story's `path` parameter (default "/"). Layer-neutral. */
export const withRouter: Decorator = (Story, ctx) => (
  <MemoryRouter initialEntries={[String(ctx.parameters["path"] ?? "/")]}>
    <Story />
  </MemoryRouter>
);

/**
 * The text size of a phone set to 200 %: the same rule as the one-screen gate (`html { font-size: 200% !important }`), set
 * while the story shows and taken away with it.
 */
export const withText200: Decorator = (Story) => {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("font-size", "200%", "important");
    return () => {
      root.style.removeProperty("font-size");
    };
  }, []);
  return <Story />;
};
