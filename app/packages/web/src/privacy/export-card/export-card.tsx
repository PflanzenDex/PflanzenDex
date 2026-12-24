import { useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { MoreHelp } from "@/shared/ui/more-help";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { LayerPart } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { layerOpenerId, useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { SIGN_IN, type ApiError } from "../../shared/data";
import { fetchExport, saveFile } from "../privacy-api";
import table from "./export-card.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

const ALERT =
  "rounded-lg border border-destructive p-3 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The sentence of the result (Q-155, P-10): the count of photos in the archive and, if any, those the store lacks. */
function resultText(photos: number, missing: number): string {
  const done = photos > 0 ? t("done", { count: photos }) : t("done.none");
  if (missing === 0) return done;
  return `${done} ${t(missing === 1 ? "photos.missing.one" : "photos.missing.other", { count: missing })}`;
}

/** The row that opens the layer of the download: a row of the list "Daten und Datenschutz", not a card (SG-SHAPE-03). */
function ExportOpener() {
  const { open, openLayer } = useLayer("export");
  return (
    <GroupedRow
      id={layerOpenerId("export")}
      haspopup="dialog"
      expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
      title={t("title")}
      meta={t("value")}
    />
  );
}

/**
 * The export of all own data (US-ACC-04) as a row of "Daten und Datenschutz" that opens its layer (US-QS-15): one tap in the
 * layer prepares the archive and the browser saves it. The line says what the file holds (P-09), the rest is behind "Mehr
 * erfahren". The result names the count of photos (Q-155); a photo that is missing from the store is named, never dropped
 * (P-10). Once the archive is saved, the result takes the place of the button: no second download is offered.
 */
export function ExportCard(props: { api: string; token: Token }) {
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const busy = useRef(false);
  const announce = useAnnounce()?.announce;

  const download = async () => {
    if (busy.current) return;
    busy.current = true;
    setRunning(true);
    setMessage(null);
    const access = await props.token();
    const r = access
      ? await fetchExport(props.api, access)
      : { ok: false as const, error: SIGN_IN };
    busy.current = false;
    setRunning(false);
    setError(r.ok ? null : r.error);
    if (!r.ok) return;
    saveFile(r.value.blob, "pflanzendex-export.zip");
    const text = resultText(r.value.photos, r.value.missingPhotos);
    setMessage(text);
    announce?.(text);
  };

  return (
    <LayerPart
      id="export"
      title={t("title")}
      opener={<ExportOpener />}
      primaryAction={
        message === null ? (
          <Button
            type="button"
            pending={running}
            pendingLabel={t("running")}
            {...(running ? {} : { "aria-label": t("actionName") })}
            onClick={() => void download()}
          >
            {t("action")}
          </Button>
        ) : undefined
      }
    >
      <Stack>
        <MoreHelp more={t("more")}>{t("line")}</MoreHelp>
        {error && (
          <p role="alert" className={ALERT}>
            {error.code === "network.not_reachable" ? error.text : errorText(error.code)}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-lg border border-border p-3">
            {message}
          </p>
        )}
      </Stack>
    </LayerPart>
  );
}
