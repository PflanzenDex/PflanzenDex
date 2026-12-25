// A stored answer that a page cannot show must not take the page away (US-QS-30, P-10): the copy goes, and the page shows
// what it shows without one. The shape numbers (stored-answers/families.ts) should make this never happen.
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Component, type ReactNode } from "react";
import { dropRestored, startPage } from "@/shared/request/stored-answers/stored-answers";

type Props = { resetKey: string; client: QueryClient; children: ReactNode };
type State = { error?: unknown; lost: boolean };

/** A part of the app that did not arrive is no fault of a copy. These are the words of the browsers. */
const missingPart = (error: unknown) =>
  error instanceof Error &&
  /dynamically imported module|module script|preload/i.test(error.message);

class Boundary extends Component<Props, State> {
  override state: State = { lost: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error };
  }

  override componentDidCatch(error: unknown): void {
    if (!missingPart(error) && dropRestored(this.props.client)) this.setState({ error: undefined });
    else this.setState({ lost: true });
  }

  override componentDidUpdate(before: Props): void {
    if (before.resetKey !== this.props.resetKey) startPage();
  }

  override render(): ReactNode {
    // No copy to blame: the failure goes on to the boundary around the routes.
    if (this.state.lost) throw this.state.error;
    return this.state.error === undefined ? this.props.children : null;
  }
}

export function StoredPages(props: { resetKey: string; children: ReactNode }) {
  return <Boundary {...props} client={useQueryClient()} />;
}
