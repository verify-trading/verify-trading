// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ImgHTMLAttributes, ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "@ai-sdk/react";
import type { User } from "@supabase/supabase-js";

import { ASK_USER_MESSAGE_INVALID_RESPONSE } from "@/lib/ask/ask-failure";

let mockViewportTruthSnapshot: unknown = null;

vi.mock("viewport-truth/react", () => ({
  useViewportTruth: () => mockViewportTruthSnapshot,
}));

const mockAuthUser = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "test@example.com",
} as User;
const mockSupabaseFrom = vi.fn();
let mockSupabaseClient: { from: typeof mockSupabaseFrom } | null = null;

vi.mock("next/image", () => ({
  default: (
    props: ImgHTMLAttributes<HTMLImageElement> & {
      onLoadingComplete?: () => void;
      fill?: boolean;
    },
  ) => {
    const { alt, onLoadingComplete, onLoad, fill, ...rest } = props;
    void fill;
    return (
      // eslint-disable-next-line @next/next/no-img-element -- jsdom mock for next/image
      <img
        alt={alt ?? ""}
        {...rest}
        onLoad={(event) => {
          onLoadingComplete?.();
          onLoad?.(event);
        }}
      />
    );
  },
}));

let mockDropzoneState = {
  isDragActive: false,
  open: vi.fn(),
};

vi.mock("react-dropzone", () => ({
  useDropzone: () => ({
    accept: undefined,
    disabled: false,
    isDragActive: mockDropzoneState.isDragActive,
    getRootProps: () => ({}),
    getInputProps: () => ({}),
    open: mockDropzoneState.open,
  }),
}));

const mockSendMessage = vi.fn();
const mockSetMessages = vi.fn();
type UseChatMockOptions = {
  onData?: (part: { type: string; data: unknown }) => void;
  onFinish?: (event: {
    message: UIMessage;
    messages: UIMessage[];
    isAbort: boolean;
    isDisconnect: boolean;
    isError: boolean;
    finishReason: string;
  }) => void | Promise<void>;
  onError?: () => void;
};

let latestUseChatOptions: UseChatMockOptions | undefined;
let mockChatState = {
  sendMessage: mockSendMessage,
  setMessages: mockSetMessages,
  messages: [],
  status: "ready",
  error: undefined,
  clearError: vi.fn(),
  regenerate: vi.fn(),
  stop: vi.fn(),
  resumeStream: vi.fn(),
  addToolResult: vi.fn(),
  addToolOutput: vi.fn(),
  addToolApprovalResponse: vi.fn(),
  id: "ask-test",
};

vi.mock("@ai-sdk/react", () => ({
  useChat: (options: UseChatMockOptions) => {
    latestUseChatOptions = options;
    return mockChatState;
  },
}));

const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
  }),
  usePathname: () => "/ask",
  useSearchParams: () => mockSearchParams,
}));

vi.mock("@/lib/supabase/auth-context", () => ({
  SupabaseAuthProvider: ({ children }: { children: unknown }) => children,
  useSupabaseAuth: () => ({
    supabase: mockSupabaseClient,
    user: mockAuthUser,
    session: null,
    ready: true,
    isSignedIn: true,
  }),
}));

import { AskWorkspace } from "@/components/ask/ask-workspace";
import { useAskStore } from "@/components/ask/store";

const SAMPLE_PRESET_PROMPT = "How do I check a broker's licence?";

/** Starters come from the general list here, because the pool request is not mocked. */
async function tapStarter() {
  const row = await screen.findByRole("region", { name: "Suggested questions" });
  const button = within(row).getAllByRole("button").find((b) => b.textContent?.endsWith("?"))!;
  const question = button.textContent!;
  fireEvent.click(button);
  return question;
}

async function tapStarterAndSend() {
  const question = await tapStarter();
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  return question;
}

const mockFetch = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

function renderWithQueryClient(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

function createQueryBuilder(result: { data: unknown; error: unknown }) {
  const builder = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
  };

  builder.select.mockReturnValue(builder);
  builder.eq.mockReturnValue(builder);
  builder.maybeSingle.mockResolvedValue(result);

  return builder;
}

