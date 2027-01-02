import { useState } from "react";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TASK_WISH_CANDIDATES } from "@pflanzendex/core";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button.with-write";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { copyText } from "@/shared/platform/browser/clipboard";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import { createKey, useBufferedInput, useWriteAction } from "../../../shared/data";
import { createTask, previewTask, type AiTaskType } from "../../api/connections-api";
import { ConnectButton } from "../../clients-section/connect-step/connect-step";
import table from "../../ai.de.json";
import { TaskFields } from "./task-fields/task-fields";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** The type a new task starts with. */
const FIRST_TYPE: AiTaskType = "species_profile";

/**
 * What the new task is about: another type or a typed reference is input that a close would drop (US-QS-32), until the
 * task waits for the network (US-QS-10).
 */
function useTaskInput() {
  const [type, setType] = useState<AiTaskType>(FIRST_TYPE);
  const [reference, setReference] = useState("");
  const sent = useBufferedInput(`${type} ${reference}`);
  useUnsavedInput((type !== FIRST_TYPE || reference.trim() !== "") && !sent.buffered);
  // A task for wish candidates asks for a number, which starts at two.
  const pickType = (next: AiTaskType) => {
    setType(next);
    setReference(next === TASK_WISH_CANDIDATES ? "2" : "");
  };
  return { type, pickType, reference, setReference, onBuffered: sent.onBuffered };
}

function TextBox(props: { text: string; onCopy: () => void }) {
  return (
    <Stack dense>
      <pre className="m-0 whitespace-pre-wrap break-words rounded-lg border border-border p-3 text-sm">
        {props.text}
      </pre>
      <div>
        <Button type="button" size="sm" onClick={props.onCopy}>
          {ui("newTask.copy")}
        </Button>
      </div>
    </Stack>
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
      <ConnectButton className="self-start" />
    </>
  );
}

function Messages(props: {
  error: ReturnType<typeof useWriteAction>["error"];
  problem: string | null;
  notice: string | null;
}) {
  const { error: refused, problem, notice } = props;
  const error = refused?.text ?? problem;
  return (
    <>
      {error && (
        <Banner variant="error" onDismiss={refused?.dismiss}>
          {error}
        </Banner>
      )}
      {notice && (
        <p role="status" className="m-0 rounded-lg border border-border p-3">
          {notice}
        </p>
      )}
    </>
  );
}

function Actions(props: {
  disabled: boolean;
  writing: boolean;
  onCreate: () => void;
  onShow: () => void;
}) {
  // Creating a task is kept until it can be sent; the text of the task is asked of the server at once (US-QS-30).
  return (
    <NetworkSlot>
      <ControlRow>
        <Button
          type="button"
          disabled={props.disabled}
          writing={props.writing}
          onClick={props.onCreate}
        >
          {ui("newTask.create")}
        </Button>
        <Button type="button" variant="tinted" needsNetwork onClick={props.onShow}>
          {ui("newTask.show")}
        </Button>
      </ControlRow>
    </NetworkSlot>
  );
}

/**
 * The form for a new task, with the text of the task shown and copyable without a connected client (US-KI-08). A created task
 * is said by the live region and `onSaved` leaves the sheet: the task shows in "Aufträge" (US-QS-32, SG-FEED-01).
 */
export function NewTask(props: {
  api: string;
  token: Token;
  connected: boolean;
  onCreated: () => void;
  onSaved?: (() => void) | undefined;
}) {
  const { type, pickType, reference, setReference, onBuffered } = useTaskInput();
  const [text, setText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const say = useSay();
  const write = useWriteAction(props.token, props.onCreated, (message, kind) => {
    say(message, kind);
    if (kind !== "error") props.onSaved?.();
  });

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
    <div className="rounded-lg border border-border p-3">
      <Stack>
        <strong>{ui("newTask.heading")}</strong>
        <TaskFields
          type={type}
          reference={reference}
          onType={(next) => {
            pickType(next);
            setText(null);
          }}
          onReference={setReference}
        />
        {!props.connected && <NoClientStep />}
        <Actions
          disabled={!props.connected}
          writing={write.running}
          onCreate={() =>
            void write.run(
              (t, opts) => createTask(props.api, t, { type, reference }, opts),
              ui("newTask.created"),
              // A create (an AI task is added): the operation only, the type and the reference are the body (US-QS-03).
              createKey("task", "create"),
              onBuffered,
            )
          }
          onShow={() => void preview()}
        />
        {text && <TextBox text={text} onCopy={() => void copy(text)} />}
        <Messages error={write.error} problem={problem} notice={notice} />
      </Stack>
    </div>
  );
}
