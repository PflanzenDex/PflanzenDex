// The three actions of a pot label, each with its state line beside it, under it on a phone (US-BES-17, US-MON-05, US-MON-09,
// owner answer Q-136). Only the action that is due is filled (SG-BTN-02). "Gießen eintragen" and "Düngen eintragen" write once
// for today in the keeper's zone.
import type { Specimen } from "@pflanzendex/core";
import { markFertilized, markWatered } from "@/monitoring";
import { dailyRun, type useWriteAction } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Button } from "@/shared/ui/button";
import { LastFertilized } from "../../last-fertilized/last-fertilized";
import table from "../../pot-label-page.de.json";
import { LastMeasured, LastWatered } from "../state-lines/state-lines";
import { useLabelState } from "../use-label-state";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

export function ActionPairs(props: {
  api: string;
  token: Token;
  specimen: Specimen;
  write: ReturnType<typeof useWriteAction>;
  onMeasure: () => void;
}) {
  const { api, token, specimen, write, onMeasure } = props;
  const daily = dailyRun(write, "specimen", specimen.id);
  const { due, measured } = useLabelState(api, token, specimen);
  const lines = { api, token, specimenId: specimen.id };
  return (
    <>
      <ControlRow stack>
        <Button
          type="button"
          size="touch"
          variant={due === "water" ? "default" : "tinted"}
          disabled={write.running}
          onClick={() =>
            daily((t, o) => markWatered(api, t, [specimen.id], o), ui("watered"), "water")
          }
        >
          {ui("water")}
        </Button>
        <LastWatered {...lines} />
      </ControlRow>
      <ControlRow stack>
        <Button
          type="button"
          size="touch"
          variant="plain"
          disabled={write.running}
          onClick={() =>
            daily((t, o) => markFertilized(api, t, specimen.id, o), ui("fertilized"), "fertilize")
          }
        >
          {ui("fertilize")}
        </Button>
        <LastFertilized {...lines} />
      </ControlRow>
      <ControlRow stack>
        <Button
          type="button"
          size="touch"
          variant={due === "measure" ? "default" : "plain"}
          onClick={onMeasure}
        >
          {ui("measure")}
        </Button>
        <LastMeasured read={measured} />
      </ControlRow>
    </>
  );
}
