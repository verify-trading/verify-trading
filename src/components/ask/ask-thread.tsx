"use client";

import Image from "next/image";

import { ArrowUpRight } from "lucide-react";

import { AskResponseCard } from "@/components/ask/cards";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  AskAssistantLoadingSkeleton,
  AskThreadLoadOlderSkeleton,
  AskThreadRestoringSkeleton,
} from "@/components/ask/ask-skeletons";
import type { AskMessage } from "@/components/ask/store";
import type { AskCardDraft, AskToolStatus } from "@/lib/ask/stream";
import { getAppName } from "@/lib/site-config";
import { Logo } from "@/components/site/logo";

const TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric",
  minute: "2-digit",
});

function ChatAttachmentPreview({
  src,
  alt,
  onOpen,
  onLoad,
  compact = false,
}: {
  src: string;
  alt: string;
  onOpen: () => void;
  onLoad?: () => void;
  compact?: boolean;
}) {
  /** 16:9 frame: height always follows width (same proportions at every breakpoint; no h-sm/md jumps). */
  const maxW = compact ? "max-w-4xl" : "max-w-5xl";

  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onOpen}
      className={cn(
        "mb-3 h-auto w-full justify-start overflow-hidden rounded-2xl border border-white/6 bg-black/15 p-0 text-left hover:bg-black/15 hover:opacity-95",
        maxW,
      )}
      aria-label={`Open ${alt}`}
    >
      <span className="relative block w-full aspect-[16/9]">
        <Image
          src={src}
          alt={alt}
          fill
          unoptimized
          sizes={compact ? "(max-width: 768px) 100vw, 42rem" : "(max-width: 768px) 100vw, 48rem"}
          className="object-contain object-center"
          onLoadingComplete={() => onLoad?.()}
        />
      </span>
    </Button>
  );
}

function AssistantAvatar() {
  return (
    <div className="shrink-0" aria-hidden>
      <Logo size="avatar" innerWordmark={false} />
    </div>
  );
}

function UserAvatar() {
  return (
    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--vt-coral)] to-[#BE185D] shadow-[0_4px_16px_rgba(242,109,109,0.25)]">
      <span className="text-xs font-bold text-white" aria-hidden>
        U
      </span>
    </div>
  );
}

function TimestampLabel({ createdAt }: { createdAt: string }) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;

  const label = TIME_FORMATTER.format(date);

  return (
    <span className="select-none text-[11px] tabular-nums text-white/25 sm:text-xs sm:text-white/20">
      {label}
    </span>
  );
}

