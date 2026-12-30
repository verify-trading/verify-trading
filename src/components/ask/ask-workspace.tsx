"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, Suspense, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useDropzone } from "react-dropzone";

import {
  extractAssistantCard,
  extractSessionData,
  extractUiMeta,
  getAssistantTextPreview,
  deleteAskSession,
  fetchHistoryPage,
  fetchSessionList,
  fileToDataUrl,
  isDefined,
  type AskChatMessage,
} from "@/components/ask/ask-chat-helpers";
import { createAskChatFetch } from "@/components/ask/ask-chat-fetch";
import { AskComposer } from "@/components/ask/ask-composer";
import { AskEmptyState } from "@/components/ask/ask-empty-state";
import { AskImageModal } from "@/components/ask/ask-image-modal";
import { AskSessionSidebar } from "@/components/ask/ask-session-sidebar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { AskStarterRow } from "@/components/ask/ask-starter-row";
import { AskThread } from "@/components/ask/ask-thread";
import {
  mapPersistedMessageToStoreMessage,
  useAskStore,
  type AskMessage,
} from "@/components/ask/store";
import { useAskStarters } from "@/components/ask/use-ask-starters";
import { useVisualViewportKeyboardInset } from "@/components/ask/use-visual-viewport-keyboard-inset";
import {
  ASK_USER_MESSAGE_INVALID_RESPONSE,
  getUserMessageFromAskChatError,
} from "@/lib/ask/ask-failure";
import { ASK_ATTACHMENT_MAX_BYTES } from "@/lib/ask/config";
import type { AskSessionListItem } from "@/lib/ask/contracts";
import { defaultAskImagePrompt } from "@/lib/ask/prompt";
import {
  ASK_PINNED_THRESHOLD_PX,
  isPinnedNearBottom,
} from "@/lib/ask/scroll-thread";
import {
  ASK_DRAFT_HEADER,
  askCardDraftSchema,
  askToolStatusSchema,
  type AskCardDraft,
  type AskToolStatus,
} from "@/lib/ask/stream";
import { useVisitorCountry } from "@/lib/compare/visitor-country";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { getAccountMenuQueryKey } from "@/lib/auth/account-menu-query";
import { logger } from "@/lib/observability/logger";
import { loadAskUsageState } from "@/lib/rate-limit/load-ask-usage";
import { FREE_DAILY_ASK_LIMIT, PRO_DAILY_ASK_LIMIT } from "@/lib/rate-limit/usage";
import { useSupabaseAuth } from "@/lib/supabase/auth-context";

const ASK_SESSION_PAGE_SIZE = 40;
const FIRST_CHECK_COMPLETED_KEY_PREFIX = "vt_first_check_completed";
const InitialAskSessionContext = createContext<string | null>(null);

function parseUrlSessionId(value: string | null) {
  if (!value) {
    return null;
  }

  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  )
    ? value
    : null;
}

function subscribeToMobileLayout(onStoreChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia("(max-width: 1023px)");
  query.addEventListener("change", onStoreChange);
  return () => query.removeEventListener("change", onStoreChange);
}

function getMobileLayoutSnapshot() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 1023px)").matches
  );
}

function mapPersistedMessages(messages: Parameters<typeof mapPersistedMessageToStoreMessage>[0][]) {
  const mappedMessages: AskMessage[] = [];
  for (const message of messages) {
    const mappedMessage = mapPersistedMessageToStoreMessage(message);
    if (isDefined(mappedMessage)) {
      mappedMessages.push(mappedMessage);
    }
  }
  return mappedMessages;
}

/** Optimistic sidebar title; the server recomputes the stored one in ask/persistence. */
function inferSessionTitleFromSubmission(message: string, attachmentFileName?: string | null) {
  return (message.trim() || attachmentFileName?.trim() || "Chart Upload").slice(0, 80);
}

function scrollElementToBottom(viewport: HTMLElement, behavior: ScrollBehavior) {
  const top = viewport.scrollHeight;
  if (typeof viewport.scrollTo === "function") {
    viewport.scrollTo({ top, behavior });
  } else {
    viewport.scrollTop = top;
  }
}

