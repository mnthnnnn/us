import { LinearGradient } from "expo-linear-gradient";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassPill, GlassSheet } from "@/components/ui/LiquidGlass";
import { tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { gradients, tabularNums, useAppColorScheme, useThemeColors } from "@/lib/theme";

export interface DatePresetOption {
  label: string;
  iso: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoDate(year: number, monthIndex0: number, day: number): string {
  return `${year}-${pad2(monthIndex0 + 1)}-${pad2(day)}`;
}

export function formatPrettyIsoDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  const year = Number(m[1]);
  const month0 = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(year, month0, day);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function buildDefaultPresets(): DatePresetOption[] {
  const now = new Date();
  const y = now.getFullYear();
  const m0 = now.getMonth();
  const todayIso = toIsoDate(y, m0, now.getDate());
  const nextWeekendDate = new Date(y, m0, now.getDate() + ((6 - now.getDay() + 7) % 7 || 7));
  const nextWeekendIso = toIsoDate(
    nextWeekendDate.getFullYear(),
    nextWeekendDate.getMonth(),
    nextWeekendDate.getDate(),
  );
  const anniversaryYear = m0 > 7 || (m0 === 7 && now.getDate() > 12) ? y + 1 : y;
  return [
    { label: "Today", iso: todayIso },
    { label: "This weekend", iso: nextWeekendIso },
    { label: "29th of month", iso: toIsoDate(y, m0, 29) },
    { label: "12 Aug · Anniversary", iso: `${anniversaryYear}-08-12` },
    { label: "Next year", iso: toIsoDate(y + 1, m0, now.getDate()) },
  ];
}

/**
 * Blush Ivory / Midnight Rose calendar picker pill & sheet.
 * Outputs clean YYYY-MM-DD strings without requiring manual ISO date typing.
 */
export function DateSelectField({
  label,
  value,
  onChange,
  placeholder = "Choose a date",
  allowClear = true,
  birthDateMode = false,
  presets,
}: {
  label?: string;
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  birthDateMode?: boolean;
  presets?: DatePresetOption[];
}) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  const initialParts = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (m) {
      return {
        year: Number(m[1]),
        month0: Math.max(0, Math.min(11, Number(m[2]) - 1)),
      };
    }
    const now = new Date();
    return {
      year: birthDateMode ? 2006 : now.getFullYear(),
      month0: now.getMonth(),
    };
  }, [birthDateMode, value]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth0, setViewMonth0] = useState(initialParts.month0);

  const openModal = () => {
    tick();
    setViewYear(initialParts.year);
    setViewMonth0(initialParts.month0);
    setOpen(true);
  };

  const daysInMonth = new Date(viewYear, viewMonth0 + 1, 0).getDate();
  const firstWeekdayMon0 = (new Date(viewYear, viewMonth0, 1).getDay() + 6) % 7;
  const monthLabel = new Date(viewYear, viewMonth0, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });

  const activePresets = useMemo(
    () =>
      presets ??
      (birthDateMode
        ? [
            { label: "22 Oct 2006", iso: "2006-10-22" },
            { label: "12 Jun 2009", iso: "2009-06-12" },
          ]
        : buildDefaultPresets()),
    [birthDateMode, presets],
  );

  const shiftMonth = (delta: number) => {
    tick();
    const next = new Date(viewYear, viewMonth0 + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth0(next.getMonth());
  };

  return (
    <View className="gap-1.5">
      {label ? (
        <Text className="text-[12px] font-semibold tracking-[0.8px] text-muted-foreground">
          {label}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${value || placeholder}` : placeholder}
        onPress={openModal}
        className="min-h-[50px] flex-row items-center justify-between rounded-[18px] px-4 py-3 active:scale-[0.99]"
        style={{
          backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.78)",
          borderWidth: 1,
          borderColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.96)",
        }}
      >
        <View className="flex-row items-center gap-2.5">
          <SymbolView {...symbolProps("calendar")} size={17} tintColor={colors.rose} />
          <Text
            className={`text-[15px] ${value.trim() ? "font-medium text-foreground" : "text-muted-foreground"}`}
            style={tabularNums}
          >
            {value.trim() ? formatPrettyIsoDate(value) : placeholder}
          </Text>
        </View>
        <Text className="text-[12.5px] font-semibold text-rose">Pick date ›</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          className="flex-1 justify-end bg-black/35 px-3 pb-4"
          style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}
          onPress={() => setOpen(false)}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <GlassSheet
              hero
              variant="elevated"
              className="mx-auto w-full max-w-[420px] gap-4 p-5"
              style={{
                borderRadius: 30,
                backgroundColor: dark ? "rgba(33, 14, 44, 0.96)" : "rgba(255, 250, 244, 0.97)",
                ...(Platform.OS === "web"
                  ? ({ backdropFilter: "blur(26px)", WebkitBackdropFilter: "blur(26px)" } as object)
                  : null),
              }}
            >
              <View className="flex-row items-center justify-between">
                <Text className="font-display text-[22px] text-foreground">Choose a date</Text>
                <View className="flex-row items-center gap-2">
                  {allowClear && value.trim() ? (
                    <GlassPill
                      onPress={() => {
                        tick();
                        onChange("");
                        setOpen(false);
                      }}
                      className="min-h-[32px] px-3 py-1"
                    >
                      <Text className="text-[12px] font-medium text-muted-foreground">Clear</Text>
                    </GlassPill>
                  ) : null}
                  <GlassPill onPress={() => setOpen(false)} className="h-8 w-8 px-0 py-0">
                    <SymbolView {...symbolProps("xmark")} size={13} tintColor={colors.foreground} />
                  </GlassPill>
                </View>
              </View>

              {/* Quick Presets */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {activePresets.map((preset) => {
                  const active = value === preset.iso;
                  return (
                    <GlassPill
                      key={preset.label}
                      active={active}
                      accent={active}
                      onPress={() => {
                        tick();
                        onChange(preset.iso);
                        setOpen(false);
                      }}
                      className="min-h-[34px] px-3.5 py-1"
                    >
                      <Text className="text-[12.5px] font-medium text-foreground">{preset.label}</Text>
                    </GlassPill>
                  );
                })}
              </ScrollView>

              {/* Month & Year Stepper */}
              <View className="flex-row items-center justify-between px-1">
                <View className="flex-row items-center gap-1.5">
                  <GlassPill onPress={() => shiftMonth(-12)} className="h-8 px-2.5 py-0">
                    <Text className="text-[12px] font-semibold text-muted-foreground">-1y</Text>
                  </GlassPill>
                  <GlassPill onPress={() => shiftMonth(-1)} className="h-8 w-8 px-0 py-0">
                    <SymbolView {...symbolProps("chevron.left")} size={13} tintColor={colors.foreground} />
                  </GlassPill>
                </View>

                <Text className="font-display text-[18px] text-foreground">{monthLabel}</Text>

                <View className="flex-row items-center gap-1.5">
                  <GlassPill onPress={() => shiftMonth(1)} className="h-8 w-8 px-0 py-0">
                    <SymbolView {...symbolProps("chevron.right")} size={13} tintColor={colors.foreground} />
                  </GlassPill>
                  <GlassPill onPress={() => shiftMonth(12)} className="h-8 px-2.5 py-0">
                    <Text className="text-[12px] font-semibold text-muted-foreground">+1y</Text>
                  </GlassPill>
                </View>
              </View>

              {/* Weekday Headers */}
              <View className="flex-row">
                {["M", "T", "W", "T", "F", "S", "S"].map((w, idx) => (
                  <Text
                    key={idx}
                    className="w-[14.28%] text-center text-[11.5px] font-semibold text-muted-foreground"
                  >
                    {w}
                  </Text>
                ))}
              </View>

              {/* Calendar Grid */}
              <View className="flex-row flex-wrap gap-y-1.5">
                {Array.from({ length: firstWeekdayMon0 }).map((_, slot) => (
                  <View key={`pad-${slot}`} className="w-[14.28%] py-2" />
                ))}
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                  const iso = toIsoDate(viewYear, viewMonth0, day);
                  const selected = value === iso;
                  return (
                    <Pressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={iso}
                      onPress={() => {
                        tick();
                        onChange(iso);
                        setOpen(false);
                      }}
                      className="w-[14.28%] items-center justify-center py-1.5"
                    >
                      <View
                        className="h-9 w-9 items-center justify-center overflow-hidden rounded-full"
                        style={
                          selected
                            ? { borderWidth: 1, borderColor: "rgba(255,255,255,0.75)" }
                            : undefined
                        }
                      >
                        {selected ? (
                          <LinearGradient
                            colors={[...gradients.rosePeach]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={StyleSheet.absoluteFill}
                          />
                        ) : null}
                        <Text
                          className={`text-[14px] ${
                            selected ? "font-bold text-white" : "font-medium text-foreground"
                          }`}
                          style={tabularNums}
                        >
                          {day}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </GlassSheet>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
