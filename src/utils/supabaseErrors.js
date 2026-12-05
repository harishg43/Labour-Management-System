export async function getFunctionError(error) {
  const response = error?.context;
  if (typeof response?.clone === 'function') {
    try {
      const body = await response.clone().json();
      if (typeof body?.error === 'string') return new Error(body.error);
    } catch {
      return error;
    }
  }
  return error;
}
