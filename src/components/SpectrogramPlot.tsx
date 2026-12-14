import React, { useEffect, useRef, useState } from 'react';
import { SpectrumStem } from '../dsp/samplingEngine';

interface SpectrogramPlotProps {
  stems: SpectrumStem[];
  sampledStems: SpectrumStem[];
  recoveredStems: SpectrumStem[];
  maxFreq: number;
  isDark: boolean;
  lang: 'en' | 'fr';
  sourceMode: 'simulated' | 'microphone';
  micFftDb: Float32Array | null;
  micSampleRate: number;
  isAnimating: boolean;
}

type SpecSourceLayer = 'analog' | 'sampled' | 'recovered';

const COLS = 180;
const BINS = 160;
const DB_MIN = -85;
const DB_MAX = 0;

// Scientific thermal/viridis-style RGB lookup table (256 entries)
function dbToRgb(db: number): [number, number, number] {
  const norm = Math.max(0, Math.min(1, (db - DB_MIN) / (DB_MAX - DB_MIN)));
  // Deep navy -> cobalt -> cyan -> amber -> bright gold
  if (norm < 0.25) {
    const t = norm / 0.25;
    return [
      Math.round(10 + t * 14),
      Math.round(16 + t * 44),
      Math.round(34 + t * 96),
    ];
  } else if (norm < 0.55) {
    const t = (norm - 0.25) / 0.3;
    return [
      Math.round(24 - t * 12),
      Math.round(60 + t * 118),
      Math.round(130 + t * 72),
    ];
  } else if (norm < 0.8) {
    const t = (norm - 0.55) / 0.25;
    return [
      Math.round(12 + t * 228),
      Math.round(178 - t * 24),
      Math.round(202 - t * 165),
    ];
  } else {
    const t = (norm - 0.8) / 0.2;
    return [
      Math.round(240 + t * 15),
      Math.round(154 + t * 96),
      Math.round(37 + t * 195),
    ];
  }
}

function buildSimulatedColumn(
  stems: SpectrumStem[],
  maxFreq: number,
  maxAmpRef: number
): Float32Array {
  const col = new Float32Array(BINS);
  col.fill(DB_MIN);
  const posStems = stems.filter((s) => s.freq >= 0 && s.freq <= maxFreq && s.amp > 0);
  const binBw = maxFreq / BINS;
  const sigma = Math.max(binBw * 1.4, maxFreq * 0.011);

  for (let b = 0; b < BINS; b++) {
    const f = ((b + 0.5) / BINS) * maxFreq;
    let linearPower = 1e-5;
    for (const s of posStems) {
      const df = f - s.freq;
      if (Math.abs(df) < sigma * 4) {
        const ampNorm = s.amp / Math.max(1, maxAmpRef);
        linearPower += ampNorm * Math.exp(-(df * df) / (2 * sigma * sigma));
      }
    }
    const db = 20 * Math.log10(linearPower);
    col[b] = Math.max(DB_MIN, Math.min(DB_MAX, db));
  }
  return col;
}

function buildMicColumn(
  fftDb: Float32Array,
  sampleRate: number,
  maxFreq: number
): Float32Array {
  const col = new Float32Array(BINS);
  const nyquist = sampleRate / 2;
  const nBins = fftDb.length;

  for (let b = 0; b < BINS; b++) {
    const f = ((b + 0.5) / BINS) * maxFreq;
    if (f > nyquist) {
      col[b] = DB_MIN;
      continue;
    }
    const idx = Math.min(nBins - 1, Math.max(0, Math.round((f / nyquist) * (nBins - 1))));
    const val = fftDb[idx];
    col[b] = Number.isFinite(val) ? Math.max(DB_MIN, Math.min(DB_MAX, val)) : DB_MIN;
  }
  return col;
}

