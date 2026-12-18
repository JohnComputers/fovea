"use client";

import { Coffee, Monitor, Moon, Sun } from "lucide-react";
import { Segmented, Slider, Switch, type SegmentedOption } from "@/components/ui/Controls";
import { Sheet } from "@/components/ui/Dialog";
import {
  RSVP_FONT_SIZE,
  TEXT_FONT_SIZE,
  updateSettings,
  useSettings,
  type ReaderFont,
  type ThemePreference,
} from "@/lib/settings";

export const THEME_OPTIONS: ReadonlyArray<SegmentedOption<ThemePreference>> = [
  { value: "light", label: "Light", icon: <Sun aria-hidden className="size-4" /> },
  { value: "dark", label: "Dark", icon: <Moon aria-hidden className="size-4" /> },
  { value: "sepia", label: "Sepia", icon: <Coffee aria-hidden className="size-4" /> },
  { value: "system", label: "Auto", icon: <Monitor aria-hidden className="size-4" /> },
];

const FONT_OPTIONS: ReadonlyArray<SegmentedOption<ReaderFont>> = [
  { value: "sans", label: "Sans" },
  { value: "serif", label: "Serif" },
];

function SubHeading({ children }: { children: string }) {
  return <h3 className="mt-6 mb-1 text-xs font-semibold tracking-wider text-muted uppercase">{children}</h3>;
}

/** Theme, fonts and pause settings, shared by the reader's sheet and the Settings page. */
export function ReaderDisplaySettings() {
  const settings = useSettings();
  return (
    <div>
      <Segmented label="Colour theme" value={settings.theme} options={THEME_OPTIONS} onChange={(theme) => updateSettings({ theme })} className="w-full" />

      <SubHeading>Speed reading</SubHeading>
      <Slider
        label="Word size"
        value={settings.rsvpFontSize}
        min={RSVP_FONT_SIZE.min}
        max={RSVP_FONT_SIZE.max}
        step={2}
        format={(value) => `${value} px`}
        onChange={(rsvpFontSize) => updateSettings({ rsvpFontSize })}
        className="py-2"
      />
      <div className="flex items-center justify-between gap-4 py-2">
        <span className="text-[15px] font-medium">Font</span>
        <Segmented label="Speed reading font" value={settings.rsvpFont} options={FONT_OPTIONS} onChange={(rsvpFont) => updateSettings({ rsvpFont })} />
      </div>
      <Switch
        label="Highlight the focus letter"
        description="Colours the letter your eye should rest on."
        checked={settings.orpHighlight}
        onChange={(orpHighlight) => updateSettings({ orpHighlight })}
      />
      <Switch
        label="Pause at punctuation"
        description="Longer at full stops, shorter at commas."
        checked={settings.pauseOnPunctuation}
        onChange={(pauseOnPunctuation) => updateSettings({ pauseOnPunctuation })}
      />
      <Switch label="Pause between paragraphs" checked={settings.pauseOnParagraph} onChange={(pauseOnParagraph) => updateSettings({ pauseOnParagraph })} />
      <Switch label="Pause at the end of chapters" checked={settings.pauseOnChapter} onChange={(pauseOnChapter) => updateSettings({ pauseOnChapter })} />
      <Switch
        label="More time for long words"
        description="Words over 8 letters stay up to 80% longer."
        checked={settings.adaptiveLongWords}
        onChange={(adaptiveLongWords) => updateSettings({ adaptiveLongWords })}
      />
      <Switch
        label="Keep the screen on"
        description="Stops the screen dimming while words are playing."
        checked={settings.keepScreenOn}
        onChange={(keepScreenOn) => updateSettings({ keepScreenOn })}
      />

      <SubHeading>Normal reading</SubHeading>
      <Slider
        label="Text size"
        value={settings.textFontSize}
        min={TEXT_FONT_SIZE.min}
        max={TEXT_FONT_SIZE.max}
        format={(value) => `${value} px`}
        onChange={(textFontSize) => updateSettings({ textFontSize })}
        className="py-2"
      />
      <div className="flex items-center justify-between gap-4 py-2">
        <span className="text-[15px] font-medium">Font</span>
        <Segmented label="Normal reading font" value={settings.textFont} options={FONT_OPTIONS} onChange={(textFont) => updateSettings({ textFont })} />
      </div>
    </div>
  );
}

export function ReaderSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Display">
      <ReaderDisplaySettings />
    </Sheet>
  );
}
