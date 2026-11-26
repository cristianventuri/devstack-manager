import { Bug, CircleCheck, Clock, Copy, ListPlus, LocateFixed, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { actions } from "../actions";
import type { ErrorBlock, Session } from "../api/types";
import { Resizer } from "../components/Resizer";
import { Button, EmptyState, IconButton } from "../components/ui";
import { DEFAULT_PREFS } from "../prefs";
import { copyText } from "../lib/clipboard";
import { setState, useStore } from "../store";
import { searchTerminal } from "./terminals";

const EMPTY: ErrorBlock[] = [];

function ErrorCard({ block, sessionId }: { block: ErrorBlock; sessionId: string }) {
  const { t, i18n } = useTranslation();
  const time = (ms: number) => new Date(ms).toLocaleTimeString(i18n.language);
  const [expanded, setExpanded] = useState(false);
  const [first, ...rest] = block.lines;
  const long = block.lines.length > 9;

  return (
    <div className="animate-fade-up rounded-xl bg-red-500/[0.05] ring-1 ring-red-500/15">
      <div className="flex items-center gap-1.5 px-3 pt-2 text-[11px] text-zinc-500">
        <Clock className="h-3 w-3" />
        {time(block.lastAt)}
        {block.count > 1 && <span className="rounded bg-red-500/15 px-1.5 font-semibold text-red-300">×{block.count}</span>}
        <div className="ml-auto flex items-center">
          <Button size="xs" variant="ghost" onClick={() => copyText(block.lines.join("\n"), t("errorsPanel.copied"))}>
            <Copy className="h-3 w-3" /> {t("errorsPanel.copy")}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            title={t("errorsPanel.contextHint")}
            onClick={() => copyText([...block.context, ...block.lines].join("\n"), t("errorsPanel.copiedWithContext"))}
          >
            <ListPlus className="h-3 w-3" /> {t("errorsPanel.context")}
          </Button>
          <IconButton size="sm" label={t("errorsPanel.locate")} onClick={() => searchTerminal(sessionId, first.trim().slice(0, 120), "previous")}>
            <LocateFixed className="h-3 w-3" />
          </IconButton>
        </div>
      </div>
      <pre className={`mx-3 mt-1.5 mb-2.5 overflow-x-auto font-mono text-[11.5px] leading-5 whitespace-pre ${expanded || !long ? "" : "max-h-44 overflow-y-hidden"}`}>
        <span className="text-red-300">{first}</span>
        {rest.length > 0 && <span className="text-zinc-400">{"\n" + rest.join("\n")}</span>}
      </pre>
      {long && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="w-full border-t border-red-500/10 py-1.5 text-[11px] font-medium text-zinc-400 hover:text-white">
          {expanded ? t("errorsPanel.showLess") : t("errorsPanel.showAll", { count: block.lines.length })}
        </button>
      )}
    </div>
  );
}

export function ErrorsPanel({ session }: { session: Session }) {
  const { t } = useTranslation();
  const blocks = useStore((s) => s.errors[session.id]) ?? EMPTY;
  const width = useStore((s) => s.errorsWidth);
  const newestFirst = [...blocks].reverse();

  const copyAll = () => copyText(blocks.map((b) => b.lines.join("\n")).join("\n\n"), t("errorsPanel.copiedAll", { count: blocks.length }));

  return (
    <aside style={{ width }} className="relative flex max-w-[60%] shrink-0 flex-col border-l border-white/[0.06] bg-zinc-950/70">
      <Resizer
        edge="left"
        width={width}
        min={300}
        max={1000}
        defaultWidth={DEFAULT_PREFS.errorsWidth}
        label={t("errorsPanel.resize")}
        onResize={(errorsWidth) => setState({ errorsWidth })}
      />
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-white/[0.06] pr-1.5 pl-3">
        <Bug className="h-4 w-4 text-red-400" />
        <span className="text-[12.5px] font-semibold text-zinc-100">{t("errorsPanel.title")}</span>
        <span className="rounded-md bg-white/[0.05] px-1.5 text-[11px] text-zinc-400 tabular-nums">{blocks.length}</span>
        <div className="ml-auto flex items-center">
          {blocks.length > 0 && (
            <>
              <Button size="xs" variant="ghost" onClick={copyAll}>
                <Copy className="h-3 w-3" /> {t("errorsPanel.copyAll")}
              </Button>
              <IconButton size="sm" label={t("errorsPanel.clear")} onClick={() => actions.clearErrors(session.id)}>
                <Trash2 className="h-3.5 w-3.5" />
              </IconButton>
            </>
          )}
          <IconButton size="sm" label={t("errorsPanel.close")} onClick={() => setState({ errorsOpen: false })}>
            <X className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {newestFirst.length ? (
          newestFirst.map((block) => <ErrorCard key={block.id} block={block} sessionId={session.id} />)
        ) : (
          <EmptyState
            icon={<CircleCheck className="h-6 w-6" />}
            title={t("errorsPanel.emptyTitle")}
            description={t("errorsPanel.emptyDescription")}
          />
        )}
      </div>
    </aside>
  );
}
