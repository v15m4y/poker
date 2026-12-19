'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Users, Layers, ChevronDown } from 'lucide-react';

export default function LandingPage() {
  const [showHowToPlay, setShowHowToPlay] = useState(false);

  return (
    <div className="min-h-dvh text-ink flex flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-gold/50 bg-gradient-to-br from-emerald-500/20 to-gold/10 text-gold font-bold text-base shadow-emerald">
            ♠
          </div>
          <span className="text-sm font-semibold tracking-wider uppercase text-ink">
            Private Poker Club
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/blackjack"
            className="rounded-full border border-gold/40 bg-gold/15 px-3.5 py-1.5 text-xs font-semibold text-gold transition-all hover:bg-gold/25 hover:shadow-gold"
          >
            ♠ 21 Blackjack
          </Link>
          <span className="hidden sm:inline-block rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-400">
            Virtual Chips Only
          </span>
        </div>
      </header>

      <main className="mx-auto flex flex-1 w-full max-w-5xl flex-col items-center justify-center px-6 py-10 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1 text-xs font-medium text-emerald-400 shadow-emerald">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          No-Limit Texas Hold’em &amp; Blackjack · Private Tables
        </div>

        <h1 className="mt-6 max-w-2xl bg-gradient-to-b from-[#FFFFFF] via-[#F6F7F2] to-[#C8DFD4] bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl">
          A sharp, lively table for game night with friends.
        </h1>

        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
          Create a private 6-character room, share the invite link, and play authentic Texas
          Hold’em or House-vs-Friends Blackjack with virtual chips. No sign-ups, no real money.
        </p>

        <div className="mt-9 flex w-full max-w-sm flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
          <Link
            href="/create"
            className="btn-gold inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-sm font-bold transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            Create Poker Room
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/join"
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-surface/90 px-7 py-3.5 text-sm font-semibold text-ink backdrop-blur-sm transition-all hover:border-emerald-400/40 hover:bg-surface-elevated"
          >
            Join Poker Room
          </Link>
          <Link
            href="/blackjack"
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-gold/45 bg-gradient-to-b from-gold/20 to-gold/5 px-7 py-3.5 text-sm font-semibold text-gold transition-all hover:border-gold hover:from-gold/30 hover:shadow-gold"
          >
            Play Blackjack
          </Link>
        </div>

        {/* Minimal feature highlights */}
        <div className="mt-14 grid w-full max-w-3xl gap-4 text-left sm:grid-cols-3">
          <div className="rounded-2xl border border-emerald-500/20 bg-surface/85 p-5 backdrop-blur-sm transition-colors hover:border-gold/35">
            <ShieldCheck className="h-5 w-5 text-gold" />
            <h3 className="mt-3 text-sm font-semibold text-ink">Authoritative &amp; Private</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Cards are shuffled with a CSPRNG on the server. Even the host cannot see anyone else’s
              hole cards.
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-surface/85 p-5 backdrop-blur-sm transition-colors hover:border-gold/35">
            <Users className="h-5 w-5 text-emerald-400" />
            <h3 className="mt-3 text-sm font-semibold text-ink">Instant Phone Access</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              No sign-ups required. Share an invite link and play on any phone with seamless
              reconnection.
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-surface/85 p-5 backdrop-blur-sm transition-colors hover:border-gold/35">
            <Layers className="h-5 w-5 text-gold" />
            <h3 className="mt-3 text-sm font-semibold text-ink">Poker &amp; Blackjack</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Full Texas Hold’em cash games with side pots plus Blackjack where one friend plays as
              the House.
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
