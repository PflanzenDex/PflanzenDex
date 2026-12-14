import { Suspense, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { KeeperStyleQuestion } from "../../../../../account";
import { WhereQuestion } from "../where-question/where-question";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./created-step.de.json";

const ui = texts(table);

/** After saving: the plant exists and the app names one next action (P-09). */
export function CreatedStep(props: {
  name: string;
  specimenId: string;
  api: string;
  token: () => Promise<string | undefined>;
  onOpen: () => void;
}) {
  const [asked, setAsked] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className="flex flex-col gap-3">
      <h2 ref={heading} tabIndex={-1} className="text-base font-semibold">
        {ui("created", { name: props.name })}
      </h2>
      <p className="m-0">{ui("howItGrows")}</p>
      {!asked && (
        <WhereQuestion
          api={props.api}
          token={props.token}
          specimenId={props.specimenId}
          onDone={(n) => {
            setNote(n ?? null);
            setAsked(true);
          }}
          focusHeading={() => heading.current?.focus()}
        />
      )}
      {note && (
        <p role="status" className="m-0">
          {note}
        </p>
      )}
      {asked && (
        <Suspense fallback={null}>
          <KeeperStyleQuestion api={props.api} token={props.token} />
        </Suspense>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="button" onClick={props.onOpen}>
          {ui("open")}
        </Button>
      </div>
    </section>
  );
}
