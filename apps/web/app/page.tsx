import Explorer from "../features/explorer/explorer";
import example from "../features/explorer/example.json";
import type { Snapshot } from "../features/explorer/repository";

export const dynamic = "force-dynamic";

export default function Page() {
  return <Explorer example={example as Snapshot} durable={process.env.UNFOLD_DURABLE_IMPORTS === "1"} />;
}
