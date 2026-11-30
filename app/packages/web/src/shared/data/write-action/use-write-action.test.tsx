// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { appendKey, forgetRepeatKeys } from "../index";
import { useWriteAction, type WriteSay } from "./use-write-action";

afterEach(() => {
  cleanup();
  forgetRepeatKeys();
});

const refuse = (code: string) => async () => ({
  ok: false as const,
  error: { code, text: "raw server text" },
});

function Probe(props: {
  say: WriteSay;
  send: Parameters<ReturnType<typeof useWriteAction>["run"]>[0];
}) {
  const write = useWriteAction(
    async () => "tok",
    () => undefined,
    props.say,
  );
  return (
    <>
      <button
        type="button"
        onClick={() =>
          void write.run(props.send, "Gesichert.", { target: "probe", action: "save" })
        }
      >
        Schreiben
      </button>
      {write.error && (
        <p role="alert">
          {write.error.code}
          <RefusalClose error={write.error} />
        </p>
      )}
    </>
  );
}

describe("US-QS-32 · a refusal of a write is never a toast (SG-FEED-01, P-10)", () => {
  it("US-QS-32 · a refusal tells `say` only that it was refused, shows no toast, and stays in `error` for the control to show in place", async () => {
    const say = vi.fn();
    render(<Probe say={say} send={refuse("server.unexpected")} />);
    await userEvent.click(screen.getByRole("button", { name: "Schreiben" }));
    expect((await screen.findByRole("alert")).textContent).toContain("server.unexpected");
    // `say` hears the generic German text with the kind, never the raw server text.
    expect(say).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledWith(
      "Das hat nicht geklappt. Bitte versuche es noch einmal.",
      "error",
    );
    // The toast viewport of the test wrapper stays empty.
    expect(document.querySelector('[aria-live="assertive"]')?.textContent ?? "").toBe("");
    expect(screen.queryByRole("button", { name: "Meldung schließen" })).toBeNull();
  });

  it("US-QS-32 · a success is said once as its text and shows no refusal", async () => {
    const say = vi.fn();
    render(<Probe say={say} send={async () => ({ ok: true as const, value: {} })} />);
    await userEvent.click(screen.getByRole("button", { name: "Schreiben" }));
    await vi.waitFor(() => expect(say).toHaveBeenCalledWith("Gesichert."));
    expect(say).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("US-QS-03 · the key conflict of a write is freed by the notice in place", () => {
  it("US-QS-03 · P-10 the key of a conflict stays held until its notice is dismissed: then the next tap sends a fresh key", async () => {
    const keys: string[] = [];
    const conflict = async (_token: string, options: { key: string }) => {
      keys.push(options.key);
      return { ok: false as const, error: { code: "idempotency.key_conflict", text: "x" } };
    };
    function Page() {
      const write = useWriteAction(
        async () => "tok",
        () => undefined,
      );
      return (
        <>
          <button
            type="button"
            onClick={() =>
              void write.run(conflict, "Gesichert.", appendKey("specimen", "t1", "note"))
            }
          >
            Schreiben
          </button>
          {write.error && <RefusalClose error={write.error} />}
        </>
      );
    }
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "Schreiben" }));
    const close = await screen.findByRole("button", { name: "Hinweis schließen" });
    // The key is held while the notice stands: the same key is sent again.
    await userEvent.click(screen.getByRole("button", { name: "Schreiben" }));
    expect(keys[1]).toBe(keys[0]);
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis schließen" }));
    expect(close.isConnected).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Schreiben" }));
    expect(keys[2]).not.toBe(keys[0]);
  });
});
