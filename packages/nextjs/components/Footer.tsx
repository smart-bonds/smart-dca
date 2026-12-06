import React from "react";
import { SwitchTheme } from "~~/components/SwitchTheme";

/**
 * Site footer: just the light/dark theme switch (bottom-right).
 */
export const Footer = () => {
  return (
    <div className="min-h-0 py-5 px-1">
      <div className="fixed flex justify-end items-center w-full z-10 p-4 bottom-0 left-0 pointer-events-none">
        <SwitchTheme className="pointer-events-auto" />
      </div>
    </div>
  );
};
