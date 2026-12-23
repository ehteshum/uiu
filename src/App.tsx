import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BookOpen,
  CheckCircle2,
  Clock,
  Facebook,
  GraduationCap,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Sun,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import AdminInstallments from './components/AdminInstallments';
import ShareExportBar from './components/ShareExportBar';
import GradingScaleModal from './components/GradingScaleModal';
import ResetConfirmModal from './components/ResetConfirmModal';
import Modal from './components/Modal';
import {
  NumberField,
  SectionHeader,
  SegmentedControl,
  SummaryRow,
  ToggleSection,
} from './components/ui';
import supabase from './lib/supabase';
import { daysUntilInDhaka, formatDateInDhaka, formatLongDateInDhaka, weekdayInDhaka } from './lib/dhakaTime';
import {
  readSharedState,
  clearShareParam,
  hasSharedContent,
  type ShareState,
  type TabId,
  type TuitionMode,
} from './lib/shareState';
import { buildCgpaCard, buildTuitionCard, buildTargetCard } from './lib/cardBuilders';
import { GRADE_POINTS, UIU_GRADING_SCALE, analyzeTargetCgpa } from './lib/academicHelpers';

interface Course {
  credit: string;
  grade: string;
}

interface Retake {
  credit: string;
  newGrade: string;
  oldGrade: string;
}

const creditOptions = [1, 2, 3, 4, 5, 6];
const perCreditPresets = [5525, 6500];

const applyTheme = (dark: boolean) => {
  document.documentElement.classList.toggle('dark', dark);
  // Match the browser chrome to the header surface.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#141619' : '#ffffff');
};

// Initialize theme immediately before first paint to avoid flash
if (typeof document !== 'undefined') {
  const savedTheme = localStorage.getItem('theme');
  const isDark = savedTheme !== 'light';
  applyTheme(isDark);
  if (!savedTheme) localStorage.setItem('theme', 'dark');
}

const parseStoredArray = <T,>(key: string): T[] => {
  const saved = localStorage.getItem(key);
  if (!saved) return [];

  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    localStorage.removeItem(key);
    return [];
  }
};

// An incoming shared link takes priority over this device's localStorage so a
// friend sees exactly the calculation that was sent to them.
const sharedState = readSharedState();

const storedNumber = (key: string): number | undefined => {
  const saved = localStorage.getItem(key);
  if (saved === null || saved === '') return undefined;
  const parsed = Number(saved);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const restoreNumber = (
  shared: number | undefined,
  key: string,
  fallback?: number,
): number | undefined => shared ?? storedNumber(key) ?? fallback;

const restoreTuitionMode = (): TuitionMode => {
  if (sharedState?.tm === 'ucam' || sharedState?.tm === 'credits') return sharedState.tm;
  const saved = localStorage.getItem('tuitionMode');
  return saved === 'credits' ? 'credits' : 'ucam';
};

const unpackCourses = (packed?: string[]): Course[] =>
  (packed ?? []).map((entry) => {
    const [credit = '', grade = ''] = entry.split(':');
    return { credit, grade };
  });

const unpackRetakes = (packed?: string[]): Retake[] =>
  (packed ?? []).map((entry) => {
    const [credit = '', newGrade = '', oldGrade = ''] = entry.split(':');
    return { credit, newGrade, oldGrade };
  });

const TABS: { id: TabId; label: string; shortLabel: string; Icon: typeof Target }[] = [
  { id: 'cgpa', label: 'CGPA calculator', shortLabel: 'CGPA', Icon: GraduationCap },
  { id: 'tuition', label: 'Tuition fee', shortLabel: 'Tuition', Icon: Banknote },
  { id: 'target', label: 'Target CGPA', shortLabel: 'Target', Icon: Target },
];

const courseGrid = 'grid grid-cols-[1fr_1fr_2.75rem] items-center gap-2 sm:grid-cols-[1fr_1fr_2.5rem]';
const retakeGrid =
  'grid-cols-[1fr_1fr_2.75rem] items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_2.5rem]';

const optionalNumber = (raw: string): number | undefined => (raw ? Number(raw) : undefined);

const percentOptions = (values: (number | undefined)[]) =>
  values.map((value) => ({ value, label: value ? `${value}%` : 'None' }));

interface SelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

function CreditSelect({ label, value, onChange, placeholder = 'Credits' }: SelectProps) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field"
    >
      <option value="">{placeholder}</option>
      {creditOptions.map((credit) => (
        <option key={credit} value={credit}>
          {credit} {credit === 1 ? 'credit' : 'credits'}
        </option>
      ))}
    </select>
  );
}

function GradeSelect({ label, value, onChange, placeholder = 'Grade' }: SelectProps) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field"
    >
      <option value="">{placeholder}</option>
      {UIU_GRADING_SCALE.map((entry) => (
        <option key={entry.grade} value={entry.grade}>
          {entry.grade} ({entry.point.toFixed(2)})
        </option>
      ))}
    </select>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-icon hover:text-danger"
      aria-label={label}
      title={label}
    >
      <Trash2 size={16} />
    </button>
  );
}

