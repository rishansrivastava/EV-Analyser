import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { ProfileRow } from '../types/database';
import { supabase, isSupabaseConfigured, getAuthRedirectUrl } from '../lib/supabase';

const OAUTH_RETURN_HASH_KEY = 'emotion_oauth_return_hash';
export const PENDING_LOGIN_NOTIFICATION_KEY = 'emotion_pending_login_notif';
const VALID_VIEW_HASHES = ['dashboard', 'inputs', 'simulation', 'analysis', 'reports'];

interface AuthContextValue {
  isConfigured: boolean;
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<{ error: string | null; needsEmailVerification: boolean }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  updateProfile: (updates: {
    full_name?: string | null;
    organization?: string | null;
  }) => Promise<{ error: string | null }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function buildFallbackProfile(user: User): ProfileRow {
  const now = new Date().toISOString();
  const rawName = user.user_metadata?.full_name || user.user_metadata?.name;
  const metaName =
    typeof rawName === 'string' && rawName.trim()
      ? rawName.trim()
      : null;

  return {
    id: user.id,
    email: user.email || '',
    full_name: metaName,
    organization: null,
    role: 'engineer',
    created_at: user.created_at || now,
    updated_at: now,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadProfile = useCallback(async (activeUser: User | null) => {
    if (!supabase || !activeUser) {
      setProfile(null);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', activeUser.id)
        .maybeSingle();

      if (error) {
        // Fallback safely if SQL migration has not yet been applied
        setProfile(buildFallbackProfile(activeUser));
        return;
      }

      if (data) {
        setProfile(data);
        return;
      }

      // Fallback in memory if trigger has not created row yet; client cannot INSERT profiles directly
      setProfile(buildFallbackProfile(activeUser));
    } catch {
      setProfile(buildFallbackProfile(activeUser));
    }
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    const cleanAuthParamsFromUrl = () => {
      const url = new URL(window.location.href);
      let modified = false;

      if (url.searchParams.has('code') || url.searchParams.has('error') || url.searchParams.has('error_description')) {
        const errorDesc = url.searchParams.get('error_description') || url.searchParams.get('error');
        if (errorDesc && isMounted) {
          setAuthError(errorDesc);
        }
        url.searchParams.delete('code');
        url.searchParams.delete('error');
        url.searchParams.delete('error_code');
        url.searchParams.delete('error_description');
        modified = true;
      }

      // Preserve application view hashes (#dashboard, #simulation, etc.) while cleaning auth callback fragments
      if (url.hash && (url.hash.includes('access_token=') || url.hash.includes('error_description='))) {
        const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
        const hashError = hashParams.get('error_description') || hashParams.get('error');
        if (hashError && isMounted) {
          setAuthError(hashError);
        }
        url.hash = '';
        modified = true;
      }

      // Restore pre-OAuth view hash if returning from provider redirect
      try {
        const savedHash = sessionStorage.getItem(OAUTH_RETURN_HASH_KEY);
        if (savedHash && VALID_VIEW_HASHES.includes(savedHash) && !url.hash) {
          url.hash = `#${savedHash}`;
          modified = true;
        }
        if (savedHash) {
          sessionStorage.removeItem(OAUTH_RETURN_HASH_KEY);
        }
      } catch {
        // Ignore storage access errors
      }

      if (modified) {
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
      }
    };

    const initializeAuth = async () => {
      try {
        const {
          data: { session: initialSession },
          error,
        } = await client.auth.getSession();

        if (!isMounted) return;

        if (error) {
          setAuthError(error.message);
        }

        setSession(initialSession);
        setUser(initialSession?.user ?? null);

        if (initialSession?.user) {
          await loadProfile(initialSession.user);
        } else {
          setProfile(null);
        }

        cleanAuthParamsFromUrl();
      } catch (err) {
        if (isMounted) {
          setAuthError(err instanceof Error ? err.message : 'Failed to initialize session.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void initializeAuth();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;

      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (event === 'SIGNED_OUT' || !nextSession?.user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void loadProfile(nextSession.user);
        cleanAuthParamsFromUrl();
      }
      setLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: 'Supabase environment variables are not configured.' };
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      setAuthError(error.message);
      return { error: error.message };
    }
    if (data.user) {
      try {
        sessionStorage.setItem(PENDING_LOGIN_NOTIFICATION_KEY, 'Email & Password');
      } catch {
        // Ignore storage access errors
      }
      await loadProfile(data.user);
    }
    return { error: null };
  }, [loadProfile]);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    if (!supabase) {
      return {
        error: 'Supabase environment variables are not configured.',
        needsEmailVerification: false,
      };
    }
    setAuthError(null);
    const trimmedName = fullName.trim();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: trimmedName,
        },
        emailRedirectTo: getAuthRedirectUrl(),
      },
    });

    if (error) {
      setAuthError(error.message);
      return { error: error.message, needsEmailVerification: false };
    }

    const needsEmailVerification = Boolean(data.user && !data.session);
    if (data.session?.user) {
      try {
        sessionStorage.setItem(PENDING_LOGIN_NOTIFICATION_KEY, 'Account Registration');
      } catch {
        // Ignore storage access errors
      }
      await loadProfile(data.session.user);
    }
    return { error: null, needsEmailVerification };
  }, [loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) {
      return { error: 'Supabase environment variables are not configured.' };
    }
    setAuthError(null);

    const currentHash = window.location.hash.replace(/^#\/?/, '');
    if (VALID_VIEW_HASHES.includes(currentHash)) {
      try {
        sessionStorage.setItem(OAUTH_RETURN_HASH_KEY, currentHash);
      } catch {
        // Ignore storage access errors
      }
    }
    try {
      sessionStorage.setItem(PENDING_LOGIN_NOTIFICATION_KEY, 'Google OAuth');
    } catch {
      // Ignore storage access errors
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getAuthRedirectUrl(),
      },
    });

    if (error) {
      try {
        sessionStorage.removeItem(OAUTH_RETURN_HASH_KEY);
        sessionStorage.removeItem(PENDING_LOGIN_NOTIFICATION_KEY);
      } catch {
        // Ignore storage access errors
      }
      setAuthError(error.message);
      return { error: error.message };
    }

    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setProfile(null);
    setUser(null);
    setSession(null);
    try {
      sessionStorage.removeItem(PENDING_LOGIN_NOTIFICATION_KEY);
    } catch {
      // Ignore storage access errors
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
  }, []);

  const updateProfile = useCallback(
    async (updates: { full_name?: string | null; organization?: string | null }) => {
      if (!supabase || !user) {
        return { error: 'You must be signed in to update your profile.' };
      }

      const { data, error } = await supabase
        .from('profiles')
        .update({
          ...(updates.full_name !== undefined ? { full_name: updates.full_name } : {}),
          ...(updates.organization !== undefined ? { organization: updates.organization } : {}),
        })
        .eq('id', user.id)
        .select('*')
        .single();

      if (error) {
        return { error: error.message };
      }

      if (data) {
        setProfile(data);
      }
      return { error: null };
    },
    [user]
  );

  const refreshProfile = useCallback(async () => {
    await loadProfile(user);
  }, [loadProfile, user]);

  return (
    <AuthContext.Provider
      value={{
        isConfigured: isSupabaseConfigured,
        session,
        user,
        profile,
        loading,
        authError,
        clearAuthError: () => setAuthError(null),
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
        updateProfile,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
