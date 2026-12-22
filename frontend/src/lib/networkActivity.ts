type Listener = (activeCount: number) => void;

let activeRequests = 0;
const listeners = new Set<Listener>();

function notify() {
  for (const listener of listeners) {
    listener(activeRequests);
  }
}

export function trackRequestStart(): void {
  activeRequests += 1;
  notify();
}

export function trackRequestEnd(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  notify();
}

export function subscribeNetworkActivity(listener: Listener): () => void {
  listeners.add(listener);
  listener(activeRequests);
  return () => {
    listeners.delete(listener);
  };
}
