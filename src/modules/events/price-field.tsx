import { messages } from "@/lib/messages/en";

const labels = messages.eventPricing;
export type Pricing = { mode: "free" | "paid" | "unknown"; amount: string };

export function pricingFromLkr(price: number | null): Pricing {
  if (price === null) return { mode: "unknown", amount: "" };
  return price === 0 ? { mode: "free", amount: "" } : { mode: "paid", amount: String(price) };
}

export function priceInLkr({ mode, amount }: Pricing) {
  if (mode === "unknown") return null;
  if (mode === "free") return 0;
  const price = Number(amount);
  return Number.isSafeInteger(price) && price > 0 ? price : undefined;
}

export function PriceField({ value, onChange }: { value: Pricing; onChange: (value: Pricing) => void }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1.5 text-sm font-semibold text-fg">{labels.label}</legend>
      <div className="flex flex-wrap gap-2">
        {(["free", "paid", "unknown"] as const).map(mode => (
          <label key={mode} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm has-checked:border-gold-400 has-checked:bg-gold-400/10">
            <input type="radio" name="pricing" checked={value.mode === mode} value={mode}
              className="accent-gold-400" onChange={() => onChange({ ...value, mode })} />
            {labels[mode]}
          </label>
        ))}
      </div>
      {value.mode === "paid" && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-fg">
          {labels.amount}
          <input id="price_lkr" type="number" inputMode="numeric" min={1} step={1} required
            className="input" value={value.amount} onChange={e => onChange({ ...value, amount: e.target.value })} />
        </label>
      )}
    </fieldset>
  );
}
