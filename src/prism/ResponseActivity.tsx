import { useEffect, useState } from "react";
import { translate, type Locale } from "../i18n";

// Keep the live region stable during streaming. Never announce token counts.
export function ResponseActivity({ locale, length }: { locale: Locale; length: number }) {
  const [receiving, setReceiving] = useState(false);
  useEffect(() => {
    if (!length) { setReceiving(false); return; }
    setReceiving(true);
    const timer = window.setTimeout(() => setReceiving(false), 850);
    return () => window.clearTimeout(timer);
  }, [length]);

  return <div className="response-activity" role="status" aria-live="polite" data-receiving={receiving}>
    <span aria-hidden="true" className="rhythm-wave" />
    <span aria-hidden="true" className="rhythm-bars"><i /><i /><i /><i /><i /></span>
    {translate(locale, length ? "writing" : "generating")}
  </div>;
}
