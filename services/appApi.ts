export class AppApiError extends Error {
  status:number;
  constructor(message:string,status:number){super(message);this.name='AppApiError';this.status=status;}
}

/** Wait without keeping a cancelled library request alive. */
function waitForReadRetry(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => {clearTimeout(timer); reject(signal.reason);};
    const timer = setTimeout(() => {signal.removeEventListener('abort', abort); resolve();}, 500);
    signal.addEventListener('abort', abort, {once: true});
  });
}

/** Same-origin metadata only. Never send file bytes or Google credentials here. */
export async function appApi<T>(path: '/api/session' | '/api/media', body?: object,
  options: {signal?: AbortSignal; method?: 'GET' | 'POST' | 'DELETE'; fetcher?: typeof fetch; cursor?: string; pageVersion?: string} = {}): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason);
  options.signal?.throwIfAborted();
  options.signal?.addEventListener('abort', abort, {once: true});
  const timer = setTimeout(() => controller.abort(new Error('O servidor demorou para responder. Tente novamente.')), 20000);
  const method = options.method || (body ? 'POST' : 'GET');
  // Only library reads are safe to repeat. A lost acknowledgement must never duplicate a mutation.
  const canRetry = path === '/api/media' && method === 'GET' && !body;
  try {
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await (options.fetcher || fetch)(options.cursor ? `${path}?cursor=${encodeURIComponent(options.cursor)}` : path, {
          method, credentials: 'same-origin', cache: 'no-store',
          redirect: 'error', signal: controller.signal,
          headers: {'Content-Type': 'application/json', 'X-Univer-Request': '1',
            ...(canRetry && options.pageVersion ? {'X-Univer-Page': options.pageVersion} : {})},
          ...(body ? {body: JSON.stringify(body)} : {}),
        });
      } catch (error) {
        controller.signal.throwIfAborted();
        if (!canRetry || attempt > 0 || !(error instanceof TypeError)) throw error;
        await waitForReadRetry(controller.signal);
        continue;
      }
      controller.signal.throwIfAborted();
      if (canRetry && attempt === 0 && [502, 503, 504].includes(response.status)) {
        // Gateway failures may return HTML rather than JSON. Release the body before retrying.
        await response.body?.cancel();
        await waitForReadRetry(controller.signal);
        continue;
      }
      // A session can end even when the response body is empty or not JSON.
      if (response.status === 401) {
        const publication = path === '/api/media' && body && 'action' in body && body.action === 'publishUpload';
        const gateway = response.headers.get('X-Univer-Access') !== 'denied' &&
          /^text\/html/i.test(response.headers.get('content-type') || '');
        const message = gateway
          ? 'O acesso ao site foi interrompido. Reabra o link de acesso desta versão.'
          : 'Sua sessão terminou. Entre novamente.';
        const recovery = publication ? ' Confira os envios pendentes antes de reenviar o arquivo.' : '';
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('univer-session-expired', {detail: {message: message + recovery, gateway}}));
        }
        if (publication || gateway || !/^application\/json/i.test(response.headers.get('content-type') || '')) throw new AppApiError(message + recovery, 401);
      }
      const value = await response.json();
      controller.signal.throwIfAborted();
      if (!response.ok || !value || typeof value !== 'object' || value.status === 'error') {
        throw new AppApiError(typeof value?.error === 'string' ? value.error : 'Não foi possível concluir. Tente novamente.',response.status);
      }
      return value as T;
    }
  } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', abort); }
}
