import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { App } from "./frame/app/app";
import { createQueryClient } from "../shared/request/query-client";
import { TransitionRouter } from "../shared/platform/routing/route-transition/transition-router/transition-router";
import { scheduleAppWorker } from "../shared/platform/device/service-worker/register";
import { startInstallPrompt } from "../shared/platform/device/service-worker/install-prompt";
import { restoreMotion } from "../shared/platform/device/motion/motion-setting";
import { beginAppStart } from "@/shared/ui/skeleton.delayed";
import { startFriendLink } from "@/shared/platform/browser/friend-link";
import "../styles/tokens.css";

// First of all, before any request: the code of an invitation link leaves the address and the history entry and stays in this
// browser session (US-SOZ-01 IL-2, IL-6, IL-9).
startFriendLink();

// Before the first frame (US-QS-33): the last motion choice known on this device, so nothing moves that it forbids.
restoreMotion();

// The browser's install event can come before Konto mounts, so the app keeps it from its start (US-QS-28, issue 1690).
startInstallPrompt();

// The start is one loading picture (SG-STATE-02, Q-27, issue 1876): its skeletons show at once, until the keeper first acts.
beginAppStart();

const queryClient = createQueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("Wurzelelement #root fehlt");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TransitionRouter>
        <App />
      </TransitionRouter>
    </QueryClientProvider>
  </StrictMode>,
);

// The installed app takes a new version on its next start (US-QS-27): only production builds register the worker, a
// development server has none, and the registration waits for the load and an idle moment (see register.ts).
if (import.meta.env.PROD) scheduleAppWorker();
