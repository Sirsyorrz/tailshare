import { baseOf, get, type AdminStatus } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStore } from "../state/store";

/// A server hosted in the background elsewhere only updates when someone
/// opens tailshare on that computer, so its admins need telling. The hosted
/// node here updates with this app, whose own updater already says so.
export function UpdateNotice({ base }: { base: string }) {
  const hostUrl = useStore((s) => s.host.url);
  const local = !!hostUrl && baseOf(hostUrl) === base;
  const { data } = useLoad(() => (local ? Promise.resolve(null) : get<AdminStatus>(base, "/api/admin/status")), [base, local]);
  if (!data?.update) return null;
  return (
    <div className="callout warn">
      <div>
        tailshare {data.update} is available; this server runs {data.version}. Whoever hosts it needs to open tailshare
        on that computer to install it. Updates can include security fixes for its built-in Tailscale.
      </div>
    </div>
  );
}