function CgpaDelta({ value }: { value: number }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-sm font-medium tabular-nums ${
        value > 0 ? 'text-success' : 'text-danger'
      }`}
    >
      {value > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
      {value > 0 ? '+' : ''}
      {value.toFixed(2)}
    </span>
  );
}

function App() {
  const [completedCredit, setCompletedCredit] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.cc, 'completedCredit'),
  );
  const [currentCGPA, setCurrentCGPA] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.cg, 'currentCGPA'),
  );
  const [courses, setCourses] = useState<Course[]>(() =>
    sharedState?.co ? unpackCourses(sharedState.co) : parseStoredArray<Course>('courses'),
  );
  const [retakes, setRetakes] = useState<Retake[]>(() =>
    sharedState?.rt ? unpackRetakes(sharedState.rt) : parseStoredArray<Retake>('retakes'),
  );

  const [showResults, setShowResults] = useState(false);
  const [showGradingScale, setShowGradingScale] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('theme') === 'light' ? 'light' : 'dark',
  );
  const [activeTab, setActiveTab] = useState<TabId>(() => sharedState?.tab ?? 'cgpa');

  // Tuition states (supports both UCAM billed total and Pre-Advising credit-based estimate)
  const [tuitionMode, setTuitionMode] = useState<TuitionMode>(() => restoreTuitionMode());
  const [tuitionTotal, setTuitionTotal] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.tt, 'tuitionTotal'),
  );
  const [regularCredits, setRegularCredits] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.rc, 'regularCredits'),
  );
  const [perCreditCost, setPerCreditCost] = useState<number>(
    () => restoreNumber(sharedState?.pc, 'perCreditCost') ?? 5525,
  );
  const [waiverPct, setWaiverPct] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.wp, 'waiverPct'),
  );
  const [scholarshipPct, setScholarshipPct] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.sp, 'scholarshipPct'),
  );
  const [trimesterFee, setTrimesterFee] = useState<number>(
    () => restoreNumber(sharedState?.tf, 'trimesterFee') ?? 6500,
  );

  // FYDP (Final Year Design Project) - defaults to 0 so non-final-year students aren't overcharged
  const [fydpCredits, setFydpCredits] = useState<number>(
    () => restoreNumber(sharedState?.fc, 'fydpCredits') ?? 0,
  );
  const [fydpPerCreditCost, setFydpPerCreditCost] = useState<number>(
    () => restoreNumber(sharedState?.fp, 'fydpPerCreditCost') ?? 5525,
  );
  const [showFydp, setShowFydp] = useState<boolean>(
    () => (restoreNumber(sharedState?.fc, 'fydpCredits') ?? 0) > 0,
  );

  // Retake / Repeat courses in Tuition (50% UIU retake waiver on 1st retake; regular waivers don't apply)
  const [retakeTuitionCredits, setRetakeTuitionCredits] = useState<number>(
    () => restoreNumber(sharedState?.rkc, 'retakeTuitionCredits') ?? 0,
  );
  const [retakePerCreditCost, setRetakePerCreditCost] = useState<number>(
    () => restoreNumber(sharedState?.rkp, 'retakePerCreditCost') ?? 5525,
  );
  const [retakeWaiverPct, setRetakeWaiverPct] = useState<number>(
    () => restoreNumber(sharedState?.rkw, 'retakeWaiverPct') ?? 50,
  );
  const [showRetakeTuition, setShowRetakeTuition] = useState<boolean>(
    () => (restoreNumber(sharedState?.rkc, 'retakeTuitionCredits') ?? 0) > 0,
  );

  // Optional 1st / partial payment already made (splits remaining balance 50/50 across 2nd & 3rd installments)
  const [alreadyPaid, setAlreadyPaid] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.ap, 'alreadyPaid'),
  );

  // Target CGPA states
  const [targetCGPA, setTargetCGPA] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.tg, 'targetCGPA'),
  );
  const [targetCredits, setTargetCredits] = useState<number | undefined>(() =>
    restoreNumber(sharedState?.tc, 'targetCredits'),
  );

  const [installmentDates, setInstallmentDates] = useState({ first: '', second: '', third: '' });
  const [countdown, setCountdown] = useState<{ days: number; label: string; date: string } | null>(null);
  const [sharedLoaded, setSharedLoaded] = useState<boolean>(() => hasSharedContent(sharedState));

  // Persist state changes
  useEffect(() => {
    if (completedCredit !== undefined) localStorage.setItem('completedCredit', String(completedCredit));
    else localStorage.removeItem('completedCredit');
  }, [completedCredit]);

  useEffect(() => {
    if (currentCGPA !== undefined) localStorage.setItem('currentCGPA', String(currentCGPA));
    else localStorage.removeItem('currentCGPA');
  }, [currentCGPA]);

  useEffect(() => {
    localStorage.setItem('courses', JSON.stringify(courses));
  }, [courses]);

  useEffect(() => {
    localStorage.setItem('retakes', JSON.stringify(retakes));
  }, [retakes]);

  useEffect(() => {
    localStorage.setItem('tuitionMode', tuitionMode);
  }, [tuitionMode]);

  useEffect(() => {
    if (tuitionTotal !== undefined) localStorage.setItem('tuitionTotal', String(tuitionTotal));
    else localStorage.removeItem('tuitionTotal');
  }, [tuitionTotal]);

  useEffect(() => {
    if (regularCredits !== undefined) localStorage.setItem('regularCredits', String(regularCredits));
    else localStorage.removeItem('regularCredits');
  }, [regularCredits]);

  useEffect(() => {
    localStorage.setItem('perCreditCost', String(perCreditCost));
  }, [perCreditCost]);

  useEffect(() => {
    if (waiverPct !== undefined) localStorage.setItem('waiverPct', String(waiverPct));
    else localStorage.removeItem('waiverPct');
  }, [waiverPct]);

  useEffect(() => {
    if (scholarshipPct !== undefined) localStorage.setItem('scholarshipPct', String(scholarshipPct));
    else localStorage.removeItem('scholarshipPct');
  }, [scholarshipPct]);

  useEffect(() => {
    localStorage.setItem('trimesterFee', String(trimesterFee));
  }, [trimesterFee]);

  useEffect(() => {
    localStorage.setItem('fydpCredits', String(fydpCredits));
  }, [fydpCredits]);

  useEffect(() => {
    localStorage.setItem('fydpPerCreditCost', String(fydpPerCreditCost));
  }, [fydpPerCreditCost]);

  useEffect(() => {
    localStorage.setItem('retakeTuitionCredits', String(retakeTuitionCredits));
  }, [retakeTuitionCredits]);

  useEffect(() => {
    localStorage.setItem('retakePerCreditCost', String(retakePerCreditCost));
  }, [retakePerCreditCost]);

  useEffect(() => {
    localStorage.setItem('retakeWaiverPct', String(retakeWaiverPct));
  }, [retakeWaiverPct]);

  useEffect(() => {
    if (alreadyPaid !== undefined) localStorage.setItem('alreadyPaid', String(alreadyPaid));
    else localStorage.removeItem('alreadyPaid');
  }, [alreadyPaid]);

  useEffect(() => {
    if (targetCGPA !== undefined) localStorage.setItem('targetCGPA', String(targetCGPA));
    else localStorage.removeItem('targetCGPA');
  }, [targetCGPA]);

  useEffect(() => {
    if (targetCredits !== undefined) localStorage.setItem('targetCredits', String(targetCredits));
    else localStorage.removeItem('targetCredits');
  }, [targetCredits]);

  // Countdown calculation in Asia/Dhaka
  useEffect(() => {
    const calculateCountdown = () => {
      const now = new Date();
      const dates = [
        { label: '1st installment', date: installmentDates.first },
        { label: '2nd installment', date: installmentDates.second },
        { label: '3rd installment', date: installmentDates.third },
      ];

      let next: { days: number; label: string; date: string } | null = null;
      for (const d of dates) {
        if (!d.date) continue;
        const diffDays = daysUntilInDhaka(d.date, now);
        if (diffDays === null) continue;
        if (diffDays >= 0 && (!next || diffDays < next.days)) {
          next = { days: diffDays, label: d.label, date: d.date };
        }
      }
      setCountdown(next);
    };

    calculateCountdown();
    const interval = setInterval(calculateCountdown, 60_000);
    return () => clearInterval(interval);
  }, [installmentDates]);

  // Fetch official installment dates from Supabase
  useEffect(() => {
    let mounted = true;
    const loadInstallmentDates = async () => {
      const { data } = await supabase
        .from('settings')
        .select('value')
        .eq('key', 'installment_dates')
        .single();

      if (!mounted) return;
      if (data?.value) {
        try {
          const parsed = JSON.parse(data.value);
          setInstallmentDates({
            first: typeof parsed.first === 'string' ? parsed.first : '',
            second: typeof parsed.second === 'string' ? parsed.second : '',
            third: typeof parsed.third === 'string' ? parsed.third : '',
          });
        } catch {
          setInstallmentDates({ first: '', second: '', third: '' });
        }
      }
    };

    loadInstallmentDates();
    const refreshId = setInterval(loadInstallmentDates, 60_000);
    return () => {
      mounted = false;
      clearInterval(refreshId);
    };
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    applyTheme(newTheme === 'dark');
    localStorage.setItem('theme', newTheme);
  };

  const addCourse = () => {
    setCourses([{ credit: '3', grade: '' }, ...courses]);
    setShowResults(false);
  };

  const addPresetCourses = (count: number, credit = '3') => {
    const added = Array.from({ length: count }, () => ({ credit, grade: '' }));
    setCourses([...added, ...courses]);
    setShowResults(false);
  };

  const addRetake = () => {
    setRetakes([{ credit: '3', newGrade: '', oldGrade: '' }, ...retakes]);
    setShowResults(false);
  };

  const updateCourse = (index: number, field: keyof Course, value: string) => {
    const newCourses = [...courses];
    newCourses[index] = { ...newCourses[index], [field]: value };
    setCourses(newCourses);
    setShowResults(false);
  };

  const updateRetake = (index: number, field: keyof Retake, value: string) => {
    const newRetakes = [...retakes];
    newRetakes[index] = { ...newRetakes[index], [field]: value };
    setRetakes(newRetakes);
    setShowResults(false);
  };

  const removeCourse = (index: number) => {
    setCourses(courses.filter((_, i) => i !== index));
    setShowResults(false);
  };

  const removeRetake = (index: number) => {
    setRetakes(retakes.filter((_, i) => i !== index));
    setShowResults(false);
  };

  const clampCgpaInput = (raw: string): number | undefined => {
    if (raw === '') return undefined;
    const n = Number(raw);
    if (!Number.isFinite(n)) return undefined;
    return Math.min(4.0, Math.max(0, n));
  };

  // CGPA calculations (verified against UIU grading & retake rules)
  const trimesterGPA = useMemo(() => {
    if (courses.length === 0 && retakes.length === 0) return 0;
    let totalPoints = 0;
    let totalCredits = 0;
    courses.forEach((course) => {
      if (course.credit && course.grade && GRADE_POINTS[course.grade] !== undefined) {
        totalPoints += Number(course.credit) * GRADE_POINTS[course.grade];
        totalCredits += Number(course.credit);
      }
    });
    retakes.forEach((retake) => {
      if (retake.credit && retake.newGrade && GRADE_POINTS[retake.newGrade] !== undefined) {
        totalPoints += Number(retake.credit) * GRADE_POINTS[retake.newGrade];
        totalCredits += Number(retake.credit);
      }
    });
    return totalCredits > 0 ? Math.min(4.0, totalPoints / totalCredits) : 0;
  }, [courses, retakes]);

  const projectedCGPA = useMemo(() => {
    const baseCredits = completedCredit ?? 0;
    const baseCGPA = currentCGPA ?? 0;
    let adjustedPoints = baseCGPA * baseCredits;
    let totalCredits = baseCredits;

    courses.forEach((course) => {
      if (course.credit && course.grade && GRADE_POINTS[course.grade] !== undefined) {
        adjustedPoints += Number(course.credit) * GRADE_POINTS[course.grade];
        totalCredits += Number(course.credit);
      }
    });
    retakes.forEach((retake) => {
      if (
        retake.credit &&
        retake.newGrade &&
        retake.oldGrade &&
        GRADE_POINTS[retake.newGrade] !== undefined &&
        GRADE_POINTS[retake.oldGrade] !== undefined
      ) {
        const cr = Number(retake.credit);
        const oldPt = GRADE_POINTS[retake.oldGrade];
        const newPt = GRADE_POINTS[retake.newGrade];

        if (retake.oldGrade === 'F') {
          // On UIU UCAM, an F grade earned 0 completed credits so it is NOT in `completedCredit`.
          // Passing the repeat adds both quality points AND the newly earned credits.
          if (retake.newGrade !== 'F') {
            adjustedPoints += cr * newPt;
            totalCredits += cr;
          }
        } else {
          // For passed courses, credits are already in `completedCredit`.
          // UIU keeps the higher/best grade for CGPA.
          const bestPt = Math.max(oldPt, newPt);
          adjustedPoints = adjustedPoints - cr * oldPt + cr * bestPt;
        }
      }
    });
    return totalCredits > 0 ? Math.min(4.0, Math.max(0, adjustedPoints / totalCredits)) : 0;
  }, [completedCredit, currentCGPA, courses, retakes]);

  const currentTrimesterCredits = useMemo(
    () => courses.reduce((sum, c) => sum + (c.credit ? Number(c.credit) : 0), 0),
    [courses],
  );

  const retakeCredits = useMemo(
    () => retakes.reduce((sum, r) => sum + (r.credit ? Number(r.credit) : 0), 0),
    [retakes],
  );

  // Only passing grades (D or higher) earn completed credits on UIU:
  // - New courses with a selected non-F grade
  // - Repeated F courses that now have a non-F grade
  const earnedTrimesterCredits = useMemo(() => {
    const earnedNew = courses.reduce((sum, c) => {
      if (c.credit && c.grade && c.grade !== 'F' && GRADE_POINTS[c.grade] !== undefined) {
        return sum + Number(c.credit);
      }
      return sum;
    }, 0);
    const earnedFromFailedRepeats = retakes.reduce((sum, r) => {
      if (
        r.credit &&
        r.oldGrade === 'F' &&
        r.newGrade &&
        r.newGrade !== 'F' &&
        GRADE_POINTS[r.newGrade] !== undefined
      ) {
        return sum + Number(r.credit);
      }
      return sum;
    }, 0);
    return earnedNew + earnedFromFailedRepeats;
  }, [courses, retakes]);

  const totalCreditsCompleted = (completedCredit ?? 0) + earnedTrimesterCredits;

  const hasGradedEntries = useMemo(
    () =>
      courses.some((c) => c.credit && c.grade) ||
      retakes.some((r) => r.credit && r.newGrade),
    [courses, retakes],
  );

  const cgpaDelta =
    currentCGPA !== undefined && hasGradedEntries ? projectedCGPA - currentCGPA : null;

  const executeReset = () => {
    setCompletedCredit(undefined);
    setCurrentCGPA(undefined);
    setCourses([]);
    setRetakes([]);
    setTuitionMode('ucam');
    setTuitionTotal(undefined);
    setRegularCredits(undefined);
    setPerCreditCost(5525);
    setWaiverPct(undefined);
    setScholarshipPct(undefined);
    setTrimesterFee(6500);
    setFydpCredits(0);
    setFydpPerCreditCost(5525);
    setShowFydp(false);
    setRetakeTuitionCredits(0);
    setRetakePerCreditCost(5525);
    setRetakeWaiverPct(50);
    setShowRetakeTuition(false);
    setAlreadyPaid(undefined);
    setTargetCGPA(undefined);
    setTargetCredits(undefined);
    setSharedLoaded(false);
    setShowResetConfirm(false);
    // Preserve theme and server-fetched installmentDates
    localStorage.clear();
    localStorage.setItem('theme', theme);
  };

  // Target CGPA analysis
  const targetAnalysis = useMemo(
    () =>
      analyzeTargetCgpa({
        currentCGPA,
        completedCredit,
        targetCGPA,
        targetCredits,
      }),
    [currentCGPA, completedCredit, targetCGPA, targetCredits],
  );

  // Tuition helpers
  const formatAmount = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const weekdayOf = (dateText: string) => weekdayInDhaka(dateText);
  const formatDate = (dateText: string) => formatDateInDhaka(dateText);

  const creditBasedCourseFee =
    tuitionMode === 'credits' && regularCredits && regularCredits > 0
      ? +(regularCredits * perCreditCost).toFixed(2)
      : 0;

  const effectiveTuitionTotal =
    tuitionMode === 'credits'
      ? regularCredits && regularCredits > 0
        ? +(creditBasedCourseFee + (trimesterFee ?? 0)).toFixed(2)
        : 0
      : tuitionTotal ?? 0;

  const fydpTuition = showFydp ? fydpCredits * fydpPerCreditCost : 0;
  const retakeGrossTuition = showRetakeTuition ? retakeTuitionCredits * retakePerCreditCost : 0;
  const retakePayableTuition = +(retakeGrossTuition * (1 - retakeWaiverPct / 100)).toFixed(2);
  const retakeSavings = +Math.max(0, retakeGrossTuition - retakePayableTuition).toFixed(2);

  // In "ucam" mode, the UCAM total already includes trimester fee, FYDP, and gross retake fees.
  // Subtract all non-regular-discountable parts before applying waiver/scholarship so neither
  // FYDP nor retakes are double-counted or given regular waivers.
  // In "credits" mode, regularCredits × perCreditCost is already regular-only.
  const discountedTuition = useMemo(() => {
    const main = effectiveTuitionTotal;
    const term = trimesterFee ?? 0;
    const excludedFromMain = tuitionMode === 'ucam' ? fydpTuition + retakeGrossTuition : 0;
    if (main <= 0) {
      return {
        amount: 0,
        steps: [] as { after: number; pct: number }[],
        baseNet: 0,
        amountNet: 0,
        savings: 0,
        main,
        term,
      };
    }
    const baseNet = +Math.max(0, main - term - excludedFromMain).toFixed(2);
    const selected = [waiverPct, scholarshipPct].filter(
      (v): v is number => typeof v === 'number' && v > 0,
    );
    const sorted = [...selected].sort((a, b) => a - b);
    let amountNet = baseNet;
    const steps: { after: number; pct: number }[] = [];
    for (const pct of sorted) {
      amountNet = +(amountNet * (1 - pct / 100)).toFixed(2);
      steps.push({ after: amountNet, pct });
    }
    const finalTotal = +(amountNet + term).toFixed(2);
    const savings = +Math.max(0, baseNet - amountNet).toFixed(2);
    return { amount: finalTotal, steps, baseNet, amountNet, savings, main, term };
  }, [
    effectiveTuitionTotal,
    trimesterFee,
    waiverPct,
    scholarshipPct,
    tuitionMode,
    fydpTuition,
    retakeGrossTuition,
  ]);

  const totalTuitionPayable = +(
    discountedTuition.amount +
    fydpTuition +
    retakePayableTuition
  ).toFixed(2);
  const totalSavings = +(discountedTuition.savings + retakeSavings).toFixed(2);

  const tuitionBreakdown = useMemo(() => {
    if (totalTuitionPayable <= 0) return null;
    const total = totalTuitionPayable;
    if (alreadyPaid && alreadyPaid > 0) {
      const paid = +Math.min(total, alreadyPaid).toFixed(2);
      const remaining = +Math.max(0, total - paid).toFixed(2);
      const second = +(remaining / 2).toFixed(2);
      const third = +(remaining - second).toFixed(2);
      return { first: paid, second, third, total, isPaidFirst: true, remaining };
    }
    const first = +(total * 0.4).toFixed(2);
    const second = +(total * 0.3).toFixed(2);
    const third = +(total - first - second).toFixed(2);
    return { first, second, third, total, isPaidFirst: false, remaining: total };
  }, [totalTuitionPayable, alreadyPaid]);

  // Share & Export
  useEffect(() => {
    if (sharedLoaded) clearShareParam();
  }, [sharedLoaded]);

  const buildState = (): ShareState => ({
    v: 1,
    tab: activeTab,
    cc: completedCredit,
    cg: currentCGPA,
    co: courses.filter((c) => c.credit || c.grade).map((c) => `${c.credit}:${c.grade}`),
    rt: retakes
      .filter((r) => r.credit || r.newGrade || r.oldGrade)
      .map((r) => `${r.credit}:${r.newGrade}:${r.oldGrade}`),
    tm: tuitionMode,
    rc: regularCredits,
    pc: perCreditCost,
    tt: tuitionTotal,
    tf: trimesterFee,
    wp: waiverPct,
    sp: scholarshipPct,
    fc: showFydp ? fydpCredits : 0,
    fp: fydpPerCreditCost,
    rkc: showRetakeTuition ? retakeTuitionCredits : 0,
    rkp: retakePerCreditCost,
    rkw: retakeWaiverPct,
    ap: alreadyPaid,
    tg: targetCGPA,
    tc: targetCredits,
  });

  const dark = theme === 'dark';

  const cgpaExportCard = () => {
    if (courses.length === 0 && retakes.length === 0) return null;
    return buildCgpaCard({
      dark,
      gpa: trimesterGPA,
      cgpa: projectedCGPA,
      trimesterCredits: currentTrimesterCredits,
      totalCredits: totalCreditsCompleted,
      courseCount: courses.length,
      retakeCount: retakes.length,
    });
  };

  const tuitionExportCard = () => {
    if (totalTuitionPayable <= 0) return null;
    return buildTuitionCard({
      dark,
      tuitionMode,
      regularCredits,
      perCreditCost,
      tuitionTotal: effectiveTuitionTotal,
      trimesterFee,
      waiverPct,
      scholarshipPct,
      fydpCredits: showFydp ? fydpCredits : 0,
      fydpPerCreditCost,
      fydpAmount: fydpTuition,
      retakeCredits: showRetakeTuition ? retakeTuitionCredits : 0,
      retakeWaiverPct,
      retakeAmount: retakePayableTuition,
      alreadyPaid,
      regularAmount: discountedTuition.amount,
      totalPayable: tuitionBreakdown?.total ?? totalTuitionPayable,
      breakdown: tuitionBreakdown,
      installmentDates,
    });
  };

  const targetExportCard = () => {
    if (!targetAnalysis) return null;
    return buildTargetCard({
      dark,
      currentCgpa: currentCGPA,
      completedCredit,
      targetCgpa: targetCGPA,
      targetCredits,
      requiredGpa: targetAnalysis.requiredGPA,
      maxAchievableCgpa: targetAnalysis.maxAchievableCGPA,
    });
  };

  const isAdminRoute = typeof window !== 'undefined' && window.location.pathname === '/admin';
  if (isAdminRoute) {
    return <AdminInstallments />;
  }

  const cgpaTabTotalCredits = currentTrimesterCredits + retakeCredits;

  const projectedDelta =
    cgpaDelta !== null && Math.abs(cgpaDelta) >= 0.005 ? <CgpaDelta value={cgpaDelta} /> : null;

  const deadlineTone =
    countdown && countdown.days <= 2
      ? 'text-danger'
      : countdown && countdown.days <= 7
        ? 'text-warning'
        : 'text-muted';

  const installmentRows = tuitionBreakdown
    ? tuitionBreakdown.isPaidFirst
      ? [
          { label: '1st payment', share: '', amount: tuitionBreakdown.first, date: '', paid: true },
          { label: '2nd installment', share: '50% of remaining', amount: tuitionBreakdown.second, date: installmentDates.second, paid: false },
          { label: '3rd installment', share: '50% of remaining', amount: tuitionBreakdown.third, date: installmentDates.third, paid: false },
        ]
      : [
          { label: '1st installment', share: '40%', amount: tuitionBreakdown.first, date: installmentDates.first, paid: false },
          { label: '2nd installment', share: '30%', amount: tuitionBreakdown.second, date: installmentDates.second, paid: false },
          { label: '3rd installment', share: '30%', amount: tuitionBreakdown.third, date: installmentDates.third, paid: false },
        ]
    : [];

  const hasTuitionSummary =
    effectiveTuitionTotal > 0 || retakePayableTuition > 0 || fydpTuition > 0;

  const onTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : TABS.length - 1;
    const next = TABS[(TABS.findIndex((t) => t.id === activeTab) + step) % TABS.length];
    setActiveTab(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header & navigation */}
      <header className="border-b border-line bg-surface safe-pt">
        <div className="safe-px mx-auto w-full max-w-5xl">
          <div className="flex items-center justify-between gap-3 py-3 sm:py-4">
            <div className="flex min-w-0 items-center gap-3">
              <img src="/favicon.svg" alt="" width={36} height={36} className="h-9 w-9 flex-shrink-0" />
              <h1 className="text-base font-semibold leading-tight tracking-tight sm:text-lg">
                UIU CGPA &amp; Tuition Calculator
              </h1>
            </div>
            <div className="-mr-2 flex flex-shrink-0 items-center sm:gap-1">
              <button
                type="button"
                onClick={() => setShowGradingScale(true)}
                className="btn-icon sm:w-auto sm:gap-2 sm:px-3 sm:text-sm sm:font-medium"
                aria-label="Grading scale"
                title="Grading scale"
              >
                <BookOpen size={18} />
                <span className="hidden sm:inline">Grading scale</span>
              </button>
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className="btn-icon"
                aria-label="Reset all data"
                title="Reset all data"
              >
                <RotateCcw size={18} />
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="btn-icon"
                aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Calculator modes"
            onKeyDown={onTabKeyDown}
            className="-mb-px grid grid-cols-3 sm:flex sm:gap-6"
          >
            {TABS.map(({ id, label, shortLabel, Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  id={`tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="calculator-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(id)}
                  className={`flex h-11 items-center justify-center gap-2 border-b-2 text-sm font-medium transition-colors focus-visible:-outline-offset-2 sm:px-1 ${
                    selected
                      ? 'border-accent-ink text-ink'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  <Icon size={16} className={selected ? 'text-accent-ink' : ''} />
                  <span className="hidden sm:inline">{label}</span>
                  <span className="sm:hidden">{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="safe-px mx-auto w-full max-w-5xl flex-1 py-4 sm:py-6">
        {/* Next installment deadline */}
        {countdown && (
          <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <Clock size={16} className={`flex-shrink-0 ${deadlineTone}`} />
            <span className={`font-medium ${countdown.days <= 7 ? deadlineTone : ''}`}>
              {countdown.label} due{' '}
              {countdown.days === 0
                ? 'today'
                : countdown.days === 1
                  ? 'tomorrow'
                  : `in ${countdown.days} days`}
            </span>
            <span className="text-muted">{formatLongDateInDhaka(countdown.date)}</span>
          </div>
        )}

        {/* Shared-link notice */}
        {sharedLoaded && (
          <div className="card mb-4 flex items-center justify-between gap-3 py-1 pl-4 pr-1">
            <p className="py-2 text-sm text-muted">
              You are viewing a <span className="font-medium text-ink">shared calculation</span>.
              Any edit you make is saved locally on this device.
            </p>
            <button
              type="button"
              onClick={() => setSharedLoaded(false)}
              className="btn-icon"
              aria-label="Dismiss notice"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/*
          Inputs on the left, live result on the right. On small screens the
          panels stack in source order: inputs, result, details.
        */}
        <div
          id="calculator-panel"
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:gap-6"
        >
          {/* ===================== CGPA ===================== */}
          {activeTab === 'cgpa' && (
            <>
              <section className="card p-4 sm:p-5">
                <SectionHeader
                  title="Academic standing"
                  description="Your totals before this trimester."
                />
                <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4">
                  <NumberField
                    label="Completed credits"
                    min="0"
                    value={completedCredit}
                    onChange={(raw) => setCompletedCredit(optionalNumber(raw))}
                    placeholder="e.g., 60"
                  />
                  <NumberField
                    label="Current CGPA"
                    min="0"
                    step="0.01"
                    max="4.00"
                    value={currentCGPA}
                    onChange={(raw) => setCurrentCGPA(clampCgpaInput(raw))}
                    placeholder="e.g., 3.50"
                  />
                </div>
              </section>

              <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <div className="card p-4 sm:p-5 lg:sticky lg:top-6">
                  <h2 className="text-sm font-medium text-muted">Projected CGPA</h2>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl font-semibold tabular-nums tracking-tight text-accent-ink">
                      {projectedCGPA.toFixed(2)}
                    </span>
                    {projectedDelta}
                  </div>
                  <dl className="mt-4 space-y-2.5 border-t border-line pt-4">
                    <SummaryRow label="Trimester GPA">{trimesterGPA.toFixed(2)}</SummaryRow>
                    <SummaryRow label="New credits">{currentTrimesterCredits}</SummaryRow>
                    {retakeCredits > 0 && (
                      <SummaryRow label="Retake credits">{retakeCredits}</SummaryRow>
                    )}
                    <SummaryRow label="Total credits completed">{totalCreditsCompleted}</SummaryRow>
                  </dl>
                  <div className="mt-5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowResults(true)}
                      className="btn btn-secondary flex-1"
                    >
                      View summary
                    </button>
                    <ShareExportBar
                      buildCard={cgpaExportCard}
                      buildState={buildState}
                      slug="cgpa"
                      caption={`My UIU CGPA is ${projectedCGPA.toFixed(2)}`}
                    />
                  </div>
                </div>
              </aside>

              <section className="card self-start p-4 sm:p-5">
                <SectionHeader
                  title="This trimester"
                  description="Results update as you add courses."
                >
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-shrink-0">
                    <button type="button" onClick={addRetake} className="btn btn-secondary">
                      <RefreshCw size={16} />
                      Add retake
                    </button>
                    <button type="button" onClick={addCourse} className="btn btn-primary">
                      <Plus size={16} />
                      Add course
                    </button>
                  </div>
                </SectionHeader>

                {courses.length === 0 && retakes.length === 0 && (
                  <div className="mt-5 rounded-lg border border-dashed border-line-strong px-4 py-8 text-center">
                    <p className="text-sm font-medium">No courses added yet</p>
                    <p className="mt-1 text-sm text-muted">Start with a typical trimester load.</p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => addPresetCourses(4, '3')}
                        className="btn btn-secondary"
                      >
                        4 courses × 3 cr
                      </button>
                      <button
                        type="button"
                        onClick={() => addPresetCourses(3, '3')}
                        className="btn btn-secondary"
                      >
                        3 courses × 3 cr
                      </button>
                    </div>
                  </div>
                )}

                {courses.length > 0 && (
                  <div className="mt-5">
                    <h3 className="label">Courses</h3>
                    <div aria-hidden="true" className={`${courseGrid} mt-3 text-xs text-muted`}>
                      <span>Credits</span>
                      <span>Grade</span>
                    </div>
                    <ul className="mt-1.5 space-y-2">
                      {courses.map((course, index) => {
                        const name = `Course ${courses.length - index}`;
                        return (
                          <li key={`course-${index}`} className={courseGrid}>
                            <CreditSelect
                              label={`${name} credits`}
                              value={course.credit}
                              onChange={(v) => updateCourse(index, 'credit', v)}
                            />
                            <GradeSelect
                              label={`${name} grade`}
                              value={course.grade}
                              onChange={(v) => updateCourse(index, 'grade', v)}
                            />
                            <RemoveButton label={`Remove ${name}`} onClick={() => removeCourse(index)} />
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {retakes.length > 0 && (
                  <div className={courses.length > 0 ? 'mt-5 border-t border-line pt-5' : 'mt-5'}>
                    <h3 className="label">Retakes</h3>
                    <div
                      aria-hidden="true"
                      className={`${retakeGrid} mt-3 hidden text-xs text-muted sm:grid`}
                    >
                      <span>Credits</span>
                      <span>New grade</span>
                      <span>Old grade</span>
                    </div>
                    <ul className="mt-3 space-y-4 sm:mt-1.5 sm:space-y-2">
                      {retakes.map((retake, index) => {
                        const name = `Retake ${retakes.length - index}`;
                        const keepsOldGrade =
                          retake.oldGrade &&
                          retake.newGrade &&
                          retake.oldGrade !== 'F' &&
                          GRADE_POINTS[retake.newGrade] < GRADE_POINTS[retake.oldGrade];
                        return (
                          <li key={`retake-${index}`} className={`grid ${retakeGrid}`}>
                            <div className="col-span-2 sm:col-span-1">
                              <CreditSelect
                                label={`${name} credits`}
                                value={retake.credit}
                                onChange={(v) => updateRetake(index, 'credit', v)}
                              />
                            </div>
                            <div className="sm:order-last">
                              <RemoveButton
                                label={`Remove ${name}`}
                                onClick={() => removeRetake(index)}
                              />
                            </div>
                            <div>
                              <span aria-hidden="true" className="hint mb-1 block sm:hidden">
                                New grade
                              </span>
                              <GradeSelect
                                label={`${name} new grade`}
                                value={retake.newGrade}
                                onChange={(v) => updateRetake(index, 'newGrade', v)}
                              />
                            </div>
                            <div>
                              <span aria-hidden="true" className="hint mb-1 block sm:hidden">
                                Old grade
                              </span>
                              <GradeSelect
                                label={`${name} old grade`}
                                value={retake.oldGrade}
                                onChange={(v) => updateRetake(index, 'oldGrade', v)}
                              />
                            </div>
                            {keepsOldGrade && (
                              <p className="hint col-span-full sm:order-last">
                                UIU keeps your higher grade ({retake.oldGrade}) for CGPA.
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </section>
            </>
          )}

          {/* ===================== TARGET CGPA ===================== */}
          {activeTab === 'target' && (
            <>
              <section className="card p-4 sm:p-5">
                <SectionHeader
                  title="Target CGPA planner"
                  description="Find the GPA, grade mix, or multi-trimester roadmap to hit your goal."
                />
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <NumberField
                    label="Current CGPA"
                    min="0"
                    step="0.01"
                    max="4.00"
                    value={currentCGPA}
                    onChange={(raw) => setCurrentCGPA(clampCgpaInput(raw))}
                    placeholder="e.g., 3.50"
                  />
                  <NumberField
                    label="Completed credits"
                    min="0"
                    value={completedCredit}
                    onChange={(raw) => setCompletedCredit(optionalNumber(raw))}
                    placeholder="e.g., 60"
                  />
                  <NumberField
                    label="Target CGPA"
                    min="0"
                    step="0.01"
                    max="4.00"
                    value={targetCGPA}
                    onChange={(raw) => setTargetCGPA(clampCgpaInput(raw))}
                    placeholder="e.g., 3.60"
                  />
                  <NumberField
                    label="Credits this trimester"
                    min="1"
                    value={targetCredits}
                    onChange={(raw) => setTargetCredits(optionalNumber(raw))}
                    placeholder="e.g., 12"
                    action={
                      currentTrimesterCredits > 0 && (
                        <button
                          type="button"
                          onClick={() => setTargetCredits(currentTrimesterCredits)}
                          className="btn-link"
                        >
                          Use CGPA tab ({currentTrimesterCredits} cr)
                        </button>
                      )
                    }
                  />
                </div>
              </section>

              <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <div className="card p-4 sm:p-5 lg:sticky lg:top-6">
                  <h2 className="text-sm font-medium text-muted">Required trimester GPA</h2>
                  {targetAnalysis ? (
                    <>
                      <p
                        className={`mt-1 text-4xl font-semibold tabular-nums tracking-tight ${
                          targetAnalysis.status === 'impossible'
                            ? 'text-danger'
                            : targetAnalysis.status === 'achieved'
                              ? 'text-success'
                              : 'text-accent-ink'
                        }`}
                      >
                        {targetAnalysis.requiredGPA.toFixed(2)}
                      </p>
                      <p
                        className={`mt-2 flex items-center gap-1.5 text-sm font-medium ${
                          targetAnalysis.status === 'impossible' ? 'text-danger' : 'text-success'
                        }`}
                      >
                        {targetAnalysis.status === 'impossible' ? (
                          <AlertCircle size={16} className="flex-shrink-0" />
                        ) : (
                          <CheckCircle2 size={16} className="flex-shrink-0" />
                        )}
                        {targetAnalysis.status === 'impossible'
                          ? 'Exceeds 4.00 in one trimester'
                          : targetAnalysis.status === 'achieved'
                            ? 'Target already reached'
                            : 'Achievable this trimester'}
                      </p>
                      <dl className="mt-4 space-y-2.5 border-t border-line pt-4">
                        <SummaryRow label="Target CGPA">{targetCGPA?.toFixed(2)}</SummaryRow>
                        <SummaryRow label="Best possible CGPA (with a 4.00)">
                          {targetAnalysis.maxAchievableCGPA.toFixed(2)}
                        </SummaryRow>
                      </dl>
                      <div className="mt-5 flex">
                        <ShareExportBar
                          buildCard={targetExportCard}
                          buildState={buildState}
                          slug="target-cgpa"
                          caption={`I need a ${targetAnalysis.requiredGPA.toFixed(2)} GPA this trimester to hit my UIU target CGPA`}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-muted">
                      Fill in all four fields to see the GPA you need.
                    </p>
                  )}
                </div>
              </aside>

              {targetAnalysis?.status === 'achievable' && targetAnalysis.gradeMix && (
                <section className="card self-start p-4 sm:p-5">
                  <SectionHeader
                    title="Sample grade combination"
                    description={`Yields a ${targetAnalysis.gradeMix.resultingGpa.toFixed(2)} GPA.`}
                  />
                  <ul className="mt-4 divide-y divide-line border-y border-line text-sm tabular-nums">
                    {targetAnalysis.gradeMix.items.map((item) => (
                      <li
                        key={`${item.grade}-${item.credit}`}
                        className="flex items-center justify-between gap-4 py-2.5"
                      >
                        <span className="font-medium">
                          {item.count} × {item.grade}
                        </span>
                        <span className="text-muted">
                          {item.credit} cr{item.count > 1 ? ' each' : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="hint mt-3">
                    Assumes {targetAnalysis.gradeMix.totalCredits} credits split into standard
                    3-credit courses (plus any remaining 1–2 credit lab).
                  </p>
                </section>
              )}

              {targetAnalysis?.status === 'impossible' && targetAnalysis.roadmap.length > 0 && (
                <section className="card self-start p-4 sm:p-5">
                  <SectionHeader
                    title={`Multi-trimester roadmap to ${targetCGPA?.toFixed(2)}`}
                    description={`At ${targetCredits} credits per trimester.`}
                  />
                  <ul className="mt-4 divide-y divide-line border-y border-line text-sm tabular-nums">
                    {targetAnalysis.roadmap.map((step) => (
                      <li key={step.gpa} className="flex items-center justify-between gap-4 py-2.5">
                        <span>
                          Maintain <span className="font-medium">{step.gpa.toFixed(2)} GPA</span>
                        </span>
                        <span className="text-right">
                          <span className="font-medium">{step.creditsNeeded} credits</span>
                          <span className="block text-xs text-muted sm:ml-2 sm:inline">
                            ~{step.trimestersAtCurrentLoad}{' '}
                            {step.trimestersAtCurrentLoad === 1 ? 'trimester' : 'trimesters'}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {/* ===================== TUITION ===================== */}
          {activeTab === 'tuition' && (
            <>
              <div className="card divide-y divide-line self-start lg:row-span-2">
                <section className="p-4 sm:p-5">
                  <SectionHeader
                    title="Trimester bill"
                    description="Use your UCAM total, or estimate by credits before advising."
                  >
                    <SegmentedControl
                      label="Calculation method"
                      className="sm:flex-shrink-0"
                      value={tuitionMode}
                      onChange={setTuitionMode}
                      options={[
                        { value: 'ucam', label: 'UCAM total' },
                        { value: 'credits', label: 'By credits' },
                      ]}
                    />
                  </SectionHeader>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {tuitionMode === 'ucam' ? (
                      <NumberField
                        label="Total fee on UCAM"
                        currency
                        min="0"
                        step="0.01"
                        value={tuitionTotal}
                        onChange={(raw) => setTuitionTotal(optionalNumber(raw))}
                        placeholder="e.g., 75000"
                        hint="The full billed amount, including trimester fee and FYDP."
                      />
                    ) : (
                      <>
                        <NumberField
                          label="Regular credits"
                          min="0"
                          step="0.5"
                          value={regularCredits}
                          onChange={(raw) => setRegularCredits(optionalNumber(raw))}
                          placeholder="e.g., 12"
                          action={
                            cgpaTabTotalCredits > 0 && (
                              <button
                                type="button"
                                onClick={() => setRegularCredits(cgpaTabTotalCredits)}
                                className="btn-link"
                              >
                                Use CGPA tab ({cgpaTabTotalCredits} cr)
                              </button>
                            )
                          }
                        />
                        <NumberField
                          label="Per-credit fee"
                          currency
                          min="0"
                          step="1"
                          value={perCreditCost}
                          onChange={(raw) => setPerCreditCost(raw ? Number(raw) : 0)}
                          placeholder="5525"
                          action={
                            <span className="flex gap-3">
                              {perCreditPresets.map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  aria-pressed={perCreditCost === preset}
                                  aria-label={`Set per-credit fee to ${preset}`}
                                  onClick={() => setPerCreditCost(preset)}
                                  className={`btn-link tabular-nums ${
                                    perCreditCost === preset ? '' : '!text-muted'
                                  }`}
                                >
                                  ৳{preset.toLocaleString()}
                                </button>
                              ))}
                            </span>
                          }
                        />
                      </>
                    )}
                    <NumberField
                      label="Trimester fee"
                      currency
                      min="0"
                      step="0.01"
                      value={trimesterFee}
                      onChange={(raw) => setTrimesterFee(raw ? Number(raw) : 0)}
                      placeholder="Default 6500"
                      hint="Default ৳6,500. Not reduced by waivers or scholarships."
                    />
                  </div>

                  {tuitionMode === 'credits' && regularCredits !== undefined && regularCredits > 0 && (
                    <p className="hint mt-4 tabular-nums">
                      Before discounts: {regularCredits} cr × ৳{formatAmount(perCreditCost)} + ৳
                      {formatAmount(trimesterFee)} fee ={' '}
                      <span className="font-medium text-ink">
                        ৳{formatAmount(effectiveTuitionTotal)}
                      </span>
                    </p>
                  )}
                </section>

                <section className="p-4 sm:p-5">
                  <SectionHeader title="Discounts" description="Applied to regular tuition only." />
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <p className="label mb-1.5">Waiver</p>
                      <SegmentedControl
                        label="Waiver"
                        value={waiverPct}
                        onChange={setWaiverPct}
                        options={percentOptions([undefined, 20, 25, 50])}
                      />
                    </div>
                    <div>
                      <p className="label mb-1.5">Scholarship</p>
                      <SegmentedControl
                        label="Scholarship"
                        value={scholarshipPct}
                        onChange={setScholarshipPct}
                        options={percentOptions([undefined, 25, 50, 100])}
                      />
                    </div>
                  </div>
                </section>

                <section className="p-4 sm:p-5">
                  <SectionHeader title="Additional courses" />
                  <div className="mt-4 space-y-5">
                    <ToggleSection
                      title="FYDP (Final Year Design Project)"
                      description="2 credits per course. No waiver or scholarship applies."
                      checked={showFydp}
                      onToggle={() => {
                        const next = !showFydp;
                        setShowFydp(next);
                        if (next && fydpCredits === 0) setFydpCredits(2);
                        if (!next) setFydpCredits(0);
                      }}
                    >
                      <div className="grid grid-cols-2 gap-3 sm:gap-4">
                        <NumberField
                          label="FYDP credits"
                          min="0"
                          step="2"
                          value={fydpCredits}
                          onChange={(raw) => setFydpCredits(raw ? Number(raw) : 0)}
                          placeholder="2 or 4"
                        />
                        <NumberField
                          label="Cost per credit"
                          currency
                          min="0"
                          step="1"
                          value={fydpPerCreditCost}
                          onChange={(raw) => setFydpPerCreditCost(raw ? Number(raw) : 5525)}
                          placeholder="5525"
                        />
                      </div>
                    </ToggleSection>

                    <ToggleSection
                      title="Retake / repeat courses"
                      description="UIU gives a 50% waiver on your first retake of a course. Other discounts don't apply."
                      checked={showRetakeTuition}
                      onToggle={() => {
                        const next = !showRetakeTuition;
                        setShowRetakeTuition(next);
                        if (next && retakeTuitionCredits === 0) setRetakeTuitionCredits(3);
                        if (!next) setRetakeTuitionCredits(0);
                      }}
                    >
                      <div className="grid grid-cols-2 gap-3 sm:gap-4">
                        <NumberField
                          label="Retake credits"
                          min="0"
                          step="1"
                          value={retakeTuitionCredits}
                          onChange={(raw) => setRetakeTuitionCredits(raw ? Number(raw) : 0)}
                          placeholder="e.g., 3"
                        />
                        <NumberField
                          label="Cost per credit"
                          currency
                          min="0"
                          step="1"
                          value={retakePerCreditCost}
                          onChange={(raw) => setRetakePerCreditCost(raw ? Number(raw) : 5525)}
                          placeholder="5525"
                        />
                        <div className="col-span-2">
                          <p className="label mb-1.5">Retake waiver</p>
                          <SegmentedControl
                            label="Retake waiver"
                            value={retakeWaiverPct}
                            onChange={setRetakeWaiverPct}
                            options={[
                              { value: 50, label: '50% (1st retake)' },
                              { value: 0, label: '0% (2nd+)' },
                            ]}
                          />
                        </div>
                      </div>
                    </ToggleSection>
                  </div>
                </section>

                <section className="p-4 sm:p-5">
                  <NumberField
                    label="Already paid"
                    optional
                    currency
                    min="0"
                    step="0.01"
                    value={alreadyPaid}
                    onChange={(raw) => setAlreadyPaid(optionalNumber(raw))}
                    placeholder="e.g., 20000"
                    hint="For a 1st installment or partial payment. Splits the remaining balance 50/50 across the 2nd and 3rd installments, like UCAM. Leave blank for the standard 40 / 30 / 30 split."
                  />
                </section>
              </div>

              <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <div className="card p-4 sm:p-5 lg:sticky lg:top-6">
                  <h2 className="text-sm font-medium text-muted">Total payable</h2>
                  {hasTuitionSummary ? (
                    <>
                      <p className="mt-1 break-words text-3xl font-semibold tabular-nums tracking-tight text-accent-ink">
                        ৳{formatAmount(totalTuitionPayable)}
                      </p>

                      <dl className="mt-4 space-y-2.5 border-t border-line pt-4">
                        {effectiveTuitionTotal > 0 && (
                          <SummaryRow
                            label={tuitionMode === 'credits' ? 'Estimated regular gross' : 'UCAM total'}
                          >
                            ৳{formatAmount(effectiveTuitionTotal)}
                          </SummaryRow>
                        )}
                        {discountedTuition.steps.map((s, idx) => (
                          <SummaryRow key={idx} tone="muted" label={`Tuition after ${s.pct}% off`}>
                            ৳{formatAmount(s.after)}
                          </SummaryRow>
                        ))}
                        {effectiveTuitionTotal > 0 && (
                          <SummaryRow label="Regular (incl. trimester fee)">
                            ৳{formatAmount(discountedTuition.amount)}
                          </SummaryRow>
                        )}
                        {fydpTuition > 0 && (
                          <SummaryRow label="FYDP">৳{formatAmount(fydpTuition)}</SummaryRow>
                        )}
                        {retakePayableTuition > 0 && (
                          <SummaryRow
                            label={`Retake${retakeWaiverPct > 0 ? ` (${retakeWaiverPct}% off)` : ''}`}
                          >
                            ৳{formatAmount(retakePayableTuition)}
                          </SummaryRow>
                        )}
                        {totalSavings > 0 && (
                          <SummaryRow label="Total savings" tone="success">
                            ৳{formatAmount(totalSavings)}
                          </SummaryRow>
                        )}
                      </dl>

                      {tuitionBreakdown && (
                        <>
                          <div className="mt-4 border-t border-line pt-4">
                            <h3 className="label">Installments</h3>
                            <ul className="mt-3 space-y-3">
                              {installmentRows.map((row) => (
                                <li
                                  key={row.label}
                                  className="flex items-start justify-between gap-4 text-sm"
                                >
                                  <div className="min-w-0">
                                    <p>
                                      {row.label}
                                      {row.share && <span className="text-muted"> · {row.share}</span>}
                                    </p>
                                    {row.date && (
                                      <p className="hint">
                                        Due {formatDate(row.date)}
                                        {weekdayOf(row.date) ? ` (${weekdayOf(row.date)})` : ''}
                                      </p>
                                    )}
                                    {row.paid && (
                                      <p className="flex items-center gap-1 text-xs leading-5 text-success">
                                        <CheckCircle2 size={12} />
                                        Paid
                                      </p>
                                    )}
                                  </div>
                                  <span className="whitespace-nowrap font-semibold tabular-nums">
                                    ৳{formatAmount(row.amount)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            {tuitionBreakdown.isPaidFirst && (
                              <dl className="mt-3 border-t border-line pt-3">
                                <SummaryRow label="Remaining" strong>
                                  ৳{formatAmount(tuitionBreakdown.remaining)}
                                </SummaryRow>
                              </dl>
                            )}
                          </div>
                          <div className="mt-5 flex">
                            <ShareExportBar
                              buildCard={tuitionExportCard}
                              buildState={buildState}
                              slug="tuition"
                              caption={`My UIU tuition this trimester: ৳${formatAmount(totalTuitionPayable)}`}
                            />
                          </div>
                          <p className="hint mt-3">
                            The 3rd installment absorbs rounding so the sum equals the total.
                          </p>
                        </>
                      )}
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-muted">
                      {tuitionMode === 'credits'
                        ? 'Enter your credits to see your total and installment plan.'
                        : 'Enter your UCAM total to see what you owe and your installment plan.'}
                    </p>
                  )}
                </div>
              </aside>
            </>
          )}
        </div>
      </main>

      <footer className="safe-px safe-pb mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-2 text-sm text-muted">
        <p>
          Developed by <span className="font-medium text-ink">Ishmam</span>
        </p>
        <a
          href="https://www.facebook.com/ishmamr.1"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded py-1 font-medium underline-offset-2 hover:text-ink hover:underline"
        >
          <Facebook size={16} />
          Contact
        </a>
      </footer>

      {/* ===================== DIALOGS ===================== */}
      <Modal
        open={showResults}
        onClose={() => setShowResults(false)}
        title="Result summary"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowResults(false)}
              className="btn btn-secondary flex-1"
            >
              Back to calculator
            </button>
            <ShareExportBar
              buildCard={cgpaExportCard}
              buildState={buildState}
              slug="cgpa"
              openUp
              caption={`My UIU CGPA is ${projectedCGPA.toFixed(2)}`}
            />
          </div>
        }
      >
        <dl className="grid grid-cols-2 gap-x-4 gap-y-6">
          <div>
            <dt className="text-sm text-muted">Overall CGPA</dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2 text-3xl font-semibold tabular-nums text-accent-ink">
              {projectedCGPA.toFixed(2)}
              {projectedDelta}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Trimester GPA</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums">{trimesterGPA.toFixed(2)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Trimester credits</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums">{currentTrimesterCredits}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Total credits completed</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums">{totalCreditsCompleted}</dd>
          </div>
        </dl>
      </Modal>

      <GradingScaleModal open={showGradingScale} onClose={() => setShowGradingScale(false)} />

      <ResetConfirmModal
        open={showResetConfirm}
        onCancel={() => setShowResetConfirm(false)}
        onConfirm={executeReset}
      />
    </div>
  );
}

export default App;
