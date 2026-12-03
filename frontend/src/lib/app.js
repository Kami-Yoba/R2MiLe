import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useAuth } from "@clerk/react";
import { useT } from "@/lib/i18n";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export function useApi() {
  const { getToken } = useAuth();
  return useMemo(() => {
    const inst = axios.create({ baseURL: API });
    inst.interceptors.request.use(async (c) => {
      const tok = await getToken();
      if (tok) c.headers.Authorization = `Bearer ${tok}`;
      return c;
    });
    return inst;
  }, [getToken]);
}

export const errMsg = (e) => {
  const d = e?.response?.data?.detail;
  if (!d) return e?.message || "Something went wrong";
  return typeof d === "string" ? d : d.map?.((x) => x.msg).join(", ") || JSON.stringify(d);
};

export async function download(api, url, filename) {
  const res = await api.get(url, { responseType: "blob" });
  const href = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(href);
}

const AppCtx = createContext(null);

export function AppProvider({ children }) {
  const { isSignedIn, isLoaded } = useAuth();
  const api = useApi();
  const { setLang } = useT();
  const [config, setConfig] = useState(null);
  const [fx, setFx] = useState(null);
  const [me, setMe] = useState(null);
  const [country, setCountryState] = useState(() => localStorage.getItem("r2m_country") || "CM");
  const [currency, setCurrencyState] = useState(() => localStorage.getItem("r2m_currency") || "XAF");

  useEffect(() => {
    axios.get(`${API}/public/config`).then((r) => setConfig(r.data));
    axios.get(`${API}/fx`).then((r) => setFx(r.data)).catch(() => {});
  }, []);

  const setCountry = useCallback((c) => {
    localStorage.setItem("r2m_country", c);
    setCountryState(c);
  }, []);
  const setCurrency = useCallback((c) => {
    localStorage.setItem("r2m_currency", c);
    setCurrencyState(c);
  }, []);

  const reloadMe = useCallback(async () => {
    if (!isSignedIn) return setMe(null);
    try {
      const r = await api.get("/me");
      setMe(r.data);
      return r.data;
    } catch {
      setMe(null);
    }
  }, [api, isSignedIn]);

  useEffect(() => {
    if (isLoaded) reloadMe();
  }, [isLoaded, isSignedIn, reloadMe]);

  useEffect(() => {
    if (me?.onboarded && me.account_type === "buyer" && !localStorage.getItem("r2m_pref_set")) {
      setCountry(me.country);
      setCurrency(me.currency);
      if (me.language) setLang(me.language);
      localStorage.setItem("r2m_pref_set", "1");
    }
  }, [me, setCountry, setCurrency, setLang]);

  const convert = useCallback((amount, from, to = currency) => {
    if (amount == null || !fx) return null;
    const r = fx.rates;
    return (amount / r[from]) * r[to];
  }, [fx, currency]);

  const fmt = useCallback((amount, cur) => {
    if (amount == null) return "—";
    const zero = ["XAF", "XOF"].includes(cur);
    return `${Number(amount).toLocaleString(undefined, { minimumFractionDigits: zero ? 0 : 2, maximumFractionDigits: zero ? 0 : 2 })} ${cur}`;
  }, []);

  const local = useCallback((amount, from) => fmt(convert(amount, from), currency), [convert, fmt, currency]);

  return (
    <AppCtx.Provider value={{ config, fx, me, reloadMe, country, setCountry, currency, setCurrency, convert, fmt, local, api }}>
      {children}
    </AppCtx.Provider>
  );
}

export const useApp = () => useContext(AppCtx);
