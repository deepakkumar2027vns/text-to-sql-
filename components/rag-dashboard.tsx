"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import ReactMarkdown from "react-markdown";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  ArrowUpTrayIcon,
  BookOpenIcon,
  ChatBubbleLeftRightIcon,
  ChevronRightIcon,
  ClockIcon,
  CircleStackIcon,
  CloudArrowUpIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  EllipsisHorizontalIcon,
  ExclamationCircleIcon,
  FilmIcon,
  FolderOpenIcon,
  HomeIcon,
  InformationCircleIcon,
  PaperAirplaneIcon,
  PhotoIcon,
  PlusIcon,
  RectangleStackIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TrashIcon,
  UserCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBytes, formatRelativeDate } from "@/lib/utils";

type WorkspaceMode = "checking" | "preview" | "auth" | "live";
type DocumentStatus = "indexed" | "processing" | "waiting" | "failed";

type RagDocument = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number | string;
  status: DocumentStatus;
  chunkCount: number;
  createdAt: string;
};

type Citation = { index: number; document: string; excerpt?: string };
type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  createdAt: string;
};

type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
};

type MediaAsset = {
  id: string;
  fileName: string;
  mimeType: string;
  fileType: "image" | "video";
  sizeBytes: number | string;
  url: string;
  thumbnailUrl?: string | null;
  createdAt: string;
};

const demoDocuments: RagDocument[] = [
  { id: "demo-1", name: "AGR 201 General Agriculture.pdf", mimeType: "application/pdf", sizeBytes: 2_400_000, status: "indexed", chunkCount: 48, createdAt: new Date(Date.now() - 3_600_000).toISOString() },
  { id: "demo-2", name: "Regional sales overview.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", sizeBytes: 860_000, status: "indexed", chunkCount: 26, createdAt: new Date(Date.now() - 86_400_000).toISOString() },
  { id: "demo-3", name: "Q3 market research.md", mimeType: "text/markdown", sizeBytes: 128_000, status: "processing", chunkCount: 0, createdAt: new Date(Date.now() - 172_800_000).toISOString() },
];

const starterQuestions = [
  "What are the main topics in my documents?",
  "Summarize the most important findings",
  "Compare the key recommendations",
];

const serviceNames: Record<string, string> = {
  DATABASE_URL: "Neon Postgres",
  NEON_AUTH_BASE_URL: "Neon Auth",
  NEON_AUTH_COOKIE_SECRET: "Neon Auth",
  GEMINI_API_KEY: "Gemini AI",
  AWS_ACCESS_KEY_ID: "Neon Object Storage",
  AWS_SECRET_ACCESS_KEY: "Neon Object Storage",
  AWS_ENDPOINT_URL_S3: "Neon Object Storage",
  AWS_REGION: "Neon Object Storage",
};

function makeId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

async function responseData<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message ?? "The request could not be completed.");
  }
  return data as T;
}

function StatusDot({ mode }: { mode: WorkspaceMode }) {
  const label = mode === "live" ? "Connected" : mode === "auth" ? "Sign in required" : mode === "checking" ? "Connecting" : "Preview mode";
  const dot = mode === "live" ? "bg-emerald-300" : mode === "auth" ? "bg-amber-300" : mode === "checking" ? "animate-pulse bg-sky-300" : "bg-slate-500";
  return <Badge tone={mode === "live" ? "green" : mode === "auth" ? "amber" : "default"}><span className={`size-1.5 rounded-full ${dot}`} />{label}</Badge>;
}

function DocumentIcon({ mimeType }: { mimeType: string }) {
  const color = mimeType === "application/pdf" ? "text-rose-500" : mimeType.includes("word") ? "text-sky-600" : "text-amber-600";
  return <span className={`grid size-10 shrink-0 place-items-center rounded-xl border border-[#eae7ef] bg-[#f8f6fb] ${color}`}><DocumentTextIcon className="size-5" /></span>;
}

function statusTone(status: DocumentStatus) {
  if (status === "indexed") return "green" as const;
  if (status === "failed") return "red" as const;
  if (status === "processing") return "blue" as const;
  return "amber" as const;
}

function statusLabel(status: DocumentStatus) {
  if (status === "indexed") return "Indexed";
  if (status === "failed") return "Needs attention";
  if (status === "processing") return "Processing";
  return "Waiting for setup";
}