export const SpectrogramPlot: React.FC<SpectrogramPlotProps> = ({
  stems,
  sampledStems,
  recoveredStems,
  maxFreq,
  isDark,
  lang,
  sourceMode,
  micFftDb,
  micSampleRate,
  isAnimating,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<Float32Array[]>([]);
  const [layer, setLayer] = useState<SpecSourceLayer>('sampled');
  const [probe, setProbe] = useState<{ freq: number; db: number; timeSec: number } | null>(
    null
  );

  const activeStems =
    layer === 'analog'
      ? stems
      : layer === 'sampled'
      ? sampledStems
      : recoveredStems;

  // Initialize history buffer on first mount
  useEffect(() => {
    if (historyRef.current.length === 0) {
      const col = buildSimulatedColumn(activeStems, maxFreq, 5);
      historyRef.current = Array.from({ length: COLS }, () => new Float32Array(col));
    }
  }, []);

  // Push new column when parameters change, animation ticks, or mic updates
  useEffect(() => {
    let newCol: Float32Array;
    if (sourceMode === 'microphone' && micFftDb) {
      newCol = buildMicColumn(micFftDb, micSampleRate, maxFreq);
    } else {
      let maxAmp = 1;
      for (const s of activeStems) {
        if (s.amp > maxAmp) maxAmp = s.amp;
      }
      newCol = buildSimulatedColumn(activeStems, maxFreq, Math.max(2, maxAmp));
    }

    if (sourceMode === 'microphone' || isAnimating) {
      const nextHist = historyRef.current.slice(1);
      nextHist.push(newCol);
      historyRef.current = nextHist;
    } else {
      // In static simulated mode, shift slightly or refresh history cleanly so parameter edits appear immediately
      const nextHist = historyRef.current.slice(1);
      nextHist.push(newCol);
      // Fill recent 24 cols or whole canvas cleanly when static user changes preset/filter
      if (nextHist.length < COLS) {
        while (nextHist.length < COLS) nextHist.push(new Float32Array(newCol));
      }
      historyRef.current = Array.from({ length: COLS }, (_, idx) =>
        idx >= COLS - 1 ? newCol : historyRef.current[idx + 1] ?? newCol
      );
    }

    // Draw onto canvas
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(COLS, BINS);
    const data = img.data;
    const hist = historyRef.current;

    for (let x = 0; x < COLS; x++) {
      const col = hist[x] ?? newCol;
      for (let y = 0; y < BINS; y++) {
        // y=0 is top (highest freq), y=BINS-1 is bottom (0 Hz)
        const binIdx = BINS - 1 - y;
        const [r, g, b] = dbToRgb(col[binIdx]);
        const p = (y * COLS + x) * 4;
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [activeStems, maxFreq, sourceMode, micFftDb, micSampleRate, isAnimating]);

  // When static simulated parameters change significantly, offer instant fill button or auto-seed
  const handleFillStatic = () => {
    let maxAmp = 1;
    for (const s of activeStems) {
      if (s.amp > maxAmp) maxAmp = s.amp;
    }
    const col = buildSimulatedColumn(activeStems, maxFreq, Math.max(2, maxAmp));
    historyRef.current = Array.from({ length: COLS }, () => new Float32Array(col));
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const img = ctx.createImageData(COLS, BINS);
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < BINS; y++) {
        const binIdx = BINS - 1 - y;
        const [r, g, b] = dbToRgb(col[binIdx]);
        const p = (y * COLS + x) * 4;
        img.data[p] = r;
        img.data[p + 1] = g;
        img.data[p + 2] = b;
        img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const colIdx = Math.min(COLS - 1, Math.floor(normX * COLS));
    const binIdx = Math.min(BINS - 1, Math.floor((1 - normY) * BINS));
    const col = historyRef.current[colIdx];
    const db = col ? col[binIdx] : DB_MIN;
    const freq = Math.round(((binIdx + 0.5) / BINS) * maxFreq);
    const timeSec = (normX - 1) * 6.0; // -6.0s to 0.0s
    setProbe({ freq, db, timeSec });
  };

  const yFreqTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(r * maxFreq));

  return (
    <section
      id="spectrogram-stage"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden transition-colors"
    >
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'fr'
              ? 'Spectrogramme Temps–Fréquence (Puissance dB)'
              : 'Time–Frequency Spectrogram (Power dB)'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {sourceMode === 'microphone'
              ? lang === 'fr'
                ? '● Flux audio Microphone Web Audio en direct'
                : '● Live Web Audio Microphone STFT waterfall'
              : lang === 'fr'
              ? 'Évolution temporelle du spectre simulé (activez un balayage pour tracer les trajectoires)'
              : 'Time-frequency intensity waterfall of the simulated spectrum'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sourceMode === 'simulated' && (
            <>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
                {(
                  [
                    { id: 'analog', label: 'X(f)' },
                    { id: 'sampled', label: 'Xₛ(f)' },
                    { id: 'recovered', label: 'X̂(f)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLayer(item.id)}
                    className={`px-2 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                      layer === item.id
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleFillStatic}
                className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {lang === 'fr' ? 'Actualiser' : 'Fill Frame'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* dB Colorbar Legend */}
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {DB_MIN} dB
            </span>
            <div
              className="w-32 h-2.5 rounded-sm border border-slate-200 dark:border-slate-700"
              style={{
                background:
                  'linear-gradient(90deg, rgb(10,16,34) 0%, rgb(24,60,130) 25%, rgb(12,178,202) 55%, rgb(240,154,37) 80%, rgb(255,250,232) 100%)',
              }}
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              0 dB
            </span>
          </div>

          <div className="font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200">
            {probe ? (
              <span>
                t = {probe.timeSec.toFixed(2)} s · f = {probe.freq.toLocaleString()} Hz ·{' '}
                {probe.db.toFixed(1)} dB
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">
                {lang === 'fr'
                  ? 'Survoler le spectrogramme pour lire (t, f, dB)'
                  : 'Hover spectrogram to measure (t, f, dB)'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-stretch gap-2">
          {/* Frequency Y-axis labels */}
          <div className="flex flex-col-reverse justify-between py-0.5 text-right font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400 w-11 shrink-0">
            {yFreqTicks.map((freq) => (
              <span key={freq}>
                {freq >= 1000 ? `${(freq / 1000).toFixed(freq % 1000 === 0 ? 0 : 1)}k` : freq}
              </span>
            ))}
          </div>

          <div className="flex-1 min-w-0">
            <canvas
              ref={canvasRef}
              width={COLS}
              height={BINS}
              onPointerMove={handlePointerMove}
              onPointerLeave={() => setProbe(null)}
              className={`w-full h-[190px] sm:h-[210px] rounded border cursor-crosshair block ${
                isDark ? 'border-slate-800' : 'border-slate-200'
              }`}
              style={{ imageRendering: 'auto' }}
            />
            <div className="flex justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400 mt-1">
              <span>-6.0 s</span>
              <span>-4.0 s</span>
              <span>-2.0 s</span>
              <span>{lang === 'fr' ? 'Maintenant (0 s)' : 'Now (0 s)'}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
