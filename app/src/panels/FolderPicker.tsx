import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { audioDir, desktopDir, documentDir, downloadDir, homeDir, pictureDir, videoDir } from "@tauri-apps/api/path";
import { get, type Browse } from "../lib/api";
import { Linkify } from "../lib/Linkify";
import { useStore } from "../state/store";

const trimSep = (p: string) => (p.length > 1 && !/^[a-zA-Z]:\\$/.test(p) ? p.replace(/[\\/]+$/, "") : p);

function inside(path: string, root: string) {
  const win = /^[a-zA-Z]:|^\\\\/.test(root);
  const norm = (p: string) => (win ? trimSep(p).toLowerCase().replace(/\//g, "\\") : trimSep(p));
  const p = norm(path);
  const r = norm(root);
  const sep = win ? "\\" : "/";
  return p === r || p.startsWith(r.endsWith(sep) ? r : r + sep);
}

const baseName = (p: string) => trimSep(p).split(/[\\/]/).filter(Boolean).pop() ?? p;

/// "/home/me/Videos" -> ["/", "/home", "/home/me", "/home/me/Videos"]
function crumbs(path: string): string[] {
  const win = /^[a-zA-Z]:/.test(path);
  const sep = win ? "\\" : "/";
  const parts = trimSep(path).split(/[\\/]/).filter(Boolean);
  const out: string[] = [];
  let acc = win ? "" : "/";
  if (!win) out.push("/");
  for (const part of parts) {
    acc = win && !acc ? part + "\\" : acc.endsWith(sep) ? acc + part : acc + sep + part;
    out.push(acc);
  }
  return out;
}

async function placesOnThisComputer(): Promise<{ label: string; path: string }[]> {
  const dirs: [string, () => Promise<string>][] = [
    ["Home", homeDir],
    ["Desktop", desktopDir],
    ["Documents", documentDir],
    ["Downloads", downloadDir],
    ["Videos", videoDir],
    ["Pictures", pictureDir],
    ["Music", audioDir],
  ];
  const got = await Promise.allSettled(dirs.map(([, f]) => f()));
  return dirs.flatMap(([label], i) => {
    const r = got[i];
    return r.status === "fulfilled" && r.value ? [{ label, path: trimSep(r.value) }] : [];
  });
}

/// Browses folders on the server itself, limited to its allowed folders.
/// When the server is this computer, the system folder dialog is offered too.
export function FolderPicker({
  base,
  local,
  start,
  onPick,
  onClose,
}: {
  base: string;
  local: boolean;
  start?: string;
  onPick: (path: string) => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState<Browse | null>(null);
  const [roots, setRoots] = useState<string[]>([]);
  const [places, setPlaces] = useState<{ label: string; path: string }[]>([]);
  const [outside, setOutside] = useState("");
  const [error, setError] = useState("");

  const go = async (path: string) => {
    try {
      setAt(await get<Browse>(base, "/api/admin/browse?path=" + encodeURIComponent(path)));
      setError("");
    } catch (e) {
      setError(String((e as Error).message));
      if (path) void go("");
    }
  };

  useEffect(() => {
    void get<Browse>(base, "/api/admin/browse?path=").then((r) => setRoots(r.dirs), () => {});
    if (local) void placesOnThisComputer().then(setPlaces);
    void go(start ?? "");
  }, []);

  const allowed = (p: string) => roots.some((r) => inside(p, r));
  const shortcuts = [
    ...roots.map((r) => ({ label: r === "/" ? "Computer" : baseName(r) || r, path: r })),
    ...places.filter((p) => allowed(p.path) && !roots.some((r) => trimSep(r) === p.path)),
  ];

  const join = (dir: string) => (at?.path ? at.path.replace(/[\\/]$/, "") + (at.path.includes("\\") ? "\\" : "/") + dir : dir);

  const chooseWithDialog = async () => {
    const dir = await open({ directory: true, title: "Pick a folder to share", defaultPath: at?.path || places[0]?.path });
    if (typeof dir !== "string") return;
    if (allowed(dir)) onPick(dir);
    else setOutside(dir);
  };

  const allowAndPick = async () => {
    const settings = useStore.getState().settings;
    if (!settings) return;
    try {
      await useStore.getState().saveSettings({ ...settings, roots: [...settings.roots, outside] });
      onPick(outside);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal picker-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-h">
          <b>Pick a folder to share</b>
          <span className="spacer" />
          <button onClick={onClose}>Cancel</button>
        </div>
        <div className="modal-body pad">
          {local && (
            <div className="row">
              <button className="primary" onClick={() => void chooseWithDialog()}>
                Choose a folder…
              </button>
              <span className="dim small">opens your usual folder window, or browse below</span>
            </div>
          )}
          {outside && (
            <div className="callout warn">
              <div className="small">
                <code>{outside}</code> isn't inside an allowed folder, so it can't be shared yet. Allowing it lets you
                share it and anything inside it.
              </div>
              <button className="primary" onClick={() => void allowAndPick()}>
                Allow and share
              </button>
              <button onClick={() => setOutside("")}>Cancel</button>
            </div>
          )}

          {shortcuts.length > 0 && (
            <div className="places">
              {shortcuts.map((p) => (
                <button
                  key={p.path}
                  className={"place" + (at?.path && trimSep(at.path) === trimSep(p.path) ? " active" : "")}
                  title={p.path}
                  onClick={() => void go(p.path)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          <div className="crumbs">
            {at?.path ? (
              crumbs(at.path).map((c, i, all) => (
                <span key={c}>
                  {i > 0 && !all[i - 1].endsWith("/") && !all[i - 1].endsWith("\\") && <span className="dim">/</span>}
                  {allowed(c) && c !== at.path ? (
                    <button className="crumb" onClick={() => void go(c)}>
                      {i === 0 ? c : baseName(c)}
                    </button>
                  ) : (
                    <span className={"crumb" + (c === at.path ? " here" : " dim")}>{i === 0 ? c : baseName(c)}</span>
                  )}
                </span>
              ))
            ) : (
              <span className="dim">Allowed folders</span>
            )}
          </div>
          {error && (
            <div className="bad small">
              <Linkify text={error} />
            </div>
          )}
          <ul className="picker">
            {at?.dirs.map((d) => (
              <li key={d} onClick={() => void go(at.path ? join(d) : d)}>
                <span className="folder-icon" />
                <span className="grow">{d}</span>
                <span className="dim">{"\u203A"}</span>
              </li>
            ))}
            {at && at.dirs.length === 0 && (
              <li className="dim static">
                {at.path ? "No folders inside this one." : "No allowed folders yet. Add one on the Hosting page."}
              </li>
            )}
          </ul>
          <div className="dim small">
            Click a folder to open it, then press Share. Only folders inside the allowed folders
            {local ? " (set on the Hosting page)" : ""} are shown.
          </div>
        </div>
        <div className="modal-foot">
          {at?.path && (
            <span className="dim small ellipsis" title={at.path}>
              {at.path}
            </span>
          )}
          <span className="spacer" />
          <button className="primary" disabled={!at?.path} onClick={() => at?.path && onPick(at.path)}>
            {at?.path ? `Share \u201C${baseName(at.path)}\u201D` : "Open a folder first"}
          </button>
        </div>
      </div>
    </div>
  );
}
