export interface GradeScaleEntry {
  grade: string
  point: number
  marks: string
  assessment: string
}

export const UIU_GRADING_SCALE: GradeScaleEntry[] = [
  { grade: 'A', point: 4.0, marks: '90 – 100%', assessment: 'Outstanding' },
  { grade: 'A-', point: 3.67, marks: '86 – 89%', assessment: 'Excellent' },
  { grade: 'B+', point: 3.33, marks: '82 – 85%', assessment: 'Very Good' },
  { grade: 'B', point: 3.0, marks: '78 – 81%', assessment: 'Good' },
  { grade: 'B-', point: 2.67, marks: '74 – 77%', assessment: 'Above Average' },
  { grade: 'C+', point: 2.33, marks: '70 – 73%', assessment: 'Average' },
  { grade: 'C', point: 2.0, marks: '66 – 69%', assessment: 'Below Average' },
  { grade: 'C-', point: 1.67, marks: '62 – 65%', assessment: 'Poor' },
  { grade: 'D+', point: 1.33, marks: '58 – 61%', assessment: 'Very Poor' },
  { grade: 'D', point: 1.0, marks: '55 – 57%', assessment: 'Pass' },
  { grade: 'F', point: 0.0, marks: 'Below 55%', assessment: 'Fail' },
]

export const GRADE_POINTS: Record<string, number> = Object.fromEntries(
  UIU_GRADING_SCALE.map((entry) => [entry.grade, entry.point]),
)

export interface GradeMixItem {
  grade: string
  point: number
  credit: number
  count: number
}

export interface GradeMixSuggestion {
  items: GradeMixItem[]
  resultingGpa: number
  totalCredits: number
}

export interface TargetAnalysis {
  requiredGPA: number
  status: 'achieved' | 'achievable' | 'impossible'
  maxAchievableCGPA: number
  /** Extra credits needed at each benchmark GPA to reach targetCGPA. */
  roadmap: { gpa: number; creditsNeeded: number; trimestersAtCurrentLoad: number }[]
  gradeMix: GradeMixSuggestion | null
}

/**
 * Splits a trimester credit load into typical UIU course sizes (3-credit courses
 * plus any remaining 1–2 credit lab/course) and finds a realistic grade combo
 * that meets or slightly exceeds `requiredGPA`.
 */
export function buildGradeMixSuggestion(
  totalCredits: number,
  requiredGPA: number,
): GradeMixSuggestion | null {
  const creditsInt = Math.round(totalCredits)
  if (creditsInt <= 0 || requiredGPA <= 0 || requiredGPA > 4.0) return null

  const courseCredits: number[] = []
  let remaining = creditsInt
  while (remaining >= 3) {
    courseCredits.push(3)
    remaining -= 3
  }
  if (remaining > 0) courseCredits.push(remaining)

  // Ascending passing grades (D up to A) so we can bump courses minimally
  const ascending = [...UIU_GRADING_SCALE]
    .filter((g) => g.point > 0)
    .sort((a, b) => a.point - b.point)

  // Start every course at the highest grade <= requiredGPA (or D)
  let baseIdx = 0
  for (let i = 0; i < ascending.length; i++) {
    if (ascending[i].point <= requiredGPA) baseIdx = i
  }

  const assigned = courseCredits.map(() => baseIdx)
  const targetPoints = requiredGPA * creditsInt - 1e-9

  const currentPoints = () =>
    assigned.reduce((sum, gradeIdx, i) => sum + ascending[gradeIdx].point * courseCredits[i], 0)

  // Bump one course at a time (starting with highest-credit courses) until we reach targetPoints
  let guard = 0
  while (currentPoints() < targetPoints && guard < 200) {
    guard++
    // Pick the lowest-indexed course that isn't already at A (preferring balanced grades)
    let pick = -1
    let lowestGradeIdx = Infinity
    for (let i = 0; i < assigned.length; i++) {
      if (assigned[i] < ascending.length - 1 && assigned[i] < lowestGradeIdx) {
        lowestGradeIdx = assigned[i]
        pick = i
      }
    }
    if (pick === -1) break
    assigned[pick] += 1
  }

  const resultingGpa = currentPoints() / creditsInt
  if (resultingGpa + 1e-6 < requiredGPA) return null

  // Group identical (grade, credit) pairs
  const grouped = new Map<string, GradeMixItem>()
  assigned.forEach((gradeIdx, i) => {
    const entry = ascending[gradeIdx]
    const credit = courseCredits[i]
    const key = `${entry.grade}:${credit}`
    const existing = grouped.get(key)
    if (existing) {
      existing.count += 1
    } else {
      grouped.set(key, { grade: entry.grade, point: entry.point, credit, count: 1 })
    }
  })

  const items = Array.from(grouped.values()).sort(
    (a, b) => b.point - a.point || b.credit - a.credit,
  )

  return {
    items,
    resultingGpa: Math.min(4.0, resultingGpa),
    totalCredits: creditsInt,
  }
}

export function analyzeTargetCgpa(params: {
  currentCGPA?: number
  completedCredit?: number
  targetCGPA?: number
  targetCredits?: number
}): TargetAnalysis | null {
  const { currentCGPA, completedCredit, targetCGPA, targetCredits } = params
  if (
    currentCGPA === undefined ||
    completedCredit === undefined ||
    targetCGPA === undefined ||
    targetCredits === undefined ||
    targetCredits <= 0
  ) {
    return null
  }

  const currentPoints = currentCGPA * completedCredit
  const totalCredits = completedCredit + targetCredits
  const targetPoints = targetCGPA * totalCredits
  const requiredGPA = (targetPoints - currentPoints) / targetCredits
  const maxAchievableCGPA = Math.min(4.0, (currentPoints + 4.0 * targetCredits) / totalCredits)

  const status: TargetAnalysis['status'] =
    requiredGPA > 4.0001
      ? 'impossible'
      : requiredGPA <= 0
        ? 'achieved'
        : 'achievable'

  const roadmap: TargetAnalysis['roadmap'] = []
  if (status === 'impossible' && targetCGPA < 4.0) {
    for (const benchGpa of [4.0, 3.75, 3.5]) {
      if (benchGpa <= targetCGPA) continue
      // Solve: (currentPoints + benchGpa * X) / (completedCredit + X) = targetCGPA
      // => X = (targetCGPA * completedCredit - currentPoints) / (benchGpa - targetCGPA)
      const needed = (targetCGPA * completedCredit - currentPoints) / (benchGpa - targetCGPA)
      if (needed > 0 && Number.isFinite(needed)) {
        const creditsNeeded = Math.ceil(needed)
        roadmap.push({
          gpa: benchGpa,
          creditsNeeded,
          trimestersAtCurrentLoad: Math.max(1, Math.ceil(creditsNeeded / targetCredits)),
        })
      }
    }
  }

  const gradeMix =
    status === 'achievable'
      ? buildGradeMixSuggestion(targetCredits, requiredGPA)
      : null

  return {
    requiredGPA,
    status,
    maxAchievableCGPA,
    roadmap,
    gradeMix,
  }
}
