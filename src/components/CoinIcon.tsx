import React, { useState, useEffect } from 'react';

interface CoinIconProps {
  symbol: string;
  className?: string;
  size?: number;
}

export const CoinIcon: React.FC<CoinIconProps> = ({ symbol, className = "w-6 h-6", size = 24 }) => {
  // Strip any pair suffix like /USDT or trailing USDT while keeping USDT itself
  const upper = symbol ? symbol.toUpperCase().trim() : 'USDT';
  const cleanSym = upper === 'USDT' ? 'USDT' : upper.replace(/\/USDT$/, '').replace(/USDT$/, '');
  const cleanLower = cleanSym.toLowerCase();

  // CDN sources list
  const cdnSources = [
    `https://assets.coincap.io/assets/icons/${cleanLower}@2x.png`,
    `https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/128/color/${cleanLower}.png`,
    `https://cdn.jsdelivr.net/gh/atomiclabs/cryptocurrency-icons@1a63530be6e174783f8b0f943a9683392f7c3216/128/color/${cleanLower}.png`,
    `https://cryptoicon-api.pages.dev/api/icon/${cleanLower}`
  ];

  const [sourceIndex, setSourceIndex] = useState<number>(0);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setSourceIndex(0);
    setHasError(false);
  }, [cleanLower]);

  const handleError = () => {
    if (sourceIndex < cdnSources.length - 1) {
      setSourceIndex((prev) => prev + 1);
    } else {
      setHasError(true);
    }
  };

  if (hasError || !cleanLower) {
    const bgClasses: Record<string, string> = {
      btc: 'bg-amber-500 text-black',
      sol: 'bg-[#00c076] text-white',
      usdt: 'bg-[#00c076] text-white',
      bnb: 'bg-amber-400 text-black',
      avax: 'bg-[#f6465d] text-white',
    };
    const bgClass = bgClasses[cleanLower] || 'bg-[#00c076]/15 text-[#00c076] border border-[#00c076]/30';
    return (
      <div 
        className={`${className} rounded-full flex items-center justify-center font-black text-[10px] uppercase shrink-0 select-none ${bgClass}`}
        style={{ width: size, height: size }}
      >
        {cleanSym.slice(0, 3)}
      </div>
    );
  }

  return (
    <img
      src={cdnSources[sourceIndex]}
      alt={cleanSym}
      className={`${className} rounded-full object-cover shrink-0 select-none`}
      style={{ width: size, height: size }}
      onError={handleError}
      referrerPolicy="no-referrer"
    />
  );
};

