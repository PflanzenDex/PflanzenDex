import { LayerPart } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { LayerPartGroup } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.group";
import { AiClientsSection } from "../clients-section/clients-section";
import { HowTo } from "../clients-section/how-to/how-to";
import { HOWTO_LAYER, NEW_TASK_LAYER } from "../clients-section/connect-step/connect-step";
import { LogSection } from "../log-section/log-section";
import { NewTaskPart, TasksSection } from "../tasks-section/tasks-section";
import { DraftsSection } from "../drafts-section/drafts-section";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * The AI part of "Konto" (US-QS-17): six rows, each opens its layer (US-QS-15). How to connect a client (US-KI-07), the
 * connected clients (US-KI-07), a new task (US-KI-08), the tasks (US-KI-08), the inbox of drafts (US-KI-09) and the log
 * (US-KI-10). A closed layer loads nothing; every part loads and fails on its own (P-10).
 */
export function AiSection(props: { api: string; token: Token }) {
  return (
    <LayerPartGroup>
      <LayerPart id={HOWTO_LAYER} title={ui("howTo.title")} value={ui("section.howto.value")}>
        <HowTo address={`${props.api.replace(/\/$/, "")}/mcp`} />
      </LayerPart>
      <LayerPart
        id="clients"
        title={ui("section.clients.title")}
        value={ui("section.clients.value")}
      >
        <AiClientsSection {...props} />
      </LayerPart>
      <LayerPart
        id={NEW_TASK_LAYER}
        title={ui("section.newTask.title")}
        value={ui("section.newTask.value")}
      >
        <NewTaskPart {...props} />
      </LayerPart>
      <LayerPart id="tasks" title={ui("section.tasks.title")} value={ui("section.tasks.value")}>
        <TasksSection {...props} />
      </LayerPart>
      <LayerPart id="drafts" title={ui("section.drafts.title")} value={ui("section.drafts.value")}>
        <DraftsSection {...props} />
      </LayerPart>
      <LayerPart id="log" title={ui("section.log.title")} value={ui("section.log.value")}>
        <LogSection {...props} />
      </LayerPart>
    </LayerPartGroup>
  );
}
