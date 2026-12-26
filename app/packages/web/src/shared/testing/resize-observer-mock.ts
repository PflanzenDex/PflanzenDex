// Test helper (jsdom has no ResizeObserver): an observer that never reports. A Radix switch inside a `<form>` measures its
// hidden input with one (`react-use-size`), so a test that renders such a form installs this first. Call it once at the top
// of the test file: each file runs in a worker of its own, so nothing leaks into other files.
class SilentResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

export function installResizeObserver(): void {
  globalThis.ResizeObserver ??= SilentResizeObserver;
}
