import { Select } from "@/shared/ui/select";
import { Spinner } from "@/shared/ui/button.spinner";
import { useTappedWrite } from "@/shared/ui/button.writing";
import { NetworkReason, useNetworkGate, type NetworkGate } from "@/shared/ui/button.network-gate";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

export type Choice<V extends string> = { value: V; label: string };

type ChoiceRowProps<V extends string> = {
  name: string;
  label: string;
  help: string;
  options: readonly Choice<V>[];
  value: V;
  onPick: (value: V) => void;
  /**
   * A save of the settings runs (US-QS-32, SG-BTN-04): the choice that was picked shows the spinner beside its name and is
   * `aria-disabled`; the others stay as they look. None takes a change.
   */
  writing?: boolean;
  /**
   * The choice writes at once (US-QS-30): offline it keeps its value, is shown inactive, and the reason stands below the
   * help line (a row stands alone, so it has its own line).
   */
  needsNetwork?: boolean;
};

/**
 * One choice of a short fixed list as one row (SG-CTRL-04): the visible name beside a native select (the OS picker,
 * ADR 0007), then one line of help. One row, so the layer "Wie nutzt du die App?" fits one screen (US-QS-15, QG-U8);
 * the row wraps at a large text size instead of running past the edge.
 */
function ChoiceRowBase<V extends string>(props: ChoiceRowProps<V> & { gate?: NetworkGate }) {
  const { gate } = props;
  const offline = gate?.offline === true;
  const write = useTappedWrite(props.writing === true);
  return (
    <TextPair>
      <label className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="font-semibold">
          {props.label}
          {write.tapped ? <Spinner className="ml-2 inline-block align-middle" /> : null}
        </span>
        <Select
          name={props.name}
          className="w-auto max-w-full aria-disabled:opacity-50"
          value={props.value}
          aria-disabled={offline || write.tapped || undefined}
          aria-busy={write.tapped || undefined}
          aria-describedby={gate?.describedBy}
          onChange={(e) => {
            if (offline || props.writing) return;
            const picked = props.options.find((o) => o.value === e.target.value);
            if (picked && picked.value !== props.value) {
              write.press();
              props.onPick(picked.value);
            }
          }}
        >
          {props.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
      <p className="m-0 text-sm text-muted-foreground">{props.help}</p>
      {gate?.inline ? <NetworkReason id={gate.reasonId} /> : null}
    </TextPair>
  );
}

/** A choice that writes at once: its gate is set here, a plain choice row subscribes to nothing. */
function NetworkChoiceRow<V extends string>(props: ChoiceRowProps<V>) {
  const gate = useNetworkGate(undefined, undefined);
  return <ChoiceRowBase {...props} gate={gate} />;
}

export function ChoiceRow<V extends string>(props: ChoiceRowProps<V>) {
  return props.needsNetwork ? <NetworkChoiceRow {...props} /> : <ChoiceRowBase {...props} />;
}
