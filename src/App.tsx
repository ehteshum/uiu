import React, { useState, useEffect, useMemo } from 'react';
import {
  Facebook,
  PlusCircle,
  Trash2,
  Calculator,
  GraduationCap,
  Code2,
  RefreshCw,
  X,
  Sun,
  Moon,
  Banknote,
  Target,
  RotateCcw,
  BookOpen,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  ChevronDown,
  ChevronUp,
  Layers,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
} from 'lucide-react';
import AdminInstallments from './components/AdminInstallments';
import ShareExportBar from './components/ShareExportBar';
import GradingScaleModal from './components/GradingScaleModal';
import ResetConfirmModal from './components/ResetConfirmModal';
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

// Initialize theme immediately before first paint to avoid flash
if (typeof document !== 'undefined') {
  const savedTheme = localStorage.getItem('theme');
  const isDark = savedTheme !== 'light';
  document.documentElement.classList.toggle('dark', isDark);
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
  const [isModalClosing, setIsModalClosing] = useState(false);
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
        { label: '1st Installment', date: installmentDates.first },
        { label: '2nd Installment', date: installmentDates.second },
        { label: '3rd Installment', date: installmentDates.third },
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

  // Lock body scroll & close Results modal on Escape
  useEffect(() => {
    if (!showResults) return;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = 'unset';
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showResults]);

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    document.documentElement.classList.toggle('dark', newTheme === 'dark');
    localStorage.setItem('theme', newTheme);
  };

  const closeModal = () => {
    setIsModalClosing(true);
    setTimeout(() => {
      setShowResults(false);
      setIsModalClosing(false);
    }, 220);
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

  // Reusable clean input classes per tab accent
  const inputBase =
    'w-full bg-gray-50 dark:bg-gray-800/80 text-gray-900 dark:text-white px-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 focus:outline-none focus:ring-2 placeholder-gray-400 dark:placeholder-gray-500 text-sm sm:text-base transition-colors tabular-nums';
  const inputOrange = `${inputBase} focus:border-orange-500 focus:ring-orange-500/20`;
  const inputBlue = `${inputBase} focus:border-blue-500 focus:ring-blue-500/20`;
  const inputGreen = `${inputBase} focus:border-green-500 focus:ring-green-500/20`;
  const inputPurple = `${inputBase} focus:border-purple-500 focus:ring-purple-500/20`;
  const inputAmber = `${inputBase} focus:border-amber-500 focus:ring-amber-500/20`;

  const cardSurface =
    'bg-white dark:bg-gray-900/90 border border-gray-200/80 dark:border-gray-800 rounded-2xl shadow-sm transition-colors duration-300';

  const cgpaTabTotalCredits = currentTrimesterCredits + retakeCredits;

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-black text-gray-900 dark:text-white p-3 sm:p-6 transition-colors duration-300 safe-px safe-pt safe-pb">
      <div className="w-full max-w-3xl mx-auto">
        {/* Top Utility Bar */}
        <div className="flex items-center justify-between mb-5 gap-2">
          <button
            type="button"
            onClick={() => setShowGradingScale(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm"
          >
            <BookOpen size={16} className="text-orange-500" />
            <span>Grading Scale</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              className="p-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:bg-red-50 dark:hover:bg-red-900/30 hover:border-red-200 dark:hover:border-red-800 text-red-600 dark:text-red-400 transition-colors shadow-sm"
              aria-label="Reset all data"
              title="Reset all data"
            >
              <RotateCcw size={20} />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm"
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <Sun className="text-yellow-400" size={20} />
              ) : (
                <Moon className="text-blue-600" size={20} />
              )}
            </button>
          </div>
        </div>

        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
            <span className="text-orange-500">UIU</span> CGPA &amp; Tuition Calculator
          </h1>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm text-gray-600 dark:text-gray-400">
            <span className="inline-flex items-center gap-1.5">
              <Code2 size={16} className="text-orange-500" />
              Developed by{' '}
              <span className="text-orange-500 font-semibold">Ishmam</span>
            </span>
            <span className="text-gray-300 dark:text-gray-700">•</span>
            <a
              href="https://www.facebook.com/ishmamr.1"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              <Facebook size={15} />
              Contact
            </a>
          </div>
        </div>

        {/* Deadline Countdown Banner */}
        {countdown && (
          <div
            className={`mb-4 sm:mb-5 px-4 py-3 rounded-2xl border transition-all duration-300 animate-pulse-subtle ${
              countdown.days <= 2
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                : countdown.days <= 7
                  ? 'bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-900 text-orange-700 dark:text-orange-300'
                  : 'bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-900 text-green-700 dark:text-green-300'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div className="flex items-center gap-2">
                <svg
                  className="w-4 h-4 flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span className="font-semibold text-sm">
                  {countdown.label} Due:{' '}
                  {countdown.days === 0
                    ? 'Today'
                    : countdown.days === 1
                      ? 'Tomorrow'
                      : `in ${countdown.days} days`}
                </span>
              </div>
              <div className="text-xs sm:text-sm opacity-80">
                {formatLongDateInDhaka(countdown.date)}
              </div>
            </div>
          </div>
        )}

        {/* Shared-link notice */}
        {sharedLoaded && (
          <div className="mb-4 sm:mb-5 p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-200 flex items-start justify-between gap-3">
            <p className="text-sm">
              You are viewing a <span className="font-semibold">shared calculation</span>. Any edit
              you make is saved locally on this device.
            </p>
            <button
              type="button"
              onClick={() => setSharedLoaded(false)}
              className="text-blue-500 hover:text-blue-700 dark:hover:text-blue-300 transition-colors flex-shrink-0"
              aria-label="Dismiss notice"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/* Unified Segmented Pill Tab Bar */}
        <div
          role="tablist"
          aria-label="Calculator modes"
          className="mb-5 p-1.5 rounded-2xl bg-gray-200/80 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 grid grid-cols-3 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cgpa'}
            onClick={() => setActiveTab('cgpa')}
            className={`px-2 sm:px-4 py-2.5 rounded-xl font-semibold transition-all flex items-center justify-center gap-1.5 text-xs sm:text-sm ${
              activeTab === 'cgpa'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-gray-700 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-800/80'
            }`}
          >
            <GraduationCap size={17} />
            <span className="hidden sm:inline">CGPA Calculator</span>
            <span className="sm:hidden">CGPA</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tuition'}
            onClick={() => setActiveTab('tuition')}
            className={`px-2 sm:px-4 py-2.5 rounded-xl font-semibold transition-all flex items-center justify-center gap-1.5 text-xs sm:text-sm ${
              activeTab === 'tuition'
                ? 'bg-green-600 text-white shadow-sm'
                : 'text-gray-700 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-800/80'
            }`}
          >
            <Banknote size={17} />
            <span className="hidden sm:inline">Tuition Fee</span>
            <span className="sm:hidden">Tuition</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'target'}
            onClick={() => setActiveTab('target')}
            className={`px-2 sm:px-4 py-2.5 rounded-xl font-semibold transition-all flex items-center justify-center gap-1.5 text-xs sm:text-sm ${
              activeTab === 'target'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-gray-700 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-800/80'
            }`}
          >
            <Target size={17} />
            <span className="hidden sm:inline">Target CGPA</span>
            <span className="sm:hidden">Target</span>
          </button>
        </div>

        {/* ===================== CGPA TAB ===================== */}
        {activeTab === 'cgpa' && (
          <div className="space-y-4 sm:space-y-5">
            {/* Completed Credits & Current CGPA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div className={`${cardSurface} p-4`}>
                <label className="block mb-1.5 text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">
                  Completed Credits
                </label>
                <input
                  type="number"
                  min="0"
                  value={completedCredit ?? ''}
                  onChange={(e) =>
                    setCompletedCredit(e.target.value ? Number(e.target.value) : undefined)
                  }
                  placeholder="e.g., 60"
                  className={inputOrange}
                />
              </div>
              <div className={`${cardSurface} p-4`}>
                <label className="block mb-1.5 text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">
                  Current CGPA
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  max="4.00"
                  value={currentCGPA ?? ''}
                  onChange={(e) => setCurrentCGPA(clampCgpaInput(e.target.value))}
                  placeholder="e.g., 3.50"
                  className={inputOrange}
                />
              </div>
            </div>

            {/* Live Summary Strip */}
            <div className={`${cardSurface} p-4 sm:p-5`}>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                <div className="rounded-xl bg-gray-50 dark:bg-gray-800/70 p-3 border border-gray-200/70 dark:border-gray-800">
                  <p className="text-xs text-gray-500 dark:text-gray-400">Trimester GPA</p>
                  <p className="mt-1 text-xl sm:text-2xl font-bold text-orange-500 tabular-nums">
                    {trimesterGPA.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl bg-gray-50 dark:bg-gray-800/70 p-3 border border-gray-200/70 dark:border-gray-800">
                  <p className="text-xs text-gray-500 dark:text-gray-400">Projected CGPA</p>
                  <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-xl sm:text-2xl font-bold text-orange-500 tabular-nums">
                      {projectedCGPA.toFixed(2)}
                    </span>
                    {cgpaDelta !== null && Math.abs(cgpaDelta) >= 0.005 && (
                      <span
                        className={`inline-flex items-center text-xs font-semibold tabular-nums ${
                          cgpaDelta > 0
                            ? 'text-green-600 dark:text-green-400'
                            : 'text-red-500 dark:text-red-400'
                        }`}
                      >
                        {cgpaDelta > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                        {cgpaDelta > 0 ? '+' : ''}
                        {cgpaDelta.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-gray-50 dark:bg-gray-800/70 p-3 border border-gray-200/70 dark:border-gray-800">
                  <p className="text-xs text-gray-500 dark:text-gray-400">New Credits</p>
                  <p className="mt-1 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">
                    {currentTrimesterCredits}
                    {retakeCredits > 0 && (
                      <span className="ml-1 text-xs font-medium text-blue-500">
                        +{retakeCredits} rt
                      </span>
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-gray-50 dark:bg-gray-800/70 p-3 border border-gray-200/70 dark:border-gray-800">
                  <p className="text-xs text-gray-500 dark:text-gray-400">Total Credits</p>
                  <p className="mt-1 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">
                    {totalCreditsCompleted}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowResults(true)}
                  className="flex-1 min-w-[160px] bg-orange-500 text-white py-2.5 px-4 rounded-xl hover:bg-orange-600 active:scale-[0.99] transition-all font-semibold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm"
                >
                  <Calculator size={18} />
                  View Summary
                </button>
                <ShareExportBar
                  buildCard={cgpaExportCard}
                  buildState={buildState}
                  slug="cgpa"
                  accent="orange"
                  caption={`My UIU CGPA is ${projectedCGPA.toFixed(2)}`}
                />
              </div>
            </div>

            {/* Courses & Retakes Card */}
            <div className={`${cardSurface} p-4 sm:p-6`}>
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">
                <div>
                  <h2 className="text-base sm:text-lg font-semibold">Current Trimester Courses</h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Add regular courses or retakes to calculate live GPA &amp; CGPA.
                  </p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={addCourse}
                    className="flex-1 sm:flex-none bg-orange-500 text-white px-3.5 py-2 rounded-xl hover:bg-orange-600 active:scale-[0.99] transition-all font-semibold flex items-center justify-center gap-1.5 text-sm shadow-sm"
                  >
                    <PlusCircle size={17} />
                    Add Course
                  </button>
                  <button
                    type="button"
                    onClick={addRetake}
                    className="flex-1 sm:flex-none bg-blue-600 text-white px-3.5 py-2 rounded-xl hover:bg-blue-700 active:scale-[0.99] transition-all font-semibold flex items-center justify-center gap-1.5 text-sm shadow-sm"
                  >
                    <RefreshCw size={17} />
                    Add Retake
                  </button>
                </div>
              </div>

              {/* Empty state with quick-add presets */}
              {courses.length === 0 && retakes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-6 text-center">
                  <GraduationCap
                    size={32}
                    className="mx-auto text-orange-500/80 mb-2"
                  />
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
                    No courses added yet
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-4">
                    Start quickly with a typical trimester load or add courses one by one.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => addPresetCourses(4, '3')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-orange-500 text-white hover:bg-orange-600 active:scale-[0.99] transition-all"
                    >
                      <Layers size={15} />
                      Add 4 courses (3 cr each)
                    </button>
                    <button
                      type="button"
                      onClick={() => addPresetCourses(3, '3')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                    >
                      Add 3 courses (3 cr)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {courses.map((course, index) => (
                    <div
                      key={`course-${index}`}
                      className="flex flex-col sm:flex-row gap-3 bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-3.5 rounded-xl transition-colors"
                    >
                      <div className="flex items-center justify-between sm:hidden">
                        <span className="text-xs font-semibold uppercase tracking-wide text-orange-500">
                          Course {courses.length - index}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeCourse(index)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
                          aria-label="Remove course"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                      <div className="flex-1">
                        <label className="block mb-1 text-xs font-medium text-gray-600 dark:text-gray-400">
                          Credits
                        </label>
                        <select
                          value={course.credit}
                          onChange={(e) => updateCourse(index, 'credit', e.target.value)}
                          className={inputOrange}
                        >
                          <option value="">Select credits</option>
                          {creditOptions.map((credit) => (
                            <option key={credit} value={credit}>
                              {credit} {credit === 1 ? 'Credit' : 'Credits'}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex-1">
                        <label className="block mb-1 text-xs font-medium text-gray-600 dark:text-gray-400">
                          Grade
                        </label>
                        <select
                          value={course.grade}
                          onChange={(e) => updateCourse(index, 'grade', e.target.value)}
                          className={inputOrange}
                        >
                          <option value="">Select grade</option>
                          {UIU_GRADING_SCALE.map((entry) => (
                            <option key={entry.grade} value={entry.grade}>
                              {entry.grade} ({entry.point.toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeCourse(index)}
                        className="hidden sm:flex self-end h-[46px] w-[46px] flex-shrink-0 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-100 dark:hover:bg-red-900/50 active:scale-[0.98] transition-all"
                        aria-label="Remove course"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  ))}

                  {retakes.map((retake, index) => (
                    <div
                      key={`retake-${index}`}
                      className="flex flex-col sm:flex-row gap-3 bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/60 p-3.5 rounded-xl transition-colors"
                    >
                      <div className="flex items-center justify-between sm:hidden">
                        <span className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                          Retake {retakes.length - index}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeRetake(index)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
                          aria-label="Remove retake"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                      <div className="flex-1">
                        <label className="block mb-1 text-xs font-medium text-gray-600 dark:text-gray-400">
                          Retake Credits
                        </label>
                        <select
                          value={retake.credit}
                          onChange={(e) => updateRetake(index, 'credit', e.target.value)}
                          className={inputBlue}
                        >
                          <option value="">Select credits</option>
                          {creditOptions.map((credit) => (
                            <option key={credit} value={credit}>
                              {credit} {credit === 1 ? 'Credit' : 'Credits'}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex-1">
                        <label className="block mb-1 text-xs font-medium text-gray-600 dark:text-gray-400">
                          New Grade
                        </label>
                        <select
                          value={retake.newGrade}
                          onChange={(e) => updateRetake(index, 'newGrade', e.target.value)}
                          className={inputBlue}
                        >
                          <option value="">Select grade</option>
                          {UIU_GRADING_SCALE.map((entry) => (
                            <option key={entry.grade} value={entry.grade}>
                              {entry.grade} ({entry.point.toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex-1">
                        <label className="block mb-1 text-xs font-medium text-gray-600 dark:text-gray-400">
                          Old Grade
                        </label>
                        <select
                          value={retake.oldGrade}
                          onChange={(e) => updateRetake(index, 'oldGrade', e.target.value)}
                          className={inputBlue}
                        >
                          <option value="">Select grade</option>
                          {UIU_GRADING_SCALE.map((entry) => (
                            <option key={entry.grade} value={entry.grade}>
                              {entry.grade} ({entry.point.toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeRetake(index)}
                        className="hidden sm:flex self-end h-[46px] w-[46px] flex-shrink-0 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-100 dark:hover:bg-red-900/50 active:scale-[0.98] transition-all"
                        aria-label="Remove retake"
                      >
                        <Trash2 size={18} />
                      </button>
                      {retake.oldGrade &&
                        retake.newGrade &&
                        retake.oldGrade !== 'F' &&
                        GRADE_POINTS[retake.newGrade] < GRADE_POINTS[retake.oldGrade] && (
                          <p className="sm:hidden text-xs text-blue-700 dark:text-blue-300">
                            UIU keeps your higher grade ({retake.oldGrade}) for CGPA.
                          </p>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===================== TARGET CGPA TAB ===================== */}
        {activeTab === 'target' && (
          <div className={`${cardSurface} p-4 sm:p-6 space-y-5`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2">
                  <Target size={20} className="text-purple-500" />
                  Target CGPA Planner
                </h2>
                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  Find the exact GPA, grade mix, or multi-trimester roadmap to hit your goal.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-3.5">
                <label className="block mb-1.5 text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">
                  Current CGPA
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  max="4.00"
                  value={currentCGPA ?? ''}
                  onChange={(e) => setCurrentCGPA(clampCgpaInput(e.target.value))}
                  placeholder="e.g., 3.50"
                  className={inputPurple}
                />
              </div>
              <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-3.5">
                <label className="block mb-1.5 text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">
                  Completed Credits
                </label>
                <input
                  type="number"
                  min="0"
                  value={completedCredit ?? ''}
                  onChange={(e) =>
                    setCompletedCredit(e.target.value ? Number(e.target.value) : undefined)
                  }
                  placeholder="e.g., 60"
                  className={inputPurple}
                />
              </div>
              <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-3.5">
                <label className="block mb-1.5 text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">
                  Target CGPA
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  max="4.00"
                  value={targetCGPA ?? ''}
                  onChange={(e) => setTargetCGPA(clampCgpaInput(e.target.value))}
                  placeholder="e.g., 3.60"
                  className={inputPurple}
                />
              </div>
              <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300">
                    Credits This Trimester
                  </label>
                  {currentTrimesterCredits > 0 && (
                    <button
                      type="button"
                      onClick={() => setTargetCredits(currentTrimesterCredits)}
                      className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline"
                    >
                      Use CGPA tab ({currentTrimesterCredits} cr)
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="1"
                  value={targetCredits ?? ''}
                  onChange={(e) =>
                    setTargetCredits(e.target.value ? Number(e.target.value) : undefined)
                  }
                  placeholder="e.g., 12"
                  className={inputPurple}
                />
              </div>
            </div>

            {/* Target Result Card */}
            {targetAnalysis && (
              <div className="space-y-4">
                <div
                  className={`p-5 rounded-2xl border ${
                    targetAnalysis.status === 'impossible'
                      ? 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-900/70'
                      : targetAnalysis.status === 'achieved'
                        ? 'bg-green-50/70 dark:bg-green-950/30 border-green-200 dark:border-green-900/70'
                        : 'bg-purple-50/70 dark:bg-purple-950/30 border-purple-200 dark:border-purple-900/70'
                  }`}
                >
                  <div className="flex flex-col items-center text-center">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold mb-2 ${
                        targetAnalysis.status === 'impossible'
                          ? 'bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300'
                          : targetAnalysis.status === 'achieved'
                            ? 'bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300'
                            : 'bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300'
                      }`}
                    >
                      {targetAnalysis.status === 'impossible' && <AlertCircle size={13} />}
                      {targetAnalysis.status === 'achieved' && <CheckCircle2 size={13} />}
                      {targetAnalysis.status === 'achievable' && <Sparkles size={13} />}
                      {targetAnalysis.status === 'impossible'
                        ? 'Exceeds 4.00 in One Trimester'
                        : targetAnalysis.status === 'achieved'
                          ? 'Target Already Reached'
                          : 'Achievable This Trimester'}
                    </span>

                    <p className="text-sm text-gray-600 dark:text-gray-300">
                      To reach a CGPA of{' '}
                      <span className="font-bold tabular-nums text-gray-900 dark:text-white">
                        {targetCGPA?.toFixed(2)}
                      </span>
                      , you need a trimester GPA of:
                    </p>
                    <p
                      className={`mt-1 text-4xl sm:text-5xl font-bold tabular-nums ${
                        targetAnalysis.status === 'impossible'
                          ? 'text-red-600 dark:text-red-400'
                          : targetAnalysis.status === 'achieved'
                            ? 'text-green-600 dark:text-green-400'
                            : 'text-purple-600 dark:text-purple-400'
                      }`}
                    >
                      {targetAnalysis.requiredGPA.toFixed(2)}
                    </p>

                    <p className="mt-2 text-xs sm:text-sm text-gray-600 dark:text-gray-400 tabular-nums">
                      Max achievable CGPA this trimester (with a 4.00):{' '}
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {targetAnalysis.maxAchievableCGPA.toFixed(2)}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Achievable: Sample Grade Combination */}
                {targetAnalysis.status === 'achievable' && targetAnalysis.gradeMix && (
                  <div className="rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-4">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-1.5">
                        <Sparkles size={15} className="text-purple-500" />
                        Sample Grade Combination
                      </h3>
                      <span className="text-xs font-semibold tabular-nums text-purple-600 dark:text-purple-400">
                        Yields {targetAnalysis.gradeMix.resultingGpa.toFixed(2)} GPA
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {targetAnalysis.gradeMix.items.map((item) => (
                        <span
                          key={`${item.grade}-${item.credit}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs sm:text-sm font-medium tabular-nums"
                        >
                          <span className="font-bold text-purple-600 dark:text-purple-400">
                            {item.count}× {item.grade}
                          </span>
                          <span className="text-gray-500 dark:text-gray-400">
                            ({item.credit} cr)
                          </span>
                        </span>
                      ))}
                    </div>
                    <p className="mt-2.5 text-xs text-gray-500 dark:text-gray-400">
                      Assumes {targetAnalysis.gradeMix.totalCredits} credits split into standard 3-credit courses (plus any remaining 1–2 credit lab).
                    </p>
                  </div>
                )}

                {/* Impossible: Multi-Trimester Roadmap */}
                {targetAnalysis.status === 'impossible' && targetAnalysis.roadmap.length > 0 && (
                  <div className="rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-4">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-1.5 mb-3">
                      <TrendingUp size={15} className="text-orange-500" />
                      Multi-Trimester Roadmap to {targetCGPA?.toFixed(2)}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {targetAnalysis.roadmap.map((step) => (
                        <div
                          key={step.gpa}
                          className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-3"
                        >
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            Maintain{' '}
                            <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                              {step.gpa.toFixed(2)} GPA
                            </span>
                          </p>
                          <p className="mt-1 text-lg font-bold text-purple-600 dark:text-purple-400 tabular-nums">
                            {step.creditsNeeded} credits
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                            ~{step.trimestersAtCurrentLoad}{' '}
                            {step.trimestersAtCurrentLoad === 1 ? 'trimester' : 'trimesters'} at{' '}
                            {targetCredits} cr/term
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <ShareExportBar
                    buildCard={targetExportCard}
                    buildState={buildState}
                    slug="target-cgpa"
                    accent="purple"
                    caption={`I need a ${targetAnalysis.requiredGPA.toFixed(2)} GPA this trimester to hit my UIU target CGPA`}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ===================== TUITION TAB ===================== */}
        {activeTab === 'tuition' && (
          <div className={`${cardSurface} p-4 sm:p-6 space-y-5`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2">
                  <Banknote size={20} className="text-green-500" />
                  Tuition Fee Breakdown
                </h2>
                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  Use your UCAM billed total or estimate before advising by credits.
                </p>
              </div>

              {/* Mode Switcher: UCAM Total vs Estimate by Credits */}
              <div className="inline-flex p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setTuitionMode('ucam')}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                    tuitionMode === 'ucam'
                      ? 'bg-green-600 text-white shadow-sm'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  UCAM Total
                </button>
                <button
                  type="button"
                  onClick={() => setTuitionMode('credits')}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                    tuitionMode === 'credits'
                      ? 'bg-green-600 text-white shadow-sm'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  By Credits
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {tuitionMode === 'ucam' ? (
                <div className="col-span-1 sm:col-span-2">
                  <label className="block mb-1 text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                    Total Fee for this Trimester
                  </label>
                  <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
                    Enter the total amount shown on UCAM (already includes trimester fee &amp; FYDP).
                  </p>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={tuitionTotal ?? ''}
                    onChange={(e) =>
                      setTuitionTotal(e.target.value ? Number(e.target.value) : undefined)
                    }
                    placeholder="e.g., 75000"
                    className={inputGreen}
                  />
                </div>
              ) : (
                <div className="col-span-1 sm:col-span-2 rounded-2xl bg-green-50/50 dark:bg-green-950/20 border border-green-200/80 dark:border-green-900/60 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                          Regular Credits
                        </label>
                        {cgpaTabTotalCredits > 0 && (
                          <button
                            type="button"
                            onClick={() => setRegularCredits(cgpaTabTotalCredits)}
                            className="text-xs font-semibold text-green-600 dark:text-green-400 hover:underline"
                          >
                            Use CGPA tab ({cgpaTabTotalCredits} cr)
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={regularCredits ?? ''}
                        onChange={(e) =>
                          setRegularCredits(e.target.value ? Number(e.target.value) : undefined)
                        }
                        placeholder="e.g., 12"
                        className={inputGreen}
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                          Per-Credit Fee (৳)
                        </label>
                        <div className="flex items-center gap-1">
                          {perCreditPresets.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setPerCreditCost(preset)}
                              className={`px-2 py-0.5 rounded-md text-xs font-semibold tabular-nums transition-colors ${
                                perCreditCost === preset
                                  ? 'bg-green-600 text-white'
                                  : 'bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                              }`}
                            >
                              ৳{preset.toLocaleString()}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={perCreditCost}
                        onChange={(e) =>
                          setPerCreditCost(e.target.value ? Number(e.target.value) : 0)
                        }
                        placeholder="5525"
                        className={inputGreen}
                      />
                    </div>
                  </div>
                  {regularCredits !== undefined && regularCredits > 0 && (
                    <div className="text-xs sm:text-sm text-green-800 dark:text-green-300 tabular-nums bg-green-100/70 dark:bg-green-900/30 rounded-xl px-3 py-2">
                      Estimated before discounts:{' '}
                      <span className="font-bold">৳{formatAmount(effectiveTuitionTotal)}</span>{' '}
                      <span className="opacity-80">
                        ({regularCredits} cr × ৳{formatAmount(perCreditCost)} + ৳
                        {formatAmount(trimesterFee)} fee)
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Trimester Fee */}
              <div className="col-span-1 sm:col-span-2">
                <label className="block mb-1.5 text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                  Trimester Fee (৳)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={trimesterFee}
                  onChange={(e) => setTrimesterFee(e.target.value ? Number(e.target.value) : 0)}
                  placeholder="Default 6500"
                  className={inputGreen}
                />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Default is ৳6,500. Waivers and scholarships exclude the trimester fee.
                </p>
              </div>

              {/* Collapsible FYDP Section */}
              <div className="col-span-1 sm:col-span-2 rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showFydp;
                    setShowFydp(next);
                    if (next && fydpCredits === 0) setFydpCredits(2);
                    if (!next) setFydpCredits(0);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-amber-100/50 dark:hover:bg-amber-900/20 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-amber-900 dark:text-amber-200">
                      FYDP (Final Year Design Project)
                    </span>
                    {showFydp && fydpCredits > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 tabular-nums">
                        {tuitionMode === 'ucam'
                          ? `৳${formatAmount(fydpTuition)} (no discount)`
                          : `+৳${formatAmount(fydpTuition)}`}
                      </span>
                    ) : (
                      <span className="text-xs text-amber-700/80 dark:text-amber-400/80">
                        Optional · Not included
                      </span>
                    )}
                  </div>
                  {showFydp ? (
                    <ChevronUp size={18} className="text-amber-700 dark:text-amber-300" />
                  ) : (
                    <ChevronDown size={18} className="text-amber-700 dark:text-amber-300" />
                  )}
                </button>

                {showFydp && (
                  <div className="px-4 pb-4 pt-1 space-y-3 border-t border-amber-200/60 dark:border-amber-900/40">
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                      No waiver or scholarship applies to FYDP credits. Each FYDP course = 2 credits.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block mb-1 text-xs font-medium text-amber-900 dark:text-amber-200">
                          FYDP Credits
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="2"
                          value={fydpCredits}
                          onChange={(e) =>
                            setFydpCredits(e.target.value ? Number(e.target.value) : 0)
                          }
                          placeholder="2 (1 course), 4 (2 courses)"
                          className={inputAmber}
                        />
                      </div>
                      <div>
                        <label className="block mb-1 text-xs font-medium text-amber-900 dark:text-amber-200">
                          Cost per Credit (৳)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={fydpPerCreditCost}
                          onChange={(e) =>
                            setFydpPerCreditCost(e.target.value ? Number(e.target.value) : 5525)
                          }
                          placeholder="5525"
                          className={inputAmber}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Collapsible Retake / Repeat Tuition Section */}
              <div className="col-span-1 sm:col-span-2 rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showRetakeTuition;
                    setShowRetakeTuition(next);
                    if (next && retakeTuitionCredits === 0) setRetakeTuitionCredits(3);
                    if (!next) setRetakeTuitionCredits(0);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-blue-100/50 dark:hover:bg-blue-900/20 transition-colors"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-blue-900 dark:text-blue-200">
                      Retake / Repeat Courses
                    </span>
                    {showRetakeTuition && retakeTuitionCredits > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-200/80 dark:bg-blue-900/60 text-blue-900 dark:text-blue-200 tabular-nums">
                        ৳{formatAmount(retakePayableTuition)} ({retakeWaiverPct}% off)
                      </span>
                    ) : (
                      <span className="text-xs text-blue-700/80 dark:text-blue-400/80">
                        Optional · 50% UIU retake waiver
                      </span>
                    )}
                  </div>
                  {showRetakeTuition ? (
                    <ChevronUp size={18} className="text-blue-700 dark:text-blue-300" />
                  ) : (
                    <ChevronDown size={18} className="text-blue-700 dark:text-blue-300" />
                  )}
                </button>

                {showRetakeTuition && (
                  <div className="px-4 pb-4 pt-1 space-y-3 border-t border-blue-200/60 dark:border-blue-900/40">
                    <p className="text-xs text-blue-800 dark:text-blue-300">
                      Regular waivers/scholarships don&apos;t apply to retakes. UIU provides a 50%
                      waiver on your first retake of a course.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block mb-1 text-xs font-medium text-blue-900 dark:text-blue-200">
                          Retake Credits
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={retakeTuitionCredits}
                          onChange={(e) =>
                            setRetakeTuitionCredits(e.target.value ? Number(e.target.value) : 0)
                          }
                          placeholder="e.g., 3"
                          className={inputBlue}
                        />
                      </div>
                      <div>
                        <label className="block mb-1 text-xs font-medium text-blue-900 dark:text-blue-200">
                          Cost per Credit (৳)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={retakePerCreditCost}
                          onChange={(e) =>
                            setRetakePerCreditCost(e.target.value ? Number(e.target.value) : 5525)
                          }
                          placeholder="5525"
                          className={inputBlue}
                        />
                      </div>
                      <div>
                        <label className="block mb-1 text-xs font-medium text-blue-900 dark:text-blue-200">
                          Retake Waiver
                        </label>
                        <div className="flex gap-1.5 pt-0.5">
                          {[50, 0].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setRetakeWaiverPct(pct)}
                              className={`flex-1 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                                retakeWaiverPct === pct
                                  ? 'bg-blue-600 text-white shadow-sm'
                                  : 'bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                              }`}
                            >
                              {pct === 50 ? '50% (1st)' : '0% (2nd+)'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Waiver selection */}
              <div className="col-span-1">
                <label className="block mb-2 text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                  Waiver
                </label>
                <div className="flex flex-wrap gap-2">
                  {[undefined, 20, 25, 50].map((p) => (
                    <button
                      key={`waiver-${p ?? 'none'}`}
                      type="button"
                      onClick={() => setWaiverPct(p as number | undefined)}
                      className={`px-3 py-1.5 rounded-xl text-sm font-semibold transition-colors tabular-nums ${
                        waiverPct === p
                          ? 'bg-green-600 text-white shadow-sm'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:bg-gray-200 dark:hover:bg-gray-700'
                      }`}
                    >
                      {p ? `${p}%` : 'None'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scholarship selection */}
              <div className="col-span-1">
                <label className="block mb-2 text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                  Scholarship
                </label>
                <div className="flex flex-wrap gap-2">
                  {[undefined, 25, 50, 100].map((p) => (
                    <button
                      key={`scholar-${p ?? 'none'}`}
                      type="button"
                      onClick={() => setScholarshipPct(p as number | undefined)}
                      className={`px-3 py-1.5 rounded-xl text-sm font-semibold transition-colors tabular-nums ${
                        scholarshipPct === p
                          ? 'bg-green-600 text-white shadow-sm'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:bg-gray-200 dark:hover:bg-gray-700'
                      }`}
                    >
                      {p ? `${p}%` : 'None'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional 1st / Partial Payment Already Made */}
              <div className="col-span-1 sm:col-span-2">
                <label className="block mb-1 text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                  Already Paid (1st Installment / Partial Payment, ৳){' '}
                  <span className="font-normal text-gray-400">· Optional</span>
                </label>
                <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
                  If you already paid your 1st payment, enter it here to split the remaining balance
                  50/50 across the 2nd &amp; 3rd installments (just like UCAM).
                </p>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={alreadyPaid ?? ''}
                  onChange={(e) =>
                    setAlreadyPaid(e.target.value ? Number(e.target.value) : undefined)
                  }
                  placeholder="Leave blank for standard 40 / 30 / 30 split"
                  className={inputGreen}
                />
              </div>

              {/* Discount summary */}
              {(effectiveTuitionTotal > 0 || retakePayableTuition > 0 || fydpTuition > 0) && (
                <div className="col-span-1 sm:col-span-2 rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-800 p-4">
                  <div className="text-sm text-gray-700 dark:text-gray-300 space-y-1.5 tabular-nums">
                    {effectiveTuitionTotal > 0 && (
                      <div className="flex justify-between">
                        <span>{tuitionMode === 'credits' ? 'Estimated Regular Gross' : 'Entered UCAM Total'}</span>
                        <span className="font-semibold">৳{formatAmount(effectiveTuitionTotal)}</span>
                      </div>
                    )}
                    {(waiverPct || scholarshipPct) && discountedTuition.steps.length > 0 && (
                      <>
                        {discountedTuition.steps.map((s, idx) => (
                          <div key={idx} className="flex justify-between text-gray-500 dark:text-gray-400 text-xs sm:text-sm">
                            <span>Regular tuition after {s.pct}% discount</span>
                            <span className="font-medium">৳{formatAmount(s.after)}</span>
                          </div>
                        ))}
                      </>
                    )}
                    {totalSavings > 0 && (
                      <div className="flex justify-between text-orange-600 dark:text-orange-400">
                        <span>Total savings</span>
                        <span className="font-semibold">৳{formatAmount(totalSavings)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1.5 border-t border-gray-200 dark:border-gray-700">
                      <span className="font-medium">Regular Payable (incl. trimester fee)</span>
                      <span className="font-bold text-green-600 dark:text-green-400">
                        ৳{formatAmount(discountedTuition.amount)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Installment Breakdown */}
              {tuitionBreakdown && (
                <>
                  {(
                    tuitionBreakdown.isPaidFirst
                      ? ([
                          ['1st Payment (Paid)', tuitionBreakdown.first, '', true],
                          ['2nd Installment (50% rem.)', tuitionBreakdown.second, installmentDates.second, false],
                          ['3rd Installment (50% rem.)', tuitionBreakdown.third, installmentDates.third, false],
                        ] as const)
                      : ([
                          ['1st Installment (40%)', tuitionBreakdown.first, installmentDates.first, false],
                          ['2nd Installment (30%)', tuitionBreakdown.second, installmentDates.second, false],
                          ['3rd Installment (30%)', tuitionBreakdown.third, installmentDates.third, false],
                        ] as const)
                  ).map(([label, amount, dateText, isPaid]) => (
                    <div
                      key={label}
                      className={`rounded-2xl border p-4 ${
                        isPaid
                          ? 'bg-green-50/50 dark:bg-green-950/20 border-green-200/80 dark:border-green-900/60'
                          : 'bg-gray-50 dark:bg-gray-800/60 border-gray-200/80 dark:border-gray-800'
                      }`}
                    >
                      <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">{label}</p>
                      <p className="mt-1 text-2xl font-bold text-green-600 dark:text-green-400 tabular-nums">
                        ৳{formatAmount(amount)}
                      </p>
                      {isPaid && (
                        <p className="mt-2">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200 text-xs font-semibold">
                            <CheckCircle2 size={12} />
                            Paid · Remaining: ৳{formatAmount(tuitionBreakdown.remaining)}
                          </span>
                        </p>
                      )}
                      {dateText && (
                        <p className="mt-2">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200 border border-yellow-200/80 dark:border-yellow-700/50 text-xs">
                            <span className="opacity-80">Last Date:</span>
                            <span className="font-semibold">
                              {formatDate(dateText)}
                              {weekdayOf(dateText) ? ` (${weekdayOf(dateText)})` : ''}
                            </span>
                          </span>
                        </p>
                      )}
                    </div>
                  ))}

                  <div className="rounded-2xl bg-green-50/70 dark:bg-green-950/30 border border-green-200 dark:border-green-900/70 p-4">
                    <p className="text-xs sm:text-sm font-medium text-green-800 dark:text-green-300">
                      Total Payable
                    </p>
                    <p className="mt-1 text-2xl font-bold text-green-700 dark:text-green-400 tabular-nums">
                      ৳{formatAmount(tuitionBreakdown.total)}
                    </p>
                    {(fydpTuition > 0 || retakePayableTuition > 0) && (
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-1.5 tabular-nums">
                        Regular: ৳{formatAmount(discountedTuition.amount)}
                        {fydpTuition > 0 ? ` + FYDP: ৳${formatAmount(fydpTuition)}` : ''}
                        {retakePayableTuition > 0 ? ` + Retake: ৳${formatAmount(retakePayableTuition)}` : ''}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            <p className="text-xs text-gray-500 dark:text-gray-400">
              Note: Values update automatically; the 3rd installment adjusts slightly for rounding so
              the sum equals the total.
            </p>

            {tuitionBreakdown && (
              <div>
                <ShareExportBar
                  buildCard={tuitionExportCard}
                  buildState={buildState}
                  slug="tuition"
                  accent="green"
                  caption={`My UIU tuition this trimester: ৳${formatAmount(totalTuitionPayable)}`}
                />
              </div>
            )}
          </div>
        )}

        {/* ===================== RESULTS MODAL ===================== */}
        {showResults && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="results-modal-title"
            className={`fixed inset-0 z-50 flex items-center justify-center p-4 transition-opacity duration-200 ${
              isModalClosing ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div
              className="absolute inset-0 backdrop-blur-sm bg-black/65"
              onClick={closeModal}
            />

            <div
              className={`relative bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-5 sm:p-6 rounded-2xl w-full max-w-xl max-h-[85vh] overflow-y-auto overscroll-contain shadow-2xl transform transition-all duration-200 ${
                isModalClosing ? 'opacity-0 scale-95 translate-y-2' : 'opacity-100 scale-100 translate-y-0'
              }`}
            >
              <div className="flex justify-between items-center mb-5">
                <h3
                  id="results-modal-title"
                  className="text-xl font-semibold flex items-center gap-2"
                >
                  <GraduationCap size={24} className="text-orange-500" />
                  Result Summary
                </h3>
                <button
                  type="button"
                  onClick={closeModal}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  aria-label="Close results"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="bg-gray-50 dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/80 p-4 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    Current Trimester GPA
                  </p>
                  <p className="text-3xl font-bold text-orange-500 tabular-nums">
                    {trimesterGPA.toFixed(2)}
                  </p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/80 p-4 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Overall CGPA</p>
                  <div className="flex items-baseline gap-2">
                    <p className="text-3xl font-bold text-orange-500 tabular-nums">
                      {projectedCGPA.toFixed(2)}
                    </p>
                    {cgpaDelta !== null && Math.abs(cgpaDelta) >= 0.005 && (
                      <span
                        className={`text-sm font-semibold tabular-nums ${
                          cgpaDelta > 0
                            ? 'text-green-600 dark:text-green-400'
                            : 'text-red-500 dark:text-red-400'
                        }`}
                      >
                        {cgpaDelta > 0 ? '+' : ''}
                        {cgpaDelta.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="bg-gray-50 dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/80 p-4 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    Current Trimester Credits
                  </p>
                  <p className="text-3xl font-bold text-gray-900 dark:text-white tabular-nums">
                    {currentTrimesterCredits}
                  </p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/80 p-4 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    Total Credits Completed
                  </p>
                  <p className="text-3xl font-bold text-gray-900 dark:text-white tabular-nums">
                    {totalCreditsCompleted}
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <ShareExportBar
                  buildCard={cgpaExportCard}
                  buildState={buildState}
                  slug="cgpa"
                  accent="orange"
                  caption={`My UIU CGPA is ${projectedCGPA.toFixed(2)}`}
                />
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="w-full mt-5 bg-gray-900 dark:bg-gray-800 text-white py-2.5 rounded-xl hover:bg-gray-800 dark:hover:bg-gray-700 active:scale-[0.99] transition-all font-semibold text-sm sm:text-base"
              >
                Back to Calculator
              </button>
            </div>
          </div>
        )}

        {/* Grading Scale Reference Modal */}
        <GradingScaleModal
          open={showGradingScale}
          onClose={() => setShowGradingScale(false)}
        />

        {/* Reset Confirmation Modal */}
        <ResetConfirmModal
          open={showResetConfirm}
          onCancel={() => setShowResetConfirm(false)}
          onConfirm={executeReset}
        />
      </div>
    </div>
  );
}

export default App;
