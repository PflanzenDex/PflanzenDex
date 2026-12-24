import { useRef } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { PhotoViewer } from "@/shared/patterns/display/photo-viewer/photo-viewer";
import { usePhotoViewer } from "@/shared/patterns/display/photo-viewer/photo-viewer.state";
import { useStoredPhoto, type PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { dateText } from "../../model/text";
import { Quiet } from "../parts/parts";
import table from "./photo.de.json";

const t = texts(table);

/**
 * The latest photo (US-WAC-05): private, fetched with the token and shown from an object URL (P-05, P-10). A tap opens it in
 * the full-screen viewer of the app, never in a new tab (US-QS-32, SG-PHOTO-05, F-0045).
 */
export function Photo({
  card,
  access,
  compact = false,
}: {
  /** The plant's card, or an archived plant's entry: only what the photo needs. */
  card: Pick<SpecimenCard, "id" | "name" | "photo">;
  access: PhotoAccess;
  /** A small 4:3 box beside the facts instead of the full-width picture, so the overview fits one screen (US-QS-23, SG-PHOTO-01). */
  compact?: boolean;
}) {
  const state = useStoredPhoto(access, card.photo?.url);
  // The picture is not there yet: its text holds once shown (D5), and the picture waits for the hold.
  const loading = useHeldLoader(card.photo !== undefined && !state);
  const opener = useRef<HTMLButtonElement>(null);
  const viewer = usePhotoViewer(`photo-${card.id}`);
  if (!card.photo) {
    return (
      <div
        className={cn(
          "grid place-items-center rounded-lg border border-dashed border-border text-center text-muted-foreground",
          compact ? "aspect-[4/3] w-20 shrink-0 p-1 text-sm" : "min-h-[72px]",
        )}
      >
        <span>{t("none")}</span>
      </div>
    );
  }
  const waiting = <DelayedSkeleton>{t("loading")}</DelayedSkeleton>;
  if (loading) return <Quiet>{waiting}</Quiet>;
  if (typeof state !== "string") return <Quiet>{state ? refusalText(state) : waiting}</Quiet>;
  const alt = t("alt", { name: card.name, date: dateText(card.photo.date) });
  return (
    <>
      <Button
        ref={opener}
        {...viewer.thumb}
        type="button"
        variant="ghost"
        size="icon"
        aria-haspopup="dialog"
        aria-label={t("open", { name: card.name })}
        onClick={viewer.show}
        className={cn(
          "block overflow-hidden rounded-lg bg-background p-0",
          "aspect-[4/3]",
          compact ? "w-20 shrink-0" : "w-full",
        )}
      >
        <img className="block size-full object-cover" src={state} alt={alt} />
      </Button>
      <PhotoViewer
        open={viewer.open}
        src={state}
        alt={alt}
        opener={opener}
        onClose={viewer.close}
      />
    </>
  );
}
