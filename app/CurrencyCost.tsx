import { currencyName, heldText, type Price, type Purse } from "../lib/currencies";

// "100 Tarnished Undermine Reals (has 37, needs 63 more)"
export default function CurrencyCost({ price, purse }: { price: Price[]; purse?: Purse | null }) {
  return (
    <>
      {price.map((p, i) => {
        const h = heldText(p, purse);
        return (
          <span key={p.name}>
            {i > 0 && " and "}
            {p.n.toLocaleString("en-US")} {currencyName(p.name, p.n)}
            {h && <span className={h.ok ? "text-emerald-300" : "text-amber-200"}> ({h.text})</span>}
          </span>
        );
      })}
    </>
  );
}
