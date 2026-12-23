import React from 'react'
import Modal from './Modal'
import { UIU_GRADING_SCALE } from '../lib/academicHelpers'

interface GradingScaleModalProps {
  open: boolean
  onClose: () => void
}

export default function GradingScaleModal({ open, onClose }: GradingScaleModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="UIU grading scale">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="pb-2 pr-3 font-medium">Grade</th>
            <th scope="col" className="px-3 pb-2 font-medium">Point</th>
            <th scope="col" className="px-3 pb-2 font-medium">Marks</th>
            <th scope="col" className="pb-2 pl-3 font-medium">Assessment</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {UIU_GRADING_SCALE.map((row) => (
            <tr key={row.grade}>
              <th
                scope="row"
                className={`py-2.5 pr-3 text-left font-semibold ${row.point === 0 ? 'text-danger' : ''}`}
              >
                {row.grade}
              </th>
              <td className="px-3 py-2.5 font-medium tabular-nums">{row.point.toFixed(2)}</td>
              <td className="px-3 py-2.5 tabular-nums text-muted">{row.marks}</td>
              <td className="py-2.5 pl-3 text-muted">{row.assessment}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint mt-4">
        Retake courses replace the original grade point in your overall CGPA without adding
        duplicate credits.
      </p>
    </Modal>
  )
}
