import { AccountTopicRow } from "@/shared/patterns/navigation/account-topic-row/account-topic-row";
import { LayerPart } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { LayerPartGroup } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.group";
import { AiClientsSection } from "../clients-section/clients-section";
import { HowTo } from "../clients-section/how-to/how-to";
import { NEW_TASK_LAYER } from "../clients-section/connect-step/connect-step";
import { LogSection } from "../log-section/log-section";
import { NewTaskPart, TasksSection } from "../tasks-section/tasks-section";
import { DraftsSection } from "../drafts-section/drafts-section";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
type Props = { api: string; token: Token };

/** The sheet of a new task (US-KI-08): a task with its own save, so it stays a sheet. The empty pages open it too. */
function NewTaskLayer({ opener, ...props }: Props & { opener?: React.ReactNode }) {
  return (
    <LayerPart
      id={NEW_TASK_LAYER}
      title={ui("section.newTask.title")}
      value={ui("section.newTask.value")}
      {...(opener === undefined ? {} : { opener })}
    >
      <NewTaskPart {...props} />
    </LayerPart>
  );
}

/** The content of the page of one topic; "Aufträge" and "Entwürfe" keep the sheet of a new task at hand (FX-81). */
function AiTopic({ topic, ...props }: Props & { topic: string }) {
  if (topic === "howto") return <HowTo address={`${props.api.replace(/\/$/, "")}/mcp`} />;
  if (topic === "clients") return <AiClientsSection {...props} />;
  if (topic === "log") return <LogSection {...props} />;
  return (
    <>
      {topic === "tasks" ? <TasksSection {...props} /> : <DraftsSection {...props} />}
      <NewTaskLayer {...props} opener={<></>} />
    </>
  );
}

/**
 * The AI part of "Konto" (US-QS-17): six rows. How to connect a client (US-KI-07), the connected clients (US-KI-07), the
 * tasks (US-KI-08), the inbox of drafts (US-KI-09) and the log (US-KI-10) are pages, because they are only read or switch at
 * once; a new task (US-KI-08) is a sheet. Only the page that is open loads, and each one loads and fails on its own (P-10).
 */
export function AiSection({ topic, ...props }: Props & { topic?: string | undefined }) {
  if (topic !== undefined) return <AiTopic topic={topic} {...props} />;
  return (
    <LayerPartGroup>
      <AccountTopicRow section="aiClients" topic="howto" value={ui("section.howto.value")} />
      <AccountTopicRow section="aiClients" topic="clients" value={ui("section.clients.value")} />
      <NewTaskLayer {...props} />
      <AccountTopicRow section="aiClients" topic="tasks" value={ui("section.tasks.value")} />
      <AccountTopicRow section="aiClients" topic="drafts" value={ui("section.drafts.value")} />
      <AccountTopicRow section="aiClients" topic="log" value={ui("section.log.value")} />
    </LayerPartGroup>
  );
}
