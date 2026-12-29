import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useWorkspaceData } from "../context/WorkspaceDataContext";

interface Item {
  id: string;
  label: string;
  detail: string;
  run: () => void;
}

export const CommandPalette: React.FC<{ onClose: () => void; onTeam: () => void; onTheme: () => void }> = ({ onClose, onTeam, onTheme }) => {
  const navigate = useNavigate();
  const { getIncidents, documents, refreshIncidents, refreshKnowledge } = useWorkspaceData();
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const incidents = getIncidents("ALL");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    refreshIncidents("ALL");
    refreshKnowledge();
    return () => element?.close();
  }, [refreshIncidents, refreshKnowledge]);

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => navigate(to);
    const all: Item[] = [
      { id: "new", label: "New incident", detail: "Paste an error log", run: go("/war-room") },
      { id: "incidents", label: "Incidents", detail: "Page", run: go("/incidents") },
      { id: "runbooks", label: "Runbooks", detail: "Page", run: go("/knowledge") },
      { id: "team", label: "Team and invite code", detail: "Settings", run: onTeam },
      { id: "theme", label: "Switch light or dark", detail: "Settings", run: onTheme },
      ...incidents.map((i) => ({ id: i.id, label: i.title, detail: `${i.severity}, ${i.status.toLowerCase()}, ${i.service_name}`, run: go(`/incidents/${i.id}`) })),
      ...documents.map((d) => ({ id: d.id, label: d.file_name, detail: "Runbook", run: go("/knowledge") })),
    ];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((item) => words.every((w) => `${item.label} ${item.detail}`.toLowerCase().includes(w))).slice(0, 9);
  }, [query, incidents, documents, navigate, onTeam, onTheme]);

  const choose = (item?: Item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      choose(items[active]);
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    setActive((n) => (n + (e.key === "ArrowDown" ? 1 : items.length - 1)) % Math.max(1, items.length));
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Search"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="!mt-[12vh] !mx-auto w-[calc(100vw-2rem)] max-w-xl p-0 rounded-xl bg-surface text-ink border border-line shadow-2xl backdrop:bg-black/40"
    >
      <input
        autoFocus
        role="combobox"
        aria-expanded
        aria-controls="palette-list"
        aria-activedescendant={items[active] && `palette-${items[active].id}`}
        aria-label="Search incidents, runbooks and pages"
        placeholder="Search incidents, runbooks and pages"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        className="w-full h-14 px-5 bg-transparent text-base outline-none border-b border-line"
      />
      <ul id="palette-list" ref={list} role="listbox" className="p-2 max-h-[50vh] overflow-y-auto">
        {items.map((item, i) => (
          <li
            key={item.id}
            id={`palette-${item.id}`}
            role="option"
            aria-selected={i === active}
            onMouseMove={() => setActive(i)}
            onClick={() => choose(item)}
            className={`flex items-baseline justify-between gap-4 px-3 py-2.5 rounded-md cursor-pointer ${i === active ? "bg-sunken" : ""}`}
          >
            <span className="font-medium truncate">{item.label}</span>
            <span className="text-[13px] text-ink-faint shrink-0">{item.detail}</span>
          </li>
        ))}
        {items.length === 0 && <li className="px-3 py-6 text-center text-ink-soft">Nothing matches &ldquo;{query}&rdquo;.</li>}
      </ul>
    </dialog>
  );
};
