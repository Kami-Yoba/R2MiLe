import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "@/lib/app";
import { Field, inputCls } from "@/components/ui-kit";

const cache = {};
const load = (url) => (cache[url] ||= axios.get(`${API}${url}`).then((r) => r.data).catch((e) => { delete cache[url]; throw e; }));

export const useCountries = () => {
  const [list, setList] = useState([]);
  useEffect(() => { load("/geo/countries").then(setList).catch(() => setList([])); }, []);
  return list;
};

export function StateCitySelect({ country, state, city, onChange, prefix = "geo" }) {
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  useEffect(() => {
    setStates([]);
    if (country) { load(`/geo/${country}/states`).then(setStates).catch(() => setStates([])); }
  }, [country]);
  useEffect(() => {
    setCities([]);
    if (country && state) { load(`/geo/${country}/cities?state=${encodeURIComponent(state)}`).then(setCities).catch(() => setCities([])); }
  }, [country, state]);
  return (
    <>
      <Field label="State / province / region">
        <select required data-testid={`${prefix}-state`} className={inputCls} value={state} onChange={(e) => onChange({ state: e.target.value, city: "" })}>
          <option value="">Select…</option>
          {states.map((s) => <option key={s.code + s.name} value={s.name}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="City / town">
        {cities.length ? (
          <select required data-testid={`${prefix}-city`} className={inputCls} value={city} onChange={(e) => onChange({ state, city: e.target.value })}>
            <option value="">Select…</option>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        ) : <input required data-testid={`${prefix}-city`} className={inputCls} value={city} disabled={!state} onChange={(e) => onChange({ state, city: e.target.value })} />}
      </Field>
    </>
  );
}
