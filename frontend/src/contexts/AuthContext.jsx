import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

const AuthContext = createContext();

const TOKEN_KEY = 'dfir_auth_token';
const USER_KEY = 'dfir_auth_user';

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};

const getApiBase = () =>
  (typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL) || '';

/**
 * SHA-256 hash the password before sending over the wire.
 * Uses Web Crypto API when available (HTTPS / localhost).
 * Falls back to a pure-JS implementation on plain HTTP so the login
 * page works on any deployment without HTTPS.
 */
/* ---- pure-JS SHA-256 fallback (no dependencies) ---- */
const _sha256Fallback = (message) => {
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  const r = (n, x) => (x >>> n) | (x << (32 - n));
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,
      h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const buf = new Uint8Array(((bytes.length + 9 + 63) & ~63));
  buf.set(bytes); buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(buf.length - 4, bitLen, false);
  for (let off = 0; off < buf.length; off += 64) {
    const w = new Int32Array(64);
    for (let i = 0; i < 16; i++) w[i] = dv.getInt32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = r(7,w[i-15]) ^ r(18,w[i-15]) ^ (w[i-15] >>> 3);
      const s1 = r(17,w[i-2]) ^ r(19,w[i-2]) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
    }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for (let i = 0; i < 64; i++) {
      const S1 = r(6,e) ^ r(11,e) ^ r(25,e);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = r(2,a) ^ r(13,a) ^ r(22,a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
    }
    h0=(h0+a)|0; h1=(h1+b)|0; h2=(h2+c)|0; h3=(h3+d)|0;
    h4=(h4+e)|0; h5=(h5+f)|0; h6=(h6+g)|0; h7=(h7+h)|0;
  }
  return [h0,h1,h2,h3,h4,h5,h6,h7].map(v=>(v>>>0).toString(16).padStart(8,'0')).join('');
};

const prehashPassword = async (plainPassword) => {
  let hex;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    // Secure context (HTTPS or localhost) — use native Web Crypto
    const data = new TextEncoder().encode(plainPassword);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    hex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } else {
    // Plain HTTP on non-localhost — use JS fallback
    hex = _sha256Fallback(plainPassword);
  }
  return `sha256:${hex}`;
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const isAuthenticated = !!token && !!user;

  const persist = useCallback((tok, usr) => {
    if (tok) {
      localStorage.setItem(TOKEN_KEY, tok);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
    if (usr) {
      localStorage.setItem(USER_KEY, JSON.stringify(usr));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  }, []);

  const login = useCallback(async (username, password) => {
    setLoading(true);
    setError(null);
    try {
      const hashedPassword = await prehashPassword(password);
      const res = await fetch(`${getApiBase()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: hashedPassword }),
      });
      if (!res.ok) {
        let msg = 'Login failed';
        try {
          const body = await res.json();
          msg = body.detail || msg;
        } catch { /* ignore */ }
        throw new Error(msg);
      }
      const data = await res.json();
      setToken(data.access_token);
      setUser(data.user);
      persist(data.access_token, data.user);
      return data.user;
    } catch (e) {
      setError(e.message);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [persist]);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    persist(null, null);
  }, [persist]);

  // Verify token on mount: if we have a token but /me fails (expired/invalid), drop it
  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      if (!token) return;
      try {
        const res = await fetch(`${getApiBase()}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error('invalid');
        const me = await res.json();
        if (!cancelled) {
          setUser(me);
          persist(token, me);
        }
      } catch {
        if (!cancelled) {
          setToken(null);
          setUser(null);
          persist(null, null);
        }
      }
    };
    verify();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = {
    user,
    token,
    isAuthenticated,
    loading,
    error,
    login,
    logout,
    setUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthContext;
