import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Mic,
  MicOff,
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeAliasAnalysis,
  computeAnalogSpectrum,
  computeRecoveredSpectrum,
  computeSampledSpectrum,
  computeTimeDomainData,
  evaluateFilterMagnitude,
  exportComponentsToExcel,
  FilterType,
  generateHarmonicsForWaveform,
  generatePythonScript,
  LAB_PRESETS,
  LabPreset,
  SamplePoint,
  SpectrumMode,
  SpectrumStem,
  TimeSeriesPoint,
  ToneComponent,
  WaveformType,
} from './dsp/samplingEngine';
import { StemSpectrumPlot } from './components/StemSpectrumPlot';
import { TimeWaveformPlot } from './components/TimeWaveformPlot';
import { SpectrogramPlot } from './components/SpectrogramPlot';
import {
  analyzeCustomExpressionSpectrum,
  compileMathExpression,
} from './dsp/expressionParser';

type SimMode = 'static' | 'time' | 'sweep-fs' | 'sweep-tone';
type StageLayout = 'stacked' | 'tabbed';
type SourceMode = 'simulated' | 'microphone';

const STORAGE_PRESETS_KEY = 'spectrumlab_custom_presets_v1';
const STORAGE_THEME_KEY = 'spectrumlab_theme_v1';

const COPY = {
  fr: {
    navSpectra: 'Spectres',
    navSpectrogram: 'Spectrogramme',
    navWaveform: 'Temporel',
    navAlias: 'Table & Export',
    resetPreset: 'Réinitialiser',
    controls: 'Paramètres',
    hidePanel: 'Masquer panneau',
    showPanel: 'Afficher panneau',
    themeLight: 'Labo Clair',
    themeDark: 'Scope Sombre',
    stacked: 'Vue empilée',
    tabbed: 'Vue onglets',
    sourceSim: 'Signal simulé',
    sourceMic: 'Micro Live',
    stopMic: 'Arrêter micro',
    simStatic: 'Statique',
    simTime: 'Défilement t',
    simSweepFs: 'Balayage fₛ',
    simSweepTone: 'Balayage f₁',
    play: 'Animer',
    pause: 'Pause',
    savePreset: 'Sauvegarder',
    savedLabel: 'Perso',
    labExercises: '01. Exercices du Labo',
    labExercisesSub: 'Sélectionner un cas pour charger ses fréquences et le filtre',
    signalComponents: '02. Composantes du signal',
    waveformType: 'Forme d’onde périodique',
    wfSine: 'Sinus',
    wfSquare: 'Carré',
    wfTriangle: 'Triangle',
    wfSawtooth: 'Dent de scie',
    wfCustom: 'Fonction x(t)',
    customExprLabel: 'Expression mathématique x(t)',
    customExprHelp:
      'Variables : t (s), pi, e · Fonctions : sin, cos, tan, exp, abs, sqrt, sinc, rect, step, square, tri, saw',
    customExprExamples: 'Exemples rapides',
    customExprValid: (n: number, dc: number) =>
      `● Valide · ${n} raie${n > 1 ? 's' : ''}${dc > 0 ? ` + DC (${dc})` : ''} détectée${n > 1 ? 's' : ''}`,
    fundamentalFreq: 'Fréquence fondamentale f₀ (Hz)',
    fundamentalAmp: 'Amplitude A',
    fundamentalPhase: 'Phase φ₀ (°)',
    harmonicsCount: 'Nombre d’harmoniques',
    generatedHarmonics: 'Harmoniques calculées automatiquement',
    addTone: 'Ajouter',
    dcOffset: 'Composante continue DC (0 Hz)',
    tone: 'Raie',
    freqLabel: 'Fréquence f (Hz)',
    ampLabel: 'Amplitude A',
    phaseLabel: 'Phase φ (°)',
    samplingParams: '03. Échantillonnage & Filtre',
    samplingRate: 'Fréquence d’échantillonnage (fₛ)',
    filterType: 'Type de filtre passe-bas',
    filterIdeal: 'Idéal',
    filterReal: 'Réel',
    filterRect: 'Rectangulaire',
    filterButter: 'Butterworth',
    filterOrder: 'Ordre du filtre (N)',
    lpfCutoff: 'Fréquence de coupure (f_c)',
    setNyquist: 'Régler fₛ/2',
    representation: 'Représentation spectrale',
    bilateral: 'Bilatéral',
    unilateral: 'Unilatéral',
    folded: 'Replié |f+kfₛ|',
    span: 'Plage Hz',
    replicas: 'Répliques |k|',
    nyquistLimit: 'Limite de Nyquist (fₛ / 2)',
    samplingIntegrity: 'Intégrité spectrale',
    aliasFree: '● Sans repliement',
    aliasedCount: (n: number) => `✖ ${n} Repliée${n > 1 ? 's' : ''}`,
    micLiveBadge: '● Micro Web Audio actif',
    pipelineTitle: 'Chaîne d’échantillonnage et de reconstruction spectrale',
    pipelineSub:
      'Axe fréquentiel synchronisé : signal d’entrée, répliques périodiques et réponse du filtre |H(f)|',
    legendBaseband: 'Bande de base (k = 0)',
    legendReplica: 'Réplique (k ≠ 0)',
    legendAliased: 'Repliée / Super-Nyquist',
    legendFilter: 'Courbe |H(f)|',
    stage1Title: '1. Spectre du signal analogique original X(f)',
    stage2Title: '2. Spectre du signal échantillonné Xₛ(f)',
    stage3Title: (fName: string, n: number, fcVal: number) =>
      `3. Spectre filtré (${fName} · N=${n} · fc=${fcVal.toLocaleString()} Hz)`,
    stage3Sub: 'Spectre résultant après multiplication par la réponse en fréquence |H(f)|',
    aliasTableTitle: 'Composantes (Aᵢ, fᵢ, dB, φᵢ) & Analyse Nyquist',
    aliasTableSub: (nyq: number) =>
      `Tableau prêt pour la synthèse · Comparaison à Nyquist (fₛ/2 = ${nyq.toLocaleString()} Hz)`,
    exportExcel: 'Export Excel (.xlsx)',
    pythonTitle: 'Script Python équivalent (NumPy / Matplotlib)',
    pythonSub: 'Tracé avec flèches orientées vers le haut (plt.annotate) et modèle de filtre',
    copyPython: 'Copier Python',
    copied: 'Copié',
    active: 'Actif',
    clean: '● Valide',
    atNyquist: '▲ À Nyquist',
    aliasedTo: (f: number) => `✖ Repliée → ${f} Hz`,
    inBand: '● En bande',
    micErrorTitle: 'Accès au microphone bloqué ou indisponible',
    micErrorHint:
      'Autorisez le microphone dans votre navigateur ou ouvrez l’application dans un onglet dédié si l’aperçu intégré bloque la capture audio.',
    openDedicatedTab: 'Ouvrir dans un onglet dédié',
  },
  en: {
    navSpectra: 'Spectra',
    navSpectrogram: 'Spectrogram',
    navWaveform: 'Waveform',
    navAlias: 'Table & Export',
    resetPreset: 'Reset Preset',
    controls: 'Controls',
    hidePanel: 'Hide Panel',
    showPanel: 'Show Panel',
    themeLight: 'Light Lab',
    themeDark: 'Dark Scope',
    stacked: 'Stacked',
    tabbed: 'Tabbed',
    sourceSim: 'Simulated',
    sourceMic: 'Mic Live',
    stopMic: 'Stop Mic',
    simStatic: 'Static',
    simTime: 'Scroll t',
    simSweepFs: 'Sweep fₛ',
    simSweepTone: 'Sweep f₁',
    play: 'Animate',
    pause: 'Pause',
    savePreset: 'Save Preset',
    savedLabel: 'Custom',
    labExercises: '01. Lab Exercises',
    labExercisesSub: 'Select a sampling case to load its frequencies & filter',
    signalComponents: '02. Signal Components',
    waveformType: 'Periodic Waveform',
    wfSine: 'Sine',
    wfSquare: 'Square',
    wfTriangle: 'Triangle',
    wfSawtooth: 'Sawtooth',
    wfCustom: 'Custom x(t)',
    customExprLabel: 'Math Expression x(t)',
    customExprHelp:
      'Variables: t (s), pi, e · Functions: sin, cos, tan, exp, abs, sqrt, sinc, rect, step, square, tri, saw',
    customExprExamples: 'Quick Examples',
    customExprValid: (n: number, dc: number) =>
      `● Valid · ${n} peak${n !== 1 ? 's' : ''}${dc > 0 ? ` + DC (${dc})` : ''} extracted`,
    fundamentalFreq: 'Fundamental Frequency f₀ (Hz)',
    fundamentalAmp: 'Amplitude A',
    fundamentalPhase: 'Phase φ₀ (°)',
    harmonicsCount: 'Harmonic Count',
    generatedHarmonics: 'Auto-Computed Harmonics',
    addTone: 'Add Tone',
    dcOffset: 'DC Offset (0 Hz)',
    tone: 'Tone',
    freqLabel: 'Frequency f (Hz)',
    ampLabel: 'Amplitude A',
    phaseLabel: 'Phase φ (°)',
    samplingParams: '03. Sampling & Filter Parameters',
    samplingRate: 'Sampling Rate (fₛ)',
    filterType: 'Low-Pass Filter Type',
    filterIdeal: 'Ideal',
    filterReal: 'Real',
    filterRect: 'Rectangular',
    filterButter: 'Butterworth',
    filterOrder: 'Filter Order (N)',
    lpfCutoff: 'Cutoff Frequency (f_c)',
    setNyquist: 'Set fₛ/2',
    representation: 'Spectrum Representation',
    bilateral: 'Bilateral',
    unilateral: 'Unilateral',
    folded: 'Folded',
    span: 'Display Span',
    replicas: 'Replicas |k|',
    nyquistLimit: 'Nyquist Limit (fₛ / 2)',
    samplingIntegrity: 'Sampling Integrity',
    aliasFree: '● Alias-Free',
    aliasedCount: (n: number) => `✖ ${n} Aliased`,
    micLiveBadge: '● Web Audio Mic Live',
    pipelineTitle: 'Spectral Sampling & Reconstruction Pipeline',
    pipelineSub:
      'Synchronized frequency axis across input signal, periodic replicas, and filter curve |H(f)|',
    legendBaseband: 'Baseband (k = 0)',
    legendReplica: 'Replica (k ≠ 0)',
    legendAliased: 'Aliased / Super-Nyquist',
    legendFilter: '|H(f)| Curve',
    stage1Title: '1. Original Analog Signal Spectrum X(f)',
    stage2Title: '2. Sampled Signal Spectrum Xₛ(f)',
    stage3Title: (fName: string, n: number, fcVal: number) =>
      `3. Filtered Spectrum (${fName} · N=${n} · fc=${fcVal.toLocaleString()} Hz)`,
    stage3Sub: 'Resulting spectrum weighted by filter magnitude response |H(f)|',
    aliasTableTitle: 'Signal Components (Aᵢ, fᵢ, dB, φᵢ) & Nyquist Analysis',
    aliasTableSub: (nyq: number) =>
      `Synthesis-ready harmonic table · Compared against Nyquist (fₛ/2 = ${nyq.toLocaleString()} Hz)`,
    exportExcel: 'Export Excel (.xlsx)',
    pythonTitle: 'Equivalent Python (NumPy / Matplotlib) Script',
    pythonSub: 'Upward arrow impulses (plt.annotate) synchronized with your filter model',
    copyPython: 'Copy Python',
    copied: 'Copied',
    active: 'Active',
    clean: '● Clean',
    atNyquist: '▲ At Nyquist',
    aliasedTo: (f: number) => `✖ Aliased → ${f} Hz`,
    inBand: '● In-Band',
    micErrorTitle: 'Microphone access blocked or unavailable',
    micErrorHint:
      'Grant microphone permission in your browser or open the app in a dedicated tab if the embedded preview blocks audio capture.',
    openDedicatedTab: 'Open in dedicated tab',
  },
} as const;

