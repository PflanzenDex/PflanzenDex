import type { ApiError } from "../../light-api/light-api";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { fieldNames, userText } from "../../texts";
import table from "../../../light.de.json";

const ui = texts(table);

/**
 * Server error with what to do next (P-09); for a used zone with all users (P-10). Text by error code (DS-49). A refusal is
 * the one error tone: red border and error mark (SG-COLOR-04, SG-STATE-03).
 */
export function ErrorMessage({ error }: { error: ApiError }) {
  const fields = fieldNames(error);
  return (
    <Banner variant="error" className="break-words">
      <TextPair>
        <p>{refusalText(error)}</p>
        {fields.length > 0 && <p>{ui("message.check", { fields: fields.join(", ") })}</p>}
        {error.data && error.data.length > 0 && (
          <ul className="list-disc pl-5">
            {error.data.map((n) => (
              <li key={`${n.kind}-${n.id}`}>{userText(n)}</li>
            ))}
          </ul>
        )}
      </TextPair>
    </Banner>
  );
}
