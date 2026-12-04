// A native HTTP bridge may not cancel its underlying request. The UI still
// needs a bounded promise and must discard any response after cancellation.
export async function boundedFetch(url: string, init: RequestInit, milliseconds: number): Promise<Response> {
  const timeoutController = new AbortController();
  const deadline = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(milliseconds) : timeoutController.signal;
  const legacyTimer = typeof AbortSignal.timeout === 'function' ? undefined : window.setTimeout(() => timeoutController.abort(new DOMException('Request timed out', 'TimeoutError')), milliseconds);
  const controller = new AbortController();
  const forwardTimeout = () => controller.abort(deadline.reason || new DOMException('Request timed out', 'TimeoutError'));
  const forwardCancel = () => controller.abort(init.signal?.reason || new DOMException('Request cancelled', 'AbortError'));
  deadline.addEventListener('abort', forwardTimeout, { once: true });
  init.signal?.addEventListener('abort', forwardCancel, { once: true });
  if (init.signal?.aborted) forwardCancel();
  let abort: () => void = () => undefined;
  try {
    return await new Promise<Response>((resolve, reject) => {
      abort = () => reject(controller.signal.reason || new DOMException('Request cancelled', 'AbortError'));
      controller.signal.addEventListener('abort', abort, { once: true });
      if (controller.signal.aborted) { abort(); return; }
      fetch(url, { ...init, signal: controller.signal }).then(resolve, reject);
    });
  } finally {
    if (legacyTimer !== undefined) clearTimeout(legacyTimer);
    deadline.removeEventListener('abort', forwardTimeout);
    init.signal?.removeEventListener('abort', forwardCancel);
    controller.signal.removeEventListener('abort', abort);
  }
}
