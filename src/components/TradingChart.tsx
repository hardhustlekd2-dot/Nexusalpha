import React, { useRef, useEffect, useState, useMemo } from 'react';
import { Candle, ChartTimeframe, Position } from '../types';
import { formatNumber, calculateEMA, calculateMACD, calculateRSI, calculateBollingerBands, calculateVolumeOscillator } from '../utils/calc';
import { 
  Maximize2,
  Minimize2,
  Settings,
  ChevronDown,
  Plus,
  Minus,
  Layers,
  LineChart,
  CandlestickChart,
  Move,
  TrendingUp,
  Type,
  Ruler,
  Trash2,
  Activity,
  Sliders,
  Sparkles,
  Star,
  Clock,
  X,
  Loader2,
  Square,
  Undo2,
  RotateCw
} from 'lucide-react';
import { soundFx } from '../utils/audio';

interface TradingChartProps {
  candles: Candle[];
  symbol: string;
  precision: number;
  timeframe: ChartTimeframe;
  onChangeTimeframe: (tf: ChartTimeframe) => void;
  currentPrice: number;
  mode?: 'spot' | 'futures';
  positions?: Position[];
  isLoading?: boolean;
  onOpenPairModal?: () => void;
  onOpenAiAnalyst?: () => void;
  savedDrawings?: Drawing[];
  onChangeDrawings?: (symbol: string, drawings: Drawing[]) => void;
  initialFavTimeframes?: ChartTimeframe[];
  onChangeFavTimeframes?: (timeframes: ChartTimeframe[]) => void;
}

interface DrawingPoint {
  x: number;
  y: number;
  price: number;
  timeIndex: number;
  timestamp?: number;
}

interface Drawing {
  id: string;
  type: 'line' | 'hline' | 'fibo' | 'box' | 'text' | 'ruler';
  points: DrawingPoint[];
  text?: string;
}

const ALL_TIMEFRAMES: ChartTimeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '3d', '1w', '1M'];

