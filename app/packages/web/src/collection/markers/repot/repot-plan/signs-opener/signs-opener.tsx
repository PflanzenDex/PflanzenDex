import { useLocation, useNavigate } from "react-router";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";

/** The button that opens the page "Beobachtungen" of the plant (`?page=signs`, US-BES-19, US-QS-32): a pushed page, Back returns. */
export function SignsOpener(props: { children: string }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return (
    <Button
      type="button"
      variant="tinted"
      onClick={() => {
        const next = new URLSearchParams(search);
        next.set(PLANT_SUBPAGE_PARAM, "signs");
        void navigate({ pathname, search: `?${next}` });
      }}
    >
      {props.children}
    </Button>
  );
}
