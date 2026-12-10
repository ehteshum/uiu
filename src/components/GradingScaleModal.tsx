import React, { useEffect } from 'react'
import { X, BookOpen } from 'lucide-react'
import { UIU_GRADING_SCALE } from '../lib/academicHelpers'

interface GradingScaleModalProps {
  open: boolean
  onClose: () => void
}

export default function GradingScaleModal({ open, onClose }: GradingScaleModalProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = 'unset'
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grading-scale-title"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <h3 id="grading-scale-title" className="text-lg font-semibold flex items-center gap-2 text-gray-900 dark:text-white">
            <BookOpen size={20} className="text-orange-500" />
            UIU Grading Scale
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label="Close grading scale"
          >
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800">
                <th className="py-2 pr-3 font-semibold">Grade</th>
                <th className="py-2 px-3 font-semibold">Point</th>
                <th className="py-2 px-3 font-semibold">Marks</th>
                <th className="py-2 pl-3 font-semibold">Assessment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800/80">
              {UIU_GRADING_SCALE.map((row) => (
                <tr key={row.grade} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                  <td className="py-2.5 pr-3 font-bold text-gray-900 dark:text-white">
                    <span
                      className={`inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-md text-xs font-bold ${
                        row.point >= 3.67
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                          : row.point >= 3.0
                            ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300'
                            : row.point > 0
                              ? 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                              : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                      }`}
                    >
                      {row.grade}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                    {row.point.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 tabular-nums text-gray-600 dark:text-gray-300">
                    {row.marks}
                  </td>
                  <td className="py-2.5 pl-3 text-gray-600 dark:text-gray-400">
                    {row.assessment}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
            Retake courses replace the original grade point in your overall CGPA without adding duplicate credits.
          </p>
        </div>
      </div>
    </div>
  )
}
