import type { ReactNode } from "react";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import { useStore } from "../state/store";

const URL_RE = /(https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?])/g;

export function ExtLink({ href, children, code }: { href: string; children?: ReactNode; code?: boolean }) {
  const text = children ?? href;
  return (
    <a
      href={href}
      className="inline-link"
      title={href}
      onClick={(e) => {
        e.preventDefault();
        void openUrl(href);
      }}
    >
      {code ? <code>{text}</code> : text}
    </a>
  );
}

/// A folder on this computer, opened in the file manager.
export function PathLink({ path, className }: { path: string; className?: string }) {
  return (
    <a
      href="#"
      className={"inline-link " + (className ?? "")}
      title="Open folder"
      onClick={(e) => {
        e.preventDefault();
        // Windows only opens "X:" as a folder with the trailing slash.
        const p = /^[a-zA-Z]:$/.test(path) ? path + "\\" : path;
        openPath(p).catch((err) => useStore.getState().say(`Can't open ${path}: ${err}`));
      }}
    >
      <code>{path}</code>
    </a>
  );
}

export function Linkify({ text }: { text: string }) {
  return <>{text.split(URL_RE).map((part, i) => (i % 2 === 1 ? <ExtLink key={i} href={part} /> : part))}</>;
}
