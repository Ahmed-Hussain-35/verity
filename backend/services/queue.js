// Bounded in-process concurrency queue to prevent memory/CPU stampedes during resume parsing & LLM calls.
export function createTaskQueue({ concurrency = 4, maxQueued = 60 } = {}) {
  let active = 0;
  const waiting = [];

  const pump = () => {
    while (active < concurrency && waiting.length > 0) {
      const next = waiting.shift();
      active += 1;
      Promise.resolve()
        .then(next.fn)
        .then(next.resolve, next.reject)
        .finally(() => {
          active -= 1;
          pump();
        });
    }
  };

  return function enqueue(fn) {
    if (waiting.length >= maxQueued) {
      const err = new Error("Server is busy processing uploads right now. Please try again in a few seconds.");
      err.status = 503;
      return Promise.reject(err);
    }
    return new Promise((resolve, reject) => {
      waiting.push({ fn, resolve, reject });
      pump();
    });
  };
}
