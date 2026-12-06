import { useState } from "react";
import { TASK_WISH_CANDIDATES } from "@pflanzendex/core";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select } from "@/shared/ui/select";
import { copyText } from "@/shared/platform/browser/clipboard";
import { texts } from "@/shared/lib/text-rules/texts";
import { createKey, useWriteAction } from "../../../shared/data";
import { createTask, previewTask, type AiTaskType } from "../../api/connections-api";
import { HOWTO_LAYER, StepButton } from "../../clients-section/connect-step/connect-step";
import table from "../../ai.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

const TYPES: Record<AiTaskType, { title: string; field: string }> = {
  species_profile: {
    title: ui("newTask.type.speciesProfile"),
    field: ui("newTask.field.speciesProfile"),
  },
  wish_candidates: {
    title: ui("newTask.type.wishCandidates"),
    field: ui("newTask.field.wishCandidates"),
  },
  photo_assessment: {
    title: ui("newTask.type.photoAssessment"),
    field: ui("newTask.field.photoAssessment"),
  },
};

function Fields(props: {
  type: AiTaskType;
  reference: string;
  onType: (type: AiTaskType) => void;
  onReference: (reference: string) => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-1">
        {ui("newTask.type")}
        <Select value={props.type} onChange={(e) => props.onType(e.target.value as AiTaskType)}>
          {Object.entries(TYPES).map(([value, t]) => (
            <option key={value} value={value}>
              {t.title}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex flex-col gap-1">
        {TYPES[props.type].field}
        {props.type === TASK_WISH_CANDIDATES ? (
          <Select
            value={props.reference || "2"}
            onChange={(e) => props.onReference(e.target.value)}
          >
            {["2", "3", "4"].map((z) => (
              <option key={z} value={z}>
                {ui("newTask.zone", { zone: z })}
              </option>
            ))}
          </Select>
        ) : (
          <Input value={props.reference} onChange={(e) => props.onReference(e.target.value)} />
        )}
      </label>
    </>
  );
}

function TextBox(props: { text: string; onCopy: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <pre className="m-0 whitespace-pre-wrap break-words rounded-lg border border-border p-3 text-sm">
        {props.text}
      </pre>
      <div>
        <Button type="button" size="sm" onClick={props.onCopy}>
          {ui("newTask.copy")}
        </Button>
      </div>
    </div>
  );
}

function NoClient() {
  return <p className="m-0 rounded-lg border border-border p-3">{ui("newTask.noClient")}</p>;
}

/** Without a client: the line, then the step to connect one above the disabled "Auftrag anlegen" (FX-81). */
function NoClientStep() {
  return (
    <>
      <NoClient />
      <StepButton
        layer={HOWTO_LAYER}
        label={ui("step.connect")}
        variant="secondary"
        className="self-start"
      />
    </>
  );
}

function Messages(props: {
  write: Pick<ReturnType<typeof useWriteAction>, "error" | "message">;
  problem: string | null;
  notice: string | null;
}) {
  const { write, problem, notice } = props;
  const error = write.error?.text ?? problem;
  const status = write.message ?? notice;
  return (
    <>
      {error && (
        <p role="alert" className="m-0 rounded-lg border border-destructive p-3">
          {error}
          <RefusalClose error={write.error} />
        </p>
      )}
      {status && (
        <p role="status" className="m-0 rounded-lg border border-border p-3">
          {status}
        </p>
      )}
    </>
  );
}

/** The form for a new task, with the text of the task shown and copyable without a connected client (US-KI-08). */
export function NewTask(props: {
  api: string;
  token: Token;
  connected: boolean;
  onCreated: () => void;
}) {
  const [type, setType] = useState<AiTaskType>("species_profile");
  const [reference, setReference] = useState("");
  const [text, setText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const write = useWriteAction(props.token, props.onCreated);

  const preview = async () => {
    const t = await props.token();
    const r = t ? await previewTask(props.api, t, { type, reference }) : null;
    setNotice(null);
    setProblem(r && !r.ok ? r.error.text : null);
    setText(r?.ok ? r.value.prompt : null);
  };
  const copy = async (value: string) => {
    setNotice((await copyText(value)) ? ui("newTask.copied") : null);
    setProblem(null);
  };
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <strong>{ui("newTask.heading")}</strong>
      <Fields
        type={type}
        reference={reference}
        onType={(next) => {
          setType(next);
          setReference(next === TASK_WISH_CANDIDATES ? "2" : "");
          setText(null);
        }}
        onReference={setReference}
      />
      {!props.connected && <NoClientStep />}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={!props.connected || write.running}
          onClick={() =>
            void write.run(
              (t, opts) => createTask(props.api, t, { type, reference }, opts),
              ui("newTask.created"),
              // A create (an AI task is added): the operation only, the type and the reference are the body (US-QS-03).
              createKey("task", "create"),
            )
          }
        >
          {ui("newTask.create")}
        </Button>
        <Button type="button" variant="tinted" onClick={() => void preview()}>
          {ui("newTask.show")}
        </Button>
      </div>
      {text && <TextBox text={text} onCopy={() => void copy(text)} />}
      <Messages write={write} problem={problem} notice={notice} />
    </div>
  );
}
