import React, { useEffect, useRef } from 'react';
import { CampusItem } from '../../types/index.ts';
import { ADMIN_BTN_SECONDARY, ADMIN_CARD, isPointerOutsideDialog } from './adminStyles.ts';

interface DeleteConfirmModalProps {
  pendingDelete: CampusItem | null;
  dialogRef?: React.RefObject<HTMLDivElement | null>;
  onCancel: () => void;
  onConfirmDelete: (item: CampusItem) => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  pendingDelete,
  onCancel,
  onConfirmDelete,
}) => {
  const nativeDialogRef = useRef<HTMLDialogElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const pointerOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = nativeDialogRef.current;
    if (!dialog) return;
    if (pendingDelete) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Strict dev double-effect guard
        }
      }
      const focusTimer = window.setTimeout(() => cancelBtnRef.current?.focus(), 10);
      return () => window.clearTimeout(focusTimer);
    }
    if (dialog.open) dialog.close();
    return undefined;
  }, [pendingDelete]);

  if (!pendingDelete) return null;

  return (
    <dialog
      ref={nativeDialogRef}
      role="alertdialog"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="delete-title"
      aria-describedby="delete-desc"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onPointerDown={(e) => {
        const dialog = nativeDialogRef.current;
        pointerOutsideRef.current = dialog ? isPointerOutsideDialog(e, dialog) : false;
      }}
      onPointerUp={(e) => {
        const dialog = nativeDialogRef.current;
        if (dialog && pointerOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
          onCancel();
        }
        pointerOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-[460px] bg-transparent p-0 backdrop:bg-black/55"
    >
      <div className={`p-5 sm:p-6 shadow-xl ${ADMIN_CARD}`}>
        <h1 id="delete-title" className="font-serif text-base font-bold">
          Delete this item?
        </h1>
        <p id="delete-desc" className="mt-2 text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
          This permanently removes &ldquo;{pendingDelete.title}&rdquo; along with its claims, messages, and private records. This cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            autoFocus
            onClick={onCancel}
            className={ADMIN_BTN_SECONDARY}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirmDelete(pendingDelete)}
            className="min-h-[44px] rounded-[10px] bg-[#9B1C1C] hover:bg-[#7F1D1D] px-4 text-sm font-semibold text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9B1C1C]"
          >
            Delete Permanently
          </button>
        </div>
      </div>
    </dialog>
  );
};
