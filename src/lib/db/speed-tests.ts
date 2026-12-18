import type { SpeedTestResult } from "@/lib/types";
import { newId } from "@/lib/text";
import { db } from "./schema";
import { guardStorage } from "./storage";

export async function saveSpeedTest(result: Omit<SpeedTestResult, "id">): Promise<SpeedTestResult> {
  const saved: SpeedTestResult = { ...result, id: newId() };
  await guardStorage(() => db.speedTests.add(saved));
  return saved;
}

export async function listSpeedTests(): Promise<SpeedTestResult[]> {
  return db.speedTests.orderBy("takenAt").toArray();
}
