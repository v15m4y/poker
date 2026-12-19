'use client';

import { motion } from 'framer-motion';
import { SUIT_SYMBOLS, type Card } from '@poker/shared';

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  delay?: number;
}

const SIZE_CLASSES = {
  sm: 'w-9 h-[52px] text-xs rounded-md',
  md: 'w-12 h-[68px] text-sm rounded-lg',
  lg: 'w-[58px] h-[82px] text-base rounded-lg sm:w-[68px] sm:h-[96px]',
};

export function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  highlighted = false,
  delay = 0,
}: PlayingCardProps) {
  const showBack = faceDown || !card;
  const isRed = card && (card.suit === 'h' || card.suit === 'd');
  const displayRank = card?.rank === 'T' ? '10' : card?.rank;
  const symbol = card ? SUIT_SYMBOLS[card.suit] : '';

  return (
    <motion.div
      initial={{ opacity: 0, y: -12, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.25, delay, ease: [0.22, 1, 0.36, 1] }}
      className={[
        SIZE_CLASSES[size],
        'relative select-none shrink-0 font-semibold transition-shadow',
        showBack
          ? 'bg-[#0E241B] border border-gold/45 shadow-lg overflow-hidden'
          : 'bg-card border shadow-[0_6px_18px_rgba(0,0,0,0.4)]',
        !showBack && (highlighted ? 'border-gold ring-2 ring-gold/70 shadow-gold' : 'border-black/15'),
      ].join(' ')}
    >
      {showBack ? (
        <div className="card-back-pattern absolute inset-1 rounded-[4px] border border-gold/35 flex items-center justify-center">
          <span className="text-[10px] text-gold/60">♠</span>
        </div>
      ) : (
        <div
          className={`flex h-full w-full flex-col justify-between p-1 leading-none ${
            isRed ? 'text-[#C81E32]' : 'text-[#111816]'
          }`}
        >
          <div className="flex flex-col items-start">
            <span className={size === 'sm' ? 'text-[10px]' : 'text-xs font-bold'}>{displayRank}</span>
            <span className={size === 'sm' ? 'text-[9px]' : 'text-[11px]'}>{symbol}</span>
          </div>
          <div className="flex items-center justify-center self-center -mt-1">
            <span className={size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-2xl' : 'text-lg'}>
              {symbol}
            </span>
          </div>
          <div className="flex flex-col items-end rotate-180">
            <span className={size === 'sm' ? 'text-[9px]' : 'text-[10px] font-bold'}>{displayRank}</span>
          </div>
        </div>
      )}
    </motion.div>
  );
}
