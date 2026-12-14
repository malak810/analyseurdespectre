import * as XLSX from 'xlsx';
import { CompiledExpression, expressionToPython } from './expressionParser';

export interface ToneComponent {
  id: string;
  freq: number; // Hz
  amp: number; // Peak amplitude A
  phaseDeg?: number; // Phase in degrees
  label?: string;
}

export type SpectrumMode = 'bilateral' | 'unilateral' | 'folded';
export type WaveformType = 'sine' | 'square' | 'triangle' | 'sawtooth' | 'custom';
export type FilterType = 'ideal' | 'real' | 'rectangular' | 'butterworth';

export interface StemContributor {
  sourceFreq: number; // 0 for DC
  replicaK: number;
  amp: number;
  isAlias: boolean;
}

export interface SpectrumStem {
  freq: number;
  amp: number; // Combined amplitude at this exact frequency bin
  isDc: boolean;
  isBaseband: boolean;
  isAlias: boolean;
  passesLpf: boolean;
  exceedsNyquist: boolean;
  contributors: StemContributor[];
}

export interface AliasAnalysisRow {
  id: string;
  label: string;
  freq: number;
  amp: number;
  ampDb: number;
  phaseDeg: number;
  halfAmp: number;
  nyquistRatio: number;
  directAlias: number; // abs(f - fs)
  foldedFreq: number; // baseband alias in [0, fs/2]
  status: 'clean' | 'nyquist' | 'aliased';
  passesFilter: boolean;
}

export interface TimeSeriesPoint {
  tMs: number;
  original: number;
  reconstructed: number;
}

export interface SamplePoint {
  n: number;
  tMs: number;
  value: number;
}

export interface LabPreset {
  id: string;
  index: string;
  name: string;
  subtitle: string;
  dcOffset: number;
  waveform: WaveformType;
  tones: ToneComponent[];
  customExpr?: string;
  fundamentalFreq?: number;
  fundamentalAmp?: number;
  harmonicCount?: number;
  fs: number;
  fc: number;
  filterType: FilterType;
  filterOrder: number;
  mode: SpectrumMode;
  maxFreq: number;
  kMax: number;
}

export const LAB_PRESETS: LabPreset[] = [
  {
    id: 'single-tone',
    index: '01',
    name: 'Single Tone (1 kHz)',
    subtitle: 'A = 5, f₀ = 1 kHz sampled at fₛ = 8 kHz · Folded replicas ≤ 20 kHz',
    dcOffset: 0,
    waveform: 'sine',
    tones: [{ id: 'p1-t1', freq: 1000, amp: 5, phaseDeg: 0 }],
    fs: 8000,
    fc: 4000,
    filterType: 'ideal',
    filterOrder: 4,
    mode: 'folded',
    maxFreq: 20000,
    kMax: 3,
  },
  {
    id: 'dual-clean',
    index: '02',
    name: 'Dual Tone Clean (2 & 3 kHz)',
    subtitle: 'Both tones below Nyquist (4 kHz) · Exact LPF recovery',
    dcOffset: 0,
    waveform: 'sine',
    tones: [
      { id: 'p2-t1', freq: 2000, amp: 5, phaseDeg: 0 },
      { id: 'p2-t2', freq: 3000, amp: 3, phaseDeg: 0 },
    ],
    fs: 8000,
    fc: 4000,
    filterType: 'ideal',
    filterOrder: 4,
    mode: 'bilateral',
    maxFreq: 20000,
    kMax: 2,
  },
  {
    id: 'dual-alias',
    index: '03',
    name: 'Dual Tone Aliasing (2 & 5 kHz)',
    subtitle: '5 kHz exceeds Nyquist (4 kHz) · Aliases to 3 kHz inside LPF',
    dcOffset: 0,
    waveform: 'sine',
    tones: [
      { id: 'p3-t1', freq: 2000, amp: 5, phaseDeg: 0 },
      { id: 'p3-t2', freq: 5000, amp: 1, phaseDeg: 0 },
    ],
    fs: 8000,
    fc: 4000,
    filterType: 'ideal',
    filterOrder: 4,
    mode: 'bilateral',
    maxFreq: 20000,
    kMax: 3,
  },
  {
    id: 'multi-dc',
    index: '04',
    name: 'Multi-Tone + DC (2, 4, 6 kHz)',
    subtitle: 'DC = 1 with 2, 4, 6 kHz · 6 kHz aliases to 2 kHz · 40 kHz span',
    dcOffset: 1,
    waveform: 'sine',
    tones: [
      { id: 'p4-t1', freq: 2000, amp: 1, phaseDeg: 0 },
      { id: 'p4-t2', freq: 4000, amp: 2, phaseDeg: 0 },
      { id: 'p4-t3', freq: 6000, amp: 3, phaseDeg: 0 },
    ],
    fs: 8000,
    fc: 6000,
    filterType: 'ideal',
    filterOrder: 4,
    mode: 'bilateral',
    maxFreq: 40000,
    kMax: 5,
  },
];

