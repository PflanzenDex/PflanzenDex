import { useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { MoreHelp } from "@/shared/ui/more-help";
import { LayerPart } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { SIGN_IN, type ApiError } from "../../shared/data";
import { fetchExport, saveFile } from "../privacy-api";
import table from "./export-card.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

const ALERT =
  "rounded-lg border border-destructive p-3 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The export of all own data (US-ACC-04) as a row of "Meine Daten" that opens its layer (US-QS-15): one tap in the layer
 * prepares the archive and the browser saves it. The line says what the file holds (P-09), the rest is behind "Mehr
 * erfahren"; a photo that is missing from the store is named, never dropped (P-10).
 */
export function ExportCard(props: { api: string; token: Token }) {
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const busy = useRef(false);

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
    const missing = r.value.missingPhotos;
    setMessage(
      `${t("done")} ${
        missing > 0
          ? t(missing === 1 ? "photos.missing.one" : "photos.missing.other", { count: missing })
          : t("photos.complete")
      }`,
    );
  };

  return (
    <LayerPart
      id="export"
      title={t("title")}
      value={t("value")}
      primaryAction={
        <Button type="button" className="w-full" disabled={running} onClick={() => void download()}>
          {running ? t("running") : t("action")}
        </Button>
      }
    >
      <div className="flex min-w-0 flex-col gap-3">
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
      </div>
    </LayerPart>
  );
}
