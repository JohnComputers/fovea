"use client";

import { Gauge } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Slider, Switch, TextField } from "@/components/ui/Controls";
import { Card, Page, PageHeader, SectionTitle } from "@/components/ui/Page";
import { toast } from "@/components/ui/Toast";
import { ReaderDisplaySettings } from "@/features/reader/ReaderSettingsSheet";
import { RsvpWord } from "@/features/reader/RsvpWord";
import { setWpmForAllBooks } from "@/lib/db/reading";
import { errorMessage } from "@/lib/errors";
import { plural } from "@/lib/format";
import { AVERAGE_READING_WPM, WPM_MAX, WPM_MIN, clamp, updateSettings, useSettings, type Settings } from "@/lib/settings";
import { DataSection } from "./DataSection";

const WPM_STEP = 25;

const BASELINE_NOTES: Record<Settings["baselineSource"], string> = {
  measured: "Measured in your reading speed test.",
  manual: "Set by you.",
  assumed: `The average adult reading speed, until you take the speed test or enter your own.`,
};

async function applyToAllBooks(wpm: number): Promise<void> {
  try {
    const count = await setWpmForAllBooks(wpm);
    toast(`${plural(count, "book")} now set to ${wpm} WPM`, { tone: "success" });
  } catch (error) {
    toast(errorMessage(error), { tone: "error" });
  }
}

export function SettingsScreen() {
  const settings = useSettings();
  const { recommendedWpm } = settings;

  return (
    <Page>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <Card>
            <SectionTitle>Reading speed</SectionTitle>
            <Slider
              label="Speed for new books"
              value={settings.defaultWpm}
              min={WPM_MIN}
              max={WPM_MAX}
              step={WPM_STEP}
              format={(value) => `${value} WPM`}
              onChange={(defaultWpm) => updateSettings({ defaultWpm })}
              className="py-2"
            />
            <Switch
              label="Use my recommended speed for new books"
              description={
                recommendedWpm
                  ? `Your speed test recommends ${recommendedWpm} WPM.`
                  : "Take the speed test to get a recommendation. Until then new books use the speed above."
              }
              checked={settings.useRecommendedForNewBooks}
              onChange={(useRecommendedForNewBooks) => updateSettings({ useRecommendedForNewBooks })}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => void applyToAllBooks(settings.defaultWpm)}>
                Use {settings.defaultWpm} WPM for all books
              </Button>
              {recommendedWpm && recommendedWpm !== settings.defaultWpm && (
                <Button variant="secondary" size="sm" onClick={() => void applyToAllBooks(recommendedWpm)}>
                  Use {recommendedWpm} WPM for all books
                </Button>
              )}
              <ButtonLink href="/speed-test/" size="sm" variant="ghost">
                <Gauge aria-hidden className="size-4" />
                {recommendedWpm ? "Retake the speed test" : "Take the speed test"}
              </ButtonLink>
            </div>
          </Card>

          <BaselineCard key={`${settings.baselineWpm}-${settings.baselineSource}`} settings={settings} />
          <DataSection />
          <AboutCard />
        </div>

        <Card>
          <SectionTitle>Appearance and reading</SectionTitle>
          <div className="mb-5 flex h-36 items-center overflow-hidden rounded-2xl bg-bg px-2" aria-label="Preview of the speed reading word">
            <RsvpWord fontSize={settings.rsvpFontSize} font={settings.rsvpFont} highlightOrp={settings.orpHighlight} initialWord="Reading" />
          </div>
          <ReaderDisplaySettings />
        </Card>
      </div>
    </Page>
  );
}

/** Keyed on the saved value so the field resets whenever the setting changes elsewhere (e.g. a speed test). */
function BaselineCard({ settings }: { settings: Settings }) {
  const [value, setValue] = useState(String(settings.baselineWpm));
  const [error, setError] = useState<string>();

  const save = (event?: FormEvent) => {
    event?.preventDefault();
    const wpm = Number(value);
    if (!Number.isFinite(wpm) || wpm < WPM_MIN || wpm > WPM_MAX) {
      setError(`Enter a number from ${WPM_MIN} to ${WPM_MAX}.`);
      return;
    }
    const rounded = clamp(Math.round(wpm), WPM_MIN, WPM_MAX);
    if (rounded !== settings.baselineWpm) {
      updateSettings({ baselineWpm: rounded, baselineSource: "manual" });
      toast("Normal reading speed saved", { tone: "success" });
    }
  };

  return (
    <Card>
      <SectionTitle>Normal reading speed</SectionTitle>
      <p className="mb-3 text-[15px] text-muted">Your speed when reading the usual way. Statistics use it to work out the time speed reading saves you.</p>
      <form onSubmit={save} className="flex items-start gap-2">
        <TextField
          label="Words per minute"
          type="number"
          inputMode="numeric"
          min={WPM_MIN}
          max={WPM_MAX}
          value={value}
          error={error}
          hint={BASELINE_NOTES[settings.baselineSource]}
          onChange={(event) => {
            setValue(event.target.value);
            setError(undefined);
          }}
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="secondary" className="mt-7 h-12">
          Save
        </Button>
      </form>
      {settings.baselineSource !== "assumed" && (
        <button
          type="button"
          className="mt-2 text-sm font-medium text-accent hover:underline"
          onClick={() => updateSettings({ baselineWpm: AVERAGE_READING_WPM, baselineSource: "assumed" })}
        >
          Reset to the average ({AVERAGE_READING_WPM} WPM)
        </button>
      )}
    </Card>
  );
}

function AboutCard() {
  return (
    <Card>
      <SectionTitle>About Fovea</SectionTitle>
      <div className="space-y-3 text-[15px] text-muted">
        <p>Your books, progress and statistics stay on this device. There is no account, and nothing you import is uploaded.</p>
        <p>
          <span className="font-medium text-ink">Install it like an app.</span> On iPhone or iPad, open this site in Safari, tap Share, then Add to
          Home Screen. On Android, open the browser menu and tap Install app. Imported books then work offline.
        </p>
        <p>
          Book details come from Google Books and Open Library. Free books come from Project Gutenberg, through the Internet Archive. Text
          recognition runs on your device with Tesseract.
        </p>
      </div>
    </Card>
  );
}
