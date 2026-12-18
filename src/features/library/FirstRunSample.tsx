"use client";

import { useEffect } from "react";
import { importSampleOnFirstRun } from "./sample";

/** Renders nothing; imports the sample book once per device. */
export function FirstRunSample() {
  useEffect(() => {
    void importSampleOnFirstRun();
  }, []);
  return null;
}