export function generateHarmonicsForWaveform(
  waveform: WaveformType,
  fundamentalFreq: number,
  fundamentalAmp: number,
  fundamentalPhaseDeg: number,
  harmonicCount: number,
  customTones: ToneComponent[]
): ToneComponent[] {
  if (waveform === 'sine') {
    return customTones;
  }

  const count = Math.max(1, Math.min(16, harmonicCount));
  const result: ToneComponent[] = [];

  if (waveform === 'square') {
    for (let m = 0; m < count; m++) {
      const n = 2 * m + 1; // 1, 3, 5...
      result.push({
        id: `sq-h-${n}`,
        label: `H${n}`,
        freq: Math.round(n * fundamentalFreq),
        amp: Math.round(((4 * fundamentalAmp) / (Math.PI * n)) * 1000) / 1000,
        phaseDeg: fundamentalPhaseDeg - 90,
      });
    }
  } else if (waveform === 'triangle') {
    for (let m = 0; m < count; m++) {
      const n = 2 * m + 1; // 1, 3, 5...
      result.push({
        id: `tri-h-${n}`,
        label: `H${n}`,
        freq: Math.round(n * fundamentalFreq),
        amp:
          Math.round(
            ((8 * fundamentalAmp) / (Math.PI * Math.PI * n * n)) * 1000
          ) / 1000,
        phaseDeg: fundamentalPhaseDeg,
      });
    }
  } else if (waveform === 'sawtooth') {
    for (let n = 1; n <= count; n++) {
      const signPhase = n % 2 === 1 ? -90 : 90;
      result.push({
        id: `saw-h-${n}`,
        label: `H${n}`,
        freq: Math.round(n * fundamentalFreq),
        amp: Math.round(((2 * fundamentalAmp) / (Math.PI * n)) * 1000) / 1000,
        phaseDeg: fundamentalPhaseDeg + signPhase,
      });
    }
  }

  return result;
}

export function evaluateFilterMagnitude(
  freqHz: number,
  fc: number,
  filterType: FilterType,
  orderN: number
): number {
  const f = Math.abs(freqHz);
  const cutoff = Math.max(1, fc);
  const N = Math.max(1, Math.min(10, orderN));

  switch (filterType) {
    case 'ideal':
      return f <= cutoff ? 1 : 0;
    case 'butterworth':
      return 1 / Math.sqrt(1 + Math.pow(f / cutoff, 2 * N));
    case 'real':
      // N-stage real pole RC low-pass
      return Math.pow(1 + Math.pow(f / cutoff, 2), -N / 2);
    case 'rectangular': {
      // Windowed rectangular sinc response; first null at 2*fc, sidelobe suppression scales with N
      const x = (0.5 * f) / cutoff;
      const sinc = x < 1e-6 ? 1 : Math.abs(Math.sin(Math.PI * x) / (Math.PI * x));
      return Math.pow(sinc, 1 + (N - 1) * 0.45);
    }
  }
}

