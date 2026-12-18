import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCodexLoginPage} from './openai_codex_login.mjs';

const AUTH_BASE = 'https://auth.openai.com';

test('switches from passwordless email-verification to /log-in/password when password login is offered', async () => {
  const followed = [];
  const client = {
    async follow(url, opts) {
      followed.push({url, referer: opts?.referer});
      return {finalUrl: url};
    },
  };
  const helpers = {
    async createSentinelHeaders() { return {'openai-sentinel-token': 'tok'}; },
    async authJsonStep() {
      return {
        data: {
          continue_url: `${AUTH_BASE}/email-verification?auth_page=abc`,
          page: {
            type: 'email_otp_verification',
            payload: {
              email_verification_mode: 'passwordless_login',
              login_methods: [{type: 'passwordless_otp'}, {type: 'password'}],
            },
          },
        },
      };
    },
    getContinueUrl(data) { return data.continue_url; },
  };
  const res = await resolveCodexLoginPage(
    client,
    {finalUrl: `${AUTH_BASE}/log-in`},
    {authBase: AUTH_BASE, email: 'user@example.com', deviceId: 'dev-1', hasPassword: true},
    helpers,
  );
  assert.equal(res.finalUrl, `${AUTH_BASE}/log-in/password`);
  assert.deepEqual(followed, [{url: `${AUTH_BASE}/log-in/password`, referer: `${AUTH_BASE}/log-in`}]);
});

test('stays on /email-verification when password method is not advertised or hasPassword is false', async () => {
  for (const [hasPassword, methods] of [
    [true, [{type: 'passwordless_otp'}]],
    [false, [{type: 'passwordless_otp'}, {type: 'password'}]],
  ]) {
    const followed = [];
    const client = {
      async follow(url) {
        followed.push(url);
        return {finalUrl: url};
      },
    };
    const helpers = {
      async createSentinelHeaders() { return {}; },
      async authJsonStep() {
        return {
          data: {
            continue_url: `${AUTH_BASE}/email-verification?auth_page=abc`,
            page: {type: 'email_otp_verification', payload: {login_methods: methods}},
          },
        };
      },
      getContinueUrl(data) { return data.continue_url; },
    };
    const res = await resolveCodexLoginPage(
      client,
      {finalUrl: `${AUTH_BASE}/log-in`},
      {authBase: AUTH_BASE, email: 'user@example.com', deviceId: 'dev-1', hasPassword},
      helpers,
    );
    assert.equal(new URL(res.finalUrl).pathname, '/email-verification');
    assert.equal(followed.length, 1);
    assert.equal(new URL(followed[0]).pathname, '/email-verification');
  }
});

test('falls back to /email-verification if /log-in/password redirects back to /email-verification', async () => {
  const followed = [];
  const client = {
    async follow(url) {
      followed.push(url);
      if (url.endsWith('/log-in/password')) {
        return {finalUrl: `${AUTH_BASE}/email-verification`};
      }
      return {finalUrl: url};
    },
  };
  const helpers = {
    async createSentinelHeaders() { return {}; },
    async authJsonStep() {
      return {
        data: {
          continue_url: `${AUTH_BASE}/email-verification?auth_page=abc`,
          page: {type: 'email_otp_verification', payload: {login_methods: [{type: 'password'}]}},
        },
      };
    },
    getContinueUrl(data) { return data.continue_url; },
  };
  const res = await resolveCodexLoginPage(
    client,
    {finalUrl: `${AUTH_BASE}/log-in`},
    {authBase: AUTH_BASE, email: 'user@example.com', deviceId: 'dev-1', hasPassword: true},
    helpers,
  );
  assert.equal(new URL(res.finalUrl).pathname, '/email-verification');
  assert.equal(followed.length, 2);
});

test('rejects untrusted redirect origin from /log-in/password switch', async () => {
  const client = {
    async follow() { return {finalUrl: 'https://evil.example/log-in/password'}; },
  };
  await assert.rejects(
    resolveCodexLoginPage(
      client,
      {finalUrl: `${AUTH_BASE}/email-verification`},
      {authBase: AUTH_BASE, email: 'user@example.com', deviceId: 'dev-1', hasPassword: true},
      {},
    ),
    /protocol_error/,
  );
});
