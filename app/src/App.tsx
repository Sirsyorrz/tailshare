import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useStore } from "./state/store";
import { Settings } from "./panels/Settings";
import { Updater } from "./panels/Updater";
import { Host } from "./panels/Host";
import { Server } from "./panels/Server";
import { Drives } from "./panels/Drives";
import { Start } from "./panels/Start";
import { baseOf, pendingUploads, shortName, type HostState } from "./lib/api";
import { useWatchServers } from "./lib/hooks";
import "./app.css";

function Status() {
  const nonce = useStore((s) => s.updateNonce);
  const [checked, setChecked] = useState(0);
  const message = useStore((s) => s.message);
  const tailnet = useStore((s) => s.tailnet);
  return (
    <div className="status">
      <Updater manual={nonce > checked} onDone={() => setChecked(nonce)} />
      <span>{message}</span>
      <span className="spacer" />
      {tailnet?.running && (
        <span>
          {tailnet.login} on {tailnet.node.split(".")[0]}
        </span>
      )}
    </div>
  );
}

function Sidebar() {
  const servers = useStore((s) => s.servers);
  const selected = useStore((s) => s.selected);
  const host = useStore((s) => s.host);
  const scanning = useStore((s) => s.scanning);
  const select = useStore((s) => s.select);
  const hostBase = host.url ? baseOf(host.url) : "";
  const drives = useStore((s) => s.drives);
  const pending = pendingUploads(drives);
  const active = drives.transfers.length;

  return (
    <div className="sidebar">
      <ul className="nav">
        <li className={selected.kind === "start" ? "active" : ""} onClick={() => select({ kind: "start" })}>
          <span className="grow">Getting started</span>
        </li>
      </ul>
      <div className="sidebar-h">This computer</div>
      <ul className="nav">
        <li className={selected.kind === "host" ? "active" : ""} onClick={() => select({ kind: "host" })}>
          <span className={"dot " + (host.phase === "running" && host.warning ? "login" : host.phase)} />
          <span className="grow">Hosting</span>
          <span className="dim small">{host.phase === "running" ? host.hostname : ""}</span>
        </li>
        <li className={selected.kind === "drives" ? "active" : ""} onClick={() => select({ kind: "drives" })}>
          <span className={"dot " + (drives.mounts.length ? "running" : "stopped")} />
          <span className="grow">Drives &amp; transfers</span>
          <span className="dim small">
            {active > 0 ? `${active} active` : pending > 0 ? `${pending} queued` : drives.mounts.length ? `${drives.mounts.length} mounted` : ""}
          </span>
        </li>
      </ul>
      <div className="sidebar-h">Servers</div>
      <ul className="nav">
        {servers.map((s) => {
          const active = selected.kind === "server" && selected.base === s.base;
          const sub = s.error
            ? "can't load"
            : s.me?.admin
              ? "admin"
              : `${s.me?.shares.length ?? 0} share${s.me?.shares.length === 1 ? "" : "s"}`;
          return (
            <li key={s.base} className={active ? "active" : ""} onClick={() => select({ kind: "server", base: s.base })}>
              <span className="grow">
                {shortName(s.base)}
                {s.base === hostBase && <span className="dim small"> (this computer)</span>}
              </span>
              <span className="dim small">{sub}</span>
            </li>
          );
        })}
        {servers.length === 0 && (
          <li className="dim small static">
            {scanning ? (
              "Looking…"
            ) : (
              <span>
                None yet.{" "}
                <a
                  href="#"
                  className="inline-link"
                  onClick={(e) => {
                    e.preventDefault();
                    select({ kind: "start" });
                  }}
                >
                  How to connect
                </a>
              </span>
            )}
          </li>
        )}
      </ul>
    </div>
  );
}

function Main() {
  const selected = useStore((s) => s.selected);
  const servers = useStore((s) => s.servers);
  const tailnet = useStore((s) => s.tailnet);
  const tailnetError = useStore((s) => s.tailnetError);

  if (selected.kind === "start" || tailnetError || (tailnet && !tailnet.running)) {
    return (
      <div className="main">
        <Start />
      </div>
    );
  }
  if (selected.kind === "server") {
    const s = servers.find((x) => x.base === selected.base);
    return (
      <div className="main">{s ? <Server key={s.base} server={s} /> : <div className="view dim">Looking for that server…</div>}</div>
    );
  }
  if (selected.kind === "drives") {
    return (
      <div className="main">
        <Drives />
      </div>
    );
  }
  return (
    <div className="main">
      <Host />
    </div>
  );
}

export default function App() {
  const scanning = useStore((s) => s.scanning);
  useWatchServers();

  useEffect(() => {
    const st = useStore.getState();
    void (async () => {
      await st.loadSettings();
      await st.loadHost();
      await useStore.getState().scan();
      // Returning users skip the guide: hosts land on Hosting, people who
      // only receive land on the server that shares with them.
      const now = useStore.getState();
      if (now.selected.kind !== "start") return;
      const hostBase = now.host.url ? baseOf(now.host.url) : "";
      const theirs = now.servers.find((x) => x.base !== hostBase && (x.me?.shares.length ?? 0) > 0);
      if (now.registered) now.select({ kind: "host" });
      else if (theirs) now.select({ kind: "server", base: theirs.base });
    })();
    const unlisten = [
      listen<HostState>("host-state", (e) => useStore.getState().setHost(e.payload)),
      listen<string>("host-log", (e) => useStore.setState((s) => ({ hostLog: [...s.hostLog.slice(-399), e.payload] }))),
    ];
    const t = setInterval(() => void useStore.getState().scan(), 60_000);
    // A background server isn't our child, so its state is polled from its
    // status file instead of pushed.
    const poll = setInterval(() => useStore.getState().background && void useStore.getState().loadHost(), 2000);
    void useStore.getState().loadDrives();
    const drivePoll = setInterval(() => void useStore.getState().loadDrives(), 1500);
    return () => {
      clearInterval(t);
      clearInterval(poll);
      clearInterval(drivePoll);
      unlisten.forEach((p) => void p.then((f) => f()));
    };
  }, []);

  return (
    <div className="shell">
      <div className="topbar">
        <b className="brand">tailshare</b>
        <span className="spacer" />
        <button onClick={() => void useStore.getState().scan()} disabled={scanning}>
          {scanning ? "Refreshing…" : "Refresh"}
        </button>
        <button onClick={() => useStore.getState().setShowSettings(true)}>Settings</button>
      </div>
      <Sidebar />
      <Main />
      <Status />
      <Settings />
    </div>
  );
}