export default function App() {
  const initialPreset = LAB_PRESETS[2];

  const [lang, setLang] = useState<'fr' | 'en'>('fr');
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [stageLayout, setStageLayout] = useState<StageLayout>('stacked');
  const [activeStageTab, setActiveStageTab] = useState<'analog' | 'sampled' | 'recovered'>('sampled');

  const [customPresets, setCustomPresets] = useState<LabPreset[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PRESETS_KEY);
      return raw ? (JSON.parse(raw) as LabPreset[]) : [];
    } catch {
      return [];
    }
  });

  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [dcOffset, setDcOffset] = useState<number>(initialPreset.dcOffset);
  const [waveform, setWaveform] = useState<WaveformType>(initialPreset.waveform);
  const [customTones, setCustomTones] = useState<ToneComponent[]>(initialPreset.tones);
  const [customExpr, setCustomExpr] = useState<string>(
    '5*cos(2*pi*1000*t) + 2*sin(2*pi*3500*t)'
  );
  const [fundamentalFreq, setFundamentalFreq] = useState<number>(1000);
  const [fundamentalAmp, setFundamentalAmp] = useState<number>(5);
  const [fundamentalPhase, setFundamentalPhase] = useState<number>(0);
  const [harmonicCount, setHarmonicCount] = useState<number>(6);

  const [fs, setFs] = useState<number>(initialPreset.fs);
  const [fc, setFc] = useState<number>(initialPreset.fc);
  const [filterType, setFilterType] = useState<FilterType>(initialPreset.filterType);
  const [filterOrder, setFilterOrder] = useState<number>(initialPreset.filterOrder);
  const [mode, setMode] = useState<SpectrumMode>(initialPreset.mode);
  const [maxFreq, setMaxFreq] = useState<number>(initialPreset.maxFreq);
  const [kMax, setKMax] = useState<number>(initialPreset.kMax);
  const [durationMs, setDurationMs] = useState<number>(2);
  const [linkedFreq, setLinkedFreq] = useState<number | null>(null);
  const [copiedPython, setCopiedPython] = useState<boolean>(false);

  // Dynamic simulation state
  const [simMode, setSimMode] = useState<SimMode>('static');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [timeOffsetMs, setTimeOffsetMs] = useState<number>(0);

  // Live Microphone Web Audio state
  const [sourceMode, setSourceMode] = useState<SourceMode>('simulated');
  const [micError, setMicError] = useState<string | null>(null);
  const [micSampleRate, setMicSampleRate] = useState<number>(48000);
  const [micFftDb, setMicFftDb] = useState<Float32Array | null>(null);
  const [micTimeCurve, setMicTimeCurve] = useState<TimeSeriesPoint[]>([]);
  const [micPeakTones, setMicPeakTones] = useState<ToneComponent[]>([]);
  const [micEnvelope, setMicEnvelope] = useState<Array<{ freq: number; amp: number }>>([]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const micRafRef = useRef<number>(0);

  const t = COPY[lang];

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  // Compile custom math expression & extract FFT spectrum when waveform === 'custom'
  const compiledCustom = useMemo(() => {
    if (waveform !== 'custom') {
      return { fn: null, error: null };
    }
    return compileMathExpression(customExpr);
  }, [waveform, customExpr]);

  const customSpectralAnalysis = useMemo(() => {
    if (waveform !== 'custom' || !compiledCustom.fn) {
      return null;
    }
    return analyzeCustomExpressionSpectrum(compiledCustom.fn, maxFreq);
  }, [waveform, compiledCustom.fn, maxFreq]);

  // Active harmonic components based on waveform selector
  const activeTones = useMemo(() => {
    if (waveform === 'custom') {
      return customSpectralAnalysis?.tones ?? [];
    }
    return generateHarmonicsForWaveform(
      waveform,
      fundamentalFreq,
      fundamentalAmp,
      fundamentalPhase,
      harmonicCount,
      customTones
    );
  }, [
    waveform,
    customSpectralAnalysis,
    fundamentalFreq,
    fundamentalAmp,
    fundamentalPhase,
    harmonicCount,
    customTones,
  ]);

  const activeDcOffset =
    waveform === 'custom' ? customSpectralAnalysis?.dcOffset ?? 0 : dcOffset;

  // Stop microphone helper
  const stopMicrophone = () => {
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  // Start microphone capture via Web Audio API
  const startMicrophone = async () => {
    setMicError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Web Audio getUserMedia API is not available in this browser context.');
      setSourceMode('simulated');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      audioCtxRef.current = ctx;
      mediaStreamRef.current = stream;
      setMicSampleRate(ctx.sampleRate);
      setIsPlaying(false);
      setSimMode('static');
      setSourceMode('microphone');

      const freqData = new Float32Array(analyser.frequencyBinCount);
      const timeData = new Float32Array(analyser.fftSize);

      const pump = () => {
        analyser.getFloatFrequencyData(freqData);
        analyser.getFloatTimeDomainData(timeData);

        const copyDb = new Float32Array(freqData);
        setMicFftDb(copyDb);

        const nyq = ctx.sampleRate / 2;
        const nBins = copyDb.length;
        const binHz = nyq / nBins;

        // Build spectral envelope (linear scaled 0..5) and detect top 6 peaks
        const env: Array<{ freq: number; amp: number }> = [];
        const peaks: Array<{ freq: number; amp: number }> = [];
        const maxBinsToPlot = Math.min(nBins - 1, Math.ceil(maxFreq / binHz));

        for (let i = 1; i < maxBinsToPlot; i++) {
          const db = copyDb[i];
          const lin = Math.max(0, Math.pow(10, (db + 12) / 20) * 5);
          const fHz = Math.round(i * binHz);
          if (i % 2 === 0) {
            env.push({ freq: fHz, amp: lin });
          }
          if (
            i > 1 &&
            i < maxBinsToPlot - 1 &&
            db > -62 &&
            db > copyDb[i - 1] &&
            db >= copyDb[i + 1]
          ) {
            peaks.push({ freq: fHz, amp: Math.max(0.15, Math.min(8, lin)) });
          }
        }

        peaks.sort((a, b) => b.amp - a.amp);
        const topPeaks: ToneComponent[] = peaks.slice(0, 6).map((p, idx) => ({
          id: `mic-p-${idx}`,
          label: `Peak ${idx + 1}`,
          freq: p.freq,
          amp: Math.round(p.amp * 100) / 100,
          phaseDeg: 0,
        }));
        setMicEnvelope(env);
        setMicPeakTones(topPeaks);

        // Build live time-domain window (first durationMs of buffer)
        const sampleCount = Math.min(
          timeData.length,
          Math.max(32, Math.floor((durationMs / 1000) * ctx.sampleRate))
        );
        const curvePts: TimeSeriesPoint[] = [];
        for (let j = 0; j < sampleCount; j++) {
          const val = timeData[j] * 5;
          curvePts.push({
            tMs: (j / Math.max(1, sampleCount - 1)) * durationMs,
            original: val,
            reconstructed: val * evaluateFilterMagnitude(1000, fc, filterType, filterOrder),
          });
        }
        setMicTimeCurve(curvePts);

        micRafRef.current = requestAnimationFrame(pump);
      };

      micRafRef.current = requestAnimationFrame(pump);
    } catch (err) {
      stopMicrophone();
      setSourceMode('simulated');
      setMicError(
        err instanceof Error ? err.message : 'Microphone permission denied or blocked.'
      );
    }
  };

  useEffect(() => {
    return () => {
      stopMicrophone();
    };
  }, []);

  // Real-time animation loop for Time Scroll, fs Sweep, or Tone 1 Sweep
  useEffect(() => {
    if (!isPlaying || simMode === 'static' || sourceMode === 'microphone') return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setIsPlaying(false);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let dirFs = 1;
    let dirTone = 1;

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      if (simMode === 'time') {
        setTimeOffsetMs((prev) => (prev + dtSec * 0.45) % 20);
      } else if (simMode === 'sweep-fs') {
        setFs((prev) => {
          let next = prev + dirFs * dtSec * 2200;
          if (next >= 18000) {
            next = 18000;
            dirFs = -1;
          } else if (next <= 3000) {
            next = 3000;
            dirFs = 1;
          }
          return Math.round(next / 50) * 50;
        });
      } else if (simMode === 'sweep-tone') {
        if (waveform === 'sine') {
          setCustomTones((prev) => {
            if (prev.length === 0) return prev;
            const first = prev[0];
            let nextF = first.freq + dirTone * dtSec * 1800;
            if (nextF >= 10000) {
              nextF = 10000;
              dirTone = -1;
            } else if (nextF <= 500) {
              nextF = 500;
              dirTone = 1;
            }
            const rounded = Math.round(nextF / 50) * 50;
            return [{ ...first, freq: rounded }, ...prev.slice(1)];
          });
        } else {
          setFundamentalFreq((prev) => {
            let nextF = prev + dirTone * dtSec * 900;
            if (nextF >= 4500) {
              nextF = 4500;
              dirTone = -1;
            } else if (nextF <= 400) {
              nextF = 400;
              dirTone = 1;
            }
            return Math.round(nextF / 50) * 50;
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, simMode, sourceMode, waveform]);

  const allPresets = useMemo(
    () => [...LAB_PRESETS, ...customPresets],
    [customPresets]
  );

  const applyPreset = (preset: LabPreset) => {
    setActivePresetId(preset.id);
    setDcOffset(preset.dcOffset);
    setWaveform(preset.waveform ?? 'sine');
    setCustomTones(preset.tones.map((item) => ({ ...item })));
    if (preset.customExpr) setCustomExpr(preset.customExpr);
    if (preset.fundamentalFreq) setFundamentalFreq(preset.fundamentalFreq);
    if (preset.fundamentalAmp) setFundamentalAmp(preset.fundamentalAmp);
    if (preset.harmonicCount) setHarmonicCount(preset.harmonicCount);
    setFs(preset.fs);
    setFc(preset.fc);
    setFilterType(preset.filterType ?? 'ideal');
    setFilterOrder(preset.filterOrder ?? 4);
    setMode(preset.mode);
    setMaxFreq(preset.maxFreq);
    setKMax(preset.kMax);
    setTimeOffsetMs(0);
    if (sourceMode === 'microphone') {
      stopMicrophone();
      setSourceMode('simulated');
    }
  };

  const handleResetActivePreset = () => {
    const preset = allPresets.find((p) => p.id === activePresetId) ?? LAB_PRESETS[0];
    setIsPlaying(false);
    setSimMode('static');
    applyPreset(preset);
  };

  const handleSaveCustomPreset = () => {
    const idxNum = allPresets.length + 1;
    const newPreset: LabPreset = {
      id: `custom-${Date.now()}`,
      index: idxNum < 10 ? `0${idxNum}` : `${idxNum}`,
      name:
        waveform === 'custom'
          ? `${t.savedLabel} (x(t))`
          : `${t.savedLabel} (${waveform} · ${activeTones[0]?.freq ?? 1000} Hz)`,
      subtitle:
        waveform === 'custom'
          ? customExpr.slice(0, 42)
          : `fₛ = ${fs} Hz · ${filterType} (N=${filterOrder}) fc=${fc} Hz`,
      dcOffset: activeDcOffset,
      waveform,
      tones: customTones.map((item) => ({ ...item })),
      customExpr: waveform === 'custom' ? customExpr : undefined,
      fundamentalFreq,
      fundamentalAmp,
      harmonicCount,
      fs,
      fc,
      filterType,
      filterOrder,
      mode,
      maxFreq,
      kMax,
    };
    const nextList = [...customPresets, newPreset];
    setCustomPresets(nextList);
    setActivePresetId(newPreset.id);
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(nextList));
    } catch {
      // ignore
    }
  };

  const handleDeleteCustomPreset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextList = customPresets.filter((p) => p.id !== id);
    setCustomPresets(nextList);
    if (activePresetId === id) {
      applyPreset(LAB_PRESETS[0]);
    }
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(nextList));
    } catch {
      // ignore
    }
  };

  const handleToneChange = (
    id: string,
    field: 'freq' | 'amp' | 'phaseDeg',
    value: number
  ) => {
    const clamped =
      field === 'freq'
        ? Math.max(0, Math.min(30000, Number.isFinite(value) ? value : 0))
        : field === 'amp'
        ? Math.max(0, Math.min(20, Number.isFinite(value) ? value : 0))
        : Math.max(-180, Math.min(180, Number.isFinite(value) ? value : 0));
    setCustomTones((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: clamped } : item))
    );
  };

  const handleAddTone = () => {
    if (customTones.length >= 6) return;
    const nextFreq = Math.min(12000, Math.round(fs * 0.375));
    setCustomTones((prev) => [
      ...prev,
      {
        id: `tone-${Date.now()}`,
        freq: nextFreq,
        amp: 2,
        phaseDeg: 0,
      },
    ]);
  };

  const handleRemoveTone = (id: string) => {
    if (customTones.length <= 1) return;
    setCustomTones((prev) => prev.filter((item) => item.id !== id));
  };

  const effectiveTones = sourceMode === 'microphone' ? micPeakTones : activeTones;
  const effectiveDc = sourceMode === 'microphone' ? 0 : activeDcOffset;
  const effectiveFs = sourceMode === 'microphone' ? micSampleRate : fs;
  const nyquist = effectiveFs / 2;

  const aliasRows = useMemo(
    () => computeAliasAnalysis(effectiveTones, effectiveFs, fc),
    [effectiveTones, effectiveFs, fc]
  );

  const aliasedCount = useMemo(
    () => aliasRows.filter((r) => r.status === 'aliased').length,
    [aliasRows]
  );

  const analogStems = useMemo(
    () => computeAnalogSpectrum(effectiveDc, effectiveTones, effectiveFs, fc, mode, maxFreq),
    [effectiveDc, effectiveTones, effectiveFs, fc, mode, maxFreq]
  );

  const sampledStems = useMemo(
    () =>
      sourceMode === 'microphone'
        ? analogStems
        : computeSampledSpectrum(effectiveDc, effectiveTones, effectiveFs, fc, mode, maxFreq, kMax),
    [sourceMode, analogStems, effectiveDc, effectiveTones, effectiveFs, fc, mode, maxFreq, kMax]
  );

  const recoveredStems = useMemo(
    () => computeRecoveredSpectrum(sampledStems, fc, mode, filterType, filterOrder),
    [sampledStems, fc, mode, filterType, filterOrder]
  );

  const sharedMaxAmp = useMemo(() => {
    let m = 1;
    for (const list of [analogStems, sampledStems, recoveredStems]) {
      for (const s of list) {
        if (s.amp > m) m = s.amp;
      }
    }
    return Math.ceil(m * 1.15 * 2) / 2;
  }, [analogStems, sampledStems, recoveredStems]);

  const customAnalogEnvelope = useMemo(() => {
    if (waveform !== 'custom' || !customSpectralAnalysis) return undefined;
    const pos = customSpectralAnalysis.envelope;
    if (mode !== 'bilateral') return pos;
    const neg = pos
      .filter((pt) => pt.freq > 0)
      .reverse()
      .map((pt) => ({ freq: -pt.freq, amp: pt.amp }));
    return [...neg, ...pos];
  }, [waveform, customSpectralAnalysis, mode]);

  const timeDomain = useMemo(() => {
    if (sourceMode === 'microphone') {
      const samples: SamplePoint[] = [];
      return {
        curve: micTimeCurve,
        samples,
        hasReconstructionError: false,
      };
    }
    return computeTimeDomainData(
      activeDcOffset,
      activeTones,
      fs,
      fc,
      durationMs,
      timeOffsetMs,
      filterType,
      filterOrder,
      waveform === 'custom' ? compiledCustom.fn : null
    );
  }, [
    sourceMode,
    micTimeCurve,
    activeDcOffset,
    activeTones,
    fs,
    fc,
    durationMs,
    timeOffsetMs,
    filterType,
    filterOrder,
    waveform,
    compiledCustom.fn,
  ]);

  const pythonScript = useMemo(
    () =>
      generatePythonScript(
        activeDcOffset,
        activeTones,
        fs,
        fc,
        mode,
        maxFreq,
        kMax,
        waveform,
        filterType,
        filterOrder,
        waveform === 'custom' ? customExpr : undefined
      ),
    [
      activeDcOffset,
      activeTones,
      fs,
      fc,
      mode,
      maxFreq,
      kMax,
      waveform,
      filterType,
      filterOrder,
      customExpr,
    ]
  );

  const handleCopyPython = async () => {
    try {
      await navigator.clipboard.writeText(pythonScript);
      setCopiedPython(true);
      setTimeout(() => setCopiedPython(false), 1800);
    } catch {
      setCopiedPython(false);
    }
  };

  const handleSimModeSelect = (nextMode: SimMode) => {
    if (sourceMode === 'microphone') {
      stopMicrophone();
      setSourceMode('simulated');
    }
    setSimMode(nextMode);
    if (nextMode === 'static') {
      setIsPlaying(false);
      setTimeOffsetMs(0);
    } else {
      setIsPlaying(true);
    }
  };

  const filterDisplayName =
    filterType === 'ideal'
      ? t.filterIdeal
      : filterType === 'real'
      ? t.filterReal
      : filterType === 'rectangular'
      ? t.filterRect
      : t.filterButter;

  // Shared Control Panels: 01 Presets -> 02 Signal Components -> 03 Sampling & Filter
  const controlsContent = (
    <div className="space-y-4">
      {/* 01. Lab Exercise Presets */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.labExercises}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.labExercisesSub}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveCustomPreset}
            title={t.savePreset}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 rounded border border-blue-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.savePreset}</span>
          </button>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {allPresets.map((preset) => {
            const isActive = preset.id === activePresetId;
            const isCustom = preset.id.startsWith('custom-');
            return (
              <div
                key={preset.id}
                onClick={() => applyPreset(preset)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    applyPreset(preset);
                  }
                }}
                className={`w-full text-left px-4 py-2.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-50/80 dark:bg-sky-950/50 text-slate-900 dark:text-white'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">
                    {preset.index}. {preset.name}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {isActive && (
                      <span className="text-[11px] font-mono text-blue-700 dark:text-sky-400">
                        {t.active}
                      </span>
                    )}
                    {isCustom && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteCustomPreset(preset.id, e)}
                        aria-label="Delete custom preset"
                        className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {preset.subtitle}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 02. Signal Components (PLACED BEFORE Sampling & Filter Parameters) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3.5">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.signalComponents}
          </h2>
          {waveform === 'sine' && (
            <button
              type="button"
              onClick={handleAddTone}
              disabled={customTones.length >= 6}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-sky-400 hover:text-blue-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.addTone}</span>
            </button>
          )}
        </div>

        {/* Waveform Selector */}
        <div>
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            {t.waveformType}
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(
              [
                { id: 'sine', label: t.wfSine },
                { id: 'square', label: t.wfSquare },
                { id: 'triangle', label: t.wfTriangle },
                { id: 'sawtooth', label: t.wfSawtooth },
                { id: 'custom', label: t.wfCustom },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWaveform(opt.id)}
                className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  opt.id === 'custom' ? 'col-span-2' : ''
                } ${
                  waveform === opt.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* DC Component (hidden in custom expression mode since FFT extracts DC automatically) */}
        {waveform !== 'custom' && (
          <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="dc-slider"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.dcOffset}
              </label>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
                {dcOffset.toFixed(1)}
              </span>
            </div>
            <input
              id="dc-slider"
              type="range"
              min={0}
              max={5}
              step={0.5}
              value={dcOffset}
              onChange={(e) => setDcOffset(Number(e.target.value))}
              className="w-full lab-slider"
            />
          </div>
        )}

        {/* Custom Expression OR Multi-Sine Tones OR Periodic Waveform Fundamental + Harmonics */}
        {waveform === 'custom' ? (
          <div className="space-y-3">
            <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md space-y-2.5">
              <div>
                <label
                  htmlFor="custom-expr-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t.customExprLabel}
                </label>
                <div className="flex items-stretch rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/40">
                  <span className="px-2.5 py-2 text-xs font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 flex items-center shrink-0">
                    x(t) =
                  </span>
                  <textarea
                    id="custom-expr-input"
                    rows={2}
                    value={customExpr}
                    onChange={(e) => setCustomExpr(e.target.value)}
                    spellCheck={false}
                    placeholder="5*cos(2*pi*1000*t) + 2*sin(2*pi*3500*t)"
                    className="w-full px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 bg-transparent outline-none resize-none"
                  />
                </div>
                {compiledCustom.error ? (
                  <p className="mt-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
                    ✖ {compiledCustom.error}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {t.customExprValid(activeTones.length, activeDcOffset)}
                  </p>
                )}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.customExprHelp}
              </p>

              <div>
                <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  {t.customExprExamples}
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {[
                    '5*cos(2*pi*1000*t) + 2*sin(2*pi*3500*t)',
                    '1 + 4*cos(2*pi*2000*t) + 2*cos(2*pi*5000*t)',
                    '3*cos(2*pi*1500*t)*cos(2*pi*4000*t)',
                    '4*exp(-1200*t)*cos(2*pi*3000*t)',
                  ].map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setCustomExpr(example)}
                      className={`text-left px-2 py-1.5 rounded border text-[11px] font-mono truncate transition-colors ${
                        customExpr.trim() === example
                          ? 'bg-blue-50 dark:bg-sky-950/60 border-blue-300 dark:border-sky-700 text-blue-900 dark:text-sky-200'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {activeTones.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                <div className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {t.generatedHarmonics} (FFT)
                </div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-[11px] font-mono tabular-nums">
                  {activeTones.map((h) => (
                    <div
                      key={h.id}
                      className="px-2.5 py-1 flex items-center justify-between text-slate-700 dark:text-slate-300"
                    >
                      <span className="font-semibold">{h.label}</span>
                      <span>{h.freq.toLocaleString()} Hz</span>
                      <span>A={h.amp.toFixed(2)}</span>
                      <span className="text-slate-400">{h.phaseDeg ?? 0}°</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : waveform === 'sine' ? (
          <div className="space-y-3">
            {customTones.map((tone, idx) => {
              const row = aliasRows[idx];
              const isAliased = row?.status === 'aliased';
              const isNyquist = row?.status === 'nyquist';
              return (
                <div
                  key={tone.id}
                  className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {t.tone} {idx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[11px] font-mono font-medium ${
                          isAliased
                            ? 'text-rose-700 dark:text-rose-400'
                            : isNyquist
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isAliased
                          ? t.aliasedTo(row.foldedFreq)
                          : isNyquist
                          ? t.atNyquist
                          : t.inBand}
                      </span>
                      {customTones.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTone(tone.id)}
                          aria-label={`Remove tone ${idx + 1}`}
                          className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors p-0.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] text-slate-600 dark:text-slate-400">
                        {t.freqLabel}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={30000}
                        step={250}
                        value={tone.freq}
                        onChange={(e) =>
                          handleToneChange(tone.id, 'freq', Number(e.target.value))
                        }
                        aria-label={`Tone ${idx + 1} frequency numeric`}
                        className="w-20 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <input
                      type="range"
                      min={250}
                      max={15000}
                      step={250}
                      value={Math.min(15000, tone.freq)}
                      onChange={(e) =>
                        handleToneChange(tone.id, 'freq', Number(e.target.value))
                      }
                      aria-label={`Tone ${idx + 1} frequency`}
                      className="w-full lab-slider"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          {t.ampLabel}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] font-medium text-slate-900 dark:text-slate-100">
                          {tone.amp.toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={10}
                        step={0.5}
                        value={tone.amp}
                        onChange={(e) =>
                          handleToneChange(tone.id, 'amp', Number(e.target.value))
                        }
                        aria-label={`Tone ${idx + 1} amplitude`}
                        className="w-full lab-slider"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          {t.phaseLabel}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] font-medium text-slate-900 dark:text-slate-100">
                          {tone.phaseDeg ?? 0}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={15}
                        value={tone.phaseDeg ?? 0}
                        onChange={(e) =>
                          handleToneChange(tone.id, 'phaseDeg', Number(e.target.value))
                        }
                        aria-label={`Tone ${idx + 1} phase`}
                        className="w-full lab-slider"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md space-y-2.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    {t.fundamentalFreq}
                  </span>
                  <input
                    type="number"
                    min={100}
                    max={10000}
                    step={100}
                    value={fundamentalFreq}
                    onChange={(e) =>
                      setFundamentalFreq(Math.max(100, Math.min(10000, Number(e.target.value) || 100)))
                    }
                    className="w-20 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                  />
                </div>
                <input
                  type="range"
                  min={250}
                  max={5000}
                  step={50}
                  value={Math.min(5000, fundamentalFreq)}
                  onChange={(e) => setFundamentalFreq(Number(e.target.value))}
                  className="w-full lab-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                      {t.fundamentalAmp}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] font-medium">
                      {fundamentalAmp.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={10}
                    step={0.5}
                    value={fundamentalAmp}
                    onChange={(e) => setFundamentalAmp(Number(e.target.value))}
                    className="w-full lab-slider"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                      {t.fundamentalPhase}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] font-medium">
                      {fundamentalPhase}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={15}
                    value={fundamentalPhase}
                    onChange={(e) => setFundamentalPhase(Number(e.target.value))}
                    className="w-full lab-slider"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    {t.harmonicsCount}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold">
                    {harmonicCount}
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={12}
                  step={1}
                  value={harmonicCount}
                  onChange={(e) => setHarmonicCount(Number(e.target.value))}
                  className="w-full lab-slider"
                />
              </div>
            </div>

            {/* Auto-computed harmonics compact list */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <div className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                {t.generatedHarmonics}
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-[11px] font-mono tabular-nums">
                {activeTones.map((h) => (
                  <div
                    key={h.id}
                    className="px-2.5 py-1 flex items-center justify-between text-slate-700 dark:text-slate-300"
                  >
                    <span className="font-semibold">{h.label}</span>
                    <span>{h.freq.toLocaleString()} Hz</span>
                    <span>A={h.amp.toFixed(2)}</span>
                    <span className="text-slate-400">{h.phaseDeg ?? 0}°</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 03. Sampling & Filter Parameters (PLACED BELOW Signal Components) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
        <div className="border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.samplingParams}
          </h2>
        </div>

        {/* Sampling Rate fs */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="fs-slider"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.samplingRate}
            </label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1000}
                max={40000}
                step={250}
                value={fs}
                onChange={(e) =>
                  setFs(Math.max(1000, Math.min(40000, Number(e.target.value) || 1000)))
                }
                aria-label="Sampling rate Hz"
                className="w-20 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
              />
              <span className="text-[11px] font-mono text-slate-400">Hz</span>
            </div>
          </div>
          <input
            id="fs-slider"
            type="range"
            min={2000}
            max={24000}
            step={250}
            value={Math.min(24000, fs)}
            onChange={(e) => setFs(Number(e.target.value))}
            className="w-full lab-slider"
          />
          <div className="flex justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500 mt-1">
            <span>2 kHz</span>
            <span>Nyquist: {(fs / 2).toLocaleString()} Hz</span>
            <span>24 kHz</span>
          </div>
        </div>

        {/* Filter Type Selector */}
        <div>
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            {t.filterType}
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(
              [
                { id: 'ideal', label: t.filterIdeal },
                { id: 'real', label: t.filterReal },
                { id: 'rectangular', label: t.filterRect },
                { id: 'butterworth', label: t.filterButter },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterType(opt.id)}
                className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  filterType === opt.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Order (N) Stepper + Direct Preset */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.filterOrder}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterOrder((n) => Math.max(1, n - 1))}
                disabled={filterOrder <= 1}
                aria-label="Decrease filter order"
                className="w-7 h-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-10 text-center font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-white">
                N={filterOrder}
              </span>
              <button
                type="button"
                onClick={() => setFilterOrder((n) => Math.min(10, n + 1))}
                disabled={filterOrder >= 10}
                aria-label="Increase filter order"
                className="w-7 h-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={filterOrder}
            onChange={(e) => setFilterOrder(Number(e.target.value))}
            aria-label="Filter order N"
            className="w-full lab-slider"
          />
        </div>

        {/* Filter Cutoff fc */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="fc-slider"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.lpfCutoff}
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFc(fs / 2)}
                className="text-[11px] font-mono text-blue-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                {t.setNyquist}
              </button>
              <input
                type="number"
                min={250}
                max={30000}
                step={250}
                value={fc}
                onChange={(e) =>
                  setFc(Math.max(250, Math.min(30000, Number(e.target.value) || 250)))
                }
                aria-label="LPF cutoff Hz"
                className="w-20 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <input
            id="fc-slider"
            type="range"
            min={500}
            max={16000}
            step={250}
            value={Math.min(16000, fc)}
            onChange={(e) => setFc(Number(e.target.value))}
            className="w-full lab-slider"
          />
        </div>

        {/* Spectrum Representation */}
        <div>
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            {t.representation}
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(
              [
                { id: 'bilateral', label: t.bilateral },
                { id: 'unilateral', label: t.unilateral },
                { id: 'folded', label: t.folded },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 truncate ${
                  mode === opt.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Frequency Span & Replicas */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.span}
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              {[10000, 20000, 40000].map((span) => (
                <button
                  key={span}
                  type="button"
                  onClick={() => setMaxFreq(span)}
                  className={`py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                    maxFreq === span
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {span / 1000}k
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.replicas}
              </span>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
                ±{kMax}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={6}
              step={1}
              value={kMax}
              onChange={(e) => setKMax(Number(e.target.value))}
              aria-label="Replication index range k"
              className="w-full lab-slider mt-2"
            />
          </div>
        </div>
      </section>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 transition-colors">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#spectra-stage"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            SpectrumLab
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#spectra-stage"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navSpectra}
            </a>
            <a
              href="#spectrogram-stage"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navSpectrogram}
            </a>
            <a
              href="#time-waveform"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navWaveform}
            </a>
            <a
              href="#alias-table"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navAlias}
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleResetActivePreset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.resetPreset}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Adaptive Workspace Toolbar */}
      <div className="bg-white/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 transition-colors">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Sidebar / Drawer + Source Mode (Simulated vs Live Mic) + Sweep Animation */}
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.controls}</span>
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {sidebarOpen ? (
                <>
                  <PanelLeftClose className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.hidePanel}</span>
                </>
              ) : (
                <>
                  <PanelLeftOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.showPanel}</span>
                </>
              )}
            </button>

            {/* Input Source: Simulated vs Web Audio Microphone */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => {
                  stopMicrophone();
                  setSourceMode('simulated');
                  setMicError(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  sourceMode === 'simulated'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.sourceSim}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (sourceMode === 'microphone') {
                    stopMicrophone();
                    setSourceMode('simulated');
                  } else {
                    startMicrophone();
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  sourceMode === 'microphone'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {sourceMode === 'microphone' ? (
                  <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{sourceMode === 'microphone' ? t.stopMic : t.sourceMic}</span>
              </button>
            </div>

            {/* Live Dynamic Simulation Controls (Simulated mode) */}
            {sourceMode === 'simulated' && (
              <>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md overflow-x-auto max-w-full">
                  {(
                    [
                      { id: 'static', label: t.simStatic },
                      { id: 'time', label: t.simTime },
                      { id: 'sweep-fs', label: t.simSweepFs },
                      { id: 'sweep-tone', label: t.simSweepTone },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSimModeSelect(item.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        simMode === item.id
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {simMode !== 'static' && (
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 dark:bg-sky-500 text-white dark:text-slate-950 hover:bg-blue-700 dark:hover:bg-sky-400 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.pause}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.play}</span>
                      </>
                    )}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Right: Layout Mode, Theme Switch, Language Switch */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setStageLayout('stacked')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  stageLayout === 'stacked'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.stacked}
              </button>
              <button
                type="button"
                onClick={() => setStageLayout('tabbed')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  stageLayout === 'tabbed'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.tabbed}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? t.themeLight : t.themeDark}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>{t.themeLight}</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                  <span>{t.themeDark}</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              {(['fr', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1 text-xs font-mono uppercase rounded transition-colors whitespace-nowrap shrink-0 ${
                    lang === code
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Microphone permission / iframe notice */}
      {micError && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                {t.micErrorTitle} ({micError})
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                {t.micErrorHint}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-900 text-white rounded-md hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.openDedicatedTab}</span>
              </a>
              <button
                type="button"
                onClick={() => setMicError(null)}
                aria-label="Dismiss alert"
                className="p-1.5 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile / Tablet Quick Preset Strip */}
      <div className="lg:hidden bg-slate-100/70 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 px-4 py-2 overflow-x-auto">
        <div className="flex items-center gap-2">
          {allPresets.map((preset) => {
            const isActive = preset.id === activePresetId;
            return (
              <button
                key={`mob-${preset.id}`}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-blue-600 dark:bg-sky-500 text-white dark:text-slate-950 border-blue-600 dark:border-sky-500'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {preset.index}. {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile Slide-Over Controls Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label={t.controls}
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative w-full max-w-sm bg-slate-50 dark:bg-slate-950 h-full overflow-y-auto p-4 shadow-xl z-10 border-r border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.controls}
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close controls"
                className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {controlsContent}
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 flex flex-col lg:flex-row gap-6 items-start flex-1">
        {/* Desktop Left Control Column */}
        {sidebarOpen && (
          <aside className="hidden lg:block w-[360px] shrink-0">
            {controlsContent}
          </aside>
        )}

        {/* Main Viewport / Stage */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {/* Top KPI Summary Row */}
          <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.samplingRate}
              </div>
              <div className="mt-1 flex items-baseline">
                <span className="text-xl font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {effectiveFs.toLocaleString()}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">Hz</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.nyquistLimit}
              </div>
              <div className="mt-1 flex items-baseline">
                <span className="text-xl font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {nyquist.toLocaleString()}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">Hz</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {filterDisplayName} (N={filterOrder})
              </div>
              <div className="mt-1 flex items-baseline">
                <span className="text-xl font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {fc.toLocaleString()}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">Hz</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.samplingIntegrity}
              </div>
              <div className="mt-1 flex items-baseline">
                {sourceMode === 'microphone' ? (
                  <span className="text-base font-semibold text-sky-700 dark:text-sky-400">
                    {t.micLiveBadge}
                  </span>
                ) : (
                  <span
                    className={`text-base font-semibold ${
                      aliasedCount > 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {aliasedCount > 0 ? t.aliasedCount(aliasedCount) : t.aliasFree}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* 3-Stage Synchronized Spectrum Plots with Upward Arrows & |H(f)| Curve */}
          <div id="spectra-stage" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div>
                <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {t.pipelineTitle}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.pipelineSub}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-blue-600 dark:text-sky-400 font-mono text-xs leading-none">▲</span>
                  {t.legendBaseband}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-slate-500 font-mono text-xs leading-none">▲</span>
                  {t.legendReplica}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-rose-600 dark:text-rose-400 font-mono text-xs leading-none">△</span>
                  {t.legendAliased}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 bg-emerald-600 dark:bg-emerald-400 inline-block" />
                  {t.legendFilter}
                </span>
              </div>
            </div>

            {stageLayout === 'tabbed' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'analog', label: '1. X(f) Analog' },
                    { id: 'sampled', label: '2. Xₛ(f) Sampled' },
                    { id: 'recovered', label: '3. X̂(f) Filtered' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveStageTab(tab.id)}
                    className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeStageTab === tab.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {(stageLayout === 'stacked' || activeStageTab === 'analog') && (
              <StemSpectrumPlot
                title={t.stage1Title}
                subtitle={
                  sourceMode === 'microphone'
                    ? `Live FFT peaks (${micSampleRate} Hz)`
                    : `${waveform.toUpperCase()} · ${effectiveDc > 0 ? 'DC + ' : ''}${
                        mode === 'bilateral' ? '±fᵢ · Aᵢ / 2' : '+fᵢ · Aᵢ / 2'
                      }`
                }
                stems={analogStems}
                mode={sourceMode === 'microphone' ? 'unilateral' : mode}
                maxFreq={maxFreq}
                fs={effectiveFs}
                fc={fc}
                filterType={filterType}
                filterOrder={filterOrder}
                maxAmp={sharedMaxAmp}
                showNyquist={true}
                stageType="analog"
                linkedFreq={linkedFreq}
                onHoverFreq={setLinkedFreq}
                isDark={isDark}
                lang={lang}
                envelopePoints={
                  sourceMode === 'microphone' ? micEnvelope : customAnalogEnvelope
                }
              />
            )}

            {(stageLayout === 'stacked' || activeStageTab === 'sampled') && (
              <StemSpectrumPlot
                title={t.stage2Title}
                subtitle={
                  sourceMode === 'microphone'
                    ? `Live spectrum with |H(f)| overlay (${filterDisplayName}, N=${filterOrder})`
                    : mode === 'folded'
                    ? `|fᵢ + k·fₛ| · k ∈ [${-kMax}, +${kMax}]`
                    : mode === 'unilateral'
                    ? `k·fₛ + fᵢ · k ∈ [0, +${kMax}]`
                    : `k·fₛ ± fᵢ · k ∈ [${-kMax}, +${kMax}]`
                }
                stems={sampledStems}
                mode={sourceMode === 'microphone' ? 'unilateral' : mode}
                maxFreq={maxFreq}
                fs={effectiveFs}
                fc={fc}
                filterType={filterType}
                filterOrder={filterOrder}
                maxAmp={sharedMaxAmp}
                showLpfBand={true}
                stageType="sampled"
                linkedFreq={linkedFreq}
                onHoverFreq={setLinkedFreq}
                isDark={isDark}
                lang={lang}
                envelopePoints={sourceMode === 'microphone' ? micEnvelope : undefined}
              />
            )}

            {(stageLayout === 'stacked' || activeStageTab === 'recovered') && (
              <StemSpectrumPlot
                title={t.stage3Title(filterDisplayName, filterOrder, fc)}
                subtitle={t.stage3Sub}
                stems={recoveredStems}
                mode={sourceMode === 'microphone' ? 'unilateral' : mode}
                maxFreq={maxFreq}
                fs={effectiveFs}
                fc={fc}
                filterType={filterType}
                filterOrder={filterOrder}
                maxAmp={sharedMaxAmp}
                showLpfBand={true}
                stageType="recovered"
                linkedFreq={linkedFreq}
                onHoverFreq={setLinkedFreq}
                isDark={isDark}
                lang={lang}
              />
            )}
          </div>

          {/* Time–Frequency Spectrogram */}
          <SpectrogramPlot
            stems={analogStems}
            sampledStems={sampledStems}
            recoveredStems={recoveredStems}
            maxFreq={maxFreq}
            isDark={isDark}
            lang={lang}
            sourceMode={sourceMode}
            micFftDb={micFftDb}
            micSampleRate={micSampleRate}
            isAnimating={isPlaying}
          />

          {/* Time-Domain Waveform */}
          <TimeWaveformPlot
            curve={timeDomain.curve}
            samples={timeDomain.samples}
            hasReconstructionError={timeDomain.hasReconstructionError}
            durationMs={durationMs}
            onDurationChange={setDurationMs}
            isDark={isDark}
            lang={lang}
          />

          {/* Alias Calculation & Synthesis Components Table + Excel Export */}
          <section
            id="alias-table"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.aliasTableTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.aliasTableSub(nyquist)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportComponentsToExcel(
                    effectiveDc,
                    effectiveTones,
                    effectiveFs,
                    fc,
                    waveform,
                    filterType,
                    filterOrder
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.exportExcel}</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50/40 dark:bg-slate-950/40">
                    <th className="py-2.5 px-4">{t.tone}</th>
                    <th className="py-2.5 px-4">fᵢ (Hz)</th>
                    <th className="py-2.5 px-4">Aᵢ</th>
                    <th className="py-2.5 px-4">dB</th>
                    <th className="py-2.5 px-4">φᵢ (°)</th>
                    <th className="py-2.5 px-4">Aᵢ / 2</th>
                    <th className="py-2.5 px-4">|f − fₛ|</th>
                    <th className="py-2.5 px-4">Fold (Hz)</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono tabular-nums">
                  {effectiveDc > 0 && (
                    <tr className="text-slate-700 dark:text-slate-300">
                      <td className="py-2.5 px-4 font-sans font-medium">DC</td>
                      <td className="py-2.5 px-4">0</td>
                      <td className="py-2.5 px-4">{effectiveDc.toFixed(2)}</td>
                      <td className="py-2.5 px-4">
                        {(20 * Math.log10(effectiveDc)).toFixed(1)}
                      </td>
                      <td className="py-2.5 px-4">0°</td>
                      <td className="py-2.5 px-4">{effectiveDc.toFixed(2)}</td>
                      <td className="py-2.5 px-4">{effectiveFs.toLocaleString()}</td>
                      <td className="py-2.5 px-4">0</td>
                      <td className="py-2.5 px-4 font-sans font-medium text-emerald-700 dark:text-emerald-400">
                        {t.inBand}
                      </td>
                    </tr>
                  )}
                  {aliasRows.map((row) => (
                    <tr
                      key={row.id}
                      className="text-slate-800 dark:text-slate-200 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-4 font-sans font-medium">{row.label}</td>
                      <td className="py-2.5 px-4 font-semibold">
                        {row.freq.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4">{row.amp.toFixed(3)}</td>
                      <td className="py-2.5 px-4">{row.ampDb.toFixed(1)}</td>
                      <td className="py-2.5 px-4">{row.phaseDeg}°</td>
                      <td className="py-2.5 px-4">{row.halfAmp.toFixed(3)}</td>
                      <td className="py-2.5 px-4">{row.directAlias.toLocaleString()}</td>
                      <td className="py-2.5 px-4 font-semibold">
                        {row.foldedFreq.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 font-sans font-medium whitespace-nowrap">
                        {row.status === 'aliased' ? (
                          <span className="text-rose-700 dark:text-rose-400">
                            {t.aliasedTo(row.foldedFreq)}
                          </span>
                        ) : row.status === 'nyquist' ? (
                          <span className="text-amber-700 dark:text-amber-400">
                            {t.atNyquist}
                          </span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {t.clean}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Runnable Python Script Generator (with upward arrows) */}
          <section
            id="python-export"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.pythonTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.pythonSub}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyPython}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {copiedPython ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>{t.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.copyPython}</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-slate-950/60 overflow-x-auto leading-relaxed">
              <code>{pythonScript}</code>
            </pre>
          </section>
        </main>
      </div>
    </div>
  );
}
