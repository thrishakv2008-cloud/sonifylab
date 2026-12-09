import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('SonifyLab caught a rendering error:', error, info);
  }

  private handleReset = () => {
    try {
      if (typeof window !== 'undefined' && window.location.search.includes('g=')) {
        const cleanUrl = `${window.location.pathname}${window.location.hash}`;
        window.history.replaceState(null, '', cleanUrl);
      }
    } catch {
      // Ignore history errors
    }
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isDark =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark');

    return (
      <div
        role="alert"
        className={`flex min-h-screen items-center justify-center p-6 ${
          isDark ? 'bg-[#0B1120] text-slate-100' : 'bg-slate-50 text-slate-900'
        }`}
      >
        <div
          className={`w-full max-w-md rounded-2xl border p-6 shadow-sm ${
            isDark
              ? 'border-slate-800 bg-[#0F172A]'
              : 'border-slate-200 bg-white'
          }`}
        >
          <p
            className={`text-xs font-bold tracking-wide uppercase ${
              isDark ? 'text-sky-400' : 'text-sky-700'
            }`}
          >
            SonifyLab Recovery
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight">
            Something went wrong displaying this graph
          </h1>
          <p
            className={`mt-2 text-sm leading-relaxed ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            Click the button below to return to the default graph safely. Your saved graphs remain intact.
          </p>
          {this.state.errorMessage && (
            <p
              className={`mt-3 rounded-lg px-3 py-2 font-mono text-xs break-words ${
                isDark
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {this.state.errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReset}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-sky-700 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset Graph</span>
          </button>
        </div>
      </div>
    );
  }
}
