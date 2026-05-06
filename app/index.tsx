import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Audio } from 'expo-av';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  useFonts,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';

// ─── palette ──────────────────────────────────────────────────────────────────

const C = {
  page:   '#F3EDE0',
  card:   '#FFFFFF',
  dark:   '#1A1A1A',
  yellow: '#F5C430',
  mid:    '#7A6040',
  light:  '#C0AA88',
  prog:   '#EDE5D8',
};

// Per-card accent (header bg) and its locked-state muted version
const ACCENTS = ['#FFE072', '#A8ECBC', '#A0D4F0', '#FFB8A0'] as const;
const LOCKED  = ['#EDE5C8', '#D0E8D0', '#C8D8E8', '#EED8CC'] as const;

// Heatmap tile shades (0 = none → 4 = all done)
const SHADE = ['rgba(255,255,255,0.45)', '#F5D060', '#E8A030', '#C06010', '#1A1A1A'] as const;

const DAY_LABELS  = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTH_NAMES = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];

const DURATION = 15 * 60;
const TILE_GAP = 3;

type TimerState = 'idle' | 'running' | 'done';
type MonthData  = Record<string, number>;

// ─── helpers ──────────────────────────────────────────────────────────────────

const getMonthKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const getDayKey = (d = new Date()) => String(d.getDate()).padStart(2, '0');
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const firstDayOffset = (y: number, m: number) => {
  const js = new Date(y, m, 1).getDay();
  return js === 0 ? 6 : js - 1;
};
const fmt = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

async function playDone() {
  try {
    await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
    const { sound } = await Audio.Sound.createAsync(require('../assets/done.wav'));
    await sound.playAsync();
    sound.setOnPlaybackStatusUpdate(st => {
      if (st.isLoaded && st.didJustFinish) sound.unloadAsync();
    });
  } catch (_) {}
}

// ─── 3D shadow card wrapper ───────────────────────────────────────────────────

function ShadowCard({ children, locked }: { children: React.ReactNode; locked?: boolean }) {
  return (
    <View style={styles.shadowWrap}>
      <View style={[styles.shadowLayer, locked && styles.shadowLayerLocked]} />
      <View style={[styles.shadowCard, locked && styles.shadowCardLocked]}>
        {children}
      </View>
    </View>
  );
}

// ─── heatmap ──────────────────────────────────────────────────────────────────

function HeatmapGrid({ data, onReset }: { data: MonthData; onReset: () => void }) {
  const [containerWidth, setContainerWidth] = useState(0);
  const tileSize = containerWidth > 0 ? Math.floor((containerWidth - 6 * TILE_GAP) / 7) : 0;

  const now      = new Date();
  const year     = now.getFullYear();
  const month    = now.getMonth();
  const todayNum = now.getDate();
  const total    = daysInMonth(year, month);
  const offset   = firstDayOffset(year, month);
  const rowCount = Math.ceil((offset + total) / 7);

  const rows: (number | null)[][] = Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => {
      const d = r * 7 + c - offset + 1;
      return d >= 1 && d <= total ? d : null;
    })
  );

  return (
    <ShadowCard>
      <View style={styles.gridCard}>
        <View style={styles.gridHeader}>
          <View>
            <Text style={styles.gridMonth}>{MONTH_NAMES[month]} {year}</Text>
            <Text style={styles.gridSub}>Daily practice streak</Text>
          </View>
          <TouchableOpacity onPress={onReset} activeOpacity={0.7} style={styles.resetBtn}>
            <Text style={styles.resetBtnText}>Reset</Text>
          </TouchableOpacity>
        </View>

        {/* Day labels — measures actual inner width */}
        <View
          style={[styles.gridRow, { marginBottom: 6 }]}
          onLayout={e => setContainerWidth(e.nativeEvent.layout.width)}
        >
          {DAY_LABELS.map((lbl, i) => (
            <View
              key={i}
              style={{ width: tileSize || undefined, flex: tileSize ? undefined : 1, alignItems: 'center' }}
            >
              <Text style={styles.gridDayLabel}>{lbl}</Text>
            </View>
          ))}
        </View>

        {tileSize > 0 && rows.map((row, ri) => (
          <View key={ri} style={[styles.gridRow, ri < rows.length - 1 && { marginBottom: TILE_GAP }]}>
            {row.map((dayNum, ci) => {
              if (dayNum === null) {
                return <View key={ci} style={{ width: tileSize, height: tileSize, marginRight: ci < 6 ? TILE_GAP : 0 }} />;
              }
              const isFuture = dayNum > todayNum;
              const isToday  = dayNum === todayNum;
              const count    = data[String(dayNum).padStart(2, '0')] ?? 0;
              return (
                <View
                  key={ci}
                  style={{
                    width: tileSize,
                    height: tileSize,
                    marginRight: ci < 6 ? TILE_GAP : 0,
                    borderRadius: 3,
                    backgroundColor: isFuture ? 'rgba(255,255,255,0.25)' : SHADE[count],
                    borderWidth: isToday ? 2 : 0,
                    borderColor: C.dark,
                    opacity: isFuture ? 0.5 : 1,
                  }}
                />
              );
            })}
          </View>
        ))}

        <View style={styles.legend}>
          <Text style={styles.legendLabel}>None</Text>
          {SHADE.map((color, i) => (
            <View key={i} style={[styles.legendTile, { backgroundColor: color, borderRadius: 2 }]} />
          ))}
          <Text style={styles.legendLabel}>All 4</Text>
        </View>
      </View>
    </ShadowCard>
  );
}

