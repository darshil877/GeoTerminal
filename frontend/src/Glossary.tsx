import { useRef } from "react";

const TERMS: [string, [string, string][]][] = [
  ["Basics", [
    ["What is this site?", "It shows who a country buys key goods from, and which sea passages that supply may depend on."],
    ["Importer", "The country doing the buying."],
    ["Exporter / Partner", "The country it buys from."],
    ["Commodity (HS code)", "A type of product. HS codes are the international numbering system for goods."],
    ["Trade year", "The calendar year of the purchases. It is not live data."],
    ["World imports", "Total value bought from all sources, in US dollars."],
  ]],
  ["Products", [
    ["270900 / 271019", "Crude oil / a group of refined petroleum products."],
    ["271111", "Liquefied natural gas (LNG): gas cooled to liquid for shipping."],
    ["854231 / 854232", "Processor chips / memory chips."],
    ["284690 / 260300", "Rare-earth compounds / copper ores."],
    ["100199", "Wheat (excluding durum and seed wheat)."],
  ]],
  ["Metrics", [
    ["HHI", "Supplier concentration from 0 to 10,000. Higher means fewer suppliers dominate. 10,000 means one supplier."],
    ["GDP", "The value of everything a country's economy produces in a year."],
    ["Import / GDP", "The import value compared with the size of the economy, in the same year."],
    ["Composite risk", "Experimental score from 0 to 100: 50% HHI, 25% Import/GDP (capped at 5%), 25% route exposure. Not an official rating."],
    ["Named coverage", "The share of imports where the supplier country is identified."],
    ["Undisclosed / confidential", "Imports reported without naming the supplier. HHI is hidden when named coverage is below 95%."],
  ]],
  ["Routes", [
    ["Chokepoint", "A narrow or heavily used sea passage, such as the Suez Canal."],
    ["Mapped corridor", "A likely route assumed by this site, not a tracked voyage."],
    ["Alternative routes", "More than one route is plausible."],
    ["Unknown route", "No route is assigned. It does not mean there is no risk."],
  ]],
  ["Shipping traffic", [
    ["IMF PortWatch", "A public source that estimates ship traffic from vessel tracking signals."],
    ["7d", "Average ship transits per day over the latest 7 days of data."],
    ["Base", "Average transits per day in the comparison period (January to November 2023)."],
    ["Severe / Elevated / Normal", "Severe: down 35% or more. Elevated: down 10% to 35%. Normal: otherwise."],
  ]],
  ["Sources", [
    ["UN Comtrade", "United Nations database of international trade."],
    ["World Bank", "Source of the GDP figures."],
  ]],
];

export default function Glossary() {
  const ref = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className="rounded-lg border border-cyan-800 px-3 py-1.5 text-sm text-cyan-300 hover:bg-cyan-950"
      >
        Terms Explained
      </button>

      <dialog
        ref={ref}
        aria-label="Terms explained"
        className="m-auto max-h-[85vh] w-[min(640px,92vw)] overflow-y-auto rounded-xl border border-slate-700 bg-[#0b1020] p-5 text-slate-200 backdrop:bg-black/70"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Terms Explained</h2>
          <button type="button" onClick={() => ref.current?.close()} className="text-cyan-300">
            Close
          </button>
        </div>

        {TERMS.map(([section, items]) => (
          <section key={section} className="mt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-400">{section}</h3>
            <dl>
              {items.map(([term, meaning]) => (
                <div key={term} className="mt-2">
                  <dt className="font-medium">{term}</dt>
                  <dd className="text-sm text-slate-400">{meaning}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </dialog>
    </>
  );
}