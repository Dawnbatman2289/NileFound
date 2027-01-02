/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Native <dialog> modal combining a 3-step first-time user guide ("How to Use")
 * and versioned release announcements ("What's New") with practical how-to-use tips.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { X, Compass, Sparkles, ArrowRight, ArrowLeft, CheckCircle2, Lightbulb } from 'lucide-react';
import { ONBOARDING_STEPS, RELEASE_NOTES, type ReleaseFeatureItem } from '../config/whatsNew.ts';
import { shouldCloseBackdropClick } from '../utils/modalFocus.ts';
import { CampusInfoCard } from './CampusInfoCard.tsx';
import { OnboardingStepGraphic } from './CampusMotionGraphics.tsx';

export type GuideModalTab = 'onboarding' | 'whats_new';

interface GuideAndWhatsNewModalProps {
  isOpen: boolean;
  initialTab: GuideModalTab;
  onClose: () => void;
  onStartReport?: () => void;
}

const BADGE_STYLE: Record<ReleaseFeatureItem['badge'], string> = {
  New: 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] border-[#0F6E6E]/30',
  Improved: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35',
  Security: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
};

export const GuideAndWhatsNewModal: React.FC<GuideAndWhatsNewModalProps> = ({
  isOpen,
  initialTab,
  onClose,
  onStartReport,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descId = useId();
  const [activeTab, setActiveTab] = useState<GuideModalTab>(initialTab);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setStepIdx(0);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      dialog.scrollTop = 0;
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    if (dialogRef.current) {
      dialogRef.current.scrollTop = 0;
    }
  }, [activeTab, stepIdx]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [isOpen]);

  if (!isOpen) return null;

  const currentStep = ONBOARDING_STEPS[stepIdx] ?? ONBOARDING_STEPS[0];
  const isLastStep = stepIdx === ONBOARDING_STEPS.length - 1;
  const latestRelease = RELEASE_NOTES[0];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab((prev) => (prev === 'onboarding' ? 'whats_new' : 'onboarding'));
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          dialogRef.current?.close();
        }
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === dialogRef.current;
      }}
      onClick={(e) => {
        const shouldClose = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (shouldClose) dialogRef.current?.close();
      }}
      className="m-auto w-[min(94vw,560px)] max-h-[90dvh] overflow-y-auto rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-0 shadow-2xl"
    >
      <div onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-[#FAF6EF] dark:bg-[#1E1C18] border-b border-[#C4BBAF] dark:border-[#3E3931] px-4 sm:px-5 pt-4 pb-0">
          <div className="flex items-start justify-between gap-3 pb-3">
            <div className="min-w-0">
              <h2 id={titleId} className="font-serif font-bold text-lg text-[#1F1B16] dark:text-[#F5F1EA]">
                {activeTab === 'onboarding' ? 'Welcome to NileFound' : "What's New in NileFound"}
              </h2>
              <p id={descId} className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-0.5">
                {activeTab === 'onboarding'
                  ? 'Quick 3-step guide to reporting, claiming, and reuniting campus items.'
                  : `Release ${latestRelease.version} · ${latestRelease.date}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close guide dialog"
              className="p-2 min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Guide and release notes"
            onKeyDown={handleTabKeyDown}
            className="flex gap-4"
          >
            <button
              type="button"
              role="tab"
              id="guide-tab-onboarding"
              aria-controls={activeTab === 'onboarding' ? 'guide-panel-onboarding' : undefined}
              aria-selected={activeTab === 'onboarding'}
              tabIndex={activeTab === 'onboarding' ? 0 : -1}
              onClick={() => setActiveTab('onboarding')}
              className={`relative inline-flex items-center gap-1.5 py-2.5 min-h-[44px] text-sm font-medium cursor-pointer ${
                activeTab === 'onboarding'
                  ? 'text-[var(--color-accent-ink)] font-semibold after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-[#0F6E6E] dark:after:border-[#3BB5B5]'
                  : 'text-[#4A443C] dark:text-[#CEC7BB]'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>How to Use</span>
            </button>
            <button
              type="button"
              role="tab"
              id="guide-tab-whats-new"
              aria-controls={activeTab === 'whats_new' ? 'guide-panel-whats-new' : undefined}
              aria-selected={activeTab === 'whats_new'}
              tabIndex={activeTab === 'whats_new' ? 0 : -1}
              onClick={() => setActiveTab('whats_new')}
              className={`relative inline-flex items-center gap-1.5 py-2.5 min-h-[44px] text-sm font-medium cursor-pointer ${
                activeTab === 'whats_new'
                  ? 'text-[var(--color-accent-ink)] font-semibold after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-[#0F6E6E] dark:after:border-[#3BB5B5]'
                  : 'text-[#4A443C] dark:text-[#CEC7BB]'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>What&apos;s New</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {activeTab === 'onboarding' ? (
            <div
              role="tabpanel"
              id="guide-panel-onboarding"
              aria-labelledby="guide-tab-onboarding"
              className="space-y-3"
            >
              <div className="flex items-center gap-2" aria-label={`Step ${stepIdx + 1} of ${ONBOARDING_STEPS.length}`}>
                {ONBOARDING_STEPS.map((s, i) => (
                  <button
                    key={s.step}
                    type="button"
                    onClick={() => setStepIdx(i)}
                    aria-label={`Go to step ${s.step}: ${s.title}`}
                    aria-current={i === stepIdx ? 'step' : undefined}
                    className="flex-1 min-h-[44px] flex items-center cursor-pointer"
                  >
                    <span
                      className={`h-2 w-full rounded-full transition-[background-color,transform] duration-300 ${
                        i <= stepIdx ? 'bg-[#0F6E6E] dark:bg-[#3BB5B5]' : 'bg-[#D8D0C5] dark:bg-[#3E3931]'
                      }`}
                    />
                  </button>
                ))}
              </div>

              <div className="p-4 rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#141311] space-y-3">
                <OnboardingStepGraphic key={currentStep.step} step={currentStep.step} />
                <div className="flex items-start gap-2.5">
                  <span className="w-7 h-7 shrink-0 rounded-full bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] font-bold text-xs flex items-center justify-center border border-[#0F6E6E]/25 mt-0.5">
                    {currentStep.step}
                  </span>
                  <h3 className="font-serif font-bold text-base leading-snug">{currentStep.title}</h3>
                </div>
                <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
                  {currentStep.description}
                </p>
                <div className="p-3 rounded-[10px] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/35 text-[#7A5000] dark:text-[#F9CF7C] text-xs flex items-start gap-2">
                  <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{currentStep.tip}</span>
                </div>
              </div>

              <CampusInfoCard compact collapsible />

              <div className="space-y-2 pt-1">
                {isLastStep && onStartReport && (
                  <button
                    type="button"
                    onClick={() => {
                      dialogRef.current?.close();
                      onStartReport();
                    }}
                    className="sm:hidden w-full px-4 py-2 min-h-[44px] rounded-[10px] border border-[#0F6E6E]/40 bg-white dark:bg-[#28241F] text-[var(--color-accent-ink)] text-sm font-semibold cursor-pointer"
                  >
                    Report an Item
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={stepIdx === 0}
                    onClick={() => setStepIdx((prev) => Math.max(0, prev - 1))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-sm font-medium disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {isLastStep ? (
                      <>
                        {onStartReport && (
                          <button
                            type="button"
                            onClick={() => {
                              dialogRef.current?.close();
                              onStartReport();
                            }}
                            className="hidden sm:inline-flex items-center px-4 py-2 min-h-[44px] rounded-[10px] border border-[#0F6E6E]/40 text-[var(--color-accent-ink)] text-sm font-semibold cursor-pointer"
                          >
                            Report an Item
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => dialogRef.current?.close()}
                          className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Got it</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStepIdx((prev) => Math.min(ONBOARDING_STEPS.length - 1, prev + 1))}
                        className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
                      >
                        <span>Next</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div
              role="tabpanel"
              id="guide-panel-whats-new"
              aria-labelledby="guide-tab-whats-new"
              className="space-y-4"
            >
              {RELEASE_NOTES.map((release) => (
                <div key={release.version} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif font-bold text-base">{release.headline}</h3>
                    <span className="text-xs font-mono text-[#5C554C] dark:text-[#A8A095]">
                      v{release.version}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {release.items.map((feat) => (
                      <article
                        key={feat.title}
                        className="p-3.5 rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#141311] space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-semibold text-sm text-[#1F1B16] dark:text-[#F5F1EA]">
                            {feat.title}
                          </h4>
                          <span className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full border ${BADGE_STYLE[feat.badge]}`}>
                            {feat.badge}
                          </span>
                        </div>
                        <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
                          {feat.summary}
                        </p>
                        <p className="text-xs text-[var(--color-accent-ink)] font-medium">
                          How to use: {feat.howToUse}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              ))}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Got it</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
};
