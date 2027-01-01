import { MEDIA_LIMITS } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import { createWikimediaDownload } from "./wish-image";

const URL_OK = "https://upload.wikimedia.org/wikipedia/commons/a/ab/leaf.jpg";
const CHUNK = new Uint8Array(1024 * 1024);

/** A body of 1 MiB chunks that never ends; `cancelled` records whether the reader gave it up. */
function endless() {
  const state = { cancelled: false, pulled: 0 };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      state.pulled += 1;
      controller.enqueue(CHUNK);
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { body, state };
}

function downloadWith(res: Response) {
  const fetchMock = (async () => res) as unknown as typeof fetch;
  return createWikimediaDownload({ fetch: fetchMock, userAgent: "test" }).get(URL_OK);
}

describe("NFR-12 the wish picture download reads its body as a stream, capped at the upload limit", () => {
  it("NFR-12 a body that never ends and has no Content-Length is cut at the limit and cancelled", async () => {
    const { body, state } = endless();
    const result = await downloadWith(new Response(body, { status: 200 }));
    expect(result).toMatchObject({ ok: false, error: { code: "media.too_large" } });
    expect(state.cancelled).toBe(true);
    // The read stops once it passes the limit: at most a few chunks past 15 MiB are ever pulled.
    expect(state.pulled).toBeLessThanOrEqual(MEDIA_LIMITS.uploadMaxBytes / CHUNK.byteLength + 2);
  });

  it("NFR-12 a body that outruns a lying Content-Length is cut at the limit and cancelled", async () => {
    const { body, state } = endless();
    const result = await downloadWith(
      new Response(body, { status: 200, headers: { "content-length": "10" } }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "media.too_large" } });
    expect(state.cancelled).toBe(true);
  });

  it("NFR-12 an announced length above the limit is refused and its body is cancelled unread", async () => {
    const { body, state } = endless();
    const announced = String(MEDIA_LIMITS.uploadMaxBytes + 1);
    const result = await downloadWith(
      new Response(body, { status: 200, headers: { "content-length": announced } }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "media.too_large" } });
    expect(state.cancelled).toBe(true);
    // A stream fills one chunk before the first read; the refused body is never read beyond that prefill.
    expect(state.pulled).toBeLessThanOrEqual(1);
  });

  it("NFR-12 a 404 keeps wish.image_not_found and cancels the body", async () => {
    const { body, state } = endless();
    const result = await downloadWith(new Response(body, { status: 404 }));
    expect(result).toMatchObject({ ok: false, error: { code: "wish.image_not_found" } });
    expect(state.cancelled).toBe(true);
  });

  it("NFR-12 a server error keeps source.unavailable and cancels the body", async () => {
    const { body, state } = endless();
    const result = await downloadWith(new Response(body, { status: 500 }));
    expect(result).toMatchObject({ ok: false, error: { code: "source.unavailable" } });
    expect(state.cancelled).toBe(true);
  });

  it("NFR-12 a small image is returned whole, with its content type", async () => {
    const small = new Uint8Array([1, 2, 3, 4]);
    const result = await downloadWith(
      new Response(small, { status: 200, headers: { "content-type": "image/jpeg" } }),
    );
    expect(result).toMatchObject({ ok: true, value: { contentType: "image/jpeg" } });
    expect(result.ok && Array.from(result.value.bytes)).toEqual([1, 2, 3, 4]);
  });
});