export function RagDashboard() {
  const [mode, setMode] = useState<WorkspaceMode>("checking");
  const [missing, setMissing] = useState<string[]>([]);
  const [documents, setDocuments] = useState<RagDocument[]>(demoDocuments);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"home" | "documents" | "history" | "media">("home");
  const [isFeedOpen, setIsFeedOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [openingConversationId, setOpeningConversationId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [question, setQuestion] = useState("");
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [mediaError, setMediaError] = useState("");
  const userLabel = "Your workspace";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const messageEndRef = useRef<HTMLDivElement>(null);

  const refreshDocuments = useCallback(async () => {
    const data = await responseData<{ documents: RagDocument[] }>(await fetch("/api/documents", { cache: "no-store" }));
    setDocuments(data.documents);
  }, []);

  const refreshConversations = useCallback(async () => {
    setIsLoadingHistory(true);
    setHistoryError("");
    try {
      const data = await responseData<{ conversations: ConversationSummary[] }>(await fetch("/api/conversations", { cache: "no-store" }));
      setConversations(data.conversations);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Conversation history could not be loaded.");
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (activeView === "history" && mode === "live") void refreshConversations();
  }, [activeView, mode, refreshConversations]);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        const health = await responseData<{ ready: boolean; missing: string[]; databaseConnected: boolean }>(await fetch("/api/health", { cache: "no-store" }));
        if (cancelled) return;
        setMissing(health.missing);
        if (!health.ready || !health.databaseConnected) {
          setMode("preview");
          return;
        }

        const docsResponse = await fetch("/api/documents", { cache: "no-store" });
        if (docsResponse.status === 401) {
          setMode("auth");
          return;
        }
        const docsData = await responseData<{ documents: RagDocument[] }>(docsResponse);
        const mediaResponse = await fetch("/api/media", { cache: "no-store" });
        const mediaData = mediaResponse.ok ? await mediaResponse.json() : { assets: [] };
        if (cancelled) return;
        setDocuments(docsData.documents);
        setAssets(mediaData.assets);
        setMode("live");
      } catch (error) {
        if (!cancelled) {
          setMode("preview");
          setLoadError(error instanceof Error ? error.message : "The workspace could not connect.");
        }
      }
    };
    void initialize();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isSending]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4300);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleDroppedFiles = (files: FileList | File[]) => {
    const nextFiles = Array.from(files).filter((file) => file.type === "application/pdf" || file.type.startsWith("text/") || /\.(pdf|docx|txt|md)$/i.test(file.name));
    if (!nextFiles.length) {
      setNotice("Choose a PDF, DOCX, TXT, or Markdown file.");
      return;
    }
    setQueuedFiles((current) => [...current, ...nextFiles].slice(0, 10));
    if (mode !== "live") setNotice("Files are queued in this preview. Connect the services to finish indexing them.");
  };

  const startDocumentUpload = async () => {
    if (!queuedFiles.length) {
      fileInputRef.current?.click();
      return;
    }
    if (mode !== "live") {
      setNotice("Connect Neon, Neon Auth, Gemini, and Neon Object Storage to upload and index documents.");
      return;
    }

    setIsUploading(true);
    setNotice("");
    const uploaded: RagDocument[] = [];
    try {
      for (const file of queuedFiles) {
        const form = new FormData();
        form.set("file", file, file.name);
        const data = await responseData<{ document: RagDocument }>(await fetch("/api/documents", { method: "POST", body: form }));
        uploaded.push(data.document);
      }
      setDocuments((current) => [...uploaded, ...current]);
      setQueuedFiles([]);
      setNotice(`${uploaded.length} ${uploaded.length === 1 ? "document is" : "documents are"} ready to chat with.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Upload failed. Try again.");
      try { await refreshDocuments(); } catch { /* Keep the existing list visible. */ }
    } finally {
      setIsUploading(false);
    }
  };

  const removeDocument = async (id: string) => {
    if (mode !== "live") {
      setQueuedFiles((current) => current.filter((_file, index) => `queued-${index}` !== id));
      setNotice("Preview documents are examples and cannot be deleted.");
      return;
    }
    try {
      const response = await fetch(`/api/documents/${id}`, { method: "DELETE" });
      if (!response.ok) await responseData(response);
      setDocuments((current) => current.filter((document) => document.id !== id));
      setNotice("Document and its search index were removed.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The document could not be removed.");
    }
  };

  const uploadMedia = async (file?: File) => {
    if (!file) return;
    if (mode !== "live") {
      setMediaError("Connect Neon Object Storage to store media.");
      return;
    }
    const form = new FormData();
    form.set("file", file, file.name);
    setMediaError("");
    try {
      const data = await responseData<{ asset: MediaAsset }>(await fetch("/api/media", { method: "POST", body: form }));
      setAssets((current) => [data.asset, ...current]);
      setNotice("Media file added to your Neon library.");
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : "Media upload failed.");
    }
  };

  const sendQuestion = async (event?: FormEvent, prompt?: string) => {
    event?.preventDefault();
    const text = (prompt ?? question).trim();
    if (!text || isSending) return;

    const userMessage: ChatMessage = { id: makeId(), role: "user", content: text, createdAt: new Date().toISOString() };
    setMessages((current) => [...current, userMessage]);
    setQuestion("");
    setIsSending(true);

    if (mode !== "live") {
      setTimeout(() => {
        setMessages((current) => [...current, {
          id: makeId(), role: "assistant",
          content: "This workspace is in preview mode, so I can’t search your files yet. Connect Neon Postgres, Neon Auth, Gemini, and Neon Object Storage to get document-grounded answers here.",
          createdAt: new Date().toISOString(),
        }]);
        setIsSending(false);
      }, 550);
      return;
    }

    try {
      const data = await responseData<{ answer: string; conversationId: string; citations: Citation[] }>(await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, conversationId }),
      }));
      setConversationId(data.conversationId);
      setMessages((current) => [...current, {
        id: makeId(), role: "assistant", content: data.answer,
        citations: data.citations, createdAt: new Date().toISOString(),
      }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "I couldn’t answer that just now.";
      setMessages((current) => [...current, { id: makeId(), role: "assistant", content: message, createdAt: new Date().toISOString() }]);
    } finally {
      setIsSending(false);
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setConversationId(null);
    setQuestion("");
    setNotice("");
    setActiveView("documents");
  };

  const openConversation = async (id: string) => {
    setOpeningConversationId(id);
    setHistoryError("");
    try {
      const data = await responseData<{ conversationId: string; messages: ChatMessage[] }>(await fetch(`/api/conversations/${id}`, { cache: "no-store" }));
      setMessages(data.messages);
      setConversationId(data.conversationId);
      setQuestion("");
      setActiveView("documents");
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "That conversation could not be opened.");
    } finally {
      setOpeningConversationId(null);
    }
  };

  const handleComposerKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendQuestion();
    }
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setIsDragging(true); };
  const onDragLeave = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setIsDragging(false); };
  const onDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setIsDragging(false); handleDroppedFiles(event.dataTransfer.files); };
  const documentCount = documents.filter((document) => document.status === "indexed").length;

  return (
    <main className="atlas-page p-0 sm:p-2 lg:p-4">
      <div className="atlas-frame relative mx-auto flex w-full max-w-[1720px] overflow-hidden rounded-none border border-[#2a2432] bg-white shadow-[0_30px_100px_rgba(32,20,45,.3)] sm:rounded-2xl">
        <aside className="atlas-rail flex w-[58px] shrink-0 flex-col items-center bg-[#17141d] py-4 text-white sm:w-[68px] sm:py-5" aria-label="Quick navigation">
          <button onClick={() => setActiveView("home")} aria-label="Atlas home" className="mb-8 grid size-9 place-items-center rounded-xl bg-[#8e7ad1] text-white shadow-[0_5px_18px_rgba(142,122,209,.25)]"><SparklesIcon className="size-[18px]" /></button>
          <div className="flex flex-1 flex-col items-center gap-2">
            <button onClick={() => setActiveView("home")} aria-label="Home" title="Home" className={`grid size-9 place-items-center rounded-xl transition ${activeView === "home" ? "bg-white/[0.12] text-white" : "text-[#a7a0b2] hover:bg-white/[0.07] hover:text-white"}`}><HomeIcon className="size-[17px]" /></button>
            <button onClick={startNewChat} aria-label="New chat" title="New" className="grid size-9 place-items-center rounded-xl text-[#a7a0b2] transition hover:bg-white/[0.07] hover:text-white"><PlusIcon className="size-[18px]" /></button>
            <button onClick={() => setActiveView("history")} aria-label="History" title="History" className={`grid size-9 place-items-center rounded-xl transition ${activeView === "history" ? "bg-white/[0.12] text-white" : "text-[#a7a0b2] hover:bg-white/[0.07] hover:text-white"}`}><ClockIcon className="size-[17px]" /></button>
            <button onClick={() => setActiveView("media")} aria-label="Media library" title="Media library" className={`grid size-9 place-items-center rounded-xl transition ${activeView === "media" ? "bg-white/[0.12] text-white" : "text-[#a7a0b2] hover:bg-white/[0.07] hover:text-white"}`}><PhotoIcon className="size-[17px]" /></button>
          </div>
          <div className="relative mt-auto">
            <button onClick={() => setIsProfileOpen((open) => !open)} aria-label="Profile" aria-expanded={isProfileOpen} title="Profile" className="grid size-9 place-items-center rounded-xl text-[#a7a0b2] transition hover:bg-white/[0.07] hover:text-white"><UserCircleIcon className="size-[19px]" /></button>
            {isProfileOpen && <div className="absolute bottom-0 left-[calc(100%+12px)] z-50 w-48 rounded-xl border border-white/[0.1] bg-[#211d28] p-3 text-white shadow-xl"><p className="text-[10px] font-semibold">Profile</p><p className="mt-1 truncate text-[9px] text-[#aaa3b4]">{userLabel}</p><div className="mt-2"><StatusDot mode={mode} /></div><Link href={mode === "live" ? "/auth/sign-out" : mode === "auth" ? "/auth/sign-in" : "/setup"} onClick={() => setIsProfileOpen(false)} className="mt-3 flex h-8 items-center justify-center rounded-lg bg-white/[0.08] text-[9px] font-medium text-white transition hover:bg-white/[0.14]">{mode === "live" ? "Sign out" : mode === "auth" ? "Sign in" : "Connect services"}<ArrowRightIcon className="ml-1 size-3" /></Link></div>}
          </div>
        </aside>
        <div className="atlas-content thin-scrollbar min-w-0 flex-1 bg-[#fcfbfe] text-[#24212c]">
          {activeView === "home" ? (
            <div className="atlas-home flex min-h-full flex-col">
              <header className="flex h-[68px] items-center justify-between border-b border-[#eeebf2] px-5 sm:px-8"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-[#96909e]">Workspace / Overview</p><p className="mt-1 text-[11px] font-medium text-[#4d4855]">Welcome back</p></div><div className="flex items-center gap-3"><button onClick={() => setIsFeedOpen((open) => !open)} aria-label={isFeedOpen ? "Close workspace feed" : "Open workspace feed"} aria-expanded={isFeedOpen} aria-controls="workspace-feed" className="hidden h-8 items-center gap-1 rounded-lg border border-[#ebe8f0] bg-white px-2.5 text-[10px] font-medium text-[#7667a4] transition hover:bg-[#f4f1f8] xl:flex"><ChevronRightIcon className={`size-3 transition-transform ${isFeedOpen ? "rotate-180" : ""}`} />Feed</button><StatusDot mode={mode} />{mode === "auth" || mode === "live" ? <Link href={mode === "auth" ? "/auth/sign-in" : "/auth/sign-out"} className="flex items-center gap-2 rounded-full border border-[#ebe8f0] bg-white py-1 pl-1 pr-3 text-[10px] font-medium text-[#514c59] shadow-sm"><span className="grid size-7 place-items-center rounded-full bg-[#eeeafa] text-[#7765b5]">{mode === "live" ? userLabel.slice(0, 1).toUpperCase() : "↗"}</span><span className="hidden sm:inline">{mode === "live" ? userLabel : "Sign in"}</span></Link> : <Link href="/setup" className="rounded-lg bg-[#7866b6] px-3 py-2 text-[10px] font-semibold text-white transition hover:bg-[#66539f]">Connect services</Link>}</div></header>
              <section className="flex-1 px-5 py-7 sm:px-8 sm:py-9 xl:px-10">
                <div className="mb-7 flex items-start justify-between gap-4"><div><p className="mb-2 text-[10px] font-semibold uppercase tracking-[.17em] text-[#8a78c2]">Your Atlas workspace</p><h1 className="max-w-xl text-[25px] font-semibold leading-tight tracking-[-.045em] text-[#27232f] sm:text-[31px]">What would you like to work on today?</h1><p className="mt-2 max-w-lg text-[12px] leading-5 text-[#817b89]">Choose a space to pick up where you left off, or start a new conversation with your files.</p></div><button onClick={() => setActiveView("documents")} aria-label="Start a new project" className="mt-1 hidden size-10 shrink-0 place-items-center rounded-full bg-[#7866b6] text-white shadow-[0_8px_20px_rgba(120,102,182,.24)] transition hover:scale-105 sm:grid"><PlusIcon className="size-5" /></button></div>
                {loadError && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-[10px] text-amber-800">{loadError}</p>}
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <motion.button whileHover={{ y: -2 }} onClick={() => setActiveView("documents")} className="group flex min-h-[126px] flex-col justify-between rounded-xl border border-[#eae7ef] bg-white p-4 text-left shadow-[0_3px_14px_rgba(44,32,64,.025)] transition hover:border-[#d8d1e7] hover:shadow-[0_12px_28px_rgba(44,32,64,.08)] sm:p-5"><div className="flex items-center justify-between"><span className="grid size-10 place-items-center rounded-xl bg-[#f0f5dd] text-[#87a13d]"><RectangleStackIcon className="size-5" /></span><ArrowRightIcon className="size-4 text-[#b9b4c0] transition group-hover:translate-x-1 group-hover:text-[#7866b6]" /></div><div className="mt-4 flex items-end justify-between gap-3"><div><h2 className="text-[13px] font-semibold text-[#302c38]">Document projects</h2><p className="mt-1 text-[10px] text-[#938d9b]">Search and organize your sources</p></div><span className="shrink-0 text-[9px] text-[#a29ca9]">{documents.length} files</span></div></motion.button>
                  <motion.button whileHover={{ y: -2 }} onClick={() => setActiveView("documents")} className="group flex min-h-[126px] flex-col justify-between rounded-xl border border-[#eae7ef] bg-white p-4 text-left shadow-[0_3px_14px_rgba(44,32,64,.025)] transition hover:border-[#d8d1e7] hover:shadow-[0_12px_28px_rgba(44,32,64,.08)] sm:p-5"><div className="flex items-center justify-between"><span className="grid size-10 place-items-center rounded-xl bg-[#e8f2fb] text-[#5594c5]"><ChatBubbleLeftRightIcon className="size-5" /></span><ArrowRightIcon className="size-4 text-[#b9b4c0] transition group-hover:translate-x-1 group-hover:text-[#7866b6]" /></div><div className="mt-4 flex items-end justify-between gap-3"><div><h2 className="text-[13px] font-semibold text-[#302c38]">Ask your documents</h2><p className="mt-1 text-[10px] text-[#938d9b]">Get answers with source references</p></div><span className="shrink-0 text-[9px] text-[#a29ca9]">AI chat</span></div></motion.button>
                  <motion.button whileHover={{ y: -2 }} onClick={() => setActiveView("media")} className="group flex min-h-[126px] flex-col justify-between rounded-xl border border-[#eae7ef] bg-white p-4 text-left shadow-[0_3px_14px_rgba(44,32,64,.025)] transition hover:border-[#d8d1e7] hover:shadow-[0_12px_28px_rgba(44,32,64,.08)] sm:p-5"><div className="flex items-center justify-between"><span className="grid size-10 place-items-center rounded-xl bg-[#e3f4f0] text-[#45a991]"><PhotoIcon className="size-5" /></span><ArrowRightIcon className="size-4 text-[#b9b4c0] transition group-hover:translate-x-1 group-hover:text-[#7866b6]" /></div><div className="mt-4 flex items-end justify-between gap-3"><div><h2 className="text-[13px] font-semibold text-[#302c38]">Media library</h2><p className="mt-1 text-[10px] text-[#938d9b]">Images and video in one place</p></div><span className="shrink-0 text-[9px] text-[#a29ca9]">{assets.length} assets</span></div></motion.button>
                  <Link href="/setup" className="group flex min-h-[126px] flex-col justify-between rounded-xl border border-[#eae7ef] bg-white p-4 shadow-[0_3px_14px_rgba(44,32,64,.025)] transition hover:border-[#d8d1e7] hover:shadow-[0_12px_28px_rgba(44,32,64,.08)] sm:p-5"><div className="flex items-center justify-between"><span className="grid size-10 place-items-center rounded-xl bg-[#f8ebdf] text-[#d28b4e]"><Cog6ToothIcon className="size-5" /></span><ArrowRightIcon className="size-4 text-[#b9b4c0] transition group-hover:translate-x-1 group-hover:text-[#7866b6]" /></div><div className="mt-4"><h2 className="text-[13px] font-semibold text-[#302c38]">Connect your services</h2><p className="mt-1 text-[10px] text-[#938d9b]">Set up Neon and Gemini</p></div></Link>
                </div>
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative mt-5 overflow-hidden rounded-xl bg-[#302b3d] px-5 py-5 text-white sm:mt-6 sm:px-7 sm:py-6"><div className="pointer-events-none absolute -right-7 -top-16 size-56 rounded-full border-[36px] border-[#51486a]/45" /><div className="pointer-events-none absolute bottom-[-94px] right-[23%] size-48 rounded-full bg-[#8270bd]/25 blur-2xl" /><div className="relative max-w-lg"><p className="text-[9px] font-semibold uppercase tracking-[.18em] text-[#c4b7ee]">A smarter way to work</p><h2 className="mt-2 text-[20px] font-semibold leading-tight tracking-[-.03em] sm:text-[24px]">Start with your first document.</h2><p className="mt-2 max-w-md text-[11px] leading-5 text-[#d1cbdc]">Upload a PDF, report, or notes. Atlas will make it searchable and ready for grounded answers.</p><button onClick={() => setActiveView("documents")} className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#d5ee69] px-3.5 text-[10px] font-semibold text-[#302c24] transition hover:bg-[#e1f68d]">Add documents<ArrowRightIcon className="size-3.5" /></button></div></motion.div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[9px] text-[#9993a1]"><span className="flex items-center gap-1.5"><ShieldCheckIcon className="size-3.5 text-[#61a88f]" /> Your files stay private to this workspace.</span><span>{documentCount} searchable {documentCount === 1 ? "source" : "sources"}</span></div>
              </section>
              <footer className="border-t border-[#eeebf2] px-5 py-4 text-[9px] text-[#a19ba9] sm:px-8">Atlas workspace <span className="mx-1.5">·</span> RAG powered by Gemini</footer>
            </div>
          ) : activeView === "history" ? (
            <div className="atlas-home flex min-h-full flex-col">
              <header className="flex h-[68px] items-center justify-between border-b border-[#eeebf2] px-5 sm:px-8">
                <div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-[#96909e]">Workspace / History</p><p className="mt-1 text-[11px] font-medium text-[#4d4855]">Saved conversations</p></div>
                <button onClick={() => void refreshConversations()} disabled={mode !== "live" || isLoadingHistory} className="flex h-8 items-center gap-1.5 rounded-lg border border-[#ebe8f0] bg-white px-2.5 text-[10px] font-medium text-[#7667a4] transition hover:bg-[#f4f1f8] disabled:opacity-50"><ArrowPathIcon className={`size-3 ${isLoadingHistory ? "animate-spin" : ""}`} />Refresh</button>
              </header>
              <section className="flex-1 px-5 py-7 sm:px-8 sm:py-9 xl:px-10">
                <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-[10px] font-semibold uppercase tracking-[.17em] text-[#8a78c2]">Your Atlas workspace</p><h1 className="text-[25px] font-semibold leading-tight tracking-[-.045em] text-[#27232f] sm:text-[31px]">Conversation history</h1><p className="mt-2 text-[12px] leading-5 text-[#817b89]">Pick up where you left off.</p></div><button onClick={startNewChat} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#7866b6] px-3.5 text-[10px] font-semibold text-white transition hover:bg-[#66539f]"><PlusIcon className="size-3.5" />New chat</button></div>
                {historyError && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-[10px] text-rose-700">{historyError}</p>}
                {mode !== "live" ? (
                  <div className="rounded-xl border border-dashed border-[#e2ddea] bg-white px-5 py-12 text-center"><ClockIcon className="mx-auto size-8 text-[#aaa1bd]" /><h2 className="mt-3 text-[13px] font-semibold text-[#302c38]">Sign in to view your history</h2><p className="mx-auto mt-1 max-w-sm text-[10px] leading-5 text-[#938d9b]">Saved conversations are private to your account and appear here when your workspace is connected.</p><Link href={mode === "auth" ? "/auth/sign-in" : "/setup"} className="mt-4 inline-flex h-8 items-center rounded-lg bg-[#7866b6] px-3 text-[10px] font-semibold text-white">{mode === "auth" ? "Sign in" : "Connect services"}</Link></div>
                ) : isLoadingHistory && conversations.length === 0 ? (
                  <div className="rounded-xl border border-[#eae7ef] bg-white px-5 py-12 text-center text-[10px] text-[#938d9b]"><ArrowPathIcon className="mx-auto mb-2 size-4 animate-spin text-[#8a78c2]" />Loading conversations…</div>
                ) : conversations.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#e2ddea] bg-white px-5 py-12 text-center"><ChatBubbleLeftRightIcon className="mx-auto size-8 text-[#aaa1bd]" /><h2 className="mt-3 text-[13px] font-semibold text-[#302c38]">No conversations yet</h2><p className="mt-1 text-[10px] text-[#938d9b]">Start a new chat and it will show up here.</p></div>
                ) : (
                  <div className="space-y-2">{conversations.map((conversation) => <button key={conversation.id} onClick={() => void openConversation(conversation.id)} disabled={openingConversationId !== null} className="flex w-full items-center gap-3 rounded-xl border border-[#eae7ef] bg-white p-3.5 text-left transition hover:border-[#d8d1e7] hover:shadow-[0_8px_22px_rgba(44,32,64,.06)] disabled:opacity-60"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e8f2fb] text-[#5594c5]">{openingConversationId === conversation.id ? <ArrowPathIcon className="size-4 animate-spin" /> : <ChatBubbleLeftRightIcon className="size-4" />}</span><span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold text-[#37323e]">{conversation.title}</span><span className="mt-1 block text-[9px] text-[#a19ba9]">{formatRelativeDate(conversation.updatedAt)}</span></span><ChevronRightIcon className="size-4 shrink-0 text-[#b6b0bc]" /></button>)}</div>
                )}
              </section>
            </div>
          ) : (
          <div className="atlas-library mx-auto min-h-full w-full max-w-[1600px] px-4 pb-10 sm:px-7 lg:px-10">
      <header className="flex h-[68px] items-center justify-between border-b border-white/[0.07]">
        <div><p className="text-[13px] font-semibold tracking-[-0.025em] text-white">{activeView === "documents" ? "Document workspace" : "Media library"}</p><p className="mt-1 text-[9px] text-slate-500">Atlas / Private workspace</p></div>
        <div className="flex items-center gap-2.5 sm:gap-3">
          <StatusDot mode={mode} />
          <span className="hidden h-5 w-px bg-white/[0.09] sm:block" />
          {mode === "auth" || mode === "live" ? (
            <Link href={mode === "auth" ? "/auth/sign-in" : "/auth/sign-out"} className="flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.035] py-1 pl-1 pr-3 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.07]">
              <span className="grid size-7 place-items-center rounded-full bg-[#353044] text-[#c4b7ee]">{mode === "live" ? userLabel.slice(0, 1).toUpperCase() : "S"}</span>
              <span className="hidden sm:inline">{mode === "live" ? userLabel : "Sign in"}</span>
            </Link>
          ) : <Link href="/setup" className="text-xs font-medium text-slate-400 transition hover:text-[#c4b7ee]">Connect services</Link>}
        </div>
      </header>

      <section className="pb-6 pt-8 sm:pb-7 sm:pt-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.19em] text-emerald-300/75"><span className="size-1 rounded-full bg-emerald-300" /> Knowledge workspace <ChevronRightIcon className="size-3 text-slate-700" /> <span className="text-slate-500">General</span></div>
            <h1 className="max-w-3xl text-[27px] font-semibold leading-tight tracking-[-0.045em] text-white sm:text-[34px]">Ask your documents <span className="text-slate-500">anything.</span></h1>
            <p className="mt-2 max-w-xl text-[13px] leading-6 text-slate-400">Bring your files together and get clear answers backed by the sources you trust.</p>
          </div>
          <div className="hidden items-center gap-2 text-[11px] text-slate-500 sm:flex"><ShieldCheckIcon className="size-4 text-emerald-300/75" /> Private to your workspace</div>
        </div>
      </section>

      {mode === "preview" && (
        <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="mb-5 flex flex-col justify-between gap-3 rounded-xl border border-emerald-300/[0.12] bg-emerald-300/[0.045] px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <div className="flex items-start gap-3"><InformationCircleIcon className="mt-0.5 size-4 shrink-0 text-emerald-200" /><div><p className="text-xs font-medium text-emerald-100">You’re viewing the workspace preview</p><p className="mt-1 text-[11px] leading-5 text-slate-400">Add service credentials to index real files and ask questions across your library.</p></div></div>
          <Link href="/setup" className="ml-7 inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-200 transition hover:text-white">Set up services <ChevronRightIcon className="size-3.5" /></Link>
        </motion.div>
      )}
      {mode === "auth" && (
        <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="mb-5 flex flex-col justify-between gap-3 rounded-xl border border-amber-200/[0.13] bg-amber-200/[0.045] px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <div className="flex items-start gap-3"><ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-amber-200" /><div><p className="text-xs font-medium text-amber-100">Sign in to your private workspace</p><p className="mt-1 text-[11px] leading-5 text-slate-400">Your documents and conversations stay scoped to your Neon Auth account.</p></div></div>
          <Link href="/auth/sign-in" className="ml-7 inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-amber-100 transition hover:text-white">Continue to sign in <ChevronRightIcon className="size-3.5" /></Link>
        </motion.div>
      )}

      {loadError && <p className="mb-4 text-xs text-amber-200">{loadError}</p>}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(350px,0.84fr)_minmax(500px,1.16fr)] lg:gap-5">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <Card>
            <CardHeader className="pb-4">
              <div><CardTitle>{activeView === "documents" ? "Add documents" : "Add media"}</CardTitle><CardDescription>{activeView === "documents" ? "Build a searchable library from your files." : "Store image and video assets in Neon Object Storage."}</CardDescription></div>
              <span className="grid size-9 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.035] text-slate-400">{activeView === "documents" ? <ArrowUpTrayIcon className="size-[17px]" /> : <PhotoIcon className="size-[17px]" />}</span>
            </CardHeader>
            <CardContent>
              {activeView === "documents" ? (
                <>
                  <input ref={fileInputRef} className="sr-only" type="file" multiple accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,text/markdown" onChange={(event) => { if (event.target.files) handleDroppedFiles(event.target.files); }} />
                  <div
                    role="button" tabIndex={0} onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click(); }}
                    onDragEnter={onDragOver} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
                    className={`group flex min-h-[145px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition ${isDragging ? "border-emerald-300/70 bg-emerald-300/[0.08]" : "border-white/[0.12] bg-black/10 hover:border-emerald-300/35 hover:bg-emerald-300/[0.025]"}`}
                  >
                    <span className={`mb-3 grid size-10 place-items-center rounded-xl border transition ${isDragging ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200" : "border-white/[0.08] bg-white/[0.035] text-slate-400 group-hover:text-emerald-200"}`}><CloudArrowUpIcon className="size-5" /></span>
                    <p className="text-xs font-medium text-slate-200">Drop your files here, or <span className="text-emerald-200">browse</span></p>
                    <p className="mt-1.5 text-[10px] text-slate-500">PDF, DOCX, TXT, or MD <span className="mx-1 text-slate-700">·</span> up to 15 MB each</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="min-w-0 text-[10px] leading-4 text-slate-500">Private files are parsed, chunked, and indexed for search.</p>
                    <Button size="sm" onClick={() => void startDocumentUpload()} disabled={isUploading} className="h-9 min-w-[106px]">
                      {isUploading ? <><ArrowPathIcon className="size-3.5 animate-spin" /> Indexing</> : queuedFiles.length ? <><ArrowUpTrayIcon className="size-3.5" /> Upload {queuedFiles.length}</> : <><PlusIcon className="size-3.5" /> Choose files</>}
                    </Button>
                  </div>
                  {queuedFiles.length > 0 && (
                    <div className="mt-3 space-y-2 rounded-xl border border-white/[0.07] bg-black/15 p-3">
                      {queuedFiles.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center gap-2 text-[11px] text-slate-300"><DocumentTextIcon className="size-4 shrink-0 text-emerald-200" /><span className="min-w-0 flex-1 truncate">{file.name}</span><span className="text-slate-600">{formatBytes(file.size)}</span><button aria-label={`Remove ${file.name}`} onClick={() => setQueuedFiles((current) => current.filter((_item, i) => i !== index))} className="rounded p-0.5 text-slate-500 hover:text-white"><XMarkIcon className="size-3.5" /></button></div>)}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <input ref={mediaInputRef} className="sr-only" type="file" accept="image/*,video/*" onChange={(event) => { void uploadMedia(event.target.files?.[0]); event.target.value = ""; }} />
                  <button onClick={() => mediaInputRef.current?.click()} className="group flex min-h-[145px] w-full flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.12] bg-black/10 px-4 py-5 text-center transition hover:border-emerald-300/35 hover:bg-emerald-300/[0.025]">
                    <span className="mb-3 grid size-10 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.035] text-slate-400 transition group-hover:text-emerald-200"><PhotoIcon className="size-5" /></span>
                    <p className="text-xs font-medium text-slate-200">Add an image or video</p>
                    <p className="mt-1.5 text-[10px] text-slate-500">Private file storage powered by Neon</p>
                  </button>
                  {mediaError && <p className="mt-3 flex items-center gap-1.5 text-[10px] text-amber-200"><ExclamationCircleIcon className="size-3.5" />{mediaError}</p>}
                </>
              )}
              {notice && <p role="status" className="mt-3 flex items-start gap-1.5 text-[10px] leading-4 text-emerald-200"><InformationCircleIcon className="mt-0.5 size-3.5 shrink-0" />{notice}</p>}
            </CardContent>
          </Card>

          <Card className="min-h-[340px] flex-1">
            <CardHeader className="pb-4">
              <div><div className="flex items-center gap-2"><CardTitle>{activeView === "documents" ? "Your documents" : "Your media"}</CardTitle><Badge>{activeView === "documents" ? documents.length : assets.length}</Badge></div><CardDescription>{activeView === "documents" ? `${documentCount} searchable ${documentCount === 1 ? "source" : "sources"} in this workspace` : "Images and videos stored in your library"}</CardDescription></div>
              <button className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/[0.06] hover:text-white" aria-label="More library actions"><EllipsisHorizontalIcon className="size-5" /></button>
            </CardHeader>
            <CardContent className="pb-3">
              {activeView === "documents" ? (
                <div className="space-y-1">
                  {documents.length === 0 && queuedFiles.length === 0 ? (
                    <div className="flex min-h-40 flex-col items-center justify-center text-center"><FolderOpenIcon className="size-8 text-slate-700" /><p className="mt-3 text-xs font-medium text-slate-300">Your library is ready</p><p className="mt-1 max-w-[230px] text-[10px] leading-4 text-slate-500">Add a document to start asking questions about your files.</p></div>
                  ) : documents.map((document, index) => (
                    <motion.div key={document.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }} className="group flex items-center gap-3 rounded-xl px-2.5 py-3 transition hover:bg-white/[0.035]">
                      <DocumentIcon mimeType={document.mimeType} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2"><p className="truncate text-[11px] font-medium text-slate-200">{document.name}</p><button onClick={() => void removeDocument(document.id)} className="ml-auto rounded p-1 text-slate-600 opacity-0 transition hover:bg-rose-300/10 hover:text-rose-200 group-hover:opacity-100" aria-label={`Delete ${document.name}`}><TrashIcon className="size-3.5" /></button></div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px] text-slate-600"><span>{formatBytes(Number(document.sizeBytes))}</span><span className="text-slate-800">·</span><span>{formatRelativeDate(document.createdAt)}</span>{document.chunkCount > 0 && <><span className="text-slate-800">·</span><span>{document.chunkCount} passages</span></>}</div>
                      </div>
                      <Badge tone={statusTone(document.status)} className="shrink-0">{statusLabel(document.status)}</Badge>
                    </motion.div>
                  ))}
                  {queuedFiles.map((file, index) => (
                    <div key={`queued-${file.name}-${index}`} className="flex items-center gap-3 rounded-xl px-2.5 py-3">
                      <DocumentIcon mimeType={file.type} />
                      <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-medium text-slate-300">{file.name}</p><p className="mt-1 text-[9px] text-slate-600">{formatBytes(file.size)} · Not uploaded yet</p></div><Badge tone={mode === "live" ? "amber" : "default"}>{mode === "live" ? "Queued" : "Preview"}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {assets.length === 0 ? (
                    <div className="col-span-full flex min-h-40 flex-col items-center justify-center text-center"><PhotoIcon className="size-8 text-slate-700" /><p className="mt-3 text-xs font-medium text-slate-300">No media yet</p><p className="mt-1 max-w-[230px] text-[10px] leading-4 text-slate-500">Images and video uploads will appear here.</p></div>
                  ) : assets.map((asset) => (
                    <motion.div key={asset.id} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="overflow-hidden rounded-xl border border-white/[0.07] bg-black/15">
                      <div className="relative aspect-[4/3] bg-[#0c1013]">
                        {asset.fileType === "video" ? <video src={asset.url} poster={asset.thumbnailUrl ?? undefined} controls preload="metadata" className="size-full object-cover" /> : <Image src={asset.url} alt={asset.fileName} width={480} height={360} unoptimized loading="lazy" className="size-full object-cover" />}
                        {asset.fileType === "video" && <FilmIcon className="pointer-events-none absolute right-2 top-2 size-4 rounded bg-black/45 p-0.5 text-white" />}
                      </div>
                      <div className="px-2.5 py-2"><p className="truncate text-[10px] font-medium text-slate-200">{asset.fileName}</p><p className="mt-1 text-[9px] text-slate-600">{formatBytes(Number(asset.sizeBytes))}</p></div>
                    </motion.div>
                  ))}
                </div>
              )}
            </CardContent>
            {activeView === "documents" && documents.length > 0 && <div className="mx-6 border-t border-white/[0.06] py-3"><p className="flex items-center gap-1.5 text-[9px] text-slate-600"><ShieldCheckIcon className="size-3.5 text-emerald-300/60" /> Each answer links back to its source documents.</p></div>}
          </Card>
        </div>

        <Card className="flex min-h-[650px] flex-col overflow-hidden lg:min-h-[724px]">
          <CardHeader className="border-b border-white/[0.065] pb-4">
            <div><div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg border border-emerald-300/10 bg-emerald-300/[0.08] text-emerald-200"><SparklesIcon className="size-4" /></span><CardTitle className="text-[14px]">Knowledge chat</CardTitle><Badge tone={mode === "live" ? "green" : "default"}>{mode === "live" ? "Grounded" : "Preview"}</Badge></div><CardDescription className="ml-10">Answers are based on your indexed documents.</CardDescription></div>
            <button onClick={() => { setMessages([]); setConversationId(null); }} disabled={!messages.length} className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 text-[10px] font-medium text-slate-400 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-40">New chat</button>
          </CardHeader>

          <div className="thin-scrollbar flex flex-1 flex-col overflow-y-auto px-4 py-5 sm:px-6 sm:py-6" aria-live="polite">
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                <motion.div initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.3 }} className="relative mb-5 grid size-[62px] place-items-center rounded-[20px] border border-emerald-300/15 bg-gradient-to-br from-emerald-300/[0.13] to-emerald-300/[0.025] text-emerald-200 shadow-[0_0_45px_rgba(52,211,153,.07)]"><SparklesIcon className="size-7" /><span className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-[#11151a] bg-emerald-200" /></motion.div>
                <h2 className="text-[17px] font-semibold tracking-[-0.025em] text-slate-100">Start with a question</h2>
                <p className="mt-2 max-w-sm text-[11px] leading-5 text-slate-500">I’ll look through your documents and bring back a concise answer with references.</p>
                <div className="mt-8 grid w-full max-w-[540px] gap-2 sm:grid-cols-3">
                  {starterQuestions.map((prompt, index) => (
                    <motion.button key={prompt} initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + index * 0.06 }} onClick={() => void sendQuestion(undefined, prompt)} className="group flex min-h-[82px] flex-col items-start justify-between rounded-xl border border-white/[0.075] bg-white/[0.025] p-3.5 text-left transition hover:border-emerald-300/20 hover:bg-emerald-300/[0.04]">
                      <span className="text-[10px] font-medium leading-[1.55] text-slate-400 transition group-hover:text-slate-200">{prompt}</span><ChevronRightIcon className="ml-auto size-3.5 text-slate-700 transition group-hover:translate-x-0.5 group-hover:text-emerald-200" />
                    </motion.button>
                  ))}
                </div>
                {mode === "preview" && <p className="mt-5 flex items-center gap-1.5 text-[9px] text-slate-600"><BookOpenIcon className="size-3.5" /> Sample library shown for layout preview</p>}
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
                <AnimatePresence initial={false}>
                  {messages.map((message) => (
                    <motion.div key={message.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.2 }} className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                      {message.role === "assistant" && <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border border-emerald-300/10 bg-emerald-300/[0.08] text-emerald-200"><SparklesIcon className="size-3.5" /></span>}
                      <div className={`max-w-[88%] ${message.role === "user" ? "rounded-2xl rounded-tr-md border border-emerald-300/10 bg-emerald-300/[0.09] px-4 py-3 text-slate-100" : "pt-1 text-[12px] leading-[1.75] text-slate-300"}`}>
                        {message.role === "assistant" ? <div className="markdown-answer"><ReactMarkdown>{message.content}</ReactMarkdown></div> : <p className="whitespace-pre-wrap text-[12px] leading-5">{message.content}</p>}
                        {message.citations && message.citations.length > 0 && (
                          <div className="mt-4 border-t border-white/[0.07] pt-3">
                            <p className="mb-2 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-slate-500"><BookOpenIcon className="size-3" /> Sources</p>
                            <div className="flex flex-wrap gap-1.5">{message.citations.map((citation) => <span key={`${message.id}-${citation.index}`} title={citation.excerpt} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2 py-1 text-[9px] text-slate-400"><span className="grid size-3.5 shrink-0 place-items-center rounded bg-emerald-300/[0.1] text-[8px] text-emerald-200">{citation.index}</span><span className="max-w-[190px] truncate">{citation.document}</span></span>)}</div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {isSending && <div className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-lg border border-emerald-300/10 bg-emerald-300/[0.08] text-emerald-200"><SparklesIcon className="size-3.5" /></span><div className="flex items-center gap-1.5 pt-2"><span className="typing-dot" /><span className="typing-dot animation-delay-150" /><span className="typing-dot animation-delay-300" /><span className="ml-1 text-[10px] text-slate-600">Searching your sources</span></div></div>}
                <div ref={messageEndRef} />
              </div>
            )}
          </div>

          <div className="border-t border-white/[0.065] p-3.5 sm:p-4">
            <form onSubmit={(event) => void sendQuestion(event)} className="mx-auto max-w-[760px]">
              <div className="flex items-end gap-2 rounded-2xl border border-white/[0.09] bg-[#0c1014] p-2 transition focus-within:border-emerald-300/25 focus-within:ring-2 focus-within:ring-emerald-300/[0.04]">
                <textarea value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={handleComposerKey} rows={1} maxLength={2000} placeholder="Ask a question about your documents…" aria-label="Ask a question about your documents" className="thin-scrollbar min-h-10 max-h-32 flex-1 bg-transparent px-2.5 py-[11px] text-[11px] leading-5 text-slate-100 outline-none placeholder:text-slate-600" />
                <Button type="submit" size="icon" className="mb-0.5 size-9 rounded-xl" disabled={!question.trim() || isSending} aria-label="Send question"><PaperAirplaneIcon className="size-4" /></Button>
              </div>
              <p className="mt-2 text-center text-[9px] text-slate-600">Answers include source references. <span className="hidden sm:inline">Press <kbd className="rounded border border-white/[0.08] bg-white/[0.03] px-1 py-0.5 font-mono text-[8px] text-slate-500">Enter</kbd> to send</span></p>
            </form>
          </div>
        </Card>
      </div>

      {mode === "preview" && (
        <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-5 grid gap-3 rounded-2xl border border-white/[0.065] bg-white/[0.018] p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:px-5">
          <div><div className="flex items-center gap-2"><CircleStackIcon className="size-4 text-slate-500" /><p className="text-[11px] font-semibold text-slate-300">Connect the workspace</p></div><p className="mt-1 pl-6 text-[10px] leading-5 text-slate-500">{missing.length ? [...new Set(missing.map((item) => serviceNames[item] ?? item))].join(" · ") : "The database connection could not be reached."}</p></div>
          <Link href="/setup" className="ml-6 inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-300 transition hover:text-emerald-200">Setup guide <ChevronRightIcon className="size-3.5" /></Link>
        </motion.section>
      )}

      <footer className="flex flex-col items-center justify-between gap-2 border-t border-white/[0.055] py-5 text-[9px] text-slate-700 sm:flex-row">
        <p>Atlas workspace <span className="mx-1.5">·</span> RAG powered by Gemini</p>
        <div className="flex items-center gap-4"><Link href="/setup" className="transition hover:text-slate-400">Services</Link><span className="flex items-center gap-1.5"><ShieldCheckIcon className="size-3 text-emerald-300/50" /> Private workspace</span></div>
      </footer>
          </div>
          )}
        </div>
        {activeView === "home" && <aside id="workspace-feed" className={`${isFeedOpen ? "hidden xl:flex" : "hidden"} w-[282px] shrink-0 flex-col border-l border-[#eeebf2] bg-[#fcfbfe] px-5 py-6`} aria-label="Workspace feed">
          <div className="flex items-center justify-between"><div><h2 className="text-[14px] font-semibold text-[#302c38]">Feed</h2><p className="mt-1 text-[9px] text-[#96909e]">Your workspace at a glance</p></div><button onClick={() => { setLoadError(""); if (mode === "live") void refreshDocuments().catch((error) => setLoadError(error instanceof Error ? error.message : "Could not refresh the library.")); else setLoadError("Connect services to refresh your workspace activity."); }} className="flex h-7 items-center gap-1.5 rounded-full bg-[#f0edf7] px-2.5 text-[9px] font-medium text-[#7667a4] transition hover:bg-[#e6e0f2]"><ArrowPathIcon className="size-3" />Refresh</button></div>
          <div className="relative mt-6 overflow-hidden rounded-xl bg-gradient-to-br from-[#477c57] via-[#527c61] to-[#253d35] p-4 text-white shadow-[0_8px_20px_rgba(45,83,59,.12)]"><div className="pointer-events-none absolute -right-8 -top-10 size-36 rounded-full bg-[#c5df67]/35 blur-2xl" /><div className="pointer-events-none absolute bottom-[-34px] right-7 size-24 rounded-full bg-[#d7ed7b]/20 blur-xl" /><div className="relative"><span className="inline-flex rounded-full border border-white/20 bg-white/10 px-2 py-1 text-[8px] font-medium text-white/85"><SparklesIcon className="mr-1 size-3" />Atlas workspace</span><h3 className="mt-3 text-[15px] font-semibold leading-5">Your knowledge space is ready</h3><p className="mt-1.5 text-[9px] leading-4 text-white/75">Bring your files together and find the answers that matter.</p><button onClick={() => setActiveView("documents")} className="mt-3 rounded-lg bg-[#d5ee69] px-3 py-2 text-[9px] font-semibold text-[#293125] transition hover:bg-[#e1f68d]">Open workspace</button></div></div>
          <div className="mt-6 flex items-center justify-between"><h3 className="text-[10px] font-semibold text-[#37323e]">Recent documents</h3><button onClick={() => setActiveView("documents")} className="text-[9px] font-medium text-[#8573ba] hover:text-[#5e4c91]">View all</button></div>
          <div className="mt-3 space-y-2.5">{documents.slice(0, 3).map((document) => <button key={document.id} onClick={() => setActiveView("documents")} className="flex w-full items-center gap-2.5 rounded-lg border border-[#eeebf2] bg-white p-2.5 text-left transition hover:border-[#d9d1e7] hover:shadow-sm"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#f7edf0] text-[#c46f83]"><DocumentTextIcon className="size-4" /></span><span className="min-w-0 flex-1"><span className="block truncate text-[9px] font-medium text-[#45404d]">{document.name}</span><span className="mt-1 block text-[8px] text-[#a19ba9]">{formatRelativeDate(document.createdAt)}</span></span><ChevronRightIcon className="size-3.5 shrink-0 text-[#b6b0bc]" /></button>)}{documents.length === 0 && <p className="rounded-lg border border-dashed border-[#e5e1e9] px-3 py-4 text-center text-[9px] text-[#9d97a4]">Your new documents will show up here.</p>}</div>
          <div className="mt-6 rounded-xl border border-[#eeebf2] bg-white p-3.5"><div className="flex items-center gap-2"><span className={`size-2 rounded-full ${mode === "live" ? "bg-emerald-500" : mode === "auth" ? "bg-amber-400" : "bg-[#a197c6]"}`} /><p className="text-[9px] font-semibold text-[#48434f]">Workspace status</p></div><p className="mt-2 text-[9px] leading-4 text-[#938d9b]">{mode === "live" ? `${documentCount} indexed sources are ready for chat.` : "Connect your services to index files and start grounded conversations."}</p>{mode !== "live" && <Link href="/setup" className="mt-2 inline-flex items-center gap-1 text-[9px] font-semibold text-[#7866b6]">Complete setup<ArrowRightIcon className="size-3" /></Link>}</div>
          <div className="mt-5 flex items-center gap-2 text-[8px] text-[#aaa4b0]"><ShieldCheckIcon className="size-3.5 text-[#6da18e]" />Files are private to your workspace</div>
        </aside>}
      </div>
    </main>
  );
}
