import { useEffect, useState } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextList } from "@/shared/patterns/layout/text-list/text-list";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { copyText } from "@/shared/platform/browser/clipboard";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../ai.de.json";

const ui = texts(table);

/** How long the button reads "Adresse kopiert" (about 3 s, F-0301, US-QS-32). */
const COPIED_MS = 3_000;

/**
 * The filled group of the steps (US-QS-32, SG-SHAPE-03, SG-SHAPE-08): 12 px on every side with the border inside it. On a
 * surface that is a card already (`flat`) it has no frame and no padding of its own (SG-SHAPE-06).
 */
const GROUP =
  "border-transparent bg-card text-card-foreground not-flat:rounded-card not-flat:border not-flat:p-[calc(--spacing(3)-1px)] forced-colors:border-[CanvasText]";

/**
 * How to connect an AI client: the address of the interface and the steps (US-KI-07). The copy button shows its result in
 * place (F-0301, US-QS-32): "Adresse kopiert" for about 3 s, and the text is announced. A refused copy shows the error
 * notice under the button, so the keeper copies the address by hand (P-10).
 */
export function HowTo({ address }: { address: string }) {
  // `ok` of the last try; `null` before any try. A new object per try restarts the timer.
  const [copy, setCopy] = useState<{ ok: boolean } | null>(null);
  const announce = useAnnounce();
  useEffect(() => {
    if (copy?.ok !== true) return;
    const timer = setTimeout(() => setCopy(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copy]);
  const tryCopy = async () => {
    const ok = await copyText(address);
    setCopy({ ok });
    if (ok) announce?.announce(ui("howTo.copiedSaid"));
  };
  return (
    <div className={GROUP}>
      <Stack dense>
        <TextList kind="numbered">
          <li>
            {ui("howTo.add")} <code className="break-all">{address}</code>
          </li>
          <li>{ui("howTo.signIn")}</li>
          <li>{ui("howTo.rights")}</li>
        </TextList>
        <p className="m-0 text-sm text-muted-foreground">{ui("howTo.important")}</p>
        <Button variant="secondary" size="sm" className="self-start" onClick={() => void tryCopy()}>
          {copy?.ok ? ui("howTo.copied") : ui("howTo.copy")}
        </Button>
        {copy?.ok === false ? <Banner variant="error">{ui("howTo.copyFailed")}</Banner> : null}
      </Stack>
    </div>
  );
}
