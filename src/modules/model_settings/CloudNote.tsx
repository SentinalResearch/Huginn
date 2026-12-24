/**
 * `model_settings` module: the label and the button that say a question leaves this Mac.
 * Shown wherever a role can use OpenRouter; both draw nothing special for a local model.
 */
import { isCloud } from "./cloud";
import type { RoleCall } from "./useModelSettings";

/** "Goes to OpenRouter, off this Mac", or nothing when `call` is local or null. */
export function CloudNote({ call }: { call: RoleCall | null }) {
  if (!call || !isCloud(call.endpoint)) return null;
  return (
    <span className="cloud-note" title="What you send here, with the code or plan it is about, goes to OpenRouter over the internet. Change the model in Settings › Models.">
      Goes to OpenRouter, off this Mac
    </span>
  );
}

/** Props for AskCloudButton. */
export interface AskCloudButtonProps {
  /** What the person gets, e.g. "Write a brief". */
  label: string;
  /** What is sent, e.g. "your plan and test results". */
  sends: string;
  /** Why the last try failed, if it did. */
  error?: string;
  onAsk: () => void;
}

/** The button a page shows instead of asking OpenRouter by itself. Side effect: calls `onAsk`. */
export function AskCloudButton({ label, sends, error, onAsk }: AskCloudButtonProps) {
  return (
    <span className="cloud-ask">
      {error && <span>That didn't work: {error}</span>}
      <button className="btn" onClick={onAsk}>{label}</button>
      <span className="cloud-note">Sends {sends} to OpenRouter</span>
    </span>
  );
}
