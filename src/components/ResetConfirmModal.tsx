import React from 'react'
import Modal from './Modal'

interface ResetConfirmModalProps {
  open: boolean
  onCancel: () => void
  onConfirm: () => void
}

export default function ResetConfirmModal({ open, onCancel, onConfirm }: ResetConfirmModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Reset all data?"
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="btn btn-danger">
            Clear all
          </button>
        </div>
      }
    >
      <p className="text-sm leading-6 text-muted">
        This clears your courses, retakes, tuition inputs, and target CGPA on this device. It
        can&apos;t be undone.
      </p>
    </Modal>
  )
}
