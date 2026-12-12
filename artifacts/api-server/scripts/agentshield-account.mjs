// Host configuration only. No tool parameter may select a destination or a credential.
export function accountClient(env, request = fetch) {
  const token = env.FOXY_ACCESS_TOKEN;
  if (token === undefined && env.FOXY_ACCOUNT_REQUIRED !== '1') return null;
  if (!/^fx_[a-f0-9]{64}$/.test(token || '')) throw new Error('Configure a valid FOXY_ACCESS_TOKEN in the MCP host secret store.');
  return async function account(operation, signal) {
    if (!['status', 'consume'].includes(operation)) throw new Error('Unknown account operation.');
    const timeout = AbortSignal.timeout(5000);
    let response;
    try {
      response = await request('https://vibeguard-api-zs2y.onrender.com/api/foxy/' + operation, {
        method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
        headers: { authorization: 'Bearer ' + token },
      });
    } catch {
      throw new Error('Foxy account unavailable. Check connectivity before retrying.');
    }
    if (response.status === 401) throw new Error('Foxy key expired or revoked. Reconnect the account.');
    if (response.status === 429) throw new Error('Foxy usage or rate limit reached. Check account status.');
    if (!response.ok) throw new Error('Account service unavailable. Scan admission denied.');
    const data = await response.json().catch(() => null);
    if (!['free', 'pro'].includes(data?.plan) || !Number.isSafeInteger(data.used) || data.used < 0
      || !Number.isSafeInteger(data.limit) || data.limit < 1) throw new Error('Invalid Foxy usage response.');
    return { plan: data.plan, used: data.used, limit: data.limit, remaining: Math.max(0, data.limit - data.used) };
  };
}
