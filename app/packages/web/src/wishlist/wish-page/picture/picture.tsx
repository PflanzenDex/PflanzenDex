import { useRef } from "react";
import type { Candidate } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button.with-write";
import { cn } from "@/shared/lib/utils";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { usePhotoViewer } from "@/shared/patterns/display/photo-viewer/photo-viewer.state";
import { useStoredPhoto, type PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { OutsideLinkText } from "@/shared/patterns/elements/outside-link-text/outside-link-text";
import { isPlainHttps } from "../../schemas";
import { SourceCredit } from "../source-credit/source-credit";
import { LargePicture } from "./large-picture/large-picture";
import table from "../../wishlist.de.json";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const t = texts(table);

const placeholder = "grid min-h-18 place-items-center rounded-lg bg-muted text-muted-foreground";

/**
 * The small picture next to the title (US-WUN-06): a 4:3 box of 128 x 96 CSS px in every state, so the page does not jump
 * when the picture arrives (SG-PHOTO-01; size a starting value, assumption). The 256 px thumbnail stays sharp at that size.
 */
const PICTURE_BOX = "aspect-[4/3] w-32 shrink-0 rounded-lg";

/** The loading status in the box: the box keeps its size at once; the status inside shows after the delay (DS-57, issue 1726). */
function PictureLoading() {
  return (
    <span className={cn(PICTURE_BOX, placeholder, "p-2 text-center text-sm")}>
      <DelayedSkeleton>
        <span role="status">{t("picture.loading")}</span>
      </DelayedSkeleton>
    </span>
  );
}

/**
 * The local copy (US-WUN-04): fetched with the token, so a viewer's browser never contacts a third-party host (P-05). The
 * card asks for the small thumbnail, not the full stored copy (NFR-12). A tap on the thumbnail opens the large view, the
 * full-screen viewer of the app, which asks for the full copy (US-WUN-06, US-QS-32, SG-PHOTO-05); when it closes, the focus
 * goes back to the picture. The viewer is an entry of the history, so Back closes it and a reload keeps it.
 */
export function StoredPicture(props: { c: Candidate; access: PhotoAccess; sourceLine: string }) {
  const { c, access, sourceLine } = props;
  const path = `/wishes/${encodeURIComponent(c.id)}/image`;
  const pictureRef = useRef<HTMLButtonElement>(null);
  const viewer = usePhotoViewer(`wish-${c.id}`);
  const state = useStoredPhoto(access, path, { size: "thumb" });
  // The loading status holds once shown (US-QS-14, D5, issue 1772); the picture waits for the hold.
  const loading = useHeldLoader(!state);
  if (loading) return <PictureLoading />;
  if (typeof state !== "string")
    return state ? (
      <span role="status" className={cn(PICTURE_BOX, placeholder, "p-2 text-center text-sm")}>
        {errorText(state.code)}
      </span>
    ) : (
      <PictureLoading />
    );
  return (
    <>
      <Button
        ref={pictureRef}
        type="button"
        variant="ghost"
        aria-haspopup="dialog"
        aria-label={t("picture.open", { title: c.title })}
        onClick={viewer.show}
        className={cn(PICTURE_BOX, "block overflow-hidden p-0")}
      >
        <img
          src={state}
          alt={t("picture.alt", { title: c.title })}
          className="block size-full object-cover"
        />
      </Button>
      {viewer.open && (
        <LargePicture
          access={access}
          path={path}
          title={c.title}
          sourceLine={sourceLine}
          opener={pictureRef}
          onClose={viewer.close}
        />
      )}
    </>
  );
}

/**
 * The picture of a candidate without a stored copy, as before: "Kein Bild", or the address, typed by a keeper, as a link
 * the viewer follows on purpose. Loading it would make every viewer's browser contact a third-party host (IP address,
 * browser, referrer) and breaks P-05. "Bild sichern" fetches a copy from Wikimedia Commons with its license; the server
 * refuses everything else with a clear text.
 */
export function Picture(props: {
  c: Candidate;
  onStoreImage: ((c: Candidate) => void) | undefined;
  busy: boolean;
}) {
  const { c, onStoreImage } = props;
  const image = c.image;
  if (!image || !isPlainHttps(image.url))
    return <span className={placeholder}>{t("picture.none")}</span>;
  return (
    <TextPair as="figure">
      <span className={placeholder}>
        <a
          href={image.url}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="inline-flex min-h-[44px] items-center p-3 text-center text-primary underline decoration-2 underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <OutsideLinkText text={t("picture.external")} />
        </a>
      </span>
      <figcaption>
        <SourceCredit image={image} />
      </figcaption>
      {onStoreImage && (
        <Button
          type="button"
          variant="plain"
          size="touch"
          writing={props.busy}
          aria-label={t("picture.storeLabel", { title: c.title })}
          onClick={() => onStoreImage(c)}
        >
          {t("picture.store")}
        </Button>
      )}
    </TextPair>
  );
}
