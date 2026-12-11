import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  definePluginApp,
  experimental_Icon as Icon,
  experimental_ThreadTitleText as ThreadTitleText,
  experimental_threadDisplayTitle,
  experimental_usePluginId,
  experimental_useSidebarThreads,
  useBbNavigate,
  useSdk,
  type PluginBrowserBbSdk,
  type PluginHomepageSectionProps,
} from "@get-bb/plugin-sdk/app";
import "./app.css";

type Threads = Awaited<ReturnType<PluginBrowserBbSdk["threads"]["list"]>>;
type Archive = {
  status: "loading" | "ready" | "error";
  threads: Threads;
  hasMore: boolean;
};
type MoreRequest = { index: number; button: HTMLButtonElement; focused: Element | null };

const pageSize = 5;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function RecentThreads({ projectId }: PluginHomepageSectionProps) {
  const pluginId = experimental_usePluginId();
  const marker = useRef<HTMLDivElement>(null);
  const [compactComposer, setCompactComposer] = useState<Element | null>(null);

  useLayoutEffect(() => {
    // BB 0.52 pins the compact composer below its homepage slots. Adjust that
    // layout only when both of its markers are present, otherwise use the slot.
    const compactHome = marker.current?.closest(
      '[data-testid="root-compose-compact-scroll-content"]',
    )?.closest('[data-testid="root-compose-compact-home"]');
    setCompactComposer(
      compactHome?.querySelector('[data-testid="root-compose-compact-composer"]') ?? null,
    );
  }, []);

  const archive = projectId ? <ProjectArchive key={projectId} projectId={projectId} /> : null;
  return (
    <div ref={marker} className="recent-threads-slot">
      {archive && compactComposer
        ? createPortal(
            <div
              className="recent-threads-compact"
              data-bb-plugin={pluginId}
              data-bb-plugin-root=""
              data-bb-portaled-overlay=""
              {...{ [`data-bb-plugin-scope-${pluginId}`]: "" }}
            >
              {archive}
            </div>,
            compactComposer,
          )
        : archive}
    </div>
  );
}

function ProjectArchive({ projectId }: { projectId: string }) {
  const storageKey = `bb:recent-threads:collapsed:${projectId}`;
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem(storageKey) !== "true";
    } catch {
      return true;
    }
  });
  const panelId = useId();
  return (
    <>
      <h2 className="text-sm font-semibold">
        <button
          type="button"
          className="flex min-h-9 w-full items-center gap-1.5 rounded-md text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => {
            setExpanded(!expanded);
            try {
              localStorage.setItem(storageKey, String(expanded));
            } catch {
              // The toggle still works for this view without storage.
            }
          }}
        >
          <Icon name={expanded ? "ChevronDown" : "ChevronRight"} aria-hidden className="size-4" />
          Recent chats
        </button>
      </h2>
      <div id={panelId} className="recent-threads-panel" hidden={!expanded}>
        <ArchiveList projectId={projectId} expanded={expanded} />
      </div>
    </>
  );
}

function ArchiveList({ projectId, expanded }: { projectId: string; expanded: boolean }) {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const list = useRef<HTMLUListElement>(null);
  const moreRequest = useRef<MoreRequest | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const [revision, setRevision] = useState(0);
  const [archive, setArchive] = useState<Archive>({
    status: "loading",
    threads: [],
    hasMore: false,
  });
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    if (!expanded) return;
    const invalidate = () => setRevision((value) => value + 1);
    const stopThreads = sdk.subscribe({
      event: "thread:changed",
      callback: ({ changes, metadata }) => {
        if (metadata?.projectId && metadata.projectId !== projectId) return;
        if (changes.some((change) => (
          change === "archived-changed" || change === "thread-deleted" || change === "title-changed"
        ))) invalidate();
      },
    });
    const stopConnection = sdk.subscribe({
      event: "realtime:connection",
      callback: ({ state }) => {
        if (state === "connected") invalidate();
      },
    });
    return () => {
      stopThreads();
      stopConnection();
    };
  }, [sdk, projectId, expanded]);

  useEffect(() => {
    if (!expanded) return;
    const request = new AbortController();
    const { signal } = request;
    setArchive((previous) => ({ ...previous, status: "loading" }));
    void sdk.threads.list({ projectId, archived: true, limit: limit + 1, signal }).then(
      (rows) => {
        if (!signal.aborted) {
          setArchive({
            status: "ready",
            threads: rows.slice(0, limit),
            hasMore: rows.length > limit,
          });
        }
      },
      () => {
        if (!signal.aborted) setArchive((previous) => ({ ...previous, status: "error" }));
      },
    );
    return () => request.abort();
  }, [sdk, projectId, limit, expanded, revision]);

  const sidebar = experimental_useSidebarThreads({
    experimental_enabled: expanded,
    experimental_projectFilter: { projectId },
  });
  const openIds = new Set(sidebar.threads.map((thread) => thread.id));
  const visibleThreads = archive.threads.filter((thread) => !openIds.has(thread.id));

  useLayoutEffect(() => {
    if (!expanded || archive.status === "error") {
      moreRequest.current = null;
      return;
    }
    const request = moreRequest.current;
    if (archive.status !== "ready" || request === null) return;
    moreRequest.current = null;
    const wasFocused = request.focused === request.button;
    const focusStayedPut = document.activeElement === request.focused
      || (wasFocused && !request.button.isConnected && document.activeElement === document.body);
    if (!focusStayedPut) return;

    const link = list.current?.children[request.index]?.querySelector("a");
    if (wasFocused) link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: "nearest" });
  }, [archive, expanded]);

  return (
    <>
      <ul ref={list} className="divide-y divide-border">
        {visibleThreads.map((thread) => (
          <li key={thread.id}>
            <a
              href={navigate.experimental_threadHref(thread.id)}
              className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Icon
                name="Archive"
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
              <ThreadTitleText
                title={experimental_threadDisplayTitle(thread)}
                tooltip
                className="min-w-0 flex-1 truncate"
              />
              {thread.archivedAt !== null && (
                <time
                  dateTime={new Date(thread.archivedAt).toISOString()}
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {dateFormat.format(thread.archivedAt)}
                </time>
              )}
            </a>
          </li>
        ))}
      </ul>
      {archive.status === "loading" && visibleThreads.length === 0 && (
        <p role="status" className="px-2 py-2 text-sm text-muted-foreground">Loading recent chats…</p>
      )}
      {archive.status === "ready" && visibleThreads.length === 0 && (
        <p role="status" className="px-2 py-2 text-sm text-muted-foreground">No archived chats in this project.</p>
      )}
      {archive.status === "error" ? (
        <div className="flex items-center gap-2 px-2 text-sm">
          <p role="status" className="text-muted-foreground">Couldn’t load recent chats.</p>
          <button type="button" className="min-h-9 rounded-md underline" onClick={refresh}>Try again</button>
        </div>
      ) : archive.hasMore && (
        <button
          type="button"
          className="min-h-9 rounded-md px-2 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-disabled:text-muted-foreground"
          aria-disabled={archive.status === "loading"}
          onClick={(event) => {
            if (archive.status !== "ready" || moreRequest.current !== null) return;
            moreRequest.current = {
              index: visibleThreads.length,
              button: event.currentTarget,
              focused: document.activeElement,
            };
            setLimit((value) => value + pageSize);
          }}
        >
          {archive.status === "loading" ? "Loading…" : "More chats"}
        </button>
      )}
    </>
  );
}

export default definePluginApp((app) => {
  app.slots.homepageSection({
    id: "recent-chats",
    title: "Recent chats",
    component: RecentThreads,
  });
});