// ─── exercise data ────────────────────────────────────────────────────────────

interface Exercise {
  id: number; num: string; shape: string;
  title: string; subtitle: string;
  description: string; steps: string[];
}

const EXERCISES: Exercise[] = [
  {
    id: 1, num: '01', shape: '○',
    title: 'Box Breathing', subtitle: 'Nervous system reset',
    description: 'Activates the parasympathetic nervous system. Kills anxiety and cortisol at the root. Used by Navy SEALs before high-stress ops.',
    steps: [
      'Inhale slowly through nose — 4 counts',
      'Hold lungs full — 4 counts',
      'Exhale slowly through mouth — 4 counts',
      'Hold lungs empty — 4 counts',
      'Repeat the box for the full 15 min',
    ],
  },
  {
    id: 2, num: '02', shape: '□',
    title: '4-7-8 Breathing', subtitle: 'Deep calm & focus entry',
    description: 'Slows heart rate, dumps stress hormones, drops you into a focused-calm state. Gateway drug to deep meditation.',
    steps: [
      'Inhale through nose — 4 counts',
      'Hold — 7 counts (this is the key part)',
      'Exhale through mouth — 8 counts',
      '6 breath cycles per round, rest 1 min, repeat',
    ],
  },
  {
    id: 3, num: '03', shape: '△',
    title: 'Single-Point Focus / Trataka', subtitle: 'Concentration builder',
    description: 'Trains the focus muscle directly. Pick one object — candle flame, a dot on wall, or close eyes and visualize a flame. Anytime mind wanders, pull it back with zero judgment.',
    steps: [
      'Fix your gaze or inner eye on one point',
      'Breathe naturally — no pattern needed',
      'When mind drifts, notice it, return',
      'Extend attention hold each session',
      'Last 2 min: eyes closed, hold the image',
    ],
  },
  {
    id: 4, num: '04', shape: '⬡',
    title: 'Body Scan + Breath Anchor', subtitle: 'Integration & stillness',
    description: 'Seals the session. Moves awareness through the body top-to-bottom while keeping breath as the anchor. Builds interoceptive awareness and long-duration calm.',
    steps: [
      'Slow belly breath — 5s in, 5s out',
      'Scan from top of head downward slowly',
      "Notice sensation in each zone, don't react",
      'Return to breath if you lose the scan',
      'End with 2 min of total stillness',
    ],
  },
];

// ─── exercise card ────────────────────────────────────────────────────────────

