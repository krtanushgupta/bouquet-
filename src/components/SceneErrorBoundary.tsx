import { Component, ErrorInfo, ReactNode } from 'react';

interface SceneErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class SceneErrorBoundary extends Component<SceneErrorBoundaryProps, SceneErrorBoundaryState> {
  public state: SceneErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): SceneErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Unable to initialize 3D WebGL botanical viewport.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Botanical viewport error:', error, info.componentStack);
  }

  private handleRecover = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#07080a] text-[#ece8e1] p-6">
          <div className="max-w-md text-center space-y-3 border border-white/10 bg-[#111318] px-6 py-5 rounded-2xl shadow-2xl">
            <h2 className="font-display text-2xl font-normal text-[#f2ede4]">Studio Viewport Interrupted</h2>
            <p className="text-xs text-[#b5b0a6] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex items-center justify-center px-4 py-2 rounded-lg text-xs font-medium bg-[#e8dfd1] text-[#111318] hover:bg-white transition-colors cursor-pointer"
            >
              Restore 3D Scene
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
