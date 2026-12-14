import React, { useMemo, useRef, useState } from 'react';
import {
  evaluateFilterMagnitude,
  FilterType,
  SpectrumMode,
  SpectrumStem,
} from '../dsp/samplingEngine';

interface StemSpectrumPlotProps {
  title: string;
  subtitle: string;
  stems: SpectrumStem[];
  mode: SpectrumMode;
  maxFreq: number;
  fs: number;
  fc: number;
  filterType?: FilterType;
  filterOrder?: number;
  maxAmp: number;
  showNyquist?: boolean;
  showLpfBand?: boolean;
  stageType: 'analog' | 'sampled' | 'recovered';
  linkedFreq: number | null;
  onHoverFreq: (freq: number | null) => void;
  isDark: boolean;
  lang: 'en' | 'fr';
  envelopePoints?: Array<{ freq: number; amp: number }>;
}

const SVG_W = 920;
const SVG_H = 224;
const PAD_L = 54;
const PAD_R = 32;
const PAD_T = 26;
const PAD_B = 34;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

function formatFreqShort(hz: number): string {
  if (hz === 0) return '0';
  const abs = Math.abs(hz);
  if (abs >= 1000) {
    const k = hz / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${hz}`;
}

export const StemSpectrumPlot: React.FC<StemSpectrumPlotProps> = ({
  title,
  subtitle,
  stems,
  mode,
  maxFreq,
  fs,
  fc,
  filterType = 'ideal',
  filterOrder = 4,
  maxAmp,
  showNyquist = false,
  showLpfBand = false,
  stageType,
  linkedFreq,
  onHoverFreq,
  isDark,
  lang,
  envelopePoints,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pointerFreq, setPointerFreq] = useState<number | null>(null);
  const [activeStem, setActiveStem] = useState<SpectrumStem | null>(null);
  const [pinnedFreq, setPinnedFreq] = useState<number | null>(null);

  const minFreq = mode === 'bilateral' ? -maxFreq : 0;
  const freqSpan = maxFreq - minFreq;
  const yMax = Math.max(maxAmp, 1);

  const xOf = (f: number) => PAD_L + ((f - minFreq) / freqSpan) * PLOT_W;
  const yOf = (a: number) => PAD_T + PLOT_H - (a / yMax) * PLOT_H;
  const baseY = yOf(0);

  // Proportion arrowhead size cleanly when dense harmonics are close together
  const { arrowHalfW, arrowH } = useMemo(() => {
    if (stems.length < 2) {
      return { arrowHalfW: 4.5, arrowH: 9 };
    }
    let minDx = Infinity;
    for (let i = 1; i < stems.length; i++) {
      const dx = Math.abs(xOf(stems[i].freq) - xOf(stems[i - 1].freq));
      if (dx > 0.25 && dx < minDx) {
        minDx = dx;
      }
    }
    if (!Number.isFinite(minDx) || minDx >= 18) {
      return { arrowHalfW: 4.5, arrowH: 9 };
    }
    const clampedHalf = Math.max(2.1, Math.min(4.5, minDx * 0.36));
    const clampedH = Math.max(5.5, Math.min(9, clampedHalf * 2));
    return { arrowHalfW: clampedHalf, arrowH: clampedH };
  }, [stems, minFreq, freqSpan]);

  const xTicks = useMemo(() => {
    const step = maxFreq <= 10000 ? 2000 : maxFreq <= 20000 ? 5000 : 10000;
    const ticks: number[] = [];
    const start = Math.ceil(minFreq / step) * step;
    for (let f = start; f <= maxFreq; f += step) {
      ticks.push(f);
    }
    return ticks;
  }, [minFreq, maxFreq]);

  const yTicks = useMemo(() => {
    const count = 4;
    const ticks: number[] = [];
    for (let i = 0; i <= count; i++) {
      ticks.push(Math.round(((yMax * i) / count) * 100) / 100);
    }
    return ticks;
  }, [yMax]);

  // Filter response |H(f)| overlay path (scaled to full plot height: 1.0 -> yMax)
  const { filterLinePath, filterAreaPath } = useMemo(() => {
    if (!showLpfBand) {
      return { filterLinePath: '', filterAreaPath: '' };
    }
    const samples = 240;
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= samples; i++) {
      const f = minFreq + (i / samples) * freqSpan;
      const gain = evaluateFilterMagnitude(f, fc, filterType, filterOrder);
      const x = xOf(f);
      const y = yOf(gain * yMax);
      pts.push({ x, y });
    }
    const line = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(' ');
    const area = `${line} L ${xOf(maxFreq).toFixed(2)} ${baseY.toFixed(2)} L ${xOf(minFreq).toFixed(2)} ${baseY.toFixed(2)} Z`;
    return { filterLinePath: line, filterAreaPath: area };
  }, [showLpfBand, minFreq, maxFreq, freqSpan, fc, filterType, filterOrder, yMax, baseY]);

  const envelopePath = useMemo(() => {
    if (!envelopePoints || envelopePoints.length === 0) return '';
    return envelopePoints
      .filter((pt) => pt.freq >= minFreq && pt.freq <= maxFreq)
      .map(
        (pt, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xOf(pt.freq).toFixed(2)} ${yOf(
            Math.min(yMax, pt.amp)
          ).toFixed(2)}`
      )
      .join(' ');
  }, [envelopePoints, minFreq, maxFreq, yMax]);

  const resolveCursor = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * SVG_W;
    if (relX < PAD_L || relX > SVG_W - PAD_R) {
      return null;
    }

    const freqAtCursor = minFreq + ((relX - PAD_L) / PLOT_W) * freqSpan;
    const snapThreshold = freqSpan * 0.025;
    let closest: SpectrumStem | null = null;
    let minDist = Infinity;
    for (const stem of stems) {
      const dist = Math.abs(stem.freq - freqAtCursor);
      if (dist < snapThreshold && dist < minDist) {
        minDist = dist;
        closest = stem;
      }
    }
    return { freqAtCursor: Math.round(freqAtCursor), closest };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const res = resolveCursor(e.clientX);
    if (!res) {
      setPointerFreq(null);
      setActiveStem(null);
      onHoverFreq(pinnedFreq);
      return;
    }
    setPointerFreq(res.freqAtCursor);
    setActiveStem(res.closest);
    onHoverFreq(res.closest ? res.closest.freq : res.freqAtCursor);
  };

  const handlePointerLeave = () => {
    setPointerFreq(null);
    setActiveStem(null);
    onHoverFreq(pinnedFreq);
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const res = resolveCursor(e.clientX);
    if (res?.closest) {
      const next = pinnedFreq === res.closest.freq ? null : res.closest.freq;
      setPinnedFreq(next);
      onHoverFreq(next);
    } else {
      setPinnedFreq(null);
      onHoverFreq(null);
    }
  };

  const nyquist = fs / 2;
  const nyqLeft = mode === 'bilateral' ? Math.max(minFreq, -nyquist) : 0;
  const nyqRight = Math.min(maxFreq, nyquist);

  const targetFreq = pinnedFreq !== null ? pinnedFreq : linkedFreq;
  const matchedStem =
    targetFreq !== null
      ? stems.find((s) => Math.abs(s.freq - targetFreq) < 1e-3) ?? null
      : null;
  const highlightedStem: SpectrumStem | null = activeStem ? activeStem : matchedStem;

  const gridStroke = isDark ? '#1e293b' : '#f1f5f9';
  const zeroLineStroke = isDark ? '#475569' : '#94a3b8';
  const centerAxisStroke = isDark ? '#334155' : '#cbd5e1';
  const tickTextFill = isDark ? '#94a3b8' : '#64748b';
  const valueLabelFill = isDark ? '#f8fafc' : '#0f172a';
  const crosshairStroke = isDark ? '#e2e8f0' : '#0f172a';
  const ringBg = isDark ? '#0f172a' : '#ffffff';
  const filterColor = isDark ? '#34d399' : '#059669';

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden transition-colors">
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
            {title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {subtitle}
          </p>
        </div>

        <div className="font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded px-2.5 py-1 min-h-[28px] flex items-center gap-2 shrink-0 max-w-full overflow-x-auto">
          {highlightedStem ? (
            <>
              <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                f = {highlightedStem.freq > 0 ? `+${highlightedStem.freq}` : highlightedStem.freq} Hz
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="whitespace-nowrap">A = {highlightedStem.amp.toFixed(3)}</span>
              {highlightedStem.contributors.length > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <span
                    className={`whitespace-nowrap ${
                      highlightedStem.isAlias
                        ? 'text-rose-700 dark:text-rose-400 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {highlightedStem.contributors
                      .map((c) =>
                        c.sourceFreq === 0
                          ? `DC (k=${c.replicaK})`
                          : `k=${c.replicaK >= 0 ? `+${c.replicaK}` : c.replicaK} (${c.sourceFreq} Hz)`
                      )
                      .join(', ')}
                  </span>
                </>
              )}
            </>
          ) : pointerFreq !== null ? (
            <span>
              {lang === 'fr' ? 'Curseur' : 'Probe'}: {pointerFreq} Hz
              {showLpfBand &&
                ` · |H|=${evaluateFilterMagnitude(
                  pointerFreq,
                  fc,
                  filterType,
                  filterOrder
                ).toFixed(2)}`}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500">
              {lang === 'fr'
                ? 'Survoler ou cliquer sur une flèche pour inspecter'
                : 'Hover or tap arrows to inspect frequency & replica'}
            </span>
          )}
        </div>
      </div>

      <div className="px-2 py-2">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block cursor-crosshair select-none touch-pan-y"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onClick={handleClick}
          role="img"
          aria-label={title}
        >
          {/* Shaded Nyquist band */}
          {showNyquist && nyqRight > nyqLeft && (
            <g>
              <rect
                x={xOf(nyqLeft)}
                y={PAD_T}
                width={xOf(nyqRight) - xOf(nyqLeft)}
                height={PLOT_H}
                fill={isDark ? '#38bdf8' : '#0284c7'}
                fillOpacity={isDark ? 0.08 : 0.05}
              />
              {mode === 'bilateral' && -nyquist >= minFreq && (
                <line
                  x1={xOf(-nyquist)}
                  y1={PAD_T}
                  x2={xOf(-nyquist)}
                  y2={baseY}
                  stroke={isDark ? '#38bdf8' : '#0284c7'}
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  opacity={0.75}
                />
              )}
              {nyquist <= maxFreq && (
                <>
                  <line
                    x1={xOf(nyquist)}
                    y1={PAD_T}
                    x2={xOf(nyquist)}
                    y2={baseY}
                    stroke={isDark ? '#38bdf8' : '#0284c7'}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                    opacity={0.75}
                  />
                  <text
                    x={xOf(nyquist) + 4}
                    y={PAD_T + 11}
                    fill={isDark ? '#38bdf8' : '#0369a1'}
                    className="font-mono text-[10px]"
                  >
                    fₛ/2 = {formatFreqShort(nyquist)}
                  </text>
                </>
              )}
            </g>
          )}

          {/* Filter response |H(f)| overlay */}
          {showLpfBand && filterLinePath && (
            <g>
              <path d={filterAreaPath} fill={filterColor} fillOpacity={isDark ? 0.09 : 0.06} />
              <path
                d={filterLinePath}
                fill="none"
                stroke={filterColor}
                strokeWidth={1.6}
                strokeDasharray={filterType === 'ideal' ? '5 3' : undefined}
                opacity={0.9}
              />
              {fc <= maxFreq && (
                <>
                  <line
                    x1={xOf(fc)}
                    y1={PAD_T}
                    x2={xOf(fc)}
                    y2={baseY}
                    stroke={filterColor}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.6}
                  />
                  <text
                    x={Math.min(SVG_W - PAD_R - 95, xOf(fc) + 5)}
                    y={PAD_T + 11}
                    fill={filterColor}
                    className="font-mono text-[10px]"
                  >
                    |H(f)| fc={formatFreqShort(fc)} (N={filterOrder})
                  </text>
                </>
              )}
              <text
                x={SVG_W - PAD_R + 4}
                y={PAD_T + 4}
                fill={filterColor}
                className="font-mono text-[9px]"
              >
                1.0
              </text>
              <text
                x={SVG_W - PAD_R + 4}
                y={baseY}
                fill={filterColor}
                className="font-mono text-[9px]"
              >
                0
              </text>
            </g>
          )}

          {/* Horizontal Y gridlines */}
          {yTicks.map((tick) => {
            const y = yOf(tick);
            return (
              <g key={`y-${tick}`}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={SVG_W - PAD_R}
                  y2={y}
                  stroke={tick === 0 ? zeroLineStroke : gridStroke}
                  strokeWidth={tick === 0 ? 1.25 : 1}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill={tickTextFill}
                  className="font-mono text-[10px]"
                >
                  {tick.toFixed(tick % 1 === 0 ? 0 : 1)}
                </text>
              </g>
            );
          })}

          {/* Vertical X gridlines */}
          {xTicks.map((tick) => {
            const x = xOf(tick);
            return (
              <g key={`x-${tick}`}>
                <line
                  x1={x}
                  y1={PAD_T}
                  x2={x}
                  y2={baseY}
                  stroke={tick === 0 ? centerAxisStroke : gridStroke}
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={SVG_H - 12}
                  textAnchor="middle"
                  fill={tickTextFill}
                  className="font-mono text-[10px]"
                >
                  {formatFreqShort(tick)}
                </text>
              </g>
            );
          })}

          {/* Y axis label */}
          <text
            x={14}
            y={PAD_T + PLOT_H / 2}
            textAnchor="middle"
            transform={`rotate(-90, 14, ${PAD_T + PLOT_H / 2})`}
            fill={tickTextFill}
            className="font-sans text-[10px] font-medium"
          >
            Amplitude
          </text>

          {/* X axis unit */}
          <text
            x={SVG_W - PAD_R}
            y={SVG_H - 12}
            textAnchor="end"
            fill={tickTextFill}
            className="font-mono text-[10px]"
          >
            Hz
          </text>

          {/* Optional continuous FFT envelope (for Microphone Live input) */}
          {envelopePath && (
            <path
              d={envelopePath}
              fill="none"
              stroke={isDark ? '#38bdf8' : '#2563eb'}
              strokeWidth={1.25}
              opacity={0.45}
            />
          )}

          {/* Linked crosshair guide */}
          {linkedFreq !== null && linkedFreq >= minFreq && linkedFreq <= maxFreq && (
            <line
              x1={xOf(linkedFreq)}
              y1={PAD_T}
              x2={xOf(linkedFreq)}
              y2={baseY}
              stroke={crosshairStroke}
              strokeWidth={1}
              strokeDasharray="2 2"
              opacity={0.4}
            />
          )}

          {/* Upward Arrow Impulse Stems */}
          {stems.map((stem) => {
            const x = xOf(stem.freq);
            const yTip = yOf(Math.min(yMax, stem.amp));
            const stemHeightPx = baseY - yTip;
            if (stemHeightPx <= 1) return null;

            const isHighlighted =
              highlightedStem !== null && Math.abs(highlightedStem.freq - stem.freq) < 1e-3;

            let stemColor = isDark ? '#38bdf8' : '#2563eb';
            if (stageType === 'analog') {
              stemColor = stem.exceedsNyquist
                ? isDark
                  ? '#fb7185'
                  : '#dc2626'
                : isDark
                ? '#38bdf8'
                : '#2563eb';
            } else if (stageType === 'sampled') {
              if (stem.isAlias) {
                stemColor = isDark ? '#fb7185' : '#dc2626';
              } else if (stem.isBaseband) {
                stemColor = isDark ? '#38bdf8' : '#2563eb';
              } else {
                stemColor = '#64748b';
              }
            } else {
              stemColor = stem.isAlias
                ? isDark
                  ? '#fb7185'
                  : '#dc2626'
                : isDark
                ? '#38bdf8'
                : '#2563eb';
            }

            const effH = Math.min(arrowH * (isHighlighted ? 1.2 : 1), Math.max(4, stemHeightPx - 1));
            const effHW = arrowHalfW * (isHighlighted ? 1.2 : 1);
            const yBaseOfHead = yTip + effH;
            const arrowPoints = `${x.toFixed(2)},${yTip.toFixed(2)} ${(x - effHW).toFixed(2)},${yBaseOfHead.toFixed(2)} ${(x + effHW).toFixed(2)},${yBaseOfHead.toFixed(2)}`;

            return (
              <g key={`${stageType}-${stem.freq}`}>
                {isHighlighted && (
                  <circle cx={x} cy={yTip + effH * 0.4} r={10} fill={stemColor} fillOpacity={0.16} />
                )}
                {/* Vertical shaft ending cleanly at arrowhead base */}
                <line
                  x1={x}
                  y1={baseY}
                  x2={x}
                  y2={yBaseOfHead - 0.5}
                  stroke={stemColor}
                  strokeWidth={isHighlighted ? 2.4 : Math.max(1.3, arrowHalfW * 0.42)}
                />
                {/* Upward Arrowhead */}
                {stem.isAlias ? (
                  <g>
                    <polygon
                      points={arrowPoints}
                      fill={ringBg}
                      stroke={stemColor}
                      strokeWidth={1.6}
                      strokeLinejoin="round"
                    />
                    <circle cx={x} cy={yTip + effH * 0.65} r={1.3} fill={stemColor} />
                  </g>
                ) : (
                  <polygon
                    points={arrowPoints}
                    fill={stemColor}
                    stroke={stemColor}
                    strokeWidth={0.75}
                    strokeLinejoin="round"
                  />
                )}

                {isHighlighted && (
                  <text
                    x={x}
                    y={Math.max(PAD_T + 10, yTip - 7)}
                    textAnchor="middle"
                    fill={valueLabelFill}
                    className="font-mono text-[10px] font-semibold"
                  >
                    {stem.amp.toFixed(2)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};
