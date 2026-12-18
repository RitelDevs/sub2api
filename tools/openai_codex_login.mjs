function supportsPasswordLogin(data) {
  const payload = data?.page?.payload;
  const methods = Array.isArray(payload?.login_methods) ? payload.login_methods : [];
  if (methods.some((item) => item && typeof item === 'object' && item.type === 'password')) {
    return true;
  }
  return false;
}

function assertAllowedAuthUrl(rawUrl, authBase, allowedPaths) {
  const parsed = new URL(rawUrl, authBase);
  if (parsed.origin !== authBase || parsed.username || parsed.password || parsed.hash ||
      !allowedPaths.includes(parsed.pathname)) {
    throw new Error('protocol_error');
  }
  return parsed;
}

async function trySwitchToPasswordPage(client, authBase, referer) {
  const switched = await client.follow(`${authBase}/log-in/password`, {referer});
  const final = assertAllowedAuthUrl(switched.finalUrl, authBase, ['/log-in/password', '/email-verification']);
  return final.pathname === '/log-in/password' ? switched : null;
}

export async function resolveCodexLoginPage(client, page, options, helpers) {
  const {authBase, email, deviceId, hasPassword = false} = options;
  const current = new URL(page.finalUrl);
  if (authBase !== 'https://auth.openai.com') throw new Error('protocol_error');
  if (![authBase, 'https://chatgpt.com'].includes(current.origin) || current.username || current.password || current.hash) {
    throw new Error('protocol_error');
  }
  if (current.pathname === '/email-verification') {
    if (hasPassword && current.origin === authBase) {
      const switched = await trySwitchToPasswordPage(client, authBase, page.finalUrl);
      if (switched) return switched;
    }
    return page;
  }
  if (!['/log-in', '/log-in-or-create-account'].includes(current.pathname)) return page;
  if (current.origin !== authBase || current.username || current.password) throw new Error('protocol_error');
  const headers = await helpers.createSentinelHeaders(client, {authBase, deviceId, flow: 'authorize_continue'});
  const {data} = await helpers.authJsonStep(client, authBase, 'POST', '/api/accounts/authorize/continue',
    {username: {kind: 'email', value: email}}, {referer: page.finalUrl, headers});
  const next = helpers.getContinueUrl(data);
  if (!next) throw new Error('protocol_error');
  const target = assertAllowedAuthUrl(next, authBase, ['/log-in/password', '/email-verification']);
  if (target.pathname === '/email-verification' && hasPassword && supportsPasswordLogin(data)) {
    // OpenAI defaults some password+2FA accounts to passwordless email OTP while
    // advertising {"type":"password"} in page.payload.login_methods. Switch to
    // /log-in/password instead of aborting on email_otp_required.
    const switched = await trySwitchToPasswordPage(client, authBase, page.finalUrl);
    if (switched) return switched;
  }
  const resolved = await client.follow(target.toString(), {referer: page.finalUrl});
  assertAllowedAuthUrl(resolved.finalUrl, authBase, ['/log-in/password', '/email-verification']);
  return resolved;
}
