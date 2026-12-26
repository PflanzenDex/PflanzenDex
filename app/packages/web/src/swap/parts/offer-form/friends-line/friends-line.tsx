import { Suspense } from "react";
import { SharedLineText } from "@/social";

const LINE = "text-sm text-muted-foreground";

/**
 * What a friend reads of the offer: the one list of the page "Was Freunde sehen", the same as the payload (QG-D2, F-0268). The
 * line loads on its own (DS-08); until it arrives, a hidden line holds its place.
 */
export function OfferFriendsLine() {
  return (
    <Suspense
      fallback={
        <p className={LINE} aria-hidden="true">
          {" "}
        </p>
      }
    >
      <SharedLineText kind="offers" className={LINE} />
    </Suspense>
  );
}
