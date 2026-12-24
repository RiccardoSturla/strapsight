import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(cleanup);

// jsdom has no layout: every element is 1200 pixels wide, unless a test changes it
class FakeResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", FakeResizeObserver);
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 1200 });
window.scrollTo = () => {};
// Events made by a test have no active pointer to capture
HTMLElement.prototype.setPointerCapture = () => {};
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};