function UserBubble({
  message,
  onOpenImage,
  onAttachmentLoad,
}: {
  message: Extract<AskMessage, { role: "user" }>;
  onOpenImage: (src: string, alt: string) => void;
  onAttachmentLoad: () => void;
}) {
  const hasContent = message.content.trim().length > 0;
  const attachmentPreviewUrl = message.attachmentPreviewUrl;
  /** Attachments need a block-width bubble; text-only uses inline-block so width follows copy. */
  const bubbleWidthClasses =
    attachmentPreviewUrl != null
      ? "block w-full max-w-[min(100%,48rem)] lg:max-w-5xl"
      : "inline-block max-w-[86%] sm:max-w-lg lg:max-w-2xl align-top";

  return (
    <div className="mx-1 flex items-start gap-3 rounded-xl px-4 py-3 transition-colors hover:bg-white/[0.015] max-lg:py-2 sm:px-6">
      <div className="min-w-0 flex-1">
        {/* Phones show the bubble only, like the app. */}
        <div className="flex items-center justify-end gap-2 max-lg:hidden">
          <TimestampLabel createdAt={message.createdAt} />
          <span className="text-[11px] font-semibold text-white/40">You</span>
        </div>
        {/* items-end + inline-block bubble: avoid block children forcing 100% width (w-fit alone was still stretching). */}
        <div className="mt-1.5 flex w-full flex-col items-end max-lg:mt-0">
          <div
            className={[
              "rounded-[18px_18px_4px_18px] bg-[var(--vt-coral)] text-left text-sm leading-relaxed text-white shadow-[0_8px_28px_rgba(242,109,109,0.18)] break-words",
              bubbleWidthClasses,
              hasContent ? "px-4 py-2.5" : "px-3 py-3",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {attachmentPreviewUrl ? (
              <ChatAttachmentPreview
                src={attachmentPreviewUrl}
                alt={message.attachmentName ?? "Uploaded image"}
                onLoad={onAttachmentLoad}
                onOpen={() =>
                  onOpenImage(
                    attachmentPreviewUrl,
                    message.attachmentName ?? "Uploaded image",
                  )
                }
              />
            ) : null}
            {hasContent ? <p className="m-0 max-w-full">{message.content}</p> : null}
            {message.attachmentName ? (
              <div className="mt-1.5 text-[11px] font-medium text-white/70">
                📎 {message.attachmentName}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <div className="max-lg:hidden">
        <UserAvatar />
      </div>
    </div>
  );
}

function FollowupChips({
  followups,
  onSelect,
}: {
  followups?: string[];
  onSelect: (question: string) => void;
}) {
  if (!followups || followups.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 max-w-[20rem] sm:max-w-md">
      {followups.map((question) => (
        <button
          key={question}
          type="button"
          onClick={() => onSelect(question)}
          className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-medium text-white/55 transition-colors hover:bg-white/[0.05] hover:text-white"
        >
          <ArrowUpRight
            className="size-3.5 shrink-0 text-white/30 transition-colors group-hover:text-[var(--vt-blue)]"
            aria-hidden
          />
          <span className="min-w-0">{question}</span>
        </button>
      ))}
    </div>
  );
}

function AssistantFrame({ createdAt, children }: { createdAt?: string; children: React.ReactNode }) {
  return (
    <div aria-busy={!createdAt} className="mx-1 flex items-start gap-3 rounded-xl px-4 py-3 transition-colors hover:bg-white/[0.015] max-lg:py-2 sm:px-6">
      <div className="max-lg:hidden">
        <AssistantAvatar />
      </div>
      <div className="min-w-0 flex-1">
        {/* Phones show the answer card only, like the app. */}
        <div className="flex items-center gap-2 max-lg:hidden">
          <span className="text-[11px] font-semibold text-white/40">
            {getAppName()}
          </span>
          {createdAt && <TimestampLabel createdAt={createdAt} />}
        </div>
        <div className="mt-1.5 max-lg:mt-0">
          {children}
        </div>
      </div>
    </div>
  );
}

function AssistantBubble({
  message,
  onOpenImage,
  onAttachmentLoad,
  onFollowupClick,
  showFollowups,
}: {
  message: Extract<AskMessage, { role: "assistant" }>;
  onOpenImage: (src: string, alt: string) => void;
  onAttachmentLoad: () => void;
  onFollowupClick: (question: string) => void;
  showFollowups: boolean;
}) {
  return (
    <AssistantFrame createdAt={message.createdAt}>
      {message.attachmentPreviewUrl ? (
        <ChatAttachmentPreview
          src={message.attachmentPreviewUrl}
          alt="Uploaded image context"
          onLoad={onAttachmentLoad}
          compact
          onOpen={() =>
            onOpenImage(
              message.attachmentPreviewUrl!,
              "Uploaded image context",
            )
          }
        />
      ) : null}
      <AskResponseCard card={message.card} uiMeta={message.uiMeta} />
      {showFollowups ? (
        <FollowupChips followups={message.uiMeta?.followups} onSelect={onFollowupClick} />
      ) : null}
    </AssistantFrame>
  );
}

export function AskThread({
  messages,
  historyCursor,
  isLoadingHistory,
  isLoadingOlder,
  isSubmitting,
  cardDraft,
  liveToolStatuses,
  onLoadOlder,
  onOpenImage,
  onAttachmentLoad,
  onFollowupClick,
  viewportRef,
  bottomRef,
}: {
  messages: AskMessage[];
  historyCursor: string | null;
  isLoadingHistory: boolean;
  isLoadingOlder: boolean;
  isSubmitting: boolean;
  cardDraft: AskCardDraft | null;
  liveToolStatuses: AskToolStatus[];
  onLoadOlder: () => void;
  onOpenImage: (src: string, alt: string) => void;
  onAttachmentLoad: () => void;
  onFollowupClick: (question: string) => void;
  viewportRef: React.RefObject<HTMLDivElement | null>;
  bottomRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={viewportRef}
      data-testid="ask-thread-viewport"
      className="ask-scrollbar min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden"
      role="log"
      aria-live="polite"
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col">
        {/* Load older */}
        <div className="py-3 text-center">
          {isLoadingOlder ? (
            <AskThreadLoadOlderSkeleton />
          ) : historyCursor ? (
            <Button
              type="button"
              variant="ghost"
              onClick={onLoadOlder}
              className="h-auto px-2 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-white/30 hover:bg-transparent hover:text-white sm:text-[11px] sm:tracking-[0.2em]"
            >
              ↑ Load older messages
            </Button>
          ) : null}
        </div>

        {/* Messages */}
        {messages.map((message, index) => (
          <div key={message.id}>
            {message.role === "user" ? (
              <UserBubble
                message={message}
                onOpenImage={onOpenImage}
                onAttachmentLoad={onAttachmentLoad}
              />
            ) : (
              <AssistantBubble
                message={message}
                onOpenImage={onOpenImage}
                onAttachmentLoad={onAttachmentLoad}
                onFollowupClick={onFollowupClick}
                showFollowups={index === messages.length - 1 && !isSubmitting}
              />
            )}
          </div>
        ))}

        {/* Submitting */}
        {isSubmitting && (cardDraft ? (
          <AssistantFrame>
            <AskResponseCard card={cardDraft.card} uiMeta={cardDraft.uiMeta} />
          </AssistantFrame>
        ) : <AskAssistantLoadingSkeleton statuses={liveToolStatuses} />)}

        {isLoadingHistory ? <AskThreadRestoringSkeleton /> : null}

        <div ref={bottomRef} className="h-1" />
      </div>
    </div>
  );
}
