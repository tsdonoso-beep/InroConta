// Single sign-on with the company account (apps.inroprin.com), the one Planer uses too: the OAuth 2.1
// server of Supabase Auth, on the same v2 base. Who already signed in at apps.inroprin.com enters
// without typing anything: its /oauth/consent page approves and comes back here.
//
// It is on only with INROPRIN_CLIENT_ID and INROPRIN_CLIENT_SECRET (a client registered in Supabase →
// Authentication → OAuth Apps, with <url>/api/auth/callback/inroprin as redirect URI). Without them
// the app signs in with its own Google client, as before. It only says who the person is: who may
// enter is still usuario_inroconta (access.ts).
import type { OAuthConfig } from 'next-auth/providers/oauth';

export const SSO_ID = 'inroprin';

/** What /oauth/userinfo answers with the scope «email profile». */
export interface SsoProfile {
    sub: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
}

type Env = Readonly<Record<string, string | undefined>>;

/** The provider for next-auth, or null when its variables are not set. */
export function ssoProvider(env: Env): OAuthConfig<SsoProfile> | null {
    const clientId = env.INROPRIN_CLIENT_ID?.trim();
    const clientSecret = env.INROPRIN_CLIENT_SECRET?.trim();
    const base = env.SUPABASE_URL_V2?.trim().replace(/\/+$/, '');
    if (!clientId || !clientSecret || !base) return null;
    const auth = `${base}/auth/v1`;
    return {
        id: SSO_ID,
        name: 'INROPRIN',
        type: 'oauth',
        clientId,
        clientSecret,
        issuer: auth,
        authorization: { url: `${auth}/oauth/authorize`, params: { scope: 'email profile' } },
        token: `${auth}/oauth/token`,
        userinfo: `${auth}/oauth/userinfo`,
        client: { token_endpoint_auth_method: 'client_secret_basic' },
        // Supabase requires PKCE.
        checks: ['pkce', 'state'],
        profile: (p) => ({ id: p.sub, name: p.name ?? null, email: p.email ?? null, image: p.picture ?? null }),
    };
}

interface SignInProfile {
    email_verified?: boolean;
    hd?: string;
}

/**
 * Why this sign-in cannot go on, or null if the identity is good. Google must also name the Workspace
 * (hd). The company account has no hd, and needs none: its email is checked by allowedUser (domain
 * and active row), and Supabase only lets Google in.
 */
export function identityProblem(provider: string | undefined, profile: SignInProfile | undefined, domain: string): 'unverified' | 'denied' | null {
    if (profile?.email_verified !== true) return 'unverified';
    if (provider === SSO_ID) return null;
    return provider === 'google' && profile.hd === domain ? null : 'denied';
}
