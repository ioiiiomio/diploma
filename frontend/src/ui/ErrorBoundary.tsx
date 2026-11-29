import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  fallback: (reset: () => void) => ReactNode
}

/** Catches render errors below it so one broken screen doesn't blank the whole app. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI error boundary caught', error, info.componentStack)
  }
  reset = () => this.setState({ failed: false })
  render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children
  }
}
