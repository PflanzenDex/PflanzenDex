import { cn } from "@/shared/lib/utils";
import table from "./family-motif.json";

/** The markup of the drawings. These are files of this repository, never text of a keeper or a server. */
const drawings = import.meta.glob<string>("./motifs/*.svg", {
  eager: true,
  query: "?raw",
  import: "default",
});

const families: Readonly<Record<string, string>> = table.families;

/** The motif of a plant family (FR-POK-10, `family-motif.json`): an unlisted or unknown family is the sprout. */
export function motifOf(family: string | null): string {
  return family !== null && Object.hasOwn(families, family)
    ? (families[family] as string)
    : table.fallback;
}

/**
 * The silhouette of a plant family in the muted tone, centred in the box of the caller (US-POK-01). The drawing takes its
 * height from the box, at most 10 rem, so it fits a picture box of every width. It is decoration: the names beside it say
 * what the card shows, so assistive technology skips it. It takes the text colour, so it follows light, dark and forced
 * colours.
 */
export function FamilyMotif({ family, className }: { family: string | null; className?: string }) {
  const motif = motifOf(family);
  return (
    <span
      aria-hidden="true"
      data-motif={motif}
      className={cn(
        "flex size-full items-center justify-center bg-muted text-muted-foreground [&>svg]:aspect-square [&>svg]:h-3/5 [&>svg]:max-h-40 [&>svg]:w-auto [&>svg]:shrink-0 [&>svg]:fill-current",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: drawings[`./motifs/${motif}.svg`] ?? "" }}
    />
  );
}
