export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export async function request(path, { method = 'GET', body, headers = {} } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const english = document.documentElement.lang === 'en';
    throw new ApiError(0, 'network', english
      ? 'Cannot reach the server. Check your connection and try again.'
      : 'تعذّر الاتصال بالخادم، تأكد من الإنترنت وحاول مرة أخرى');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = data.error ?? {};
    throw new ApiError(response.status, error.code, error.message ?? `HTTP ${response.status}`, error.fields);
  }
  return data;
}
