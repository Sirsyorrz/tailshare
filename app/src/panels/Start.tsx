import { useEffect, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useStore } from "../state/store";
import {
  baseOf,
  get,
  machinesUrl,
  shortName,
  TAILSCALE_DOWNLOAD_URL,
  TAILSHARE_DOWNLOAD_URL,
  type AdminStatus,
} from "../lib/api";
import { writeText } from "../lib/clipboard";
import { ExtLink } from "../lib/Linkify";
import { PolicyGrant } from "./PolicyGrant";

function Step({ n, done, title, children }: { n: number; done?: boolean; title: ReactNode; children?: ReactNode }) {
  return (
    <li className={"gs-step" + (done ? " done" : "")}>
      <span className="gs-num">{done ? "\u2713" : n}</span>
      <div className="grow">
        <div className="gs-title">{title}</div>
        {children && <div className="gs-body">{children}</div>}
      </div>
    </li>
  );
}

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  return (
    <button onClick={() => void writeText(text).then(() => useStore.getState().say(`Copied ${text}`))}>{label}</button>
  );
}

// null while loading, "" if the server can't work it out.
function useGrant(running: boolean, url?: string) {
  const [grant, setGrant] = useState<string | null>(null);
  useEffect(() => {
    setGrant(null);
    if (!running || !url) return;
    const base = baseOf(url);
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    // Right after a first start the server can still be getting its HTTPS
    // certificate, so early requests fail; keep trying until it answers.
    const load = () =>
      get<AdminStatus>(base, "/api/admin/status")
        .then((s) => live && setGrant(s.grant ?? ""))
        .catch(() => {
          if (live) timer = setTimeout(load, 3000);
        });
    load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [running, url]);
  return grant;
}

export function Start() {
  const tailnet = useStore((s) => s.tailnet);
  const tailnetError = useStore((s) => s.tailnetError);
  const scanning = useStore((s) => s.scanning);
  const servers = useStore((s) => s.servers);
  const host = useStore((s) => s.host);
  const settings = useStore((s) => s.settings);
  const select = useStore((s) => s.select);
  const [showPolicy, setShowPolicy] = useState(false);

  const connected = !!tailnet?.running;
  const running = host.phase === "running" && !!host.url;
  const hostBase = host.url ? baseOf(host.url) : "";
  const theirs = servers.filter((s) => s.base !== hostBase);
  const withAccess = theirs.filter((s) => (s.me?.shares.length ?? 0) > 0);
  const hostname = host.hostname || settings?.hostname || "tailshare";
  const grant = useGrant(running, host.url);
  const login = tailnet?.login ?? "";

  const goHost = <button onClick={() => select({ kind: "host" })}>Go to Hosting</button>;

  return (
    <div className="view">
      <h2>Getting started</h2>
      <p className="dim">
        tailshare sends files straight from one computer to another, with no size limit and nothing stored in the cloud.
        It works over <ExtLink href="https://tailscale.com">Tailscale</ExtLink>, a free app that privately connects
        your computers to the ones you choose. Everyone involved needs Tailscale. Friends can open your files in their web browser, or use the tailshare app too.
      </p>

      <h3>1. Everyone: set up Tailscale</h3>
      <div className="card">
        <ol className="gs">
          <Step n={1} done={connected} title="Install Tailscale">
            Download it from <ExtLink href={TAILSCALE_DOWNLOAD_URL} />, install it and open it.
            {!connected && (
              <div className="row">
                <button className="primary" onClick={() => void openUrl(TAILSCALE_DOWNLOAD_URL)}>
                  Download Tailscale
                </button>
              </div>
            )}
          </Step>
          <Step n={2} done={connected} title="Sign in to Tailscale">
            A free personal account is enough; signing in with Google, Microsoft, Apple or GitHub works.
            {!connected && (
              <>
                <div className="bad small">
                  {tailnetError || `Tailscale is ${tailnet?.backendState || "not running"} on this computer.`}
                </div>
                <div className="row">
                  <button onClick={() => void useStore.getState().scan()} disabled={scanning}>
                    {scanning ? "Checking\u2026" : "Check again"}
                  </button>
                </div>
              </>
            )}
          </Step>
        </ol>
        {connected && (
          <div className="row">
            <span className="ok">Connected.</span>
            <span>
              You're signed in to Tailscale as <b>{login}</b>
            </span>
            <Copy text={login} />
          </div>
        )}
      </div>

      <h3>2. Getting files from someone</h3>
      <div className="card">
        <ol className="gs">
          <Step n={1} title="Tell them your Tailscale account name">
            {connected ? (
              <span className="row tight">
                <code>{login}</code>
                <Copy text={login} />
              </span>
            ) : (
              "It shows here once Tailscale is connected."
            )}
            <div className="dim small">
              This is like an email address, so they know who to invite. Never send anyone your password.
            </div>
          </Step>
          <Step n={2} done={theirs.length > 0} title="Accept their invite">
            They send you a Tailscale invite link. Open it and accept with the same account you signed in to Tailscale
            with{login && <> (<b>{login}</b>)</>}.
          </Step>
          <Step n={3} done={theirs.length > 0} title="Their computer shows up under Servers on the left">
            {theirs.length > 0 ? (
              <span className="row tight">
                {theirs.map((s) => (
                  <button key={s.base} onClick={() => select({ kind: "server", base: s.base })}>
                    {shortName(s.base)}
                  </button>
                ))}
              </span>
            ) : (
              <>
                It can take a minute after accepting.{" "}
                <button className="link inline-link" onClick={() => void useStore.getState().scan()} disabled={scanning}>
                  {scanning ? "Looking\u2026" : "Look again"}
                </button>
              </>
            )}
          </Step>
          <Step n={4} done={withAccess.length > 0} title="Open a share">
            Once they've given you access, pick their computer on the left. <b>Open in browser</b> lets you download and
            upload files; <b>Mount</b> makes the folder show up like a drive on this computer. If it says nothing is
            shared with you yet, ask them to give you access.
          </Step>
        </ol>
      </div>

      <h3>3. Sharing your files</h3>
      <div className="card">
        <ol className="gs">
          <Step n={1} done={!!settings?.roots.length} title="Choose which folders can be shared">
            Nothing outside these folders can ever be shared, so pick only where your files are (for example your Videos
            folder).
            <div className="row">{goHost}</div>
          </Step>
          <Step n={2} done={running} title="Start hosting">
            The first time, your browser opens to approve a new <b>{hostname}</b> machine with your Tailscale account.
            Friends can only reach that machine, never the rest of this computer.
            {running ? (
              <div className="row tight">
                <ExtLink href={host.url!} code />
              </div>
            ) : (
              <div className="row">{goHost}</div>
            )}
          </Step>
          <Step n={3} title="Share the machine with your friend">
            In the Tailscale admin console, find <b>{hostname}</b>, click the <b>{"\u2026"}</b> at the end of its row and
            choose <b>Share</b>. Copy the invite link (or invite them by email) and send it to your friend.
            <div className="row">
              <button className="primary" onClick={() => void openUrl(machinesUrl(hostname))}>
                Open admin console
              </button>
            </div>
          </Step>
          <Step n={4} title="Send them the web address">
            {running ? (
              <span className="row tight">
                <ExtLink href={host.url!} code />
                <Copy text={host.url!} label="Copy address" />
              </span>
            ) : (
              "It shows here once you're hosting."
            )}
            <div>
              With Tailscale running, they open it in any web browser to download and upload files. Nothing else to
              install.
            </div>
            <div className="gs-sub">
              Optional: if they want a share to show up like a drive on their computer (handy for editing straight
              from it), they also install the tailshare app and follow section 2 of this page:
              <span className="row tight">
                <ExtLink href={TAILSHARE_DOWNLOAD_URL} />
                <Copy text={TAILSHARE_DOWNLOAD_URL} label="Copy link" />
              </span>
            </div>
          </Step>
          <Step n={5} title="Give them access">
            Once they've accepted and opened the address (or tailshare), they show up under <b>Manage shares</b> (People). Add a folder
            under <b>Shares</b> and pick them in <b>Give someone access</b>. "contributor" lets them upload too.
            <div className="row">
              <button
                className="primary"
                disabled={!running}
                onClick={() => running && select({ kind: "server", base: hostBase })}
              >
                Manage shares
              </button>
              {!running && <span className="dim small">Start hosting first.</span>}
            </div>
          </Step>
        </ol>
        <div className="dim small">
          Friends reach only the tailshare machine, only on port 443 (port 80 just redirects there). The default
          tailnet policy lets them in, so there's nothing else to change.
        </div>
        {running && (
          <>
            <div>
              <button className="link small" onClick={() => setShowPolicy(!showPolicy)}>
                {showPolicy ? "Hide" : "Show"} tailnet policy options (advanced)
              </button>
            </div>
            {showPolicy && (
              <div className="small">
                <p>
                  Only needed if you've made your policy stricter, or want to be extra safe. If people you share with
                  get blocked, <b>Manage shares</b> (People) says so. Add this to the <code>"grants"</code> list in the
                  policy file to let them reach tailshare's HTTPS port:
                </p>
                {grant ? (
                  <PolicyGrant grant={grant} />
                ) : grant === null ? (
                  <div className="dim">Waiting for the server to work out this machine's grant…</div>
                ) : (
                  <div className="dim">This server can't read the tailnet policy, so it can't suggest a grant.</div>
                )}
                <p className="dim">
                  Grants only ever add access. To limit shared users to this grant, also change any rule with{" "}
                  <code>"src": ["*"]</code> to <code>"src": ["autogroup:member"]</code>, which covers everyone in your
                  tailnet but not people you share with.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
