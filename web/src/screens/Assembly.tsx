import { Build } from "./Build";
import { Detail } from "./Detail";
import { Done } from "./Done";

/** Load the 3D assembly flow once so advancing the final step can immediately show the finished model. */
export default function Assembly({ screen }: { screen: "detail" | "build" | "done" }) {
  if (screen === "detail") return <Detail />;
  if (screen === "done") return <Done />;
  return <Build />;
}
