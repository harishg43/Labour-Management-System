import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { fetchMyProfile } from '../services/api';
import { getFunctionError } from '../utils/supabaseErrors';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (userId) => {
    if (!userId || !supabase) {
      setProfile(null);
      setProfileError(null);
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    try {
      const p = await fetchMyProfile(userId);
      setProfile(p);
      setProfileError(null);
    } catch (error) {
      setProfile(null);
      setProfileError(error);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const currentSession = data?.session || null;
      setSession(currentSession);
      setUser(currentSession?.user || null);
      if (currentSession?.user) await loadProfile(currentSession.user.id);
      else setProfileLoading(false);
      if (mounted) setLoading(false);
    }).catch((error) => {
      if (!mounted) return;
      setProfileError(error);
      setLoading(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession);
        setUser(nextSession?.user || null);
        if (nextSession?.user) {
          setProfileLoading(true);
          window.setTimeout(() => {
            if (mounted) void loadProfile(nextSession.user.id);
          }, 0);
        } else {
          setProfile(null);
          setProfileError(null);
          setProfileLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = async (email, password) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    if (data.user) {
      const signedInProfile = await fetchMyProfile(data.user.id);
      if (!signedInProfile || !['owner', 'admin'].includes(signedInProfile.role)
        || signedInProfile.is_active === false) {
        await supabase.auth.signOut();
        throw new Error('Use the login type assigned to your account.');
      }
      setProfile(signedInProfile);
      setProfileError(null);
    }
    return data;
  };

  const signInWithMobile = async (mobile, password, role) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.functions.invoke('login-with-mobile', {
      body: { mobile: mobile.trim(), password, role },
    });
    if (error) throw await getFunctionError(error);
    if (!data?.session?.access_token || !data?.session?.refresh_token) {
      throw new Error('Invalid mobile number or password.');
    }
    const { data: sessionData, error: sessionError } = await supabase.auth.setSession(data.session);
    if (sessionError) throw sessionError;
    if (sessionData.user) await loadProfile(sessionData.user.id);
    return sessionData;
  };

  const registerOwner = async ({ fullName, estateName, email }) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.functions.invoke('register-owner', {
      body: { fullName, estateName, email },
    });
    if (error) throw await getFunctionError(error);
    return data;
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
    setProfileError(null);
    setProfileLoading(false);
  };

  const requestPasswordReset = async (email) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  };

  const updatePassword = async (password) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  };

  const refreshProfile = useCallback(async () => {
    if (user?.id) {
      await loadProfile(user.id);
    }
  }, [user?.id, loadProfile]);

  const canAdjustSalary = Boolean(
    profile && (
      profile.role === 'owner'
      || profile.role === 'admin'
      || profile.permissions?.attendance?.adjust_salary
      || profile.can_adjust_salary
    )
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        profileError,
        profileLoading,
        loading,
        isConfigured: isSupabaseConfigured,
        canAdjustSalary,
        signIn,
        signInWithMobile,
        registerOwner,
        signOut,
        requestPasswordReset,
        updatePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
