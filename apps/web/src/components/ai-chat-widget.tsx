'use client';

import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import Link from 'next/link';
import { Sparkles, X, Send, Loader2, Maximize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ChatMessage } from '@/types';
import { sendChatMessage } from '@/lib/ai-actions';

const WELCOME_MESSAGE: ChatMessage = {
  role: 'assistant',
  content: "Hi! I'm Ask Tempo. Ask me anything about your books, or what to do next. I'll link you to the right screen.",
};

const STARTERS = ['What should I do next?', 'How do I send an invoice?', 'How do I connect my bank?'];

/** In-app links (/invoices...) open in place and close the panel; anything else opens a new tab. */
function MarkdownMessage({ content, onNavigate }: { content: string; onNavigate?: () => void }) {
  return (
    <ReactMarkdown
      components={{
        a: ({ href, children }) => href && href.startsWith('/') && !href.startsWith('//')
          ? <Link href={href} onClick={onNavigate} className="font-medium text-accent-teal underline underline-offset-2">{children}</Link>
          : <a href={href} target="_blank" rel="noreferrer noopener" className="font-medium underline underline-offset-2">{children}</a>,
        p:          ({ children }) => <p className="mb-1 last:mb-0">{children}</p>,
        strong:     ({ children }) => <strong className="font-semibold">{children}</strong>,
        em:         ({ children }) => <em className="italic">{children}</em>,
        h1:         ({ children }) => <p className="font-semibold mb-1">{children}</p>,
        h2:         ({ children }) => <p className="font-semibold mb-1">{children}</p>,
        h3:         ({ children }) => <p className="font-medium mb-0.5">{children}</p>,
        ul:         ({ children }) => <ul className="mb-1 space-y-0.5">{children}</ul>,
        ol:         ({ children }) => <ol className="mb-1 space-y-0.5">{children}</ol>,
        li:         ({ children }) => <li className="flex gap-1.5"><span className="flex-shrink-0 mt-0.5">•</span><span>{children}</span></li>,
        hr:         () => <div className="my-2 border-t border-current opacity-20" />,
        code:       ({ children }) => <code className="bg-black/10 rounded px-1 text-xs font-mono">{children}</code>,
        blockquote: ({ children }) => <blockquote className="border-l-2 border-current opacity-70 pl-2 my-1">{children}</blockquote>,
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

/**
 * Phase 40.5c — the AI assistant panel. Opened from the header button or
 * Ctrl K / Cmd K (see AppShell); Esc closes it.
 */
export function AiChatWidget({ open, onOpenChange, question, onQuestionSent }: {
  open: boolean; onOpenChange: (open: boolean) => void; question?: string | null; onQuestionSent?: () => void;
}) {
  const setOpen = onOpenChange;
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, loading]);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 100); }, [open]);

  // Phase 40.10: opened from an "Ask Tempo" button with a question: ask it.
  useEffect(() => {
    if (open && question && !loading) {
      onQuestionSent?.();
      void sendMessage(question);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, question]);

  async function sendMessage(preset?: string) {
    const text = (preset ?? input).trim();
    if (!text || loading) return;
    const userMsg: ChatMessage = { role: 'user', content: text };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages); setInput(''); setLoading(true); setError(null);
    try {
      const result = await sendChatMessage(updatedMessages);
      if (!result.success) throw new Error(result.error ?? 'Something went wrong.');
      setMessages((prev) => [...prev, { role: 'assistant', content: result.reply! }]);
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  }

  return (
    <>
      {open && (
        <div role="dialog" aria-label="Ask Tempo" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
          className={cn(
          'fixed bottom-20 right-4 md:bottom-6 sm:right-6 z-50',
          'w-[calc(100vw-2rem)] sm:w-[380px]',
          'h-[min(480px,calc(100dvh-7rem))] sm:h-[min(520px,calc(100dvh-7rem))]',
          'rounded-xl border flex flex-col overflow-hidden bg-card border-border',
        )}>
          <div className="flex items-center justify-between px-4 py-3 bg-primary text-primary-foreground flex-shrink-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              <span className="text-sm font-semibold">Ask Tempo</span>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => { setMessages([WELCOME_MESSAGE]); setError(null); }}
                className="text-xs text-primary-foreground/70 hover:text-primary-foreground transition-colors">
                Clear
              </button>
              <Link href="/ai" onClick={() => setOpen(false)} aria-label="Open full page"
                className="text-primary-foreground/70 hover:text-primary-foreground transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center">
                <Maximize2 className="w-4 h-4" />
              </Link>
              <button onClick={() => setOpen(false)} aria-label="Close Ask Tempo"
                className="text-primary-foreground/70 hover:text-primary-foreground transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
            {messages.map((msg, i) => (
              <div key={i} className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div className={cn(
                  'max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed',
                  msg.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-br-sm'
                    : 'rounded-bl-sm bg-muted text-foreground',
                )}>
                  {msg.role === 'assistant' ? <MarkdownMessage content={msg.content} onNavigate={() => setOpen(false)} /> : msg.content}
                </div>
              </div>
            ))}
            {messages.length === 1 && !loading && (
              <div className="flex flex-wrap gap-2">
                {STARTERS.map((q) => (
                  <button key={q} type="button" onClick={() => void sendMessage(q)}
                    className="min-h-9 rounded-full border border-border px-3 text-left text-xs text-foreground transition-colors hover:border-accent-teal hover:bg-accent-teal-muted">
                    {q}
                  </button>
                ))}
              </div>
            )}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-xl rounded-bl-sm px-3 py-2 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 text-muted-foreground animate-spin" />
                  <span className="text-xs text-muted-foreground">Thinking…</span>
                </div>
              </div>
            )}
            {error && <div className="text-xs text-destructive bg-destructive/10 rounded-lg px-3 py-2">{error}</div>}
            <div ref={bottomRef} />
          </div>

          <div className="px-3 py-3 border-t border-border flex-shrink-0">
            <div className="flex items-center gap-2 bg-background rounded-lg px-3 py-2 border border-border focus-within:border-accent-teal transition-colors">
              <input ref={inputRef} type="text" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown}
                placeholder="Ask about your books or what to do next…"
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
                disabled={loading} />
              <button onClick={() => void sendMessage()} disabled={!input.trim() || loading}
                className="text-accent-teal hover:text-accent-teal/80 disabled:text-muted-foreground transition-colors flex-shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2">
                <Send className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground text-center mt-1.5">AI suggestions are for guidance only — always verify</p>
          </div>
        </div>
      )}
    </>
  );
}
