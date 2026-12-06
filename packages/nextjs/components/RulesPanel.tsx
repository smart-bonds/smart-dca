import { ShieldCheckIcon } from "@heroicons/react/24/outline";
import { RULES } from "~~/utils/agent/limits";

// Reads the rules straight from utils/agent/limits.ts: the same code that enforces them.
export const RulesPanel = () => (
  <div className="flex flex-col gap-4">
    <div className="flex items-center justify-center gap-2">
      <ShieldCheckIcon className="h-5 w-5 text-success" />
      <p className="font-semibold text-sm text-base-content/60 uppercase tracking-wider m-0">Safety rules</p>
    </div>
    <p className="text-sm text-base-content/70 text-center m-0">
      The AI only picks a size. These rules, enforced in code, decide the real amount, checked in this order on every
      run:
    </p>
    <ol className="list-decimal list-inside text-sm m-0 p-0 flex flex-col gap-1">
      {RULES.map(rule => (
        <li key={rule.id}>
          <span className="font-semibold">{rule.name}:</span> <span className="text-base-content/80">{rule.text}</span>
        </li>
      ))}
    </ol>
  </div>
);