describe("AskWorkspace", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, "scrollTo", {
      configurable: true,
      value: vi.fn(),
    });
    latestUseChatOptions = undefined;
    mockSendMessage.mockReset();
    mockSetMessages.mockReset();
    mockChatState = {
      ...mockChatState,
      sendMessage: mockSendMessage,
      setMessages: mockSetMessages,
      messages: [],
      status: "ready",
      error: undefined,
    };
    mockReplace.mockReset();
    mockSearchParams = new URLSearchParams();
    mockViewportTruthSnapshot = null;
    mockSupabaseFrom.mockReset();
    mockSupabaseClient = null;
    mockDropzoneState = {
      isDragActive: false,
      open: vi.fn(),
    };
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/ask/sessions")) {
        return jsonResponse({ sessions: [], nextCursor: null });
      }
      if (url.includes("/api/ask/history")) {
        return jsonResponse({ messages: [], nextCursor: null });
      }
      throw new Error(`Unhandled fetch: ${url}`);
    });
    vi.stubGlobal("fetch", mockFetch);
    useAskStore.setState({
      draft: "",
      sessionId: null,
      attachment: null,
      messages: [],
      historyCursor: null,
      isLoadingHistory: false,
      isLoadingOlder: false,
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the uploaded chart preview above the assistant result when available", () => {
    useAskStore.setState({
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          createdAt: new Date().toISOString(),
          attachmentPreviewUrl: "data:image/png;base64,Zm9v",
          card: {
            type: "chart",
            pattern: "Ascending Triangle",
            bias: "Bullish",
            entry: "4490-4495",
            stop: "4478",
            target: "4525",
            rr: "2.5 : 1",
            confidence: "Medium",
            verdict: "Wait for clean breakout confirmation.",
          },
        },
      ],
    });

    renderWithQueryClient(<AskWorkspace />);

    expect(screen.getByAltText("Uploaded image context")).toBeInTheDocument();
    expect(screen.getByText("Ascending Triangle")).toBeInTheDocument();
  });

  it("opens a modal when a chat image is clicked", async () => {
    useAskStore.setState({
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          createdAt: new Date().toISOString(),
          attachmentPreviewUrl: "data:image/png;base64,Zm9v",
          card: {
            type: "chart",
            pattern: "Ascending Triangle",
            bias: "Bullish",
            entry: "4490-4495",
            stop: "4478",
            target: "4525",
            rr: "2.5 : 1",
            confidence: "Medium",
            verdict: "Wait for clean breakout confirmation.",
          },
        },
      ],
    });

    renderWithQueryClient(<AskWorkspace />);

    fireEvent.click(screen.getAllByRole("button", { name: "Open Uploaded image context" })[0]);

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Image preview" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Close image preview" })).toBeInTheDocument();
    });
  });

  it("opens a modal when the composer attachment preview is clicked", async () => {
    useAskStore.setState({
      attachment: {
        file: new File(["foo"], "chart.png", { type: "image/png" }),
        previewUrl: "data:image/png;base64,Zm9v",
      },
    });

    renderWithQueryClient(<AskWorkspace />);

    fireEvent.click(screen.getAllByRole("button", { name: "Open attached image preview" })[0]);

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Image preview" })).toBeInTheDocument();
    });
  });

  it("lifts the mobile composer above the visual keyboard inset while a field is focused", async () => {
    // An iPhone UA on purpose. The lift used to be gated to Android; iOS Safari ignores
    // interactive-widget=resizes-content, so without lifting here the composer sits behind
    // the keyboard and iPhone users see blank space where the input should be.
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1",
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    Object.defineProperty(document.documentElement, "clientHeight", {
      configurable: true,
      value: 800,
    });
    mockViewportTruthSnapshot = {
      hasVisualViewport: true,
      layoutHeight: 800,
      height: 520,
      offsetTop: 0,
    };

    renderWithQueryClient(<AskWorkspace />);

    const liftedComposer = () =>
      screen
        .getAllByTestId("ask-composer-strip")
        .find((element) => element.style.transform.includes("-280px"));

    // Geometry alone must not be enough to lift. iOS 26 keeps reporting a keyboard-sized
    // inset after the keyboard is dismissed, so focus is what proves one is actually up.
    expect(liftedComposer()).toBeUndefined();

    const textarea = screen.getAllByLabelText("Ask message")[0];
    act(() => {
      textarea.focus();
      textarea.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });

    await waitFor(() => {
      expect(liftedComposer()).toHaveStyle({
        transform: "translate3d(0, -280px, 0)",
      });
    });

    // Blur while the viewport metrics stay stale — exactly the iOS 26 bug. The lift has to
    // drop anyway, or the composer strands itself above a keyboard that has already gone,
    // reproducing the very blank-space symptom this test exists to prevent.
    act(() => {
      textarea.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });

    await waitFor(() => expect(liftedComposer()).toBeUndefined());
  });

  it("shows the restoring state immediately when opened with a session from the page", () => {
    renderWithQueryClient(
      <AskWorkspace initialUrlSessionId="11111111-1111-4111-8111-111111111111" />,
    );

    expect(screen.getAllByText("Restoring session…").length).toBeGreaterThan(0);
  });

  it("loads a URL prefill into the composer and removes it from the address", async () => {
    mockSearchParams = new URLSearchParams({
      prefill: "Brief me on Gold before this session.",
    });

    renderWithQueryClient(<AskWorkspace />);

    const composer = screen.getAllByPlaceholderText("Ask anything about trading…").at(-1);
    if (!composer) {
      throw new Error("Missing Ask composer.");
    }
    await waitFor(() => {
      expect(composer).toHaveValue("Brief me on Gold before this session.");
      expect(mockReplace).toHaveBeenCalledWith("/ask", { scroll: false });
    });
  });

  it("keeps a URL prefill when clearing a previous Ask session", async () => {
    useAskStore.setState({
      sessionId: "11111111-1111-4111-8111-111111111111",
      messages: [
        {
          id: "user-1",
          role: "user",
          content: "Previous question",
          createdAt: new Date().toISOString(),
          attachmentName: null,
        },
      ],
    });
    mockSearchParams = new URLSearchParams({
      prefill: "Brief me on Nasdaq before this session.",
    });

    renderWithQueryClient(<AskWorkspace />);

    const composer = screen.getAllByPlaceholderText("Ask anything about trading…").at(-1);
    if (!composer) {
      throw new Error("Missing Ask composer.");
    }
    await waitFor(() => {
      expect(composer).toHaveValue("Brief me on Nasdaq before this session.");
      expect(mockReplace).toHaveBeenCalledWith("/ask", { scroll: false });
    });
  });

  it("shows a full chat-pane drop target while dragging an image", () => {
    mockDropzoneState.isDragActive = true;

    renderWithQueryClient(<AskWorkspace />);

    expect(screen.getByText("Drop chart image to attach")).toBeInTheDocument();
    expect(screen.getByText("PNG, JPEG, or WebP up to 5MB")).toBeInTheDocument();
  });

  it("shows saved sessions and opens them through the URL", async () => {
    const sessionId = "11111111-1111-4111-8111-111111111111";
    mockFetch.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/ask/sessions")) {
        return jsonResponse({
          sessions: [
            {
              id: sessionId,
              title: "What is Gold doing today?",
              updatedAt: "2026-04-06T00:00:00.000Z",
            },
          ],
          nextCursor: null,
        });
      }
      if (url.includes("/api/ask/history")) {
        return jsonResponse({
          messages: [
            {
              id: "assistant-1",
              role: "assistant",
              content: "{\"type\":\"insight\"}",
              card: {
                type: "insight",
                headline: "Gold Holding Up",
                body: "Price is still above support.",
                verdict: "Watch the next breakout test.",
              },
              uiMeta: null,
              attachmentMeta: null,
              createdAt: "2026-04-06T00:00:00.000Z",
            },
          ],
          nextCursor: null,
        });
      }
      throw new Error(`Unhandled fetch: ${url}`);
    });

    renderWithQueryClient(<AskWorkspace />);

    await waitFor(() => {
      expect(screen.getByText("What is Gold doing today?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "What is Gold doing today?" }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(`/ask?session=${sessionId}`, {
        scroll: false,
      });
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining(`/api/ask/history?sessionId=${sessionId}`),
      );
    });
  });

  it("fills the input with the exact question, sends nothing, and hides the row until it is cleared", async () => {
    renderWithQueryClient(<AskWorkspace />);

    const question = await tapStarter();

    expect(useAskStore.getState().draft).toBe(question);
    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Suggested questions" })).not.toBeInTheDocument();

    act(() => useAskStore.setState({ draft: "" }));
    expect(await screen.findByRole("region", { name: "Suggested questions" })).toBeInTheDocument();
  });

  it("keeps the submitted suggestion visible after clicking a preset prompt", async () => {
    mockSendMessage.mockImplementationOnce(async () => {
      await latestUseChatOptions?.onFinish?.({
        message: {
          id: "assistant-1",
          role: "assistant",
          parts: [
            {
              type: "text",
              text: JSON.stringify({
                type: "insight",
                headline: "Stay Sharp",
                body: "Review execution before the next setup.",
                verdict: "Cut size until discipline returns.",
              }),
            },
          ],
        },
        messages: [],
        isAbort: false,
        isDisconnect: false,
        isError: false,
        finishReason: "stop",
      });
    });

    renderWithQueryClient(<AskWorkspace />);

    const question = await tapStarterAndSend();

    await waitFor(() => {
      expect(screen.getAllByText(question).length).toBeGreaterThan(0);
      expect(screen.getAllByText("Stay Sharp").length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText("Cut size until discipline returns.").length).toBeGreaterThan(0);
  });

  it.each([false, true])("keeps drafts out of history and clears them on finish (disconnect %s)", async isDisconnect => {
    renderWithQueryClient(<AskWorkspace />);
    await tapStarterAndSend();
    mockChatState.status = "streaming";
    const preview = (rationale: string) => act(() => latestUseChatOptions?.onData?.({
      type: "data-card-draft",
      data: { card: { type: "setup", asset: "Oil", bias: "Bullish", entry: "71.20", stop: "70.10", target: "73.40", rr: "2:1", rationale } },
    }));
    preview("Wait for");
    expect(screen.getByText("Wait for")).toBeInTheDocument();
    preview("Wait for 1234.");
    expect(screen.getByText("Wait for 1234.")).toBeInTheDocument();
    expect(screen.getByText("71.20")).toBeInTheDocument();
    expect(useAskStore.getState().messages.map(m => m.role)).toEqual(["user"]);
    mockChatState.status = "ready";
    const card = { type: "insight", headline: "Final answer", body: "Checked.", verdict: "Wait." };
    await act(async () => latestUseChatOptions?.onFinish?.({
      message: { id: "final", role: "assistant", parts: [{ type: "text", text: JSON.stringify(card) }] },
      messages: [], isAbort: false, isDisconnect, isError: false, finishReason: "stop",
    }));
    expect(screen.queryByText("Wait for 1234.")).toBeNull();
    expect(screen.queryAllByText("Final answer")).toHaveLength(isDisconnect ? 0 : 1);
    expect(useAskStore.getState().messages.map(m => m.role)).toEqual(isDisconnect ? ["user"] : ["user", "assistant"]);
  });

  it("shows an in-thread loading card while the response is pending", async () => {
    useAskStore.setState({
      messages: [
        {
          id: "user-1",
          role: "user",
          content: SAMPLE_PRESET_PROMPT,
          createdAt: new Date().toISOString(),
          attachmentName: null,
        },
      ],
    });
    mockChatState = {
      ...mockChatState,
      status: "submitted",
    };

    renderWithQueryClient(<AskWorkspace />);

    await waitFor(() => {
      expect(screen.getAllByText("Analyzing…").length).toBeGreaterThan(0);
    });
  });

  it("shows an error when the assistant response cannot be parsed into a card", async () => {
    mockSendMessage.mockImplementationOnce(async () => {
      await latestUseChatOptions?.onFinish?.({
        message: {
          id: "assistant-1",
          role: "assistant",
          parts: [{ type: "text", text: "not-json" }],
        },
        messages: [],
        isAbort: false,
        isDisconnect: false,
        isError: false,
        finishReason: "stop",
      });
    });

    renderWithQueryClient(<AskWorkspace />);

    await tapStarterAndSend();

    await waitFor(() => {
      expect(screen.getAllByText(ASK_USER_MESSAGE_INVALID_RESPONSE).length).toBeGreaterThan(0);
    });
  });

  it("shows an error when the chat request fails", async () => {
    mockSendMessage.mockImplementationOnce(async () => {
      latestUseChatOptions?.onError?.();
      throw new Error("send failed");
    });

    renderWithQueryClient(<AskWorkspace />);

    await tapStarterAndSend();

    await waitFor(() => {
      expect(
        screen.getAllByText("Could not send that message. Please try again.").length,
      ).toBeGreaterThan(0);
    });
  });

  it("shows the daily limit banner while keeping free discovery text available", async () => {
    const profileBuilder = createQueryBuilder({
      data: { tier: "free" },
      error: null,
    });
    const usageBuilder = createQueryBuilder({
      data: { query_count: 10 },
      error: null,
    });

    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === "profiles") {
        return profileBuilder;
      }
      if (table === "usage_limits") {
        return usageBuilder;
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    mockSupabaseClient = {
      from: mockSupabaseFrom,
    };

    mockSendMessage.mockImplementationOnce(async () => {
      await latestUseChatOptions?.onFinish?.({
        message: {
          id: "assistant-1",
          role: "assistant",
          parts: [
            {
              type: "text",
              text: JSON.stringify({
                type: "insight",
                headline: "Market update",
                body: "The move is stretching.",
                verdict: "Wait for a cleaner reset.",
              }),
            },
          ],
        },
        messages: [],
        isAbort: false,
        isDisconnect: false,
        isError: false,
        finishReason: "stop",
      });
    });

    renderWithQueryClient(<AskWorkspace />);

    await tapStarterAndSend();

    await waitFor(() => {
      expect(screen.getByText("Limit reached")).toBeInTheDocument();
    });

    expect(screen.getAllByText(/All 5 free messages used today/).length).toBeGreaterThan(0);
    expect(screen.getAllByPlaceholderText("Broker setup questions are still free…")[0]).toBeEnabled();
  });

  it("loads more sessions automatically when the sidebar reaches the bottom", async () => {
    const firstSessionId = "11111111-1111-4111-8111-111111111111";
    const secondSessionId = "22222222-2222-4222-8222-222222222222";

    mockFetch.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/ask/sessions?limit=40&cursor=cursor-1")) {
        return jsonResponse({
          sessions: [
            {
              id: secondSessionId,
              title: "Second session",
              updatedAt: "2026-04-05T00:00:00.000Z",
            },
          ],
          nextCursor: null,
        });
      }
      if (url.includes("/api/ask/sessions?limit=40")) {
        return jsonResponse({
          sessions: [
            {
              id: firstSessionId,
              title: "First session",
              updatedAt: "2026-04-06T00:00:00.000Z",
            },
          ],
          nextCursor: "cursor-1",
        });
      }
      if (url.includes("/api/ask/history")) {
        return jsonResponse({ messages: [], nextCursor: null });
      }
      throw new Error(`Unhandled fetch: ${url}`);
    });

    const { container } = renderWithQueryClient(<AskWorkspace />);

    await waitFor(() => {
      expect(screen.getByText("First session")).toBeInTheDocument();
    });

    const scrollViewport = container.querySelector(".ask-scrollbar");
    if (!(scrollViewport instanceof HTMLDivElement)) {
      throw new Error("Expected the sidebar scroll viewport.");
    }

    Object.defineProperty(scrollViewport, "scrollHeight", {
      configurable: true,
      value: 200,
    });
    Object.defineProperty(scrollViewport, "clientHeight", {
      configurable: true,
      value: 160,
    });
    Object.defineProperty(scrollViewport, "scrollTop", {
      configurable: true,
      value: 24,
      writable: true,
    });

    fireEvent.scroll(scrollViewport);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/ask/sessions?limit=40&cursor=cursor-1");
      expect(screen.getByText("Second session")).toBeInTheDocument();
    });
  });

  it("does not force scroll to bottom when an attachment image loads while reading older content", async () => {
    useAskStore.setState({
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          createdAt: new Date().toISOString(),
          attachmentPreviewUrl: "data:image/png;base64,Zm9v",
          card: {
            type: "chart",
            pattern: "Ascending Triangle",
            bias: "Bullish",
            entry: "4490-4495",
            stop: "4478",
            target: "4525",
            rr: "2.5 : 1",
            confidence: "Medium",
            verdict: "Wait for clean breakout confirmation.",
          },
        },
      ],
    });

    const { container } = renderWithQueryClient(<AskWorkspace />);

    const viewport = container.querySelector('[data-testid="ask-thread-viewport"]');
    if (!(viewport instanceof HTMLElement)) {
      throw new Error("Expected ask thread viewport.");
    }

    Object.defineProperty(viewport, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 400 });
    viewport.scrollTop = 0;

    const scrollToFn = vi.fn();
    viewport.scrollTo = scrollToFn as typeof viewport.scrollTo;

    const img = within(viewport).getByAltText("Uploaded image context");
    fireEvent.load(img);

    await waitFor(() => {
      expect(scrollToFn).not.toHaveBeenCalled();
    });
  });

  it("nudges scroll to bottom when pinned and an attachment image finishes loading", async () => {
    useAskStore.setState({
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          createdAt: new Date().toISOString(),
          attachmentPreviewUrl: "data:image/png;base64,Zm9v",
          card: {
            type: "chart",
            pattern: "Ascending Triangle",
            bias: "Bullish",
            entry: "4490-4495",
            stop: "4478",
            target: "4525",
            rr: "2.5 : 1",
            confidence: "Medium",
            verdict: "Wait for clean breakout confirmation.",
          },
        },
      ],
    });

    const { container } = renderWithQueryClient(<AskWorkspace />);

    const viewport = container.querySelector('[data-testid="ask-thread-viewport"]');
    if (!(viewport instanceof HTMLElement)) {
      throw new Error("Expected ask thread viewport.");
    }

    Object.defineProperty(viewport, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 400 });
    viewport.scrollTop = 505;

    const scrollToFn = vi.fn();
    viewport.scrollTo = scrollToFn as typeof viewport.scrollTo;

    const img = within(viewport).getByAltText("Uploaded image context");
    fireEvent.load(img);

    await waitFor(() => {
      expect(scrollToFn).toHaveBeenCalledWith({
        top: 1000,
        behavior: "auto",
      });
    });
  });
});
