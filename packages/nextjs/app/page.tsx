"use client";

import Image from "next/image";
import type { NextPage } from "next";
import { DecisionCard } from "~~/components/DecisionCard";
import { HbarBalance } from "~~/components/HbarBalance";
import { MarketCard } from "~~/components/MarketCard";
import { RulesPanel } from "~~/components/RulesPanel";

const Home: NextPage = () => {
  return (
    <>
      <div className="flex items-center flex-col grow">
        <div className="hedera-gradient dark:bg-none dark:bg-hedera-charcoal w-full py-16 px-5">
          <div className="flex flex-col items-center max-w-2xl mx-auto">
            <Image
              src="/Hedera-Icon-White.svg"
              alt="Hedera icon"
              width={80}
              height={80}
              className="mb-6 hidden dark:block"
            />
            <Image src="/Hedera-Icon-Dark.svg" alt="Hedera icon" width={80} height={80} className="mb-6 dark:hidden" />
            <div className="flex flex-col items-center gap-2 mb-4 text-center">
              <h1 className="text-4xl font-bold text-white m-0">Smart DCA Agent</h1>
              <p className="text-lg text-white/80 dark:text-white/60 m-0 max-w-xl">
                Buys HBAR on SaucerSwap. An AI picks the size from live market data; hard safety rules in code decide
                the amount.
              </p>
              <span className="badge badge-outline text-white/80 border-white/40 mt-1">Hedera testnet</span>
            </div>
          </div>
        </div>

        <div className="w-full max-w-4xl mx-auto px-5 -mt-8 pb-16">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-base-100 rounded-2xl shadow-lg p-8">
              <MarketCard />
            </div>
            <div className="bg-base-100 rounded-2xl shadow-lg p-8">
              <HbarBalance />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-6 mt-6">
            <div className="bg-base-100 rounded-2xl shadow-lg p-8 md:col-span-3">
              <DecisionCard />
            </div>
            <div className="bg-base-100 rounded-2xl shadow-lg p-8 md:col-span-2">
              <RulesPanel />
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default Home;