function ExerciseCard({
  exercise,
  isLocked,
  onComplete,
}: {
  exercise: Exercise;
  isLocked: boolean;
  onComplete: (id: number) => void;
}) {
  const [expanded,  setExpanded]  = useState(false);
  const [state,     setState]     = useState<TimerState>('idle');
  const [remaining, setRemaining] = useState(DURATION);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const progress = (DURATION - remaining) / DURATION;

  const idx    = exercise.id - 1;
  const accent = isLocked ? LOCKED[idx] : ACCENTS[idx];

  const completeFired = useRef(false);

  const start = useCallback(() => {
    if (isLocked) return;
    completeFired.current = false;
    setState('running');
    interval.current = setInterval(() => {
      setRemaining(prev => {
        if (prev <= 1) {
          clearInterval(interval.current!);
          setState('done');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [isLocked]);

  // Fire side-effects only once, outside any render/updater cycle
  useEffect(() => {
    if (state === 'done' && !completeFired.current) {
      completeFired.current = true;
      playDone();
      onComplete(exercise.id);
    }
  }, [state, exercise.id, onComplete]);

  const cancel = useCallback(() => {
    if (interval.current) clearInterval(interval.current);
    setState('idle');
    setRemaining(DURATION);
  }, []);

  useEffect(() => () => { if (interval.current) clearInterval(interval.current); }, []);

  const isDone = state === 'done';

  return (
    <ShadowCard locked={isLocked}>
      {/* ── Coloured header (tap to expand) ── */}
      <TouchableOpacity
        activeOpacity={isLocked ? 1 : 0.8}
        onPress={() => { if (!isLocked) setExpanded(e => !e); }}
        style={[styles.cardHeader, { backgroundColor: accent }]}
      >
        <View style={styles.cardMeta}>
          <Text style={styles.cardNum}>{exercise.num}</Text>
          <Text style={styles.cardShape}>{exercise.shape}</Text>
        </View>
        <View style={styles.cardTitleBlock}>
          <Text style={[styles.cardTitle, isLocked && { color: C.mid }]}>{exercise.title}</Text>
          <Text style={[styles.cardSubtitle, isLocked && { color: C.light }]}>{exercise.subtitle}</Text>
        </View>
        {isLocked
          ? <Text style={styles.lockIcon}>🔒</Text>
          : <Text style={styles.chevron}>{expanded ? '▴' : '▾'}</Text>
        }
      </TouchableOpacity>

      {/* ── Expandable body ── */}
      {expanded && !isLocked && (
        <>
          <View style={styles.divider} />
          <View style={styles.cardBody}>
            <Text style={styles.desc}>{exercise.description}</Text>
            <View style={styles.steps}>
              {exercise.steps.map((step, i) => (
                <View key={i} style={styles.stepRow}>
                  <Text style={styles.stepDash}>—</Text>
                  <Text style={styles.stepText}>{step}</Text>
                </View>
              ))}
            </View>
          </View>
        </>
      )}

      {/* ── Footer ── */}
      <View style={styles.divider} />
      <View style={styles.cardFooter}>
        {isLocked ? (
          <View style={styles.lockedFooter}>
            <Text style={styles.lockedText}>Complete the previous exercise to unlock</Text>
          </View>
        ) : (
          <>
            <View style={styles.progressRow}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progress * 100}%` as any, backgroundColor: ACCENTS[idx] }]} />
              </View>
              <Text style={[styles.timerDigits, isDone && { opacity: 0.4 }]}>
                {fmt(remaining)}
              </Text>
            </View>

            {isDone ? (
              <View style={[styles.btn, { backgroundColor: '#A8ECBC', borderColor: C.dark }]}>
                <Text style={styles.btnLabelDark}>✓  Done</Text>
              </View>
            ) : (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => state === 'idle' ? start() : cancel()}
                style={[styles.btn, state === 'idle'
                  ? { backgroundColor: C.yellow, borderColor: C.dark }
                  : { backgroundColor: C.card,   borderColor: C.dark }
                ]}
              >
                <Text style={styles.btnLabelDark}>
                  {state === 'idle' ? 'Start' : 'Cancel'}
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
    </ShadowCard>
  );
}

// ─── home screen ──────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const [fontsLoaded] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  const [monthData,    setMonthData]   = useState<MonthData>({});
  const [completedIds, setCompletedIds] = useState<number[]>([]);

  // Synchronous guard — prevents any double-count regardless of async timing
  const doneToday = useRef<Set<number>>(new Set());
  const todayStorageKey = `meditation_done_${getMonthKey()}-${getDayKey()}`;

  useEffect(() => {
    // Load streak grid data
    AsyncStorage.getItem(`meditation_${getMonthKey()}`)
      .then(raw => { if (raw) setMonthData(JSON.parse(raw)); })
      .catch(() => {});

    // Restore which exercises were already counted today (across sessions)
    AsyncStorage.getItem(todayStorageKey)
      .then(raw => {
        if (raw) {
          const ids: number[] = JSON.parse(raw);
          doneToday.current = new Set(ids);
          setCompletedIds(ids);
        }
      })
      .catch(() => {});
  }, []);

  const handleReset = useCallback(async () => {
    doneToday.current = new Set();
    setCompletedIds([]);
    setMonthData({});
    await Promise.all([
      AsyncStorage.removeItem(`meditation_${getMonthKey()}`),
      AsyncStorage.removeItem(todayStorageKey),
    ]).catch(() => {});
  }, []);

  const handleComplete = useCallback((id: number) => {
    // Synchronous check — fires before any re-render
    if (doneToday.current.has(id)) return;
    doneToday.current.add(id);

    const newIds = [...doneToday.current];
    setCompletedIds(newIds);
    AsyncStorage.setItem(todayStorageKey, JSON.stringify(newIds)).catch(() => {});

    setMonthData(prev => {
      const key     = getDayKey();
      const updated = { ...prev, [key]: Math.min((prev[key] ?? 0) + 1, 4) };
      AsyncStorage.setItem(`meditation_${getMonthKey()}`, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={C.yellow} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <HeatmapGrid data={monthData} onReset={handleReset} />
        {EXERCISES.map(ex => (
          <ExerciseCard
            key={ex.id}
            exercise={ex}
            isLocked={ex.id > 1 && !completedIds.includes(ex.id - 1)}
            onComplete={handleComplete}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── styles ───────────────────────────────────────────────────────────────────

const F = {
  regular:  'SpaceGrotesk_400Regular',
  medium:   'SpaceGrotesk_500Medium',
  semibold: 'SpaceGrotesk_600SemiBold',
  bold:     'SpaceGrotesk_700Bold',
};

const RADIUS = 16;
const SHADOW_OFFSET = 5;

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.page },
  loading:  { flex: 1, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' },
  root:     { flex: 1, backgroundColor: C.page },
  content:  { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 40, gap: 20 },

  // ── 3D shadow card
  shadowWrap: {
    position: 'relative',
    marginBottom: SHADOW_OFFSET,
  },
  shadowLayer: {
    position: 'absolute',
    top: SHADOW_OFFSET,
    left: SHADOW_OFFSET,
    right: -SHADOW_OFFSET,
    bottom: -SHADOW_OFFSET,
    backgroundColor: C.dark,
    borderRadius: RADIUS,
  },
  shadowLayerLocked: {
    backgroundColor: '#B0A090',
  },
  shadowCard: {
    backgroundColor: C.card,
    borderRadius: RADIUS,
    borderWidth: 1.5,
    borderColor: C.dark,
    overflow: 'hidden',
  },
  shadowCardLocked: {
    borderColor: '#B0A090',
  },

  // ── heatmap card
  gridCard: {
    backgroundColor: C.yellow,
    padding: 16,
    paddingBottom: 12,
  },
  gridHeader:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  resetBtn:     { backgroundColor: C.dark, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  resetBtnText: { fontFamily: F.bold, fontSize: 10, color: C.yellow, letterSpacing: 1, textTransform: 'uppercase' },
  gridMonth: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.dark,
    letterSpacing: -0.3,
  },
  gridSub: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.dark,
    opacity: 0.6,
    marginTop: 1,
  },
  gridRow:     { flexDirection: 'row' },
  gridDayLabel: {
    fontFamily: F.medium,
    fontSize: 9,
    color: C.dark,
    opacity: 0.5,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
    justifyContent: 'flex-end',
  },
  legendLabel: { fontFamily: F.regular, fontSize: 10, color: C.dark, opacity: 0.55 },
  legendTile:  { width: 10, height: 10 },

  // ── exercise card header (coloured bg)
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
  },
  cardMeta:   { alignItems: 'center', gap: 3 },
  cardNum: {
    fontFamily: F.bold,
    fontSize: 9,
    color: C.dark,
    letterSpacing: 1.5,
    opacity: 0.5,
    textTransform: 'uppercase',
  },
  cardShape:   { fontSize: 18, color: C.dark, lineHeight: 22 },
  cardTitleBlock: { flex: 1 },
  cardTitle: {
    fontFamily: F.bold,
    fontSize: 15,
    color: C.dark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  cardSubtitle: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.dark,
    opacity: 0.65,
  },
  chevron: {
    fontFamily: F.bold,
    fontSize: 13,
    color: C.dark,
    opacity: 0.5,
  },
  lockIcon: { fontSize: 14 },

  divider: { height: 1, backgroundColor: '#E8E0D0' },

  // ── body
  cardBody:  { padding: 16, paddingBottom: 14, backgroundColor: C.card },
  desc: {
    fontFamily: F.regular,
    fontSize: 13,
    color: C.mid,
    lineHeight: 21,
    marginBottom: 14,
  },
  steps:    { gap: 7 },
  stepRow:  { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  stepDash: { fontFamily: F.medium, fontSize: 13, color: C.light, lineHeight: 20, flexShrink: 0 },
  stepText: { fontFamily: F.regular, fontSize: 13, color: C.dark, lineHeight: 20, flex: 1 },

  // ── footer
  cardFooter: { padding: 16, paddingTop: 14, gap: 12, backgroundColor: C.card },

  lockedFooter: { paddingVertical: 6, alignItems: 'center' },
  lockedText: {
    fontFamily: F.medium,
    fontSize: 12,
    color: C.light,
    letterSpacing: 0.1,
  },

  // ── progress
  progressRow:   { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressTrack: { flex: 1, height: 3, backgroundColor: C.prog, overflow: 'hidden', borderRadius: 2 },
  progressFill:  { height: '100%', borderRadius: 2 },
  timerDigits: {
    fontFamily: F.bold,
    fontSize: 12,
    color: C.dark,
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
    minWidth: 42,
    textAlign: 'right',
  },

  // ── buttons
  btn: {
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 100,
  },
  btnLabelDark: {
    fontFamily: F.bold,
    fontSize: 14,
    color: C.dark,
    letterSpacing: 0.3,
  },
});