function buildInitialToolStatus(hasImage: boolean): AskToolStatus {
  return {
    id: crypto.randomUUID(),
    phase: "thinking",
    label: hasImage ? "Reading your chart" : "Thinking through your question",
    detail: hasImage
      ? "Pulling context from the uploaded image before answering."
      : "Deciding which checks or live tools are actually needed.",
  };
}

function trackFirstCheckCompleted(userId: string | undefined, hasImage: boolean) {
  const storageKey = `${FIRST_CHECK_COMPLETED_KEY_PREFIX}:${userId ?? "anonymous"}`;
  if (window.localStorage.getItem(storageKey) === "true") {
    return;
  }

  trackAnalyticsEvent(ANALYTICS_EVENTS.firstCheckCompleted, {
    source: "ask",
    has_image: hasImage,
  });
  window.localStorage.setItem(storageKey, "true");
}

function isAskLimitError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === "object" && cause !== null && "code" in cause) {
    const code = (cause as { code: unknown }).code;
    return code === "daily_limit" || code === "pro_fair_use_limit";
  }

  return (
    error instanceof Error &&
    /used today|free chats|free queries|pro fair-use chats/i.test(error.message)
  );
}

function AskWorkspaceContent() {
  const { replace } = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { supabase, user } = useSupabaseAuth();
  const initialUrlSessionId = use(InitialAskSessionContext);
  const urlSessionId = useMemo(
    () =>
      parseUrlSessionId(searchParams.get("session")) ?? parseUrlSessionId(initialUrlSessionId),
    [initialUrlSessionId, searchParams],
  );
  const [activeImagePreview, setActiveImagePreview] = useState<{
    src: string;
    alt: string;
  } | null>(null);
  const [sessions, setSessions] = useState<AskSessionListItem[]>([]);
  const [sessionsCursor, setSessionsCursor] = useState<string | null>(null);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [isLoadingMoreSessions, setIsLoadingMoreSessions] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (
      typeof window.matchMedia === "function" &&
      !window.matchMedia("(min-width: 1024px)").matches
    ) {
      setSidebarCollapsed(true);
    }
  }, []);

  const collapseSidebarIfMobile = useCallback(() => {
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      setSidebarCollapsed(true);
    }
  }, []);

  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; title: string } | null>(null);
  const [isDeletingSession, setIsDeletingSession] = useState(false);
  const threadViewportRef = useRef<HTMLDivElement | null>(null);
  const threadBottomRef = useRef<HTMLDivElement | null>(null);
  const pendingUrlSessionRef = useRef<string | null | undefined>(undefined);
  /** True while store is cleared to null but `?session=` may still be stale for a frame — avoid URL "resolving" skeleton. */
  const clearingAskUrlSessionRef = useRef(false);
  const hydratedSessionRef = useRef<string | null>(null);
  const pendingAssistantAttachmentRef = useRef<string | undefined>(undefined);
  const pendingSessionTitleRef = useRef<string | null>(null);
  const pendingRequestRef = useRef(false);
  const pendingPrependRef = useRef<{
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const composerStripRef = useRef<HTMLDivElement | null>(null);
  const isMobileLayout = useSyncExternalStore(
    subscribeToMobileLayout,
    getMobileLayoutSnapshot,
    () => false,
  );
  const [composerStripHeight, setComposerStripHeight] = useState(0);
  const [prefillFocusSignal, setPrefillFocusSignal] = useState(0);
  const handledPrefillRef = useRef<string | null>(null);
  const [cardDraft, setCardDraft] = useState<AskCardDraft | null>(null);
  const [liveToolStatuses, setLiveToolStatuses] = useState<AskToolStatus[]>([]);
  const [isDailyLimitReached, setIsDailyLimitReached] = useState(false);
  const [askUsageTier, setAskUsageTier] = useState<"free" | "pro">("free");

  // Only while Ask is mounted on mobile. Desktop should rely on the route shell's
  // height constraints instead of globally locking document scroll.
  useEffect(() => {
    if (!isMobileLayout || typeof document === "undefined") {
      return;
    }

    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overscrollBehavior = "none";
    window.scrollTo(0, 0);

    const fixWindowScroll = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    const vv = window.visualViewport;
    vv?.addEventListener("scroll", fixWindowScroll, { passive: true });
    window.addEventListener("scroll", fixWindowScroll, { passive: true });

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
      vv?.removeEventListener("scroll", fixWindowScroll);
      window.removeEventListener("scroll", fixWindowScroll);
    };
  }, [isMobileLayout]);

  const {
    draft,
    attachment,
    error,
    messages,
    historyCursor,
    isLoadingHistory,
    isLoadingOlder,
    sessionId,
    setDraft,
    setAttachment,
    clearAttachment,
    setSessionId,
    openSession,
    setError,
    startHistoryLoad,
    finishHistoryLoad,
    startOlderLoad,
    finishOlderLoad,
    hydrateThread,
    prependHistoryPage,
    appendUserMessage,
    appendAssistantCard,
    historyWindow,
  } = useAskStore();

  const keyboardInsetPx = useVisualViewportKeyboardInset(isMobileLayout);
  // Lift by whatever the visual viewport says is obscured, on any mobile platform.
  // This used to be gated to Android because layout.tsx asks for
  // interactive-widget=resizes-content, which shrinks the layout viewport so a
  // fixed-bottom composer clears the keyboard on its own. But interactive-widget is a
  // Chromium feature — iOS Safari ignores it and keeps resizes-visual, so the layout
  // viewport stays full height, the composer sits behind the keyboard, and iPhone users
  // see blank space where the input should be.
  // Gating on the measured inset instead of the user agent is self-correcting: where
  // resizes-content does apply, the inset collapses to ~0 and this contributes nothing,
  // so there is no double-compensation.
  const composerKeyboardLiftPx = isMobileLayout ? keyboardInsetPx : 0;

  useLayoutEffect(() => {
    const el = composerStripRef.current;
    if (!el) {
      return;
    }

    const measure = () => {
      setComposerStripHeight(el.getBoundingClientRect().height);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isMobileLayout, error, draft, attachment, messages.length]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport<AskChatMessage>({
        api: "/api/ask",
        headers: { [ASK_DRAFT_HEADER]: "1" },
        fetch: createAskChatFetch(),
      }),
    [],
  );

  const { sendMessage, setMessages: clearTransportMessages, status } =
    useChat<AskChatMessage>({
      transport,
      onData: (dataPart) => {
        if (!pendingRequestRef.current) return;
        if (dataPart.type === "data-card-draft") {
          const parsed = askCardDraftSchema.safeParse(dataPart.data);
          scrollToLatestIfPinned();
          setCardDraft(parsed.success ? parsed.data : null);
          return;
        }
        if (dataPart.type !== "data-tool-status") {
          return;
        }

        const parsed = askToolStatusSchema.safeParse(dataPart.data);
        if (!parsed.success) {
          return;
        }

        setLiveToolStatuses((current) => {
          const previous = current[current.length - 1];
          if (
            previous &&
            previous.label === parsed.data.label &&
            previous.phase === parsed.data.phase &&
            previous.detail === parsed.data.detail
          ) {
            return current;
          }

          return [...current.slice(-3), parsed.data];
        });
      },
      onFinish: ({ message, isAbort, isDisconnect, isError }) => {
        if (!pendingRequestRef.current) return;
        if (isAbort || isDisconnect || isError) {
          failAskRequest(new Error("Ask stream interrupted"), ASK_USER_MESSAGE_INVALID_RESPONSE);
          return;
        }
        setCardDraft(null);
        const card = extractAssistantCard(message);
        const sessionData = extractSessionData(message);
        const attachmentPreviewUrl = pendingAssistantAttachmentRef.current;

        setLiveToolStatuses([]);
        pendingRequestRef.current = false;
        clearTransportMessages([]);

        if (!card) {
          pendingSessionTitleRef.current = null;
          pendingAssistantAttachmentRef.current = undefined;
          logger.warn("Ask stream finished without a parseable card.", {
            textPreview: getAssistantTextPreview(message),
          });
          setError(ASK_USER_MESSAGE_INVALID_RESPONSE);
          scrollToLatest();
          return;
        }

        appendAssistantCard(card, extractUiMeta(message), attachmentPreviewUrl);
        trackFirstCheckCompleted(user?.id, Boolean(attachmentPreviewUrl));
        const resolvedSessionId = sessionData?.sessionId ?? useAskStore.getState().sessionId;
        const pendingSessionTitle = pendingSessionTitleRef.current;

        if (resolvedSessionId) {
          setSessionId(resolvedSessionId);
          hydratedSessionRef.current = resolvedSessionId;
          replaceSessionUrl(resolvedSessionId);

          if (pendingSessionTitle) {
            upsertSession(resolvedSessionId, pendingSessionTitle);
          }
        }

        pendingSessionTitleRef.current = null;
        pendingAssistantAttachmentRef.current = undefined;
        refreshUsageUi();
        scrollToLatest();
      },
      onError: (err) => {
        if (pendingRequestRef.current) {
          failAskRequest(err, getUserMessageFromAskChatError(err));
        }
      },
    });

  const isSubmitting = status === "submitted" || status === "streaming";
  // Text stays available for free discovery questions; the server enforces quota on substantive answers.
  const isComposerLocked = isDailyLimitReached && !isSubmitting && Boolean(attachment);
  const isOpeningSession = Boolean(sessionId) && messages.length === 0 && !error;
  /** `router.replace` can lag `useSearchParams`; store already matches `pendingUrlSessionRef`. */
  const urlCatchingUpToStore =
    sessionId !== null &&
    pendingUrlSessionRef.current === sessionId &&
    urlSessionId !== sessionId;
  const isResolvingUrlSession =
    Boolean(urlSessionId) &&
    messages.length === 0 &&
    !error &&
    !clearingAskUrlSessionRef.current &&
    !urlCatchingUpToStore &&
    (sessionId !== urlSessionId || hydratedSessionRef.current !== urlSessionId);

  const country = useVisitorCountry();
  const isEmptyChat = messages.length === 0 && !isResolvingUrlSession && !isOpeningSession && !isLoadingHistory;
  const { data: starters, refetch: refetchStarters } = useAskStarters({ country, enabled: isEmptyChat });
  const showStarters = isEmptyChat && !draft && !attachment;

  const upsertSession = useCallback((nextSessionId: string, title: string) => {
    const updatedAt = new Date().toISOString();

    setSessions((currentSessions) => [
      {
        id: nextSessionId,
        title,
        updatedAt,
      },
      ...currentSessions.filter((session) => session.id !== nextSessionId),
    ]);
  }, []);

  const refreshSessions = useCallback(async () => {
    try {
      const page = await fetchSessionList(ASK_SESSION_PAGE_SIZE);
      setSessions(page.sessions);
      setSessionsCursor(page.nextCursor);
    } finally {
      setIsLoadingSessions(false);
    }
  }, []);

  const refreshUsageState = useCallback(async () => {
    if (!supabase || !user?.id) {
      setIsDailyLimitReached(false);
      setAskUsageTier("free");
      return;
    }

    try {
      const usageState = await loadAskUsageState(supabase, user.id);
      setIsDailyLimitReached(usageState.isExhausted);
      setAskUsageTier(usageState.tier);
    } catch {
      // Keep the current lock state if usage refresh fails.
    }
  }, [supabase, user?.id]);

  const refreshUsageUi = useCallback(() => {
    void refreshUsageState();
    if (user?.id) {
      void queryClient.invalidateQueries({
        queryKey: getAccountMenuQueryKey(user.id),
        refetchType: "active",
      });
    }
  }, [queryClient, refreshUsageState, user?.id]);

  const loadMoreSessions = useCallback(async () => {
    if (!sessionsCursor || isLoadingSessions || isLoadingMoreSessions) {
      return;
    }

    setIsLoadingMoreSessions(true);

    try {
      const page = await fetchSessionList(ASK_SESSION_PAGE_SIZE, sessionsCursor);
      setSessions((currentSessions) => [
        ...currentSessions,
        ...page.sessions.filter(
          (nextSession) =>
            !currentSessions.some((currentSession) => currentSession.id === nextSession.id),
        ),
      ]);
      setSessionsCursor(page.nextCursor);
    } finally {
      setIsLoadingMoreSessions(false);
    }
  }, [isLoadingMoreSessions, isLoadingSessions, sessionsCursor]);

  const replaceSessionUrl = useCallback((nextSessionId: string | null) => {
    pendingUrlSessionRef.current = nextSessionId;
    const params = new URLSearchParams(searchParams.toString());
    if (nextSessionId) {
      params.set("session", nextSessionId);
    } else {
      params.delete("session");
    }

    const nextUrl = params.size > 0 ? `${pathname}?${params.toString()}` : pathname;
    replace(nextUrl, { scroll: false });
  }, [pathname, replace, searchParams]);

  const activateSession = useCallback((nextSessionId: string | null) => {
    pendingSessionTitleRef.current = null;
    pendingAssistantAttachmentRef.current = undefined;
    pendingRequestRef.current = false;
    setCardDraft(null);
    clearTransportMessages([]);
    hydratedSessionRef.current = null;
    clearingAskUrlSessionRef.current = nextSessionId === null;
    openSession(nextSessionId);
    replaceSessionUrl(nextSessionId);
  }, [clearTransportMessages, openSession, replaceSessionUrl]);

  const confirmDeleteSession = useCallback(async () => {
    if (!deleteConfirm) {
      return;
    }

    setIsDeletingSession(true);
    setError(null);
    const targetId = deleteConfirm.id;

    try {
      await deleteAskSession(targetId);
      setDeleteConfirm(null);
      if (sessionId === targetId) {
        activateSession(null);
      }
      await refreshSessions();
    } catch {
      setError("Could not delete that session.");
    } finally {
      setIsDeletingSession(false);
    }
  }, [activateSession, deleteConfirm, refreshSessions, sessionId, setError]);

  function openImagePreview(src: string, alt: string) {
    setActiveImagePreview({ src, alt });
  }

  /** A hit limit is not an error banner — the usage refresh renders the limit card instead. */
  function failAskRequest(error: unknown, message: string) {
    setCardDraft(null);
    setLiveToolStatuses([]);
    pendingSessionTitleRef.current = null;
    pendingAssistantAttachmentRef.current = undefined;
    pendingRequestRef.current = false;
    clearTransportMessages([]);

    if (isAskLimitError(error)) {
      refreshUsageUi();
      setError(null);
    } else {
      setError(message);
    }
    scrollToLatest();
  }

  function scrollToLatest(behavior: ScrollBehavior = "smooth") {
    requestAnimationFrame(() => {
      const viewport = threadViewportRef.current;
      if (!viewport || useAskStore.getState().messages.length === 0) {
        return;
      }

      scrollElementToBottom(viewport, behavior);
      requestAnimationFrame(() => scrollElementToBottom(viewport, behavior));
    });
  }

  /** Only nudge when already near the end — otherwise every image decode yanks the reader off older messages. */
  function scrollToLatestIfPinned(behavior: ScrollBehavior = "auto") {
    const viewport = threadViewportRef.current;
    if (!viewport || useAskStore.getState().messages.length === 0) {
      return;
    }

    if (!isPinnedNearBottom(viewport, ASK_PINNED_THRESHOLD_PX)) {
      return;
    }

    requestAnimationFrame(() => scrollElementToBottom(viewport, behavior));
  }

  async function loadOlderMessages() {
    if (!sessionId || !historyCursor || isLoadingOlder) {
      return;
    }

    startOlderLoad();
    const viewport = threadViewportRef.current;
    if (viewport) {
      pendingPrependRef.current = {
        scrollHeight: viewport.scrollHeight,
        scrollTop: viewport.scrollTop,
      };
    }

    try {
      const page = await fetchHistoryPage(sessionId, historyCursor);
      prependHistoryPage(
        mapPersistedMessages(page.messages),
        page.nextCursor,
      );
    } catch {
      finishOlderLoad();
      setError("Could not load older Ask messages.");
    }
  }

  async function submit(promptOverride?: string) {
    const nextPrompt = (promptOverride ?? draft).trim();
    const submittedPrompt = nextPrompt || (attachment ? defaultAskImagePrompt : "");
    const displayPrompt = nextPrompt;
    if (!submittedPrompt || isSubmitting || isComposerLocked) {
      return;
    }

    setError(null);

    try {
      const currentAttachment = attachment;
      const image = currentAttachment ? await fileToDataUrl(currentAttachment.file) : null;

      pendingSessionTitleRef.current = inferSessionTitleFromSubmission(
        displayPrompt,
        currentAttachment?.file.name ?? null,
      );
      pendingAssistantAttachmentRef.current = image ?? undefined;
      setCardDraft(null);
      pendingRequestRef.current = true;
      setLiveToolStatuses([buildInitialToolStatus(Boolean(image))]);

      appendUserMessage(
        displayPrompt,
        currentAttachment?.file.name ?? null,
        image ?? undefined,
      );
      setDraft("");
      clearAttachment();
      scrollToLatest();

      await sendMessage(
        { text: submittedPrompt },
        {
          body: {
            message: submittedPrompt,
            image,
            sessionId,
            attachmentMeta: currentAttachment
              ? {
                  fileName: currentAttachment.file.name,
                  mimeType: currentAttachment.file.type,
                  size: currentAttachment.file.size,
                }
              : null,
            history: historyWindow(),
          },
        },
      );
    } catch (error) {
      failAskRequest(error, "Could not send that message. Please try again.");
    }
  }

  const {
    getRootProps,
    getInputProps,
    isDragActive,
    open: openFilePicker,
  } = useDropzone({
    accept: {
      "image/jpeg": [],
      "image/png": [],
      "image/webp": [],
    },
    maxFiles: 1,
    maxSize: ASK_ATTACHMENT_MAX_BYTES,
    noClick: true,
    noKeyboard: true,
    disabled: isSubmitting || isComposerLocked,
    onDropAccepted: ([file]) => {
      setAttachment({
        file,
        previewUrl: URL.createObjectURL(file),
      });
    },
    onDropRejected: () => {
      setError("Use one PNG, JPEG, or WebP image up to 5MB.");
    },
  });
  const { className: dropzoneClassName, ...dropzoneRootProps } = getRootProps() as {
    className?: string;
  } & Record<string, unknown>;

  useEffect(() => {
    void refreshSessions();
  }, [refreshSessions]);

  useEffect(() => {
    void refreshUsageState();
  }, [refreshUsageState]);

  useEffect(() => {
    if (sessionId === null && urlSessionId === null) {
      clearingAskUrlSessionRef.current = false;
    }
  }, [sessionId, urlSessionId]);

  useEffect(() => {
    if (pendingUrlSessionRef.current !== undefined) {
      if (urlSessionId === pendingUrlSessionRef.current) {
        pendingUrlSessionRef.current = undefined;
      } else {
        return;
      }
    }

    if (urlSessionId !== sessionId) {
      openSession(urlSessionId);
    }
  }, [openSession, sessionId, urlSessionId]);

  // Apply prefill after URL session sync, because opening a new session clears the draft.
  useEffect(() => {
    const prefill = searchParams.get("prefill")?.trim();
    if (!prefill || handledPrefillRef.current === prefill) {
      return;
    }

    handledPrefillRef.current = prefill;
    setDraft(prefill.slice(0, 2_000));
    setPrefillFocusSignal((value) => value + 1);

    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("prefill");
    const query = nextParams.toString();
    replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, replace, searchParams, setDraft]);

  useEffect(() => {
    if (!sessionId || messages.length > 0 || hydratedSessionRef.current === sessionId) {
      return;
    }

    let cancelled = false;

    async function restoreSession(activeSessionId: string) {
      startHistoryLoad();

      try {
        const page = await fetchHistoryPage(activeSessionId);
        if (cancelled) {
          finishHistoryLoad();
          return;
        }

        if (page.messages.length === 0) {
          const state = useAskStore.getState();
          if (state.sessionId === activeSessionId && state.messages.length === 0) {
            activateSession(null);
          }
          finishHistoryLoad();
          hydratedSessionRef.current = null;
          return;
        }

        const state = useAskStore.getState();
        if (state.sessionId !== activeSessionId || state.messages.length > 0) {
          finishHistoryLoad();
          return;
        }

        hydrateThread(
          mapPersistedMessages(page.messages),
          page.nextCursor,
        );
        hydratedSessionRef.current = activeSessionId;
        scrollToLatest("auto");
      } catch {
        if (!cancelled) {
          finishHistoryLoad();
          setError("Could not restore this Ask session.");
        }
      }
    }

    void restoreSession(sessionId);

    return () => {
      cancelled = true;
    };
  }, [
    activateSession,
    finishHistoryLoad,
    hydrateThread,
    messages.length,
    sessionId,
    setError,
    startHistoryLoad,
  ]);

  useEffect(() => {
    if (!isSubmitting) {
      return;
    }

    scrollToLatest();
  }, [isSubmitting]);

  useEffect(() => {
    const pendingPrepend = pendingPrependRef.current;
    const viewport = threadViewportRef.current;
    if (!pendingPrepend || !viewport) {
      return;
    }

    requestAnimationFrame(() => {
      const heightDelta = viewport.scrollHeight - pendingPrepend.scrollHeight;
      viewport.scrollTop = pendingPrepend.scrollTop + heightDelta;
      pendingPrependRef.current = null;
    });
  }, [messages]);

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden w-full">
      <main className="mx-auto flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden px-0 pb-0 pt-0">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row">
          {/* Sidebar */}
          <AskSessionSidebar
            sessions={sessions}
            activeSessionId={sessionId}
            state={{
              loading: isLoadingSessions,
              loadingMore: isLoadingMoreSessions,
              hasMore: Boolean(sessionsCursor),
              collapsed: sidebarCollapsed,
            }}
            onNewSession={() => {
              activateSession(null);
              collapseSidebarIfMobile();
            }}
            onLoadMore={() => void loadMoreSessions()}
            onSelectSession={(nextSessionId) => {
              activateSession(nextSessionId);
              collapseSidebarIfMobile();
            }}
            onRequestDeleteSession={setDeleteConfirm}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          />

          {/* Divider — width transition keeps pace with sidebar slide */}
          <div
            className={[
              "hidden shrink-0 bg-white/[0.04] transition-[width,opacity,margin] duration-300 ease-out motion-reduce:transition-none lg:block",
              sidebarCollapsed ? "w-0 opacity-0" : "w-px opacity-100",
            ].join(" ")}
            aria-hidden
          />

          {/* Chat area */}
          <div
            {...dropzoneRootProps}
            className={[
              dropzoneClassName,
              "relative flex min-h-0 min-w-0 flex-1 flex-col",
              isDragActive ? "bg-[rgba(76,110,245,0.03)]" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {isDragActive ? (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[rgba(10,13,46,0.76)] px-6">
                <div className="rounded-2xl border border-[rgba(76,110,245,0.28)] bg-[rgba(17,22,72,0.92)] px-5 py-4 text-center shadow-[0_20px_80px_rgba(0,0,0,0.32)]">
                  <div className="text-sm font-semibold text-white">
                    Drop chart image to attach
                  </div>
                  <div className="mt-1 text-xs text-white/45">
                    PNG, JPEG, or WebP up to 5MB
                  </div>
                </div>
              </div>
            ) : null}

            {/* Thread / Empty state — overflow-hidden stops the empty layout from creating a page-height scroll shell */}
            <div
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
              style={
                isMobileLayout
                  ? { paddingBottom: composerStripHeight + keyboardInsetPx }
                  : undefined
              }
            >
              {messages.length === 0 ? (
                <AskEmptyState
                  isLoadingHistory={isResolvingUrlSession || isOpeningSession || isLoadingHistory}
                />
              ) : (
                <AskThread
                  messages={messages}
                  historyCursor={historyCursor}
                  isLoadingHistory={isLoadingHistory}
                  isLoadingOlder={isLoadingOlder}
                  isSubmitting={isSubmitting}
                  cardDraft={cardDraft}
                  liveToolStatuses={liveToolStatuses}
                  onLoadOlder={() => void loadOlderMessages()}
                  onOpenImage={openImagePreview}
                  onAttachmentLoad={() => scrollToLatestIfPinned("auto")}
                  onFollowupClick={(question) => void submit(question)}
                  viewportRef={threadViewportRef}
                  bottomRef={threadBottomRef}
                />
              )}
            </div>

            {/* Bottom chrome: optional floating limit card (sibling of composer strip, not inside input card) */}
            <div
              ref={composerStripRef}
              data-testid="ask-composer-strip"
              className={[
                "flex flex-col gap-2",
                isMobileLayout
                  ? "fixed left-0 right-0 bottom-0 z-30"
                  : "shrink-0",
              ].join(" ")}
              style={
                composerKeyboardLiftPx > 0
                  ? {
                      transform: `translate3d(0, -${composerKeyboardLiftPx}px, 0)`,
                      willChange: "transform",
                    }
                  : undefined
              }
            >
              {showStarters && starters?.length && country ? (
                <AskStarterRow
                  starters={starters}
                  country={country}
                  onSelect={(question) => {
                    // Fills the input to edit; only Send uses a credit.
                    setDraft(question);
                    setPrefillFocusSignal((value) => value + 1);
                  }}
                  onExpired={() => void refetchStarters()}
                />
              ) : null}

              {isDailyLimitReached ? (
                <div className="pointer-events-none px-2.5 pt-2 sm:px-6 sm:pt-3">
                  <div className="pointer-events-auto mx-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-[rgba(242,109,109,0.28)] px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.18em] text-(--vt-coral)">
                        Limit reached
                      </span>
                      <span className="hidden truncate text-xs text-white/50 sm:inline">
                        {askUsageTier === "pro"
                          ? `All ${PRO_DAILY_ASK_LIMIT} Pro messages used today. Resets at midnight UTC.`
                          : `All ${FREE_DAILY_ASK_LIMIT} free messages used today.`}
                      </span>
                    </div>
                    {askUsageTier === "pro" ? (
                      <span className="shrink-0 text-[11px] font-semibold text-white/60 sm:text-xs">
                        Resets midnight UTC
                      </span>
                    ) : (
                      <Button
                        asChild
                        variant="default"
                        size="pillCompact"
                        className="shrink-0 px-3 py-1.5 text-[11px] font-bold sm:px-3.5 sm:text-xs"
                      >
                        <Link href="/pricing">Upgrade to Pro</Link>
                      </Button>
                    )}
                  </div>
                </div>
              ) : null}

              <div
                className={[
                  "border-t border-white/[0.06] bg-[var(--vt-navy)]/95 backdrop-blur-xl",
                  isDailyLimitReached ? "pt-1" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
              <div className="px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-6 sm:pb-5 sm:pt-4">
              {error ? (
                <div className="mx-auto mb-1.5 w-full max-w-4xl rounded-xl border border-[rgba(242,109,109,0.2)] bg-[rgba(242,109,109,0.06)] px-3 py-2 text-xs font-medium text-[var(--vt-coral)] sm:mb-2 sm:text-[13px]">
                  {error}
                </div>
              ) : null}

              <AskComposer
                draft={draft}
                attachment={attachment}
                disabled={isComposerLocked}
                isSubmitting={isSubmitting}
                isDragActive={isDragActive}
                placeholder={isDailyLimitReached ? "Broker setup questions are still free…" : "Ask anything about trading…"}
                inputProps={getInputProps()}
                focusSignal={prefillFocusSignal}
                onDraftChange={setDraft}
                onSubmit={() => void submit()}
                onOpenPicker={openFilePicker}
                onClearAttachment={clearAttachment}
                onPreviewAttachment={openImagePreview}
              />

              <p className="relative z-10 mx-auto mt-1.5 max-w-md px-2 text-center text-[10px] leading-snug tracking-tight text-white/45 sm:mt-3 sm:text-xs sm:leading-relaxed sm:text-white/40">
                AI can make mistakes. This is not financial advice.
              </p>
              </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {activeImagePreview ? (
        <AskImageModal
          src={activeImagePreview.src}
          alt={activeImagePreview.alt}
          onClose={() => setActiveImagePreview(null)}
        />
      ) : null}

      <Modal
        open={deleteConfirm !== null}
        onClose={() => {
          if (!isDeletingSession) {
            setDeleteConfirm(null);
          }
        }}
        preventClose={isDeletingSession}
        title="Delete this chat?"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={isDeletingSession}
              onClick={() => setDeleteConfirm(null)}
              className="rounded-xl border-white/[0.1] bg-white/[0.04] text-white/80 hover:bg-white/[0.08]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={isDeletingSession}
              onClick={() => void confirmDeleteSession()}
              className="rounded-xl shadow-[0_8px_24px_rgba(242,109,109,0.25)] hover:opacity-95"
            >
              {isDeletingSession ? "Deleting…" : "Delete"}
            </Button>
          </div>
        }
      >
        {deleteConfirm ? (
          <p className="text-sm leading-relaxed text-white/55">
            <span className="font-medium text-white/80">&ldquo;{deleteConfirm.title}&rdquo;</span>{" "}
            and its messages will be removed permanently. This cannot be undone.
          </p>
        ) : null}
      </Modal>
    </div>
  );
}

export function AskWorkspace({ initialUrlSessionId = null }: { initialUrlSessionId?: string | null }) {
  return (
    <Suspense fallback={null}>
      <InitialAskSessionContext value={initialUrlSessionId}>
        <AskWorkspaceContent />
      </InitialAskSessionContext>
    </Suspense>
  );
}
