import { useEffect, useId, useRef, useState } from "react";
import {
  type CountryCode,
  getCountryCallingCode,
  parsePhoneNumber,
} from "libphonenumber-js";
import CountrySelect from "./CountrySelect";
import { FieldError } from "./ui/Field";
import { Input } from "./ui/Input";
import { theme } from "../theme";

const DEFAULT_COUNTRY: CountryCode = "NL";

function parseInitial(value: string): { country: CountryCode; national: string } {
  if (value) {
    try {
      const p = parsePhoneNumber(value);
      if (p?.country) return { country: p.country, national: p.nationalNumber };
    } catch {
      // fall through to defaults
    }
  }
  // Unparseable / national-only: keep the raw digits, default the region.
  return { country: DEFAULT_COUNTRY, national: value.startsWith("+") ? "" : value };
}

/**
 * Worldwide phone entry: a country picker + national-number input that emits a
 * normalized E.164 string (e.g. "+31203080090") to `onChange`. When the number
 * isn't yet valid it emits the best-effort "+<cc><digits>" so nothing is lost;
 * the backend normalizer is the final, lenient authority.
 */
export default function PhoneInput({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
}) {
  const init = parseInitial(value);
  const errorId = useId();
  const [country, setCountry] = useState<CountryCode>(init.country);
  const [national, setNational] = useState(init.national);
  const [invalid, setInvalid] = useState(false);

  // The last value this component pushed to the parent. Echoes of it must not
  // re-parse the field (that would drop the warning and the user's raw input).
  const lastEmittedRef = useRef(value);

  // Sync when the value changes externally (e.g. enrichment fills the field).
  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    const next = parseInitial(value);
    setCountry(next.country);
    setNational(next.national);
    setInvalid(false);
  }, [value]);

  function emit(nextCountry: CountryCode, rawNational: string) {
    const digits = rawNational.replace(/[^\d]/g, "");
    if (!digits) {
      setInvalid(false);
      if (lastEmittedRef.current !== "") {
        lastEmittedRef.current = "";
        onChange("");
      }
      return;
    }
    const full = `+${getCountryCallingCode(nextCountry)}${digits}`;
    try {
      const p = parsePhoneNumber(full);
      if (p && p.isValid()) {
        setInvalid(false);
        lastEmittedRef.current = p.number;
        onChange(p.number);
        return;
      }
    } catch {
      // not valid yet
    }
    setInvalid(true);
    lastEmittedRef.current = full;
    onChange(full);
  }

  return (
    <div>
      <div style={{ display: "flex", gap: theme.space.md }}>
        <CountrySelect
          value={country}
          onChange={(c) => {
            setCountry(c);
            emit(c, national);
          }}
        />
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          placeholder="20 308 0090"
          value={national}
          onChange={(e) => {
            setNational(e.target.value);
            emit(country, e.target.value);
          }}
          invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          style={{ flex: 1 }}
        />
      </div>
      {invalid && (
        <FieldError id={errorId} role="status" style={{ marginTop: theme.space.xs }}>
          Not a valid number yet — it’ll be saved as entered.
        </FieldError>
      )}
    </div>
  );
}
