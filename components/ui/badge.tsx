import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  default: "border-[#eae7ef] bg-[#f5f2f8] text-[#7667a4]",
  green: "border-[#dce9d3] bg-[#f0f5dd] text-[#60792e]",
  amber: "border-[#f0dfc7] bg-[#fff5e8] text-[#9b6733]",
  red: "border-rose-200 bg-rose-50 text-rose-700",
  blue: "border-sky-200 bg-sky-50 text-sky-700",
} as const;

export function Badge({ className, tone = "default", ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide", tones[tone], className)} {...props} />;
}
