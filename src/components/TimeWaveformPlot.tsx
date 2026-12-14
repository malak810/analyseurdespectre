import React, { useMemo, useRef, useState } from 'react';
import { SamplePoint, TimeSeriesPoint } from '../dsp/samplingEngine';

interface TimeWaveformPlotProps {
  curve: TimeSeriesPoint[];
  samples: SamplePoint[];
  hasReconstructionError: boolean;
  durationMs: number;
  onDurationChange: (ms: number) => void;
  isDark: boolean;
  lang: 'en' | 'fr';
}

const SVG_W = 920;
const SVG_H = 230;
const PAD_L = 54;
const PAD_R = 24;
const PAD_T = 24;
const PAD_B = 34;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

export const TimeWaveformPlot: React.FC<TimeWaveformPlotProps> = ({
  curve,
  samples,
  hasReconstructionError,
  durationMs,
  onDurationChange,
  isDark,
  lang,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverPoint, setHoverPoint] = useState<TimeSeriesPoint | null>(null);

  const { yMin, yMax } = useMemo(() => {
    let min = -1;
    let max = 1;
    for (const pt of curve) {
      if (pt.original < min) min = pt.original;
      if (pt.reconstructed < min) min = pt.reconstructed;
      if (pt.original > max) max = pt.original;
      if (pt.reconstructed > max) max = pt.reconstructed;
    }
    const pad = Math.max(0.5, (max - min) * 0.14);
    return { yMin: min - pad, yMax: max + pad };
  }, [curve]);

  const xOf = (tMs: number) => PAD_L + (tMs / durationMs) * PLOT_W;
  const yOf = (val: number) => PAD_T + PLOT_H - ((val - yMin) / (yMax - yMin)) * PLOT_H;

  const originalPath = useMemo(() => {
    return curve
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(pt.tMs).toFixed(2)} ${yOf(pt.original).toFixed(2)}`)
      .join(' ');
  }, [curve, durationMs, yMin, yMax]);

  const reconstructedPath = useMemo(() => {
    return curve
      .map(
        (pt, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xOf(pt.tMs).toFixed(2)} ${yOf(pt.reconstructed).toFixed(2)}`
      )
      .join(' ');
  }, [curve, durationMs, yMin, yMax]);

  const yTicks = useMemo(() => {
    const ticks: number[] = [];
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      ticks.push(yMin + ((yMax - yMin) * i) / steps);
    }
    return ticks;
  }, [yMin, yMax]);

  const xTicks = useMemo(() => {
    const steps = 5;
    const ticks: number[] = [];
    for (let i = 0; i <= steps; i++) {
      ticks.push((durationMs * i) / steps);
    }
    return ticks;
  }, [durationMs]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || curve.length === 0) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    if (relX < PAD_L || relX > SVG_W - PAD_R) {
      setHoverPoint(null);
      return;
    }
    const tMs = ((relX - PAD_L) / PLOT_W) * durationMs;
    const idx = Math.min(
      curve.length - 1,
      Math.max(0, Math.round((tMs / durationMs) * (curve.length - 1)))
    );
    setHoverPoint(curve[idx]);
  };

  const gridStroke = isDark ? '#1e293b' : '#f1f5f9';
  const zeroStroke = isDark ? '#334155' : '#cbd5e1';
  const tickFill = isDark ? '#94a3b8' : '#64748b';
  const origStroke = isDark ? '#38bdf8' : '#2563eb';
  const recStroke = hasReconstructionError
    ? isDark
      ? '#fbbf24'
      : '#d97706'
    : isDark
    ? '#34d399'
    : '#059669';
  const sampleDotFill = isDark ? '#f8fafc' : '#0f172a';
  const sampleDotStroke = isDark ? '#0f172a' : '#ffffff';

  return (
    <section
      id="time-waveform"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden transition-colors"
    >
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'fr'
              ? 'Domaine temporel : Échantillonnage & Reconstruction x(t) vs x̂(t)'
              : 'Time-Domain Sampling & LPF Reconstruction x(t) vs x̂(t)'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {hasReconstructionError
              ? lang === 'fr'
                ? '▲ Le repliement (aliasing) ou la coupure modifie le signal reconstruit passant par les mêmes échantillons.'
                : '▲ Aliasing or cutoff truncation alters the reconstructed waveform through the same ADC samples.'
              : lang === 'fr'
              ? '● Reconstruction exacte : le signal filtré coïncide parfaitement avec le signal analogique original.'
              : '● Exact Whittaker–Shannon recovery: reconstructed waveform matches the original analog signal.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
          {[1, 2, 4].map((ms) => (
            <button
              key={ms}
              type="button"
              onClick={() => onDurationChange(ms)}
              className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                durationMs === ms
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {ms} ms
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 pt-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-blue-600 dark:bg-sky-400 inline-block" />
            {lang === 'fr' ? 'Signal original x(t)' : 'Original x(t)'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-slate-900 dark:bg-slate-100 inline-block" />
            {lang === 'fr' ? 'Échantillons x[nTₛ]' : 'Sampled x[nTₛ]'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-4 h-0.5 border-t-2 border-dashed inline-block ${
                hasReconstructionError
                  ? 'border-amber-600 dark:border-amber-400'
                  : 'border-emerald-600 dark:border-emerald-400'
              }`}
            />
            {lang === 'fr' ? 'Reconstruit x̂(t)' : 'Recovered x̂(t)'}
          </span>
        </div>

        <div className="font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200">
          {hoverPoint ? (
            <span>
              t = {hoverPoint.tMs.toFixed(3)} ms · x(t) = {hoverPoint.original.toFixed(2)} · x̂(t) ={' '}
              {hoverPoint.reconstructed.toFixed(2)}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500">
              {lang === 'fr'
                ? 'Survoler la courbe pour mesurer l’amplitude instantanée'
                : 'Hover waveform to probe instantaneous amplitude'}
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
          onPointerLeave={() => setHoverPoint(null)}
          role="img"
          aria-label="Time-domain original and reconstructed waveform"
        >
          {/* Y Grid */}
          {yTicks.map((tick, i) => {
            const y = yOf(tick);
            return (
              <g key={`ty-${i}`}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={SVG_W - PAD_R}
                  y2={y}
                  stroke={gridStroke}
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill={tickFill}
                  className="font-mono text-[10px]"
                >
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Zero line */}
          {yMin < 0 && yMax > 0 && (
            <line
              x1={PAD_L}
              y1={yOf(0)}
              x2={SVG_W - PAD_R}
              y2={yOf(0)}
              stroke={zeroStroke}
              strokeWidth={1}
            />
          )}

          {/* X Grid */}
          {xTicks.map((tick, i) => {
            const x = xOf(tick);
            return (
              <g key={`tx-${i}`}>
                <line
                  x1={x}
                  y1={PAD_T}
                  x2={x}
                  y2={SVG_H - PAD_B}
                  stroke={gridStroke}
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={SVG_H - 12}
                  textAnchor="middle"
                  fill={tickFill}
                  className="font-mono text-[10px]"
                >
                  {tick.toFixed(2)}
                </text>
              </g>
            );
          })}

          <text
            x={SVG_W - PAD_R}
            y={SVG_H - 12}
            textAnchor="end"
            fill={tickFill}
            className="font-mono text-[10px]"
          >
            ms
          </text>

          {/* Original Signal */}
          <path d={originalPath} fill="none" stroke={origStroke} strokeWidth={2} />

          {/* Reconstructed Signal */}
          <path
            d={reconstructedPath}
            fill="none"
            stroke={recStroke}
            strokeWidth={2}
            strokeDasharray="6 4"
          />

          {/* Sample impulses */}
          {samples.map((s) => (
            <g key={`s-${s.n}`}>
              <line
                x1={xOf(s.tMs)}
                y1={yOf(0)}
                x2={xOf(s.tMs)}
                y2={yOf(s.value)}
                stroke={sampleDotFill}
                strokeWidth={1}
                opacity={0.25}
              />
              <circle
                cx={xOf(s.tMs)}
                cy={yOf(s.value)}
                r={3.5}
                fill={sampleDotFill}
                stroke={sampleDotStroke}
                strokeWidth={1.25}
              />
            </g>
          ))}

          {/* Hover cursor */}
          {hoverPoint && (
            <g>
              <line
                x1={xOf(hoverPoint.tMs)}
                y1={PAD_T}
                x2={xOf(hoverPoint.tMs)}
                y2={SVG_H - PAD_B}
                stroke={sampleDotFill}
                strokeWidth={1}
                strokeDasharray="2 2"
                opacity={0.45}
              />
              <circle cx={xOf(hoverPoint.tMs)} cy={yOf(hoverPoint.original)} r={4} fill={origStroke} />
              <circle
                cx={xOf(hoverPoint.tMs)}
                cy={yOf(hoverPoint.reconstructed)}
                r={4}
                fill={recStroke}
              />
            </g>
          )}
        </svg>
      </div>
    </section>
  );
};
