import { expect, it, vi } from "vite-plus/test";

import { observeVisibleAnimation } from "./visibleAnimation";

const animationState = (element: HTMLElement) =>
  element.style.getPropertyValue("--visible-animation-state");

it("pauses while another app is in front and resumes when this one returns", async () => {
  using hasFocus = vi.spyOn(window.top!.document, "hasFocus").mockReturnValue(true);
  using stack = new DisposableStack();
  const element = document.createElement("span");
  element.textContent = "Working";
  document.body.append(element);
  stack.defer(() => element.remove());
  stack.defer(observeVisibleAnimation(element)!);
  await expect.poll(() => animationState(element)).toBe("running");

  hasFocus.mockReturnValue(false);
  window.dispatchEvent(new Event("blur"));
  expect(animationState(element)).toBe("paused");

  hasFocus.mockReturnValue(true);
  window.dispatchEvent(new Event("focus"));
  expect(animationState(element)).toBe("running");
});

it("starts paused when the work begins while another app is in front", async () => {
  using hasFocus = vi.spyOn(window.top!.document, "hasFocus").mockReturnValue(false);
  using stack = new DisposableStack();
  const element = document.createElement("span");
  element.textContent = "Working";
  document.body.append(element);
  stack.defer(() => element.remove());
  stack.defer(observeVisibleAnimation(element)!);
  await vi.waitFor(() => expect(hasFocus).toHaveBeenCalled());
  expect(animationState(element)).toBe("paused");

  hasFocus.mockReturnValue(true);
  window.dispatchEvent(new Event("focus"));
  expect(animationState(element)).toBe("running");
});
