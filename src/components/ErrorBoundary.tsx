/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Top-level React error boundary for runtime errors and failed lazy chunk loads.
 */

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { isChunkLoadError } from '../utils/lazyWithRetry.ts';

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

let globalHandlersInstalled = false;

export function reportError(context: string, error: unknown): void {
  if (import.meta.env?.DEV) {
    console.warn(`[NileFound] ${context}:`, error);
    return;
  }
  console.error(`[NileFound] ${context}:`, error);
  const dsn = import.meta.env?.VITE_SENTRY_DSN;
  if (dsn) {
    import('../lib/sentry.ts')
      .then((m) => m.sendToSentry(dsn, context, error))
      .catch((sentryErr) => {
        console.error('[NileFound] Sentry delivery failed:', sentryErr);
      });
  }
}

export function installGlobalErrorHandlers(): void {
  if (typeof window === 'undefined' || globalHandlersInstalled) return;
  globalHandlersInstalled = true;
  window.addEventListener('error', (event) => {
    reportError('Uncaught window error', event.error || event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (!event.defaultPrevented) {
      reportError('Unhandled promise rejection', event.reason);
    }
  });
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, isChunkError: false };

  private handleUnhandledRejection = (event: PromiseRejectionEvent): void => {
    const reason = event.reason;
    if (reason instanceof Error && reason.name === 'AbortError') return;
    reportError('Unhandled promise rejection', reason);
    event.preventDefault();
    this.setState({
      hasError: true,
      isChunkError: isChunkLoadError(reason),
    });
  };

  componentDidMount(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
    }
  }

  componentWillUnmount(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
    }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidCatch(error: Error) {
    reportError('Unhandled UI boundary error', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen bg-[#FAF6EF] dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[12px] p-6 space-y-4 shadow-sm">
          <div className="w-11 h-11 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border border-[#F87171]/40 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-serif text-lg font-bold">
              {this.state.isChunkError ? 'Could not load this screen' : 'Something went wrong'}
            </h1>
            <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
              {this.state.isChunkError
                ? 'A newer version or uncached screen could not be fetched. Check your connection and reload.'
                : 'NileFound hit an unexpected issue while rendering this screen. Reload to continue safely.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full min-h-[44px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold rounded-[10px] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload page</span>
          </button>
        </div>
      </div>
    );
  }
}

interface SectionErrorBoundaryProps {
  children?: React.ReactNode;
  resetKey?: string | number | boolean | null;
  sectionLabel?: string;
  onReset?: () => void;
  resetLabel?: string;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  prevResetKey?: string | number | boolean | null;
}

export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  state: SectionErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
    prevResetKey: this.props.resetKey,
  };

  static getDerivedStateFromProps(
    props: SectionErrorBoundaryProps,
    state: SectionErrorBoundaryState
  ): Partial<SectionErrorBoundaryState> | null {
    if (props.resetKey !== state.prevResetKey) {
      return {
        hasError: false,
        isChunkError: false,
        prevResetKey: props.resetKey,
      };
    }
    return null;
  }

  static getDerivedStateFromError(error: Error): Partial<SectionErrorBoundaryState> {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidCatch(error: Error) {
    reportError(`Section error (${this.props.sectionLabel || 'screen'})`, error);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, isChunkError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    const label = this.props.sectionLabel || 'this screen';
    return (
      <div
        role="alert"
        className="max-w-lg mx-auto my-6 bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[12px] p-6 space-y-4 shadow-xs"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border border-[#F87171]/40 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-serif text-base font-bold text-[#1F1B16] dark:text-[#F5F1EA]">
              {this.state.isChunkError ? `Could not load ${label}` : `Something went wrong loading ${label}`}
            </h2>
            <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
              Check your internet connection and reload, or switch back to another view.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-4 py-2 bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold rounded-[10px] inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload page</span>
          </button>
          <button
            type="button"
            onClick={this.handleRetry}
            className="min-h-[44px] px-4 py-2 bg-white dark:bg-[#28241F] hover:bg-[#FAF6EF] dark:hover:bg-[#332E27] text-[#1F1B16] dark:text-[#F5F1EA] text-sm font-medium rounded-[10px] border border-[#857C70] dark:border-[#787065] cursor-pointer"
          >
            {this.props.resetLabel || 'Try again'}
          </button>
        </div>
      </div>
    );
  }
}