export const TradingChart: React.FC<TradingChartProps> = ({
  candles,
  symbol,
  precision,
  timeframe,
  onChangeTimeframe,
  currentPrice,
  mode = 'futures',
  positions = [],
  isLoading = false,
  onOpenPairModal,
  onOpenAiAnalyst,
  savedDrawings,
  onChangeDrawings,
  initialFavTimeframes,
  onChangeFavTimeframes,
}) => {
  const isFuturesMode = mode !== 'spot';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);

  // Technical Analysis Controls & State
  const [visibleCount, setVisibleCount] = useState<number>(75);
  const [scrollOffset, setScrollOffset] = useState<number>(0);
  const [verticalPanOffset, setVerticalPanOffset] = useState<number>(0);
  const [priceScaleRatio, setPriceScaleRatio] = useState<number>(1.0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [showEMA, setShowEMA] = useState<boolean>(false);
  const [showBoll, setShowBoll] = useState<boolean>(false);
  const [chartType, setChartType] = useState<'candle' | 'line'>('candle');
  const [activeSubchart, setActiveSubchart] = useState<'MACD' | 'RSI' | 'VOL'>('MACD');
  const [activeTool, setActiveTool] = useState<'crosshair' | 'line' | 'hline' | 'fibo' | 'box' | 'text' | 'ruler'>('crosshair');

  // Chart Display Settings State
  const [showPositions, setShowPositions] = useState<boolean>(true);
  const [showLiquidation, setShowLiquidation] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showHighLow, setShowHighLow] = useState<boolean>(true);
  const [showLivePrice, setShowLivePrice] = useState<boolean>(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const settingsDropdownRef = useRef<HTMLDivElement>(null);

  // Fullscreen Horizontal Mode State
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);

  const toggleFullScreen = () => {
    soundFx.playClick();
    if (!containerRef.current) return;

    const orientation = window.screen && window.screen.orientation ? (window.screen.orientation as any) : null;

    if (!document.fullscreenElement) {
      if (containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen().then(() => {
          setIsFullScreen(true);
          if (orientation && orientation.lock) {
            orientation.lock('landscape').catch(() => {});
          }
        }).catch(() => {
          setIsFullScreen(!isFullScreen);
        });
      } else {
        setIsFullScreen(!isFullScreen);
        if (orientation && orientation.lock) {
          orientation.lock('landscape').catch(() => {});
        }
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().then(() => {
          setIsFullScreen(false);
          if (orientation && orientation.unlock) {
            orientation.unlock();
          }
        }).catch(() => {
          setIsFullScreen(false);
        });
      } else {
        setIsFullScreen(false);
        if (orientation && orientation.unlock) {
          orientation.unlock();
        }
      }
    }
  };

  const [isRotated, setIsRotated] = useState<boolean>(false);

  const handleRotateScreen = () => {
    soundFx.playClick();
    const orientation = window.screen && window.screen.orientation ? (window.screen.orientation as any) : null;
    if (orientation && orientation.lock) {
      const nextType = orientation.type && orientation.type.includes('portrait') ? 'landscape' : 'portrait';
      orientation.lock(nextType).catch(() => {
        setIsRotated(!isRotated);
      });
    } else {
      setIsRotated(!isRotated);
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (settingsDropdownRef.current && !settingsDropdownRef.current.contains(event.target as Node)) {
        setIsSettingsOpen(false);
      }
    };
    if (isSettingsOpen) {
      document.addEventListener('mousedown', handleClickOutside, true);
      document.addEventListener('touchstart', handleClickOutside, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
    };
  }, [isSettingsOpen]);

  // Drawing Tools State (hydrated from MongoDB user_preferences — zero localStorage)
  const [drawings, setDrawings] = useState<Drawing[]>(() =>
    Array.isArray(savedDrawings) ? savedDrawings : []
  );

  const [drawingStart, setDrawingStart] = useState<DrawingPoint | null>(null);
  const [pendingTextNote, setPendingTextNote] = useState<{ point: DrawingPoint; value: string } | null>(null);
  const skipNextDrawingsSyncRef = useRef<boolean>(true);
  const onChangeDrawingsRef = useRef(onChangeDrawings);
  onChangeDrawingsRef.current = onChangeDrawings;

  // Hydrate drawings from MongoDB when symbol or savedDrawings updates
  useEffect(() => {
    skipNextDrawingsSyncRef.current = true;
    setDrawings(Array.isArray(savedDrawings) ? savedDrawings : []);
  }, [symbol, savedDrawings]);

  // Persist user drawing edits to MongoDB via parent handler
  useEffect(() => {
    if (skipNextDrawingsSyncRef.current) {
      skipNextDrawingsSyncRef.current = false;
      return;
    }
    onChangeDrawingsRef.current?.(symbol, drawings);
  }, [drawings, symbol]);

  // Reset zoom/pan when active symbol changes
  useEffect(() => {
    setScrollOffset(0);
    setVerticalPanOffset(0);
    setPriceScaleRatio(1.0);
    setHoverData(null);
    setDrawingStart(null);
  }, [symbol]);

  // Synchronized tool state refs for reliable native event handlers
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;

  const drawingStartRef = useRef(drawingStart);
  drawingStartRef.current = drawingStart;

  const isDrawingDragRef = useRef<boolean>(false);
  const drawingStartPosRef = useRef<{ x: number; y: number } | null>(null);

  // Function refs to allow native touch listeners to access latest pointer handlers
  const handlePointerDownRef = useRef<(clientX: number, clientY: number) => void>(() => {});
  const handlePointerMoveRef = useRef<(clientX: number, clientY: number) => void>(() => {});
  const handlePointerUpRef = useRef<(clientX?: number, clientY?: number) => void>(() => {});

  // Cancel drawing in progress on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawingStart(null);
        setPendingTextNote(null);
        isDrawingDragRef.current = false;
        drawingStartPosRef.current = null;
        setActiveTool('crosshair');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [containerDimensions, setContainerDimensions] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [hoverData, setHoverData] = useState<{ x: number; y: number; candle: Candle | null; price: number | null } | null>(null);

  // Momentum Drag & Slide Refs
  const dragHistoryRef = useRef<{ x: number; time: number }[]>([]);
  const animationFrameRef = useRef<number | null>(null);

  // Clean up animation frame on unmount
  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  // Timeframe Favorites State (hydrated from MongoDB user_preferences — zero localStorage)
  const [favTimeframes, setFavTimeframes] = useState<ChartTimeframe[]>(() => {
    if (Array.isArray(initialFavTimeframes) && initialFavTimeframes.length > 0) {
      const valid = ALL_TIMEFRAMES.filter((t) => initialFavTimeframes.includes(t));
      if (valid.length > 0) return valid;
    }
    return ['15m', '1h', '4h', '1d'];
  });

  const skipNextFavSyncRef = useRef<boolean>(true);
  const onChangeFavTimeframesRef = useRef(onChangeFavTimeframes);
  onChangeFavTimeframesRef.current = onChangeFavTimeframes;

  useEffect(() => {
    if (Array.isArray(initialFavTimeframes) && initialFavTimeframes.length > 0) {
      const valid = ALL_TIMEFRAMES.filter((t) => initialFavTimeframes.includes(t));
      if (valid.length > 0) {
        skipNextFavSyncRef.current = true;
        setFavTimeframes(valid);
      }
    }
  }, [initialFavTimeframes]);

  useEffect(() => {
    if (skipNextFavSyncRef.current) {
      skipNextFavSyncRef.current = false;
      return;
    }
    onChangeFavTimeframesRef.current?.(favTimeframes);
  }, [favTimeframes]);

  const [isTfDropdownOpen, setIsTfDropdownOpen] = useState(false);
  const tfDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (tfDropdownRef.current && !tfDropdownRef.current.contains(event.target as Node)) {
        setIsTfDropdownOpen(false);
      }
    };
    if (isTfDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside, true);
      document.addEventListener('touchstart', handleClickOutside, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
    };
  }, [isTfDropdownOpen]);

  const activeTimeframeTabs = useMemo(() => {
    const list = ALL_TIMEFRAMES.filter(tf => favTimeframes.includes(tf));
    if (!list.includes(timeframe)) {
      list.push(timeframe);
    }
    return list;
  }, [favTimeframes, timeframe]);

  const lastRsi = useMemo(() => {
    const rsiArray = calculateRSI(candles, 14);
    const val = rsiArray[rsiArray.length - 1];
    return val !== null && val !== undefined ? val.toFixed(1) : '50.0';
  }, [candles]);

  // Synchronized state refs for native non-passive touch event handlers
  const candlesRef = useRef(candles);
  candlesRef.current = candles;

  const visibleCountRef = useRef(visibleCount);
  visibleCountRef.current = visibleCount;

  const scrollOffsetRef = useRef(scrollOffset);
  scrollOffsetRef.current = scrollOffset;

  const verticalPanOffsetRef = useRef(verticalPanOffset);
  verticalPanOffsetRef.current = verticalPanOffset;

  const priceScaleRatioRef = useRef(priceScaleRatio);
  priceScaleRatioRef.current = priceScaleRatio;

  const dragStateRef = useRef<{
    active: boolean;
    mode: 'pan' | 'scalePrice' | 'scaleTime';
    startX: number;
    startY: number;
    scrollOffset: number;
    verticalPanOffset: number;
    priceScaleRatio: number;
    visibleCount: number;
  } | null>(null);

  const pinchStateRef = useRef<{
    startDist: number;
    startDistX: number;
    startDistY: number;
    visibleCount: number;
    priceScaleRatio: number;
    scrollOffset: number;
    centerX: number;
    centerY: number;
    midX: number;
  } | null>(null);

  // Reset chart zoom and pan when symbol changes (preserves user drawings)
  useEffect(() => {
    setScrollOffset(0);
    setVerticalPanOffset(0);
    setPriceScaleRatio(1.0);
    setVisibleCount(75);
    setHoverData(null);
    setDrawingStart(null);
    setPendingTextNote(null);
    dragStateRef.current = null;
    pinchStateRef.current = null;
  }, [symbol]);

  // Attach native non-passive touch listeners directly to canvas for robust mobile pinch zoom & multi-axis scale dragging
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleNativeTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        dragStateRef.current = null;
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const distX = Math.abs(t1.clientX - t2.clientX);
        const distY = Math.abs(t1.clientY - t2.clientY);
        const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

        if (dist > 2) {
          const rect = canvas.getBoundingClientRect();
          const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
          const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
          pinchStateRef.current = {
            startDist: dist,
            startDistX: Math.max(10, distX),
            startDistY: Math.max(10, distY),
            visibleCount: visibleCountRef.current,
            priceScaleRatio: priceScaleRatioRef.current,
            scrollOffset: scrollOffsetRef.current,
            centerX: midX,
            centerY: midY,
            midX: (t1.clientX + t2.clientX) / 2,
          };
        }
      } else if (e.touches.length === 1) {
        pinchStateRef.current = null;
        const t = e.touches[0];

        // Route to drawing handler if drawing tool is active
        if (activeToolRef.current !== 'crosshair') {
          if (e.cancelable) e.preventDefault();
          handlePointerDownRef.current(t.clientX, t.clientY);
          return;
        }

        const rect = canvas.getBoundingClientRect();
        const x = t.clientX - rect.left;
        const y = t.clientY - rect.top;

        const paddingRight = 70;
        const paddingBottom = 25;
        const chartWidth = rect.width - paddingRight;
        const availableHeight = rect.height - paddingBottom;

        let mode: 'pan' | 'scalePrice' | 'scaleTime' = 'pan';
        if (x > chartWidth && y <= availableHeight) {
          mode = 'scalePrice';
        } else if (y > availableHeight) {
          mode = 'scaleTime';
        } else {
          mode = 'pan';
        }

        if (e.cancelable) e.preventDefault();
        dragStateRef.current = {
          active: true,
          mode,
          startX: x,
          startY: y,
          scrollOffset: scrollOffsetRef.current,
          verticalPanOffset: verticalPanOffsetRef.current,
          priceScaleRatio: priceScaleRatioRef.current,
          visibleCount: visibleCountRef.current,
        };
        setIsDragging(true);

        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
          animationFrameRef.current = null;
        }
        dragHistoryRef.current = [{ x, time: Date.now() }];
      }
    };

    const handleNativeTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStateRef.current) {
        if (e.cancelable) e.preventDefault();
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
        const distY = Math.abs(t1.clientY - t2.clientY);
        const midX = (t1.clientX + t2.clientX) / 2;

        if (dist > 3 && pinchStateRef.current.startDist > 0) {
          // Horizontal candle zoom
          const ratio = dist / pinchStateRef.current.startDist;
          const targetCount = Math.round(pinchStateRef.current.visibleCount / ratio);
          const totalCandles = candlesRef.current.length || 250;
          const constrainedCount = Math.max(10, Math.min(totalCandles, targetCount));

          const rect = canvas.getBoundingClientRect();
          const chartWidth = rect.width - 70;

          const k = Math.min(1, Math.max(0, pinchStateRef.current.centerX / chartWidth));
          const zoomShift = (1 - k) * (pinchStateRef.current.visibleCount - constrainedCount);

          const dx = midX - pinchStateRef.current.midX;
          const candleWidth = chartWidth / (constrainedCount + 6);
          const panShift = dx / candleWidth;

          const targetScrollOffset = pinchStateRef.current.scrollOffset + zoomShift + panShift;
          const maxScrollOffset = Math.max(0, totalCandles - constrainedCount);

          setVisibleCount(constrainedCount);
          setScrollOffset(Math.min(maxScrollOffset, Math.max(-25, targetScrollOffset)));

          // Vertical price zoom if 2-finger pinch has significant vertical gesture
          if (pinchStateRef.current.startDistY > 15 && distY > 10) {
            const ratioY = distY / pinchStateRef.current.startDistY;
            const targetPriceRatio = Math.max(0.15, Math.min(8.0, pinchStateRef.current.priceScaleRatio * ratioY));
            setPriceScaleRatio(targetPriceRatio);
          }
        }
      } else if (e.touches.length === 1) {
        const t = e.touches[0];

        // Route to drawing handler if drawing tool is active
        if (activeToolRef.current !== 'crosshair') {
          if (e.cancelable) e.preventDefault();
          handlePointerMoveRef.current(t.clientX, t.clientY);
          return;
        }

        if (dragStateRef.current?.active) {
          if (e.cancelable) e.preventDefault();
          const rect = canvas.getBoundingClientRect();
          const x = t.clientX - rect.left;
          const y = t.clientY - rect.top;

          const chartWidth = rect.width - 70;
          const dx = x - dragStateRef.current.startX;
          const dy = y - dragStateRef.current.startY;

          if (dragStateRef.current.mode === 'pan') {
            const candleWidth = chartWidth / (visibleCountRef.current + 6);
            const indexShift = dx / candleWidth;

            const targetScrollOffset = dragStateRef.current.scrollOffset + indexShift;
            const maxScrollOffset = Math.max(0, candlesRef.current.length - visibleCountRef.current);

            setScrollOffset(Math.min(maxScrollOffset, Math.max(-25, targetScrollOffset)));
            setVerticalPanOffset(dragStateRef.current.verticalPanOffset + dy);

            dragHistoryRef.current.push({ x, time: Date.now() });
            if (dragHistoryRef.current.length > 5) {
              dragHistoryRef.current.shift();
            }
          } else if (dragStateRef.current.mode === 'scalePrice') {
            const factor = Math.exp(-dy * 0.01);
            const targetPriceRatio = Math.max(0.15, Math.min(8.0, dragStateRef.current.priceScaleRatio * factor));
            setPriceScaleRatio(targetPriceRatio);
          } else if (dragStateRef.current.mode === 'scaleTime') {
            const targetCount = Math.max(
              10,
              Math.min(candlesRef.current.length || 250, Math.round(dragStateRef.current.visibleCount - dx * 0.3))
            );
            setVisibleCount(targetCount);
          }
        }
      }
    };

    const handleNativeTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStateRef.current = null;
      }
      if (e.touches.length === 0) {
        if (activeToolRef.current !== 'crosshair') {
          if (e.cancelable) e.preventDefault();
          const t = e.changedTouches && e.changedTouches[0];
          handlePointerUpRef.current(t ? t.clientX : undefined, t ? t.clientY : undefined);
          return;
        }
        if (dragStateRef.current?.active) {
          handleDragEnd();
        }
        dragStateRef.current = null;
      }
    };

    canvas.addEventListener('touchstart', handleNativeTouchStart, { passive: false });
    canvas.addEventListener('touchmove', handleNativeTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleNativeTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', handleNativeTouchEnd, { passive: false });

    return () => {
      canvas.removeEventListener('touchstart', handleNativeTouchStart);
      canvas.removeEventListener('touchmove', handleNativeTouchMove);
      canvas.removeEventListener('touchend', handleNativeTouchEnd);
      canvas.removeEventListener('touchcancel', handleNativeTouchEnd);
    };
  }, []);

  // ResizeObserver for responsive, jitter-free canvas dimensions
  useEffect(() => {
    const container = canvasBoxRef.current;
    if (!container) return;

    const updateDimensions = (rawW: number, rawH: number) => {
      const nextW = Math.floor(rawW);
      const nextH = Math.floor(rawH);
      if (nextW <= 0 || nextH <= 0) return;
      setContainerDimensions((prev) =>
        prev.width === nextW && prev.height === nextH
          ? prev
          : { width: nextW, height: nextH }
      );
    };

    updateDimensions(container.clientWidth, container.clientHeight);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect) {
          updateDimensions(entry.contentRect.width, entry.contentRect.height);
        }
      }
    });

    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, []);

  // Main Canvas Technical Analysis Rendering Logic
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvasBoxRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = container.clientWidth || containerDimensions.width || 360;
    const height = container.clientHeight || containerDimensions.height || 440;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isLight = document.documentElement.classList.contains('light') || document.body.classList.contains('light-theme');

    // 1. Solid Terminal Background
    ctx.fillStyle = isLight ? '#ffffff' : '#181a20';
    ctx.fillRect(0, 0, width, height);

    if (candles.length === 0) {
      const paddingRight = 70;
      const paddingBottom = 25;
      const chartWidth = Math.max(0, width - paddingRight);
      const availableHeight = Math.max(0, height - paddingBottom - 10);

      // Keep Right Price Axis & Bottom Time Axis visible while candles load
      ctx.fillStyle = isLight ? '#ffffff' : '#0b0e11';
      ctx.fillRect(chartWidth, 0, paddingRight, availableHeight);
      ctx.fillRect(0, availableHeight, width, paddingBottom + 10);

      ctx.strokeStyle = isLight ? 'rgba(20, 28, 24, 0.09)' : 'rgba(234, 236, 239, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(chartWidth, 0);
      ctx.lineTo(chartWidth, availableHeight);
      ctx.lineTo(0, availableHeight);
      ctx.stroke();

      if (currentPrice > 0 && availableHeight > 30) {
        const midY = availableHeight * 0.325;
        ctx.fillStyle = isLight ? '#008f52' : '#00c076';
        ctx.fillRect(chartWidth + 2, midY - 10, paddingRight - 4, 20);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(currentPrice.toFixed(precision), chartWidth + 2 + (paddingRight - 4) / 2, midY + 4);
      }
      return;
    }

    // Layout configuration
    const paddingRight = 70; // Price scale
    const paddingBottom = 25; // Time axis
    const chartWidth = width - paddingRight;

    // Proportionate heights depending on activeSubchart
    const availableHeight = height - paddingBottom - 10;
    const mainChartHeight = availableHeight * 0.65;
    const volumeHeight = availableHeight * 0.13;

    const volumeTop = mainChartHeight + 5;
    const subchartTop = volumeTop + volumeHeight + 5;
    const subchartHeight = Math.max(0, availableHeight - subchartTop);

    // Sliced Visible Candles based on scrollOffset
    const floorScroll = Math.floor(scrollOffset);
    const fracScroll = scrollOffset - floorScroll;

    const endIdx = Math.max(1, candles.length - floorScroll);
    const startIdx = Math.max(0, endIdx - visibleCount);
    const visibleCandles = candles.slice(startIdx, endIdx);
    const count = visibleCandles.length;
    const rightMarginCandles = 6;
    const candleWidth = chartWidth / (visibleCount + rightMarginCandles);
    const barWidth = Math.max(1.5, candleWidth * 0.68);

    // Min & Max Prices for Main Chart
    let rawMinPrice = Math.min(...visibleCandles.map((c) => c.low));
    let rawMaxPrice = Math.max(...visibleCandles.map((c) => c.high));

    // Calculate High & Low indices
    let maxIdx = 0;
    let minIdx = 0;
    visibleCandles.forEach((c, idx) => {
      if (c.high > visibleCandles[maxIdx].high) maxIdx = idx;
      if (c.low < visibleCandles[minIdx].low) minIdx = idx;
    });

    const priceRange = rawMaxPrice - rawMinPrice || 1;
    rawMinPrice -= priceRange * 0.04;
    rawMaxPrice += priceRange * 0.04;

    const midPrice = (rawMaxPrice + rawMinPrice) / 2;
    const scaledHalfRange = ((rawMaxPrice - rawMinPrice) / 2) / priceScaleRatio;
    const minPrice = midPrice - scaledHalfRange;
    const maxPrice = midPrice + scaledHalfRange;

    const getY = (price: number) => {
      return mainChartHeight - ((price - minPrice) / (maxPrice - minPrice)) * (mainChartHeight - 20) - 10 + verticalPanOffset;
    };

    const getX = (timeIndex: number, originalX: number, timestamp?: number) => {
      // 1. Map by timestamp if available (handles timeframe switches and panning seamlessly)
      if (timestamp !== undefined && candles.length > 0) {
        const idx = candles.findIndex((c) => c.time === timestamp);
        if (idx !== -1) {
          return (idx - startIdx + fracScroll) * candleWidth + candleWidth / 2;
        }
        // If exact timestamp not in current candles array, interpolate position
        const firstTime = candles[0].time;
        const lastTime = candles[candles.length - 1].time;
        const timeSpan = lastTime - firstTime;
        if (timeSpan > 0 && candles.length > 1) {
          const avgInterval = timeSpan / (candles.length - 1);
          const estIdx = (timestamp - firstTime) / avgInterval;
          return (estIdx - startIdx + fracScroll) * candleWidth + candleWidth / 2;
        }
      }

      // 2. Map by timeIndex in full candles array
      if (timeIndex !== -1 && candles[timeIndex]) {
        return (timeIndex - startIdx + fracScroll) * candleWidth + candleWidth / 2;
      }

      // 3. Fallback to original pixel X
      return originalX;
    };

    // Technical Indicators
    const ema5 = calculateEMA(candles, 5).slice(startIdx, endIdx);
    const ema10 = calculateEMA(candles, 10).slice(startIdx, endIdx);
    const ema20 = calculateEMA(candles, 20).slice(startIdx, endIdx);

    const boll = calculateBollingerBands(candles, 20, 2);
    const bollUpper = boll.upper.slice(startIdx, endIdx);
    const bollMiddle = boll.middle.slice(startIdx, endIdx);
    const bollLower = boll.lower.slice(startIdx, endIdx);

    const macdData = calculateMACD(candles);
    const macdLine = macdData.macdLine.slice(startIdx, endIdx);
    const signalLine = macdData.signalLine.slice(startIdx, endIdx);
    const histogram = macdData.histogram.slice(startIdx, endIdx);

    const rsiValues = calculateRSI(candles, 14).slice(startIdx, endIdx);
    const volOscData = calculateVolumeOscillator(candles, 5, 10).slice(startIdx, endIdx);

    const gridSteps = 6;
    const isNarrowChart = chartWidth < 460;
    const timeSteps = Math.max(2, Math.min(6, Math.floor(chartWidth / (isNarrowChart ? 96 : 115))));
    const timeTickIndices = Array.from({ length: timeSteps }, (_, i) =>
      Math.min(count - 1, Math.max(0, Math.floor((count / timeSteps) * (i + 0.5))))
    );
    const currentY = getY(currentPrice);

    // 2. Draw Faint Grid Lines (Fixed equidistant lines on the screen main area)
    if (showGrid) {
      ctx.strokeStyle = isLight ? 'rgba(20, 28, 24, 0.055)' : 'rgba(234, 236, 239, 0.05)';
      ctx.lineWidth = 0.8;

      // Horizontal Price Grid
      for (let i = 0; i <= gridSteps; i++) {
        const y = 10 + ((mainChartHeight - 20) * i) / gridSteps;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(chartWidth, y);
        ctx.stroke();
      }

      // Vertical Time Grid
      timeTickIndices.forEach((index) => {
        const x = (index + fracScroll) * candleWidth + candleWidth / 2;
        if (x >= 0 && x <= chartWidth) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, mainChartHeight);
          ctx.stroke();
        }
      });
    }

    // 3. Draw Watermark
    ctx.fillStyle = isLight ? 'rgba(20, 28, 24, 0.03)' : 'rgba(234, 236, 239, 0.025)';
    ctx.font = '900 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${symbol} PERPETUAL`, chartWidth / 2, mainChartHeight / 2 + 15);

    // 4. Draw Bollinger Bands Overlay (if enabled)
    if (showBoll) {
      // Area shading
      ctx.beginPath();
      let started = false;
      bollUpper.forEach((val, i) => {
        if (val !== null && bollLower[i] !== null) {
          const x = (i + fracScroll) * candleWidth + candleWidth / 2;
          const yUpper = getY(val);
          if (!started) {
            ctx.moveTo(x, yUpper);
            started = true;
          } else {
            ctx.lineTo(x, yUpper);
          }
        }
      });

      for (let i = bollLower.length - 1; i >= 0; i--) {
        const val = bollLower[i];
        if (val !== null && bollUpper[i] !== null) {
          const x = (i + fracScroll) * candleWidth + candleWidth / 2;
          const yLower = getY(val);
          ctx.lineTo(x, yLower);
        }
      }
      ctx.closePath();
      ctx.fillStyle = isLight ? 'rgba(0, 143, 82, 0.05)' : 'rgba(0, 192, 118, 0.05)';
      ctx.fill();

      // Lines: Upper, Middle, Lower
      const drawBollLine = (data: (number | null)[], color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        let st = false;
        data.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const y = getY(val);
            if (!st) {
              ctx.moveTo(x, y);
              st = true;
            } else ctx.lineTo(x, y);
          }
        });
        ctx.stroke();
      };

      drawBollLine(bollUpper, isLight ? 'rgba(0, 143, 82, 0.65)' : 'rgba(0, 192, 118, 0.65)');
      drawBollLine(bollMiddle, isLight ? 'rgba(180, 83, 9, 0.75)' : 'rgba(245, 158, 11, 0.75)');
      drawBollLine(bollLower, isLight ? 'rgba(0, 143, 82, 0.65)' : 'rgba(0, 192, 118, 0.65)');
    }

    // 5. Draw Candlesticks or Area Line Chart
    if (chartType === 'candle') {
      visibleCandles.forEach((candle, i) => {
        const x = (i + fracScroll) * candleWidth + candleWidth / 2;
        const openY = getY(candle.open);
        const closeY = getY(candle.close);
        const highY = getY(candle.high);
        const lowY = getY(candle.low);

        const isBullish = candle.close >= candle.open;
        const color = isBullish ? (isLight ? '#009a5b' : '#00c076') : (isLight ? '#d92138' : '#f6465d');

        // Wick
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, highY);
        ctx.lineTo(x, lowY);
        ctx.stroke();

        // Body
        const bodyY = Math.min(openY, closeY);
        const bodyHeight = Math.max(2, Math.abs(openY - closeY));

        ctx.fillStyle = color;
        ctx.fillRect(x - barWidth / 2, bodyY, barWidth, bodyHeight);
      });
    } else {
      // Smooth Area Line Chart
      ctx.beginPath();
      visibleCandles.forEach((candle, i) => {
        const x = (i + fracScroll) * candleWidth + candleWidth / 2;
        const y = getY(candle.close);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Gradient Fill
      ctx.lineTo(((visibleCandles.length - 1) + fracScroll) * candleWidth + candleWidth / 2, mainChartHeight);
      ctx.lineTo((0 + fracScroll) * candleWidth + candleWidth / 2, mainChartHeight);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, mainChartHeight);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.35)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // 6. Draw Volume Sub-chart
    ctx.strokeStyle = isLight ? 'rgba(17, 22, 20, 0.1)' : 'rgba(234, 236, 239, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, volumeTop);
    ctx.lineTo(chartWidth, volumeTop);
    ctx.stroke();

    const maxVol = Math.max(...visibleCandles.map((c) => c.volume)) || 1;
    visibleCandles.forEach((candle, i) => {
      const x = (i + fracScroll) * candleWidth + candleWidth / 2;
      const vHeight = (candle.volume / maxVol) * (volumeHeight - 5);
      const vY = volumeTop + volumeHeight - vHeight;

      const isBullish = candle.close >= candle.open;
      ctx.fillStyle = isBullish ? 'rgba(0, 192, 118, 0.45)' : 'rgba(246, 70, 93, 0.45)';
      ctx.fillRect(x - barWidth / 2, vY, barWidth, vHeight);
    });

    // 7. Draw EMA Overlay Lines (if enabled)
    if (showEMA) {
      const drawEMALine = (data: (number | null)[], strokeColor: string) => {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        let started = false;

        data.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const y = getY(val);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
        });
        ctx.stroke();
      };

      drawEMALine(ema5, isLight ? '#d97706' : '#f59e0b'); // EMA 5 Amber
      drawEMALine(ema10, isLight ? '#008f52' : '#00c076'); // EMA 10 Mint
      drawEMALine(ema20, isLight ? '#5a6660' : '#848e9c'); // EMA 20 Brand Neutral
    }

    // 8. Peak High & Low Pointer Labels
    if (showHighLow) {
      if (visibleCandles[maxIdx]) {
        const highCandle = visibleCandles[maxIdx];
        const x = (maxIdx + fracScroll) * candleWidth + candleWidth / 2;
        const y = getY(highCandle.high);

        ctx.fillStyle = isLight ? '#111614' : '#eaecef';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = x > chartWidth / 2 ? 'right' : 'left';
        const textX = x > chartWidth / 2 ? x - 8 : x + 8;
        ctx.fillText(`▲ H: ${highCandle.high.toFixed(precision)}`, textX, y - 2);
      }

      if (visibleCandles[minIdx]) {
        const lowCandle = visibleCandles[minIdx];
        const x = (minIdx + fracScroll) * candleWidth + candleWidth / 2;
        const y = getY(lowCandle.low);

        ctx.fillStyle = isLight ? '#111614' : '#eaecef';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = x > chartWidth / 2 ? 'right' : 'left';
        const textX = x > chartWidth / 2 ? x - 8 : x + 8;
        ctx.fillText(`▼ L: ${lowCandle.low.toFixed(precision)}`, textX, y + 10);
      }
    }

    // 9. Dotted Line for Current Live Price
    if (showLivePrice) {
      if (currentY >= 0 && currentY <= mainChartHeight) {
        ctx.strokeStyle = isLight ? '#009a5b' : '#00c076';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(0, currentY);
        ctx.lineTo(chartWidth, currentY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 9b. Render Open Positions & Liquidation Price Lines on Canvas (Futures only)
    if (isFuturesMode && showPositions && positions && positions.length > 0) {
      const activePositions = positions.filter(p => p.symbol === symbol);
      activePositions.forEach(pos => {
        const entryY = getY(pos.entryPrice);
        const isLong = pos.side === 'long';
        const posColor = isLong ? (isLight ? '#008f52' : '#00c076') : (isLight ? '#d92138' : '#f6465d');

        if (entryY >= 0 && entryY <= mainChartHeight) {
          ctx.strokeStyle = posColor;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([6, 3]);
          ctx.beginPath();
          ctx.moveTo(0, entryY);
          ctx.lineTo(chartWidth, entryY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Position Tag Label on Canvas
          const pnlText = pos.pnl >= 0 ? `+${pos.pnl.toFixed(2)}` : pos.pnl.toFixed(2);
          const tagLabel = `${pos.side.toUpperCase()} ${pos.leverage}x @ ${pos.entryPrice.toFixed(precision)} (${pnlText} USDT)`;

          ctx.font = 'bold 10px sans-serif';
          const textWidth = ctx.measureText(tagLabel).width;
          const bgX = 12;
          const bgY = Math.max(4, entryY - 10);

          ctx.fillStyle = isLong ? '#00a863' : '#e12d46';
          ctx.fillRect(bgX, bgY, textWidth + 12, 18);

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'left';
          ctx.fillText(tagLabel, bgX + 6, bgY + 13);
        }

        // Draw Liquidation Price Line if showLiquidation is enabled
        if (showLiquidation && pos.liquidationPrice > 0) {
          const liqY = getY(pos.liquidationPrice);
          if (liqY >= 0 && liqY <= mainChartHeight) {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(0, liqY);
            ctx.lineTo(chartWidth, liqY);
            ctx.stroke();
            ctx.setLineDash([]);

            const liqLabel = `LIQ @ ${pos.liquidationPrice.toFixed(precision)}`;
            ctx.font = 'bold 10px sans-serif';
            const liqWidth = ctx.measureText(liqLabel).width;

            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(chartWidth - liqWidth - 18, liqY - 10, liqWidth + 12, 18);

            ctx.fillStyle = '#000000';
            ctx.textAlign = 'left';
            ctx.fillText(liqLabel, chartWidth - liqWidth - 12, liqY + 3);
          }
        }
      });
    }

    // 10. Subchart Section (MACD / RSI)
    if (subchartHeight > 0) {
      ctx.strokeStyle = isLight ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.1)';
      ctx.beginPath();
      ctx.moveTo(0, subchartTop);
      ctx.lineTo(chartWidth, subchartTop);
      ctx.stroke();

      if (activeSubchart === 'MACD') {
        const maxMacd = Math.max(...histogram.map((v) => Math.abs(v || 0)), ...macdLine.map((v) => Math.abs(v || 0))) || 1;
        histogram.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const h = (val / maxMacd) * (subchartHeight / 2 - 4);
            const y = subchartTop + subchartHeight / 2 - h;

            ctx.fillStyle = val >= 0 ? 'rgba(0, 192, 118, 0.65)' : 'rgba(246, 70, 93, 0.65)';
            ctx.fillRect(x - barWidth / 2, Math.min(subchartTop + subchartHeight / 2, y), barWidth, Math.abs(h));
          }
        });

        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        let mStarted = false;
        macdLine.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const y = subchartTop + subchartHeight / 2 - (val / maxMacd) * (subchartHeight / 2 - 4);
            if (!mStarted) {
              ctx.moveTo(x, y);
              mStarted = true;
            } else ctx.lineTo(x, y);
          }
        });
        ctx.stroke();

        ctx.strokeStyle = isLight ? '#008f52' : '#00c076';
        ctx.beginPath();
        let sStarted = false;
        signalLine.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const y = subchartTop + subchartHeight / 2 - (val / maxMacd) * (subchartHeight / 2 - 4);
            if (!sStarted) {
              ctx.moveTo(x, y);
              sStarted = true;
            } else ctx.lineTo(x, y);
          }
        });
        ctx.stroke();

        ctx.fillStyle = isLight ? '#5a6660' : '#848e9c';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('MACD (12, 26, 9)', 8, subchartTop + 12);
      } else if (activeSubchart === 'RSI') {
        const rsiBottom = subchartTop + subchartHeight;
        const y70 = rsiBottom - (70 / 100) * subchartHeight;
        const y30 = rsiBottom - (30 / 100) * subchartHeight;

        ctx.strokeStyle = isLight ? 'rgba(217, 33, 56, 0.45)' : 'rgba(246, 70, 93, 0.4)';
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(0, y70);
        ctx.lineTo(chartWidth, y70);
        ctx.stroke();

        ctx.strokeStyle = isLight ? 'rgba(0, 143, 82, 0.45)' : 'rgba(0, 192, 118, 0.4)';
        ctx.beginPath();
        ctx.moveTo(0, y30);
        ctx.lineTo(chartWidth, y30);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = isLight ? '#d97706' : '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        let rStarted = false;
        rsiValues.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const y = rsiBottom - (val / 100) * subchartHeight;
            if (!rStarted) {
              ctx.moveTo(x, y);
              rStarted = true;
            } else ctx.lineTo(x, y);
          }
        });
        ctx.stroke();

        ctx.fillStyle = isLight ? '#b45309' : '#f59e0b';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`RSI(14): ${lastRsi}`, 8, subchartTop + 12);
      } else if (activeSubchart === 'VOL') {
        const subCenter = subchartTop + subchartHeight / 2;
        const maxVo = Math.max(...volOscData.map((v) => Math.abs(v || 0)), 1);

        // Zero line
        ctx.strokeStyle = isLight ? 'rgba(17, 22, 20, 0.2)' : 'rgba(234, 236, 239, 0.2)';
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(0, subCenter);
        ctx.lineTo(chartWidth, subCenter);
        ctx.stroke();
        ctx.setLineDash([]);

        // Histogram bars
        volOscData.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const h = (val / maxVo) * (subchartHeight / 2 - 6);
            const y = subCenter - h;

            ctx.fillStyle = val >= 0 ? 'rgba(0, 192, 118, 0.7)' : 'rgba(246, 70, 93, 0.7)';
            ctx.fillRect(x - barWidth / 2, Math.min(subCenter, y), barWidth, Math.abs(h));
          }
        });

        // Oscillator Line
        ctx.strokeStyle = isLight ? '#d97706' : '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        let voStarted = false;
        volOscData.forEach((val, i) => {
          if (val !== null) {
            const x = (i + fracScroll) * candleWidth + candleWidth / 2;
            const y = subCenter - (val / maxVo) * (subchartHeight / 2 - 6);
            if (!voStarted) {
              ctx.moveTo(x, y);
              voStarted = true;
            } else ctx.lineTo(x, y);
          }
        });
        ctx.stroke();

        const lastVo = volOscData[volOscData.length - 1];
        const lastVoStr = lastVo !== null && lastVo !== undefined ? `${lastVo >= 0 ? '+' : ''}${lastVo.toFixed(2)}%` : '0.00%';

        ctx.fillStyle = isLight ? '#5a6660' : '#848e9c';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`Volume Oscillator (5, 10): ${lastVoStr}`, 8, subchartTop + 12);
      }
    }

    // 11. Render User Drawings & Annotations
    drawings.forEach((drw) => {
      if (drw.type === 'hline' && drw.points.length >= 1) {
        const p1 = drw.points[0];
        const yLevel = getY(p1.price);

        ctx.save();
        const srColor = isLight ? '#008f52' : '#00c076';
        ctx.strokeStyle = srColor;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, yLevel);
        ctx.lineTo(chartWidth, yLevel);
        ctx.stroke();
        ctx.setLineDash([]);

        // Right axis S/R pill badge
        const txt = `S/R: ${p1.price.toFixed(precision)}`;
        ctx.font = 'bold 10px monospace';
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = isLight ? 'rgba(0, 143, 82, 0.14)' : 'rgba(0, 192, 118, 0.25)';
        ctx.fillRect(chartWidth - tw - 16, yLevel - 9, tw + 12, 18);
        ctx.strokeStyle = srColor;
        ctx.lineWidth = 1;
        ctx.strokeRect(chartWidth - tw - 16, yLevel - 9, tw + 12, 18);

        ctx.fillStyle = srColor;
        ctx.textAlign = 'right';
        ctx.fillText(txt, chartWidth - 10, yLevel + 3.5);
        ctx.restore();
      } else if (drw.type === 'line' && drw.points.length >= 2) {
        const [p1, p2] = drw.points;
        const x1 = getX(p1.timeIndex, p1.x, p1.timestamp);
        const x2 = getX(p2.timeIndex, p2.x, p2.timestamp);
        const y1 = getY(p1.price);
        const y2 = getY(p2.price);

        ctx.save();
        ctx.strokeStyle = isLight ? '#d97706' : '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // End-point circle anchors
        ctx.fillStyle = isLight ? '#d97706' : '#f59e0b';
        ctx.strokeStyle = isLight ? '#ffffff' : '#181a20';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x1, y1, 4, 0, Math.PI * 2);
        ctx.arc(x2, y2, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Midpoint percentage change tag
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        const pDiff = p2.price - p1.price;
        const pPct = p1.price ? (pDiff / p1.price) * 100 : 0;
        const badgeText = `${pDiff >= 0 ? '+' : ''}${pPct.toFixed(2)}%`;
        ctx.font = 'bold 9px monospace';
        const bw = ctx.measureText(badgeText).width + 8;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(24, 26, 32, 0.85)';
        ctx.fillRect(midX - bw / 2, midY - 14, bw, 14);
        ctx.strokeStyle = isLight ? '#d97706' : '#f59e0b';
        ctx.lineWidth = 1;
        ctx.strokeRect(midX - bw / 2, midY - 14, bw, 14);
        ctx.fillStyle = pDiff >= 0 ? (isLight ? '#008f52' : '#00c076') : (isLight ? '#d92138' : '#f6465d');
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, midX, midY - 4);
        ctx.restore();
      } else if (drw.type === 'fibo' && drw.points.length >= 2) {
        const [p1, p2] = drw.points;
        const highP = Math.max(p1.price, p2.price);
        const lowP = Math.min(p1.price, p2.price);
        const pDiff = highP - lowP;

        const fibRatios = [
          { r: 0, color: isLight ? '#d92138' : '#f6465d' },
          { r: 0.236, color: isLight ? '#b45309' : '#f59e0b' },
          { r: 0.382, color: isLight ? '#d97706' : '#fbbf24' },
          { r: 0.5, color: isLight ? '#008f52' : '#00c076' },
          { r: 0.618, color: isLight ? '#008f52' : '#00d080' },
          { r: 0.786, color: isLight ? '#5a6660' : '#b7bfc8' },
          { r: 1.0, color: isLight ? '#111614' : '#848e9c' },
        ];

        ctx.save();
        // Golden pocket zone shading (0.5 to 0.618)
        const y50 = getY(highP - pDiff * 0.5);
        const y618 = getY(highP - pDiff * 0.618);
        ctx.fillStyle = isLight ? 'rgba(0, 143, 82, 0.1)' : 'rgba(0, 192, 118, 0.12)';
        ctx.fillRect(0, Math.min(y50, y618), chartWidth, Math.abs(y618 - y50));

        fibRatios.forEach(({ r, color }) => {
          const levelPrice = highP - pDiff * r;
          const yLevel = getY(levelPrice);

          ctx.strokeStyle = color;
          ctx.lineWidth = r === 0.618 || r === 0.5 ? 1.5 : 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(0, yLevel);
          ctx.lineTo(chartWidth, yLevel);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = color;
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`Fib ${(r * 100).toFixed(1)}%: ${levelPrice.toFixed(precision)}`, 10, yLevel - 3);
        });
        ctx.restore();
      } else if (drw.type === 'box' && drw.points.length >= 2) {
        const [p1, p2] = drw.points;
        const x1 = getX(p1.timeIndex, p1.x, p1.timestamp);
        const x2 = getX(p2.timeIndex, p2.x, p2.timestamp);
        const y1 = getY(p1.price);
        const y2 = getY(p2.price);

        const leftX = Math.min(x1, x2);
        const rightX = Math.max(x1, x2);
        const topY = Math.min(y1, y2);
        const bottomY = Math.max(y1, y2);
        const boxW = Math.max(4, rightX - leftX);
        const boxH = Math.max(4, bottomY - topY);

        const zoneColor = isLight ? '#d97706' : '#f59e0b';
        ctx.save();
        ctx.fillStyle = isLight ? 'rgba(217, 119, 6, 0.12)' : 'rgba(245, 158, 11, 0.15)';
        ctx.fillRect(leftX, topY, boxW, boxH);

        ctx.strokeStyle = zoneColor;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(leftX, topY, boxW, boxH);
        ctx.setLineDash([]);

        // Handle points
        ctx.fillStyle = zoneColor;
        ctx.fillRect(leftX - 3, topY - 3, 6, 6);
        ctx.fillRect(rightX - 3, bottomY - 3, 6, 6);

        // Zone label
        const topPrice = Math.max(p1.price, p2.price);
        const botPrice = Math.min(p1.price, p2.price);
        ctx.fillStyle = zoneColor;
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`Zone: ${topPrice.toFixed(precision)} - ${botPrice.toFixed(precision)}`, leftX + 4, topY - 4);
        ctx.restore();
      } else if (drw.type === 'text' && drw.points.length >= 1) {
        const p1 = drw.points[0];
        const x1 = getX(p1.timeIndex, p1.x, p1.timestamp);
        const y1 = getY(p1.price);
        const noteText = drw.text || 'Note';

        ctx.save();
        ctx.font = 'bold 11px sans-serif';
        const tw = ctx.measureText(noteText).width;
        const boxW = tw + 14;
        const boxH = 20;

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x1, y1 - boxH / 2, boxW, boxH, 4);
        } else {
          ctx.rect(x1, y1 - boxH / 2, boxW, boxH);
        }
        ctx.fill();

        ctx.fillStyle = '#000000';
        ctx.textAlign = 'left';
        ctx.fillText(noteText, x1 + 7, y1 + 4);
        ctx.restore();
      } else if (drw.type === 'ruler' && drw.points.length >= 2) {
        const [p1, p2] = drw.points;
        const x1 = getX(p1.timeIndex, p1.x, p1.timestamp);
        const x2 = getX(p2.timeIndex, p2.x, p2.timestamp);
        const y1 = getY(p1.price);
        const y2 = getY(p2.price);

        const leftX = Math.min(x1, x2);
        const rightX = Math.max(x1, x2);
        const topY = Math.min(y1, y2);
        const bottomY = Math.max(y1, y2);
        const boxW = Math.max(2, rightX - leftX);
        const boxH = Math.max(2, bottomY - topY);

        const priceDiff = p2.price - p1.price;
        const pctDiff = p1.price ? (priceDiff / p1.price) * 100 : 0;
        const isUp = priceDiff >= 0;
        const barCount = Math.abs((p2.timeIndex !== -1 ? p2.timeIndex : 0) - (p1.timeIndex !== -1 ? p1.timeIndex : 0));

        ctx.save();
        ctx.fillStyle = isUp ? 'rgba(0, 192, 118, 0.16)' : 'rgba(246, 70, 93, 0.16)';
        ctx.fillRect(leftX, topY, boxW, boxH);

        const rulerColor = isLight ? (isUp ? '#008f52' : '#d92138') : (isUp ? '#00c076' : '#f6465d');
        ctx.strokeStyle = rulerColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(leftX, topY, boxW, boxH);

        const badgeStr = `${isUp ? '+' : ''}${priceDiff.toFixed(precision)} (${isUp ? '+' : ''}${pctDiff.toFixed(2)}%) | ${barCount} bars`;
        ctx.fillStyle = rulerColor;
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(badgeStr, (leftX + rightX) / 2, Math.max(14, topY - 5));
        ctx.restore();
      }
    });

    // 12. Draw Live In-Progress Drawing Preview
    if (activeTool === 'hline' && hoverData && hoverData.y <= mainChartHeight) {
      // Live Horizontal Line Guideline preview
      ctx.save();
      ctx.strokeStyle = isLight ? '#008f52' : '#00c076';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, hoverData.y);
      ctx.lineTo(chartWidth, hoverData.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const y_unpan = hoverData.y - verticalPanOffset;
      const previewPrice = minPrice + ((mainChartHeight - 10 - y_unpan) / (mainChartHeight - 20)) * (maxPrice - minPrice);
      const txt = `Click to place S/R: ${previewPrice.toFixed(precision)}`;
      ctx.font = 'bold 10px monospace';
      const tw = ctx.measureText(txt).width;
      ctx.fillStyle = isLight ? '#008f52' : 'rgba(0, 192, 118, 0.9)';
      ctx.fillRect(chartWidth - tw - 16, hoverData.y - 10, tw + 12, 20);
      ctx.fillStyle = isLight ? '#ffffff' : '#000000';
      ctx.textAlign = 'right';
      ctx.fillText(txt, chartWidth - 10, hoverData.y + 4);
      ctx.restore();
    } else if (drawingStart && hoverData) {
      const xStart = getX(drawingStart.timeIndex, drawingStart.x, drawingStart.timestamp);
      const yStart = getY(drawingStart.price);
      const xEnd = hoverData.x;
      const yEnd = hoverData.y;

      ctx.save();
      if (activeTool === 'line') {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(xStart, yStart);
        ctx.lineTo(xEnd, yEnd);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(xStart, yStart, 4, 0, Math.PI * 2);
        ctx.arc(xEnd, yEnd, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (activeTool === 'box') {
        const leftX = Math.min(xStart, xEnd);
        const rightX = Math.max(xStart, xEnd);
        const topY = Math.min(yStart, yEnd);
        const bottomY = Math.max(yStart, yEnd);
        ctx.fillStyle = isLight ? 'rgba(217, 119, 6, 0.14)' : 'rgba(245, 158, 11, 0.16)';
        ctx.fillRect(leftX, topY, Math.max(2, rightX - leftX), Math.max(2, bottomY - topY));
        ctx.strokeStyle = isLight ? '#d97706' : '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(leftX, topY, Math.max(2, rightX - leftX), Math.max(2, bottomY - topY));
        ctx.setLineDash([]);
      } else if (activeTool === 'fibo') {
        const highP = Math.max(drawingStart.price, hoverData.price || currentPrice);
        const lowP = Math.min(drawingStart.price, hoverData.price || currentPrice);
        const pDiff = highP - lowP;
        [0, 0.382, 0.5, 0.618, 1].forEach((r) => {
          const lPrice = highP - pDiff * r;
          const yL = getY(lPrice);
          ctx.strokeStyle = r === 0.618 || r === 0.5 ? '#00c076' : '#f59e0b';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(0, yL);
          ctx.lineTo(chartWidth, yL);
          ctx.stroke();
        });
        ctx.setLineDash([]);
      } else if (activeTool === 'ruler') {
        const leftX = Math.min(xStart, xEnd);
        const rightX = Math.max(xStart, xEnd);
        const topY = Math.min(yStart, yEnd);
        const bottomY = Math.max(yStart, yEnd);
        const p2Price = hoverData.price || currentPrice;
        const diff = p2Price - drawingStart.price;
        const pct = drawingStart.price ? (diff / drawingStart.price) * 100 : 0;
        const isUp = diff >= 0;

        ctx.fillStyle = isUp ? 'rgba(0, 192, 118, 0.2)' : 'rgba(246, 70, 93, 0.2)';
        ctx.fillRect(leftX, topY, Math.max(2, rightX - leftX), Math.max(2, bottomY - topY));
        ctx.strokeStyle = isUp ? '#00c076' : '#f6465d';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(leftX, topY, Math.max(2, rightX - leftX), Math.max(2, bottomY - topY));
        ctx.setLineDash([]);

        ctx.fillStyle = isUp ? '#00c076' : '#f6465d';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${isUp ? '+' : ''}${diff.toFixed(precision)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`, (leftX + rightX) / 2, Math.max(14, topY - 4));
      }
      ctx.restore();
    }

    // 12. Crosshair Hover Cursor Lines
    if (hoverData && hoverData.x <= chartWidth && hoverData.y <= availableHeight) {
      ctx.strokeStyle = isLight ? 'rgba(20, 28, 24, 0.18)' : 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 2]);

      // Vertical line
      ctx.beginPath();
      ctx.moveTo(hoverData.x, 0);
      ctx.lineTo(hoverData.x, availableHeight);
      ctx.stroke();

      // Horizontal line
      ctx.beginPath();
      ctx.moveTo(0, hoverData.y);
      ctx.lineTo(chartWidth, hoverData.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ==========================================
    // MASK OFF AXES & DRAW LABELS (ANTI-BLEEDING & STABLE PANNING)
    // ==========================================
    // Right Axis Solid Background Mask
    ctx.fillStyle = isLight ? '#ffffff' : '#0b0e11';
    ctx.fillRect(chartWidth, 0, paddingRight, availableHeight);

    // Bottom Axis Solid Background Mask
    ctx.fillRect(0, availableHeight, width, paddingBottom + 10);

    // Divider borders between canvas and axes
    ctx.strokeStyle = isLight ? 'rgba(20, 28, 24, 0.09)' : 'rgba(234, 236, 239, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(chartWidth, 0);
    ctx.lineTo(chartWidth, availableHeight);
    ctx.lineTo(0, availableHeight);
    ctx.stroke();

    // Right Axis Price Labels (Fixed positions on axis, dynamic computed prices based on pan & scale)
    for (let i = 0; i <= gridSteps; i++) {
      const y = 10 + ((mainChartHeight - 20) * i) / gridSteps;
      const priceVal = minPrice + (maxPrice - minPrice) * (mainChartHeight - 10 - y + verticalPanOffset) / (mainChartHeight - 20);

      ctx.fillStyle = isLight ? '#526059' : '#b7bfc8';
      ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(priceVal.toFixed(precision), chartWidth + 8, y + 3);
    }

    // Auto-scale 'A' Badge indicator on top of right price axis
    const isCustomScaled = priceScaleRatio !== 1.0 || verticalPanOffset !== 0;
    ctx.fillStyle = isCustomScaled ? '#f59e0b' : (isLight ? '#eef4f0' : '#181a20');
    ctx.fillRect(chartWidth + 6, 6, 18, 14);
    ctx.fillStyle = isCustomScaled ? '#000000' : (isLight ? '#63736b' : '#848e9c');
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('A', chartWidth + 15, 16);

    // Format date string according to selected timeframe
    const formatAxisTime = (ts: number) => {
      const d = new Date(ts);
      const mm = (d.getMonth() + 1).toString().padStart(2, '0');
      const dd = d.getDate().toString().padStart(2, '0');
      const hh = d.getHours().toString().padStart(2, '0');
      const min = d.getMinutes().toString().padStart(2, '0');
      const yy = d.getFullYear().toString().slice(-2);
      if (timeframe === '1M') return `${d.getFullYear()}/${mm}`;
      if (timeframe === '1d' || timeframe === '3d' || timeframe === '1w' || timeframe === '1D') {
        return `${mm}/${dd}/${yy}`;
      }
      return `${mm}/${dd} ${hh}:${min}`;
    };

    // Bottom Axis Time Labels (Responsive spacing + collision & boundary guard)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, availableHeight, chartWidth, paddingBottom + 10);
    ctx.clip();

    ctx.fillStyle = isLight ? '#526059' : '#b7bfc8';
    ctx.font = isNarrowChart
      ? '600 10px -apple-system, BlinkMacSystemFont, monospace'
      : 'bold 11px -apple-system, BlinkMacSystemFont, monospace';
    ctx.textAlign = 'center';

    let lastLabelRight = -Infinity;
    const minGapPx = 14;
    for (let i = 0; i < timeTickIndices.length; i++) {
      const index = timeTickIndices[i];
      const candle = visibleCandles[index];
      if (!candle) continue;

      const x = (index + fracScroll) * candleWidth + candleWidth / 2;
      const dateStr = formatAxisTime(candle.time);
      const labelWidth = ctx.measureText(dateStr).width;
      const leftEdge = x - labelWidth / 2;
      const rightEdge = x + labelWidth / 2;

      if (leftEdge < 2 || rightEdge > chartWidth - 2) continue;
      if (leftEdge < lastLabelRight + minGapPx) continue;

      ctx.fillText(dateStr, x, availableHeight + 16);
      lastLabelRight = rightEdge;
    }
    ctx.restore();

    // Live Price Pill Tag drawn on top of the right axis mask
    if (currentY >= 0 && currentY <= mainChartHeight) {
      ctx.fillStyle = isLight ? '#008f52' : '#00c076';
      const pillHeight = 20;
      const pillWidth = paddingRight - 4;
      ctx.fillRect(chartWidth + 2, currentY - pillHeight / 2, pillWidth, pillHeight);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${currentPrice.toFixed(precision)}`, chartWidth + 2 + pillWidth / 2, currentY + 4);
    }

    // Hover Coordinate Pill Tags
    if (hoverData && hoverData.x <= chartWidth && hoverData.y <= availableHeight) {
      const hoverY = hoverData.y;
      if (hoverY <= mainChartHeight) {
        const hoverPrice = minPrice + (maxPrice - minPrice) * (mainChartHeight - 10 - hoverY + verticalPanOffset) / (mainChartHeight - 20);

        ctx.fillStyle = isLight ? '#2d3a34' : '#181a20';
        const hPillHeight = 20;
        const hPillWidth = paddingRight - 4;
        ctx.fillRect(chartWidth + 2, hoverY - hPillHeight / 2, hPillWidth, hPillHeight);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${hoverPrice.toFixed(precision)}`, chartWidth + 2 + hPillWidth / 2, hoverY + 4);
      }

      const hoverIndex = Math.floor(hoverData.x / candleWidth - fracScroll);
      const hoverCandle = visibleCandles[hoverIndex];
      if (hoverCandle) {
        const dateStr = formatAxisTime(hoverCandle.time);
        const tPillWidth = Math.min(100, Math.max(76, chartWidth - 8));
        const tPillHeight = 18;
        const clampedCenterX = Math.max(
          tPillWidth / 2 + 2,
          Math.min(chartWidth - tPillWidth / 2 - 2, hoverData.x)
        );

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, availableHeight, chartWidth, paddingBottom + 10);
        ctx.clip();

        ctx.fillStyle = isLight ? '#2d3a34' : '#262b31';
        ctx.fillRect(clampedCenterX - tPillWidth / 2, availableHeight + 3, tPillWidth, tPillHeight);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(dateStr, clampedCenterX, availableHeight + 15);
        ctx.restore();
      }
    }

  }, [
    candles,
    visibleCount,
    containerDimensions,
    currentPrice,
    precision,
    showEMA,
    showBoll,
    chartType,
    activeSubchart,
    hoverData,
    drawings,
    drawingStart,
    scrollOffset,
    verticalPanOffset,
    priceScaleRatio,
    symbol,
    positions,
    isFuturesMode,
    showPositions,
    showLiquidation,
    showGrid,
    showHighLow,
    showLivePrice,
    timeframe,
    lastRsi,
  ]);

  // Non-passive wheel event listener for smooth Binance-style chart & axis zooming
  useEffect(() => {
    const container = canvasBoxRef.current;
    if (!container) return;

    const handleWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const paddingRight = 70;
      const paddingBottom = 25;
      const chartWidth = rect.width - paddingRight;
      const availableHeight = rect.height - paddingBottom;

      if (x > chartWidth && y <= availableHeight) {
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        setPriceScaleRatio((prev) => Math.max(0.15, Math.min(8.0, prev * factor)));
      } else if (y > availableHeight) {
        const zoomStep = Math.max(1, Math.round(visibleCount * 0.1));
        setVisibleCount((prev) =>
          e.deltaY < 0 ? Math.max(10, prev - zoomStep) : Math.min(candles.length || 250, prev + zoomStep)
        );
      } else {
        const zoomStep = Math.max(1, Math.round(visibleCount * 0.1));

        setVisibleCount((prevVisible) => {
          let nextVisible;
          if (e.deltaY < 0) {
            nextVisible = Math.max(10, prevVisible - zoomStep);
          } else {
            nextVisible = Math.min(candles.length || 250, prevVisible + zoomStep);
          }

          if (x > 0 && x <= chartWidth) {
            const k = x / chartWidth;
            const deltaRight = (1 - k) * (prevVisible - nextVisible);
            setScrollOffset((prevScroll) => {
              const maxScroll = Math.max(0, (candles.length || 250) - nextVisible);
              return Math.min(maxScroll, Math.max(-25, prevScroll + deltaRight));
            });
          }
          return nextVisible;
        });
      }
    };

    container.addEventListener('wheel', handleWheelNative, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheelNative);
    };
  }, [candles.length, visibleCount]);

  const getChartCoords = (clientX: number, clientY: number): DrawingPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const paddingRight = 70;
    const paddingBottom = 25;
    const chartWidth = rect.width - paddingRight;
    const availableHeight = rect.height - paddingBottom - 10;
    const mainChartHeight = availableHeight * 0.65;

    // Constrain coordinates to main chart area
    const clampedX = Math.max(0, Math.min(chartWidth, x));
    const clampedY = Math.max(0, Math.min(mainChartHeight, y));

    const floorScroll = Math.floor(scrollOffset);
    const fracScroll = scrollOffset - floorScroll;

    const endIdx = Math.max(1, candles.length - floorScroll);
    const startIdx = Math.max(0, endIdx - visibleCount);
    const visibleCandles = candles.slice(startIdx, endIdx);
    const rightMarginCandles = 6;
    const candleWidth = chartWidth / (visibleCount + rightMarginCandles);

    let rawMinPrice = Math.min(...visibleCandles.map((c) => c.low));
    let rawMaxPrice = Math.max(...visibleCandles.map((c) => c.high));
    const rawRange = rawMaxPrice - rawMinPrice || 1;
    rawMinPrice -= rawRange * 0.04;
    rawMaxPrice += rawRange * 0.04;

    const midPrice = (rawMaxPrice + rawMinPrice) / 2;
    const scaledHalfRange = ((rawMaxPrice - rawMinPrice) / 2) / priceScaleRatio;
    const minPrice = midPrice - scaledHalfRange;
    const maxPrice = midPrice + scaledHalfRange;

    const y_unpan = clampedY - verticalPanOffset;
    const price = minPrice + ((mainChartHeight - 10 - y_unpan) / (mainChartHeight - 20)) * (maxPrice - minPrice);

    const timeIndexInVisible = Math.floor(clampedX / candleWidth - fracScroll);
    const fullCandleIndex = Math.max(0, Math.min(candles.length - 1, startIdx + timeIndexInVisible));
    const targetCandle = candles[fullCandleIndex];

    return {
      x: clampedX,
      y: clampedY,
      price,
      timeIndex: fullCandleIndex,
      timestamp: targetCandle?.time,
    };
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const chartWidth = rect.width - 70;
    // Reset price scale if user clicks the 'A' badge on top right
    if (x > chartWidth + 4 && y <= 24) {
      soundFx.playClick();
      setPriceScaleRatio(1.0);
      setVerticalPanOffset(0);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const paddingRight = 70;
    const paddingBottom = 25;
    const chartWidth = rect.width - paddingRight;
    const availableHeight = rect.height - paddingBottom;

    soundFx.playClick();
    if (x > chartWidth && y <= availableHeight) {
      // Double click on right price axis -> Reset vertical price scale
      setPriceScaleRatio(1.0);
      setVerticalPanOffset(0);
    } else if (y > availableHeight) {
      // Double click on bottom time axis -> Reset time zoom & scroll
      setVisibleCount(75);
      setScrollOffset(0);
    } else {
      // Double click on main chart canvas -> Reset full terminal scale & view
      setPriceScaleRatio(1.0);
      setVerticalPanOffset(0);
      setVisibleCount(75);
      setScrollOffset(0);
    }
  };

  const handlePointerDown = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const paddingRight = 70;
    const paddingBottom = 25;
    const chartWidth = rect.width - paddingRight;
    const availableHeight = rect.height - paddingBottom;

    // Reset price scale if user clicks the 'A' badge on top right
    if (x > chartWidth + 4 && y <= 24) {
      soundFx.playClick();
      setPriceScaleRatio(1.0);
      setVerticalPanOffset(0);
      return;
    }

    // DRAWING TOOLS LOGIC
    if (activeToolRef.current !== 'crosshair') {
      const pt = getChartCoords(clientX, clientY);
      if (!pt) return;

      const currentTool = activeToolRef.current;

      if (currentTool === 'hline') {
        soundFx.playClick();
        setDrawings((prev) => [
          ...prev,
          {
            id: `drw-${Date.now()}`,
            type: 'hline',
            points: [pt],
          },
        ]);
        setActiveTool('crosshair');
        setDrawingStart(null);
        drawingStartRef.current = null;
        return;
      }

      if (currentTool === 'text') {
        soundFx.playClick();
        setPendingTextNote({ point: pt, value: 'Key Support / Resistance' });
        return;
      }

      // 2-point tools: 'line' | 'fibo' | 'box' | 'ruler'
      if (!drawingStartRef.current) {
        // First point clicked / pressed
        soundFx.playClick();
        setDrawingStart(pt);
        drawingStartRef.current = pt;
        isDrawingDragRef.current = true;
        drawingStartPosRef.current = { x: pt.x, y: pt.y };
      } else {
        // Second point clicked (Click-Click interaction)
        soundFx.playClick();
        const startPoint = drawingStartRef.current;
        setDrawings((prev) => [
          ...prev,
          {
            id: `drw-${Date.now()}`,
            type: currentTool,
            points: [startPoint, pt],
          },
        ]);
        setDrawingStart(null);
        drawingStartRef.current = null;
        isDrawingDragRef.current = false;
        drawingStartPosRef.current = null;
      }
      return;
    }

    // NORMAL CHART PAN / SCALE NAVIGATION (crosshair mode)
    let mode: 'pan' | 'scalePrice' | 'scaleTime' = 'pan';
    if (x > chartWidth && y <= availableHeight) {
      mode = 'scalePrice';
    } else if (y > availableHeight) {
      mode = 'scaleTime';
    } else {
      mode = 'pan';
    }

    dragStateRef.current = {
      active: true,
      mode,
      startX: x,
      startY: y,
      scrollOffset,
      verticalPanOffset,
      priceScaleRatio,
      visibleCount,
    };
    setIsDragging(true);

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    dragHistoryRef.current = [{ x, time: Date.now() }];
  };

  const handlePointerMove = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const chartWidth = rect.width - 70;
    const floorScroll = Math.floor(scrollOffset);
    const fracScroll = scrollOffset - floorScroll;
    const endIdx = Math.max(1, candles.length - floorScroll);
    const startIdx = Math.max(0, endIdx - visibleCount);
    const visibleCandles = candles.slice(startIdx, endIdx);
    const candleWidth = chartWidth / (visibleCount + 6);

    const candleIndex = Math.floor(x / candleWidth - fracScroll);
    const candle = visibleCandles[candleIndex] || null;

    // If drawing tool is active, update hover/cursor for real-time live preview
    if (activeToolRef.current !== 'crosshair') {
      const pt = getChartCoords(clientX, clientY);
      if (pt) {
        setHoverData({ x: pt.x, y: pt.y, candle: candles[pt.timeIndex] || candle, price: pt.price });
      }
      return;
    }

    if (dragStateRef.current?.active) {
      const dx = x - dragStateRef.current.startX;
      const dy = y - dragStateRef.current.startY;

      if (dragStateRef.current.mode === 'pan') {
        const candleWidth = chartWidth / (visibleCount + 6);
        const indexShift = dx / candleWidth;

        const targetScrollOffset = dragStateRef.current.scrollOffset + indexShift;
        const maxScrollOffset = Math.max(0, candles.length - visibleCount);
        setScrollOffset(Math.min(maxScrollOffset, Math.max(-25, targetScrollOffset)));

        setVerticalPanOffset(dragStateRef.current.verticalPanOffset + dy);

        dragHistoryRef.current.push({ x, time: Date.now() });
        if (dragHistoryRef.current.length > 5) {
          dragHistoryRef.current.shift();
        }
      } else if (dragStateRef.current.mode === 'scalePrice') {
        const factor = Math.exp(-dy * 0.01);
        const targetPriceRatio = Math.max(0.15, Math.min(8.0, dragStateRef.current.priceScaleRatio * factor));
        setPriceScaleRatio(targetPriceRatio);
      } else if (dragStateRef.current.mode === 'scaleTime') {
        const targetCount = Math.max(
          10,
          Math.min(candles.length || 250, Math.round(dragStateRef.current.visibleCount - dx * 0.3))
        );
        setVisibleCount(targetCount);
      }
    } else {
      setHoverData({ x, y, candle, price: currentPrice });
    }
  };

  const handleDragEnd = () => {
    dragStateRef.current = null;
    setIsDragging(false);

    // Apply smooth momentum gliding if swipe velocity is strong enough
    if (dragHistoryRef.current.length >= 2) {
      const history = dragHistoryRef.current;
      const first = history[0];
      const last = history[history.length - 1];
      const dt = last.time - first.time;
      if (dt > 10 && dt < 200) {
        const dx = last.x - first.x;
        const canvas = canvasRef.current;
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const chartWidth = rect.width - 70;
          const candleWidth = chartWidth / (visibleCount + 6);
          
          let velocity = (dx / candleWidth) / dt;
          
          const maxVelocity = 0.6;
          if (velocity > maxVelocity) velocity = maxVelocity;
          if (velocity < -maxVelocity) velocity = -maxVelocity;

          if (Math.abs(velocity) > 0.01) {
            let lastTime = Date.now();
            const friction = 0.94; // Natural smooth gliding decay

            const glide = () => {
              const now = Date.now();
              const frameTime = now - lastTime;
              lastTime = now;

              velocity *= Math.pow(friction, frameTime / 16);

              if (Math.abs(velocity) < 0.001) {
                animationFrameRef.current = null;
                return;
              }

              setScrollOffset((prev) => {
                const maxScrollOffset = Math.max(0, candles.length - visibleCount);
                const next = prev + velocity * frameTime;
                return Math.min(maxScrollOffset, Math.max(-25, next));
              });

              animationFrameRef.current = requestAnimationFrame(glide);
            };

            animationFrameRef.current = requestAnimationFrame(glide);
          }
        }
      }
    }
    dragHistoryRef.current = [];
  };

  const handlePointerUp = (clientX?: number, clientY?: number) => {
    // If drawing tool is active and user was dragging to create drawing (Press-Drag-Release interaction)
    if (activeToolRef.current !== 'crosshair') {
      if (isDrawingDragRef.current && drawingStartPosRef.current && drawingStartRef.current) {
        let pt: DrawingPoint | null = null;
        if (clientX !== undefined && clientY !== undefined) {
          pt = getChartCoords(clientX, clientY);
        } else if (hoverData) {
          pt = {
            x: hoverData.x,
            y: hoverData.y,
            price: hoverData.price || currentPrice,
            timeIndex: hoverData.candle ? candles.indexOf(hoverData.candle) : -1,
            timestamp: hoverData.candle?.time,
          };
        }

        if (pt) {
          const dist = Math.hypot(pt.x - drawingStartPosRef.current.x, pt.y - drawingStartPosRef.current.y);
          if (dist > 15) {
            // Dragged beyond 15px -> Complete drawing immediately on release!
            soundFx.playClick();
            const startPoint = drawingStartRef.current;
            const currentTool = activeToolRef.current;
            setDrawings((prev) => [
              ...prev,
              {
                id: `drw-${Date.now()}`,
                type: currentTool,
                points: [startPoint, pt!],
              },
            ]);
            setDrawingStart(null);
            drawingStartRef.current = null;
            isDrawingDragRef.current = false;
            drawingStartPosRef.current = null;
            return;
          }
        }
        // If dist <= 15, user performed a click/tap down; keep drawingStart active for second click!
        isDrawingDragRef.current = false;
      }
      return;
    }

    // Normal crosshair drag end
    handleDragEnd();
  };

  // Keep native touch listener refs in sync with current handlers
  handlePointerDownRef.current = handlePointerDown;
  handlePointerMoveRef.current = handlePointerMove;
  handlePointerUpRef.current = handlePointerUp;

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    handlePointerDown(e.clientX, e.clientY);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    handlePointerMove(e.clientX, e.clientY);
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    handlePointerUp(e.clientX, e.clientY);
  };

  const handleMouseLeave = () => {
    handlePointerUp();
    setHoverData(null);
  };

  // Determine active candle for OHLC Header
  const activeCandle = (hoverData && hoverData.candle) 
    ? hoverData.candle 
    : candles[candles.length - 1] || { open: 0, high: 0, low: 0, close: 0, volume: 0, time: 0 };

  const activeChangePct = activeCandle.open ? ((activeCandle.close - activeCandle.open) / activeCandle.open) * 100 : 0;
  const isCandleBullish = activeCandle.close >= activeCandle.open;

  const ema5Val = calculateEMA(candles, 5).pop() || currentPrice;
  const ema10Val = calculateEMA(candles, 10).pop() || currentPrice;
  const ema20Val = calculateEMA(candles, 20).pop() || currentPrice;

  return (
    <div 
      ref={containerRef}
      className={`flex-1 flex flex-col bg-[#0b0e11] min-w-0 select-none relative w-full border-r border-white/10 ${
        isFullScreen
          ? `fixed inset-0 z-[90000] w-screen h-screen bg-[#0b0e11] p-1.5 ${isRotated ? 'rotate-90 scale-[1.25] origin-center' : ''}`
          : 'h-full min-h-0 overflow-hidden'
      }`}
    >
      {/* 1. Timeframe & Analysis Toolbar */}
      <div className="h-10 px-2.5 bg-[#0b0e11] border-b border-white/10 flex items-center gap-1.5 text-xs font-sans text-zinc-300 shrink-0 relative z-30 w-full overflow-visible">
        {/* Left Section: Horizontally scrollable timeframe bar */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto no-scrollbar scrollbar-none min-w-0 pr-1 py-1">
          {/* Favorite Timeframe Presets */}
          {activeTimeframeTabs.map((tf) => {
            const isActive = timeframe === tf;
            return (
              <button
                key={tf}
                onClick={() => {
                  soundFx.playClick();
                  onChangeTimeframe(tf);
                }}
                className={`shrink-0 px-2.5 py-1 text-xs cursor-pointer transition-all ${
                  isActive ? 'app-subtab-active' : 'app-subtab-inactive'
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>

        {/* Timeframes Dropdown Selector - Placed outside scrollable to prevent clipping */}
        <div className="relative shrink-0" ref={tfDropdownRef}>
          <button
            onClick={() => {
              soundFx.playClick();
              setIsTfDropdownOpen(!isTfDropdownOpen);
            }}
            className={`px-2 py-1 text-xs cursor-pointer transition-all rounded-lg flex items-center gap-1 border font-sans ${
              isTfDropdownOpen
                ? 'bg-zinc-800 text-zinc-100 border-zinc-600'
                : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10 hover:border-zinc-700'
            }`}
            title="Timeframe Selector"
          >
            <Clock className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <ChevronDown className={`w-3 h-3 text-zinc-400 transition-transform duration-150 ${isTfDropdownOpen ? 'rotate-180 text-zinc-200' : ''}`} />
          </button>

          {isTfDropdownOpen && (
            <div className="absolute top-full left-0 mt-2 z-50 w-72 bg-[#141822] border border-white/10 rounded-2xl p-4 text-xs font-sans text-zinc-200 animate-in fade-in duration-100 max-h-[400px] flex flex-col">
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10 shrink-0">
                <span className="font-bold text-white flex items-center gap-1.5 text-xs">
                  <Clock className="w-3.5 h-3.5 text-[#00c076]" />
                  Select Timeframe
                </span>
                <button
                  onClick={() => setIsTfDropdownOpen(false)}
                  className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Timeframe Categories Grid */}
              <div className="overflow-y-auto py-1 space-y-2.5 text-xs no-scrollbar flex-1">
                {/* Minutes */}
                <div>
                  <div className="text-[9px] uppercase font-bold text-zinc-400 tracking-wider mb-1">Minutes</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['1m', '3m', '5m', '15m', '30m'] as ChartTimeframe[]).map((tf) => {
                      const isFav = favTimeframes.includes(tf);
                      const isActive = timeframe === tf;
                      return (
                        <div 
                          key={tf}
                          className={`flex items-center justify-between px-2 py-1 rounded-lg border transition-all ${
                            isActive 
                              ? 'bg-[#00c076]/20 border-[#00c076] text-[#00c076] font-bold' 
                              : 'bg-white/5 border-white/5 hover:bg-white/10 hover:border-zinc-700 text-zinc-300'
                          }`}
                        >
                          <button
                            onClick={() => {
                              soundFx.playClick();
                              onChangeTimeframe(tf);
                              setIsTfDropdownOpen(false);
                            }}
                            className="flex-1 text-left text-[11px] font-semibold cursor-pointer py-0.5"
                          >
                            {tf}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              soundFx.playClick();
                              setFavTimeframes((prev) => {
                                let updated: ChartTimeframe[];
                                if (prev.includes(tf)) {
                                  if (prev.length <= 1) return prev;
                                  updated = prev.filter((item) => item !== tf);
                                } else {
                                  updated = [...prev, tf];
                                }
                                return ALL_TIMEFRAMES.filter((t) => updated.includes(t));
                              });
                            }}
                            className="p-0.5 cursor-pointer transition-colors text-zinc-500 hover:text-amber-400"
                            title={isFav ? 'Remove from favorite timeframes' : 'Add to favorite timeframes'}
                          >
                            <Star 
                              className={`w-3 h-3 ${
                                isFav ? 'text-amber-400 fill-amber-400' : 'text-zinc-600'
                              }`} 
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Hours */}
                <div>
                  <div className="text-[9px] uppercase font-bold text-zinc-400 tracking-wider mb-1">Hours</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['1h', '2h', '4h'] as ChartTimeframe[]).map((tf) => {
                      const isFav = favTimeframes.includes(tf);
                      const isActive = timeframe === tf;
                      return (
                        <div 
                          key={tf}
                          className={`flex items-center justify-between px-2 py-1 rounded-lg border transition-all ${
                            isActive 
                              ? 'bg-[#00c076]/20 border-[#00c076] text-[#00c076] font-bold' 
                              : 'bg-white/5 border-white/5 hover:bg-white/10 hover:border-zinc-700 text-zinc-300'
                          }`}
                        >
                          <button
                            onClick={() => {
                              soundFx.playClick();
                              onChangeTimeframe(tf);
                              setIsTfDropdownOpen(false);
                            }}
                            className="flex-1 text-left text-[11px] font-semibold cursor-pointer py-0.5"
                          >
                            {tf}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              soundFx.playClick();
                              setFavTimeframes((prev) => {
                                let updated: ChartTimeframe[];
                                if (prev.includes(tf)) {
                                  if (prev.length <= 1) return prev;
                                  updated = prev.filter((item) => item !== tf);
                                } else {
                                  updated = [...prev, tf];
                                }
                                return ALL_TIMEFRAMES.filter((t) => updated.includes(t));
                              });
                            }}
                            className="p-0.5 cursor-pointer transition-colors text-zinc-500 hover:text-amber-400"
                            title={isFav ? 'Remove from favorite timeframes' : 'Add to favorite timeframes'}
                          >
                            <Star 
                              className={`w-3 h-3 ${
                                isFav ? 'text-amber-400 fill-amber-400' : 'text-zinc-600'
                              }`} 
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Days, Weeks & Months */}
                <div>
                  <div className="text-[9px] uppercase font-bold text-zinc-400 tracking-wider mb-1">Days, Weeks & Months</div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['1d', '3d', '1w', '1M'] as ChartTimeframe[]).map((tf) => {
                      const isFav = favTimeframes.includes(tf);
                      const isActive = timeframe === tf;
                      return (
                        <div 
                          key={tf}
                          className={`flex items-center justify-between px-2 py-1 rounded-lg border transition-all ${
                            isActive 
                              ? 'bg-[#00c076]/20 border-[#00c076] text-[#00c076] font-bold' 
                              : 'bg-white/5 border-white/5 hover:bg-white/10 hover:border-zinc-700 text-zinc-300'
                          }`}
                        >
                          <button
                            onClick={() => {
                              soundFx.playClick();
                              onChangeTimeframe(tf);
                              setIsTfDropdownOpen(false);
                            }}
                            className="flex-1 text-left text-[11px] font-semibold cursor-pointer py-0.5"
                          >
                            {tf}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              soundFx.playClick();
                              setFavTimeframes((prev) => {
                                let updated: ChartTimeframe[];
                                if (prev.includes(tf)) {
                                  if (prev.length <= 1) return prev;
                                  updated = prev.filter((item) => item !== tf);
                                } else {
                                  updated = [...prev, tf];
                                }
                                return ALL_TIMEFRAMES.filter((t) => updated.includes(t));
                              });
                            }}
                            className="p-0.5 cursor-pointer transition-colors text-zinc-500 hover:text-amber-400"
                            title={isFav ? 'Remove from favorite timeframes' : 'Add to favorite timeframes'}
                          >
                            <Star 
                              className={`w-3 h-3 ${
                                isFav ? 'text-amber-400 fill-amber-400' : 'text-zinc-600'
                              }`} 
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Separator, chart style & subchart toggles */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="h-4 w-[1px] bg-white/10 mx-0.5 shrink-0" />

          {/* Chart Type Toggle */}
          <button
            onClick={() => {
              soundFx.playClick();
              setChartType(chartType === 'candle' ? 'line' : 'candle');
            }}
            className="shrink-0 p-1 rounded bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
            title="Toggle Chart Style"
          >
            {chartType === 'candle' ? <CandlestickChart className="w-4 h-4 text-[#00c076]" /> : <LineChart className="w-4 h-4 text-[#00c076]" />}
          </button>

          {/* Subchart Switcher: VOL | MACD | RSI */}
          <div className="hidden xs:flex items-center bg-[#181a20] rounded border border-white/10 p-0.5 gap-0.5 shrink-0">
            {(['VOL', 'MACD', 'RSI'] as const).map((sub) => (
              <button
                key={sub}
                onClick={() => {
                  soundFx.playClick();
                  setActiveSubchart(sub);
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                  activeSubchart === sub
                    ? 'bg-[#00c076] text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        </div>

        {/* Right Tools: Zoom Controls + Settings Gear + Fullscreen Mode */}
        <div className="flex items-center gap-1.5 text-zinc-400 shrink-0 ml-auto bg-[#0b0e11] pl-1 relative z-40 overflow-visible">
          <div className="hidden sm:flex items-center bg-[#181a20] rounded border border-white/10 p-0.5 shrink-0">
            <button
              onClick={() => {
                soundFx.playClick();
                setVisibleCount((prev) => Math.max(10, prev - 12));
              }}
              className="p-1 hover:text-[#00c076] transition-colors cursor-pointer"
              title="Zoom In (+)"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                soundFx.playClick();
                setVisibleCount(65);
              }}
              className="text-[10px] px-1.5 font-sans text-[#00c076] font-bold hover:underline cursor-pointer"
              title="Reset Zoom to 65 Candles"
            >
              {visibleCount}
            </button>
            <button
              onClick={() => {
                soundFx.playClick();
                setVisibleCount((prev) => Math.min(candles.length, prev + 12));
              }}
              className="p-1 hover:text-[#00c076] transition-colors cursor-pointer"
              title="Zoom Out (-)"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Settings Gear Dropdown */}
          <div className="relative shrink-0" ref={settingsDropdownRef}>
            <button
              onClick={() => {
                soundFx.playClick();
                setIsSettingsOpen(!isSettingsOpen);
              }}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer border ${
                isSettingsOpen
                  ? 'bg-[#00c076]/20 text-[#00c076] border-[#00c076]/40'
                  : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10 hover:text-[#00c076]'
              }`}
              title="Chart Settings & Display Options"
            >
              <Settings className={`w-4 h-4 text-[#00c076] ${isSettingsOpen ? 'rotate-45' : ''} transition-transform duration-150`} />
            </button>

            {isSettingsOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-64 bg-[#141822] border border-white/10 rounded-2xl p-3 z-50 text-xs font-sans text-zinc-200 animate-in fade-in duration-100">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
                  <span className="font-bold text-white flex items-center gap-1.5 text-xs">
                    <Settings className="w-3.5 h-3.5 text-[#00c076]" />
                    Chart Display Options
                  </span>
                  <button
                    onClick={() => setIsSettingsOpen(false)}
                    className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {isFuturesMode && (
                    <>
                      {/* Open Positions on Chart */}
                      <label className="flex items-center justify-between cursor-pointer group hover:bg-white/5 p-1.5 rounded-lg transition-colors">
                        <span className="text-zinc-300 group-hover:text-white font-medium flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#00c076]" />
                          Open Positions on Chart
                        </span>
                        <input
                          type="checkbox"
                          checked={showPositions}
                          onChange={(e) => {
                            soundFx.playClick();
                            setShowPositions(e.target.checked);
                          }}
                          className="w-3.5 h-3.5 accent-[#00c076] rounded cursor-pointer"
                        />
                      </label>

                      {/* Liquidation Price Line */}
                      <label className="flex items-center justify-between cursor-pointer group hover:bg-white/5 p-1.5 rounded-lg transition-colors">
                        <span className="text-zinc-300 group-hover:text-white font-medium flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-amber-500" />
                          Liquidation Price Line
                        </span>
                        <input
                          type="checkbox"
                          checked={showLiquidation}
                          onChange={(e) => {
                            soundFx.playClick();
                            setShowLiquidation(e.target.checked);
                          }}
                          className="w-3.5 h-3.5 accent-[#00c076] rounded cursor-pointer"
                        />
                      </label>
                    </>
                  )}

                  {/* Live Price Line */}
                  <label className="flex items-center justify-between cursor-pointer group hover:bg-white/5 p-1.5 rounded-lg transition-colors">
                    <span className="text-zinc-300 group-hover:text-white font-medium">
                      Current Price Line
                    </span>
                    <input
                      type="checkbox"
                      checked={showLivePrice}
                      onChange={(e) => {
                        soundFx.playClick();
                        setShowLivePrice(e.target.checked);
                      }}
                      className="w-3.5 h-3.5 accent-[#00c076] rounded cursor-pointer"
                    />
                  </label>

                  {/* Peak High / Low Tags */}
                  <label className="flex items-center justify-between cursor-pointer group hover:bg-white/5 p-1.5 rounded-lg transition-colors">
                    <span className="text-zinc-300 group-hover:text-white font-medium">
                      Peak High / Low Tags
                    </span>
                    <input
                      type="checkbox"
                      checked={showHighLow}
                      onChange={(e) => {
                        soundFx.playClick();
                        setShowHighLow(e.target.checked);
                      }}
                      className="w-3.5 h-3.5 accent-[#00c076] rounded cursor-pointer"
                    />
                  </label>

                  {/* Chart Grid Lines */}
                  <label className="flex items-center justify-between cursor-pointer group hover:bg-white/5 p-1.5 rounded-lg transition-colors">
                    <span className="text-zinc-300 group-hover:text-white font-medium">
                      Chart Grid Lines
                    </span>
                    <input
                      type="checkbox"
                      checked={showGrid}
                      onChange={(e) => {
                        soundFx.playClick();
                        setShowGrid(e.target.checked);
                      }}
                      className="w-3.5 h-3.5 accent-[#00c076] rounded cursor-pointer"
                    />
                  </label>

                  {/* Quick Indicators */}
                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                    <button
                      onClick={() => {
                        soundFx.playClick();
                        setShowEMA(!showEMA);
                      }}
                      className={`flex-1 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        showEMA ? 'bg-[#00c076]/20 text-[#00c076] border-[#00c076]/40' : 'bg-white/5 text-zinc-400 border-white/10'
                      }`}
                    >
                      EMA Indicator
                    </button>
                    <button
                      onClick={() => {
                        soundFx.playClick();
                        setShowBoll(!showBoll);
                      }}
                      className={`flex-1 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        showBoll ? 'bg-[#00c076]/20 text-[#00c076] border-[#00c076]/40' : 'bg-white/5 text-zinc-400 border-white/10'
                      }`}
                    >
                      Bollinger Bands
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Full Screen Horizontal Mode Toggle */}
          <button
            onClick={toggleFullScreen}
            className={`p-1.5 rounded-lg transition-all cursor-pointer border shrink-0 ${
              isFullScreen
                ? 'bg-[#00c076] text-white border-[#00c076] font-bold'
                : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10 hover:text-[#00c076]'
            }`}
            title={isFullScreen ? 'Exit Full Screen' : 'Full Screen Horizontal Mode'}
          >
            {isFullScreen ? (
              <Minimize2 className="w-4 h-4 text-white shrink-0" />
            ) : (
              <Maximize2 className="w-4 h-4 text-[#00c076] shrink-0" />
            )}
          </button>
        </div>
      </div>

      {/* 2. Main Workspace: Left Drawing Tools Rail + Canvas */}
      <div className="flex-1 flex min-h-0 relative w-full bg-[#181a20] overflow-hidden">
        {/* Left Vertical Drawing Toolbar */}
        <div className="w-9 h-full min-h-0 bg-[#181a20] border-r border-white/10 flex flex-col items-center py-1.5 lg:py-2 gap-1.5 lg:gap-2.5 text-zinc-400 shrink-0 overflow-y-auto overflow-x-hidden no-scrollbar">
          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTool('crosshair');
              setDrawingStart(null);
              drawingStartRef.current = null;
              isDrawingDragRef.current = false;
              drawingStartPosRef.current = null;
            }}
            className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              activeTool === 'crosshair' ? 'bg-[#00c076]/20 text-[#00c076]' : 'hover:text-white'
            }`}
            title="Crosshair Tool (Esc)"
          >
            <Move className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTool('line');
              setDrawingStart(null);
              drawingStartRef.current = null;
              isDrawingDragRef.current = false;
              drawingStartPosRef.current = null;
            }}
            className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              activeTool === 'line' ? 'bg-[#00c076]/20 text-[#00c076]' : 'hover:text-white'
            }`}
            title="Trend Line"
          >
            <TrendingUp className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTool('hline');
              setDrawingStart(null);
              drawingStartRef.current = null;
              isDrawingDragRef.current = false;
              drawingStartPosRef.current = null;
            }}
            className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              activeTool === 'hline' ? 'bg-[#00c076]/20 text-[#00c076]' : 'hover:text-white'
            }`}
            title="Horizontal Support/Resistance Line"
          >
            <Minus className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTool('fibo');
              setDrawingStart(null);
              drawingStartRef.current = null;
              isDrawingDragRef.current = false;
              drawingStartPosRef.current = null;
            }}
            className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              activeTool === 'fibo' ? 'bg-[#00c076]/20 text-[#00c076]' : 'hover:text-white'
            }`}
            title="Fibonacci Retracement"
          >
            <Activity className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTool('box');
              setDrawingStart(null);
              drawingStartRef.current = null;
              isDrawingDragRef.current = false;
              drawingStartPosRef.current = null;
            }}
            className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              activeTool === 'box' ? 'bg-[#00c076]/20 text-[#00c076]' : 'hover:text-white'
            }`}
            title="Support/Resistance Zone Box"
          >
            <Square className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTool('text');
              setDrawingStart(null);
              drawingStartRef.current = null;
              isDrawingDragRef.current = false;
              drawingStartPosRef.current = null;
            }}
            className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              activeTool === 'text' ? 'bg-[#00c076]/20 text-[#00c076]' : 'hover:text-white'
            }`}
            title="Text Note"
          >
            <Type className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTool('ruler');
              setDrawingStart(null);
              drawingStartRef.current = null;
              isDrawingDragRef.current = false;
              drawingStartPosRef.current = null;
            }}
            className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              activeTool === 'ruler' ? 'bg-[#00c076]/20 text-[#00c076]' : 'hover:text-white'
            }`}
            title="Measure Ruler"
          >
            <Ruler className="w-4 h-4" />
          </button>

          <div className="h-[1px] w-5 bg-white/10 my-0.5 lg:my-1 shrink-0" />

          {/* Indicators in Trading Tools */}
          <button
            onClick={() => {
              soundFx.playClick();
              setShowEMA(!showEMA);
            }}
            className={`w-6 h-6 lg:w-7 lg:h-7 flex items-center justify-center rounded text-[9px] lg:text-[10px] font-black cursor-pointer transition-colors shrink-0 ${
              showEMA ? 'bg-[#00c076]/25 text-[#00c076] border border-[#00c076]/40' : 'hover:text-white hover:bg-white/5 text-zinc-400 border border-transparent'
            }`}
            title="Toggle EMA Indicator"
          >
            EMA
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setShowBoll(!showBoll);
            }}
            className={`w-6 h-6 lg:w-7 lg:h-7 flex items-center justify-center rounded text-[9px] lg:text-[10px] font-black cursor-pointer transition-colors shrink-0 ${
              showBoll ? 'bg-[#00c076]/25 text-[#00c076] border border-[#00c076]/40' : 'hover:text-white hover:bg-white/5 text-zinc-400 border border-transparent'
            }`}
            title="Toggle Bollinger Bands"
          >
            BOLL
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              if (onOpenAiAnalyst) onOpenAiAnalyst();
            }}
            className="w-6 h-6 lg:w-7 lg:h-7 flex items-center justify-center rounded cursor-pointer transition-colors shrink-0 bg-[#00c076]/15 hover:bg-[#00c076]/25 text-[#00c076] border border-[#00c076]/35 shadow-sm"
            title="AI Technical Analyst"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#00c076]" />
          </button>

          <div className="mt-auto pt-1 flex flex-col items-center gap-1.5 lg:gap-2 pb-0.5 shrink-0">
            {drawings.length > 0 && (
              <span className="text-[9px] font-mono font-bold text-[#00c076] bg-[#00c076]/10 px-1 py-0.5 rounded" title={`${drawings.length} Active Drawings`}>
                {drawings.length}
              </span>
            )}

            <button
              onClick={() => {
                soundFx.playClick();
                setDrawings((prev) => prev.slice(0, -1));
                setDrawingStart(null);
                drawingStartRef.current = null;
              }}
              disabled={drawings.length === 0}
              className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
                drawings.length > 0 ? 'hover:text-amber-400 text-zinc-400' : 'text-zinc-600 opacity-40 cursor-not-allowed'
              }`}
              title={`Undo Last Drawing (${drawings.length})`}
            >
              <Undo2 className="w-4 h-4" />
            </button>

            {(scrollOffset !== 0 || verticalPanOffset !== 0) && (
              <button
                onClick={() => {
                  soundFx.playClick();
                  setScrollOffset(0);
                  setVerticalPanOffset(0);
                }}
                className="p-1 lg:p-1.5 rounded transition-colors cursor-pointer bg-[#00c076]/20 text-[#00c076] hover:bg-[#00c076]/30 flex items-center justify-center shrink-0 border border-[#00c076]/30"
                title="Recenter Chart View"
              >
                <Move className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={() => {
                soundFx.playClick();
                setDrawings([]);
                setDrawingStart(null);
                drawingStartRef.current = null;
                setActiveTool('crosshair');
              }}
              disabled={drawings.length === 0}
              className={`p-1 lg:p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
                drawings.length > 0 ? 'hover:text-rose-400 text-zinc-400' : 'text-zinc-600 opacity-40 cursor-not-allowed'
              }`}
              title="Clear All Drawings"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Interactive Canvas Area */}
        <div
          ref={canvasBoxRef}
          className="flex-1 relative w-full h-full min-h-0 overflow-hidden"
        >
          {/* Active Drawing Tool Guidance Banner */}
          {activeTool !== 'crosshair' && (
            <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-2 bg-[#181a20]/95 backdrop-blur border border-[#00c076]/50 text-white px-3 py-1 rounded-full text-[11px] font-medium animate-in fade-in duration-150">
              <span className="w-2 h-2 rounded-full bg-[#00c076] shrink-0" />
              <span className="text-zinc-200">
                {activeTool === 'line' && (drawingStart ? 'Click or release at end point to complete Trend Line' : 'Click or drag starting point for Trend Line')}
                {activeTool === 'hline' && 'Click anywhere on chart to place Horizontal S/R line'}
                {activeTool === 'fibo' && (drawingStart ? 'Click or release to anchor Fibonacci Retracement' : 'Click or drag swing high/low to start Fib')}
                {activeTool === 'box' && (drawingStart ? 'Click or release opposite corner to mark Zone' : 'Click or drag to start Support/Resistance Box')}
                {activeTool === 'text' && 'Click anywhere on chart to place custom note'}
                {activeTool === 'ruler' && (drawingStart ? 'Click or release to complete measurement' : 'Click or drag to measure price & bars')}
              </span>
              <button
                onClick={() => {
                  soundFx.playClick();
                  setActiveTool('crosshair');
                  setDrawingStart(null);
                  drawingStartRef.current = null;
                  isDrawingDragRef.current = false;
                  drawingStartPosRef.current = null;
                }}
                className="ml-1 p-0.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                title="Exit Tool (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            onDoubleClick={handleCanvasDoubleClick}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
            className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
          />

          {/* Inline Text Annotation Popover (replaces window.prompt) */}
          {pendingTextNote && (
            <div
              className="absolute inset-0 z-40 bg-black/50 flex items-center justify-center p-4"
              onClick={() => setPendingTextNote(null)}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const text = pendingTextNote.value.trim() || 'Note';
                  setDrawings((prev) => [
                    ...prev,
                    {
                      id: `drw-${Date.now()}`,
                      type: 'text',
                      points: [pendingTextNote.point],
                      text,
                    },
                  ]);
                  setPendingTextNote(null);
                  setActiveTool('crosshair');
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xs bg-[#181a20] border border-white/15 rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs font-bold text-white">
                  <span>Add Chart Note</span>
                  <button
                    type="button"
                    onClick={() => setPendingTextNote(null)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  autoFocus
                  value={pendingTextNote.value}
                  onChange={(e) =>
                    setPendingTextNote((prev) => (prev ? { ...prev, value: e.target.value } : null))
                  }
                  placeholder="Enter support / resistance note..."
                  className="w-full bg-[#12141a] border border-white/10 focus:border-[#00c076] rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingTextNote(null)}
                    className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-lg bg-[#00c076] text-black text-xs font-bold cursor-pointer hover:bg-[#00d684]"
                  >
                    Add Note
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Chart Loading Indicator: keeps the right price bar & bottom time bar uncovered */}
          {isLoading && candles.length === 0 ? (
            <div className="absolute top-0 left-0 right-[70px] bottom-[35px] z-20 bg-[#0d1117]/75 flex items-center justify-center pointer-events-none">
              <div className="w-8 h-8 rounded-full border-2 border-[#00c076]/20 border-t-[#00c076] animate-spin" />
            </div>
          ) : isLoading ? (
            <div className="absolute top-2.5 left-2.5 z-20 pointer-events-none flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#181a20]/90 border border-white/10">
              <div className="w-3.5 h-3.5 rounded-full border-2 border-[#00c076]/25 border-t-[#00c076] animate-spin" />
              <span className="text-[10px] font-semibold text-zinc-300">Updating</span>
            </div>
          ) : null}

          {/* Binance Floating Quick Zoom & Reset Overlay Pill (Zoom buttons hidden on mobile where pinch-to-zoom is active) */}
          <div
            className={`absolute bottom-10 right-[78px] z-20 pointer-events-auto items-center gap-1 bg-[#181a20] border border-white/10 rounded-lg p-1 text-xs font-sans ${
              scrollOffset !== 0 || verticalPanOffset !== 0 || priceScaleRatio !== 1.0 || visibleCount !== 75
                ? 'flex'
                : 'hidden lg:flex'
            }`}
          >
            <button
              onClick={() => {
                soundFx.playClick();
                setVisibleCount((prev) => Math.min(candles.length || 250, prev + 12));
              }}
              className="hidden lg:flex w-6 h-6 items-center justify-center rounded hover:bg-white/10 text-zinc-300 hover:text-white font-bold transition-colors cursor-pointer"
              title="Zoom Out (-)"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                soundFx.playClick();
                setVisibleCount((prev) => Math.max(10, prev - 12));
              }}
              className="hidden lg:flex w-6 h-6 items-center justify-center rounded hover:bg-white/10 text-zinc-300 hover:text-white font-bold transition-colors cursor-pointer"
              title="Zoom In (+)"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            {(scrollOffset !== 0 || verticalPanOffset !== 0 || priceScaleRatio !== 1.0 || visibleCount !== 75) && (
              <button
                onClick={() => {
                  soundFx.playClick();
                  setScrollOffset(0);
                  setVerticalPanOffset(0);
                  setPriceScaleRatio(1.0);
                  setVisibleCount(75);
                }}
                className="px-2 py-1 bg-[#00c076] text-white font-extrabold text-[10px] rounded hover:bg-[#00d080] transition-colors cursor-pointer flex items-center gap-1 lg:ml-0.5"
                title="Reset Chart Scale & Recenter (Double Click Canvas)"
              >
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
