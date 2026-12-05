import { describe, expect, it } from 'vitest';
import { getFunctionError } from '../supabaseErrors';

describe('Supabase Edge Function errors', () => {
  it('surfaces the response error message instead of the generic invocation error', async () => {
    const invocationError = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
      context: new Response(JSON.stringify({ error: 'Invalid mobile number or password.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    });

    await expect(getFunctionError(invocationError)).resolves.toMatchObject({
      message: 'Invalid mobile number or password.',
    });
  });

  it('preserves the original error when the response body is not JSON', async () => {
    const invocationError = Object.assign(new Error('Network failed'), {
      context: new Response('unavailable', { status: 503 }),
    });

    await expect(getFunctionError(invocationError)).resolves.toBe(invocationError);
  });
});
