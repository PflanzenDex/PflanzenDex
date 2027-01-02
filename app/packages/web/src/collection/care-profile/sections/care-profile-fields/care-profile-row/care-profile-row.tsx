import type { ReactNode } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button.with-write";
import { texts } from "@/shared/lib/text-rules/texts";
import { Quiet } from "../../../../specimens/cards/parts/parts";
import table from "./care-profile-row.de.json";

const t = texts(table);

/**
 * One field of the care profile (US-BES-09): the label and the field first, then the catalog value as a hint, then,
 * only when the keeper set an own value, a plain reset to the catalog under the field (F-0225, SG-BTN-05). A field
 * without an own value has nothing to reset, so it shows no disabled button.
 */
export function Row(props: {
  label: string;
  species: string;
  catalog: string;
  hasOwn: boolean;
  busy: boolean;
  onReset: () => void;
  children: ReactNode;
}) {
  return (
    <div data-profile-field className="border-t border-border py-2">
      <Stack dense>
        {props.children}
        <Quiet>{t("catalog", { value: props.catalog })}</Quiet>
        {props.hasOwn && (
          <div>
            <Button
              type="button"
              variant="plain"
              size="sm"
              writing={props.busy}
              aria-label={t("resetLabel", { label: props.label, species: props.species })}
              onClick={props.onReset}
            >
              {t("reset")}
            </Button>
          </div>
        )}
      </Stack>
    </div>
  );
}
