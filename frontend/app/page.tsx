'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Users, Layers, ChevronDown } from 'lucide-react';

export default function LandingPage() {
  const [showHowToPlay, setShowHowToPlay] = useState(false);

  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold/40 bg-surface text-gold font-semibold text-sm">
            ♠
          </div>
          <span className="text-sm font-semibold tracking-wider uppercase text-ink">
            Private Poker Club
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/blackjack"
            className="rounded-full border border-gold/30 bg-gold/10 px-3.5 py-1.5 text-xs font-medium text-gold transition-colors hover:bg-gold/20"
          >
            Blackjack
          </Link>
          <span className="hidden sm:inline-block rounded-full border border-white/10 bg-surface px-3 py-1 text-[11px] text-muted">
            Virtual Chips Only
          </span>
        </div>
      </header>

      <main className="mx-auto flex flex-1 w-full max-w-5xl flex-col items-center justify-center px-6 py-12 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-gold/25 bg-gold/10 px-3.5 py-1 text-xs font-medium text-gold">
          No-Limit Texas Hold’em · Private Tables
        </div>

        <h1 className="mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          A quiet, fair table for poker night with friends.
        </h1>

        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
          Create a private 6-character room, share the invite link, and play authentic Texas
          Hold’em with virtual chips. No accounts, no real money, and cryptographically fair server
          dealing.
        </p>

        <div className="mt-9 flex w-full max-w-sm flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
          <Link
            href="/create"
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gold px-7 py-3.5 text-sm font-semibold text-bg transition-colors hover:bg-gold/90"
          >
            Create Poker Room
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/join"
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-surface px-7 py-3.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-elevated"
          >
            Join Poker Room
          </Link>
          <Link
            href="/blackjack"
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-gold/40 bg-gold/10 px-7 py-3.5 text-sm font-semibold text-gold transition-colors hover:bg-gold/20"
          >
            Play Blackjack
          </Link>
        </div>

        {/* Minimal feature highlights */}
        <div className="mt-16 grid w-full max-w-3xl gap-4 text-left sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <ShieldCheck className="h-5 w-5 text-gold" />
            <h3 className="mt-3 text-sm font-semibold text-ink">Authoritative & Private</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Cards are shuffled with a CSPRNG on the server. Even the host cannot see anyone else’s
              hole cards.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <Users className="h-5 w-5 text-gold" />
            <h3 className="mt-3 text-sm font-semibold text-ink">Instant Guest Access</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              No sign-ups required. Secure session tokens protect your seat and let you reconnect
              after refreshing.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <Layers className="h-5 w-5 text-gold" />
            <h3 className="mt-3 text-sm font-semibold text-ink">Complete Cash Game</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Full side-pot engine, split pots, odd-chip rules, rebuys between hands, and an
              auditable chip ledger.
            </p>
          </div>
        </div>

        {/* How to Play Accordion */}
        <div className="mt-10 w-full max-w-3xl text-left">
          <button
            type="button"
            onClick={() => setShowHowToPlay((v) => !v)}
            className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-surface px-5 py-4 text-sm font-medium text-ink transition-colors hover:bg-surface-elevated"
          >
            <span>How to Play</span>
            <ChevronDown
              className={`h-4 w-4 text-muted transition-transform ${showHowToPlay ? 'rotate-180' : ''}`}
            />
          </button>
          {showHowToPlay && (
            <div className="mt-2 grid gap-4 rounded-2xl border border-white/10 bg-surface/80 p-5 text-xs leading-relaxed text-muted sm:grid-cols-2">
              <div>
                <h4 className="font-semibold text-ink">Starting a Game</h4>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                  <li>Host creates a private room and configures blinds, buy-in, and timer.</li>
                  <li>Share the 6-character code or invite link with friends (2–9 players).</li>
                  <li>Everyone chooses an open seat to receive virtual chips.</li>
                  <li>The host starts the game once at least 2 players are seated.</li>
                </ol>
              </div>
              <div>
                <h4 className="font-semibold text-ink">Texas Hold’em Hand Flow</h4>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                  <li>Two private hole cards are dealt; blinds are posted automatically.</li>
                  <li>Betting rounds proceed across Preflop, Flop (3), Turn (1), and River (1).</li>
                  <li>Best 5-card hand from 7 available cards wins the main and side pots.</li>
                  <li>Players who hit zero chips may rebuy between hands if enabled.</li>
                </ol>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="border-t border-white/5 py-6 text-center text-[11px] text-muted/70">
        Private Poker Club is strictly a virtual-chip cash game for entertainment. No real money or
        prizes are involved.
      </footer>
    </div>
  );
}
