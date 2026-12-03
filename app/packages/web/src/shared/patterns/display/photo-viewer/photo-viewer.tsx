import type { CSSProperties, RefObject } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./photo-viewer.de.json";
import { useSwipeDown } from "./photo-viewer.swipe";

const t = texts(table);

type PhotoViewerProps = {
  open: boolean;
  /** The picture: an object URL of a private photo (P-05). */
  src: string;
  /** The alt text of the photo; it names the dialog too, so the photo keeps its description (1.1.1). */
  alt: string;
  /** The control that opened the viewer: it takes the focus back when the viewer closes, also where a tap does not focus a button. */
  opener: RefObject<HTMLElement | null>;
  /** Called by the close control, Escape and the swipe down; the owner of the open state closes it (`usePhotoViewer`). */
  onClose: () => void;
};

/**
 * The viewer of a photo, full screen inside the app (US-QS-32, SG-PHOTO-05, F-0045): a dark backdrop that reads the same in
 * light and dark (`bg-viewer`), the photo fitted to the window, and a close control of 44 px. Escape, the close control, the
 * swipe down and Back (`usePhotoViewer`) close it. A modal dialog: the focus moves to the close control and is trapped, and
 * it returns to the opener. The photo needs no animation, so there is none to reduce; the spring-back of a short swipe runs
 * on the motion token, which is 0 ms under reduced motion.
 */
export function PhotoViewer({ open, src, alt, opener, onClose }: PhotoViewerProps) {
  const swipe = useSwipeDown(onClose);
  // The drag reaches the CSS as variables (DS-32): the photo moves by `--drag`, and the backdrop fades by `--dim`.
  const drag = {
    "--drag": `${swipe.offset}px`,
    "--dim": 1 - Math.min(swipe.offset / 400, 0.5),
  } as CSSProperties;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col bg-viewer text-viewer-foreground opacity-(--dim) focus-visible:outline-none"
          style={drag}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement)
              .querySelector<HTMLElement>("[data-photo-close]")
              ?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
        >
          <DialogPrimitive.Title className="sr-only">{alt}</DialogPrimitive.Title>
          <DialogPrimitive.Close
            data-photo-close=""
            aria-label={t("close")}
            className="absolute right-2 top-[max(0.5rem,env(safe-area-inset-top))] z-10 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-pill bg-viewer-foreground/15 text-viewer-foreground forced-colors:border forced-colors:border-[color:ButtonText] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-viewer-foreground"
          >
            <X aria-hidden="true" className="size-5" />
          </DialogPrimitive.Close>
          <div
            data-photo-viewer-surface=""
            className="flex min-h-0 flex-1 touch-none items-center justify-center p-4 pt-16"
            {...swipe.handlers}
          >
            <img
              src={src}
              alt={alt}
              draggable={false}
              className={cn(
                "max-h-full max-w-full translate-y-(--drag) select-none object-contain",
                !swipe.dragging &&
                  "transition-transform duration-(--motion-fast) ease-(--ease-enter) motion-reduce:transition-none",
              )}
            />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
