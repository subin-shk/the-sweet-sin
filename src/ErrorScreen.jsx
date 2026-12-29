import { Component } from 'react';

/** Shown instead of a blank page when something breaks. Styled here, because the stylesheet may be what failed to load. */
export default class ErrorScreen extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" style={{ minHeight: '80vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 16, padding: 24, textAlign: 'center', fontFamily: 'system-ui, sans-serif', color: '#3B2620' }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>This page didn't load properly</h1>
        <p style={{ margin: 0, fontSize: 17 }}>Nothing you saved is lost. Reloading usually fixes it.</p>
        <button type="button" onClick={() => location.reload()}
          style={{ font: 'inherit', fontWeight: 600, minHeight: 46, padding: '0 26px', border: 0, borderRadius: 99, background: '#6B1F2E', color: '#fff', cursor: 'pointer' }}>Reload</button>
      </main>
    );
  }
}
