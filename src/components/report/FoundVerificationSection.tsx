/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Found-item ownership verification question/answer & centralized HOLDING_LOCATION_META selector.
 */

import React from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { HoldingLocation } from '../../types/index.ts';
import { HOLDING_LOCATION_META } from '../../config/locations.ts';
import { detectPii } from '../../utils/piiDetector.ts';

interface FoundVerificationSectionProps {
  isFoundStudentId: boolean;
  verificationQuestion: string;
  verificationAnswer: string;
  holdingLocation: HoldingLocation;
  fieldClass: string;
  onChangeQuestion: (value: string) => void;
  onChangeAnswer: (value: string) => void;
  onChangeHoldingLocation: (value: HoldingLocation) => void;
}

const SUGGESTIONS = [
  { label: 'Phone wallpaper', text: 'What image is set as the lock screen wallpaper?' },
  { label: 'Cover mark', text: 'What scratch or sticker is on the back or inside cover?' },
  { label: 'Inside pocket', text: 'What small specific item is inside the front compartment?' },
  { label: 'Keychain text', text: 'What text or initials are on the key ring?' },
];

const HOLDING_ORDER: readonly HoldingLocation[] = [
  'finder_holding',
  'security_main_gate',
  'library_desk',
  'student_affairs_office',
  'faculty_officer',
];

export const FoundVerificationSection: React.FC<FoundVerificationSectionProps> = ({
  isFoundStudentId,
  verificationQuestion,
  verificationAnswer,
  holdingLocation,
  fieldClass,
  onChangeQuestion,
  onChangeAnswer,
  onChangeHoldingLocation,
}) => {
  const questionPii = verificationQuestion.trim() ? detectPii(verificationQuestion) : { hasPii: false, errorMessage: undefined };

  return (
    <div className="space-y-3.5 bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-[var(--color-accent-ink)] font-semibold text-sm">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>Ask the owner one thing only they would know</span>
        </div>
        <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
          Pick a private detail not visible in any photo. Claimants must answer this before handover details are released.
        </p>

        <div className="space-y-1.5 pt-1">
          <span className="text-xs font-medium text-[#5C554C] dark:text-[#A8A095] block">Quick suggestions:</span>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((sug) => (
              <button
                key={sug.label}
                type="button"
                onClick={() => onChangeQuestion(sug.text)}
                className="text-xs bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] border border-[#857C70] dark:border-[#787065] hover:border-[#0F6E6E] hover:text-[var(--color-accent-ink)] px-3 py-1.5 min-h-[44px] rounded-[10px] font-medium transition-colors cursor-pointer btn-campus"
              >
                + {sug.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="report-question" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB]">
                Verification Question (Shown to claimants)
              </label>
              <span className="text-xs text-[#5C554C] dark:text-[#A8A095] tabular-nums">
                {verificationQuestion.length}/300
              </span>
            </div>
            <input
              id="report-question"
              type="text"
              maxLength={300}
              value={verificationQuestion}
              onChange={(e) => onChangeQuestion(e.target.value.slice(0, 300))}
              aria-invalid={questionPii.hasPii ? true : undefined}
              aria-describedby={questionPii.hasPii ? 'report-question-pii' : undefined}
              placeholder="e.g. What image is on the lock screen?"
              className={`${fieldClass} ${questionPii.hasPii ? 'border-[#E8A317]' : ''}`}
            />
            {questionPii.hasPii && (
              <p id="report-question-pii" role="status" className="mt-1 text-xs font-medium text-[#7A5000] dark:text-[#F9CF7C] flex items-start gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{questionPii.errorMessage || 'Remove personal details from the verification question.'}</span>
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="report-answer" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB]">
                Correct Answer (Private — only you and security/admin see this)
              </label>
              <span className="text-xs text-[#5C554C] dark:text-[#A8A095] tabular-nums">
                {verificationAnswer.length}/500
              </span>
            </div>
            <input
              id="report-answer"
              type="text"
              maxLength={500}
              value={verificationAnswer}
              onChange={(e) => onChangeAnswer(e.target.value.slice(0, 500))}
              placeholder="e.g. A photo of a black car with Abuja plate"
              className={fieldClass}
            />
            <span className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-1 block">
              Stored in a private Firestore subcollection and never written to browser draft storage.
            </span>
          </div>
        </div>
      </div>

      <div className="pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931]">
        <label htmlFor="report-holding" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB] mb-1.5">
          Item Physical Custody
        </label>
        {isFoundStudentId ? (
          <div className="bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] text-[var(--color-accent-ink)] rounded-[10px] p-3 text-sm font-medium">
            {HOLDING_LOCATION_META.security_main_gate.label} (Mandatory for student IDs)
          </div>
        ) : (
          <select
            id="report-holding"
            value={holdingLocation}
            onChange={(e) => onChangeHoldingLocation(e.target.value as HoldingLocation)}
            className={`${fieldClass} cursor-pointer`}
          >
            {HOLDING_ORDER.map((locId) => {
              const meta = HOLDING_LOCATION_META[locId];
              return (
                <option key={locId} value={locId}>
                  {locId === 'finder_holding' ? 'With Finder (I am keeping it safe myself)' : meta.label}
                </option>
              );
            })}
          </select>
        )}
      </div>
    </div>
  );
};
