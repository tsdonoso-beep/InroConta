import { describe, expect, it } from 'vitest';
import { identityProblem, ssoProvider } from '../../../src/shared/auth/sso.ts';

const ENV = { INROPRIN_CLIENT_ID: 'id', INROPRIN_CLIENT_SECRET: 'secret', SUPABASE_URL_V2: 'https://base.supabase.co/' };

describe('ssoProvider', () => {
    it('is off unless every variable is set', () => {
        expect(ssoProvider({})).toBeNull();
        for (const name of Object.keys(ENV)) expect(ssoProvider({ ...ENV, [name]: ' ' })).toBeNull();
    });

    it('points to the OAuth server of the v2 base, with PKCE', () => {
        const p = ssoProvider(ENV);
        expect(p?.issuer).toBe('https://base.supabase.co/auth/v1');
        expect(p?.token).toBe('https://base.supabase.co/auth/v1/oauth/token');
        expect(p?.checks).toContain('pkce');
    });
});

describe('identityProblem', () => {
    it('accepts the company account with a verified email', () => {
        expect(identityProblem('inroprin', { email_verified: true }, 'inroprin.com')).toBeNull();
    });

    it('rejects an email nobody verified, whoever says it', () => {
        expect(identityProblem('inroprin', {}, 'inroprin.com')).toBe('unverified');
        expect(identityProblem('google', { email_verified: false, hd: 'inroprin.com' }, 'inroprin.com')).toBe('unverified');
        expect(identityProblem('google', undefined, 'inroprin.com')).toBe('unverified');
    });

    it('asks Google for the Workspace of the company', () => {
        expect(identityProblem('google', { email_verified: true, hd: 'inroprin.com' }, 'inroprin.com')).toBeNull();
        expect(identityProblem('google', { email_verified: true, hd: 'other.com' }, 'inroprin.com')).toBe('denied');
        expect(identityProblem('google', { email_verified: true }, 'inroprin.com')).toBe('denied');
    });

    it('rejects a provider it does not know', () => {
        expect(identityProblem('github', { email_verified: true, hd: 'inroprin.com' }, 'inroprin.com')).toBe('denied');
    });
});