function groupStemsByFrequency(
  rawStems: Array<{
    freq: number;
    amp: number;
    sourceFreq: number;
    replicaK: number;
    isAlias: boolean;
  }>,
  fs: number,
  fc: number
): SpectrumStem[] {
  const map = new Map<number, SpectrumStem>();
  const nyquist = fs / 2;

  for (const item of rawStems) {
    const freqKey = Math.round(item.freq * 1000) / 1000;
    const existing = map.get(freqKey);
    const contributor: StemContributor = {
      sourceFreq: item.sourceFreq,
      replicaK: item.replicaK,
      amp: item.amp,
      isAlias: item.isAlias,
    };

    if (existing) {
      existing.amp = Math.round((existing.amp + item.amp) * 10000) / 10000;
      existing.isBaseband = existing.isBaseband || item.replicaK === 0;
      existing.isAlias = existing.isAlias || item.isAlias;
      existing.contributors.push(contributor);
    } else {
      map.set(freqKey, {
        freq: freqKey,
        amp: Math.round(item.amp * 10000) / 10000,
        isDc: freqKey === 0,
        isBaseband: item.replicaK === 0,
        isAlias: item.isAlias,
        passesLpf: Math.abs(freqKey) <= fc,
        exceedsNyquist: Math.abs(freqKey) > nyquist,
        contributors: [contributor],
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => a.freq - b.freq);
}

export function computeAliasAnalysis(
  tones: ToneComponent[],
  fs: number,
  fc: number
): AliasAnalysisRow[] {
  const nyquist = fs / 2;
  return tones.map((tone, idx) => {
    const folded = Math.abs(tone.freq - Math.round(tone.freq / fs) * fs);
    let status: AliasAnalysisRow['status'] = 'clean';
    if (Math.abs(tone.freq - nyquist) < 1e-6) {
      status = 'nyquist';
    } else if (tone.freq > nyquist) {
      status = 'aliased';
    }

    const ampDb = tone.amp > 0 ? 20 * Math.log10(tone.amp) : -100;

    return {
      id: tone.id,
      label: tone.label ?? `T${idx + 1}`,
      freq: tone.freq,
      amp: tone.amp,
      ampDb: Math.round(ampDb * 100) / 100,
      phaseDeg: tone.phaseDeg ?? 0,
      halfAmp: tone.amp / 2,
      nyquistRatio: nyquist > 0 ? tone.freq / nyquist : 0,
      directAlias: Math.abs(tone.freq - fs),
      foldedFreq: folded,
      status,
      passesFilter: folded <= fc,
    };
  });
}

export function computeAnalogSpectrum(
  dcOffset: number,
  tones: ToneComponent[],
  fs: number,
  fc: number,
  mode: SpectrumMode,
  maxFreq: number
): SpectrumStem[] {
  const raw: Array<{
    freq: number;
    amp: number;
    sourceFreq: number;
    replicaK: number;
    isAlias: boolean;
  }> = [];

  if (dcOffset > 0) {
    raw.push({
      freq: 0,
      amp: dcOffset,
      sourceFreq: 0,
      replicaK: 0,
      isAlias: false,
    });
  }

  for (const tone of tones) {
    if (tone.amp <= 0) continue;
    const halfAmp = tone.amp / 2;

    if (tone.freq <= maxFreq) {
      raw.push({
        freq: tone.freq,
        amp: halfAmp,
        sourceFreq: tone.freq,
        replicaK: 0,
        isAlias: false,
      });
    }

    if (mode === 'bilateral' && tone.freq > 0 && tone.freq <= maxFreq) {
      raw.push({
        freq: -tone.freq,
        amp: halfAmp,
        sourceFreq: tone.freq,
        replicaK: 0,
        isAlias: false,
      });
    }
  }

  return groupStemsByFrequency(raw, fs, fc);
}

export function computeSampledSpectrum(
  dcOffset: number,
  tones: ToneComponent[],
  fs: number,
  fc: number,
  mode: SpectrumMode,
  maxFreq: number,
  kMax: number
): SpectrumStem[] {
  const raw: Array<{
    freq: number;
    amp: number;
    sourceFreq: number;
    replicaK: number;
    isAlias: boolean;
  }> = [];
  const nyquist = fs / 2;

  const kStart = mode === 'unilateral' ? 0 : -kMax;
  const kEnd = kMax;

  for (let k = kStart; k <= kEnd; k++) {
    if (dcOffset > 0) {
      const fDc = mode === 'folded' ? Math.abs(k * fs) : k * fs;
      if (
        (mode === 'bilateral' && Math.abs(fDc) <= maxFreq) ||
        (mode !== 'bilateral' && fDc >= 0 && fDc <= maxFreq)
      ) {
        raw.push({
          freq: fDc,
          amp: dcOffset,
          sourceFreq: 0,
          replicaK: k,
          isAlias: k !== 0 && Math.abs(fDc) <= nyquist,
        });
      }
    }

    for (const tone of tones) {
      if (tone.amp <= 0) continue;
      const halfAmp = tone.amp / 2;

      if (mode === 'folded') {
        const fFold = Math.abs(tone.freq + k * fs);
        if (fFold <= maxFreq) {
          const isAlias = k !== 0 && fFold <= nyquist;
          raw.push({
            freq: fFold,
            amp: halfAmp,
            sourceFreq: tone.freq,
            replicaK: k,
            isAlias,
          });
        }
      } else if (mode === 'unilateral') {
        const fUni = k * fs + tone.freq;
        if (fUni >= 0 && fUni <= maxFreq) {
          raw.push({
            freq: fUni,
            amp: halfAmp,
            sourceFreq: tone.freq,
            replicaK: k,
            isAlias: tone.freq > nyquist && fUni <= nyquist,
          });
        }
      } else {
        const fPlus = k * fs + tone.freq;
        const fMinus = k * fs - tone.freq;

        if (Math.abs(fPlus) <= maxFreq) {
          const isAlias =
            (k !== 0 && Math.abs(fPlus) <= fc) ||
            (k === 0 && tone.freq > nyquist && Math.abs(fPlus) <= fc);
          raw.push({
            freq: fPlus,
            amp: halfAmp,
            sourceFreq: tone.freq,
            replicaK: k,
            isAlias,
          });
        }

        if (tone.freq > 0 && Math.abs(fMinus) <= maxFreq) {
          const isAlias =
            (k !== 0 && Math.abs(fMinus) <= fc) ||
            (k === 0 && tone.freq > nyquist && Math.abs(fMinus) <= fc);
          raw.push({
            freq: fMinus,
            amp: halfAmp,
            sourceFreq: tone.freq,
            replicaK: k,
            isAlias,
          });
        }
      }
    }
  }

  return groupStemsByFrequency(raw, fs, fc);
}

export function computeRecoveredSpectrum(
  sampledStems: SpectrumStem[],
  fc: number,
  mode: SpectrumMode,
  filterType: FilterType = 'ideal',
  filterOrder: number = 4
): SpectrumStem[] {
  return sampledStems
    .filter((stem) => (mode === 'bilateral' ? true : stem.freq >= 0))
    .map((stem) => {
      const gain = evaluateFilterMagnitude(stem.freq, fc, filterType, filterOrder);
      const filteredAmp = Math.round(stem.amp * gain * 10000) / 10000;
      return {
        ...stem,
        amp: filteredAmp,
        passesLpf: gain > 0.01,
      };
    })
    .filter((stem) => stem.amp >= 0.01);
}

export function computeTimeDomainData(
  dcOffset: number,
  tones: ToneComponent[],
  fs: number,
  fc: number,
  durationMs = 2.0,
  timeOffsetMs = 0,
  filterType: FilterType = 'ideal',
  filterOrder: number = 4,
  customEvaluator?: CompiledExpression | null
): {
  curve: TimeSeriesPoint[];
  samples: SamplePoint[];
  hasReconstructionError: boolean;
} {
  const numSteps = 320;
  const curve: TimeSeriesPoint[] = [];

  const reconstructedComponents: Array<{
    freq: number;
    amp: number;
    phaseRad: number;
  }> = [];
  const kSearch = 6;

  for (const tone of tones) {
    if (tone.amp <= 0) continue;
    const basePhaseRad = ((tone.phaseDeg ?? 0) * Math.PI) / 180;
    const seenFreqs = new Set<number>();
    for (let k = -kSearch; k <= kSearch; k++) {
      const signedF = tone.freq + k * fs;
      const fPos = Math.abs(signedF);
      const gain = evaluateFilterMagnitude(fPos, fc, filterType, filterOrder);
      if (gain > 0.01 && fPos <= fs * 2 && !seenFreqs.has(fPos)) {
        seenFreqs.add(fPos);
        const effectivePhase = signedF >= 0 ? basePhaseRad : -basePhaseRad;
        reconstructedComponents.push({
          freq: fPos,
          amp: tone.amp * gain,
          phaseRad: effectivePhase,
        });
      }
    }
  }

  for (let i = 0; i <= numSteps; i++) {
    const localMs = (i / numSteps) * durationMs;
    const tSec = (localMs + timeOffsetMs) / 1000;

    let original = 0;
    if (customEvaluator) {
      original = customEvaluator(tSec);
    } else {
      original = dcOffset;
      for (const tone of tones) {
        const phi = ((tone.phaseDeg ?? 0) * Math.PI) / 180;
        original += tone.amp * Math.cos(2 * Math.PI * tone.freq * tSec + phi);
      }
    }

    let reconstructed =
      dcOffset * evaluateFilterMagnitude(0, fc, filterType, filterOrder);
    for (const comp of reconstructedComponents) {
      reconstructed +=
        comp.amp * Math.cos(2 * Math.PI * comp.freq * tSec + comp.phaseRad);
    }

    curve.push({ tMs: localMs, original, reconstructed });
  }

  const samples: SamplePoint[] = [];
  const dtMs = 1000 / fs;
  const firstN = Math.ceil(timeOffsetMs / dtMs - 1e-9);
  const lastN = Math.floor((timeOffsetMs + durationMs) / dtMs + 1e-9);
  for (let n = firstN; n <= lastN; n++) {
    const absMs = n * dtMs;
    const localMs = absMs - timeOffsetMs;
    if (localMs < -1e-6 || localMs > durationMs + 1e-6) continue;
    const tSec = absMs / 1000;
    let value = 0;
    if (customEvaluator) {
      value = customEvaluator(tSec);
    } else {
      value = dcOffset;
      for (const tone of tones) {
        const phi = ((tone.phaseDeg ?? 0) * Math.PI) / 180;
        value += tone.amp * Math.cos(2 * Math.PI * tone.freq * tSec + phi);
      }
    }
    samples.push({ n, tMs: Math.max(0, Math.min(durationMs, localMs)), value });
  }

  const hasReconstructionError = tones.some(
    (t) => t.amp > 0 && (t.freq > fs / 2 || t.freq > fc)
  );

  return { curve, samples, hasReconstructionError };
}

export function generatePythonScript(
  dcOffset: number,
  tones: ToneComponent[],
  fs: number,
  fc: number,
  mode: SpectrumMode,
  maxFreq: number,
  kMax: number,
  waveform: WaveformType = 'sine',
  filterType: FilterType = 'ideal',
  filterOrder: number = 4,
  customExpr?: string
): string {
  const freqsList = tones.map((t) => t.freq).join(', ');
  const ampsList = tones.map((t) => t.amp).join(', ');
  const pyExpr = customExpr ? expressionToPython(customExpr) : '';

  const lines: string[] = [
    'import numpy as np',
    'import matplotlib.pyplot as plt',
    '',
    'def plot_arrow_spectrum(freqs, amps, title, color="#2563eb", xlim=None):',
    '    fig, ax = plt.subplots(figsize=(9, 3))',
    '    ax.axhline(0, color="#64748b", linewidth=1)',
    '    for f, a in zip(freqs, amps):',
    '        if a <= 0:',
    '            continue',
    '        ax.annotate(',
    '            "", xy=(f, a), xytext=(f, 0),',
    '            arrowprops=dict(arrowstyle="-|>,head_width=0.35,head_length=0.55", color=color, lw=1.8)',
    '        )',
    '    if xlim:',
    '        ax.set_xlim(*xlim)',
    '    ax.set_ylim(0, max(amps, default=1) * 1.2)',
    '    ax.set_title(title)',
    '    ax.set_xlabel("Frequency (Hz)")',
    '    ax.set_ylabel("Amplitude")',
    '    ax.grid(True, alpha=0.35)',
    '    plt.tight_layout()',
    '    plt.show()',
    '',
    `# Signal & Sampling Parameters (Waveform: ${waveform})`,
    ...(waveform === 'custom' && pyExpr
      ? [`def x_analog(t):`, `    return ${pyExpr}`, '']
      : []),
    `fs = ${fs}`,
    `fc = ${fc}`,
    `filter_type = "${filterType}"`,
    `filter_order = ${filterOrder}`,
    `max_freq = ${maxFreq}`,
    `dc_offset = ${dcOffset}`,
    `freqs = [${freqsList}]`,
    `amps = [${ampsList}]`,
    '',
    '# 1. Original Analog Signal Spectrum',
    'f_analog, A_analog = [], []',
    'if dc_offset > 0:',
    '    f_analog.append(0)',
    '    A_analog.append(dc_offset)',
    'for f, A in zip(freqs, amps):',
  ];

  if (mode === 'bilateral') {
    lines.push('    f_analog.extend([-f, f])', '    A_analog.extend([A/2, A/2])');
  } else {
    lines.push('    f_analog.append(f)', '    A_analog.append(A/2)');
  }

  const xlimExpr = mode === 'bilateral' ? '(-max_freq, max_freq)' : '(0, max_freq)';

  lines.push(
    `plot_arrow_spectrum(f_analog, A_analog, "Original analog signal spectrum (${waveform})", xlim=${xlimExpr})`,
    '',
    '# 2. Sampled Signal Spectrum'
  );

  if (mode === 'folded') {
    lines.push(
      `k_vals = np.arange(${-kMax}, ${kMax + 1})`,
      'f_sampled, A_sampled = [], []',
      'for f, A in zip(freqs, amps):',
      '    impulses = np.abs(f + k_vals * fs)',
      '    impulses = impulses[impulses <= max_freq]',
      '    f_sampled.extend(impulses)',
      '    A_sampled.extend([A/2] * len(impulses))'
    );
  } else if (mode === 'unilateral') {
    lines.push(
      'f_sampled, A_sampled = [], []',
      `for k in range(0, ${kMax + 1}):`,
      '    for f, A in zip(freqs, amps):',
      '        if k * fs + f <= max_freq:',
      '            f_sampled.append(k * fs + f)',
      '            A_sampled.append(A / 2)'
    );
  } else {
    lines.push(
      'f_sampled, A_sampled = [], []',
      `for k in range(${-kMax}, ${kMax + 1}):`,
      '    for f, A in zip(freqs, amps):',
      '        for val in (k * fs + f, k * fs - f):',
      '            if abs(val) <= max_freq:',
      '                f_sampled.append(val)',
      '                A_sampled.append(A / 2)'
    );
  }

  lines.push(
    `plot_arrow_spectrum(f_sampled, A_sampled, "Sampled signal spectrum (${mode})", xlim=${xlimExpr})`,
    '',
    '# 3. Filter Response |H(f)| & Recovered Spectrum',
    'def H_mag(f):',
    '    f = abs(f)',
    '    if filter_type == "ideal":',
    '        return 1.0 if f <= fc else 0.0',
    '    elif filter_type == "butterworth":',
    '        return 1.0 / np.sqrt(1.0 + (f / fc) ** (2 * filter_order))',
    '    elif filter_type == "real":',
    '        return (1.0 + (f / fc) ** 2) ** (-filter_order / 2.0)',
    '    else:  # rectangular (sinc)',
    '        x = 0.5 * f / fc',
    '        return abs(np.sinc(x)) ** (1.0 + (filter_order - 1) * 0.45)',
    '',
    'f_rec, A_rec = [], []',
    'for f, a in zip(f_sampled, A_sampled):',
    '    gain = H_mag(f)',
    '    if a * gain >= 0.01:',
    '        f_rec.append(f)',
    '        A_rec.append(a * gain)',
    `plot_arrow_spectrum(f_rec, A_rec, f"Recovered spectrum ({filterType}, N={filterOrder}, fc={fc} Hz)", color="#059669", xlim=${xlimExpr})`
  );

  return lines.join('\n');
}

export function exportComponentsToExcel(
  dcOffset: number,
  tones: ToneComponent[],
  fs: number,
  fc: number,
  waveform: WaveformType,
  filterType: FilterType,
  filterOrder: number
): void {
  const analysis = computeAliasAnalysis(tones, fs, fc);
  const rows: Array<Record<string, string | number>> = [];

  if (dcOffset > 0) {
    rows.push({
      'Index / Harmonique': 'DC (0)',
      'Frequence f_i (Hz)': 0,
      'Amplitude A_i': dcOffset,
      'Amplitude Bilaterale (A_i/2)': dcOffset,
      'Amplitude (dB)': Math.round(20 * Math.log10(dcOffset) * 100) / 100,
      'Phase (deg)': 0,
      'Ratio Nyquist': 0,
      'Repliement |f - fs| (Hz)': fs,
      'Baseband Fold (Hz)': 0,
      Statut: 'In-Band',
    });
  }

  analysis.forEach((row, idx) => {
    rows.push({
      'Index / Harmonique': row.label || `H${idx + 1}`,
      'Frequence f_i (Hz)': row.freq,
      'Amplitude A_i': row.amp,
      'Amplitude Bilaterale (A_i/2)': row.halfAmp,
      'Amplitude (dB)': row.ampDb,
      'Phase (deg)': row.phaseDeg,
      'Ratio Nyquist': Math.round(row.nyquistRatio * 1000) / 1000,
      'Repliement |f - fs| (Hz)': row.directAlias,
      'Baseband Fold (Hz)': row.foldedFreq,
      Statut:
        row.status === 'aliased'
          ? 'Aliased'
          : row.status === 'nyquist'
          ? 'Nyquist'
          : 'Clean',
    });
  });

  const paramsSheetData = [
    { Parametre: 'Forme d onde', Valeur: waveform },
    { Parametre: 'Frequence echantillonnage fs (Hz)', Valeur: fs },
    { Parametre: 'Limite Nyquist fs/2 (Hz)', Valeur: fs / 2 },
    { Parametre: 'Type de filtre', Valeur: filterType },
    { Parametre: 'Ordre du filtre N', Valeur: filterOrder },
    { Parametre: 'Frequence coupure fc (Hz)', Valeur: fc },
    { Parametre: 'Composante DC', Valeur: dcOffset },
  ];

  const wb = XLSX.utils.book_new();
  const wsComponents = XLSX.utils.json_to_sheet(rows);
  const wsParams = XLSX.utils.json_to_sheet(paramsSheetData);

  XLSX.utils.book_append_sheet(wb, wsComponents, 'Composantes_Synthese');
  XLSX.utils.book_append_sheet(wb, wsParams, 'Parametres_Labo');

  XLSX.writeFile(wb, 'spectrumlab_composantes.xlsx');
}
