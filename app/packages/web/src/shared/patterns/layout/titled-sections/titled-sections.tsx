import type { ReactNode } from "react";
import { PageSections } from "../page-sections/page-sections";

/**
 * The column of a page whose title has a line below it (US-QS-15, SG-SHAPE-07, issue 3121): the title and the line stand 8 px
 * apart, the sections 24 px below them and 24 px apart, and a page without a line keeps the 24 px below the title. The header is
 * a direct child of the column, so it stays in place from `lg` while the whole page scrolls (SG-LIST-02). The column takes the
 * free height and never shrinks below its content. A page passes no distance and no class.
 */
export function TitledSections(props: {
  header: ReactNode;
  line?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      {props.header}
      {props.line}
      {/* The 8 px of the column and 16 px here are the 24 px above the first section (F-0028). */}
      <div className="mt-4 min-w-0">
        <PageSections>{props.children}</PageSections>
      </div>
    </div>
  );
}
